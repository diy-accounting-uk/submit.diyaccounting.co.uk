// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcVatAssistReportPost.test.js
import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody, setupFetchMock, mockHmrcSuccess, mockHmrcError } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);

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
    constructor(_config) {}
  }
  return { DynamoDBClient };
});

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

import { ingestHandler } from "@app/functions/hmrc/hmrcVatAssistReportPost.js";
import { vatAssist } from "@app/lib/hmrcAssistApi.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const REPORT_ID = "11111111-2222-4333-8444-555555555555";
const CORRELATION_ID = "c".repeat(64);
const HMRC_REPORT = {
  reportId: REPORT_ID,
  correlationId: CORRELATION_ID,
  englishFeedback: [
    {
      itemNumber: "1",
      title: "First",
      body: "Body one",
      action: "Action one",
      links: [{ title: "Link one", url: "https://www.gov.uk/one" }],
      path: "vatDueSales",
    },
    {
      itemNumber: "2",
      title: "Second",
      body: "Body two",
      action: "Action two",
      links: [{ title: "Link two", url: "https://www.gov.uk/two" }],
      path: "totalValuePurchasesExVAT",
    },
  ],
  welshFeedback: [
    { itemNumber: "1", title: "Cyntaf", body: "Corff un", action: "Gweithred un", links: [], path: "vatDueSales" },
    { itemNumber: "2", title: "Ail", body: "Corff dau", action: "Gweithred dau", links: [], path: "totalValuePurchasesExVAT" },
  ],
};

const HMRC_NO_FEEDBACK = {
  reportId: REPORT_ID,
  englishFeedback: [{ itemNumber: "0", title: "HMRC Assist has not returned any messages.", body: "Not a complete check." }],
  welshFeedback: [{ itemNumber: "0", title: "Nid yw HMRC Assist wedi dychwelyd unrhyw negeseuon.", body: "Nid yw hwn yn wiriad cyflawn." }],
};

let mockFetch;

function hmrcCalls() {
  return mockFetch.mock.calls.filter((call) => String(call[0]).startsWith(process.env.HMRC_BASE_URI));
}

function receiptPuts() {
  return mockSend.mock.calls
    .map((call) => call[0])
    .filter((cmd) => cmd.input?.TableName === process.env.RECEIPTS_DYNAMODB_TABLE_NAME && cmd.input?.Item);
}

const VRN = "123456789";
const PERIOD_KEY = "#001";
const FIGURES = {
  vatDueSales: 1000,
  vatDueAcquisitions: 0,
  totalVatDue: 1000,
  vatReclaimedCurrPeriod: 400,
  netVatDue: 600,
  totalValueSalesExVAT: 5000,
  totalValuePurchasesExVAT: 500,
  totalValueGoodsSuppliedExVAT: 0,
  totalAcquisitionsExVAT: 0,
};

function buildEvent({ body = {}, headers = {} } = {}) {
  return buildHmrcEvent({
    body: { vrn: VRN, periodKey: PERIOD_KEY, ...FIGURES, ...body },
    headers: { ...hmrcGrantHeader(), ...headers },
  });
}

describe("hmrcVatAssistReportPost ingestHandler", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    mockFetch = setupFetchMock();
    vi.resetAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) return { Items: [], Count: 0 };
      if (cmd instanceof lib.GetCommand) return { Item: null };
      return {};
    });
  });

  test("returns 400 when vrn is missing", async () => {
    const response = await ingestHandler(buildEvent({ body: { vrn: undefined } }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test("returns 400 when vrn is not nine digits", async () => {
    const response = await ingestHandler(buildEvent({ body: { vrn: "123" } }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test("returns 400 when periodKey is missing", async () => {
    const response = await ingestHandler(buildEvent({ body: { periodKey: undefined } }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test("returns 400 when a box is missing", async () => {
    const response = await ingestHandler(buildEvent({ body: { netVatDue: undefined } }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test("returns 400 when a whole-amount box has pence", async () => {
    const response = await ingestHandler(buildEvent({ body: { totalValueSalesExVAT: 10.5 } }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test("posts to the HMRC report URL with the version 1.0 Accept header and a bearer token", async () => {
    mockHmrcSuccess(mockFetch, HMRC_REPORT);
    await ingestHandler(buildEvent());

    expect(hmrcCalls()).toHaveLength(1);
    const [calledUrl, calledInit] = hmrcCalls()[0];
    expect(calledInit.method).toBe("POST");
    expect(calledUrl).toBe(vatAssist.reportUrl(process.env.HMRC_BASE_URI, { vrn: VRN }));
    expect(calledInit.headers.Accept).toBe(vatAssist.acceptHeader);
    expect(calledInit.headers.Authorization).toBe("Bearer test-token");
    expect(JSON.parse(calledInit.body)).toEqual({ periodKey: PERIOD_KEY, ...FIGURES });
  });

  test("the contract names the scopes the sign-in must grant", () => {
    expect(vatAssist.scopes).toEqual(["write:vat"]);
  });

  test("returns the normalised report and stores a receipt of kind vat-assist-report", async () => {
    mockHmrcSuccess(mockFetch, HMRC_REPORT);
    const response = await ingestHandler(buildEvent());

    expect(response.statusCode).toBe(200);
    const body = parseResponseBody(response);
    expect(body.reportId).toBe(REPORT_ID);
    expect(body.correlationId).toBe(CORRELATION_ID);
    expect(body.messages.map((message) => message.title)).toEqual(["First", "Second"]);
    expect(body.receiptId).toContain(REPORT_ID);
    expect(body.welshMessages).toEqual(vatAssist.normaliseWelshMessages(HMRC_REPORT));
    expect(body.welshMessages.map((message) => message.title)).toEqual(["Cyntaf", "Ail"]);
    expect(body.welshMessages.map((message) => message.path)).toEqual(["vatDueSales", "totalValuePurchasesExVAT"]);

    const puts = receiptPuts();
    expect(puts).toHaveLength(1);
    const receipt = puts[0].input.Item.receipt;
    expect(puts[0].input.Item.receiptId).toBe(body.receiptId);
    expect(receipt.kind).toBe("vat-assist-report");
    expect(receipt.reportId).toBe(REPORT_ID);
    expect(receipt.correlationId).toBe(CORRELATION_ID);
    expect(receipt.messages).toEqual(vatAssist.normaliseReport(HMRC_REPORT).messages);
    expect(receipt.welshMessages.map((message) => message.title)).toEqual(["Cyntaf", "Ail"]);
    expect(body.messages.map((message) => message.path)).toEqual(["vatDueSales", "totalValuePurchasesExVAT"]);
    expect(receipt.requestedAt).toBeTruthy();
    expect(receipt.figures).toEqual(FIGURES);
    expect(receipt.periodKey).toBe(PERIOD_KEY);
    expect(receipt.vrn).toBe(VRN);
  });

  test("answers 204 and stores no receipt when HMRC returns the no-feedback message", async () => {
    mockHmrcSuccess(mockFetch, HMRC_NO_FEEDBACK);
    const response = await ingestHandler(buildEvent());

    expect(response.statusCode).toBe(204);
    expect(receiptPuts()).toHaveLength(0);
  });

  test.each([
    [400, "PERIOD_KEY_INVALID"],
    [403, "RULE_INSOLVENT_TRADER"],
    [404, "VRN_NOT_FOUND"],
  ])("maps an HMRC %i (%s) to the same status", async (status, code) => {
    mockHmrcError(mockFetch, status, { code, message: "HMRC says no" });
    const response = await ingestHandler(buildEvent());

    expect(response.statusCode).toBe(status);
    expect(receiptPuts()).toHaveLength(0);
  });

  test.each([
    [500, "INTERNAL_SERVER_ERROR"],
    [503, "SERVICE_UNAVAILABLE"],
  ])("maps an HMRC %i (%s) to a 500 the widget shows as unavailable", async (status, code) => {
    mockHmrcError(mockFetch, status, { code, message: "HMRC is down" });
    const response = await ingestHandler(buildEvent());

    expect(response.statusCode).toBe(500);
    expect(receiptPuts()).toHaveLength(0);
  });

  test("returns 202 when x-wait-time-ms is 0", async () => {
    const response = await ingestHandler(buildEvent({ headers: { "x-wait-time-ms": "0" } }));
    expect(response.statusCode).toBe(202);
  });

  test("returns 403 when the user holds no entitled bundle", async () => {
    const event = buildEvent();
    event.requestContext.http.path = "/api/v1/hmrc/vat/assist/report";
    const response = await ingestHandler(event);
    expect(response.statusCode).toBe(403);
    expect(hmrcCalls()).toHaveLength(0);
  });

  test.each(["prod", "ci", "proxy"])("answers 404 on %s and calls neither HMRC nor the queue", async (environmentName) => {
    process.env.ENVIRONMENT_NAME = environmentName;
    const response = await ingestHandler(buildEvent());
    expect(response.statusCode).toBe(404);
    expect(parseResponseBody(response).error).toBe("not-available-in-environment");
    expect(hmrcCalls()).toHaveLength(0);
    expect(mockSqsSend).not.toHaveBeenCalled();
  });
});
