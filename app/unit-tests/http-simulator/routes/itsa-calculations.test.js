// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-calculations.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as calculations } from "@app/http-simulator/routes/itsa-calculations.js";
import { apiEndpoint as cumulative } from "@app/http-simulator/routes/itsa-self-employment-cumulative.js";
import { apiEndpoint as annual } from "@app/http-simulator/routes/itsa-self-employment-annual.js";
import { calculationFromHeldFigures } from "@app/http-simulator/scenarios/itsa-calculation-from-held.js";
import { DEFAULT_TRADING_NAME, getBusinessDetailsForScenario } from "@app/http-simulator/scenarios/business-details.js";
import { reset } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const BUSINESS = "XBIS00000000001";
const YEAR = "2026-27";

function buildApp() {
  const app = express();
  app.use(express.json());
  calculations(app);
  cumulative(app);
  annual(app);
  return app;
}

async function calculate(app, calculationType = "intent-to-finalise") {
  const trigger = await request(app).post(`/individuals/calculations/${NINO}/self-assessment/${YEAR}/trigger/${calculationType}`);
  expect(trigger.status).toBe(202);
  const retrieve = await request(app).get(`/individuals/calculations/${NINO}/self-assessment/${YEAR}/${trigger.body.calculationId}`);
  expect(retrieve.status).toBe(200);
  return retrieve.body;
}

describe("the simulated calculation", () => {
  beforeEach(() => reset());

  test("works the tax from the year's held figures and lists the business", async () => {
    const app = buildApp();
    const before = Date.now();
    await request(app)
      .put(`/individuals/business/self-employment/${NINO}/${BUSINESS}/cumulative/${YEAR}`)
      .send({
        periodDates: { periodStartDate: "2026-04-06", periodEndDate: "2027-04-05" },
        periodIncome: { turnover: 30000 },
        periodExpenses: { costOfGoods: 4000, adminCosts: 1000 },
      })
      .expect(204);

    const body = await calculate(app);

    expect(body.inputs.incomeSources.businessIncomeSources).toEqual([
      {
        incomeSourceId: BUSINESS,
        incomeSourceType: "self-employment",
        incomeSourceName: DEFAULT_TRADING_NAME,
        latestPeriodEndDate: "2027-04-05",
      },
    ]);
    expect(body.calculation.businessProfitAndLoss[0]).toMatchObject({ totalIncome: 30000, totalExpenses: 5000, netProfit: 25000 });
    expect(body.calculation.taxCalculation.incomeTax.totalIncomeTaxDue).toBe(2486);
    expect(body.calculation.taxCalculation.nics.totalNic).toBe(745.8);
    expect(body.calculation.taxCalculation.totalIncomeTaxAndNicsDue).toBe(3231.8);
    expect(body.metadata.calculationType).toBe("intent-to-finalise");
    expect(Date.parse(body.metadata.calculationTimestamp)).toBeGreaterThanOrEqual(before - 1000);
  });

  test("takes the annual allowances off the profit and charges no Class 4 when an exemption is given", async () => {
    const app = buildApp();
    await request(app)
      .put(`/individuals/business/self-employment/${NINO}/${BUSINESS}/cumulative/${YEAR}`)
      .send({ periodIncome: { turnover: 30000 }, periodExpenses: { costOfGoods: 5000 } })
      .expect(204);
    await request(app)
      .put(`/individuals/business/self-employment/${NINO}/${BUSINESS}/annual/${YEAR}`)
      .send({ allowances: { annualInvestmentAllowance: 8000 }, nonFinancials: { class4NicsExemptionReason: "over-state-pension-age" } })
      .expect(204);

    const body = await calculate(app);

    expect(body.calculation.businessProfitAndLoss[0]).toMatchObject({ totalDeductions: 8000, netProfit: 17000 });
    expect(body.calculation.taxCalculation.incomeTax.totalIncomeTaxDue).toBe(886);
    expect(body.calculation.taxCalculation.nics.totalNic).toBe(0);
  });

  test("answers HMRC's published example when no figures are held, stamped with the trigger time", async () => {
    const before = Date.now();
    const body = await calculate(buildApp(), "in-year");
    expect(body.calculation.taxCalculation.totalIncomeTaxAndNicsDue).toBe(1900);
    expect(Date.parse(body.metadata.calculationTimestamp)).toBeGreaterThanOrEqual(before - 1000);
  });

  test("names the business the business details list answers with", () => {
    const [business] = getBusinessDetailsForScenario(undefined).listOfBusinesses;
    expect(business.tradingName).toBe(DEFAULT_TRADING_NAME);
    expect(business.tradingName).not.toMatch(/simulated/i);
  });

  test("a profit under the Personal Allowance owes nothing", () => {
    const body = calculationFromHeldFigures({
      nino: NINO,
      taxYear: YEAR,
      calculationId: "c1",
      calculationType: "intent-to-finalise",
      calculationTimestamp: "2027-05-01T10:00:00.000Z",
      businesses: [{ businessId: BUSINESS, summary: { periodIncome: { turnover: 1500 }, periodExpenses: { costOfGoods: 300 } } }],
    });
    expect(body.calculation.businessProfitAndLoss[0].netProfit).toBe(1200);
    expect(body.calculation.taxCalculation.totalIncomeTaxAndNicsDue).toBe(0);
  });

  test("a loss shows as a net loss and owes nothing", () => {
    const body = calculationFromHeldFigures({
      nino: NINO,
      taxYear: YEAR,
      calculationId: "c2",
      calculationType: "in-year",
      calculationTimestamp: "2027-05-01T10:00:00.000Z",
      businesses: [{ businessId: BUSINESS, summary: { periodIncome: { turnover: 1000 }, periodExpenses: { costOfGoods: 1500 } } }],
    });
    expect(body.calculation.businessProfitAndLoss[0]).toMatchObject({ netProfit: 0, netLoss: 500 });
    expect(body.calculation.taxCalculation.totalIncomeTaxAndNicsDue).toBe(0);
  });
});
