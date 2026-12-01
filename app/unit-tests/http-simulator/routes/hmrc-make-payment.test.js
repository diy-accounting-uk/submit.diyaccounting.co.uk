// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/hmrc-make-payment.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint, resetPaymentJourneys } from "@app/http-simulator/routes/hmrc-make-payment.js";

function buildApp() {
  const app = express();
  app.use(express.json());
  apiEndpoint(app);
  return app;
}

const BEARER = { Authorization: "Bearer simulator-token" };
const VAT_PAYMENT = { taxRegime: "Vat", reference: "193054661", amountInPence: 2500 };

describe("the simulator's Initiate payment API", () => {
  let app;
  beforeEach(() => {
    resetPaymentJourneys();
    app = buildApp();
  });

  test("refuses a start or a status read with no bearer token", async () => {
    expect((await request(app).post("/payments/make-payment/pay").send(VAT_PAYMENT)).status).toBe(401);
    expect((await request(app).get("/payments/make-payment/status?clientJourneyId=x")).status).toBe(401);
  });

  test("refuses a null friendly name, an unknown regime and an unknown test scenario", async () => {
    const nullName = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .send({ ...VAT_PAYMENT, friendlyName: null });
    expect(nullName.status).toBe(400);
    expect(nullName.body.errors).toEqual([{ code: "INVALID_FIELD", message: "friendlyName must be a string when present" }]);

    const regime = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .send({ ...VAT_PAYMENT, taxRegime: "Paye" });
    expect(regime.body.errors.map(({ code }) => code)).toContain("INVALID_TAX_REGIME");

    const scenario = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .set("Gov-Test-Scenario", "REFUNDED")
      .send(VAT_PAYMENT);
    expect(scenario.status).toBe(400);
  });

  test("shows the page with no link back when the start gave no back URL, and escapes what it shows", async () => {
    const started = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .send({ ...VAT_PAYMENT, friendlyName: "<b>Shop</b>" });
    const page = await request(app).get(new URL(started.body.redirectURL).pathname);

    expect(page.status).toBe(200);
    expect(page.text).toContain("£25.00");
    expect(page.text).not.toContain("returnLink");
    expect(page.text).not.toContain("<b>Shop</b>");
  });

  test("starts a Self Assessment journey for a 10-digit UTR and answers its status with the regime", async () => {
    const started = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .set("Gov-Test-Scenario", "COMPLETED")
      .send({ taxRegime: "SelfAssessment", reference: "1234567890", amountInPence: 250000 });
    expect(started.status).toBe(201);

    const status = await request(app)
      .get(`/payments/make-payment/status?clientJourneyId=${started.body.clientJourneyId}`)
      .set(BEARER);
    expect(status.body).toMatchObject({ taxRegime: "SelfAssessment", amountInPence: 250000, paymentStatus: "Completed" });

    const nineDigits = await request(app)
      .post("/payments/make-payment/pay")
      .set(BEARER)
      .send({ taxRegime: "SelfAssessment", reference: "123456789", amountInPence: 250000 });
    expect(nineDigits.body.errors.map(({ code }) => code)).toContain("INVALID_REFERENCE");
  });

  test("answers 404 for the page of a journey it does not hold", async () => {
    expect((await request(app).get("/payments/make-payment/journey/unknown")).status).toBe(404);
  });
});
