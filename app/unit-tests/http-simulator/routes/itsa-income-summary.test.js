// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-income-summary.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaIncomeSummaryEndpoint, incomeSummaryOf } from "@app/http-simulator/routes/itsa-income-summary.js";
import { periodSummaryKey, reset as resetState, storePeriodSummary } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const BUSINESS_ID = "XAIS12345678901";
const path = (typeOfBusiness, taxYear, businessId = BUSINESS_ID) =>
  `/individuals/self-assessment/income-summary/${NINO}/${typeOfBusiness}/${taxYear}/${businessId}`;

describe("http-simulator/routes/itsa-income-summary", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = express();
    itsaIncomeSummaryEndpoint(app);
  });

  test("a business with no updates held answers 400 RULE_NO_INCOME_SUBMISSIONS_EXIST", async () => {
    const response = await request(app).get(path("self-employment", "2025-26"));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("RULE_NO_INCOME_SUBMISSIONS_EXIST");
  });

  test("works the totals from the year's cumulative summary", async () => {
    storePeriodSummary(periodSummaryKey(NINO, BUSINESS_ID, "2025-26"), {
      periodDates: { periodStartDate: "2025-04-06", periodEndDate: "2026-01-05" },
      periodIncome: { turnover: 30000, other: 500.25, taxTakenOffTradingIncome: 100 },
      periodExpenses: { costOfGoods: 4000, travelCosts: 750, travelCostsDisallowable: 50 },
    });
    const response = await request(app).get(path("self-employment", "2025-26"));
    expect(response.status).toBe(200);
    expect(response.body.total).toEqual({ income: 30500.25, expenses: 4750, additions: 0, deductions: 0, accountingAdjustments: 0 });
    expect(response.body.profit).toEqual({ net: 25750.25, taxable: 25750.25 });
    expect(response.body.loss).toEqual({ net: 0, taxable: 0 });
  });

  test("expenses above the income give a loss", () => {
    expect(incomeSummaryOf({ periodIncome: { turnover: 1000 }, periodExpenses: { consolidatedExpenses: 1500 } })).toEqual({
      total: { income: 1000, expenses: 1500, additions: 0, deductions: 0, accountingAdjustments: 0 },
      profit: { net: 0, taxable: 0 },
      loss: { net: 500, taxable: 500 },
    });
  });

  test.each([
    [path("self-employment", "2025-26").replace(NINO, "nope"), "FORMAT_NINO"],
    [path("partnership", "2025-26"), "FORMAT_TYPE_OF_BUSINESS"],
    [path("self-employment", "2025"), "FORMAT_TAX_YEAR"],
    [path("self-employment", "2025-27"), "RULE_TAX_YEAR_RANGE_INVALID"],
    [path("self-employment", "2016-17"), "RULE_TAX_YEAR_NOT_SUPPORTED"],
    [path("foreign-property", "2018-19"), "RULE_TAX_YEAR_NOT_SUPPORTED"],
    [path("self-employment", "2025-26", "123"), "FORMAT_BUSINESS_ID"],
  ])("refuses %s with %s", async (url, code) => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });
});
