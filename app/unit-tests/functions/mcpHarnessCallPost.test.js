// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockEnforceBundles = vi.fn();
vi.mock("@app/services/bundleManagement.js", async () => {
  const actual = await vi.importActual("@app/services/bundleManagement.js");
  return { ...actual, enforceBundles: (...args) => mockEnforceBundles(...args) };
});

vi.mock("@app/services/subHasher.js", async () => {
  const actual = await vi.importActual("@app/services/subHasher.js");
  return { ...actual, initializeSalt: async () => undefined };
});

import { ingestHandler } from "@app/functions/mcp/mcpHarnessCallPost.js";
import { BundleEntitlementError } from "@app/services/bundleManagement.js";
import { buildLambdaEvent } from "@app/test-helpers/eventBuilders.js";
import { createSession, openBook, saveBook } from "../../../mcp/lib/book-tools.js";

const BOOK_ID = "6f1c1f0a-3b52-4c6e-9a41-1d0c5e7a2b01";
const FIXTURE = new URL("../../../mcp/test/fixtures/brickwork-pro-ltd-vat", import.meta.url).pathname;

function post(body) {
  return buildLambdaEvent({
    method: "POST",
    path: "/api/v1/operator/mcp-harness/call",
    body,
    headers: { authorization: "Bearer operator-id-token" },
  });
}

const bodyOf = (response) => JSON.parse(response.body);

// The book store the tools reach, answering the one saved DIYA-GL book and recording each call's bearer.
async function stubBookStore() {
  const saving = createSession({ credentials: { accessToken: async () => "x", idToken: async () => null } });
  await openBook(saving, { path: FIXTURE });
  let zipBase64;
  vi.stubGlobal("fetch", async (_url, init) => {
    zipBase64 = JSON.parse(init.body).zipBase64;
    return { ok: true, status: 200, json: async () => ({ metadata: { latestETag: "etag-1" } }) };
  });
  await saveBook(saving, { cloud: true, bookId: BOOK_ID });
  const metadata = { bookId: BOOK_ID, title: "BrickWork Pro Ltd", product: "ltd", latestETag: "etag-1", latestVersion: 1, versions: [] };
  const bearers = [];
  vi.stubGlobal("fetch", async (url, init) => {
    bearers.push(new Headers(init?.headers).get("authorization"));
    const path = new URL(url).pathname;
    const answer = (body) => ({ ok: true, status: 200, json: async () => body });
    if (path === "/api/v1/books") return answer({ books: [metadata] });
    if (path === `/api/v1/books/${BOOK_ID}/versions/latest`) return answer({ metadata, version: 1, etag: "etag-1", zipBase64 });
    if (path === `/api/v1/books/${BOOK_ID}/versions/latest/link`) {
      return answer({
        url: "u",
        openUrl: "https://diya-gl.co.uk/ltd.html?book=u",
        expiresAt: "2026-12-14T10:15:00.000Z",
        version: 1,
        product: "ltd",
      });
    }
    return { ok: false, status: 404, json: async () => ({ message: `no route ${path}` }) };
  });
  return bearers;
}

describe("mcpHarnessCallPost", () => {
  beforeEach(() => {
    mockEnforceBundles.mockReset();
    mockEnforceBundles.mockResolvedValue(undefined);
    process.env.ENVIRONMENT_NAME = "prod";
    process.env.DIYA_SUBMIT_BASE_URL = "https://ci-submit.example.test";
    process.env.DIY_SUBMIT_BASE_URL = "https://ci-submit.example.test";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.ENVIRONMENT_NAME;
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
  });

  test("refuses a caller without the operator bundle with 403", async () => {
    mockEnforceBundles.mockRejectedValue(new BundleEntitlementError("no operator bundle", { code: "BUNDLE_ENTITLEMENT_REQUIRED" }));
    const response = await ingestHandler(post({ tool: "list_books", arguments: {} }));
    expect(response.statusCode).toBe(403);
    expect(bodyOf(response).message).toMatch(/operator/);
  });

  test("refuses a tool prod's hosted connector does not serve", async () => {
    const response = await ingestHandler(post({ tool: "submit_vat_return", arguments: {} }));
    expect(response.statusCode).toBe(400);
    expect(bodyOf(response).message).toMatch(/prod's hosted connector serves/);
  });

  test("opens a saved DIYA-GL book as the caller and answers the book it opened", async () => {
    const bearers = await stubBookStore();
    const response = await ingestHandler(post({ tool: "open_book", arguments: { bookId: BOOK_ID } }));
    expect(response.statusCode).toBe(200);
    const answer = bodyOf(response);
    expect(answer.ok).toBe(true);
    expect(answer.result.product).toBe("ltd");
    expect(answer.result.openUrl).toBe("https://diya-gl.co.uk/ltd.html?book=u");
    expect(answer.openBook).toEqual({ bookId: BOOK_ID, clientId: null });
    expect(bearers.every((bearer) => bearer === "Bearer operator-id-token")).toBe(true);
  });

  test("opens the book the page names again before a later tool, keeping no state of its own", async () => {
    await stubBookStore();
    const response = await ingestHandler(post({ tool: "checks", arguments: {}, openBook: { bookId: BOOK_ID } }));
    expect(response.statusCode).toBe(200);
    const answer = bodyOf(response);
    expect(answer.ok).toBe(true);
    expect(answer.result.checks.length).toBeGreaterThan(0);
    expect(answer.openBook.bookId).toBe(BOOK_ID);
  });

  test("is registered on the local server at the path its stack routes", () => {
    const server = readFileSync(new URL("../../bin/server.js", import.meta.url), "utf8");
    expect(server).toContain("mcpHarnessCallPostApiEndpoint(app);");
    const names = readFileSync(new URL("../../../infra/main/java/co/uk/diyaccounting/submit/names/McpNames.java", import.meta.url), "utf8");
    expect(names).toContain('this.mcpHarnessCallLambdaUrlPath = "/api/v1/operator/mcp-harness/call";');
  });
});
