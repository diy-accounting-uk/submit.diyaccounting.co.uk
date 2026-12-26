// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyTaxComputation.browser.test.js
// The Corporation Tax of a company's DIYA-GL book on the three company forms: one charge on the return and on the accounts,
// the figures that are not the spreadsheet's with the reason of each, the answers that the book does not hold, and the two
// returns of a book of more than twelve months.

import { test, expect } from "@playwright/test";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { bank, accountsSent, bookFile, cost, fill, open, returnSent, sale } from "./companyBook.js";

const panel = (page) => page.locator("#companyTaxDifferences");
const rowOf = (page, name) =>
  panel(page)
    .locator("tbody tr")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) });

// The example company that sold an asset in its year and gave to charity, which the spreadsheet takes off the trading profit.
function bookWithSale() {
  const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd");
  return Buffer.from(writeBookJson(book, lines), "utf8");
}
const profit = [sale("2025-05-01", 40000)];

test("the return and both sets of accounts hold the computation's tax, and each shows where the spreadsheet's figures part", async ({
  page,
  context,
}) => {
  const book = bookWithSale();
  const previews = await open(page, "tax");
  await fill(page, book);
  await expect(rowOf(page, "Trading profit")).toHaveText(
    /£131,921\.68\s*£132,421\.68\s*The trading profit follows your donations to charity\./,
  );
  await expect(rowOf(page, "Corporation Tax")).toHaveCount(0);
  await expect(page.locator("#lossOnAssetsSold")).toHaveValue("172");
  await expect(page.locator("#mainPoolAllowances")).toHaveValue("2070");
  const { boxes, request, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([boxes[155], boxes[315], boxes[440]]).toEqual([132422, 132197, 31282.21]);
  expect(request.smallCompany.profitAndLoss.currentYear.tax).toBe(31282);

  for (const form of ["small", "micro"]) {
    const accountsPage = await context.newPage();
    await open(accountsPage, form);
    await fill(accountsPage, book);
    await expect(rowOf(accountsPage, "Trading profit")).toContainText("£132,421.68");
    const sent = await accountsSent(accountsPage);
    const sheet = (sent.smallCompany ?? sent).balanceSheet.currentYear;
    if (form === "small") expect([sent.smallCompany.profitAndLoss.currentYear.tax, sheet.corporationTax]).toEqual([31282, 31282]);
    expect(sheet.capitalAndReserves).toBe(request.smallCompany.balanceSheet.currentYear.capitalAndReserves);
  }
});

test("a book whose tax is the spreadsheet's shows no table, and takes the last book's away", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookWithSale());
  await expect(panel(page)).toBeVisible();
  await fill(page, bookFile(profit), "plain.json");
  await expect(panel(page)).toHaveCount(0);
});

test("the table is in Welsh for a reader of Welsh, with each reason and its causes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
  await open(page, "small");
  await page.locator("#booksImportFile").setInputFiles({ name: "precision.json", mimeType: "application/json", buffer: bookWithSale() });
  await expect(rowOf(page, "Elw masnachu")).toContainText("Mae’r elw masnachu yn dilyn eich rhoddion i elusen.", { timeout: 30_000 });
  await expect(panel(page)).not.toContainText("The ");
  await expect(panel(page).locator("[lang=en]")).toHaveCount(0);
});

// £40,000 of profit is charged at 19%, £7,600. With one associated company the tax is £8,725, and after £4,000 of losses
// of earlier years £36,000 is taxed: 25% less 3/200 of £89,000, £7,665.
test("the accounts in the return follow the associated companies and the losses of earlier years that the person types", async ({
  page,
}) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(profit));
  await expect(page.locator("#currentTax")).toHaveValue("7600");
  await page.locator("#associatedCompanies").fill("1");
  await expect(page.locator("#currentTax")).toHaveValue("8725");
  await expect(page.locator("#currentCorporationTax")).toHaveValue("8725");
  await expect(rowOf(page, "Corporation Tax")).toContainText("you give another number of them than your records do");
  await page.evaluate(() => {
    document.getElementById("foldTradingLosses").open = true;
  });
  await page.locator("#lossesBroughtForward").fill("4000");
  const { boxes, request, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([boxes[160], boxes[326], boxes[440]]).toEqual([4000, 1, 7665]);
  expect(request.smallCompany.profitAndLoss.currentYear.tax).toBe(7665);
});

test("a tax that the person typed over stays when an answer changes the book's", async ({ page }) => {
  await open(page, "tax");
  await fill(page, bookFile(profit));
  await page.locator("#regimeSmall").check();
  await page.locator("#currentTax").fill("7000");
  await page.locator("#associatedCompanies").fill("1");
  await expect(page.locator("#currentCorporationTax")).toHaveValue("8725");
  await expect(page.locator("#currentTax")).toHaveValue("7000");
});

test("a book of fifteen months fills each return's own allowances, and the two add up to the accounts' charge", async ({ page }) => {
  await open(page, "tax");
  const set = (book) => {
    book.documentInfo.periodCoveredStart = "2025-01-01";
  };
  await fill(
    page,
    bookFile(
      [sale("2025-05-01", 160000), cost("2025-07-01", "fixed-asset-purchases", 10000), cost("2026-02-01", "fixed-asset-purchases", 4000)],
      { set },
    ),
  );
  await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("10000");
  await expect(page.locator("#annualInvestmentAllowanceAp2")).toHaveValue("4000");
  await expect(page.locator("#longPeriodPanel")).not.toContainText("The book covers 12 months");
  await expect(rowOf(page, "Corporation Tax")).toContainText("more than one accounting period");
});

const eighteenMonths = (book) => {
  book.documentInfo.periodCoveredStart = "2025-01-01";
};
const taxOfReturns = (returns) => returns.map(({ boxes }) => boxes[440]);

test("the accounts follow another number of associated companies in each of two accounting periods", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile([sale("2025-05-01", 109200)], { yearEnd: "2026-06-30", set: eighteenMonths }));
  await page.locator("#associatedCompanies").fill("2");
  await page.locator("#associatedCompaniesAp2").fill("1");
  await expect(page.locator("#currentTax")).toHaveValue("26758");
  const { returns, request, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect(taxOfReturns(returns)).toEqual([18095, 8663.21]);
  expect(request.smallCompany.profitAndLoss.currentYear.tax).toBe(26758);
});

// A loss of £9,000 and interest of £3,600 in 546 days: 19% of £3,600 is £684, and £1,000 of the loss takes £190 off it.
test("the accounts follow a claim for a part of the loss of one accounting period", async ({ page }) => {
  const previews = await open(page, "tax");
  const lines = [sale("2025-05-01", 1000), cost("2025-05-02", "advertising", 10000), bank("2025-05-01", "K", "D", 3600)];
  await fill(page, bookFile(lines, { yearEnd: "2026-06-30", set: eighteenMonths }));
  await expect(page.locator("#currentTax")).toHaveValue("684");
  await page.locator("#lossAgainstTotalProfits").evaluate((node) => {
    for (let fold = node.closest("details"); fold; fold = fold.parentElement?.closest("details")) fold.open = true;
  });
  await page.locator("#lossAgainstTotalProfits").fill("1000");
  await expect(page.locator("#currentTax")).toHaveValue("494");
  const { returns, request, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect(Math.abs(taxOfReturns(returns).reduce((total, tax) => total + tax, 0) - 494)).toBeLessThan(1);
  expect(request.smallCompany.profitAndLoss.currentYear.tax).toBe(494);
});

test("a period changed on the form to another number of accounting periods leaves the book's tax", async ({ page }) => {
  await open(page, "tax");
  await fill(page, bookFile(profit));
  await page.locator("#periodStart").fill("2025-01-01");
  await expect(page.locator("#associatedCompaniesAp2")).toBeVisible();
  await page.locator("#associatedCompaniesAp2").fill("3");
  await page.locator("#associatedCompanies").fill("1");
  await expect(page.locator("#currentTax")).toHaveValue("7600");
});

test("a purchase on the side of a refund is asked about before a figure fills", async ({ page }) => {
  await open(page, "small");
  const book = bookFile([...profit, cost("2025-06-01", "advertising", 120, { debitCreditCode: "C" })]);
  const status = page.locator("#booksImportStatus");
  const choose = () => page.locator("#booksImportFile").setInputFiles({ name: "side.json", mimeType: "application/json", buffer: book });
  await choose();
  await expect(status).toContainText("Is any of these entries a refund?", { timeout: 30_000 });
  await expect(status.getByRole("listitem")).toHaveText(/^1 June 2025, .*£120\.00$/);
  await expect(page.locator("#currentTurnover")).toHaveValue("0");
  await page.locator("#bookSideRefund").click();
  await expect(status).toContainText("Enter each refund in your records as a credit note, then load your records again. Nothing filled.");
  await expect(page.locator("#currentTurnover")).toHaveValue("0");
  await choose();
  await page.locator("#bookSideNone").click();
  await expect(page.locator("#currentTurnover")).toHaveValue("40000");
});

test("plant above the annual investment allowance names what the company could claim, beside the allowances", async ({ page }) => {
  await open(page, "tax");
  await expect(page.locator("#allowancesBookNote")).toBeHidden();
  await fill(page, bookFile([sale("2025-05-01", 3_000_000), cost("2025-07-01", "fixed-asset-purchases", 1_500_000)]));
  await expect(page.locator("#allowancesBookNote")).toContainText("full expensing gives 100% of new plant");
  await expect(panel(page)).not.toContainText("full expensing");
  await fill(page, bookFile(profit), "plain.json");
  await expect(page.locator("#allowancesBookNote")).toBeHidden();
});

test("the accounts say once what the company could claim, beside the first figure that it is about", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile([sale("2025-05-01", 3_000_000), cost("2025-07-01", "fixed-asset-purchases", 1_500_000)]));
  expect((await panel(page).innerText()).split("full expensing gives 100% of new plant")).toHaveLength(2);
  await expect(rowOf(page, "Annual investment allowance")).toContainText("full expensing");
});

for (const language of ["en", "cy"]) {
  test(`on a phone each figure of the table is a block that stands whole on the screen, ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
    await open(page, "small");
    await page.locator("#booksImportFile").setInputFiles({ name: "precision.json", mimeType: "application/json", buffer: bookWithSale() });
    await expect(panel(page)).toBeVisible({ timeout: 30_000 });
    const wide = await panel(page)
      .locator(".table-scroll")
      .evaluate((box) => box.scrollWidth - box.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
    const cells = panel(page).locator("tbody tr").first().locator("th, td");
    const [name, , , reason] = await cells.evaluateAll((all) => all.map((cell) => cell.getBoundingClientRect().toJSON()));
    expect(reason.x).toBe(name.x);
    expect(reason.top).toBeGreaterThan(name.bottom);
  });
}
