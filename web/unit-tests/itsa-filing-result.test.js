// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
// @vitest-environment happy-dom

// web/unit-tests/itsa-filing-result.test.js

import { describe, expect, test } from "vitest";
import { propertyFigures } from "../public/lib/itsa-filing-result.js";

const rows = (sections) => propertyFigures(sections).map(({ label, amount }) => [label, amount]);

describe("the figures of a property filing's result", () => {
  test("a UK property update has a row for each kind of income", () => {
    const income = {
      periodAmount: 2075.5,
      otherIncome: 0,
      premiumsOfLeaseGrant: 500,
      reversePremiums: 40,
      taxDeducted: 12,
      rentARoom: { rentsReceived: 30 },
    };
    expect(rows([{ income, expenses: { repairsAndMaintenance: 450.25, residentialFinancialCostsCarriedForward: 900 } }])).toEqual([
      ["Rental income", 2075.5],
      ["Other property income", 0],
      ["Premiums for the grant of a lease", 500],
      ["Reverse premiums", 40],
      ["Rent a room: rents received", 30],
      ["Tax deducted from your income", 12],
      ["Expenses", 450.25],
    ]);
  });

  test("a foreign property update adds each kind over its countries and properties", () => {
    const nice = { rentIncome: { rentAmount: 700 }, otherPropertyIncome: 5, foreignTaxPaidOrDeducted: 20, foreignTaxCreditRelief: true };
    const malaga = { rentIncome: { rentAmount: 300 }, premiumsOfLeaseGrant: 60, specialWithholdingTaxOrUkTaxPaid: 7 };
    expect(rows([undefined, { income: nice }, { income: malaga, expenses: { repairsAndMaintenance: 10 } }])).toEqual([
      ["Rental income", 1000],
      ["Other property income", 5],
      ["Premiums for the grant of a lease", 60],
      ["Foreign tax taken off or paid", 20],
      ["UK tax taken off", 7],
      ["Expenses", 10],
    ]);
  });

  test("an amendment has a row for each figure that it sends and no other", () => {
    expect(rows([{ income: { reversePremiums: 40 } }])).toEqual([["Reverse premiums", 40]]);
  });
});
