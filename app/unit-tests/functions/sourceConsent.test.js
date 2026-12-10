// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/sourceConsent.test.js
// The settings page's connected sources: a credential is checked against its service, stored sealed
// under its owner, listed without itself, opened only for its owner, and removed.

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { buildLambdaEvent } from "@app/test-helpers/eventBuilders.js";
import { parseResponseBody } from "@app/test-helpers/mockHelpers.js";
import { FakeCodesEntryTable } from "@app/test-helpers/fakeCodesEntryTable.js";
import { _setTestSalt, hashSub } from "@app/services/subHasher.js";
import { resetSecretCache } from "@app/lib/cachedSecret.js";

const table = new FakeCodesEntryTable();
vi.mock("@app/lib/dynamoDbClient.js", () => ({
  executeDynamoDbCommand: (builder) => table.execute(builder),
  getResourceName: () => "test-mcp-sessions",
}));
vi.mock("@app/services/subHasher.js", async (importOriginal) => ({ ...(await importOriginal()), initializeSalt: async () => {} }));

const { ingestHandler } = await import("@app/functions/mcp/sourceConsent.js");
const { getSourceConsent } = await import("@app/data/dynamoDbSourceConsentRepository.js");

const ROUTE = "/api/v1/sources";
// Joined at run time so no line of the source holds a whole key for the secret scanners.
const STRIPE_KEY = ["rk", "test", "abcdefghijklmnop"].join("_");

function authorizerFor(sub) {
  return { authorizer: { jwt: { claims: { sub } } } };
}

function sourceEvent(method, source, body, sub = "user-sub-1") {
  return buildLambdaEvent({
    method,
    path: source ? `${ROUTE}/${source}` : ROUTE,
    pathParameters: source ? { source } : {},
    body,
    authorizer: sub ? authorizerFor(sub) : {},
  });
}

async function call(method, source, body, sub) {
  const response = await ingestHandler(sourceEvent(method, source, body, sub));
  return { status: response.statusCode, body: parseResponseBody(response) };
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("sourceConsent", () => {
  let fetchCalls;

  beforeEach(() => {
    table.items.clear();
    fetchCalls = [];
    vi.stubGlobal("fetch", async (url, init) => {
      fetchCalls.push({ url: String(url), init });
      if (String(url).endsWith("/balance")) {
        const authorised = init?.headers?.Authorization === `Bearer ${STRIPE_KEY}`;
        return authorised ? jsonResponse(200, { available: [{ currency: "gbp", amount: 1250 }], pending: [] }) : jsonResponse(401, {});
      }
      if (String(url).endsWith("/v1/oauth2/token")) return jsonResponse(200, { access_token: "paypal-token" });
      return jsonResponse(404, {});
    });
    process.env.MCP_SESSIONS_DYNAMODB_TABLE_NAME = "test-mcp-sessions";
    process.env.MCP_OAUTH_BLOB_KEY = "test-mcp-oauth-blob-key-0123456789abcdef";
    resetSecretCache();
    _setTestSalt("test-salt-for-unit-tests");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("connects a Stripe key that reaches Stripe and stores it sealed", async () => {
    const { status, body } = await call("PUT", "stripe", { apiKey: STRIPE_KEY });
    expect(status).toBe(200);
    expect(body).toMatchObject({ source: "stripe", connected: true, account: "Stripe balance £12.50" });
    const stored = table.items.get(`source-consent:${hashSub("user-sub-1")}:stripe`);
    expect(stored.sealed).toMatch(/^v\d+\./);
    expect(JSON.stringify(stored)).not.toContain(STRIPE_KEY);
    expect(JSON.stringify(stored)).not.toContain("user-sub-1");
  });

  test("opens the credential for its owner only", async () => {
    await call("PUT", "stripe", { apiKey: STRIPE_KEY });
    expect((await getSourceConsent(hashSub("user-sub-1"), "stripe")).credential).toEqual({ apiKey: STRIPE_KEY });
    expect(await getSourceConsent(hashSub("other-sub"), "stripe")).toBeNull();
    const stored = table.items.get(`source-consent:${hashSub("user-sub-1")}:stripe`);
    table.items.set(`source-consent:${hashSub("other-sub")}:stripe`, {
      ...stored,
      sessionId: `source-consent:${hashSub("other-sub")}:stripe`,
    });
    await expect(getSourceConsent(hashSub("other-sub"), "stripe")).rejects.toThrow();
  });

  test("refuses a key Stripe does not accept and stores nothing", async () => {
    const { status, body } = await call("PUT", "stripe", { apiKey: "sk_live_wrongwrongwrong" });
    expect(status).toBe(400);
    expect(body.message).toContain("Stripe answered 401");
    expect(table.items.size).toBe(0);
  });

  test("refuses a value that is not a Stripe key without calling Stripe", async () => {
    const { status } = await call("PUT", "stripe", { apiKey: "pk_live_publishable123" });
    expect(status).toBe(400);
    expect(fetchCalls).toHaveLength(0);
  });

  test("connects a PayPal app against the environment it names", async () => {
    const { status, body } = await call("PUT", "paypal", { clientId: "app-id", clientSecret: "app-secret", environment: "sandbox" });
    expect(status).toBe(200);
    expect(body.account).toBe("PayPal sandbox app");
    expect(fetchCalls[0].url).toContain("sandbox");
    expect((await getSourceConsent(hashSub("user-sub-1"), "paypal")).credential).toEqual({
      clientId: "app-id",
      clientSecret: "app-secret",
      environment: "sandbox",
    });
  });

  test("lists the connected sources without their credentials", async () => {
    await call("PUT", "stripe", { apiKey: STRIPE_KEY });
    const { status, body } = await call("GET");
    expect(status).toBe(200);
    expect(body.sources).toEqual([{ source: "stripe", account: "Stripe balance £12.50", connectedAt: expect.any(String) }]);
    expect(JSON.stringify(body)).not.toContain(STRIPE_KEY);
    expect((await call("GET", undefined, undefined, "other-sub")).body.sources).toEqual([]);
  });

  test("removes a source", async () => {
    await call("PUT", "stripe", { apiKey: STRIPE_KEY });
    const { status, body } = await call("DELETE", "stripe");
    expect(status).toBe(200);
    expect(body).toMatchObject({ source: "stripe", connected: false });
    expect(table.items.size).toBe(0);
  });

  test("needs a signed-in user", async () => {
    expect((await call("GET", undefined, undefined, null)).status).toBe(401);
    expect((await call("PUT", "stripe", { apiKey: STRIPE_KEY }, null)).status).toBe(401);
  });

  test("answers 404 for the mailbox and any other source", async () => {
    expect((await call("PUT", "mailbox", { accessToken: "x" })).status).toBe(404);
    expect((await call("DELETE", "bank")).status).toBe(404);
  });
});
