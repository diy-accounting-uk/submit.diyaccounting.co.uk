// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/company-tax-follow.test.js
// What the Company Tax Return's form answers for each accounting period, as the book's tax takes it.

import { describe, expect, test } from "vitest";
import { BOOK_TAX_ANSWERS, bookTaxAnswers } from "../public/lib/company-tax-follow.js";

const typed = {
  associatedCompanies: "2",
  associatedCompaniesAp2: "1",
  lossesBroughtForward: "4,000",
  lossAgainstTotalProfits: "1000",
  lossAgainstTotalProfitsAp2: "",
};

describe("the answers that a book's tax follows", () => {
  test("a period over twelve months gives one for each of its two accounting periods", () => {
    expect(bookTaxAnswers({ ...typed, periodStart: "2025-01-01", periodEnd: "2026-06-30" })).toEqual({
      associatedCompanies: [2, 1],
      lossesBroughtForward: 4000,
      claimLossAgainstTotalProfits: [1000, 0],
    });
  });

  test("a period of twelve months gives one, whatever the hidden second column holds", () => {
    expect(bookTaxAnswers({ ...typed, associatedCompaniesAp2: "x", periodStart: "2025-04-01", periodEnd: "2026-03-31" })).toEqual({
      associatedCompanies: [2],
      lossesBroughtForward: 4000,
      claimLossAgainstTotalProfits: [1000],
    });
  });

  test("an answer that is no whole number of nil or more gives none", () => {
    const long = { ...typed, periodStart: "2025-01-01", periodEnd: "2026-06-30" };
    for (const wrong of [{ associatedCompaniesAp2: "-1" }, { lossAgainstTotalProfits: "some" }]) {
      expect(bookTaxAnswers({ ...long, ...wrong })).toBeNull();
    }
  });

  test("both columns are followed", () => {
    expect(BOOK_TAX_ANSWERS).toEqual(
      expect.arrayContaining(["associatedCompaniesAp2", "lossAgainstTotalProfitsAp2", "lossesBroughtForward"]),
    );
  });
});
