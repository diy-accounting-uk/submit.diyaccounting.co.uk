// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/dueListCalendarFeed.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import ICAL from "ical.js";
import { dueListEvent, responseBody } from "@app/test-helpers/dueListRouteDoubles.js";

// The feed items as the table holds them: lookups by token hash, and each account's pointer.
const lookups = new Map();
const pointers = new Map();
const accountLists = new Map();

const mockEnforceBundles = vi.fn();
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: (...args) => mockEnforceBundles(...args),
}));
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({
  putFeedToken: async (userSub, tokenHash) => {
    const previous = pointers.get(userSub);
    if (previous) lookups.delete(previous);
    lookups.set(tokenHash, { sub: userSub, createdAt: "2026-11-29T10:00:00.000Z" });
    pointers.set(userSub, tokenHash);
  },
  deleteFeedToken: async (userSub) => {
    const previous = pointers.get(userSub);
    if (!previous) return false;
    lookups.delete(previous);
    pointers.delete(userSub);
    return true;
  },
  findFeedByTokenHash: async (tokenHash) => lookups.get(tokenHash) ?? null,
  listBusinessesAndRows: async (userSub) => accountLists.get(userSub) ?? { businesses: [], rows: [] },
}));
vi.mock("@app/services/subHasher.js", async (importOriginal) => ({ ...(await importOriginal()), initializeSalt: async () => {} }));

const feedPost = await import("@app/functions/account/dueListCalendarFeedPost.js");
const feedGet = await import("@app/functions/account/dueListCalendarGet.js");
const feedToken = await import("@app/lib/dueListFeedToken.js");
const { BundleEntitlementError } = await import("@app/services/bundleManagement.js");

const feedEvent = (method) => dueListEvent({ method, path: "/api/v1/due-list/calendar-feed" });

function calendarEvent(path) {
  const token = path.slice(feedToken.FEED_PATH_PREFIX.length);
  return { requestContext: { http: { method: "GET", path } }, rawPath: path, headers: {}, pathParameters: { token } };
}

async function makeFeed() {
  const response = await feedPost.ingestHandler(feedEvent("POST"));
  expect(response.statusCode).toBe(200);
  return responseBody(response).path;
}

describe("the due list's calendar feed", () => {
  beforeEach(() => {
    process.env.DIY_SUBMIT_BASE_URL = "https://submit.example.com/";
    lookups.clear();
    pointers.clear();
    accountLists.clear();
    mockEnforceBundles.mockReset().mockResolvedValue({ userSub: "user-1" });
    accountLists.set("user-1", {
      businesses: [{ businessId: "b1", kind: "company", label: "Acme Ltd" }],
      rows: [
        {
          sk: "row#b1#accounts#2026-03-31",
          businessId: "b1",
          type: "accounts",
          dueDate: "2026-12-31",
          source: "companies-house",
          readAt: "2026-11-28T06:00:00.000Z",
          status: "open",
        },
      ],
    });
  });

  test("a new feed answers its address once and stores only the token's hash", async () => {
    const path = await makeFeed();

    expect(path).toMatch(/^\/api\/v1\/public\/due-calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    const token = path.slice(feedToken.FEED_PATH_PREFIX.length, -".ics".length);
    expect([...lookups.keys()]).toEqual([feedToken.feedTokenHash(token)]);
    expect(feedToken.feedTokenHash(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify([...lookups.entries(), ...pointers.entries()])).not.toContain(token);
  });

  test("the address answers the account's due list as a calendar, cached for an hour", async () => {
    const response = await feedGet.ingestHandler(calendarEvent(await makeFeed()));

    expect(response.statusCode).toBe(200);
    expect(response.headers["Content-Type"]).toBe("text/calendar; charset=utf-8");
    expect(response.headers["Cache-Control"]).toBe("public, max-age=3600");
    const calendar = new ICAL.Component(ICAL.parse(response.body));
    const [event] = calendar.getAllSubcomponents("vevent");
    expect(event.getFirstPropertyValue("summary")).toBe("Acme Ltd: Accounts due");
    expect(event.getFirstPropertyValue("description")).toContain("https://submit.example.com/due.html");
  });

  test("a reset ends the old address: it answers 404 with no cache, and the new one answers", async () => {
    const oldPath = await makeFeed();
    const newPath = await makeFeed();

    expect(newPath).not.toBe(oldPath);
    const old = await feedGet.ingestHandler(calendarEvent(oldPath));
    expect(old.statusCode).toBe(404);
    expect(old.headers["Cache-Control"]).toBe("no-store");
    expect(old.headers["Content-Type"]).toBe("application/json");
    expect((await feedGet.ingestHandler(calendarEvent(newPath))).statusCode).toBe(200);
  });

  test("DELETE ends the feed, and its address answers 404", async () => {
    const path = await makeFeed();

    const response = await feedPost.ingestHandler(feedEvent("DELETE"));

    expect(response.statusCode).toBe(200);
    expect(responseBody(response)).toMatchObject({ ended: true });
    expect((await feedGet.ingestHandler(calendarEvent(path))).statusCode).toBe(404);
    expect(responseBody(await feedPost.ingestHandler(feedEvent("DELETE")))).toMatchObject({ ended: false });
  });

  test("an address that is not a token answers 404 without a lookup", async () => {
    for (const token of ["short.ics", "", `${"a".repeat(43)}.txt`, `${"a".repeat(44)}`]) {
      const response = await feedGet.ingestHandler({ requestContext: { http: { method: "GET" } }, headers: {}, pathParameters: { token } });
      expect(response.statusCode).toBe(404);
    }
    expect(feedGet.tokenOf(`${"a".repeat(43)}.ics`)).toBe("a".repeat(43));
    expect(feedGet.tokenOf("a".repeat(43))).toBe("a".repeat(43));
  });

  test("making or ending a feed needs the due list's bundle", async () => {
    mockEnforceBundles.mockRejectedValue(new BundleEntitlementError("no bundle", {}));

    expect((await feedPost.ingestHandler(feedEvent("POST"))).statusCode).toBe(403);
    expect((await feedPost.ingestHandler(feedEvent("DELETE"))).statusCode).toBe(403);
    expect(lookups.size).toBe(0);
  });
});
