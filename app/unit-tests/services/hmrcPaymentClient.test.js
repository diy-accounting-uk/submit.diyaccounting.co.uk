// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcPaymentClient.test.js
// The payment client against the HMRC simulator, over HTTP: each outcome a test scenario sets, the
// journey the payment page completes, HMRC's 400, a rolled client secret, and the fields the
// request leaves out.

import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";

const secret = vi.hoisted(() => ({ readSecret: vi.fn(), refreshAfterAuthFailure: vi.fn() }));
const calls = vi.hoisted(() => ({ putIntegrationCall: vi.fn() }));
vi.mock("@app/lib/cachedSecret.js", () => secret);
vi.mock("@app/data/dynamoDbIntegrationCallRepository.js", () => calls);

const { apiEndpoint: hmrcOAuthEndpoint } = await import("@app/http-simulator/routes/hmrc-oauth.js");
const { apiEndpoint: makePaymentEndpoint, resetPaymentJourneys } = await import("@app/http-simulator/routes/hmrc-make-payment.js");
const { startPayment, paymentStatus, resetPaymentTokensForTest, HmrcPaymentRequestError, PAYMENT_FRIENDLY_NAME } =
  await import("@app/services/hmrcPaymentClient.js");

const VRN = "193054661";
const ROLLED_SECRET = "the-secret-before-the-roll";
const REFUSED_JOURNEY = "refused-journey";
const FAILING_JOURNEY = "failing-journey";
const FAILING_REFERENCE = "999999999";
const FRAUD_HEADERS = { "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER", "Gov-Client-Device-ID": "device-1" };

let server;
let baseUrl;
const received = [];

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    received.push({ method: req.method, path: req.path, headers: req.headers, body: req.body });
    if (req.path === "/oauth/token" && req.body.client_secret === ROLLED_SECRET) {
      return res.status(401).json({ error: "invalid_client", error_description: "Client secret is not valid" });
    }
    // HMRC's own failures, which the simulator never gives: a refused status read and a server error.
    if (req.path === "/payments/make-payment/status" && req.query.clientJourneyId === REFUSED_JOURNEY) {
      return res.status(400).json({ errors: [{ code: "INVALID_JOURNEY_ID", message: "clientJourneyId is not valid" }] });
    }
    if (req.path === "/payments/make-payment/status" && req.query.clientJourneyId === FAILING_JOURNEY) {
      return res.status(500).json({ code: "INTERNAL_SERVER_ERROR", message: "Internal server error" });
    }
    if (req.path === "/payments/make-payment/pay" && req.body.reference === FAILING_REFERENCE) {
      return res.status(500).json({ code: "INTERNAL_SERVER_ERROR", message: "Internal server error" });
    }
    return next();
  });
  hmrcOAuthEndpoint(app);
  makePaymentEndpoint(app);
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  received.length = 0;
  resetPaymentJourneys();
  resetPaymentTokensForTest();
  vi.clearAllMocks();
  process.env.HMRC_SANDBOX_BASE_URI = baseUrl;
  process.env.HMRC_BASE_URI = baseUrl;
  process.env.HMRC_SANDBOX_CLIENT_ID = "sandbox-client";
  process.env.HMRC_CLIENT_ID = "production-client";
  process.env.HMRC_SANDBOX_CLIENT_SECRET_ARN = "arn:sandbox-secret";
  process.env.HMRC_CLIENT_SECRET_ARN = "arn:production-secret";
  delete process.env.HMRC_SANDBOX_CLIENT_SECRET;
  delete process.env.HMRC_CLIENT_SECRET;
  secret.readSecret.mockImplementation(async (arn) => `${arn}-value`);
});

const sent = (path) => received.filter((request) => request.path === path);

describe("starting a payment", () => {
  test("sends the regime, the reference, the amount, the friendly name and the back URL, and answers HMRC's redirect", async () => {
    const started = await startPayment({
      taxRegime: "Vat",
      reference: VRN,
      amountInPence: 125075,
      backURL: "https://submit.diyaccounting.co.uk/hmrc/vat/payment-return.html",
      hmrcAccount: "synthetic",
      govClientHeaders: FRAUD_HEADERS,
    });

    expect(started.clientJourneyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(started.redirectURL).toBe(`${baseUrl}/payments/make-payment/journey/${started.clientJourneyId}`);
    const [pay] = sent("/payments/make-payment/pay");
    expect(pay.body).toEqual({
      taxRegime: "Vat",
      reference: VRN,
      amountInPence: 125075,
      friendlyName: PAYMENT_FRIENDLY_NAME,
      backURL: "https://submit.diyaccounting.co.uk/hmrc/vat/payment-return.html",
    });
    expect(pay.headers.accept).toBe("application/vnd.hmrc.1.0+json");
    expect(pay.headers.authorization).toMatch(/^Bearer mock-hmrc-client-token-/);
    expect(pay.headers["gov-client-connection-method"]).toBe("WEB_APP_VIA_SERVER");
    expect(pay.headers["gov-client-device-id"]).toBe("device-1");
  });

  test("leaves out the back URL when the caller gives none, and sends no test scenario it was not given", async () => {
    await startPayment({ taxRegime: "SelfAssessment", reference: "1234567890", amountInPence: 0, hmrcAccount: "synthetic" });

    const [pay] = sent("/payments/make-payment/pay");
    expect(pay.body).toEqual({
      taxRegime: "SelfAssessment",
      reference: "1234567890",
      amountInPence: 0,
      friendlyName: PAYMENT_FRIENDLY_NAME,
    });
    expect(pay.headers).not.toHaveProperty("gov-test-scenario");
  });

  test("sends the test scenario for a synthetic account only", async () => {
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "live", testScenario: "FAILED" });
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic", testScenario: "FAILED" });

    const [live, synthetic] = sent("/payments/make-payment/pay");
    expect(live.headers).not.toHaveProperty("gov-test-scenario");
    expect(synthetic.headers["gov-test-scenario"]).toBe("FAILED");
  });

  test("names each error of HMRC's 400 in one error", async () => {
    const refused = startPayment({ taxRegime: "Vat", reference: "12345", amountInPence: -1, hmrcAccount: "synthetic" });

    await expect(refused).rejects.toBeInstanceOf(HmrcPaymentRequestError);
    await expect(refused).rejects.toMatchObject({
      status: 400,
      errors: [
        { code: "INVALID_REFERENCE", message: "reference is not valid for the tax regime" },
        { code: "INVALID_AMOUNT", message: "amountInPence must be a whole number of pence, 0 or more" },
      ],
    });
  });
});

describe("HMRC's failures", () => {
  test("a 500 on the start is an error with HMRC's status, and no journey id", async () => {
    const failed = startPayment({ taxRegime: "Vat", reference: FAILING_REFERENCE, amountInPence: 100, hmrcAccount: "synthetic" });

    await expect(failed).rejects.not.toBeInstanceOf(HmrcPaymentRequestError);
    await expect(failed).rejects.toMatchObject({ status: 500, message: "HMRC payment start failed with status 500" });
  });

  test("a 400 on the status read names HMRC's error", async () => {
    const refused = paymentStatus(REFUSED_JOURNEY, { hmrcAccount: "synthetic" });

    await expect(refused).rejects.toBeInstanceOf(HmrcPaymentRequestError);
    await expect(refused).rejects.toMatchObject({
      status: 400,
      errors: [{ code: "INVALID_JOURNEY_ID", message: "clientJourneyId is not valid" }],
    });
  });

  test("a 500 on the status read is an error with HMRC's status", async () => {
    await expect(paymentStatus(FAILING_JOURNEY, { hmrcAccount: "synthetic" })).rejects.toMatchObject({
      status: 500,
      message: "HMRC payment status failed with status 500",
    });
  });
});

describe("the token", () => {
  test("is a client credentials token of the sandbox application for a synthetic account and of the production one otherwise", async () => {
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic" });
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "live" });

    const tokens = sent("/oauth/token").map(({ body }) => [body.grant_type, body.client_id, body.client_secret]);
    expect(tokens).toEqual([
      ["client_credentials", "sandbox-client", "arn:sandbox-secret-value"],
      ["client_credentials", "production-client", "arn:production-secret-value"],
    ]);
  });

  test("is kept for each application while it is valid", async () => {
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic" });
    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 200, hmrcAccount: "synthetic" });

    expect(sent("/oauth/token")).toHaveLength(1);
    expect(sent("/payments/make-payment/pay")).toHaveLength(2);
  });

  test("is asked for again once with the secret read afresh when HMRC refuses a rolled secret", async () => {
    secret.readSecret.mockResolvedValue(ROLLED_SECRET);
    secret.refreshAfterAuthFailure.mockResolvedValue("the-secret-after-the-roll");

    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic" });

    expect(secret.refreshAfterAuthFailure).toHaveBeenCalledWith("arn:sandbox-secret", ROLLED_SECRET);
    expect(sent("/oauth/token").map(({ body }) => body.client_secret)).toEqual([ROLLED_SECRET, "the-secret-after-the-roll"]);
    expect(sent("/payments/make-payment/pay")).toHaveLength(1);
  });

  test("a refused secret that has not rolled stops the payment before HMRC's payment API is called", async () => {
    secret.readSecret.mockResolvedValue(ROLLED_SECRET);
    secret.refreshAfterAuthFailure.mockResolvedValue(undefined);

    await expect(startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic" })).rejects.toThrow(
      "HMRC sandbox token request failed with status 401",
    );
    expect(sent("/payments/make-payment/pay")).toHaveLength(0);
  });

  test("uses the secret an environment variable gives in place of the stored one", async () => {
    process.env.HMRC_SANDBOX_CLIENT_SECRET = "local-secret";

    await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 100, hmrcAccount: "synthetic" });

    expect(secret.readSecret).not.toHaveBeenCalled();
    expect(sent("/oauth/token")[0].body.client_secret).toBe("local-secret");
  });
});

describe("a journey's status", () => {
  test.each([
    ["COMPLETED", "Completed"],
    ["FAILED", "Failed"],
    ["IN_PROGRESS", "InProgress"],
  ])("is %s's outcome, %s, whatever the payment page does", async (scenario, outcome) => {
    const { clientJourneyId, redirectURL } = await startPayment({
      taxRegime: "Vat",
      reference: VRN,
      amountInPence: 5000,
      hmrcAccount: "synthetic",
      testScenario: scenario,
    });
    await fetch(redirectURL);

    expect(await paymentStatus(clientJourneyId, { hmrcAccount: "synthetic", govClientHeaders: FRAUD_HEADERS })).toEqual({
      taxRegime: "Vat",
      amountInPence: 5000,
      paymentStatus: outcome,
    });
    const [status] = sent("/payments/make-payment/status");
    expect(status.headers["gov-client-device-id"]).toBe("device-1");
    expect(status.headers.authorization).toMatch(/^Bearer /);
  });

  test("is in progress until the payment page opens, and completed after, and the page links back", async () => {
    const { clientJourneyId, redirectURL } = await startPayment({
      taxRegime: "Vat",
      reference: VRN,
      amountInPence: 5000,
      backURL: "https://submit.diyaccounting.co.uk/receipt.html?receipt=r1",
      hmrcAccount: "synthetic",
    });

    expect((await paymentStatus(clientJourneyId, { hmrcAccount: "synthetic" })).paymentStatus).toBe("InProgress");
    const page = await (await fetch(redirectURL)).text();
    expect(page).toContain(
      `<a id="returnLink" href="https://submit.diyaccounting.co.uk/receipt.html?receipt=r1">Return to ${PAYMENT_FRIENDLY_NAME}</a>`,
    );
    expect((await paymentStatus(clientJourneyId, { hmrcAccount: "synthetic" })).paymentStatus).toBe("Completed");
  });

  test("sends the test scenario on the status read for a synthetic account only, as HMRC's sandbox keeps no journey", async () => {
    const { clientJourneyId } = await startPayment({ taxRegime: "Vat", reference: VRN, amountInPence: 5000, hmrcAccount: "synthetic" });
    await paymentStatus(clientJourneyId, { hmrcAccount: "synthetic", testScenario: "COMPLETED" });
    await paymentStatus(clientJourneyId, { hmrcAccount: "live", testScenario: "COMPLETED" });
    await paymentStatus(clientJourneyId, { hmrcAccount: "synthetic" });

    const [synthetic, live, none] = sent("/payments/make-payment/status");
    expect(synthetic.headers["gov-test-scenario"]).toBe("COMPLETED");
    expect(live.headers).not.toHaveProperty("gov-test-scenario");
    expect(none.headers).not.toHaveProperty("gov-test-scenario");
  });

  test("is null when HMRC has no record of the journey", async () => {
    expect(await paymentStatus("7f1c1d6e-0000-4000-8000-000000000000", { hmrcAccount: "synthetic" })).toBeNull();
  });
});
