// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcItsaAccountReads.test.js
import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { setupTestEnv, setupFetchMock, mockHmrcSuccess } from "@app/test-helpers/mockHelpers.js";

const mockSend = vi.fn();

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

dotenvConfigIfNotBlank({ path: ".env.test" });

let mockFetch;

import * as balance from "@app/functions/hmrc/hmrcItsaAccountBalanceGet.js";
import * as payments from "@app/functions/hmrc/hmrcItsaAccountPaymentsGet.js";
import * as chargeHistory from "@app/functions/hmrc/hmrcItsaAccountChargeHistoryGet.js";
import * as codingOutAmounts from "@app/functions/hmrc/hmrcItsaCodingOutAmountsGet.js";
import * as codingOutStatus from "@app/functions/hmrc/hmrcItsaCodingOutStatusGet.js";
import * as penalties from "@app/functions/hmrc/hmrcItsaPenaltiesGet.js";

const NINO = "AB123456C";

function workerEvent(payload) {
  return {
    Records: [
      {
        body: JSON.stringify({
          userId: "user-123",
          requestId: "req-456",
          payload: { nino: NINO, hmrcAccessToken: "token", govClientHeaders: {}, hmrcAccount: "live", userSub: "user-123", ...payload },
        }),
        messageId: "msg-789",
      },
    ],
  };
}

function validate(handler, queryStringParameters) {
  const errorMessages = [];
  const parameters = handler.extractAndValidateParameters(
    { queryStringParameters: { nino: NINO, ...queryStringParameters }, headers: {} },
    errorMessages,
  );
  return { errorMessages, parameters };
}

async function completedWrites() {
  const lib = await import("@aws-sdk/lib-dynamodb");
  return mockSend.mock.calls.filter(
    (call) => call[0] instanceof lib.UpdateCommand && call[0].input.ExpressionAttributeValues[":status"] === "completed",
  );
}

function hmrcCall() {
  const call = mockFetch.mock.calls.find(([url]) => String(url).includes("/accounts/self-assessment/"));
  return { url: new URL(String(call[0])), headers: call[1].headers };
}

describe("the Income Tax account read workers", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    mockFetch = setupFetchMock();
    vi.resetAllMocks();
    mockSend.mockResolvedValue({});
  });

  test.each([
    [
      "balance and transactions",
      balance,
      { params: { fromDate: "2025-04-06", toDate: "2026-04-05", onlyOpenItems: "false" } },
      "/balance-and-transactions",
      { fromDate: "2025-04-06", toDate: "2026-04-05", onlyOpenItems: "false" },
    ],
    [
      "payments and allocations",
      payments,
      { params: { fromDate: "2025-04-06", toDate: "2026-04-05" } },
      "/payments-and-allocations",
      { fromDate: "2025-04-06", toDate: "2026-04-05" },
    ],
    [
      "a charge's history by transaction id",
      chargeHistory,
      { params: { transactionId: "X123456790A" } },
      "/charges/transactionId/X123456790A",
      {},
    ],
    [
      "a charge's history by charge reference",
      chargeHistory,
      { params: { chargeReference: "XD000024425799" } },
      "/charges/chargeReference/XD000024425799",
      {},
    ],
    [
      "the coding-out amounts",
      codingOutAmounts,
      { params: { taxYear: "2025-26", source: "hmrcHeld" } },
      "/2025-26/collection/tax-code",
      { source: "hmrcHeld" },
    ],
    ["the coding-out status", codingOutStatus, { params: { taxYear: "2025-26" } }, "/2025-26/collection/tax-code/coding-out/status", {}],
    ["the penalties", penalties, {}, "/penalties", {}],
  ])(
    "%s reads HMRC's Self Assessment Accounts API 4.0 at its own path and completes the request",
    async (_label, handler, payload, path, query) => {
      mockHmrcSuccess(mockFetch, { read: true });

      await handler.workerHandler(workerEvent(payload));

      const { url, headers } = hmrcCall();
      expect(url.pathname).toBe(`/accounts/self-assessment/${NINO}${path}`);
      expect(Object.fromEntries(url.searchParams)).toEqual(query);
      expect(headers.Accept).toBe("application/vnd.hmrc.4.0+json");
      const completed = await completedWrites();
      expect(completed).toHaveLength(1);
      expect(completed[0][0].input.ExpressionAttributeValues[":data"].hmrcResponse.status).toBe(200);
    },
  );
});

describe("the Income Tax account read parameters", () => {
  test("the balance takes a date range of at most 732 days, true or false flags and a 12-character document number", () => {
    expect(validate(balance, { fromDate: "2024-04-06", toDate: "2026-04-08", onlyOpenItems: "true" }).errorMessages).toEqual([]);
    expect(validate(balance, { fromDate: "2024-04-06", toDate: "2026-04-09" }).errorMessages).toEqual([
      "Invalid date range - at most 732 days",
    ]);
    expect(validate(balance, { fromDate: "2026-04-06" }).errorMessages).toEqual(["Missing toDate parameter: give toDate with fromDate"]);
    expect(validate(balance, { onlyOpenItems: "yes", docNumber: "306001319972" }).errorMessages).toEqual([
      "Invalid onlyOpenItems - must be true or false",
    ]);
    expect(validate(balance, { docNumber: "short" }).errorMessages).toEqual(["Invalid docNumber format - must be 12 letters or digits"]);
    expect(validate(balance, { nino: "not-a-nino", onlyOpenItems: "true" }).errorMessages).toEqual(["Invalid nino format"]);
  });

  test("the balance needs a date range or a document number unless it asks for open items only", () => {
    expect(validate(balance, {}).errorMessages).toEqual(["Give fromDate and toDate, or docNumber, unless onlyOpenItems is true"]);
    expect(validate(balance, { onlyOpenItems: "false" }).errorMessages).toHaveLength(1);
    expect(validate(balance, { onlyOpenItems: "true" }).errorMessages).toEqual([]);
    expect(validate(balance, { docNumber: "306001319972" }).errorMessages).toEqual([]);
  });

  test("the payments take a date range, or a payment lot and its item together", () => {
    expect(validate(payments, { paymentLot: "081203010024", paymentLotItem: "000001" }).errorMessages).toEqual([]);
    expect(validate(payments, { paymentLot: "081203010024" }).errorMessages).toEqual(["Give paymentLot and paymentLotItem together"]);
    expect(validate(payments, {}).errorMessages).toEqual(["Give fromDate and toDate, or paymentLot and paymentLotItem"]);
    expect(validate(payments, { fromDate: "2026-04-06", toDate: "2026-04-05" }).errorMessages).toEqual([
      "Invalid date range - toDate must not be before fromDate",
    ]);
  });

  test("a charge's history takes a transaction id or a charge reference, not both and not neither", () => {
    expect(validate(chargeHistory, { transactionId: "X123456790A" }).errorMessages).toEqual([]);
    expect(validate(chargeHistory, {}).errorMessages).toEqual(["Give either transactionId or chargeReference"]);
    expect(validate(chargeHistory, { transactionId: "X1", chargeReference: "XD000024425799" }).errorMessages).toEqual([
      "Give either transactionId or chargeReference",
    ]);
    expect(validate(chargeHistory, { chargeReference: "123" }).errorMessages).toEqual(["Invalid chargeReference format"]);
  });

  test("the coding-out reads take a tax year, and the amounts a source HMRC names", () => {
    expect(validate(codingOutAmounts, { taxYear: "2025-26", source: "user" }).errorMessages).toEqual([]);
    expect(validate(codingOutAmounts, { taxYear: "2025-26", source: "mine" }).errorMessages).toEqual([
      "Invalid source - must be one of latest, hmrcHeld, user",
    ]);
    expect(validate(codingOutStatus, {}).errorMessages).toEqual(["Missing taxYear parameter"]);
    expect(validate(codingOutStatus, { taxYear: "2025" }).errorMessages).toEqual(["Invalid taxYear format - must be YYYY-YY"]);
  });

  test("the penalties take the nino only", () => {
    expect(validate(penalties, {}).errorMessages).toEqual([]);
    expect(validate(penalties, { nino: undefined }).errorMessages).toEqual(["Missing nino parameter"]);
  });
});
