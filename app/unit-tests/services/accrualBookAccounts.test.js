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
import { linesFromPublishedBalanceSheet, refuseLinesNotFiledFromABook } from "@app/services/microEntityAccountsFromResults.js";
import { smallCompanyLinesFromPublishedBalanceSheet } from "@app/services/smallCompanyAccountsFromResults.js";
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

describe("balance sheet lines the book paths do not file yet", () => {
  const balanced = { F33: 1000, F39: 1000 };

  test("refuses debtors due after more than one year on the published balance sheet, naming the amount", () => {
    expect(() => linesFromPublishedBalanceSheet({ ...balanced, F24: 2000 })).toThrow(
      "The DIYA-GL book carries debtors due after more than one year of 2000, which Submit does not yet file from a book; enter the accounts on the form instead",
    );
    expect(() => smallCompanyLinesFromPublishedBalanceSheet({ ...balanced, F24: 2000 })).toThrow(
      /debtors due after more than one year of 2000/,
    );
  });

  test("refuses called up share capital not paid and provisions on the published balance sheet", () => {
    expect(() => linesFromPublishedBalanceSheet({ ...balanced, F5: 50 })).toThrow(/called up share capital not paid of 50/);
    expect(() => smallCompanyLinesFromPublishedBalanceSheet({ ...balanced, F27: 750 })).toThrow(/provisions for liabilities of 750/);
  });

  test("refuses an opening provision or deferred tax balance", () => {
    expect(() => refuseLinesNotFiledFromABook({}, { provisions_for_liabilities: 400 })).toThrow(/provisions for liabilities of 400/);
    expect(() => refuseLinesNotFiledFromABook({}, { deferred_tax: 300 })).toThrow(/deferred tax of 300/);
    expect(() => refuseLinesNotFiledFromABook({}, { share_capital_not_paid: 25 })).toThrow(/called up share capital not paid of 25/);
  });

  test("refuses an opening debtor due after more than one year", () => {
    expect(() => refuseLinesNotFiledFromABook({}, { long_term_debtors: 2000 })).toThrow(/debtors due after more than one year of 2000/);
  });

  test("accepts a balance sheet with none of them", () => {
    expect(() => refuseLinesNotFiledFromABook({ ...balanced, F5: 0, F24: 0, F27: 0 }, { deferred_tax: 0 })).not.toThrow();
  });
});
