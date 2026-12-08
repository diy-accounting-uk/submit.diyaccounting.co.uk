// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/accrualBookAccounts.test.js
// A Company book with a year-end accrual (840 of electricity, credited to 2350) and a prepayment
// (1,500 of insurance, debited to 1350), each marked to reverse the day after the period end: the
// micro-entity accounts show both as headings of their own, the small company accounts fold them
// into debtors and the creditors due within one year, and each document carries the concepts.

import path from "node:path";
import { describe, test, expect } from "vitest";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { readIxbrl } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-reader.js";
import { deriveMicroEntityAccounts } from "@app/services/microEntityAccounts.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";
import { buildMicroEntityAccounts } from "@app/services/microEntityAccountsIxbrl.js";
import { buildSmallCompanyAccounts } from "@app/services/smallCompanyAccountsIxbrl.js";
import { linesFromOpeningBalance, linesFromPublishedBalanceSheet, roundForFiling } from "@app/services/microEntityAccountsFromResults.js";
import {
  roundSmallCompanyBalanceSheet,
  smallCompanyLinesFromOpeningBalance,
  smallCompanyLinesFromPublishedBalanceSheet,
} from "@app/services/smallCompanyAccountsFromResults.js";
import { ixbrlStructureProblems } from "@app/lib/ixbrlStructure.js";

const ACCRUALS_BOOK = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd-accruals");
const PLAIN_BOOK = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd");
const REGISTERED_OFFICE = { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" };
const PERIOD_END = "2026-03-31";

function session(directory) {
  const { book, lines } = loadDiyaGlData(directory);
  return { book, lines };
}

function factValue(xhtml, localName) {
  return readIxbrl(xhtml).facts.find((fact) => fact.localName === localName && (fact.period.instant ?? fact.period.endDate) === PERIOD_END)
    ?.value;
}

describe("micro-entity accounts from a book with an accrual and a prepayment", () => {
  test("the book is saved at diya-gl/4 and its journals carry the reversal date", () => {
    const { book, lines } = session(ACCRUALS_BOOK);
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
    const marked = lines.filter((line) => line["diya-gl:reverseOn"]);
    expect(marked.map((line) => line["diya-gl:reverseOn"])).toEqual(["2026-04-01", "2026-04-01", "2026-04-01", "2026-04-01"]);
  });

  test("shows the prepayment and the accrual as headings of their own, with nil comparatives", async () => {
    const accounts = await deriveMicroEntityAccounts(session(ACCRUALS_BOOK));
    expect(accounts.balanceSheet.currentYear).toMatchObject({ prepaymentsAccruedIncome: 1500, accrualsDeferredIncome: 840 });
    expect(accounts.balanceSheet.priorYear).toMatchObject({ prepaymentsAccruedIncome: 0, accrualsDeferredIncome: 0 });
    const { currentYear } = accounts.balanceSheet;
    expect(
      currentYear.fixedAssets +
        currentYear.currentAssets +
        currentYear.prepaymentsAccruedIncome -
        currentYear.creditorsWithinOneYear -
        currentYear.creditorsAfterOneYear -
        currentYear.accrualsDeferredIncome,
    ).toBe(currentYear.capitalAndReserves);
  });

  test("leaves both headings out of a book without them", async () => {
    const accounts = await deriveMicroEntityAccounts(session(PLAIN_BOOK));
    expect(accounts.balanceSheet.currentYear).not.toHaveProperty("prepaymentsAccruedIncome");
    expect(accounts.balanceSheet.currentYear).not.toHaveProperty("accrualsDeferredIncome");
    expect(accounts.balanceSheet.priorYear).not.toHaveProperty("accrualsDeferredIncome");
  });

  test("the derived figures build a document that carries the FRS 105 concepts", async () => {
    const accounts = await deriveMicroEntityAccounts(session(ACCRUALS_BOOK));
    const xhtml = buildMicroEntityAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice: REGISTERED_OFFICE,
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      directorName: accounts.directorName,
      directorsAdvances: (accounts.directorsAdvances ?? []).map((advance) => ({ ...advance, terms: "Interest free" })),
      dateOfApproval: "2026-09-01",
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
    });
    expect(ixbrlStructureProblems(xhtml)).toEqual([]);
    expect(factValue(xhtml, "PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal")).toBe(1500);
    expect(factValue(xhtml, "AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal")).toBe(840);
    expect(xhtml).toContain("Prepayments and accrued income");
    expect(xhtml).toContain("Accruals and deferred income");
  });
});

describe("small company accounts from a book with an accrual and a prepayment", () => {
  test("folds the prepayment into debtors and the accrual into the creditors due within one year", async () => {
    const accounts = await deriveSmallCompanyAccounts(session(ACCRUALS_BOOK));
    const { currentYear, priorYear } = accounts.balanceSheet;
    expect(currentYear).toMatchObject({ prepayments: 1500, accruals: 840 });
    expect(currentYear.debtors).toBe(currentYear.tradeDebtors + currentYear.otherDebtors + currentYear.amountsOwedByDirectors + 1500);
    expect(priorYear).toMatchObject({ prepayments: 0, accruals: 0 });
  });

  test("the derived figures build a document that carries the FRS 102 concepts", async () => {
    const accounts = await deriveSmallCompanyAccounts(session(ACCRUALS_BOOK));
    const xhtml = buildSmallCompanyAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice: REGISTERED_OFFICE,
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      principalActivity: "Software",
      accountingPolicies: "Prepared under FRS 102 section 1A.",
      directors: accounts.directors,
      directorName: accounts.directorName,
      dateOfApproval: "2026-09-01",
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
      profitAndLoss: { current: accounts.profitAndLoss.currentYear },
      fixedAssetNote: accounts.fixedAssetNote,
      directorsAdvances: (accounts.directorsAdvances ?? []).map((advance) => ({ ...advance, terms: "Interest free" })),
      securedDebts: accounts.securedDebts,
      dividends: accounts.dividends,
    });
    expect(ixbrlStructureProblems(xhtml)).toEqual([]);
    expect(factValue(xhtml, "PrepaymentsAccruedIncome")).toBe(1500);
    expect(factValue(xhtml, "AccruedLiabilities")).toBe(840);
  });
});

describe("called up share capital not paid, long-term debtors, provisions, deferred tax and intangible assets from a book", () => {
  // F5 50 + F6 1,000 + E13 2,000 (E11 1,500, E12 500) + F24 2,000 - E20 500 (E16) - F27 750 = 3,800.
  const sheet = {
    F5: 50,
    F6: 1000,
    E11: 1500,
    E12: 500,
    E13: 2000,
    F24: 2000,
    E16: 500,
    E20: 500,
    F27: 750,
    F33: 3800,
    F36: 100,
    F39: 3800,
  };
  const trialBalance = { EJ45: -300 };
  const opening = {
    share_capital_not_paid: 25,
    long_term_debtors: 2000,
    provisions_for_liabilities: 400,
    deferred_tax: 300,
    intangible_cost: 1000,
    intangible_amortisation: 100,
    share_capital: 100,
    retained_earnings: 2125,
  };

  test("the micro-entity lines carry called up share capital not paid and provisions as headings, and long-term debtors in current assets", () => {
    const lines = linesFromPublishedBalanceSheet(sheet);
    expect(lines).toMatchObject({ calledUpShareCapitalNotPaid: 50, currentAssets: 4000, provisionsForLiabilities: 750 });
    expect(roundForFiling(lines)).toMatchObject({
      calledUpShareCapitalNotPaid: 50,
      provisionsForLiabilities: 750,
      capitalAndReserves: 3800,
    });
  });

  test("the micro-entity opening balance takes the intangible assets into fixed assets and the deferred tax into provisions", () => {
    const lines = linesFromOpeningBalance(opening);
    expect(lines).toMatchObject({ fixedAssets: 900, currentAssets: 2000, calledUpShareCapitalNotPaid: 25, provisionsForLiabilities: 700 });
    expect(roundForFiling(lines).capitalAndReserves).toBe(2225);
  });

  test("the small company lines show debtors due after more than one year, the deferred tax within provisions, and called up share capital not paid as a debtor of its own", () => {
    const lines = roundSmallCompanyBalanceSheet(smallCompanyLinesFromPublishedBalanceSheet(sheet, trialBalance));
    expect(lines).toMatchObject({
      debtors: 3550,
      tradeDebtors: 1500,
      otherDebtors: 0,
      calledUpShareCapitalNotPaidInDebtors: 50,
      debtorsAfterOneYear: 2000,
      provisionsForLiabilities: 750,
      deferredTax: 300,
      capitalAndReserves: 3800,
    });
  });

  test("the small company opening balance gives the same lines", () => {
    const lines = roundSmallCompanyBalanceSheet(smallCompanyLinesFromOpeningBalance(opening));
    expect(lines).toMatchObject({
      fixedAssets: 900,
      debtors: 2025,
      otherDebtors: 0,
      calledUpShareCapitalNotPaidInDebtors: 25,
      debtorsAfterOneYear: 2000,
      provisionsForLiabilities: 700,
      deferredTax: 300,
      capitalAndReserves: 2225,
    });
  });

  test("a book with none of them shows none of their lines", async () => {
    const micro = await deriveMicroEntityAccounts(session(PLAIN_BOOK));
    const small = await deriveSmallCompanyAccounts(session(PLAIN_BOOK));
    for (const year of [micro.balanceSheet.currentYear, micro.balanceSheet.priorYear]) {
      expect(year).not.toHaveProperty("calledUpShareCapitalNotPaid");
      expect(year).not.toHaveProperty("provisionsForLiabilities");
    }
    for (const year of [small.balanceSheet.currentYear, small.balanceSheet.priorYear]) {
      expect(year).not.toHaveProperty("debtorsAfterOneYear");
      expect(year).not.toHaveProperty("deferredTax");
    }
    expect(small).not.toHaveProperty("intangibleAssetNote");
    expect(small).not.toHaveProperty("deferredTaxCharge");
  });
});
