// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/itsa-income-tax.test.js

import { describe, test, expect } from "vitest";
import { incomeTaxOn, childBenefitChargeOf } from "@app/http-simulator/scenarios/itsa-income-tax.js";

const income = (overrides) => ({ nonSavings: 0, savings: 0, dividends: 0, bandExtension: 0, ...overrides });
const tax = (overrides, taxYear = "2025-26") => {
  const figures = income(overrides);
  return incomeTaxOn({ ...figures, adjustedNetIncome: figures.nonSavings + figures.savings + figures.dividends }, taxYear);
};

describe("the simulator's Income Tax", () => {
  test("taxes pay at 20% above the personal allowance, 40% above the basic rate limit and 45% above 125,140", () => {
    expect(tax({ nonSavings: 12570 })).toBe(0);
    expect(tax({ nonSavings: 30000 })).toBe(3486);
    expect(tax({ nonSavings: 60000 })).toBe(11432);
    // At 125,140 the allowance has gone: 37,700 at 20% and 87,440 at 40%.
    expect(tax({ nonSavings: 125140 })).toBe(42516);
    expect(tax({ nonSavings: 150000 })).toBe(42516 + 24860 * 0.45);
  });

  test("Gift Aid and pension contributions extend the basic rate limit", () => {
    expect(tax({ nonSavings: 60000, bandExtension: 5000 })).toBe(11432 - 5000 * 0.2);
  });

  test("savings take the starting rate and the personal savings allowance before they are taxed", () => {
    // Pay of 15,000 leaves 2,570 of the 5,000 starting rate; with 1,000 of allowance 3,570 is at nil.
    expect(tax({ nonSavings: 15000, savings: 4000 })).toBe(486 + 430 * 0.2);
    // A higher rate taxpayer has 500 of allowance and no starting rate.
    expect(tax({ nonSavings: 60000, savings: 1000 })).toBe(11432 + 500 * 0.4);
  });

  test("dividends take the dividend allowance, then 8.75% in the basic rate band", () => {
    expect(tax({ nonSavings: 15000, dividends: 1750 })).toBeCloseTo(486 + 1250 * 0.0875, 2);
    expect(tax({ nonSavings: 15000, dividends: 1750 }, "2023-24")).toBeCloseTo(486 + 750 * 0.0875, 2);
  });
});

describe("the simulator's High Income Child Benefit Charge", () => {
  test("is nothing at or under 60,000 of adjusted net income from 2024-25", () => {
    expect(childBenefitChargeOf(1331.2, 60000, "2025-26").highIncomeBenefitCharge).toBe(0);
  });

  test("takes 1% of the benefit for every 200 over the threshold, in whole pounds", () => {
    expect(childBenefitChargeOf(1331.2, 70000, "2025-26")).toEqual({
      adjustedNetIncome: 70000,
      amountOfChildBenefitReceived: 1331.2,
      incomeThreshold: 60000,
      childBenefitChargeTaper: 200,
      rate: 1,
      highIncomeBenefitCharge: 665,
    });
  });

  test("takes the whole benefit at 80,000 and over, and uses 50,000 and 100 before 2024-25", () => {
    expect(childBenefitChargeOf(1331.2, 95000, "2025-26").highIncomeBenefitCharge).toBe(1331);
    expect(childBenefitChargeOf(1000, 55000, "2023-24")).toMatchObject({
      incomeThreshold: 50000,
      childBenefitChargeTaper: 100,
      highIncomeBenefitCharge: 500,
    });
  });
});
