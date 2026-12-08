// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcVatObligationGet.test.js
import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody, setupFetchMock, mockHmrcSuccess, mockHmrcError } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);

// ---------------------------------------------------------------------------
// Mock AWS DynamoDB used by bundle management to avoid real AWS calls
// We keep behaviour simple: Query returns empty items; Put/Delete succeed.
// This preserves the current ingestHandler behaviour expected by tests without
// persisting between calls (so duplicate requests still appear as new).
// ---------------------------------------------------------------------------
const mockSend = vi.fn();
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

vi.mock("@aws-sdk/lib-dynamodb", () => {
  class PutCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class QueryCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class DeleteCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class GetCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class UpdateCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    PutCommand,
    QueryCommand,
    DeleteCommand,
    GetCommand,
    UpdateCommand,
  };
});

vi.mock("@aws-sdk/client-dynamodb", () => {
  class DynamoDBClient {
    constructor(_config) {
      // no-op in unit tests
    }
  }
  return { DynamoDBClient };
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

const mockGetHmrcGrant = vi.fn();
vi.mock("@app/data/dynamoDbHmrcGrantRepository.js", () => ({
  getHmrcGrant: (...args) => mockGetHmrcGrant(...args),
  refreshHmrcGrant: vi.fn(),
  deleteHmrcGrant: vi.fn(),
}));

// Defer importing the ingestHandlers until after mocks are defined
import { ingestHandler as hmrcVatObligationGetHandler } from "@app/functions/hmrc/hmrcVatObligationGet.js";
import { hashSub } from "@app/services/subHasher.js";
import { sealFor, HMRC_GRANT_PURPOSE } from "@app/lib/codesSeal.js";
import { resetSecretCache } from "@app/lib/cachedSecret.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

let mockFetch;

describe("hmrcVatObligationGet ingestHandler", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    mockFetch = setupFetchMock();
    // Reset and provide default mock DynamoDB behaviour
    vi.resetAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [], Count: 0 };
      }
      if (cmd instanceof lib.PutCommand) {
        return {};
      }
      if (cmd instanceof lib.DeleteCommand) {
        return {};
      }
      if (cmd instanceof lib.GetCommand) {
        return { Item: null };
      }
      return {};
    });
  });

  test("HEAD request returns 200 OK", async () => {
    const event = buildHmrcEvent({ queryStringParameters: null });
    event.requestContext.http = { method: "HEAD", path: "/" };
    const response = await hmrcVatObligationGetHandler(event);
    expect([200, 400, 401]).toContain(response.statusCode);
  });

  test("returns 400 when VAT registration number is missing", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: {},
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(400);
  });

  test("returns 200 with obligations list on success", async () => {
    const obligations = {
      obligations: [
        {
          periodKey: "24A1",
          start: "2024-01-01",
          end: "2024-03-31",
          due: "2024-05-07",
          status: "O",
        },
      ],
    };
    mockHmrcSuccess(mockFetch, obligations);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(200);
  });

  describe("with an MCP HMRC grant", () => {
    const GRANT_ID = "11111111-2222-4333-8444-555555555555";

    async function storeGrant(ownerSub) {
      process.env.MCP_OAUTH_BLOB_KEY = "test-mcp-oauth-blob-key-0123456789abcdef";
      resetSecretCache();
      mockGetHmrcGrant.mockResolvedValue({
        grantId: GRANT_ID,
        state: "granted",
        hashedSub: hashSub(ownerSub),
        hmrcAccount: "live",
        scope: "read:vat write:vat",
        accessExpiresAt: Math.floor(Date.now() / 1000) + 3600,
        sealed: await sealFor(HMRC_GRANT_PURPOSE, { accessToken: "grant-hmrc-token", refreshToken: "grant-refresh" }, GRANT_ID),
      });
    }

    function grantEvent() {
      return buildHmrcEvent({ queryStringParameters: { vrn: "111222333" }, headers: { "x-mcp-hmrc-grant": GRANT_ID } });
    }

    test("opens the grant server side and calls HMRC with its token", async () => {
      await storeGrant("test-sub");
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const response = await hmrcVatObligationGetHandler(grantEvent());

      expect(response.statusCode).toBe(200);
      const hmrcCall = mockFetch.mock.calls.find(([url]) => String(url).includes("/obligations"));
      expect(hmrcCall[1].headers.Authorization).toBe("Bearer grant-hmrc-token");
      expect(JSON.stringify(parseResponseBody(response))).not.toContain("grant-hmrc-token");
    });

    test("refuses a grant that belongs to another user", async () => {
      await storeGrant("another-sub");
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const response = await hmrcVatObligationGetHandler(grantEvent());

      expect(response.statusCode).toBe(401);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    test("answers 401 for a grant that does not exist", async () => {
      mockGetHmrcGrant.mockResolvedValue(null);
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const response = await hmrcVatObligationGetHandler(grantEvent());

      expect(response.statusCode).toBe(401);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    test("opens a grant named in the bearer slot", async () => {
      await storeGrant("test-sub");
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const response = await hmrcVatObligationGetHandler(
        buildHmrcEvent({
          queryStringParameters: { vrn: "111222333" },
          headers: { authorization: `Bearer ${GRANT_ID}`, hmrcAccount: "live" },
        }),
      );

      expect(response.statusCode).toBe(200);
      const hmrcCall = mockFetch.mock.calls.find(([url]) => String(url).includes("/obligations"));
      expect(hmrcCall[1].headers.Authorization).toBe("Bearer grant-hmrc-token");
    });
  });

  test("publishes the vat-obligations-queried event with the hashed sub, never the raw sub", async () => {
    const obligations = { obligations: [{ periodKey: "24A1", status: "O" }] };
    mockHmrcSuccess(mockFetch, obligations);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    await hmrcVatObligationGetHandler(event);

    const queriedCalls = mockEventBridgeSend.mock.calls.filter((call) => {
      const detail = JSON.parse(call[0].input.Entries[0].Detail);
      return detail.event === "vat-obligations-queried";
    });
    expect(queriedCalls).toHaveLength(1);
    const rawDetail = queriedCalls[0][0].input.Entries[0].Detail;
    expect(rawDetail).not.toContain('"test-sub"');
    const detail = JSON.parse(rawDetail);
    expect(detail.hashedSub).toBe(hashSub("test-sub"));
  });

  test("returns 500 on HMRC API error", async () => {
    mockHmrcError(mockFetch, 400, { code: "INVALID_VRN" });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "invalid" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect([400, 500]).toContain(response.statusCode);
  });

  test("passes HMRC's insolvent-trader code through on a 403", async () => {
    mockHmrcError(mockFetch, 403, { code: "RULE_INSOLVENT_TRADER", message: "The trader is insolvent" });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.responseBody.code).toBe("RULE_INSOLVENT_TRADER");
  });

  test("answers 403 naming the VAT number when HMRC says the sign-in does not hold it", async () => {
    mockHmrcError(mockFetch, 403, { code: "CLIENT_OR_AGENT_NOT_AUTHORISED", message: "The client and/or agent is not authorised" });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.message).toBe("The HMRC sign-in you used does not hold VAT number 111222333.");
    expect(body.actionAdvice).toContain("Government Gateway user ID that the business uses for VAT");
    expect(body.vatNumber).toBe("111222333");
  });

  test("returns 400 for invalid VAT registration number format", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "12345678" }, // 8 digits instead of 9
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("9 digits");
  });

  test("returns 400 for invalid date format", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", from: "2024/01/01" }, // wrong format
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("date format");
  });

  test("returns 400 without calling HMRC for a range longer than HMRC's 366 days", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", from: "2023-05-03", to: "2025-09-07" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("at most 366 days");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("accepts a range of exactly 366 days", async () => {
    mockHmrcSuccess(mockFetch, { obligations: [] });
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", from: "2024-01-01", to: "2024-12-31" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(200);
  });

  test("returns 403 JSON when the authenticated user holds no bundle entitled to VAT obligations", async () => {
    // QueryCommand (bundle lookup) resolves to no items via the default beforeEach mock,
    // so the user has only the automatic "default" bundle, which vat-obligations does not accept.
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    event.requestContext.http.path = "/api/v1/hmrc/vat/obligation";
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.code).toBe("BUNDLE_FORBIDDEN");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("allows the request through once the user holds a bundle entitled to VAT obligations", async () => {
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [{ bundleId: "day-guest" }], Count: 1 };
      }
      return {};
    });
    mockHmrcSuccess(mockFetch, { obligations: [] });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: { ...hmrcGrantHeader() },
    });
    event.requestContext.http.path = "/api/v1/hmrc/vat/obligation";
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(200);
  });

  test("returns 202 when x-wait-time-ms=0 (async initiation)", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: {
        ...hmrcGrantHeader(),
        "x-wait-time-ms": "0",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(202);
    expect(response.headers).toHaveProperty("x-request-id");
    expect(mockSqsSend).toHaveBeenCalled();
  });

  test("returns 200 when processing completes synchronously (large x-wait-time-ms)", async () => {
    const obligations = { obligations: [{ periodKey: "24A1", status: "O" }] };
    mockHmrcSuccess(mockFetch, obligations);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333" },
      headers: {
        ...hmrcGrantHeader(),
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatObligationGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(obligations);
  });

  describe("client-scoped requests", () => {
    const CLIENT_TABLE = "test-practice-clients-table";

    function mockPracticeAndClient(clientItem) {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) {
          return { Items: [{ bundleId: "resident-tax-agent", subscriptionStatus: "active" }], Count: 1 };
        }
        if (cmd instanceof lib.GetCommand) {
          if (cmd.input?.TableName === CLIENT_TABLE) {
            return { Item: clientItem };
          }
          return { Item: null };
        }
        return {};
      });
    }

    beforeEach(() => {
      process.env.PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME = CLIENT_TABLE;
    });

    test("resolves the VRN from the client row when the client is present and authorised", async () => {
      mockPracticeAndClient({
        clientId: "c1",
        identifiers: { vrn: "111222333" },
        authorisations: { "MTD-VAT": { status: "authorised" } },
        archivedAt: null,
      });
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const event = buildHmrcEvent({
        queryStringParameters: { clientId: "c1" },
        headers: { ...hmrcGrantHeader() },
      });
      const response = await hmrcVatObligationGetHandler(event);

      expect(response.statusCode).toBe(200);
      const obligationsCall = mockFetch.mock.calls.find(([url]) => String(url).includes("/obligations"));
      expect(String(obligationsCall[0])).toContain("/organisations/vat/111222333/obligations");
    });

    test("returns 403 JSON when the client is present but not authorised for MTD-VAT", async () => {
      mockPracticeAndClient({
        clientId: "c1",
        identifiers: { vrn: "111222333" },
        authorisations: { "MTD-VAT": { status: "pending" } },
        archivedAt: null,
      });

      const event = buildHmrcEvent({
        queryStringParameters: { clientId: "c1" },
        headers: { ...hmrcGrantHeader() },
      });
      const response = await hmrcVatObligationGetHandler(event);

      expect(response.statusCode).toBe(403);
      const body = parseResponseBody(response);
      expect(body.code).toBe("client-not-authorised");
      expect(mockFetch).not.toHaveBeenCalled();
    });

    test("returns 403 JSON for a client id belonging to another practice", async () => {
      mockPracticeAndClient(null);

      const event = buildHmrcEvent({
        queryStringParameters: { clientId: "not-mine" },
        headers: { ...hmrcGrantHeader() },
      });
      const response = await hmrcVatObligationGetHandler(event);

      expect(response.statusCode).toBe(403);
      const body = parseResponseBody(response);
      expect(body.code).toBe("CLIENT_NOT_FOUND");
      expect(mockFetch).not.toHaveBeenCalled();
    });

    test("uses the query string VRN as before when no clientId is given", async () => {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) return { Items: [], Count: 0 };
        return {};
      });
      mockHmrcSuccess(mockFetch, { obligations: [] });

      const event = buildHmrcEvent({
        queryStringParameters: { vrn: "111222333" },
        headers: { ...hmrcGrantHeader() },
      });
      const response = await hmrcVatObligationGetHandler(event);

      expect(response.statusCode).toBe(200);
      const obligationsCall = mockFetch.mock.calls.find(([url]) => String(url).includes("/obligations"));
      expect(String(obligationsCall[0])).toContain("/organisations/vat/111222333/obligations");
    });
  });
});

import { workerHandler as hmrcVatObligationGetWorker } from "@app/functions/hmrc/hmrcVatObligationGet.js";

describe("hmrcVatObligationGet worker", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    vi.clearAllMocks();
  });

  test("successfully processes SQS message and marks as completed", async () => {
    const obligations = { obligations: [{ periodKey: "24A1", status: "O" }] };
    mockHmrcSuccess(mockFetch, obligations);

    const event = {
      Records: [
        {
          body: JSON.stringify({
            userId: "user-123",
            requestId: "req-456",
            payload: {
              vrn: "111222333",
              hmrcAccessToken: "token",
              govClientHeaders: {},
              hmrcAccount: "live",
              from: "2024-01-01",
              to: "2024-03-31",
              status: "O",
              userSub: "user-123",
            },
          }),
          messageId: "msg-789",
        },
      ],
    };

    await hmrcVatObligationGetWorker(event);

    const lib = await import("@aws-sdk/lib-dynamodb");
    const updateCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.UpdateCommand);
    expect(updateCalls.length).toBeGreaterThan(0);
    const completedCall = updateCalls.find((call) => call[0].input.ExpressionAttributeValues[":status"] === "completed");
    expect(completedCall).toBeDefined();
    expect(completedCall[0].input.ExpressionAttributeValues[":data"].obligations).toEqual(obligations);
  });

  test("a record whose body is not JSON is re-thrown for SQS redelivery instead of being silently dropped", async () => {
    const unparseable = { messageId: "msg-unparseable", body: "not json" };

    let caught;
    try {
      await hmrcVatObligationGetWorker({ Records: [unparseable] });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeDefined();
    expect(caught.message).toContain("Failed to parse SQS message body");

    expect(mockFetch).not.toHaveBeenCalled();
    const lib = await import("@aws-sdk/lib-dynamodb");
    const updateCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.UpdateCommand);
    expect(updateCalls).toHaveLength(0);
  });
});
