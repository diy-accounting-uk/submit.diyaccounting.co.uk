// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcItsaPayment.test.js
// The Self Assessment payment routes: the start refuses a bad UTR, amount or back path and keeps
// the journey, with its regime, for the customer who started it; the status reads only a Self
// Assessment journey of that customer; neither route is listed on prod.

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

const { ingestHandler: startHandler } = await import("@app/functions/hmrc/hmrcItsaPaymentStartPost.js");
const { ingestHandler: statusHandler } = await import("@app/functions/hmrc/hmrcItsaPaymentStatusGet.js");
const actualBundleManagement = await vi.importActual("@app/services/bundleManagement.js");
const { HmrcPaymentRequestError } = await vi.importActual("@app/services/hmrcPaymentClient.js");

const JOURNEY_ID = "4b2c4d6e-1f3a-4c5b-9d7e-8f9a0b1c2d3e";
const UTR = "1234567890";
const START = { utr: UTR, amountInPence: 250000, backPath: "hmrc/itsa/account.html" };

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
  bundles.enforceBundles.mockResolvedValue({ userSub: "customer-1", bundleIds: ["resident-pro"] });
  client.startPayment.mockResolvedValue({ redirectURL: "https://www.tax.service.gov.uk/pay/sa", clientJourneyId: JOURNEY_ID });
  journeys.getVatPaymentJourney.mockResolvedValue({
    hashedSub: "hash-1",
    clientJourneyId: JOURNEY_ID,
    taxRegime: "SelfAssessment",
    reference: UTR,
    amountInPence: 250000,
    hmrcAccount: "synthetic",
  });
  client.paymentStatus.mockResolvedValue({ taxRegime: "SelfAssessment", amountInPence: 250000, paymentStatus: "Completed" });
});

describe("starting a Self Assessment payment", () => {
  test("starts HMRC's journey for the UTR and amount, back to the account page, and keeps it with its regime", async () => {
    const response = await startHandler(startEvent(START, { queryStringParameters: { "Gov-Test-Scenario": "COMPLETED" } }));

    expect(response.statusCode).toBe(201);
    expect(bodyOf(response)).toEqual({ redirectURL: "https://www.tax.service.gov.uk/pay/sa", clientJourneyId: JOURNEY_ID });
    expect(bundles.enforceBundles).toHaveBeenCalledWith(expect.anything(), { activityId: "itsa-payment" });
    expect(client.startPayment).toHaveBeenCalledWith({
      taxRegime: "SelfAssessment",
      reference: UTR,
      amountInPence: 250000,
      backURL: "https://submit.diyaccounting.co.uk/hmrc/itsa/account.html",
      hmrcAccount: "synthetic",
      govClientHeaders: { "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER" },
      testScenario: "COMPLETED",
    });
    expect(journeys.putVatPaymentJourney).toHaveBeenCalledWith("customer-1", {
      clientJourneyId: JOURNEY_ID,
      taxRegime: "SelfAssessment",
      reference: UTR,
      amountInPence: 250000,
      hmrcAccount: "synthetic",
    });
  });

  test("takes a UTR typed with spaces and a Welsh page to come back to", async () => {
    await startHandler(startEvent({ ...START, utr: "12345 67890", backPath: "cy/hmrc/itsa/account.html" }));

    expect(client.startPayment.mock.calls[0][0].reference).toBe(UTR);
    expect(client.startPayment.mock.calls[0][0].backURL).toBe("https://submit.diyaccounting.co.uk/cy/hmrc/itsa/account.html");
  });

  test("publishes the start with the amount banded and no UTR", async () => {
    await startHandler(startEvent());

    const [[published]] = events.publishActivityEvent.mock.calls;
    expect(published).toMatchObject({ event: "hmrc-itsa-payment-started", userSub: "customer-1", detail: { amountBand: "1000-9999" } });
    expect(JSON.stringify(published)).not.toContain(UTR);
  });

  test.each([
    [{ ...START, utr: "123456789" }, "Invalid Unique Taxpayer Reference format - must be 10 digits"],
    [{ ...START, utr: undefined }, "Missing Unique Taxpayer Reference"],
    [{ ...START, amountInPence: -5 }, "amountInPence must be a whole number of pence, more than 0"],
    [{ ...START, amountInPence: 0 }, "amountInPence must be a whole number of pence, more than 0"],
    [{ ...START, backPath: "hmrc/vat/vatLiabilities.html" }, "backPath must be one of"],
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
    expect(journeys.putVatPaymentJourney).not.toHaveBeenCalled();
  });

  test("still answers the redirect when the journey cannot be stored", async () => {
    journeys.putVatPaymentJourney.mockRejectedValue(new Error("ProvisionedThroughputExceededException"));

    const response = await startHandler(startEvent());

    expect(response.statusCode).toBe(201);
    expect(logged.some(({ level, text }) => level === "error" && text.includes("not stored"))).toBe(true);
  });
});

describe("a Self Assessment payment's status", () => {
  test("reads a Self Assessment journey of the customer and gives HMRC's answer", async () => {
    const response = await statusHandler(statusEvent());

    expect(response.statusCode).toBe(200);
    expect(bodyOf(response)).toEqual({
      clientJourneyId: JOURNEY_ID,
      taxRegime: "SelfAssessment",
      amountInPence: 250000,
      paymentStatus: "Completed",
    });
    expect(bundles.enforceBundles).toHaveBeenCalledWith(expect.anything(), { activityId: "itsa-payment" });
    expect(journeys.getVatPaymentJourney).toHaveBeenCalledWith("customer-1", JOURNEY_ID, "SelfAssessment");
    expect(events.publishActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "hmrc-itsa-payment-status", summary: "Self Assessment payment Completed" }),
    );
  });

  test("answers 404 for a journey that is not the customer's Self Assessment journey, and HMRC is not asked", async () => {
    journeys.getVatPaymentJourney.mockResolvedValue(null);

    const response = await statusHandler(statusEvent());

    expect(response.statusCode).toBe(404);
    expect(bodyOf(response).message).toBe("No Self Assessment payment you started has this id");
    expect(client.paymentStatus).not.toHaveBeenCalled();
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
