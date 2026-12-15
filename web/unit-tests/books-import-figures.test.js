// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/books-import-figures.test.js
// The figures a package drop writes on an Income Tax form: a nil figure is the package's blank cell.

import { describe, it, expect, beforeAll } from "vitest";

describe("the figures a package drop writes on the annual form", () => {
  let withoutNilFigures;

  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../public/widgets/books-import.js");
    withoutNilFigures = window.booksImport.withoutNilFigures;
  });

  it("keeps each figure above or below nil and drops each nil figure", () => {
    expect(withoutNilFigures({ annualInvestmentAllowance: 12000, capitalAllowanceMainPool: 0, accountingAdjustment: -40 })).toEqual({
      annualInvestmentAllowance: 12000,
      accountingAdjustment: -40,
    });
  });

  it("keeps a list with rows and drops an empty list", () => {
    const rows = [{ amount: 100, building: { name: "Yard" } }];
    expect(withoutNilFigures({ structuredBuildingAllowance: rows, enhancedStructuredBuildingAllowance: [] })).toEqual({
      structuredBuildingAllowance: rows,
    });
  });

  it("answers no figures for a group of nil figures or no group", () => {
    expect(withoutNilFigures({ goodsAndServicesOwnUse: 0 })).toEqual({});
    expect(withoutNilFigures(undefined)).toEqual({});
  });
});
