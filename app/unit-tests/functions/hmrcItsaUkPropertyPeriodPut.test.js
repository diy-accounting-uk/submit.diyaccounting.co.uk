// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcItsaUkPropertyPeriodPut.test.js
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

import {
  ingestHandler as hmrcItsaUkPropertyPeriodPutHandler,
  buildAmendUkPropertyPeriodRequestBody,
} from "@app/functions/hmrc/hmrcItsaUkPropertyPeriodPut.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

describe("buildAmendUkPropertyPeriodRequestBody", () => {
  test("carries no fromDate or toDate - the period is identified by the request path", () => {
    const body = buildAmendUkPropertyPeriodRequestBody({
      ukNonFhlProperty: { income: { periodAmount: 500 } },
    });
    expect(body).not.toHaveProperty("fromDate");
    expect(body).not.toHaveProperty("toDate");
  });

  test("omits a property type entirely when the caller entered nothing for it", () => {
    const body = buildAmendUkPropertyPeriodRequestBody({
      ukFhlProperty: {},
      ukNonFhlProperty: { expenses: { consolidatedExpenses: 50 } },
    });
    expect(body).not.toHaveProperty("ukFhlProperty");
    expect(body.ukNonFhlProperty).toEqual({ expenses: { consolidatedExpenses: 50 } });
  });
});

const VALID_NINO = "AB123456C";
const VALID_BUSINESS_ID = "XAIS12345678910";
const VALID_TAX_YEAR = "2023-24";
const VALID_SUBMISSION_ID = "4557ecb5-fd32-48cc-81f5-e6acd1099f3c";

function buildAmendBody(overrides = {}) {
  return {
    nino: VALID_NINO,
    businessId: VALID_BUSINESS_ID,
    taxYear: VALID_TAX_YEAR,
    submissionId: VALID_SUBMISSION_ID,
    ukNonFhlProperty: { income: { periodAmount: 1000 } },
    ...overrides,
  };
}

let mockFetch;

describe("hmrcItsaUkPropertyPeriodPut ingestHandler", () => {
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

  test("returns 400 when submissionId is missing", async () => {
    const event = buildHmrcEvent({
      body: buildAmendBody({ submissionId: undefined }),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("submissionId");
  });

  test("returns 400 when submissionId is not a UUID", async () => {
    const event = buildHmrcEvent({
      body: buildAmendBody({ submissionId: "../.." }),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("Invalid submissionId format");
  });

  test("returns 400 for invalid taxYear format", async () => {
    const event = buildHmrcEvent({
      body: buildAmendBody({ taxYear: "not-a-year" }),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBe(400);
  });

  test("calls the typed uk-property path with taxYear and submissionId", async () => {
    mockHmrcSuccess(mockFetch, {});

    const event = buildHmrcEvent({
      body: buildAmendBody(),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);

    const calledUrl = mockFetch.mock.calls[0][0];
    expect(calledUrl).toContain(
      `/individuals/business/property/uk/${VALID_NINO}/${VALID_BUSINESS_ID}/period/${VALID_TAX_YEAR}/${VALID_SUBMISSION_ID}`,
    );
    expect(response.statusCode).toBe(200);
  });

  test("returns a client error when HMRC rejects the amendment", async () => {
    mockHmrcError(mockFetch, 400, { code: "TYPE_OF_BUSINESS_INCORRECT", message: "The businessId is not a UK property business" });

    const event = buildHmrcEvent({
      body: buildAmendBody(),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
  });

  test("returns 403 JSON when the authenticated user holds no bundle entitled to amend a quarterly update", async () => {
    const event = buildHmrcEvent({
      body: buildAmendBody(),
      headers: { ...hmrcGrantHeader() },
    });
    event.requestContext.http.path = "/api/v1/hmrc/itsa/uk-property/period";
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

const VALID_CUMULATIVE_TAX_YEAR = "2025-26";

describe("hmrcItsaUkPropertyPeriodPut ingestHandler - cumulative tax year", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    mockFetch = setupFetchMock();
    vi.resetAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) return { Items: [], Count: 0 };
      return {};
    });
  });

  test("calls HMRC with PUT on the cumulative endpoint and does not require a submissionId", async () => {
    mockHmrcSuccess(mockFetch, undefined);

    const event = buildHmrcEvent({
      body: buildAmendBody({
        taxYear: VALID_CUMULATIVE_TAX_YEAR,
        submissionId: undefined,
        ukNonFhlProperty: undefined,
        income: { periodAmount: 0 },
      }),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);

    const calledUrl = mockFetch.mock.calls[0][0];
    const calledInit = mockFetch.mock.calls[0][1];
    expect(calledInit.method).toBe("PUT");
    expect(calledUrl).toContain(
      `/individuals/business/property/uk/${VALID_NINO}/${VALID_BUSINESS_ID}/cumulative/${VALID_CUMULATIVE_TAX_YEAR}`,
    );
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ model: "cumulative", correlationId: null, receiptId: expect.any(String) });
    const lib = await import("@aws-sdk/lib-dynamodb");
    const stored = mockSend.mock.calls.filter(([cmd]) => cmd instanceof lib.PutCommand && cmd.input.Item?.receiptId);
    const { ukProperty } = JSON.parse(calledInit.body);
    expect(stored[0][0].input.Item.receipt).toMatchObject({ model: "cumulative", taxYear: VALID_CUMULATIVE_TAX_YEAR, ukProperty });
  });

  test("a zero the caller entered survives into the body, a field never answered is omitted", async () => {
    mockHmrcSuccess(mockFetch, undefined);

    const event = buildHmrcEvent({
      body: buildAmendBody({
        taxYear: VALID_CUMULATIVE_TAX_YEAR,
        submissionId: undefined,
        ukNonFhlProperty: undefined,
        income: { periodAmount: 0 },
        expenses: {},
      }),
      headers: { ...hmrcGrantHeader() },
    });
    await hmrcItsaUkPropertyPeriodPutHandler(event);

    const sentBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(sentBody.ukProperty.income).toEqual({ periodAmount: 0 });
    expect(sentBody.ukProperty).not.toHaveProperty("expenses");
  });

  test("rejects a toDate sent without a fromDate", async () => {
    const event = buildHmrcEvent({
      body: buildAmendBody({
        taxYear: VALID_CUMULATIVE_TAX_YEAR,
        submissionId: undefined,
        ukNonFhlProperty: undefined,
        toDate: "2025-07-05",
        income: { periodAmount: 500 },
      }),
      headers: { ...hmrcGrantHeader() },
    });
    const response = await hmrcItsaUkPropertyPeriodPutHandler(event);
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("fromDate and toDate must both be present or both be absent");
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

import { workerHandler as hmrcItsaUkPropertyPeriodPutWorker } from "@app/functions/hmrc/hmrcItsaUkPropertyPeriodPut.js";

describe("hmrcItsaUkPropertyPeriodPut worker", () => {
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv());
    vi.clearAllMocks();
  });

  function buildWorkerEvent() {
    return {
      Records: [
        {
          body: JSON.stringify({
            userId: "user-123",
            requestId: "req-456",
            payload: {
              nino: "AB123456C",
              hmrcAccessToken: "token",
              govClientHeaders: {},
              hmrcAccount: "live",
              userSub: "user-123",
              businessId: "XAIS12345678901",
              taxYear: "2023-24",
              submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
              fromDate: "2023-04-06",
              toDate: "2023-07-05",
              ukNonFhlProperty: {
                income: {
                  periodAmount: 1000,
                },
              },
              ukFhlProperty: {},
            },
          }),
          messageId: "msg-789",
        },
      ],
    };
  }

  async function asyncRequestWrites(status) {
    const lib = await import("@aws-sdk/lib-dynamodb");
    return mockSend.mock.calls.filter(
      (call) => call[0] instanceof lib.UpdateCommand && call[0].input.ExpressionAttributeValues[":status"] === status,
    );
  }

  test("successfully processes SQS message and marks as completed", async () => {
    mockHmrcSuccess(mockFetch, {});

    await hmrcItsaUkPropertyPeriodPutWorker(buildWorkerEvent());

    const completed = await asyncRequestWrites("completed");
    expect(completed).toHaveLength(1);
    expect(completed[0][0].input.ExpressionAttributeValues[":data"].hmrcResponse.status).toBe(200);
  });

  test("records a terminal error in the async request and does not re-throw it", async () => {
    mockFetch.mockRejectedValueOnce(new Error("HMRC rejected the request"));

    await expect(hmrcItsaUkPropertyPeriodPutWorker(buildWorkerEvent())).resolves.toBeUndefined();

    const failed = await asyncRequestWrites("failed");
    expect(failed).toHaveLength(1);
    expect(failed[0][0].input.ExpressionAttributeValues[":data"].message).toContain("HMRC rejected the request");
    expect(await asyncRequestWrites("completed")).toHaveLength(0);
  });

  test("re-throws a retryable error for SQS redelivery and writes no outcome", async () => {
    mockFetch.mockRejectedValueOnce(Object.assign(new Error("connection reset"), { code: "ECONNRESET" }));

    await expect(hmrcItsaUkPropertyPeriodPutWorker(buildWorkerEvent())).rejects.toThrow("connection reset");

    expect(await asyncRequestWrites("failed")).toHaveLength(0);
    expect(await asyncRequestWrites("completed")).toHaveLength(0);
  });
});
