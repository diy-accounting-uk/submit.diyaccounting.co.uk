// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/companyBookResults.test.js
// The Company Tax Return and the accounts of one book state one Corporation Tax, the diya-gl package's computation of it,
// for each example company book and for a book of more than twelve months.

import { describe, expect, test } from "vitest";
import { deriveCompanyTax } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { companyBookResults } from "@app/services/companyBookResults.js";
import { ct600FiguresFromResults, validateCt600Figures } from "@app/services/ct600Figures.js";
import { deriveLongPeriodReturns } from "@app/services/ct600LongPeriod.js";
import { deriveCompanyTaxReturn, ltdTaxDataForPeriodEnd } from "@app/services/ct600Xml.js";
import { deriveMicroEntityAccounts } from "@app/services/microEntityAccounts.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";

const COMPANY = {
  companyName: "Alder Joinery Ltd",
  companyNumber: "00000007",
  utr: "8596148860",
  companyType: 0,
  declarantName: "Carol Smith",
  declarantStatus: "Director",
};

// The return's tax, the accounts' charge and the workbook's own tax, for each example.
const EXAMPLES = [
  ["fixtures/diya-gl/dormant-ltd", 0, 0, 0],
  ["fixtures/diya-gl/precision-code-ltd", 31282.21, 31282, 31282.12],
  ["fixtures/diya-gl/precision-code-ltd-accruals", 31457.1, 31457, 31457.02],
  ["fixtures/diya-gl/precision-code-ltd-loan", 31282.21, 31282, 31282.12],
  ["fixtures/diya-gl/precision-code-ltd-loan-large", 74299.25, 74299, 74299.17],
  ["fixtures/diya-gl/precision-code-ltd-provisions", 31123.21, 31123, 31123.12],
  ["fixtures/diya-gl/precision-code-ltd-year-before", 31282.21, 31282, 31282.12],
  ["fixtures/diya-gl/willow-design-ltd", 6080, 6080, 6080],
  ["mcp/test/fixtures/brickwork-pro-ltd-vat", 1514.11, 1514, 1514.11],
  ["mcp/test/fixtures/precision-code-ltd-full", 31774.99, 31775, 31774.9],
];

// The director's loan that a book shows as lent in its year, which the return asks about.
function loanAnswers(accounts) {
  const [advance] = accounts.directorsAdvances ?? [];
  if (!advance?.advanced) return {};
  return { loansToParticipators: { releasedBeforeEnd: false, loans: [{ name: advance.name, amount: advance.advanced }], repayments: [] } };
}

describe("one Corporation Tax for the return and the accounts of a book", () => {
  test.each(EXAMPLES)("%s", async (directory, returnTax, accountsTax, workbookTax) => {
    const session = loadDiyaGlData(directory);
    const small = await deriveSmallCompanyAccounts(session);
    const { boxes, figures } = await deriveCompanyTaxReturn(session, COMPANY, loanAnswers(small));
    const micro = await deriveMicroEntityAccounts(session);
    const tax = await deriveCompanyTax(session.book, session.lines);

    expect(boxes[440]).toBe(returnTax);
    expect(figures.profitAndLoss.current.tax).toBe(accountsTax);
    expect(Math.round(tax.tax)).toBe(accountsTax);
    expect(tax.accounts.corporationTaxCharge.workbook).toBe(workbookTax);
    // The accounts' tax line holds the deferred tax of the year too, and the two are rounded together.
    expect(Math.abs(small.profitAndLoss.currentYear.tax - (small.deferredTaxCharge?.currentYear ?? 0) - accountsTax)).toBeLessThan(2);
    expect(micro.balanceSheet.currentYear.capitalAndReserves).toBe(small.balanceSheet.currentYear.capitalAndReserves);
    expect(micro.workbookDifferences).toEqual(tax.workbookDifferences);
    // The return rounds each figure to whole pounds, so its tax can stand up to a pound from the computation's.
    expect(Math.abs(boxes[440] - tax.tax)).toBeLessThan(1);
  });

  test("the boxes add up in whole pounds, with a loss on an asset sold and a pool that a sale comes off", async () => {
    const { boxes, computationLines } = await deriveCompanyTaxReturn(loadDiyaGlData(EXAMPLES[1][0]), COMPANY);
    expect(computationLines.lossOnAssetsSold).toBe(172);
    expect(boxes[155] + boxes[170]).toBe(boxes[235]);
    expect(boxes[300] - boxes[305]).toBe(boxes[315]);
    expect(boxes[430] - boxes[435]).toBeCloseTo(boxes[440], 2);
    for (const box of [145, 155, 170, 235, 300, 305, 315, 690, 705]) expect(Number.isInteger(boxes[box]), `box ${box}`).toBe(true);
  });
});

describe("a book of more than twelve months", () => {
  const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount) => ({
    ...{ entryNumber, sourceJournalID, postingDate, accountMainID, amount },
    ...{ documentType: "invoice", detailComment: "Example" },
  });
  const book = buildNewBook({ product: "ltd", businessName: COMPANY.companyName, yearEnd: "2026-03-31" });
  book.documentInfo.periodCoveredStart = "2025-01-01";
  const lines = [
    line("S-1", "sales", "2025-06-01", "sales-product-a", 120000),
    line("P-1", "purchases", "2025-07-01", "fixed-asset-purchases", 10000),
    line("P-2", "purchases", "2026-02-01", "fixed-asset-purchases", 4000),
  ];

  test("gives each of its two returns its own period's allowances, and their tax is the accounts' charge", async () => {
    const { results, companyTax } = await companyBookResults(book, lines);
    const figures = { ...ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax), ...COMPANY };
    expect(figures.accountingPeriods.map((period) => period.annualInvestmentAllowance)).toEqual([10000, 4000]);
    expect(figures).not.toHaveProperty("workingSheet");
    const taxData = { ...ltdTaxDataForPeriodEnd("2025-12-31"), ...ltdTaxDataForPeriodEnd("2026-03-31") };
    const returns = deriveLongPeriodReturns(figures, taxData, { today: "2026-12-24" });
    expect(returns.map(({ periodStart, periodEnd }) => [periodStart, periodEnd])).toEqual([
      ["2025-01-01", "2025-12-31"],
      ["2026-01-01", "2026-03-31"],
    ]);
    const filed = returns.reduce((total, { boxes }) => total + boxes[440], 0);
    expect(Math.abs(filed - companyTax.tax)).toBeLessThan(1);
    expect(figures.profitAndLoss.current.tax).toBe(Math.round(companyTax.tax));
  });
});

describe("the boxes that the package's computation answers", () => {
  const newBook = (yearEnd, set = () => {}) => {
    const book = buildNewBook({ product: "ltd", businessName: COMPANY.companyName, yearEnd });
    set(book);
    return book;
  };
  const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
    ...{ entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example" },
    ...more,
  });
  const boxesOf = async (session) => {
    const { boxes } = await deriveCompanyTaxReturn(session, COMPANY);
    const [period] = (await deriveCompanyTax(session.book, session.lines)).accountingPeriods;
    return { ours: boxes, theirs: period.boxes };
  };

  test.each([
    ["a year that spans 1 April 2023, when the limits changed", "2023-12-31", [undefined, 0, 0]],
    ["a year that spans another 1 April", "2025-12-31", [0, undefined, undefined]],
  ])("%s files the associated companies as the package does", async (_label, yearEnd, expected) => {
    const lines = [line("S-1", "sales", `${yearEnd.slice(0, 4)}-06-01`, "sales-product-a", 60000)];
    const { ours, theirs } = await boxesOf({ book: newBook(yearEnd), lines });
    for (const [index, box] of [326, 327, 328].entries()) {
      expect(ours[box], `box ${box}`).toBe(expected[index]);
      expect(theirs[box], `the package's box ${box}`).toBe(expected[index]);
    }
  });

  test("a special rate asset puts its annual investment allowance in box 695 and an ordinary one in box 705", async () => {
    const book = newBook("2026-03-31", (made) => {
      made.fixedAssets = [
        { assetID: "A-1", description: "Air conditioning", capitalAllowancePool: "special", accountMainID: "fixed-asset-purchases" },
      ];
    });
    const lines = [
      line("S-1", "sales", "2025-06-01", "sales-product-a", 90000),
      line("P-1", "purchases", "2025-07-01", "fixed-asset-purchases", 10000, { "diya-gl:assetID": "A-1" }),
      line("P-2", "purchases", "2025-07-02", "fixed-asset-purchases", 4000),
    ];
    const { ours, theirs } = await boxesOf({ book, lines });
    expect([ours[690], ours[695], ours[705]]).toEqual([14000, 10000, 4000]);
    expect([theirs[690], theirs[695], theirs[705]]).toEqual([14000, 10000, 4000]);
  });

  test("a purchase on the side of a refund, and plant that could be new, reach the return's answers", async () => {
    const lines = [
      line("S-1", "sales", "2025-06-01", "sales-product-a", 3_000_000),
      line("P-1", "purchases", "2025-07-01", "fixed-asset-purchases", 1_500_000),
      line("P-2", "purchases", "2025-07-02", "advertising", 100, { debitCreditCode: "C" }),
    ];
    const accounts = await deriveSmallCompanyAccounts({ book: newBook("2026-03-31"), lines });
    expect(accounts.sideUnclear.map(({ entryNumber }) => entryNumber)).toEqual(["P-2"]);
    const { results, companyTax } = await companyBookResults(newBook("2026-03-31"), lines);
    const { couldClaimMore } = ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax);
    expect(couldClaimMore).toEqual([expect.stringMatching(/full expensing gives 100% of new plant/)]);
  });
});

describe("the answers that a book does not hold", () => {
  test("associated companies and losses of earlier years change the charge of the return and of the accounts alike", async () => {
    const { book, lines } = loadDiyaGlData(EXAMPLES[1][0]);
    const { results, companyTax } = await companyBookResults(book, lines, { associatedCompanies: [1], lossesBroughtForward: 4000 });
    const figures = { ...ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax), ...COMPANY, associatedCompanies: 1 };
    expect(figures.lossesBroughtForward).toBe(4000);
    expect(validateCt600Figures(figures, { taxDataByYear: ltdTaxDataForPeriodEnd(figures.periodEnd) })).toEqual([]);
    expect(figures.profitAndLoss.current.tax).toBe(Math.round(companyTax.tax));
    expect(companyTax.tax).toBe(32049.17);
  });

  const line = (entryNumber, sourceJournalID, accountMainID, amount, more = {}) => ({
    ...{
      entryNumber,
      sourceJournalID,
      postingDate: "2025-05-01",
      accountMainID,
      amount,
      documentType: "invoice",
      detailComment: "Example",
    },
    ...more,
  });
  const interest = (amount) =>
    line("B-1", "bank", "current-account", amount, {
      ...{ "debitCreditCode": "D", "documentType": "bank-statement", "diya-gl:bankCode": "K", "diya-gl:bankAccountID": "current-account" },
    });
  const eighteenMonths = () => {
    const book = buildNewBook({ product: "ltd", businessName: COMPANY.companyName, yearEnd: "2026-06-30" });
    book.documentInfo.periodCoveredStart = "2025-01-01";
    return book;
  };
  const returnsOf = (figures, ofEachPeriod) => {
    const accountingPeriods = figures.accountingPeriods.map((period, index) => ({ ...period, ...ofEachPeriod[index] }));
    const taxData = { ...ltdTaxDataForPeriodEnd("2025-12-31"), ...ltdTaxDataForPeriodEnd("2026-06-30") };
    return deriveLongPeriodReturns({ ...figures, ...COMPANY, accountingPeriods }, taxData, { today: "2026-12-24" });
  };

  test("another number of associated companies in each of two periods gives the tax of the two returns", async () => {
    const { results, companyTax } = await companyBookResults(eighteenMonths(), [line("S-1", "sales", "sales-product-a", 109200)], {
      associatedCompanies: [2, 1],
    });
    const figures = ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax);
    const returns = returnsOf(figures, [{ associatedCompanies: 2 }, { associatedCompanies: 1 }]);
    expect(returns.map(({ boxes }) => boxes[440])).toEqual([18095, 8663.21]);
    expect(companyTax.tax).toBe(26758.21);
    expect(figures.profitAndLoss.current.tax).toBe(26758);
  });

  test("a claim for a part of the loss of the first of two periods gives the tax of the two returns", async () => {
    // £9,000 of loss and £3,600 of interest in 546 days.
    const lines = [line("S-1", "sales", "sales-product-a", 1000), line("P-1", "purchases", "advertising", 10000), interest(3600)];
    const taxWith = async (claims) => {
      const { results, companyTax } = await companyBookResults(eighteenMonths(), lines, { claimLossAgainstTotalProfits: claims });
      const figures = ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax);
      const returns = returnsOf(
        figures,
        claims.map((lossAgainstTotalProfits) => ({ lossAgainstTotalProfits })),
      );
      expect(Math.abs(returns.reduce((total, { boxes }) => total + boxes[440], 0) - companyTax.tax)).toBeLessThan(1);
      return companyTax.tax;
    };
    const none = await taxWith([0, 0]);
    expect(none).toBe(684);
    expect(await taxWith([1000, 0])).toBeCloseTo(none - 190, 2);
    expect(await taxWith([1000, 500])).toBeCloseTo(none - 285, 2);
  });
});
