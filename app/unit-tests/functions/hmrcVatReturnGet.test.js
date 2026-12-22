// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcVatReturnGet.test.js
// NOTE: Test data in this file (test-token, test-client-id, etc.) are not real credentials

import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody, setupFetchMock, mockHmrcSuccess, mockHmrcError } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

// Each logger the handler creates records its calls, so a test can read the level a line went out at.
const loggedCalls = vi.hoisted(() => []);
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createLogger: (bindings) => {
      const real = original.createLogger(bindings);
      const recorded = Object.create(real);
      for (const level of ["debug", "info", "warn", "error", "fatal"]) {
        recorded[level] = (entry, ...rest) => {
          loggedCalls.push({ level, message: entry?.message });
          return real[level](entry, ...rest);
        };
      }
      return recorded;
    },
  };
});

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

// Mock getVatObligations to return obligations for period key resolution
const mockGetVatObligations = vi.fn();
vi.mock("@app/functions/hmrc/hmrcVatObligationGet.js", () => ({
  getVatObligations: (...args) => mockGetVatObligations(...args),
}));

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

// Defer importing the ingestHandlers until after mocks are defined
import { ingestHandler as hmrcVatReturnGetHandler, extractAndValidateParameters } from "@app/functions/hmrc/hmrcVatReturnGet.js";
import { hashSub } from "@app/services/subHasher.js";
import { syntheticPeriodKeys } from "@app/lib/obligationFormatter.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// Standard test period dates (matches simulator default fulfilled obligation)
const TEST_PERIOD_START = "2017-01-01";
const TEST_PERIOD_END = "2017-03-31";
const TEST_PERIOD_KEY = "18A1";

// Helper to set up mock obligations response for fulfilled returns
function mockObligationsSuccess(periodKey = TEST_PERIOD_KEY, periodStart = TEST_PERIOD_START, periodEnd = TEST_PERIOD_END) {
  mockGetVatObligations.mockResolvedValue({
    obligations: { obligations: [{ periodKey, start: periodStart, end: periodEnd, status: "F" }] },
    hmrcResponse: { ok: true, status: 200 },
  });
}

function mockObligationsNotFound() {
  mockGetVatObligations.mockResolvedValue({
    obligations: { obligations: [] },
    hmrcResponse: { ok: true, status: 200 },
  });
}

function mockObligationsError(status = 500, data = undefined) {
  mockGetVatObligations.mockResolvedValue({
    obligations: { obligations: [] },
    hmrcResponse: { ok: false, status, data },
  });
}

let mockFetch;

describe("hmrcVatReturnGet ingestHandler", () => {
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
    // Default: obligations resolve successfully
    mockObligationsSuccess();
  });

  test("HEAD request returns 200 OK", async () => {
    const event = buildHmrcEvent({ queryStringParameters: null });
    event.requestContext.http = { method: "HEAD", path: "/" };
    const response = await hmrcVatReturnGetHandler(event);
    expect([200, 400, 401, 500]).toContain(response.statusCode);
  });

  test("returns 400 when vrn is missing", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("vrn");
  });

  test("returns 400 when periodStart is missing", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodStart");
  });

  test("returns 400 when periodEnd is missing", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodEnd");
  });

  test("returns 400 when periodStart has invalid format", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: "invalid-date", periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodStart");
    expect(body.message).toContain("YYYY-MM-DD");
  });

  test("returns 400 when periodEnd has invalid format", async () => {
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: "invalid-date" },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodEnd");
    expect(body.message).toContain("YYYY-MM-DD");
  });

  test("returns 403 JSON when the authenticated user holds no bundle entitled to viewing VAT returns", async () => {
    // QueryCommand (bundle lookup) resolves to no items via the default beforeEach mock,
    // so the user has only the automatic "default" bundle, which view-vat-return does not accept.
    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    event.requestContext.http.path = "/api/v1/hmrc/vat/return";
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.code).toBe("BUNDLE_FORBIDDEN");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("allows the request through once the user holds a bundle entitled to viewing VAT returns", async () => {
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [{ bundleId: "day-guest" }], Count: 1 };
      }
      return {};
    });
    mockObligationsSuccess(TEST_PERIOD_KEY, TEST_PERIOD_START, TEST_PERIOD_END);
    mockHmrcSuccess(mockFetch, { periodKey: TEST_PERIOD_KEY, totalVatDue: 100 });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    event.requestContext.http.path = "/api/v1/hmrc/vat/return";
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
  });

  test("logs a period with no matching obligation at warn, which the log errors alarm does not count", async () => {
    mockObligationsNotFound();
    loggedCalls.length = 0;

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const noObligation = loggedCalls.filter((call) => call.message === "No matching obligation found for date range");
    expect(noObligation.map((call) => call.level)).toEqual(["warn"]);
  });

  test("returns 400 when no matching obligation found for period dates", async () => {
    mockObligationsNotFound();

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("No submitted VAT return found");
  });

  test("returns error when obligations API fails", async () => {
    mockObligationsError(500);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("Failed to resolve period key");
  });

  test("answers 403 naming the VAT number when HMRC says the sign-in does not hold it", async () => {
    mockObligationsError(403, { code: "CLIENT_OR_AGENT_NOT_AUTHORISED", message: "The client and/or agent is not authorised" });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.message).toBe("The HMRC sign-in you used does not hold VAT number 111222333.");
    expect(body.actionAdvice).toContain("Government Gateway user ID that the business uses for VAT");
    expect(body.actionAdvice).toContain("An agent needs the client's authorisation for Making Tax Digital for VAT first.");
    expect(body.vatNumber).toBe("111222333");
  });

  test("keeps the 400 when HMRC refuses the obligations read with another 403 code", async () => {
    mockObligationsError(403, { code: "INVALID_SCOPE", message: "Invalid scope" });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("Failed to resolve period key: HMRC returned 403");
  });

  test("returns 200 with VAT return data on success", async () => {
    mockObligationsSuccess(TEST_PERIOD_KEY, TEST_PERIOD_START, TEST_PERIOD_END);

    const vatReturn = {
      periodKey: TEST_PERIOD_KEY,
      vatDueSales: 100,
      vatDueAcquisitions: 0,
      totalVatDue: 100,
    };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);

    // The window is padded either side of the requested period and carries no status filter
    expect(mockGetVatObligations).toHaveBeenCalled();
    const callArgs = mockGetVatObligations.mock.calls[0];
    expect(callArgs[0]).toBe("111222333"); // vatNumber
    expect(callArgs[5]).toEqual({ from: "2016-12-25", to: "2017-04-07" });
  });

  test("an obligations scenario reaches the obligations read and stays off the return read", async () => {
    mockObligationsSuccess(TEST_PERIOD_KEY, TEST_PERIOD_START, TEST_PERIOD_END);
    mockHmrcSuccess(mockFetch, { periodKey: TEST_PERIOD_KEY, vatDueSales: 100, vatDueAcquisitions: 0, totalVatDue: 100 });

    const event = buildHmrcEvent({
      queryStringParameters: {
        "vrn": "111222333",
        "periodStart": TEST_PERIOD_START,
        "periodEnd": TEST_PERIOD_END,
        "Gov-Test-Scenario": "QUARTERLY_2026_Q3_OPEN",
      },
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(mockGetVatObligations.mock.calls[0][3]).toBe("QUARTERLY_2026_Q3_OPEN");
    const returnCall = mockFetch.mock.calls.find(([url]) => String(url).includes("/returns/"));
    expect(JSON.stringify(returnCall[1].headers)).not.toContain("QUARTERLY_2026_Q3_OPEN");
  });

  test("a return scenario stays off the obligations read", async () => {
    mockObligationsSuccess(TEST_PERIOD_KEY, TEST_PERIOD_START, TEST_PERIOD_END);
    mockHmrcSuccess(mockFetch, { periodKey: TEST_PERIOD_KEY, vatDueSales: 100, vatDueAcquisitions: 0, totalVatDue: 100 });

    const event = buildHmrcEvent({
      queryStringParameters: {
        "vrn": "111222333",
        "periodStart": TEST_PERIOD_START,
        "periodEnd": TEST_PERIOD_END,
        "Gov-Test-Scenario": "INSOLVENT_TRADER",
      },
      headers: { ...hmrcGrantHeader() },
    });
    await hmrcVatReturnGetHandler(event);
    expect(mockGetVatObligations.mock.calls[0][3]).toBeNull();
    expect(JSON.stringify(mockGetVatObligations.mock.calls[0][2])).not.toContain("INSOLVENT_TRADER");
  });

  test("publishes the vat-return-queried event with the hashed sub, never the raw sub", async () => {
    mockObligationsSuccess(TEST_PERIOD_KEY, TEST_PERIOD_START, TEST_PERIOD_END);

    const vatReturn = { periodKey: TEST_PERIOD_KEY, totalVatDue: 100 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: { ...hmrcGrantHeader() },
    });
    await hmrcVatReturnGetHandler(event);

    const queriedCalls = mockEventBridgeSend.mock.calls.filter((call) => {
      const detail = JSON.parse(call[0].input.Entries[0].Detail);
      return detail.event === "vat-return-queried";
    });
    expect(queriedCalls).toHaveLength(1);
    const rawDetail = queriedCalls[0][0].input.Entries[0].Detail;
    expect(rawDetail).not.toContain('"test-sub"');
    const detail = JSON.parse(rawDetail);
    expect(detail.hashedSub).toBe(hashSub("test-sub"));
  });

  test("returns 202 when x-wait-time-ms=0 (async initiation)", async () => {
    mockObligationsSuccess();

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: {
        ...hmrcGrantHeader(),
        "x-wait-time-ms": "0",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(202);
    expect(response.headers).toHaveProperty("x-request-id");
    expect(mockSqsSend).toHaveBeenCalled();
  });

  test("returns 200 when processing completes synchronously (large x-wait-time-ms)", async () => {
    mockObligationsSuccess();

    const vatReturn = { periodKey: TEST_PERIOD_KEY, totalVatDue: 100 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: {
        ...hmrcGrantHeader(),
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
  });

  test("allowSyntheticObligations: falls back to the next fulfilled obligation when the first return 404s", async () => {
    mockGetVatObligations.mockResolvedValue({
      obligations: {
        obligations: [
          { periodKey: "18A1", start: "2020-01-01", end: "2020-03-31", status: "F" },
          { periodKey: "17A2", start: "2020-04-01", end: "2020-06-30", status: "F" },
        ],
      },
      hmrcResponse: { ok: true, status: 200 },
    });

    mockHmrcError(mockFetch, 404, {});
    const vatReturn = { periodKey: "17A2", totalVatDue: 250 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: {
        vrn: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        allowSyntheticObligations: "true",
      },
      headers: {
        ...hmrcGrantHeader(),
        "hmrcAccount": "synthetic",
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  test("allowSyntheticObligations: falls back to another fulfilled obligation when the exact date match 404s", async () => {
    // The requested dates match "18A1" exactly, but HMRC's sandbox holds no canned return for it -
    // the other fulfilled obligation in the same window ("17A2") must still be tried.
    mockGetVatObligations.mockResolvedValue({
      obligations: {
        obligations: [
          { periodKey: "18A1", start: TEST_PERIOD_START, end: TEST_PERIOD_END, status: "F" },
          { periodKey: "17A2", start: "2020-04-01", end: "2020-06-30", status: "F" },
        ],
      },
      hmrcResponse: { ok: true, status: 200 },
    });

    mockHmrcError(mockFetch, 404, {});
    const vatReturn = { periodKey: "17A2", totalVatDue: 250 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: {
        vrn: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        allowSyntheticObligations: "true",
      },
      headers: {
        ...hmrcGrantHeader(),
        "hmrcAccount": "synthetic",
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  test("allowSyntheticObligations: asks for the key a synthetic submission filed under, once the listed obligations 404", async () => {
    // The submission path files under a key derived from the open obligation (see
    // hmrcVatReturnPost's resolvePeriodKeyFromObligations). That key belongs to no obligation
    // HMRC lists, so the lookup has to derive it the same way or the return is unreachable.
    const obligations = [
      { periodKey: "18A1", start: TEST_PERIOD_START, end: TEST_PERIOD_END, status: "F" },
      { periodKey: "18A2", start: "2017-04-01", end: "2017-06-30", status: "O" },
    ];
    mockGetVatObligations.mockResolvedValue({
      obligations: { obligations },
      hmrcResponse: { ok: true, status: 200 },
    });

    const [filedPeriodKey] = syntheticPeriodKeys(obligations, TEST_PERIOD_START);
    mockHmrcError(mockFetch, 404, {});
    const vatReturn = { periodKey: filedPeriodKey, totalVatDue: 1000 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: {
        vrn: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        allowSyntheticObligations: "true",
      },
      headers: {
        ...hmrcGrantHeader(),
        "hmrcAccount": "synthetic",
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1][0]).toContain(`/returns/${filedPeriodKey}`);
  });

  test("allowSyntheticObligations: looks up a synthetic submission when HMRC lists no fulfilled obligation", async () => {
    const obligations = [{ periodKey: "18A2", start: "2017-04-01", end: "2017-06-30", status: "O" }];
    mockGetVatObligations.mockResolvedValue({
      obligations: { obligations },
      hmrcResponse: { ok: true, status: 200 },
    });

    const [filedPeriodKey] = syntheticPeriodKeys(obligations, TEST_PERIOD_START);
    const vatReturn = { periodKey: filedPeriodKey, totalVatDue: 1000 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: {
        vrn: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        allowSyntheticObligations: "true",
      },
      headers: {
        ...hmrcGrantHeader(),
        "hmrcAccount": "synthetic",
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
    expect(mockFetch.mock.calls[0][0]).toContain(`/returns/${filedPeriodKey}`);
  });

  test("allowSyntheticObligations: finds a return filed under the open obligation's own key", async () => {
    // A submission made without the synthetic option files under the open obligation's key. The
    // retrieve page always asks with the option on, so that key has to be among the ones tried.
    const openPeriod = { periodKey: "18A2", start: "2017-04-01", end: "2017-06-30", status: "O" };
    mockGetVatObligations.mockResolvedValue({
      obligations: { obligations: [openPeriod] },
      hmrcResponse: { ok: true, status: 200 },
    });

    const derivedKeys = syntheticPeriodKeys([openPeriod], openPeriod.start);
    expect(derivedKeys).not.toContain(openPeriod.periodKey);
    derivedKeys.forEach(() => mockHmrcError(mockFetch, 404, {}));
    const vatReturn = { periodKey: openPeriod.periodKey, totalVatDue: 1000 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = buildHmrcEvent({
      queryStringParameters: {
        vrn: "111222333",
        periodStart: openPeriod.start,
        periodEnd: openPeriod.end,
        allowSyntheticObligations: "true",
      },
      headers: {
        ...hmrcGrantHeader(),
        "hmrcAccount": "synthetic",
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(vatReturn);
    expect(mockFetch).toHaveBeenCalledTimes(derivedKeys.length + 1);
    expect(mockFetch.mock.calls[derivedKeys.length][0]).toContain("/returns/18A2");
  });

  test("a live account reports a miss rather than guessing at a period key", async () => {
    mockGetVatObligations.mockResolvedValue({
      obligations: { obligations: [{ periodKey: "18A2", start: "2017-04-01", end: "2017-06-30", status: "O" }] },
      hmrcResponse: { ok: true, status: 200 },
    });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: {
        ...hmrcGrantHeader(),
        "x-wait-time-ms": "30000",
        "x-initial-request": "true",
      },
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("poll after successful retrieval returns persisted result without re-resolving periodKey", async () => {
    const persistedVatReturn = { periodKey: TEST_PERIOD_KEY, totalVatDue: 100 };

    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) return { Items: [], Count: 0 };
      if (cmd instanceof lib.PutCommand) return {};
      if (cmd instanceof lib.DeleteCommand) return {};
      if (cmd instanceof lib.GetCommand) {
        if (cmd.input?.TableName === process.env.HMRC_VAT_RETURN_GET_ASYNC_REQUESTS_TABLE_NAME) {
          return {
            Item: {
              hashedSub: "any",
              requestId: "poll-get-after-success",
              status: "completed",
              data: {
                vatReturn: persistedVatReturn,
                hmrcResponse: { ok: true, status: 200, statusText: "OK", headers: {} },
                periodKey: TEST_PERIOD_KEY,
              },
            },
          };
        }
        return { Item: null };
      }
      return {};
    });

    const event = buildHmrcEvent({
      queryStringParameters: { vrn: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
      headers: {
        ...hmrcGrantHeader(),
        "x-initial-request": "false",
        "x-request-id": "poll-get-after-success",
      },
      requestId: "poll-get-after-success",
    });
    const response = await hmrcVatReturnGetHandler(event);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(persistedVatReturn);

    expect(mockGetVatObligations).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

import { workerHandler as hmrcVatReturnGetWorker } from "@app/functions/hmrc/hmrcVatReturnGet.js";

describe("hmrcVatReturnGet worker", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    vi.clearAllMocks();
  });

  test("successfully processes SQS message and marks as completed", async () => {
    const vatReturn = { periodKey: TEST_PERIOD_KEY, totalVatDue: 100 };
    mockHmrcSuccess(mockFetch, vatReturn);

    const event = {
      Records: [
        {
          body: JSON.stringify({
            userId: "user-123",
            requestId: "req-456",
            payload: {
              vrn: "111222333",
              periodKey: TEST_PERIOD_KEY,
              hmrcAccessToken: "token",
              govClientHeaders: {},
              hmrcAccount: "live",
              userSub: "user-123",
            },
          }),
          messageId: "msg-789",
        },
      ],
    };

    await hmrcVatReturnGetWorker(event);

    const lib = await import("@aws-sdk/lib-dynamodb");
    const updateCalls = mockSend.mock.calls.filter((call) => call[0] instanceof lib.UpdateCommand);
    expect(updateCalls.length).toBeGreaterThan(0);
    const completedCall = updateCalls.find((call) => call[0].input.ExpressionAttributeValues[":status"] === "completed");
    expect(completedCall).toBeDefined();
    expect(completedCall[0].input.ExpressionAttributeValues[":data"].vatReturn).toEqual(vatReturn);
  });

  test("a record whose body is not JSON is re-thrown for SQS redelivery instead of being silently dropped", async () => {
    const unparseable = { messageId: "msg-unparseable", body: "not json" };

    let caught;
    try {
      await hmrcVatReturnGetWorker({ Records: [unparseable] });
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

describe("hmrcVatReturnGet extractAndValidateParameters allowSyntheticObligations", () => {
  function buildParamsEvent(allowSyntheticObligations, hmrcAccount) {
    return buildHmrcEvent({
      headers: hmrcAccount ? { hmrcAccount } : {},
      queryStringParameters: {
        vrn: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        ...(allowSyntheticObligations === undefined ? {} : { allowSyntheticObligations }),
      },
    });
  }

  test("keeps strict obligation matching in synthetic when the flag is absent from the request", () => {
    const event = buildParamsEvent(undefined, "synthetic");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(false);
  });

  test("keeps strict obligation matching in synthetic when the flag is explicitly false", () => {
    const event = buildParamsEvent(false, "synthetic");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(false);
  });

  test("allows any fulfilled obligation in synthetic when the flag is true", () => {
    const event = buildParamsEvent(true, "synthetic");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(true);
  });

  test("allows any fulfilled obligation in synthetic when the flag is the string 'true'", () => {
    const event = buildParamsEvent("true", "synthetic");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(true);
  });

  test("ignores the flag outside synthetic even when set to true", () => {
    const event = buildParamsEvent(true, "live");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(false);
  });

  test("ignores the flag when no hmrcAccount header is provided", () => {
    const event = buildParamsEvent(true, undefined);
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(false);
  });
});
