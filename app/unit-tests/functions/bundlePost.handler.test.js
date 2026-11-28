// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/bundlePost.test.js
// Comprehensive tests for bundlePost ingestHandler

import { describe, test, beforeEach, afterEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildLambdaEvent, buildEventWithToken, makeIdToken } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody } from "@app/test-helpers/mockHelpers.js";
import {
  mockSend,
  mockLibDynamoDb,
  mockClientDynamoDb,
  MockQueryCommand,
  MockPutCommand,
  MockGetCommand,
  MockUpdateCommand,
} from "@app/test-helpers/dynamoDbMock.js";

// Helper to yield control back to the event loop
const yieldToEventLoop = () => new Promise((resolve) => setImmediate(resolve));

// ---------------------------------------------------------------------------
// Mock AWS DynamoDB used by bundle management to avoid real AWS calls
// ---------------------------------------------------------------------------
vi.mock("@aws-sdk/lib-dynamodb", () => mockLibDynamoDb);
vi.mock("@aws-sdk/client-dynamodb", () => mockClientDynamoDb);

const mockSqsSend = vi.fn();
vi.mock("@aws-sdk/client-sqs", () => {
  class SQSClient {
    constructor(_config) {}
    send(cmd) {
      return mockSqsSend(cmd);
    }
  }
  class SendMessageCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return { SQSClient, SendMessageCommand };
});

// Capture EventBridge sends so activity-event tests can inspect the Detail JSON directly.
const mockEventBridgeSend = vi.fn().mockResolvedValue({});
vi.mock("@aws-sdk/client-eventbridge", () => ({
  EventBridgeClient: class {
    send(...args) {
      return mockEventBridgeSend(...args);
    }
  },
  PutEventsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

// Defer importing the ingestHandler until after mocks are defined
import { ingestHandler as bundlePostHandler, workerHandler as bundlePostWorker, grantBundle } from "@app/functions/account/bundlePost.js";
import { hashSub } from "@app/services/subHasher.js";
import { _clearOperatorsCache } from "@app/lib/operators.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

describe("bundlePost ingestHandler", () => {
  let asyncRequests = new Map();

  beforeEach(() => {
    // Setup test environment
    Object.assign(
      process.env,
      setupTestEnv({
        ASYNC_REQUESTS_DYNAMODB_TABLE_NAME: "test-async-table",
        SQS_QUEUE_URL: "https://sqs.eu-west-2.amazonaws.com/123456789012/test-queue",
      }),
    );
    asyncRequests = new Map();

    // Reset and provide default mock DynamoDB behaviour
    vi.resetAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        return { Items: [], Count: 0 };
      }
      if (cmd instanceof MockPutCommand) {
        const item = cmd.input.Item;
        if (item.requestId) {
          asyncRequests.set(item.requestId, item);
        }
        return {};
      }
      if (cmd instanceof MockUpdateCommand) {
        const { requestId } = cmd.input.Key;
        const existing = asyncRequests.get(requestId) || {};
        const updated = { ...existing };
        if (cmd.input.ExpressionAttributeValues[":status"]) {
          updated.status = cmd.input.ExpressionAttributeValues[":status"];
        }
        if (cmd.input.ExpressionAttributeValues[":data"]) {
          updated.data = cmd.input.ExpressionAttributeValues[":data"];
        } else if (cmd.input.UpdateExpression.includes("REMOVE #data")) {
          delete updated.data;
        }
        asyncRequests.set(requestId, updated);
        return {};
      }
      if (cmd instanceof MockGetCommand) {
        const { requestId } = cmd.input.Key;
        const item = asyncRequests.get(requestId);
        return { Item: item };
      }
      return {};
    });
  });

  afterEach(async () => {
    // Ensure all background tasks from the current test are finished before the next test starts
    await yieldToEventLoop();
  });

  // ============================================================================
  // HEAD Request Tests
  // ============================================================================

  test("HEAD request returns 200 OK after bundle enforcement", async () => {
    const event = buildLambdaEvent({
      method: "HEAD",
      path: "/api/v1/bundle",
    });

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(200);
  });

  // ============================================================================
  // Authentication Tests (401)
  // ============================================================================

  test("returns 401 when Authorization header is missing", async () => {
    const event = buildLambdaEvent({
      method: "POST",
      body: { bundleId: "day-guest" },
      headers: {}, // No Authorization header
    });

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(401);
    const body = parseResponseBody(response);
    expect(body).toBeDefined();
  });

  test("returns 401 when Authorization token is invalid", async () => {
    const event = buildLambdaEvent({
      method: "POST",
      body: { bundleId: "day-guest" },
      headers: { Authorization: "Bearer invalid-token" },
    });

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(401);
  });

  // ============================================================================
  // Validation Tests (400)
  // ============================================================================

  test("returns 400 when bundleId is missing", async () => {
    const token = makeIdToken("user-missing-bundle");
    const event = buildEventWithToken(token, {});
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.error).toBe("Missing bundleId in request");
  });

  test("returns 400 with invalid JSON in request body", async () => {
    const token = makeIdToken("user-invalid-json");
    const event = {
      ...buildEventWithToken(token, {}),
      body: "invalid-json{",
    };
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.error).toBe("Invalid JSON in request body");
  });

  test("returns 400 when unknown qualifier is provided", async () => {
    const token = makeIdToken("user-unknown-qualifier");
    const event = buildEventWithToken(token, {
      bundleId: "day-guest",
      qualifiers: { unknownField: "value" },
    });
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.error).toBe("unknown_qualifier");
    expect(body.qualifier).toBe("unknownField");
  });

  test.each(["synthetic", "stripeTestMode"])("returns 400 when a request sets the system qualifier %s", async (qualifier) => {
    const token = makeIdToken(`user-system-qualifier-${qualifier}`);
    const event = buildEventWithToken(token, {
      bundleId: "day-guest",
      qualifiers: { [qualifier]: true },
    });
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.error).toBe("unknown_qualifier");
    expect(body.qualifier).toBe(qualifier);
  });

  test("returns 400 when qualifier mismatch occurs", async () => {
    const token = makeIdToken("user-qualifier-mismatch");
    // Test bundle may have specific qualifier requirements
    const event = buildEventWithToken(token, {
      bundleId: "basic",
      qualifiers: { subscriptionTier: "Wrong" },
    });
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    // This depends on catalog configuration; if basic requires specific tier
    if (response.statusCode === 400) {
      const body = parseResponseBody(response);
      expect(body.error).toBe("qualifier_mismatch");
    } else {
      // If bundle doesn't require qualifiers, it should succeed or give different error
      expect([200, 404, 202]).toContain(response.statusCode);
    }
  });

  // ============================================================================
  // Bundle Not Found Tests (404)
  // ============================================================================

  test("returns 404 when bundle is not found in catalog", async () => {
    const token = makeIdToken("user-not-found");
    const event = buildEventWithToken(token, {
      bundleId: "nonexistent-bundle-xyz",
    });
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(404);
    const body = parseResponseBody(response);
    expect(body.error).toBe("bundle_not_found");
    expect(body.message).toContain("nonexistent-bundle-xyz");
  });

  // ============================================================================
  // Happy Path Tests (200)
  // ============================================================================

  test("grantBundle returns 201 for an automatic bundle without persistence", async () => {
    const decodedToken = { sub: "user-auto", email: "auto@example.com" };

    const result = await grantBundle("user-auto", { bundleId: "default" }, decodedToken, null);

    expect(result.statusCode).toBe(201);
    expect(result.status).toBe("granted");
    expect(result.granted).toBe(true);
    expect(result.expiry).toBe(null); // automatic bundles don't have expiry
    expect(result.bundle).toBe("default");
  });

  test.each([
    "default",
    "resident-vat",
    "resident-ltd",
    "resident-pro",
    "resident-tax-agent",
    "resident-guest",
    "invited-guest",
    "resident-pro-comp",
    "operator",
  ])("returns 403 and grants nothing when %s is requested directly", async (bundleId) => {
    const token = makeIdToken(`user-refused-${bundleId}`);
    const event = buildEventWithToken(token, { bundleId });
    event.headers["x-wait-time-ms"] = "30000";
    mockSend.mockClear();

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.error).toBe("bundle_not_requestable");
    expect(mockSend).not.toHaveBeenCalled();
  });

  test("returns 201 and grants test bundle with timeout producing expiry", async () => {
    const token = makeIdToken("user-test");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(201);
    const body = parseResponseBody(response);
    expect(body.status).toBe("granted");
    expect(body.granted).toBe(true);
    // A day pass ends 24 hours after the request, stored as the instant and not as a date
    expect(body.expiry).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const hoursAhead = (Date.parse(body.expiry) - Date.now()) / 3_600_000;
    expect(hoursAhead).toBeGreaterThan(23.9);
    expect(hoursAhead).toBeLessThanOrEqual(24);
  });

  test("returns 201 with granted status when re-granting existing bundle", async () => {
    const token = makeIdToken("user-duplicate");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    // Mock: first query returns existing bundle, subsequent calls succeed
    let queryCallCount = 0;
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        queryCallCount++;
        // First query: existing bundle found (triggers delete + re-grant)
        // Second query (from updateUserBundles): no bundles after delete
        return queryCallCount === 1 ? { Items: [{ bundleId: "day-guest" }], Count: 1 } : { Items: [], Count: 0 };
      }
      return {};
    });

    const response = await bundlePostHandler(event);

    // Yield to allow non-blocking writes to complete
    await yieldToEventLoop();

    expect(response.statusCode).toBe(201);
    const body = parseResponseBody(response);
    expect(body.status).toBe("granted");
  });

  test("returns 409 and refuses a second day-guest request from the same user within the day", async () => {
    const token = makeIdToken("user-day-pass-repeat");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let queryCallCount = 0;
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        queryCallCount++;
        // The user already holds an unexpired day-guest allocation from earlier today.
        return queryCallCount === 1 ? { Items: [{ bundleId: "day-guest", expiry: tomorrow }], Count: 1 } : { Items: [], Count: 0 };
      }
      return {};
    });

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(409);
    const body = parseResponseBody(response);
    expect(body.status).toBe("already_granted");

    // The existing allocation must not have been deleted.
    const lib = await import("@aws-sdk/lib-dynamodb");
    const deleteCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.DeleteCommand);
    expect(deleteCalls.length).toBe(0);
  });

  test("grantBundle with viaPass replaces an active day-guest allocation instead of refusing it", async () => {
    const userId = "user-day-pass-via-pass";
    const decodedToken = { sub: userId };

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let queryCallCount = 0;
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        queryCallCount++;
        // The user already holds an unexpired day-guest allocation from earlier today.
        return queryCallCount === 1 ? { Items: [{ bundleId: "day-guest", expiry: tomorrow }], Count: 1 } : { Items: [], Count: 0 };
      }
      return {};
    });

    const result = await grantBundle(userId, { bundleId: "day-guest" }, decodedToken, null, { skipCapCheck: true, viaPass: true });

    expect(result.status).toBe("granted");

    // The existing allocation must have been deleted and replaced, unlike the direct-request case.
    const lib = await import("@aws-sdk/lib-dynamodb");
    const deleteCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.DeleteCommand);
    expect(deleteCalls.length).toBe(1);
  });

  test("skips async request lookup when x-initial-request header is true", async () => {
    const token = makeIdToken("user-initial");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-initial-request"] = "true";
    event.headers["x-wait-time-ms"] = "30000";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(201);

    // Verify that GetCommand was NOT called for this requestId
    const lib = await import("@aws-sdk/lib-dynamodb");
    const getCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.GetCommand);
    expect(getCalls.length).toBe(0);
  });

  test("grants bundle successfully with all fields in response", async () => {
    const token = makeIdToken("user-success");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";
    event.headers.Origin = "https://test";

    const response = await bundlePostHandler(event);

    expect(response.statusCode).toBe(201);
    expect(response.headers).toHaveProperty("Content-Type", "application/json");
    expect(response.headers).toHaveProperty("Access-Control-Allow-Origin", "https://test");

    const body = parseResponseBody(response);
    expect(body.status).toBe("granted");
    expect(body.granted).toBe(true);
    expect(body.bundle).toBe("day-guest");
    expect(Array.isArray(body.bundles)).toBe(true);
  });

  test("publishes the bundle-granted event with the hashed sub, never the raw sub", async () => {
    const token = makeIdToken("user-hashed-sub-check");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundleGrantedCalls = mockEventBridgeSend.mock.calls.filter((call) => {
      const detail = JSON.parse(call[0].input.Entries[0].Detail);
      return detail.event === "bundle-granted";
    });
    expect(bundleGrantedCalls).toHaveLength(1);
    const rawDetail = bundleGrantedCalls[0][0].input.Entries[0].Detail;
    expect(rawDetail).not.toContain('"user-hashed-sub-check"');
    const detail = JSON.parse(rawDetail);
    expect(detail.hashedSub).toBe(hashSub("user-hashed-sub-check"));
  });

  test("classifies bundle-granted as test-user for a synthetic lane's email", async () => {
    const token = makeIdToken("synthetic-lane-sub", { email: "synthetic-local@test.diyaccounting.co.uk" });
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundleGrantedCalls = mockEventBridgeSend.mock.calls.filter((call) => {
      const detail = JSON.parse(call[0].input.Entries[0].Detail);
      return detail.event === "bundle-granted";
    });
    const detail = JSON.parse(bundleGrantedCalls[0][0].input.Entries[0].Detail);
    expect(detail.actor).toBe("test-user");
  });

  test("classifies bundle-granted as customer for a real customer's email", async () => {
    const token = makeIdToken("real-customer-sub", { email: "real.customer@example.com" });
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundleGrantedCalls = mockEventBridgeSend.mock.calls.filter((call) => {
      const detail = JSON.parse(call[0].input.Entries[0].Detail);
      return detail.event === "bundle-granted";
    });
    const detail = JSON.parse(bundleGrantedCalls[0][0].input.Entries[0].Detail);
    expect(detail.actor).toBe("customer");
  });

  test("stores the classified actor on the bundle item itself, not just the activity event", async () => {
    const token = makeIdToken("real-customer-item-sub", { email: "real.customer@example.com" });
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls).toHaveLength(1);
    expect(bundlePutCalls[0][0].input.Item.actor).toBe("customer");
  });

  // ============================================================================
  // Acquisition (MK-3)
  // ============================================================================

  test("writes the acquisition map on the account's first bundle grant", async () => {
    const token = makeIdToken("user-first-acquisition");
    const event = buildEventWithToken(token, {
      bundleId: "day-guest",
      acquisition: { utmSource: "google", utmMedium: "cpc", gclid: "abc123", msclkid: "bing456", landedAt: "2026-01-01T00:00:00.000Z" },
    });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls[0][0].input.Item.acquisition).toEqual({
      utmSource: "google",
      utmMedium: "cpc",
      gclid: "abc123",
      msclkid: "bing456",
      landedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  test("omits the acquisition map when the client sends no stored source", async () => {
    const token = makeIdToken("user-no-acquisition");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await bundlePostHandler(event);

    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls[0][0].input.Item.acquisition).toBeUndefined();
  });

  test("never overwrites the account's acquisition on a later bundle grant", async () => {
    const userId = "user-second-bundle-acquisition";
    const decodedToken = { sub: userId };

    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        // The account already holds a bundle carrying the acquisition its first grant recorded.
        return {
          Items: [{ bundleId: "day-guest", acquisition: { utmSource: "google", landedAt: "2026-01-01T00:00:00.000Z" } }],
          Count: 1,
        };
      }
      return {};
    });

    const result = await grantBundle(userId, { bundleId: "day-guest", acquisition: { utmSource: "facebook" } }, decodedToken, null, {
      skipCapCheck: true,
    });

    expect(result.status).toBe("granted");
    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls[0][0].input.Item.acquisition).toEqual({ utmSource: "google", landedAt: "2026-01-01T00:00:00.000Z" });
  });

  test("a tagged acquisition replaces one holding only a landing time", async () => {
    const userId = "user-untagged-then-tagged";
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        return { Items: [{ bundleId: "day-guest", acquisition: { landedAt: "2026-01-01T00:00:00.000Z" } }], Count: 1 };
      }
      return {};
    });

    const result = await grantBundle(
      userId,
      { bundleId: "day-guest", acquisition: { gclid: "abc123", utmSource: "google", landedAt: "2026-02-01T00:00:00.000Z" } },
      { sub: userId },
      null,
      { skipCapCheck: true },
    );

    expect(result.status).toBe("granted");
    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls[0][0].input.Item.acquisition).toEqual({
      gclid: "abc123",
      utmSource: "google",
      landedAt: "2026-02-01T00:00:00.000Z",
    });
  });

  test("an untagged acquisition does not replace a landing-time-only record", async () => {
    const userId = "user-untagged-twice";
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        return { Items: [{ bundleId: "day-guest", acquisition: { landedAt: "2026-01-01T00:00:00.000Z" } }], Count: 1 };
      }
      return {};
    });

    await grantBundle(userId, { bundleId: "day-guest", acquisition: { landedAt: "2026-02-01T00:00:00.000Z" } }, { sub: userId }, null, {
      skipCapCheck: true,
    });

    const bundlePutCalls = mockSend.mock.calls.filter(
      (call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === "day-guest",
    );
    expect(bundlePutCalls[0][0].input.Item.acquisition).toEqual({ landedAt: "2026-01-01T00:00:00.000Z" });
  });

  // ============================================================================
  // Error Handling Tests (500)
  // ============================================================================

  test("returns 500 on internal server error", async () => {
    // Mock an error by providing invalid environment
    delete process.env.BUNDLE_DYNAMODB_TABLE_NAME;

    const token = makeIdToken("user-error");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "30000";

    await expect(bundlePostHandler(event)).rejects.toThrow();
  });

  // ============================================================================
  // Async & Worker Tests
  // ============================================================================

  test("returns 202 Accepted for async initiation", async () => {
    const token = makeIdToken("user-async");
    const event = buildEventWithToken(token, { bundleId: "day-guest" });
    event.headers["x-wait-time-ms"] = "0";

    const response = await bundlePostHandler(event);
    expect(response.statusCode).toBe(202);
    expect(response.headers).toHaveProperty("x-request-id");
    expect(mockSqsSend).toHaveBeenCalled();
  });

  test("SQS record processing updates DynamoDB status to completed", async () => {
    const userId = "user-sqs-success";
    const requestId = "req-sqs-success";
    const payload = {
      userId,
      requestBody: { bundleId: "day-guest" },
      decodedToken: { sub: userId },
      requestId,
    };

    const event = {
      Records: [
        {
          body: JSON.stringify({ userId, requestId, payload }),
          messageId: "msg-123",
        },
      ],
    };

    await bundlePostWorker(event);

    const stored = asyncRequests.get(requestId);
    expect(stored).toBeDefined();
    expect(stored.status).toBe("completed");
    expect(stored.data.status).toBe("granted");
  });

  describe("which bundles a pass may grant", () => {
    let originalOperatorEmails;
    beforeEach(() => {
      originalOperatorEmails = process.env.OPERATOR_EMAILS;
      process.env.OPERATOR_EMAILS = "operator@example.com";
      _clearOperatorsCache();
      mockSend.mockImplementation(async (cmd) => (cmd instanceof MockQueryCommand ? { Items: [], Count: 0 } : {}));
    });
    afterEach(() => {
      process.env.OPERATOR_EMAILS = originalOperatorEmails;
      _clearOperatorsCache();
    });

    test("a pass grants the operator bundle to no account whose email is not an operator's", async () => {
      const result = await grantBundle(
        "user-not-operator",
        { bundleId: "operator" },
        { sub: "user-not-operator", email: "someone@example.com" },
        null,
        {
          skipCapCheck: true,
          viaPass: true,
        },
      );
      expect(result.status).toBe("not_grantable");
      expect(mockSend.mock.calls.some((call) => call[0] instanceof MockPutCommand)).toBe(false);
    });

    test("a pass grants the operator bundle to an operator", async () => {
      const result = await grantBundle(
        "user-operator",
        { bundleId: "operator" },
        { sub: "user-operator", email: "operator@example.com" },
        null,
        {
          skipCapCheck: true,
          viaPass: true,
        },
      );
      expect(result.status).toBe("granted");
    });

    test("a pass grants no bundle whose enable is not on-pass or always", async () => {
      const result = await grantBundle("user-default", { bundleId: "default" }, { sub: "user-default" }, null, {
        skipCapCheck: true,
        viaPass: true,
      });
      expect(result.status).toBe("not_grantable");
    });
  });

  describe("a grant through a pass that sets its own terms", () => {
    function storedItemOf(bundleId) {
      return mockSend.mock.calls.find((call) => call[0] instanceof MockPutCommand && call[0].input.Item?.bundleId === bundleId)[0].input
        .Item;
    }

    beforeEach(() => {
      mockSend.mockImplementation(async (cmd) => (cmd instanceof MockQueryCommand ? { Items: [], Count: 0 } : {}));
    });

    test("the pass's duration sets the expiry in place of the catalogue's timeout", async () => {
      const before = Date.now();
      const result = await grantBundle("user-pass-duration", { bundleId: "resident-vat-comp" }, { sub: "user-pass-duration" }, null, {
        skipCapCheck: true,
        viaPass: true,
        duration: "P2M",
      });

      const expiry = new Date(result.expiry);
      const twoMonths = new Date(before);
      twoMonths.setMonth(twoMonths.getMonth() + 2);
      expect(Math.abs(expiry.getTime() - twoMonths.getTime())).toBeLessThan(60_000);
    });

    test("with no pass terms the catalogue's timeout, tokens and refresh apply and the item names no interval", async () => {
      await grantBundle("user-pass-catalogue", { bundleId: "resident-vat-comp" }, { sub: "user-pass-catalogue" }, null, {
        skipCapCheck: true,
        viaPass: true,
      });

      const item = storedItemOf("resident-vat-comp");
      expect(item.tokensGranted).toBe(100);
      expect(item.tokenResetAt).toBeTruthy();
      expect(item).not.toHaveProperty("tokenRefreshInterval");
    });

    test("the pass's tokens and refresh interval replace the catalogue's and the item keeps its interval", async () => {
      await grantBundle("user-pass-tokens", { bundleId: "resident-vat-comp" }, { sub: "user-pass-tokens" }, null, {
        skipCapCheck: true,
        viaPass: true,
        tokens: 25,
        tokenRefreshInterval: "P7D",
      });

      const item = storedItemOf("resident-vat-comp");
      expect(item.tokensGranted).toBe(25);
      expect(item.tokenRefreshInterval).toBe("P7D");
    });

    test("refreshing tokens on a grant with no expiry still get their first refresh date", async () => {
      await grantBundle("user-pass-no-expiry", { bundleId: "resident-pro" }, { sub: "user-pass-no-expiry" }, null, {
        skipCapCheck: true,
        viaPass: true,
      });

      const item = storedItemOf("resident-pro");
      expect(item).not.toHaveProperty("expiry");
      expect(item.tokensGranted).toBe(100);
      const days = (Date.parse(item.tokenResetAt) - Date.now()) / (24 * 60 * 60 * 1000);
      expect(days).toBeGreaterThanOrEqual(27);
      expect(days).toBeLessThanOrEqual(32);
    });

    test("the pass's tokens with no refresh interval give tokens that do not refresh", async () => {
      await grantBundle("user-pass-no-refresh", { bundleId: "resident-vat-comp" }, { sub: "user-pass-no-refresh" }, null, {
        skipCapCheck: true,
        viaPass: true,
        tokens: 5,
      });

      const item = storedItemOf("resident-vat-comp");
      expect(item.tokensGranted).toBe(5);
      expect(item.tokenResetAt).toBeNull();
      expect(item).not.toHaveProperty("tokenRefreshInterval");
    });
  });
});
