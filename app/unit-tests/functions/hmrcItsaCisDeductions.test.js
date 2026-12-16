// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcItsaCisDeductions.test.js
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
    constructor(_config) {
      // no-op in unit tests
    }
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

import { ingestHandler as getHandler, workerHandler as getWorker } from "@app/functions/hmrc/hmrcItsaCisDeductionsGet.js";
import { ingestHandler as postHandler } from "@app/functions/hmrc/hmrcItsaCisDeductionsPost.js";
import { ingestHandler as putHandler } from "@app/functions/hmrc/hmrcItsaCisDeductionsPut.js";
import { ingestHandler as deleteHandler } from "@app/functions/hmrc/hmrcItsaCisDeductionsDelete.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const NINO = "AB123456C";
const TAX_YEAR = "2025-26";
const SUBMISSION_ID = "4557ecb5-fd32-48cc-81f5-e6acd1099f3c";

function cisBody(overrides = {}) {
  return {
    nino: NINO,
    taxYear: TAX_YEAR,
    contractorName: "Hartley Groundworks",
    employerRef: "123/AB56797",
    periodData: [
      {
        deductionFromDate: "2025-04-06",
        deductionToDate: "2025-05-05",
        deductionAmount: 355.004,
        grossAmountPaid: 1775,
        costOfMaterials: "",
      },
    ],
    ...overrides,
  };
}

function writeEvent(body) {
  return buildHmrcEvent({ body, headers: hmrcGrantHeader() });
}

function queryEvent(method, queryStringParameters) {
  const event = buildHmrcEvent({ queryStringParameters, headers: hmrcGrantHeader() });
  event.requestContext.http.method = method;
  event.body = null;
  return event;
}

let mockFetch;
// The calls that reached HMRC's API, apart from the vendor IP lookup the first request makes.
const hmrcCalls = () => mockFetch.mock.calls.filter(([url]) => String(url).includes("/individuals/"));

describe("the CIS deductions routes", () => {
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

  test("the read refuses a source HMRC does not have, without calling HMRC", async () => {
    const response = await getHandler(queryEvent("GET", { nino: NINO, taxYear: TAX_YEAR, source: "employer" }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the read asks HMRC for the year's current position from every source under CIS 3.0", async () => {
    mockHmrcSuccess(mockFetch, { totalDeductionAmount: 355, cisDeductions: [] });

    const response = await getHandler(queryEvent("GET", { nino: NINO, taxYear: TAX_YEAR }));

    expect(response.statusCode).toBe(200);
    expect(parseResponseBody(response).totalDeductionAmount).toBe(355);
    const [url, init] = hmrcCalls()[0];
    expect(url).toContain(`/individuals/deductions/cis/${NINO}/current-position/${TAX_YEAR}/all`);
    expect(init.headers.Accept).toBe("application/vnd.hmrc.3.0+json");
  });

  test("the read passes on HMRC's 404 when HMRC holds no deductions", async () => {
    mockHmrcError(mockFetch, 404, { code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    const response = await getHandler(queryEvent("GET", { nino: NINO, taxYear: TAX_YEAR }));
    expect(response.statusCode).toBe(404);
  });

  test("the add sends HMRC the whole tax year's dates from the tax year, the contractor and each month, rounded to pence and without empty fields, and answers its submission id", async () => {
    mockHmrcSuccess(mockFetch, { submissionId: SUBMISSION_ID });

    const response = await postHandler(writeEvent(cisBody()));

    expect(response.statusCode).toBe(200);
    expect(parseResponseBody(response).submissionId).toBe(SUBMISSION_ID);
    const [url, init] = hmrcCalls()[0];
    expect(init.method).toBe("POST");
    expect(url).toContain(`/individuals/deductions/cis/${NINO}/amendments`);
    expect(JSON.parse(init.body)).toEqual({
      fromDate: "2025-04-06",
      toDate: "2026-04-05",
      contractorName: "Hartley Groundworks",
      employerRef: "123/AB56797",
      periodData: [{ deductionFromDate: "2025-04-06", deductionToDate: "2025-05-05", deductionAmount: 355, grossAmountPaid: 1775 }],
    });
  });

  test.each([
    [{ employerRef: "AB56797" }, "employerRef"],
    [{ contractorName: " " }, "contractorName"],
    [{ periodData: [] }, "periodData"],
    [{ employerRef: "123/AB 56797" }, "employerRef"],
    [{ employerRef: "123/ABCDEFGHIJ" }, "employerRef"],
    [{ employerRef: "123/" }, "employerRef"],
  ])("the add refuses %j without calling HMRC", async (overrides, field) => {
    const response = await postHandler(writeEvent(cisBody(overrides)));
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain(field);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the add passes on HMRC's rule refusal", async () => {
    mockHmrcError(mockFetch, 400, {
      code: "RULE_DUPLICATE_SUBMISSION",
      message: "CIS deduction already exists for contractor this tax year",
    });
    const response = await postHandler(writeEvent(cisBody()));
    expect(response.statusCode).toBe(400);
  });

  test("the amend sends only the months to the submission it names", async () => {
    mockHmrcSuccess(mockFetch, {});
    const response = await putHandler(
      writeEvent({ nino: NINO, taxYear: TAX_YEAR, submissionId: SUBMISSION_ID, periodData: cisBody().periodData }),
    );

    expect(response.statusCode).toBe(200);
    const [url, init] = hmrcCalls()[0];
    expect(init.method).toBe("PUT");
    expect(url).toContain(`/individuals/deductions/cis/${NINO}/amendments/${SUBMISSION_ID}`);
    expect(Object.keys(JSON.parse(init.body))).toEqual(["periodData"]);
  });

  test("the amend and the delete refuse a submission id that is not one", async () => {
    expect(
      (await putHandler(writeEvent({ nino: NINO, taxYear: TAX_YEAR, submissionId: "12", periodData: cisBody().periodData }))).statusCode,
    ).toBe(400);
    expect((await deleteHandler(queryEvent("DELETE", { nino: NINO, taxYear: TAX_YEAR, submissionId: "12" }))).statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the delete names the submission and the tax year to HMRC", async () => {
    mockHmrcSuccess(mockFetch, {});
    const response = await deleteHandler(queryEvent("DELETE", { nino: NINO, taxYear: TAX_YEAR, submissionId: SUBMISSION_ID }));

    expect(response.statusCode).toBe(200);
    const [url, init] = hmrcCalls()[0];
    expect(init.method).toBe("DELETE");
    expect(url).toContain(`/individuals/deductions/cis/${NINO}/amendments/${SUBMISSION_ID}/${TAX_YEAR}`);
  });

  test("a write keeps a submission record of the CIS kind", async () => {
    mockHmrcSuccess(mockFetch, { submissionId: SUBMISSION_ID });
    await postHandler(writeEvent(cisBody()));

    const lib = await import("@aws-sdk/lib-dynamodb");
    const receipts = mockSend.mock.calls.filter((call) => call[0] instanceof lib.PutCommand && call[0].input.Item?.receiptId);
    expect(receipts).toHaveLength(1);
    expect(receipts[0][0].input.Item.receipt.receiptKind).toBe("itsa-cis-deductions");
  });

  test("a write answered by a fetch Response returns HMRC's submission id", async () => {
    mockFetch.mockImplementation((url) =>
      Promise.resolve(
        String(url).includes("/individuals/")
          ? new Response(JSON.stringify({ submissionId: SUBMISSION_ID }), { status: 200, headers: { "content-type": "application/json" } })
          : new Response("203.0.113.1", { status: 200 }),
      ),
    );

    const response = await postHandler(writeEvent(cisBody()));

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).submissionId).toBe(SUBMISSION_ID);
  });

  test("a write answers HMRC's X-CorrelationId and the stored receipt's id, for the page's result", async () => {
    mockFetch.mockImplementation((url) =>
      Promise.resolve(
        String(url).includes("/individuals/")
          ? new Response(JSON.stringify({ submissionId: SUBMISSION_ID }), {
              status: 200,
              headers: { "content-type": "application/json", "X-CorrelationId": "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42" },
            })
          : new Response("203.0.113.1", { status: 200 }),
      ),
    );

    const body = JSON.parse((await postHandler(writeEvent(cisBody()))).body);

    expect(body.correlationId).toBe("c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42");
    expect(body.receiptId).toMatch(/-itsa-cis-deductions-2025-26$/);
  });

  test("the worker retries a temporary HMRC failure through the queue", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: () => Promise.resolve({}),
      text: () => Promise.resolve("{}"),
      headers: new Headers(),
    });
    const event = {
      Records: [
        {
          messageId: "m-1",
          body: JSON.stringify({
            userId: "user-1",
            requestId: "req-1",
            payload: {
              nino: NINO,
              taxYear: TAX_YEAR,
              source: "all",
              hmrcAccessToken: "t",
              govClientHeaders: {},
              hmrcAccount: "live",
              userSub: "user-1",
            },
          }),
        },
      ],
    };
    await expect(getWorker(event)).rejects.toThrow("HMRC temporary error 503");
  });
});
