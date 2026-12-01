// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcItsaIncome.test.js
import { describe, test, beforeAll, beforeEach, expect, vi } from "vitest";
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

import * as dividendsGet from "@app/functions/hmrc/hmrcItsaDividendsGet.js";
import * as dividendsPut from "@app/functions/hmrc/hmrcItsaDividendsPut.js";
import * as dividendsDelete from "@app/functions/hmrc/hmrcItsaDividendsDelete.js";
import * as savingsAccountsGet from "@app/functions/hmrc/hmrcItsaSavingsAccountsGet.js";
import * as savingsAccountsPost from "@app/functions/hmrc/hmrcItsaSavingsAccountsPost.js";
import * as savingsGet from "@app/functions/hmrc/hmrcItsaSavingsGet.js";
import * as savingsPut from "@app/functions/hmrc/hmrcItsaSavingsPut.js";
import * as employmentsGet from "@app/functions/hmrc/hmrcItsaEmploymentsGet.js";
import * as employmentsPost from "@app/functions/hmrc/hmrcItsaEmploymentsPost.js";
import * as employmentsDelete from "@app/functions/hmrc/hmrcItsaEmploymentsDelete.js";
import * as employmentPayGet from "@app/functions/hmrc/hmrcItsaEmploymentPayGet.js";
import * as employmentPayPut from "@app/functions/hmrc/hmrcItsaEmploymentPayPut.js";
import * as employmentIgnorePost from "@app/functions/hmrc/hmrcItsaEmploymentIgnorePost.js";
import * as pensionsIncomeGet from "@app/functions/hmrc/hmrcItsaPensionsIncomeGet.js";
import * as pensionsIncomePut from "@app/functions/hmrc/hmrcItsaPensionsIncomePut.js";
import * as pensionsIncomeDelete from "@app/functions/hmrc/hmrcItsaPensionsIncomeDelete.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const NINO = "AB123456C";
const TAX_YEAR = "2025-26";
const SAVINGS_ID = "SAVKB2UVwUTBQGJ";
const EMPLOYMENT_ID = "4557ecb5-fd32-48cc-81f5-e6acd1099f3c";

function writeEvent(method, body) {
  const event = buildHmrcEvent({ body: { nino: NINO, taxYear: TAX_YEAR, ...body }, headers: hmrcGrantHeader() });
  event.requestContext.http.method = method;
  return event;
}

function queryEvent(method, query = {}) {
  const event = buildHmrcEvent({ queryStringParameters: { nino: NINO, taxYear: TAX_YEAR, ...query }, headers: hmrcGrantHeader() });
  event.requestContext.http.method = method;
  event.body = null;
  return event;
}

let mockFetch;
const hmrcCalls = () => mockFetch.mock.calls.filter(([url]) => String(url).includes("/individuals/"));
const onlyHmrcCall = () => {
  expect(hmrcCalls()).toHaveLength(1);
  const [url, init] = hmrcCalls()[0];
  return { url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : undefined, accept: init.headers.Accept };
};

describe("the income add-on routes", () => {
  // The first request of a process looks up the vendor's public IP once; answer it before the tests.
  beforeAll(async () => {
    const { detectVendorPublicIp } = await import("@app/lib/buildFraudHeaders.js");
    const fetchMock = setupFetchMock();
    fetchMock.mockResolvedValue(new Response("203.0.113.1", { status: 200 }));
    await detectVendorPublicIp();
  });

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

  test.each([
    ["dividends read", dividendsGet, () => queryEvent("GET"), "GET", `/individuals/dividends-income/uk/${NINO}/${TAX_YEAR}`],
    ["dividends delete", dividendsDelete, () => queryEvent("DELETE"), "DELETE", `/individuals/dividends-income/uk/${NINO}/${TAX_YEAR}`],
    [
      "savings accounts list",
      savingsAccountsGet,
      () => queryEvent("GET", { taxYear: undefined }),
      "GET",
      `/individuals/savings-income/uk-accounts/${NINO}`,
    ],
    [
      "savings read",
      savingsGet,
      () => queryEvent("GET", { savingsId: SAVINGS_ID }),
      "GET",
      `/individuals/savings-income/uk-accounts/${NINO}/${TAX_YEAR}/${SAVINGS_ID}`,
    ],
    ["employments list", employmentsGet, () => queryEvent("GET"), "GET", `/individuals/employments-income/${NINO}/${TAX_YEAR}`],
    [
      "custom employment delete",
      employmentsDelete,
      () => queryEvent("DELETE", { employmentId: EMPLOYMENT_ID }),
      "DELETE",
      `/individuals/employments-income/${NINO}/${TAX_YEAR}/${EMPLOYMENT_ID}`,
    ],
    [
      "employment pay read",
      employmentPayGet,
      () => queryEvent("GET", { employmentId: EMPLOYMENT_ID }),
      "GET",
      `/individuals/employments-income/${NINO}/${TAX_YEAR}/${EMPLOYMENT_ID}/financial-details`,
    ],
    ["pensions income read", pensionsIncomeGet, () => queryEvent("GET"), "GET", `/individuals/pensions-income/${NINO}/${TAX_YEAR}`],
    [
      "pensions income delete",
      pensionsIncomeDelete,
      () => queryEvent("DELETE"),
      "DELETE",
      `/individuals/pensions-income/${NINO}/${TAX_YEAR}`,
    ],
  ])("the %s calls HMRC's path under version 2.0", async (_name, route, event, method, path) => {
    mockHmrcSuccess(mockFetch, {});
    const response = await route.ingestHandler(event());
    expect(response.statusCode).toBe(200);
    const call = onlyHmrcCall();
    expect(call.method ?? "GET").toBe(method);
    expect(call.url.endsWith(path)).toBe(true);
    expect(call.accept).toBe("application/vnd.hmrc.2.0+json");
  });

  test("the dividends save sends the two UK figures rounded to pence and leaves out a blank one", async () => {
    mockHmrcSuccess(mockFetch, {});
    const response = await dividendsPut.ingestHandler(writeEvent("PUT", { ukDividends: 1234.567, otherUkDividends: "" }));
    expect(response.statusCode).toBe(200);
    expect(onlyHmrcCall()).toMatchObject({ method: "PUT", body: { ukDividends: 1234.57 } });
  });

  test("the dividends save refuses an empty or negative figure without calling HMRC", async () => {
    expect((await dividendsPut.ingestHandler(writeEvent("PUT", {}))).statusCode).toBe(400);
    expect((await dividendsPut.ingestHandler(writeEvent("PUT", { ukDividends: -1 }))).statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the savings account add needs no tax year and answers HMRC's account id", async () => {
    mockHmrcSuccess(mockFetch, { savingsAccountId: SAVINGS_ID });
    const response = await savingsAccountsPost.ingestHandler(writeEvent("POST", { taxYear: undefined, accountName: "Halifax ISA" }));
    expect(response.statusCode).toBe(200);
    expect(parseResponseBody(response).savingsAccountId).toBe(SAVINGS_ID);
    expect(onlyHmrcCall()).toMatchObject({ method: "POST", body: { accountName: "Halifax ISA" } });
  });

  test("the savings account add refuses a name HMRC would refuse", async () => {
    const response = await savingsAccountsPost.ingestHandler(
      writeEvent("POST", { accountName: "A name far longer than thirty-two characters" }),
    );
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the savings save sends the interest to the account it names", async () => {
    mockHmrcSuccess(mockFetch, {});
    await savingsPut.ingestHandler(writeEvent("PUT", { savingsId: SAVINGS_ID, untaxedUkInterest: 88.4 }));
    const call = onlyHmrcCall();
    expect(call.url.endsWith(`/uk-accounts/${NINO}/${TAX_YEAR}/${SAVINGS_ID}`)).toBe(true);
    expect(call.body).toEqual({ untaxedUkInterest: 88.4 });
  });

  test("the savings routes refuse a savings id that is not one", async () => {
    expect((await savingsGet.ingestHandler(queryEvent("GET", { savingsId: "short" }))).statusCode).toBe(400);
    expect((await savingsPut.ingestHandler(writeEvent("PUT", { savingsId: "short", taxedUkInterest: 1 }))).statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the custom employment add sends the employer and the pension flag", async () => {
    mockHmrcSuccess(mockFetch, { employmentId: EMPLOYMENT_ID });
    const response = await employmentsPost.ingestHandler(
      writeEvent("POST", {
        employerName: " Calder Joinery ",
        employerRef: "123/AB12345",
        startDate: "2025-06-01",
        occupationalPension: false,
      }),
    );
    expect(parseResponseBody(response).employmentId).toBe(EMPLOYMENT_ID);
    expect(onlyHmrcCall().body).toEqual({
      employerName: "Calder Joinery",
      employerRef: "123/AB12345",
      startDate: "2025-06-01",
      occupationalPension: false,
    });
  });

  test.each([
    [{ employerName: "", startDate: "2025-06-01", occupationalPension: false }, "employerName"],
    [{ employerName: "Calder Joinery", startDate: "1 June 2025", occupationalPension: false }, "startDate"],
    [{ employerName: "Calder Joinery", startDate: "2025-06-01" }, "occupationalPension"],
  ])("the custom employment add refuses %j", async (body, field) => {
    const response = await employmentsPost.ingestHandler(writeEvent("POST", body));
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain(field);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the employment pay save sends pay, tax and the off-payroll answer, and takes a tax refund below nothing", async () => {
    mockHmrcSuccess(mockFetch, {});
    await employmentPayPut.ingestHandler(
      writeEvent("PUT", { employmentId: EMPLOYMENT_ID, taxablePayToDate: 21000, totalTaxToDate: -120.5, offPayrollWorker: false }),
    );
    const call = onlyHmrcCall();
    expect(call.url.endsWith(`/${EMPLOYMENT_ID}/financial-details`)).toBe(true);
    expect(call.body).toEqual({ employment: { pay: { taxablePayToDate: 21000, totalTaxToDate: -120.5 }, offPayrollWorker: false } });
  });

  test("the employment pay save needs the off-payroll answer from 2023-24", async () => {
    const response = await employmentPayPut.ingestHandler(
      writeEvent("PUT", { employmentId: EMPLOYMENT_ID, taxablePayToDate: 21000, totalTaxToDate: 100 }),
    );
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("offPayrollWorker");
    expect(hmrcCalls()).toEqual([]);
  });

  test("the employment pay save leaves the off-payroll answer out before 2023-24, and refuses one sent", async () => {
    mockHmrcSuccess(mockFetch, {});
    await employmentPayPut.ingestHandler(
      writeEvent("PUT", { taxYear: "2022-23", employmentId: EMPLOYMENT_ID, taxablePayToDate: 21000, totalTaxToDate: 100 }),
    );
    expect(onlyHmrcCall().body).toEqual({ employment: { pay: { taxablePayToDate: 21000, totalTaxToDate: 100 } } });
    const refused = await employmentPayPut.ingestHandler(
      writeEvent("PUT", {
        taxYear: "2022-23",
        employmentId: EMPLOYMENT_ID,
        taxablePayToDate: 1,
        totalTaxToDate: 1,
        offPayrollWorker: true,
      }),
    );
    expect(refused.statusCode).toBe(400);
  });

  test.each([
    [
      "the custom employment add",
      () => employmentsPost,
      { employerName: "Calder Joinery", startDate: "2025-06-01", occupationalPension: false },
      "POST",
    ],
    [
      "the employment pay save",
      () => employmentPayPut,
      { employmentId: EMPLOYMENT_ID, taxablePayToDate: 1, totalTaxToDate: 1, offPayrollWorker: false },
      "PUT",
    ],
    ["the employment ignore", () => employmentIgnorePost, { employmentId: EMPLOYMENT_ID, ignore: true }, "POST"],
  ])("%s asks HMRC's sandbox to take a year that has not ended only when told to", async (_name, route, body, method) => {
    mockHmrcSuccess(mockFetch, {});
    await route().ingestHandler(writeEvent(method, { ...body, suspendTemporalValidations: true }));
    expect(hmrcCalls()[0][1].headers["suspend-temporal-validations"]).toBe("true");
    mockHmrcSuccess(mockFetch, {});
    await route().ingestHandler(writeEvent(method, body));
    expect(hmrcCalls()[1][1].headers["suspend-temporal-validations"]).toBeUndefined();
  });

  test.each([
    [{ employerRef: "123/AB-12/X" }, null],
    [{ employerRef: "123/ AB1" }, "employerRef"],
    [{ payrollId: "PAY-001/A#" }, null],
    [{ payrollId: "PAY_001" }, "payrollId"],
    [{ payrollId: "PAY£1" }, "payrollId"],
  ])("the custom employment add takes HMRC's employer reference and payroll id patterns: %j", async (fields, refused) => {
    mockHmrcSuccess(mockFetch, { employmentId: EMPLOYMENT_ID });
    const response = await employmentsPost.ingestHandler(
      writeEvent("POST", { employerName: "Calder Joinery", startDate: "2025-06-01", occupationalPension: false, ...fields }),
    );
    if (refused) {
      expect(response.statusCode).toBe(400);
      expect(parseResponseBody(response).message).toContain(refused);
    } else {
      expect(onlyHmrcCall().body).toMatchObject(fields);
    }
  });

  test("an employment id must be HMRC's UUID form", async () => {
    const response = await employmentsDelete.ingestHandler(queryEvent("DELETE", { employmentId: "4557ecb5-fd32-08cc-01f5-e6acd1099f3c" }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test("the employment pay save needs both figures", async () => {
    const response = await employmentPayPut.ingestHandler(writeEvent("PUT", { employmentId: EMPLOYMENT_ID, taxablePayToDate: 21000 }));
    expect(response.statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test.each([
    [true, "ignore"],
    [false, "unignore"],
  ])("ignore %s posts to HMRC's %s path", async (ignore, action) => {
    mockHmrcSuccess(mockFetch, {});
    await employmentIgnorePost.ingestHandler(writeEvent("POST", { employmentId: EMPLOYMENT_ID, ignore }));
    const call = onlyHmrcCall();
    expect(call.method).toBe("POST");
    expect(call.url.endsWith(`/${EMPLOYMENT_ID}/${action}`)).toBe(true);
  });

  test("the pensions save sends each foreign pension and contribution without blank fields", async () => {
    mockHmrcSuccess(mockFetch, {});
    await pensionsIncomePut.ingestHandler(
      writeEvent("PUT", {
        foreignPensions: [{ countryCode: "ESP", amountBeforeTax: 5000, taxTakenOff: "", taxableAmount: 5000 }],
        overseasPensionContributions: [{ customerReference: "PENSION-1", exemptEmployersPensionContribs: 1200 }],
      }),
    );
    expect(onlyHmrcCall().body).toEqual({
      foreignPensions: [{ countryCode: "ESP", amountBeforeTax: 5000, taxableAmount: 5000 }],
      overseasPensionContributions: [{ customerReference: "PENSION-1", exemptEmployersPensionContribs: 1200 }],
    });
  });

  test("the pensions save passes a contribution's SF74 reference and refuses one out of HMRC's pattern", async () => {
    mockHmrcSuccess(mockFetch, {});
    await pensionsIncomePut.ingestHandler(
      writeEvent("PUT", { overseasPensionContributions: [{ exemptEmployersPensionContribs: 1200, sf74reference: "SF74-123456" }] }),
    );
    expect(onlyHmrcCall().body).toEqual({
      overseasPensionContributions: [{ exemptEmployersPensionContribs: 1200, sf74reference: "SF74-123456" }],
    });
    mockFetch.mockClear();
    for (const sf74reference of ["SF74/123456", "x".repeat(91), "   "]) {
      const result = await pensionsIncomePut.ingestHandler(
        writeEvent("PUT", { overseasPensionContributions: [{ exemptEmployersPensionContribs: 1, sf74reference }] }),
      );
      expect(result.statusCode, sf74reference).toBe(400);
    }
    expect(hmrcCalls()).toEqual([]);
  });

  test("the pensions save refuses a country code HMRC would refuse, or nothing at all", async () => {
    expect(
      (await pensionsIncomePut.ingestHandler(writeEvent("PUT", { foreignPensions: [{ countryCode: "Spain", taxableAmount: 1 }] })))
        .statusCode,
    ).toBe(400);
    expect((await pensionsIncomePut.ingestHandler(writeEvent("PUT", {}))).statusCode).toBe(400);
    expect(hmrcCalls()).toEqual([]);
  });

  test.each([
    ["dividends", dividendsPut, () => writeEvent("PUT", { ukDividends: 10 }), "itsa-dividends"],
    [
      "employment pay",
      employmentPayPut,
      () => writeEvent("PUT", { employmentId: EMPLOYMENT_ID, taxablePayToDate: 1, totalTaxToDate: 0, offPayrollWorker: false }),
      "itsa-employments",
    ],
    [
      "pensions income",
      pensionsIncomePut,
      () => writeEvent("PUT", { foreignPensions: [{ countryCode: "FRA", taxableAmount: 1 }] }),
      "itsa-pensions-income",
    ],
  ])("a %s write keeps a submission record of its kind", async (_name, route, event, kind) => {
    mockHmrcSuccess(mockFetch, {});
    await route.ingestHandler(event());
    const lib = await import("@aws-sdk/lib-dynamodb");
    const receipts = mockSend.mock.calls.filter((call) => call[0] instanceof lib.PutCommand && call[0].input.Item?.receiptId);
    expect(receipts).toHaveLength(1);
    expect(receipts[0][0].input.Item.receipt.receiptKind).toBe(kind);
  });

  test("the pensions save refuses a double taxation country code HMRC would refuse", async () => {
    const response = await pensionsIncomePut.ingestHandler(
      writeEvent("PUT", {
        overseasPensionContributions: [{ exemptEmployersPensionContribs: 100, dblTaxationRelief: 10, dblTaxationCountryCode: "France" }],
      }),
    );
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("dblTaxationCountryCode");
    expect(hmrcCalls()).toEqual([]);
  });

  test("a read keeps no submission record", async () => {
    mockHmrcSuccess(mockFetch, { ukDividends: 10 });
    await dividendsGet.ingestHandler(queryEvent("GET"));
    const lib = await import("@aws-sdk/lib-dynamodb");
    expect(mockSend.mock.calls.filter((call) => call[0] instanceof lib.PutCommand && call[0].input.Item?.receiptId)).toEqual([]);
  });
});
