// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcStoredFailure.test.js
import { readdirSync, readFileSync } from "node:fs";
import { describe, test, beforeAll, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);

vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: vi.fn().mockResolvedValue({ userSub: "test-sub", bundleIds: [] }),
}));

vi.mock("@app/lib/buildFraudHeaders.js", async (importOriginal) => ({
  ...(await importOriginal()),
  detectVendorPublicIp: vi.fn().mockResolvedValue("203.0.113.1"),
  buildFraudHeaders: vi.fn(() => ({ govClientHeaders: {}, govClientErrorMessages: [] })),
}));

const { getAsyncRequest, publishActivityFailureEvent } = vi.hoisted(() => ({
  getAsyncRequest: vi.fn(),
  publishActivityFailureEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({ ...(await importOriginal()), publishActivityFailureEvent }));

vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", () => ({
  getAsyncRequest,
  putAsyncRequest: vi.fn().mockResolvedValue(undefined),
}));

const { RequestFailedError, wait, check } = await import("../../services/asyncApiServices.js");

const FUNCTIONS_DIR = "app/functions/hmrc";
const sourceOf = (name) => readFileSync(`${FUNCTIONS_DIR}/${name}.js`, "utf8");

const HANDLERS = readdirSync(FUNCTIONS_DIR)
  .map((file) => file.replace(/\.js$/, ""))
  .filter((name) => name !== "hmrcVatReturnPost" && /persistedRequest\.status === "failed"/.test(sourceOf(name)))
  .sort();

// One route of the shared Income Tax add-on handler.
const ADD_ON_HANDLER = "hmrcItsaGiftAidGet";
// One route of the shared HMRC Assist handler.
const ASSIST_HANDLER = "hmrcItsaAssistReportPost";

const PARAMETERS = {
  vrn: "123456789",
  nino: "AA123456A",
  businessId: "XAIS12345678901",
  typeOfBusiness: "self-employment",
  taxYear: "2026-27",
  calculationId: "f2fb30e5-4ab6-4a29-b3c1-c7264259ff1c",
  submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
};

const FOREIGN_PROPERTY = [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 1000 }, foreignTaxCreditRelief: false } }];

// What a handler needs beside PARAMETERS to pass its own validation.
const EXTRA_PARAMETERS = {
  hmrcItsaAccountBalanceGet: { onlyOpenItems: "true" },
  hmrcItsaAccountChargeHistoryGet: { transactionId: "000000000001" },
  hmrcItsaAccountPaymentsGet: { fromDate: "2026-04-06", toDate: "2026-07-05" },
  hmrcItsaBsasForeignPropertyAdjustPost: {
    taxYear: "2025-26",
    foreignProperty: [{ countryCode: "FRA", income: { totalRentsReceived: 9000 } }],
  },
  hmrcItsaBsasSelfEmploymentAdjustPost: { income: { turnover: 1000 } },
  hmrcItsaBsasTriggerPost: { accountingPeriodStartDate: "2026-04-06", accountingPeriodEndDate: "2027-04-05" },
  hmrcItsaBsasUkPropertyAdjustPost: { taxYear: "2023-24", income: { totalRentsReceived: 9000 } },
  hmrcItsaCalculationTriggerPost: { calculationType: "in-year" },
  hmrcItsaFinalDeclarationPost: { calculationType: "final-declaration", totalIncomeTaxAndNicsDue: 1900 },
  hmrcItsaForeignPropertyAnnualPut: {
    taxYear: "2023-24",
    foreignProperty: [{ countryCode: "FRA", adjustments: { balancingCharge: 100 } }],
  },
  hmrcItsaForeignPropertyDetailsPost: { propertyName: "Villa", countryCode: "FRA" },
  hmrcItsaForeignPropertyDetailsPut: { propertyId: "P1234567890ABCD", propertyName: "Villa" },
  hmrcItsaForeignPropertyPeriodPost: {
    taxYear: "2025-26",
    fromDate: "2025-04-06",
    toDate: "2025-07-05",
    foreignProperty: FOREIGN_PROPERTY,
  },
  hmrcItsaForeignPropertyPeriodPut: { taxYear: "2025-26", foreignProperty: FOREIGN_PROPERTY },
  hmrcItsaLossesAndClaimsPut: { losses: { broughtForwardLosses: 100 } },
  hmrcItsaSelfEmploymentAnnualPut: { adjustments: { includedNonTaxableProfits: 200 } },
  hmrcItsaSelfEmploymentPeriodsGet: { taxYear: "2023-24" },
  hmrcItsaTaxLiabilityAdjustmentsPut: { taxRefundedOrSetOff: { refundedAmount: 100 } },
  hmrcItsaUkPropertyAnnualPut: { taxYear: "2023-24", adjustments: { balancingCharge: 100 } },
  hmrcItsaUkPropertyPeriodsGet: { taxYear: "2023-24" },
  hmrcVatReturnGet: { periodStart: "2026-01-01", periodEnd: "2026-03-31" },
};

async function answerTo(name, data, storedStatus = "failed") {
  getAsyncRequest.mockResolvedValue({ status: storedStatus, data });
  const { ingestHandler } = await import(`../../functions/hmrc/${name}.js`);
  const parameters = { ...PARAMETERS, ...EXTRA_PARAMETERS[name] };
  const response = await ingestHandler(
    buildHmrcEvent({
      headers: { ...hmrcGrantHeader(), "x-wait-time-ms": "0" },
      body: parameters,
      queryStringParameters: parameters,
      pathParameters: parameters,
    }),
  );
  return { status: response.statusCode, body: JSON.parse(response.body) };
}

const WORKER_FAILURE = { message: "Worker broke", statusCode: 500 };
const QUEUE_FAILURE = { error: "Queue refused the message", statusCode: 500, neverQueued: true };
const HMRC_REFUSAL = {
  hmrcResponse: { ok: false, status: 404, statusText: "Not Found", headers: {}, data: { code: "MATCHING_RESOURCE_NOT_FOUND" } },
  hmrcResponseBody: { code: "MATCHING_RESOURCE_NOT_FOUND" },
};
const OWN_REFUSAL = { message: "Refused by Submit", statusCode: 422 };

beforeAll(() => {
  Object.assign(process.env, setupTestEnv());
  for (const name of [...HANDLERS, ADD_ON_HANDLER, ASSIST_HANDLER]) {
    for (const [tableVariable] of sourceOf(name).matchAll(/\bHMRC_\w+_TABLE_NAME\b/g)) process.env[tableVariable] ??= tableVariable;
  }
});

beforeEach(() => {
  getAsyncRequest.mockReset();
  publishActivityFailureEvent.mockClear();
});

describe("a poll for a request whose stored status is failed", () => {
  test("is read through storedFailureError in every handler", () => {
    expect(HANDLERS.length).toBeGreaterThan(0);
    expect(HANDLERS.filter((name) => !sourceOf(name).includes("throw asyncApiServices.storedFailureError(persistedRequest.data)"))).toEqual(
      [],
    );
  });

  test.each([...HANDLERS, ADD_ON_HANDLER, ASSIST_HANDLER])("%s answers the worker's own failure as 500", async (name) => {
    for (const stored of [WORKER_FAILURE, QUEUE_FAILURE]) {
      const { status, body } = await answerTo(name, stored);
      expect(status).toBe(500);
      expect(body.message).toBe("Internal server error");
    }
  });

  test.each([...HANDLERS, ADD_ON_HANDLER, ASSIST_HANDLER])("%s answers HMRC's refusal with HMRC's status", async (name) => {
    expect((await answerTo(name, HMRC_REFUSAL)).status).toBe(404);
  });

  test.each([...HANDLERS, ADD_ON_HANDLER, ASSIST_HANDLER])(
    "%s answers a refusal of Submit's own with its status and message",
    async (name) => {
      for (const refusal of [OWN_REFUSAL, { message: "Already being sent", statusCode: 409 }]) {
        expect(await answerTo(name, refusal)).toEqual({ status: refusal.statusCode, body: { message: refusal.message } });
      }
    },
  );
});

describe("a handler that records a failed submission", () => {
  const RECORDING_HANDLERS = HANDLERS.filter((name) => sourceOf(name).includes("recordSubmissionFailure"));

  test("is one of several", () => expect(RECORDING_HANDLERS.length).toBeGreaterThan(0));

  test.each(RECORDING_HANDLERS)("%s leaves the worker's own failure to the worker's record", async (name) => {
    await answerTo(name, WORKER_FAILURE);
    expect(publishActivityFailureEvent).not.toHaveBeenCalled();
  });

  test.each(RECORDING_HANDLERS)("%s records a request that never reached the queue, which has no worker", async (name) => {
    await answerTo(name, QUEUE_FAILURE);
    expect(publishActivityFailureEvent).toHaveBeenCalledTimes(1);
  });
});

describe("a completed result with no answer from HMRC", () => {
  const FILING_HANDLERS = HANDLERS.filter((name) => /data: result \? filedAnswer\(/.test(sourceOf(name)));

  test("reaches seventeen handlers that answer what was filed", () => expect(FILING_HANDLERS).toHaveLength(17));

  test.each(FILING_HANDLERS)("%s answers it 500, never as filed", async (name) => {
    expect((await answerTo(name, { receiptId: "r-1" }, "completed")).status).toBe(500);
  });
});

describe.each([
  ["wait", (request) => wait({ ...request, waitTimeMs: 1000 })],
  ["check", check],
])("%s on a stored failure", (_name, read) => {
  const request = { userId: "user1", requestId: "req1", tableName: "requests" };

  test.each([
    [WORKER_FAILURE, "Worker broke"],
    [QUEUE_FAILURE, "Queue refused the message"],
    [null, "Request processing failed"],
  ])("throws a plain error for the worker's own failure %j", async (data, message) => {
    getAsyncRequest.mockResolvedValue({ status: "failed", data });
    const error = await read(request).catch((thrown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RequestFailedError);
    expect(error.message).toBe(message);
  });

  test.each([[HMRC_REFUSAL], [OWN_REFUSAL], [{ status: "cap_reached", error: "cap_reached", statusCode: 403 }]])(
    "throws a RequestFailedError that holds %j",
    async (data) => {
      getAsyncRequest.mockResolvedValue({ status: "failed", data });
      const error = await read(request).catch((thrown) => thrown);
      expect(error).toBeInstanceOf(RequestFailedError);
      expect(error.data).toEqual(data);
    },
  );
});

test("a read that fails is tried again by wait, and is not a stored failure", async () => {
  getAsyncRequest.mockRejectedValueOnce(new Error("Throttled")).mockResolvedValue({ status: "completed", data: { done: true } });
  expect(await wait({ userId: "user1", requestId: "req1", tableName: "requests", waitTimeMs: 1000 })).toEqual({ done: true });
});
