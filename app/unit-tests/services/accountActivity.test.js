// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

const mockPut = vi.fn();
const mockQuery = vi.fn();
vi.mock("@app/data/dynamoDbAccountActivityRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  putAccountActivity: (...args) => mockPut(...args),
  queryAccountActivity: (...args) => mockQuery(...args),
}));
vi.mock("@app/services/subHasher.js", () => ({
  subHashCandidates: (sub) => [
    { version: "v2", hashedSub: `v2_${sub}` },
    { version: "v1", hashedSub: `v1_${sub}` },
  ],
}));

import {
  ACCOUNT_ACTIVITY_EVENTS,
  ACCOUNT_ACTIVITY_PAGE_SIZE,
  accountActivityKind,
  buildAccountActivityItem,
  listAccountActivity,
  recordAccountActivity,
} from "@app/services/accountActivity.js";

const DAY_SECONDS = 24 * 60 * 60;

describe("accountActivity", () => {
  beforeEach(() => {
    mockPut.mockReset();
    mockQuery.mockReset();
  });

  test("a sign-in, a bundle, a filing, a book save and an HMRC grant each have a kind", () => {
    expect(accountActivityKind("login")).toBe("sign-in");
    expect(accountActivityKind("bundle-granted")).toBe("bundle");
    expect(accountActivityKind("vat-return-submitted")).toBe("filing");
    expect(accountActivityKind("book-saved")).toBe("book");
    expect(accountActivityKind("hmrc-token-exchanged")).toBe("hmrc-grant");
    expect(accountActivityKind("hmrc-access-removed")).toBe("hmrc-grant");
    expect(accountActivityKind("companies-house-token-exchanged")).toBe("companies-house-grant");
  });

  test("a refresh, a query and a page view are not account activity", () => {
    expect(accountActivityKind("token-refresh")).toBeNull();
    expect(accountActivityKind("vat-obligations-queried")).toBeNull();
    expect(accountActivityKind("receipts-viewed")).toBeNull();
  });

  test("the ActivityStack rule filters on the same events the module records", () => {
    const java = readFileSync("infra/main/java/co/uk/diyaccounting/submit/stacks/ActivityStack.java", "utf8");
    const block = java.slice(
      java.indexOf("ACCOUNT_ACTIVITY_EVENTS = List.of("),
      java.indexOf(");", java.indexOf("ACCOUNT_ACTIVITY_EVENTS = List.of(")),
    );
    const javaEvents = [...block.matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]).sort();
    expect(javaEvents).toEqual(Object.values(ACCOUNT_ACTIVITY_EVENTS).flat().sort());
  });

  test("a customer's event keeps the kind, the time, the client and the listed detail fields only", () => {
    const item = buildAccountActivityItem(
      {
        event: "login",
        hashedSub: "hash-a",
        actor: "customer",
        timestamp: "2026-12-01T09:30:00.000Z",
        appClient: "books",
        provider: "Google",
        summary: "Sign-in via Google: u***@example.com",
        sessionId: "session-1",
      },
      "event-1",
    );
    expect(item).toEqual({
      hashedSub: "hash-a",
      activityKey: "2026-12-01T09:30:00.000Z#event-1",
      occurredAt: "2026-12-01T09:30:00.000Z",
      kind: "sign-in",
      event: "login",
      appClient: "books",
      provider: "Google",
      ttl: expect.any(Number),
    });
    const days = (item.ttl - Date.parse("2026-12-01T09:30:00.000Z") / 1000) / DAY_SECONDS;
    expect(days).toBeGreaterThan(390);
    expect(days).toBeLessThan(400);
  });

  test("the website's sign-in comes from its token call with the country; the trigger's login for it is skipped", () => {
    const siteSignIn = buildAccountActivityItem(
      {
        event: "site-sign-in",
        hashedSub: "h",
        appClient: "submit",
        provider: "Google",
        country: "GB",
        timestamp: "2026-12-01T09:00:00.000Z",
      },
      "e1",
    );
    expect(siteSignIn).toMatchObject({ kind: "sign-in", event: "site-sign-in", provider: "Google", country: "GB" });
    expect(buildAccountActivityItem({ event: "login", hashedSub: "h", appClient: "submit" }, "e2")).toBeNull();
    expect(buildAccountActivityItem({ event: "login", hashedSub: "h", appClient: "books" }, "e3")).toMatchObject({ kind: "sign-in" });
  });

  test("a test actor's event lives two days", () => {
    const item = buildAccountActivityItem(
      { event: "book-saved", hashedSub: "h", actor: "test-user", timestamp: "2026-12-01T00:00:00.000Z" },
      "e",
    );
    expect((item.ttl - Date.parse("2026-12-01T00:00:00.000Z") / 1000) / DAY_SECONDS).toBe(2);
  });

  test("an event with no user or outside the history writes nothing", async () => {
    expect(await recordAccountActivity({ event: "login" }, "e")).toBe(false);
    expect(await recordAccountActivity({ event: "token-refresh", hashedSub: "h" }, "e")).toBe(false);
    expect(mockPut).not.toHaveBeenCalled();
  });

  test("a history event is written once", async () => {
    expect(await recordAccountActivity({ event: "bundle-granted", hashedSub: "h", bundleId: "day-guest" }, "e")).toBe(true);
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut.mock.calls[0][0]).toMatchObject({ hashedSub: "h", kind: "bundle", bundleId: "day-guest" });
  });

  test("the list reads the caller's partition under every salt version, newest first", async () => {
    mockQuery.mockImplementation(async (hashedSub) =>
      hashedSub === "v2_sub-1"
        ? [
            {
              activityKey: "2026-12-01T10:00:00.000Z#b",
              occurredAt: "2026-12-01T10:00:00.000Z",
              kind: "book",
              event: "book-saved",
              hashedSub,
            },
          ]
        : [
            {
              activityKey: "2026-11-30T10:00:00.000Z#a",
              occurredAt: "2026-11-30T10:00:00.000Z",
              kind: "sign-in",
              event: "login",
              hashedSub,
            },
          ],
    );
    const { activity, next } = await listAccountActivity("sub-1");
    expect(mockQuery.mock.calls.map((call) => call[0])).toEqual(["v2_sub-1", "v1_sub-1"]);
    expect(activity.map((entry) => entry.event)).toEqual(["book-saved", "login"]);
    expect(activity[0]).not.toHaveProperty("hashedSub");
    expect(next).toBeNull();
  });

  test("a full page returns the key to read the next page from", async () => {
    const items = Array.from({ length: ACCOUNT_ACTIVITY_PAGE_SIZE }, (_, i) => ({
      activityKey: `2026-12-01T10:${String(59 - i).padStart(2, "0")}:00.000Z#e${i}`,
      occurredAt: "2026-12-01T10:00:00.000Z",
      kind: "sign-in",
      event: "login",
    }));
    mockQuery.mockImplementation(async (hashedSub) => (hashedSub.startsWith("v2_") ? items : []));
    const { next } = await listAccountActivity("sub-1", { before: "2026-12-02T00:00:00.000Z#x" });
    expect(mockQuery).toHaveBeenCalledWith("v2_sub-1", { limit: ACCOUNT_ACTIVITY_PAGE_SIZE, before: "2026-12-02T00:00:00.000Z#x" });
    expect(next).toBe(items[items.length - 1].activityKey);
  });
});
