// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcVatPayment.test.js
// The VAT payment routes: the start refuses a bad VRN, amount or back path and keeps the journey
// for the customer who started it; the status answers only that customer; neither route is
// listed on prod.

import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const client = vi.hoisted(() => ({ startPayment: vi.fn(), paymentStatus: vi.fn() }));
const journeys = vi.hoisted(() => ({ putVatPaymentJourney: vi.fn(), getVatPaymentJourney: vi.fn(), recordVatPaymentStatus: vi.fn() }));
const bundles = vi.hoisted(() => ({ enforceBundles: vi.fn() }));
const events = vi.hoisted(() => ({ publishActivityEvent: vi.fn() }));

vi.mock("@app/services/hmrcPaymentClient.js", async (importOriginal) => ({ ...(await importOriginal()), ...client }));
vi.mock("@app/data/dynamoDbVatPaymentJourneyRepository.js", () => journeys);
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({ ...(await importOriginal()), ...bundles }));
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({ ...(await importOriginal()), ...events }));
vi.mock("@app/lib/buildFraudHeaders.js", async (importOriginal) => ({
  ...(await importOriginal()),
  detectVendorPublicIp: vi.fn().mockResolvedValue("198.51.100.20"),
  buildFraudHeaders: vi.fn(() => ({
    govClientHeaders: { "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER", "Gov-Test-Scenario": "FAILED" },
    govClientErrorMessages: [],
  })),
}));
const logged = vi.hoisted(() => []);
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const actual = await importOriginal();
  const record = (level) => (entry) => logged.push({ level, text: JSON.stringify(entry) });
  return {
    ...actual,
    createLogger: () => ({
      info: record("info"),
      warn: record("warn"),
      error: record("error"),
      debug: record("debug"),
      trace: record("trace"),
      fatal: record("fatal"),
    }),
  };
});
vi.mock("@app/services/subHasher.js", async (importOriginal) => ({ ...(await importOriginal()), initializeSalt: vi.fn() }));

const { ingestHandler: startHandler, amountBand } = await import("@app/functions/hmrc/hmrcVatPaymentStartPost.js");
const { ingestHandler: statusHandler } = await import("@app/functions/hmrc/hmrcVatPaymentStatusGet.js");
const actualBundleManagement = await vi.importActual("@app/services/bundleManagement.js");
const { HmrcPaymentRequestError } = await vi.importActual("@app/services/hmrcPaymentClient.js");
const { HmrcFraudPreventionHeadersMissingError } = await vi.importActual("@app/services/hmrcApi.js");

const JOURNEY_ID = "4b2c4d6e-1f3a-4c5b-9d7e-8f9a0b1c2d3e";
const START = { vrn: "193054661", amountInPence: 125075, backPath: "hmrc/vat/vatLiabilities.html" };

function startEvent(body = START, { headers = {}, queryStringParameters = null } = {}) {
  return buildHmrcEvent({ body, headers: { hmrcAccount: "synthetic", ...headers }, queryStringParameters });
}

function statusEvent(clientJourneyId = JOURNEY_ID) {
  return buildHmrcEvent({ pathParameters: { clientJourneyId } });
}

const bodyOf = (response) => JSON.parse(response.body);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ENVIRONMENT_NAME = "test";
  process.env.DIY_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk/";
  process.env.VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME = "test-vat-payment-journeys-table";
  bundles.enforceBundles.mockResolvedValue({ userSub: "customer-1", bundleIds: ["day-guest"] });
  client.startPayment.mockResolvedValue({ redirectURL: "https://www.tax.service.gov.uk/pay/abc", clientJourneyId: JOURNEY_ID });
  journeys.getVatPaymentJourney.mockResolvedValue({
    hashedSub: "hash-1",
    clientJourneyId: JOURNEY_ID,
    vrn: "193054661",
    amountInPence: 125075,
    hmrcAccount: "synthetic",
  });
  client.paymentStatus.mockResolvedValue({ taxRegime: "Vat", amountInPence: 125075, paymentStatus: "Completed" });
});

describe("starting a VAT payment", () => {
  test("starts HMRC's journey for the VRN and amount, back to a Submit page, and keeps it for the customer", async () => {
    const response = await startHandler(startEvent(START, { queryStringParameters: { "Gov-Test-Scenario": "COMPLETED" } }));

    expect(response.statusCode).toBe(201);
    expect(bodyOf(response)).toEqual({ redirectURL: "https://www.tax.service.gov.uk/pay/abc", clientJourneyId: JOURNEY_ID });
    expect(bundles.enforceBundles).toHaveBeenCalledWith(expect.anything(), { activityId: "vat-payment" });
    expect(client.startPayment).toHaveBeenCalledWith({
      taxRegime: "Vat",
      reference: "193054661",
      amountInPence: 125075,
      backURL: "https://submit.diyaccounting.co.uk/hmrc/vat/vatLiabilities.html",
      hmrcAccount: "synthetic",
      govClientHeaders: { "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER" },
      testScenario: "COMPLETED",
    });
    expect(journeys.putVatPaymentJourney).toHaveBeenCalledWith("customer-1", {
      clientJourneyId: JOURNEY_ID,
      taxRegime: "Vat",
      reference: "193054661",
      amountInPence: 125075,
      hmrcAccount: "synthetic",
    });
  });

  test("publishes the start with the amount banded and no VRN", async () => {
    await startHandler(startEvent());

    const [[published]] = events.publishActivityEvent.mock.calls;
    expect(published).toMatchObject({ event: "hmrc-vat-payment-started", userSub: "customer-1", detail: { amountBand: "1000-9999" } });
    expect(JSON.stringify(published)).not.toContain("193054661");
  });

  test("takes a Welsh page as the page to come back to", async () => {
    await startHandler(startEvent({ ...START, backPath: "cy/hmrc/receipt/receipts.html" }));

    expect(client.startPayment.mock.calls[0][0].backURL).toBe("https://submit.diyaccounting.co.uk/cy/hmrc/receipt/receipts.html");
  });

  test.each([
    [{ ...START, vrn: "12345678" }, "Invalid VAT registration number format - must be 9 digits"],
    [{ ...START, vrn: undefined }, "Missing VAT registration number"],
    [{ ...START, amountInPence: -5 }, "amountInPence must be a whole number of pence, 0 or more"],
    [{ ...START, amountInPence: 12.5 }, "amountInPence must be a whole number of pence, 0 or more"],
    [{ ...START, backPath: "https://elsewhere.example/" }, "backPath must be one of"],
    [{ ...START, backPath: "hmrc/vat/submitVat.html" }, "backPath must be one of"],
  ])("refuses %j and starts no journey", async (body, message) => {
    const response = await startHandler(startEvent(body));

    expect(response.statusCode).toBe(400);
    expect(bodyOf(response).message).toContain(message);
    expect(client.startPayment).not.toHaveBeenCalled();
    expect(journeys.putVatPaymentJourney).not.toHaveBeenCalled();
  });

  test("answers HMRC's 400 with HMRC's errors and keeps no journey", async () => {
    client.startPayment.mockRejectedValue(new HmrcPaymentRequestError([{ code: "INVALID_REFERENCE", message: "reference is not valid" }]));

    const response = await startHandler(startEvent());

    expect(response.statusCode).toBe(400);
    expect(bodyOf(response).message).toContain("reference is not valid (INVALID_REFERENCE)");
    expect(journeys.putVatPaymentJourney).not.toHaveBeenCalled();
  });

  test("answers 502 when HMRC cannot start the journey", async () => {
    client.startPayment.mockRejectedValue(Object.assign(new Error("HMRC payment start failed with status 503"), { status: 503 }));

    expect((await startHandler(startEvent())).statusCode).toBe(502);
  });
});

describe("a request HMRC never received", () => {
  test.each([
    ["the start", () => startHandler(startEvent()), () => client.startPayment],
    ["the status", () => statusHandler(statusEvent()), () => client.paymentStatus],
  ])("%s answers 400 naming the fraud prevention headers it lacks", async (name, call, send) => {
    send().mockRejectedValue(new HmrcFraudPreventionHeadersMissingError());

    const response = await call();

    expect(response.statusCode).toBe(400);
    expect(bodyOf(response).message).toContain("Missing: Gov-Client-Public-IP");
  });
});

describe("a journey HMRC started that is not stored", () => {
  test("still answers the redirect, so the customer can pay, and logs that its status cannot be read", async () => {
    logged.length = 0;
    journeys.putVatPaymentJourney.mockRejectedValue(new Error("ProvisionedThroughputExceededException"));

    const response = await startHandler(startEvent());

    expect(response.statusCode).toBe(201);
    expect(bodyOf(response).redirectURL).toBe("https://www.tax.service.gov.uk/pay/abc");
    expect(logged.some(({ level, text }) => level === "error" && text.includes("not stored"))).toBe(true);
  });
});

describe("the status event", () => {
  test("is published when the status changes and not on a read that finds it unchanged", async () => {
    journeys.getVatPaymentJourney.mockResolvedValue({
      hashedSub: "hash-1",
      clientJourneyId: JOURNEY_ID,
      hmrcAccount: "synthetic",
      lastStatus: "InProgress",
    });
    client.paymentStatus.mockResolvedValue({ taxRegime: "Vat", amountInPence: 125075, paymentStatus: "InProgress" });
    await statusHandler(statusEvent());
    expect(events.publishActivityEvent).not.toHaveBeenCalled();

    client.paymentStatus.mockResolvedValue({ taxRegime: "Vat", amountInPence: 125075, paymentStatus: "Completed" });
    const response = await statusHandler(statusEvent());

    expect(response.statusCode).toBe(200);
    expect(events.publishActivityEvent).toHaveBeenCalledTimes(1);
    expect(events.publishActivityEvent.mock.calls[0][0].detail.paymentStatus).toBe("Completed");
    expect(journeys.recordVatPaymentStatus).toHaveBeenCalledTimes(2);
  });
});

describe("what the routes log", () => {
  test("logs none of HMRC's words when HMRC refuses or fails a start that names the VRN", async () => {
    logged.length = 0;
    client.startPayment.mockRejectedValueOnce(
      new HmrcPaymentRequestError([{ code: "INVALID_REFERENCE", message: "reference 193054661 is not valid" }]),
    );
    await startHandler(startEvent());
    client.startPayment.mockRejectedValueOnce(Object.assign(new Error("HMRC payment start failed with status 500"), { status: 500 }));
    await startHandler(startEvent());

    expect(logged.length).toBeGreaterThan(0);
    expect(logged.filter(({ text }) => text.includes("193054661"))).toEqual([]);
  });
});

describe("a VAT payment's status", () => {
  test("asks HMRC under the journey's account, keeps the answer and gives it to the customer", async () => {
    const response = await statusHandler(statusEvent());

    expect(response.statusCode).toBe(200);
    expect(bodyOf(response)).toEqual({ clientJourneyId: JOURNEY_ID, taxRegime: "Vat", amountInPence: 125075, paymentStatus: "Completed" });
    expect(journeys.getVatPaymentJourney).toHaveBeenCalledWith("customer-1", JOURNEY_ID, "Vat");
    expect(client.paymentStatus).toHaveBeenCalledWith(JOURNEY_ID, expect.objectContaining({ hmrcAccount: "synthetic" }));
    expect(journeys.recordVatPaymentStatus).toHaveBeenCalledWith(expect.objectContaining({ clientJourneyId: JOURNEY_ID }), "Completed");
    expect(events.publishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "hmrc-vat-payment-status" }));
  });

  test("passes the request's test scenario to HMRC's status read", async () => {
    await statusHandler(buildHmrcEvent({ pathParameters: { clientJourneyId: JOURNEY_ID }, headers: { "Gov-Test-Scenario": "FAILED" } }));

    expect(client.paymentStatus).toHaveBeenCalledWith(JOURNEY_ID, expect.objectContaining({ testScenario: "FAILED" }));
  });

  test("is refused to a customer who did not start the journey, and HMRC is not asked", async () => {
    bundles.enforceBundles.mockResolvedValue({ userSub: "customer-2", bundleIds: ["day-guest"] });
    journeys.getVatPaymentJourney.mockResolvedValue(null);

    const response = await statusHandler(statusEvent());

    expect(response.statusCode).toBe(404);
    expect(journeys.getVatPaymentJourney).toHaveBeenCalledWith("customer-2", JOURNEY_ID, "Vat");
    expect(client.paymentStatus).not.toHaveBeenCalled();
  });

  test("answers 404 when HMRC has no record of the journey", async () => {
    client.paymentStatus.mockResolvedValue(null);

    expect((await statusHandler(statusEvent())).statusCode).toBe(404);
    expect(journeys.recordVatPaymentStatus).not.toHaveBeenCalled();
  });

  test("refuses an id that is not HMRC's journey id", async () => {
    expect((await statusHandler(statusEvent("../../receipts"))).statusCode).toBe(400);
    expect(journeys.getVatPaymentJourney).not.toHaveBeenCalled();
  });
});

describe("the environments the routes answer in", () => {
  test.each([
    ["the start", () => startHandler(startEvent())],
    ["the status", () => statusHandler(statusEvent())],
  ])("%s is refused on prod, where the activity is not listed", async (name, call) => {
    process.env.ENVIRONMENT_NAME = "prod";
    bundles.enforceBundles.mockImplementation(actualBundleManagement.enforceBundles);

    const response = await call();

    expect(response.statusCode).toBe(403);
    expect(client.startPayment).not.toHaveBeenCalled();
    expect(client.paymentStatus).not.toHaveBeenCalled();
  });
});

describe("the amount band", () => {
  test.each([
    [0, "customer-enters"],
    [9999, "under-100"],
    [10000, "100-999"],
    [125075, "1000-9999"],
    [1000000, "10000-and-over"],
  ])("%i pence is %s", (pence, band) => {
    expect(amountBand(pence)).toBe(band);
  });
});
