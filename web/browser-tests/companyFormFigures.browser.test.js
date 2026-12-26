// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormFigures.browser.test.js
// One company's year worked out by hand, and the two accounts forms and the Company Tax Return compared with it and with
// each other.

import { test, expect } from "@playwright/test";
import { FIRST_ACCOUNTS_PROFILE, accountsSent, bank, bookFile, cost, fill, open, opening, returnSent, sale, sold } from "./companyBook.js";

const nonZero = (figures) => Object.fromEntries(Object.entries(figures ?? {}).filter(([, amount]) => amount !== 0));

// Opening: £5,000 at the bank, £500 of tax due, £100 of shares, £4,400 of profits kept.
// The year: sales £40,000, materials £8,000, fees £2,000, entertaining £400, equipment £2,000 (10% depreciation, £200),
// £60 of interest received, a dividend of £3,000. Everything is paid through the bank but the tax.
// Profit before tax 40,000 - 8,000 - 2,000 - 400 - 200 + 60 = 29,460.
// Trading profit 29,400 + 200 + 400 - 2,000 = 28,000; with the interest 28,060; tax at 19% is 5,331.40.
// Profit 29,460 - 5,331 = 24,129. Kept 4,400 + 24,129 - 3,000 = 25,529. Tax due 500 + 5,331 = 5,831.
// Bank 5,000 + 40,000 - 8,000 - 2,000 - 400 - 2,000 + 60 - 3,000 = 29,660. Net assets 1,800 + 29,660 - 5,831 = 25,629.
const YEAR = [
  ...opening("2025-04-01", {
    "current-account": 5000,
    "corporation-tax-liability": -500,
    "share-capital": -100,
    "retained-earnings": -4400,
  }),
  sale("2025-05-01", 40000),
  cost("2025-05-02", "stock-and-materials", 8000),
  cost("2025-05-02", "legal-and-professional", 2000),
  cost("2025-05-02", "business-entertainment", 400),
  cost("2025-05-02", "fixed-asset-purchases", 2000),
  bank("2025-06-01", "DR", "D", 40000),
  bank("2025-06-01", "CR", "C", 12400),
  bank("2025-07-01", "K", "D", 60),
  bank("2026-02-01", "DV", "C", 3000),
];
const setDividend = (book) => {
  book.dividends = [{ boardMeetingDate: "2026-01-31", amount: 3000 }];
};
const yearBook = () => bookFile(YEAR, { set: setDividend });

test("the micro-entity accounts hold the figures worked by hand", async ({ page }) => {
  await open(page, "micro");
  await fill(page, yearBook());
  const { balanceSheet } = await accountsSent(page);
  expect(nonZero(balanceSheet.currentYear)).toEqual({
    fixedAssets: 1800,
    currentAssets: 29660,
    creditorsWithinOneYear: 5831,
    calledUpShareCapital: 100,
    profitAndLossAccount: 25529,
    capitalAndReserves: 25629,
  });
  expect(nonZero(balanceSheet.priorYear)).toEqual({
    currentAssets: 5000,
    creditorsWithinOneYear: 500,
    calledUpShareCapital: 100,
    profitAndLossAccount: 4400,
    capitalAndReserves: 4500,
  });
});

test("the small company accounts hold the figures worked by hand", async ({ page }) => {
  await open(page, "small");
  await fill(page, yearBook());
  const { smallCompany } = await accountsSent(page);
  expect(nonZero(smallCompany.profitAndLoss.currentYear)).toEqual({
    turnover: 40000,
    costOfSales: 8000,
    grossProfit: 32000,
    administrativeExpenses: 2600,
    operatingProfit: 29400,
    interestReceivable: 60,
    profitBeforeTax: 29460,
    tax: 5331,
    profit: 24129,
  });
  expect(nonZero(smallCompany.balanceSheet.currentYear)).toMatchObject({
    fixedAssets: 1800,
    cashAtBank: 29660,
    corporationTax: 5831,
    calledUpShareCapital: 100,
    profitAndLossAccount: 25529,
  });
});

for (const regime of ["micro", "small"]) {
  test(`the return holds the figures worked by hand, and its ${regime} accounts are the ones for Companies House`, async ({
    page,
    context,
  }) => {
    const previews = await open(page, "tax");
    await fill(page, yearBook());
    const { boxes, computationLines, request, problems } = await returnSent(page, previews, { regime });
    expect(problems).toBeUndefined();
    expect(nonZero(computationLines)).toMatchObject({
      profitLossPerAccounts: 29460,
      nonTradingLoanRelationshipCredits: 60,
      depreciation: 200,
      entertaining: 400,
      totalCapitalAllowances: 2000,
      adjustedProfit: 28000,
    });
    expect([145, 155, 165, 170, 235, 315, 430, 525, 690, 705].map((box) => boxes[box])).toEqual([
      40000, 28000, 28000, 60, 28060, 28060, 5331.4, 5331.4, 2000, 2000,
    ]);
    const other = await context.newPage();
    await open(other, regime);
    await fill(other, yearBook());
    const filed = await other.evaluate(() => globalThis.buildAccountsPayload());
    const inReturn = request;
    const sheetOf = (accounts) => (accounts.smallCompany ?? accounts).balanceSheet;
    expect(nonZero(sheetOf(inReturn).currentYear)).toEqual(nonZero(sheetOf(filed).currentYear));
    expect(nonZero(sheetOf(inReturn).priorYear)).toEqual(nonZero(sheetOf(filed).priorYear));
    if (regime === "small") {
      expect(nonZero(inReturn.smallCompany.profitAndLoss.currentYear)).toEqual(nonZero(filed.smallCompany.profitAndLoss.currentYear));
    }
  });
}

async function bothSmall(page, context, book) {
  const previews = await open(page, "tax");
  await fill(page, book);
  const sent = await returnSent(page, previews, { regime: "small" });
  const other = await context.newPage();
  await open(other, "small");
  await fill(other, book);
  const filed = await other.evaluate(() => globalThis.buildAccountsPayload().smallCompany);
  return { ...sent, filed };
}

test("a grant and bank interest paid stand on the same lines in the return's accounts and at Companies House", async ({
  page,
  context,
}) => {
  const lines = [sale("2025-05-01", 10000), sold("2025-05-01", "investment-grants-received", 500), bank("2025-05-01", "J", "C", 40)];
  const { request, filed, problems } = await bothSmall(page, context, bookFile(lines));
  expect(problems).toBeUndefined();
  const inReturn = nonZero(request.smallCompany.profitAndLoss.currentYear);
  expect(inReturn).toEqual(nonZero(filed.profitAndLoss.currentYear));
});

test("a loss with bank interest: the tax in the accounts is the tax in the return", async ({ page, context }) => {
  // A trading loss of £1,000 and £300 of interest.
  const lines = [sale("2025-05-01", 1000), cost("2025-05-02", "legal-and-professional", 2000), bank("2025-05-01", "K", "D", 300)];
  const { boxes, filed, problems } = await bothSmall(page, context, bookFile(lines));
  expect(problems).toBeUndefined();
  expect(boxes[525]).toBe(filed.profitAndLoss.currentYear.tax);
});

test("losses brought forward, typed in the return, change the tax in its accounts too, or the page says so", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile([sale("2025-05-01", 10000)]));
  await page.locator("#lossesBroughtForward").evaluate((node) => {
    for (let fold = node.closest("details"); fold; fold = fold.parentElement?.closest("details")) fold.open = true;
  });
  await page.locator("#lossesBroughtForward").fill("4000");
  const { boxes, request, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  const { tax } = request.smallCompany.profitAndLoss.currentYear;
  const warned = /tax[^.]*accounts[^.]*(differ|not the same|disagree)|differ[^.]*accounts/i.test(await page.locator("main").innerText());
  expect(tax === Math.round(boxes[525]) || warned).toBe(true);
});

for (const [profit, tax] of [
  [50000, 9500],
  [50100, 9526.5],
  [249900, 62473.5],
  [250000, 62500],
]) {
  test(`the tax on £${profit.toLocaleString("en-GB")} is £${tax.toLocaleString("en-GB")}`, async ({ page }) => {
    const previews = await open(page, "tax");
    await fill(page, bookFile([sale("2025-05-01", profit)]));
    const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
    expect(problems).toBeUndefined();
    expect(boxes[525]).toBe(tax);
  });
}

for (const yearEnd of ["2025-12-31", "2026-06-30", "2026-02-28"]) {
  test(`a year that ends on ${yearEnd} files its own twelve months`, async ({ page }) => {
    const previews = await open(page, "tax");
    await fill(page, bookFile([sale("2025-11-01", 100000)], { yearEnd }));
    const { boxes } = await returnSent(page, previews, { regime: "small" });
    // 25% of £100,000 less 3/200 of £150,000.
    expect([boxes[35], boxes[145], boxes[525]]).toEqual([yearEnd, 100000, 22750]);
  });
}

const startsOn = (day) => (book) => {
  book.documentInfo.periodCoveredStart = day;
};
test("six months: the tax in the accounts is the tax in the return", async ({ page, context }) => {
  // £40,000 in 182 days: limits of £50,000 and £250,000 x 182 / 365.
  const book = bookFile([sale("2025-11-01", 40000)], { set: startsOn("2025-10-01") });
  const { boxes, request, problems } = await bothSmall(page, context, book);
  expect(problems).toBeUndefined();
  expect(request.smallCompany.profitAndLoss.currentYear.tax).toBe(Math.round(boxes[525]));
});

test("fifteen months: two returns whose tax adds up to the tax in the accounts", async ({ page }) => {
  const previews = await open(page, "tax");
  const lines = [sale("2025-02-01", 15000), sale("2025-11-01", 60000), sale("2026-03-01", 15000)];
  await fill(page, bookFile(lines, { set: startsOn("2025-01-01") }));
  const { returns, request, problems } = await returnSent(page, previews, { regime: "small" });
  const tax = request?.smallCompany.profitAndLoss.currentYear.tax;
  expect(problems).toBeUndefined();
  expect(Math.round(returns.reduce((total, { boxes }) => total + boxes[525], 0))).toBe(tax);
});

test("a first period from 17 June 2025: the return and the accounts start on the day of incorporation, and the tax agrees", async ({
  page,
}) => {
  const profile = { ...FIRST_ACCOUNTS_PROFILE, dateOfCreation: "2025-06-17" };
  const previews = await open(page, "tax", profile);
  await fill(page, bookFile([sale("2025-07-01", 45000)], { set: startsOn("2025-06-17") }));
  const { boxes, request, problems } = await returnSent(page, previews, { regime: "small", profile });
  expect(problems).toBeUndefined();
  const { tax } = request.smallCompany.profitAndLoss.currentYear;
  expect([boxes[30], Math.round(boxes[525])]).toEqual(["2025-06-17", tax]);
});
