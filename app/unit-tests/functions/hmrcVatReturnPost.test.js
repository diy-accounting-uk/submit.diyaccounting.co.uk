// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcVatReturnPost.test.js
// NOTE: Test data in this file (test-token, test-client-id, etc.) are not real credentials

import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";
import { setupTestEnv, parseResponseBody, setupFetchMock, mockHmrcSuccess, mockHmrcError } from "@app/test-helpers/mockHelpers.js";
import {
  mockSend,
  mockLibDynamoDb,
  mockClientDynamoDb,
  MockQueryCommand,
  MockPutCommand,
  MockGetCommand,
  MockUpdateCommand,
} from "@app/test-helpers/dynamoDbMock.js";

// ---------------------------------------------------------------------------
// Mock AWS DynamoDB used by bundle management to avoid real AWS calls
// ---------------------------------------------------------------------------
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

// Mock getVatObligations to return obligations for period key resolution
const mockGetVatObligations = vi.fn();
vi.mock("@app/functions/hmrc/hmrcVatObligationGet.js", () => ({
  getVatObligations: (...args) => mockGetVatObligations(...args),
}));

// Mock token enforcement to always allow submissions in unit tests
vi.mock("@app/services/tokenEnforcement.js", () => ({
  hasTokensForActivity: vi.fn().mockResolvedValue({ available: true, cost: 1 }),
  chargeTokenOnSuccess: vi.fn().mockResolvedValue({ consumed: true, tokensRemaining: 2, cost: 1 }),
}));

// The due list row a filed return closes.
const mockCloseVatReturnRow = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({ closeVatReturnRow: (...args) => mockCloseVatReturnRow(...args) }));

// Defer importing the ingestHandlers until after mocks are defined
const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({ requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args) }));

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);

import {
  ingestHandler as hmrcVatReturnPostHandler,
  extractAndValidateParameters,
  closeDueListVatRow,
  DUE_LIST_ROW_CLOSE_LIMIT_MS,
} from "@app/functions/hmrc/hmrcVatReturnPost.js";
import { HmrcTimeoutError } from "@app/services/hmrcApi.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockFetch = setupFetchMock();

// Standard test period dates (matches simulator default open obligation)
const TEST_PERIOD_START = "2017-04-01";
const TEST_PERIOD_END = "2017-06-30";
// The VAT form fills the boxes from records and sends how; the route refuses a return that names none.
const RECORDS_FILL = { route: "diya-gl-book", fileName: "book.diya-gl.zip", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END };
const TEST_PERIOD_KEY = "18A2";

// Helper to set up mock obligations response
// Note: getVatObligations returns { obligations: hmrcResponse.data } where hmrcResponse.data is the HMRC JSON body { obligations: [...] }
function mockObligationsSuccess(periodKey = TEST_PERIOD_KEY, periodStart = TEST_PERIOD_START, periodEnd = TEST_PERIOD_END) {
  mockGetVatObligations.mockResolvedValue({
    obligations: { obligations: [{ periodKey, start: periodStart, end: periodEnd, status: "O" }] },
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

describe("hmrcVatReturnPost ingestHandler", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    // Reset and provide default mock DynamoDB behaviour
    vi.clearAllMocks();
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        return { Items: [], Count: 0 };
      }
      if (cmd instanceof MockPutCommand) {
        return {};
      }
      if (cmd instanceof MockUpdateCommand) {
        return {};
      }
      if (cmd instanceof MockGetCommand) {
        return { Item: null };
      }
      return {};
    });
    // Default: obligations resolve successfully
    mockObligationsSuccess();
    mockCloseVatReturnRow.mockResolvedValue({ matched: 0, closed: false });
  });

  test("HEAD request returns 200 OK", async () => {
    const event = buildHmrcEvent({ body: null });
    event.requestContext.http = { method: "HEAD", path: "/" };
    const response = await hmrcVatReturnPostHandler(event);
    expect([200, 400, 401]).toContain(response.statusCode);
  });

  test("returns 400 when vatNumber is missing", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("vatNumber");
  });

  test("returns 400 when periodStart is missing", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "111222333", periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodStart");
  });

  test("returns 400 when periodEnd is missing", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodEnd");
  });

  test("returns 400 when vatDue is missing", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
  });

  test("returns 400 when accessToken is missing", async () => {
    const event = buildHmrcEvent({
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
  });

  test("returns 400 when vatNumber has invalid format", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "12345678", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL }, // 8 digits instead of 9
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("vatNumber");
    expect(body.message).toContain("9 digits");
  });

  test("returns 400 when periodStart has invalid format", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "111222333", periodStart: "invalid-date", periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodStart");
    expect(body.message).toContain("YYYY-MM-DD");
  });

  test("returns 400 when periodEnd has invalid format", async () => {
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: "invalid-date", vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("periodEnd");
    expect(body.message).toContain("YYYY-MM-DD");
  });

  test("answers a JSON 504 when HMRC does not answer the obligation lookup in time", async () => {
    mockGetVatObligations.mockRejectedValue(new HmrcTimeoutError("GET", "/organisations/vat/111222333/obligations", 25000));

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(504);
    const body = parseResponseBody(response);
    expect(body.message).toContain("HMRC did not answer in time");
    expect(body.message).toContain("try again");
  });

  test("logs a period with no matching obligation at warn, which the log errors alarm does not count", async () => {
    mockObligationsNotFound();
    loggedCalls.length = 0;

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const noObligation = loggedCalls.filter((call) => call.message === "No matching obligation found for date range");
    expect(noObligation.map((call) => call.level)).toEqual(["warn"]);
  });

  test("returns 400 when no matching obligation found for period dates", async () => {
    mockObligationsNotFound();

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("No open VAT obligation found");
  });

  test("refuses figures that count from a day that HMRC's period does not start on, however near", async () => {
    mockObligationsSuccess();
    const periodStart = "2017-04-03";
    const fillSource = { ...RECORDS_FILL, periodStart };
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("HMRC is expecting a return for");
  });

  test("takes figures that count from the day that HMRC's first period starts on", async () => {
    const periodStart = "2017-04-03";
    mockObligationsSuccess(TEST_PERIOD_KEY, periodStart);
    mockHmrcSuccess(mockFetch, {
      formBundleNumber: "123456789012",
      chargeRefNumber: "XM002610011594",
      processingDate: "2017-08-05T12:00:00.000Z",
    });
    const fillSource = { ...RECORDS_FILL, periodStart };
    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource },
    });
    expect((await hmrcVatReturnPostHandler(event)).statusCode).toBe(200);
  });

  test("names the periods HMRC is expecting when the requested one does not match", async () => {
    mockGetVatObligations.mockResolvedValue({
      obligations: {
        obligations: [{ periodKey: "18A3", start: "2017-07-01", end: "2017-09-30", status: "O" }],
      },
      hmrcResponse: { ok: true, status: 200 },
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("No open VAT obligation found");
    expect(body.message).toMatch(/1 Jul 2017 to 30 Sept? 2017/);
  });

  test("reports the period as already filed when HMRC has fulfilled it since the last attempt", async () => {
    mockGetVatObligations.mockResolvedValue({
      obligations: {
        obligations: [{ periodKey: TEST_PERIOD_KEY, start: TEST_PERIOD_START, end: TEST_PERIOD_END, status: "F", received: "2017-08-05" }],
      },
      hmrcResponse: { ok: true, status: 200 },
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(409);
    const body = parseResponseBody(response);
    expect(body.reason).toBe("obligation_already_fulfilled");
    expect(body.userMessage).toContain("1 Apr 2017 to 30 Jun 2017");
    expect(body.userMessage).toContain("already been submitted to HMRC");
    expect(body.userMessage).toContain("5 Aug 2017");
    expect(body.actionAdvice).toContain("receipts page");

    // A period HMRC has already accepted must not be sent again.
    const returnPosts = mockFetch.mock.calls.filter(([url]) => String(url).includes("/returns"));
    expect(returnPosts).toHaveLength(0);
  });

  test("matches the obligation when each entered boundary of a person's own spreadsheet is a day out", async () => {
    mockObligationsSuccess("18A2", TEST_PERIOD_START, TEST_PERIOD_END);
    mockHmrcSuccess(mockFetch, {
      formBundleNumber: "123456789012",
      chargeRefNumber: "XM002610011594",
      processingDate: "2017-08-05T12:00:00.000Z",
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        vatNumber: "111222333",
        periodStart: "2017-04-02",
        periodEnd: "2017-07-01",
        vatDue: 100,
        fillSource: { ...RECORDS_FILL, route: "own-spreadsheet", periodStart: "2017-04-02", periodEnd: "2017-07-01" },
      },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(200);
    const returnPost = mockFetch.mock.calls.find(([url]) => String(url).includes("/returns"));
    expect(JSON.parse(returnPost[1].body).periodKey).toBe("18A2");
  });

  test("returns error when obligations API fails", async () => {
    mockObligationsError(500);

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("Failed to resolve period key");
  });

  test("answers 403 naming the VAT number when HMRC says the sign-in does not hold it", async () => {
    mockObligationsError(403, { code: "CLIENT_OR_AGENT_NOT_AUTHORISED", message: "The client and/or agent is not authorised" });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.message).toBe("The HMRC sign-in you used does not hold VAT number 111222333.");
    expect(body.actionAdvice).toContain("Check the VAT number");
    expect(body.actionAdvice).toContain("An agent needs the client's authorisation for Making Tax Digital for VAT first.");
    expect(body.responseBody.code).toBe("CLIENT_OR_AGENT_NOT_AUTHORISED");
    expect(body.vatNumber).toBe("111222333");
  });

  test("keeps the 400 when HMRC refuses the obligations read with another 403 code", async () => {
    mockObligationsError(403, { code: "INVALID_SCOPE", message: "Invalid scope" });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("Failed to resolve period key: HMRC returned 403");
  });

  test("resolves periodKey from obligations and returns 200 on successful submission", async () => {
    mockObligationsSuccess("18A2", TEST_PERIOD_START, TEST_PERIOD_END);

    const receipt = {
      formBundleNumber: "123456789012",
      chargeRefNumber: "XM002610011594",
      processingDate: "2023-01-01T12:00:00.000Z",
    };
    mockHmrcSuccess(mockFetch, receipt);

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        vatNumber: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(200);
    const body = parseResponseBody(response);
    expect(body).toHaveProperty("receipt");
    expect(body).toHaveProperty("receiptId");

    // Verify getVatObligations was called
    expect(mockGetVatObligations).toHaveBeenCalled();
    // Verify key parameters
    const callArgs = mockGetVatObligations.mock.calls[0];
    expect(callArgs[0]).toBe("111222333"); // vatNumber
    expect(callArgs[1]).toBe("test-token"); // hmrcAccessToken
    // The window is padded either side of the requested period and carries no status filter,
    // so a period already filed comes back as fulfilled rather than as an empty result.
    expect(callArgs[5]).toEqual({ from: "2017-03-25", to: "2017-07-07" });

    // Verify receipt was persisted to DynamoDB
    const lib = await import("@aws-sdk/lib-dynamodb");
    const putCalls = mockSend.mock.calls.filter((call) => {
      return call[0] instanceof lib.PutCommand && call[0].input.TableName === process.env.RECEIPTS_DYNAMODB_TABLE_NAME;
    });
    expect(putCalls.length).toBeGreaterThan(0);
    const receiptItem = putCalls[0][0].input.Item;
    expect(receiptItem.receipt).toEqual({
      ...receipt,
      vrn: "111222333",
      fillSource: RECORDS_FILL,
      receiptKind: "vat-return",
      receiptPeriod: { start: TEST_PERIOD_START, end: TEST_PERIOD_END },
    });
    expect(receiptItem.receiptId).toContain(receipt.formBundleNumber);

    expect(mockRequestCustomerEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "submission-receipt",
        synthetic: false,
        data: expect.objectContaining({ receiptId: body.receiptId, receiptKind: "vat-return" }),
      }),
    );
  });

  describe("the due list row a filed return closes", () => {
    const receipt = { formBundleNumber: "123456789012", chargeRefNumber: "XM002610011594", processingDate: "2023-01-01T12:00:00.000Z" };
    const filingEvent = (body = {}) =>
      buildHmrcEvent({
        headers: hmrcGrantHeader("test-token"),
        body: {
          vatNumber: "111222333",
          periodStart: TEST_PERIOD_START,
          periodEnd: TEST_PERIOD_END,
          vatDue: 100,
          fillSource: RECORDS_FILL,
          ...body,
        },
      });

    async function storedReceipts() {
      const lib = await import("@aws-sdk/lib-dynamodb");
      return mockSend.mock.calls
        .filter(([cmd]) => cmd instanceof lib.PutCommand && cmd.input.TableName === process.env.RECEIPTS_DYNAMODB_TABLE_NAME)
        .map(([cmd]) => cmd.input.Item);
    }

    test("closes the account's row for the period the return covers, after the receipt is stored", async () => {
      mockHmrcSuccess(mockFetch, receipt);

      const response = await hmrcVatReturnPostHandler(filingEvent());

      expect(response.statusCode).toBe(200);
      expect(mockCloseVatReturnRow).toHaveBeenCalledTimes(1);
      expect(mockCloseVatReturnRow).toHaveBeenCalledWith(expect.any(String), TEST_PERIOD_END);
      expect(await storedReceipts()).toHaveLength(1);
    });

    test("leaves a practice's own list as it is when the practice files for a client", async () => {
      await closeDueListVatRow("practice-sub", TEST_PERIOD_END, "client-1");
      expect(mockCloseVatReturnRow).not.toHaveBeenCalled();
    });

    test("stops waiting for a row close that does not answer within the limit", async () => {
      vi.useFakeTimers();
      try {
        mockCloseVatReturnRow.mockReturnValue(new Promise(() => {}));
        let settled = false;
        const closing = closeDueListVatRow("user-1", TEST_PERIOD_END).then(() => (settled = true));

        await vi.advanceTimersByTimeAsync(DUE_LIST_ROW_CLOSE_LIMIT_MS - 1);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await closing;
        expect(settled).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    test("answers the same 200 and stores the same receipt when the row close throws", async () => {
      mockHmrcSuccess(mockFetch, receipt);
      const answered = parseResponseBody(await hmrcVatReturnPostHandler(filingEvent()));
      const firstReceipt = (await storedReceipts())[0];
      mockSend.mockClear();
      mockCloseVatReturnRow.mockRejectedValue(new Error("the due list table is not there"));
      mockHmrcSuccess(mockFetch, receipt);

      const response = await hmrcVatReturnPostHandler(filingEvent());

      expect(response.statusCode).toBe(200);
      const body = parseResponseBody(response);
      expect(body.receipt).toEqual(answered.receipt);
      expect(body.receiptId).toContain(receipt.formBundleNumber);
      const [stored] = await storedReceipts();
      expect(stored.receipt).toEqual(firstReceipt.receipt);
      expect(stored.receiptId).toBe(body.receiptId);
    });
  });

  test("returns 500 when HMRC answers a 5xx, which leaves it unknown whether HMRC has the return", async () => {
    mockObligationsSuccess();
    mockHmrcError(mockFetch, 500, { code: "INTERNAL_SERVER_ERROR" });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        vatNumber: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(500);
  });

  test("returns user-friendly error message for HMRC error codes", async () => {
    mockObligationsSuccess();
    mockHmrcError(mockFetch, 400, { code: "DUPLICATE_SUBMISSION", message: "Duplicate submission" });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        vatNumber: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    // The error details are in the response body
    expect(body).toHaveProperty("userMessage");
    expect(body).toHaveProperty("actionAdvice");
    expect(body.userMessage).toContain("already been submitted");
    expect(body.actionAdvice).toContain("contact HMRC");
  });

  // A return as the form sends it, with the scenario the developer section picks.
  const returnEvent = (headers = {}, requestId = undefined) =>
    buildHmrcEvent({
      headers: { ...hmrcGrantHeader("test-token"), ...headers },
      ...(requestId ? { requestId } : {}),
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });

  test.each([
    [400, { code: "VRN_INVALID", message: "The provided VRN is invalid" }, 400, "The VAT registration number is not valid"],
    [400, { code: "PERIOD_KEY_INVALID", message: "Invalid period key" }, 400, "The period key is not valid"],
    [400, { code: "INVALID_REQUEST", message: "Invalid request" }, 400, "HMRC could not read the request that Submit sent"],
    [
      400,
      { code: "INVALID_REQUEST", message: "Invalid request", errors: [{ code: "VAT_NET_VALUE", message: "netVatDue is wrong" }] },
      400,
      "Box 5 is not the difference between box 3 and box 4",
    ],
    [
      401,
      { code: "INVALID_CREDENTIALS", message: "Invalid Authentication information" },
      400,
      "The authentication credentials are not valid",
    ],
    [
      403,
      {
        code: "BUSINESS_ERROR",
        message: "Business validation error",
        errors: [{ code: "DUPLICATE_SUBMISSION", message: "The VAT return was already submitted for the given period." }],
      },
      403,
      "This VAT return has already been submitted",
    ],
    [403, { code: "RULE_INSOLVENT_TRADER", message: "The Trader is insolvent" }, 403, "This VAT registration is for an insolvent trader"],
  ])("answers HMRC's %i refusal %o as a refusal, with HMRC's status and code", async (hmrcStatus, hmrcBody, status, userMessage) => {
    mockObligationsSuccess();
    mockHmrcError(mockFetch, hmrcStatus, hmrcBody);

    const response = await hmrcVatReturnPostHandler(returnEvent());

    expect(response.statusCode).toBe(status);
    expect(parseResponseBody(response)).toMatchObject({ hmrcResponseCode: hmrcStatus, responseBody: hmrcBody, userMessage });
  });

  test.each([
    ["INVALID_VRN", null],
    ["DUPLICATE_SUBMISSION", null],
    ["INSOLVENT_TRADER", null],
    ["QUARTERLY_2026_Q3_OPEN", "QUARTERLY_2026_Q3_OPEN"],
    ["MONTHLY_NONE_MET", "MONTHLY_NONE_MET"],
  ])("the scenario %s goes to the obligations lookup as %s", async (scenario, lookedUpWith) => {
    mockObligationsSuccess();
    mockHmrcSuccess(mockFetch, { formBundleNumber: "123456789012", processingDate: "2023-01-01T12:00:00.000Z" });

    await hmrcVatReturnPostHandler(returnEvent({ "Gov-Test-Scenario": scenario }));

    const [, , lookupHeaders, lookupScenario] = mockGetVatObligations.mock.calls[0];
    expect(lookupScenario).toBe(lookedUpWith);
    expect(lookupHeaders["Gov-Test-Scenario"]).toBe(lookedUpWith ?? undefined);
    const filing = mockFetch.mock.calls.find(([url]) => String(url).includes("/returns"));
    expect(filing[1].headers["Gov-Test-Scenario"]).toBe(scenario);
  });

  function storedRequest(status, data) {
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) return { Items: [], Count: 0 };
      const ofRequests = cmd.input?.TableName === process.env.HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME;
      if (cmd instanceof MockGetCommand) return { Item: ofRequests ? { hashedSub: "any", requestId: "poll-1", status, data } : null };
      return {};
    });
  }
  const poll = () => hmrcVatReturnPostHandler(returnEvent({ "x-initial-request": "false", "x-request-id": "poll-1" }, "poll-1"));

  test("a poll answers a refusal that the worker stored as the same refusal", async () => {
    const hmrcResponseBody = { code: "PERIOD_KEY_INVALID", message: "Invalid period key" };
    storedRequest("completed", { hmrcResponse: { ok: false, status: 400, headers: {} }, hmrcResponseBody, periodKey: TEST_PERIOD_KEY });

    const response = await poll();

    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response)).toMatchObject({ hmrcResponseCode: 400, responseBody: hmrcResponseBody });
  });

  test("a poll answers a request that failed with no answer from HMRC as a failure, never as a filed return", async () => {
    storedRequest("failed", { statusCode: 500, message: "HMRC did not answer POST within 20000 ms" });

    const response = await poll();

    expect(response.statusCode).toBe(500);
    expect(parseResponseBody(response)).not.toHaveProperty("hmrcResponseCode");
  });

  test("poll after successful submission returns persisted result without re-resolving periodKey", async () => {
    // Background: HMRC flips obligation status O→F right after submission, so re-resolving
    // the periodKey on a poll would 404 and surface a phantom "Failed to resolve period key"
    // error to the customer. The handler must short-circuit on polls with a persisted record.
    const persistedReceipt = {
      formBundleNumber: "096056627239",
      processingDate: "2026-05-11T14:01:01.000Z",
      paymentIndicator: "BANK",
    };

    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) return { Items: [], Count: 0 };
      if (cmd instanceof MockPutCommand) return {};
      if (cmd instanceof MockUpdateCommand) return {};
      if (cmd instanceof MockGetCommand) {
        // Return a persisted "completed" record for the async-request lookup.
        if (cmd.input?.TableName === process.env.HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME) {
          return {
            Item: {
              hashedSub: "any",
              requestId: "poll-after-success",
              status: "completed",
              data: {
                receipt: persistedReceipt,
                hmrcResponse: { ok: true, status: 200, statusText: "OK", headers: {} },
                hmrcResponseBody: persistedReceipt,
                periodKey: "26A1",
                receiptId: "2026-05-11T14:01:01.000Z-096056627239",
              },
            },
          };
        }
        return { Item: null };
      }
      return {};
    });

    const event = buildHmrcEvent({
      headers: { ...hmrcGrantHeader("test-token"), "x-initial-request": "false", "x-request-id": "poll-after-success" },
      requestId: "poll-after-success",
      body: {
        vatNumber: "860611051",
        periodStart: "2026-02-01",
        periodEnd: "2026-04-30",
        vatDue: 100,
        fillSource: { ...RECORDS_FILL, periodStart: "2026-02-01", periodEnd: "2026-04-30" },
      },
    });

    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(200);
    const body = parseResponseBody(response);
    expect(body.receipt).toEqual(persistedReceipt);
    expect(body.receiptId).toBe("2026-05-11T14:01:01.000Z-096056627239");

    // Critical: obligations endpoint must NOT be called on a poll with a persisted record.
    expect(mockGetVatObligations).not.toHaveBeenCalled();
    // And no HMRC POST should be issued.
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("hmrcVatReturnPost client-scoped requests", () => {
  const CLIENT_TABLE = "test-practice-clients-table";

  function mockPracticeAndClient(clientItem) {
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) {
        return { Items: [{ bundleId: "resident-tax-agent", subscriptionStatus: "active" }], Count: 1 };
      }
      if (cmd instanceof MockPutCommand) return {};
      if (cmd instanceof MockUpdateCommand) return {};
      if (cmd instanceof MockGetCommand) {
        if (cmd.input?.TableName === CLIENT_TABLE) {
          return { Item: clientItem };
        }
        return { Item: null };
      }
      return {};
    });
  }

  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    vi.clearAllMocks();
    process.env.PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME = CLIENT_TABLE;
    mockObligationsSuccess();
  });

  test("resolves the VRN from the client row when the client is present and authorised", async () => {
    mockPracticeAndClient({
      clientId: "c1",
      identifiers: { vrn: "111222333" },
      authorisations: { "MTD-VAT": { status: "authorised" } },
      archivedAt: null,
    });
    mockHmrcSuccess(mockFetch, {
      formBundleNumber: "123456789012",
      chargeRefNumber: "XM002610011594",
      processingDate: "2026-01-01T12:00:00.000Z",
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        clientId: "c1",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(200);
    const returnPost = mockFetch.mock.calls.find(([url]) => String(url).includes("/returns"));
    expect(String(returnPost[0])).toContain("/organisations/vat/111222333/returns");
    expect(mockGetVatObligations.mock.calls[0][0]).toBe("111222333");
  });

  test("returns 403 JSON when the client is present but not authorised for MTD-VAT", async () => {
    mockPracticeAndClient({
      clientId: "c1",
      identifiers: { vrn: "111222333" },
      authorisations: {},
      archivedAt: null,
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        clientId: "c1",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.code).toBe("client-not-authorised");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("returns 403 JSON for a client id belonging to another practice", async () => {
    mockPracticeAndClient(null);

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        clientId: "not-mine",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(403);
    const body = parseResponseBody(response);
    expect(body.code).toBe("CLIENT_NOT_FOUND");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("uses the body vatNumber as before when no clientId is given", async () => {
    mockSend.mockImplementation(async (cmd) => {
      if (cmd instanceof MockQueryCommand) return { Items: [], Count: 0 };
      if (cmd instanceof MockGetCommand) return { Item: null };
      return {};
    });
    mockHmrcSuccess(mockFetch, {
      formBundleNumber: "123456789012",
      chargeRefNumber: "XM002610011594",
      processingDate: "2026-01-01T12:00:00.000Z",
    });

    const event = buildHmrcEvent({
      headers: hmrcGrantHeader("test-token"),
      body: {
        vatNumber: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
      },
    });
    const response = await hmrcVatReturnPostHandler(event);

    expect(response.statusCode).toBe(200);
    const returnPost = mockFetch.mock.calls.find(([url]) => String(url).includes("/returns"));
    expect(String(returnPost[0])).toContain("/organisations/vat/111222333/returns");
  });
});

describe("hmrcVatReturnPost extractAndValidateParameters language", () => {
  const body = {
    vatNumber: "111222333",
    periodStart: TEST_PERIOD_START,
    periodEnd: TEST_PERIOD_END,
    vatDue: 100,
    fillSource: RECORDS_FILL,
  };

  test("reads a Welsh reader's choice and takes English for anything else", () => {
    expect(extractAndValidateParameters(buildHmrcEvent({ body: { ...body, language: "cy" } }), []).language).toBe("cy");
    expect(extractAndValidateParameters(buildHmrcEvent({ body }), []).language).toBe("en");
    expect(extractAndValidateParameters(buildHmrcEvent({ body: { ...body, language: "fr" } }), []).language).toBe("en");
  });
});

describe("hmrcVatReturnPost extractAndValidateParameters fillSource", () => {
  const body = {
    vatNumber: "111222333",
    periodStart: TEST_PERIOD_START,
    periodEnd: TEST_PERIOD_END,
    vatDue: 100,
    fillSource: RECORDS_FILL,
  };

  test("passes on the form's fill source", () => {
    const fillSource = { ...RECORDS_FILL, route: "spreadsheet", fileName: "Vatreturns.xlsx", fileSha256: "b".repeat(64) };
    expect(extractAndValidateParameters(buildHmrcEvent({ body: { ...body, fillSource } }), []).fillSource).toEqual(fillSource);
  });

  for (const [name, fillSource, reason] of [
    ["no fill source", undefined, "The return does not say which records the nine boxes came from"],
    ["a typed fill source", { route: "typed" }, "The nine boxes were typed. HMRC does not permit typed figures"],
    [
      "figures for another period",
      { ...RECORDS_FILL, periodStart: "2016-10-01", periodEnd: "2016-12-31" },
      "The nine boxes hold the figures for 1 October 2016 to 31 December 2016, but the return is for",
    ],
    ["figures for no named period", { route: "own-spreadsheet", fileName: "my-vat.csv" }, "The return does not say which VAT period"],
  ]) {
    test(`a return with ${name} is a 400 that names the reason, and nothing reaches HMRC`, async () => {
      Object.assign(process.env, setupTestEnv());
      const { fillSource: _dropped, ...withoutFill } = body;
      const event = buildHmrcEvent({ headers: hmrcGrantHeader("token"), body: { ...withoutFill, ...(fillSource ? { fillSource } : {}) } });
      const response = await hmrcVatReturnPostHandler(event);
      expect(response.statusCode).toBe(400);
      expect(parseResponseBody(response).message).toContain(reason);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  }

  test("an unknown fill route is a 400 that names the field", async () => {
    Object.assign(process.env, setupTestEnv());
    const event = buildHmrcEvent({ headers: hmrcGrantHeader("token"), body: { ...body, fillSource: { route: "pasted" } } });
    const response = await hmrcVatReturnPostHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("fillSource.route");
  });
});

describe("hmrcVatReturnPost extractAndValidateParameters allowSyntheticObligations", () => {
  function buildParamsEvent(allowSyntheticObligations, hmrcAccount) {
    return buildHmrcEvent({
      headers: hmrcAccount ? { hmrcAccount } : {},
      body: {
        vatNumber: "111222333",
        periodStart: TEST_PERIOD_START,
        periodEnd: TEST_PERIOD_END,
        vatDue: 100,
        fillSource: RECORDS_FILL,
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

  test("allows any open obligation in synthetic when the flag is true", () => {
    const event = buildParamsEvent(true, "synthetic");
    const errorMessages = [];
    const result = extractAndValidateParameters(event, errorMessages);
    expect(result.allowSyntheticObligations).toBe(true);
  });

  test("allows any open obligation in synthetic when the flag is the string 'true'", () => {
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

describe("hmrcVatReturnPost one filing per VAT number and period", () => {
  // The async requests table as DynamoDB keeps it, conditional writes included.
  let table;
  // The status each request's own record holds, as getAsyncRequest reads it.
  const requestStatuses = new Map();
  const keyOf = (key) => `${key.hashedSub}|${key.requestId}`;
  const conditionFailed = () => Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });

  function submission(requestId) {
    return buildHmrcEvent({
      headers: { ...hmrcGrantHeader("test-token"), "x-request-id": requestId, "x-initial-request": "true" },
      body: { vatNumber: "111222333", periodStart: TEST_PERIOD_START, periodEnd: TEST_PERIOD_END, vatDue: 100, fillSource: RECORDS_FILL },
    });
  }

  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    vi.clearAllMocks();
    table = new Map();
    requestStatuses.clear();
    mockSend.mockImplementation(async (cmd) => {
      const { input } = cmd;
      if (cmd instanceof MockUpdateCommand && input.Key?.requestId?.startsWith("lock#")) {
        const held = table.get(keyOf(input.Key));
        const values = input.ExpressionAttributeValues;
        if (values[":from"]) {
          if (!held || held.ownerRequestId !== values[":from"]) throw conditionFailed();
          table.set(keyOf(input.Key), { ...held, ownerRequestId: values[":owner"], lockedUntil: values[":until"] });
        } else if (values[":until"]) {
          if (held && !(held.lockedUntil < values[":now"])) throw conditionFailed();
          table.set(keyOf(input.Key), { ...input.Key, ownerRequestId: values[":owner"], lockedUntil: values[":until"] });
        } else {
          if (!held || held.ownerRequestId !== values[":owner"]) throw conditionFailed();
          table.set(keyOf(input.Key), { ...held, lockedUntil: values[":released"] });
        }
        return {};
      }
      if (cmd instanceof MockGetCommand && input.Key?.requestId?.startsWith("lock#")) return { Item: table.get(keyOf(input.Key)) };
      if (cmd instanceof MockGetCommand && requestStatuses.has(input.Key?.requestId)) {
        return { Item: { ...input.Key, status: requestStatuses.get(input.Key.requestId) } };
      }
      if (cmd instanceof MockQueryCommand) return { Items: [], Count: 0 };
      if (cmd instanceof MockGetCommand) return { Item: null };
      return {};
    });
    mockObligationsSuccess();
    mockCloseVatReturnRow.mockResolvedValue({ matched: 0, closed: false });
  });

  const hmrcReturnPosts = () => mockFetch.mock.calls.filter(([url, init]) => String(url).includes("/returns") && init?.method === "POST");

  test("a second concurrent request for the same period is refused with 409 before any call to HMRC", async () => {
    let answerHmrc;
    mockFetch.mockImplementation((url) =>
      !String(url).includes("/returns")
        ? Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("203.0.113.7"), json: () => Promise.resolve({}) })
        : new Promise((resolve) => {
            answerHmrc = () =>
              resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ formBundleNumber: "123456789012", processingDate: "2026-12-03T17:33:00.000Z" }),
                text: () =>
                  Promise.resolve(JSON.stringify({ formBundleNumber: "123456789012", processingDate: "2026-12-03T17:33:00.000Z" })),
              });
          }),
    );

    const first = hmrcVatReturnPostHandler(submission("req-first"));
    await vi.waitFor(() => expect(hmrcReturnPosts()).toHaveLength(1));
    const second = await hmrcVatReturnPostHandler(submission("req-second"));
    answerHmrc();
    const filed = await first;

    expect(second.statusCode).toBe(409);
    expect(parseResponseBody(second)).toMatchObject({ reason: "submission_in_progress", requestId: "req-first" });
    expect(hmrcReturnPosts()).toHaveLength(1);
    expect(filed.statusCode).toBe(200);
  });

  test("the lock is given back once HMRC has answered, so the next filing of the period reaches HMRC", async () => {
    const hmrcAnswers = [
      { ok: false, status: 400, body: { code: "INVALID_REQUEST", message: "Invalid request" } },
      { ok: true, status: 200, body: { formBundleNumber: "123456789012", processingDate: "2026-12-03T17:34:00.000Z" } },
    ];
    mockFetch.mockImplementation((url) => {
      if (!String(url).includes("/returns")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("203.0.113.7"), json: () => Promise.resolve({}) });
      }
      const { ok, status, body } = hmrcAnswers.shift();
      return Promise.resolve({ ok, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) });
    });

    const refused = await hmrcVatReturnPostHandler(submission("req-refused"));
    expect(refused.statusCode).toBe(400);
    expect([...table.values()].filter((item) => item.requestId.startsWith("lock#")).map((item) => item.lockedUntil)).toEqual([
      "1970-01-01T00:00:00.000Z",
    ]);

    const filed = await hmrcVatReturnPostHandler(submission("req-retry"));
    expect(filed.statusCode).toBe(200);
    expect(hmrcReturnPosts()).toHaveLength(2);
  });

  // The first request's call to HMRC never answers, so it holds the lock; later calls file.
  function firstHmrcCallHangs() {
    let returnPosts = 0;
    mockFetch.mockImplementation((url) => {
      if (!String(url).includes("/returns")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("203.0.113.7"), json: () => Promise.resolve({}) });
      }
      returnPosts += 1;
      if (returnPosts === 1) return new Promise(() => {});
      const body = { formBundleNumber: "123456789012", processingDate: "2026-12-03T17:34:00.000Z" };
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
      });
    });
  }
  const lockOwner = () => [...table.values()].find((item) => item.requestId.startsWith("lock#"))?.ownerRequestId;

  test("a request takes over the lock of a holder whose request failed before HMRC answered it, and files", async () => {
    firstHmrcCallHangs();
    hmrcVatReturnPostHandler(submission("req-stranded"));
    await vi.waitFor(() => expect(hmrcReturnPosts()).toHaveLength(1));
    requestStatuses.set("req-stranded", "failed");

    const retry = await hmrcVatReturnPostHandler(submission("req-retry"));

    expect(retry.statusCode).toBe(200);
    expect(hmrcReturnPosts()).toHaveLength(2);
    expect(lockOwner()).toBe("req-retry");
  });

  test("a request whose holder is still at work is refused, and takes over nothing", async () => {
    firstHmrcCallHangs();
    hmrcVatReturnPostHandler(submission("req-working"));
    await vi.waitFor(() => expect(hmrcReturnPosts()).toHaveLength(1));
    requestStatuses.set("req-working", "processing");

    const second = await hmrcVatReturnPostHandler(submission("req-second"));

    expect(second.statusCode).toBe(409);
    expect(parseResponseBody(second)).toMatchObject({ reason: "submission_in_progress", requestId: "req-working" });
    expect(hmrcReturnPosts()).toHaveLength(1);
    expect(lockOwner()).toBe("req-working");
  });

  test("a filed period keeps its lock, so a later request for it is refused before HMRC sees a duplicate", async () => {
    mockFetch.mockImplementation((url) => {
      if (!String(url).includes("/returns")) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("203.0.113.7"), json: () => Promise.resolve({}) });
      }
      const body = { formBundleNumber: "123456789012", processingDate: "2026-12-03T17:34:00.000Z" };
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
      });
    });

    const filed = await hmrcVatReturnPostHandler(submission("req-filed"));
    const later = await hmrcVatReturnPostHandler(submission("req-later"));

    expect(filed.statusCode).toBe(200);
    expect(later.statusCode).toBe(409);
    expect(parseResponseBody(later)).toMatchObject({ reason: "submission_in_progress", requestId: "req-filed" });
    expect(hmrcReturnPosts()).toHaveLength(1);
  });
});

describe("hmrcVatReturnPost extractAndValidateParameters nine-box figures", () => {
  const nineBox = {
    vatNumber: "111222333",
    periodStart: TEST_PERIOD_START,
    periodEnd: TEST_PERIOD_END,
    vatDueSales: 1000,
    vatDueAcquisitions: 200,
    vatReclaimedCurrPeriod: 300,
    totalValueSalesExVAT: 5000,
    totalValuePurchasesExVAT: 1500,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
    fillSource: RECORDS_FILL,
  };
  const validated = (body) => {
    const errorMessages = [];
    const parameters = extractAndValidateParameters(buildHmrcEvent({ body }), errorMessages);
    return { errorMessages, vatReturnData: parameters.vatReturnData };
  };

  test("box 3 sent to HMRC is box 1 plus box 2, whatever total the body carries", () => {
    const { errorMessages, vatReturnData } = validated({ ...nineBox, totalVatDue: 5 });
    expect(errorMessages).toEqual([]);
    expect(vatReturnData.totalVatDue).toBe(1200);
  });

  test("box 5 sent to HMRC is never negative when box 4 is more than box 3", () => {
    const { errorMessages, vatReturnData } = validated({
      ...nineBox,
      vatDueSales: 100,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 500,
    });
    expect(errorMessages).toEqual([]);
    expect(vatReturnData.netVatDue).toBe(400);
  });

  test.each(["totalValueSalesExVAT", "totalValuePurchasesExVAT", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"])(
    "%s with pence goes to HMRC in whole pounds",
    (box) => {
      const { errorMessages, vatReturnData } = validated({ ...nineBox, [box]: 5000.5 });
      expect(errorMessages).toEqual([]);
      expect(vatReturnData[box]).toBe(5001);
    },
  );

  test.each([
    ["totalValueSalesExVAT", "Box 6"],
    ["totalValuePurchasesExVAT", "Box 7"],
    ["totalValueGoodsSuppliedExVAT", "Box 8"],
    ["totalAcquisitionsExVAT", "Box 9"],
  ])("%s that is not a number is refused, naming %s", (box, label) => {
    const { errorMessages, vatReturnData } = validated({ ...nineBox, [box]: "5000x" });
    expect(errorMessages).toContain(`Invalid ${box} (${label}) - must be a whole number`);
    expect(vatReturnData).toBeNull();
  });

  test.each([
    ["vatDueSales", "Box 1"],
    ["vatDueAcquisitions", "Box 2"],
    ["vatReclaimedCurrPeriod", "Box 4"],
  ])("%s with more than two decimal places is refused, naming %s", (box, label) => {
    const { errorMessages, vatReturnData } = validated({ ...nineBox, [box]: 100.125 });
    expect(errorMessages).toContain(`Invalid ${box} (${label}) - must be a valid monetary amount with max 2 decimal places`);
    expect(vatReturnData).toBeNull();
  });
});
