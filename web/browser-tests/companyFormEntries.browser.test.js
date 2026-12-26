// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormEntries.browser.test.js
// Which entries of a DIYA-GL book count in the three company forms, and what each comes to.

import { test, expect } from "@playwright/test";
import {
  FIRST_ACCOUNTS_PROFILE,
  accountsSent,
  bank,
  bookFile,
  choose,
  cost,
  fill,
  journal,
  open,
  opening,
  returnSent,
  sale,
} from "./companyBook.js";

const VAT = { taxCode: "S", taxRate: 0.2 };
const year = [sale("2025-05-01", 10000)];
const outside = [...year, sale("2024-08-01", 300), sale("2026-04-20", 700)];

test("lines dated outside the year are in no figure of the micro-entity accounts", async ({ page }) => {
  await open(page, "micro");
  await fill(page, bookFile(outside));
  const { currentYear } = (await accountsSent(page)).balanceSheet;
  expect([currentYear.currentAssets, currentYear.capitalAndReserves]).toEqual([10000, 8100]);
});

test("lines dated outside the year are in no figure of the small company accounts", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile(outside));
  const { smallCompany } = await accountsSent(page);
  expect(smallCompany.profitAndLoss.currentYear.turnover).toBe(10000);
});

test("lines dated outside the year are in no box of the return", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(outside));
  const { boxes } = await returnSent(page, previews);
  expect([boxes[145], boxes[315], boxes[525]]).toEqual([10000, 10000, 1900]);
});

for (const [name, cells, net] of [
  ["a cost outside the scope of VAT goes in full", { taxCode: "OS", taxRate: 0 }, 600],
  ["a cost at 5% goes net of 5%", { taxCode: "R", taxRate: 0.05 }, 571],
  ["a zero-rated cost goes in full", { taxCode: "Z", taxRate: 0 }, 600],
  ["a cost that states its own VAT goes net of it", { taxCode: "R", taxRate: 0.05, taxAmount: 28.57 }, 571],
]) {
  test(`in a VAT-registered company ${name}`, async ({ page }) => {
    const previews = await open(page, "tax");
    await fill(page, bookFile([sale("2025-05-01", 12000, VAT), cost("2025-05-02", "rent-and-rates", 600, cells)], { vatRegistered: true }));
    const { boxes } = await returnSent(page, previews);
    expect(boxes[315]).toBe(10000 - net);
  });
}

const trading = [sale("2025-05-01", 10000), cost("2025-05-02", "legal-and-professional", 1000)];

for (const form of ["micro", "small", "tax"]) {
  test(`a second file that is refused leaves no figure of the first on the ${form} form`, async ({ page }) => {
    await open(page, form);
    await fill(page, bookFile(trading));
    await choose(page, Buffer.from("{}"), "second.json");
    await expect(page.locator("#booksImportStatus")).toContainText("The figures from precision.json are gone too", { timeout: 20_000 });
    const left = await page.locator(form === "micro" ? "#currentCurrentAssets" : "#currentTurnover").inputValue();
    expect(Number(left.replaceAll(",", ""))).toBe(0);
  });
}

for (const [form, line] of [
  ["micro", "creditorsWithinOneYear"],
  ["small", "otherCreditors"],
]) {
  test(`a loan from the director, with no term, is due within one year in the ${form} accounts, and the person can move it`, async ({
    page,
  }) => {
    const years = async () => {
      const sent = await accountsSent(page);
      return (sent.smallCompany ?? sent).balanceSheet;
    };
    const field = (name) => page.locator(`#current${name[0].toUpperCase()}${name.slice(1)}`);
    await open(page, form);
    await fill(
      page,
      bookFile([
        ...opening("2025-04-01", { "current-account": 1300, "directors-loan-account": -1200, "share-capital": -100 }),
        sale("2025-05-01", 10000),
        bank("2025-07-01", "DL", "D", 2000),
      ]),
    );
    const { currentYear, priorYear } = await years();
    expect([currentYear.creditorsAfterOneYear ?? 0, priorYear.creditorsAfterOneYear ?? 0]).toEqual([0, 0]);
    // The micro-entity's line holds the Corporation Tax of the year too.
    expect([currentYear[line], priorYear[line]]).toEqual([3200 + (form === "micro" ? 1900 : 0), 1200]);

    await field(line).fill(String(currentYear[line] - 3200));
    await field("creditorsAfterOneYear").fill("3200");
    const moved = (await years()).currentYear;
    expect([moved[line], moved.creditorsAfterOneYear, moved.capitalAndReserves]).toEqual([
      currentYear[line] - 3200,
      3200,
      currentYear.capitalAndReserves,
    ]);
  });
}

// Sales £10,000.50, materials £100.50 and fees £200.50: profit £9,699.50 before tax, and no interest.
const pennies = [
  sale("2025-05-01", 10000.5),
  cost("2025-05-02", "stock-and-materials", 100.5),
  cost("2025-05-02", "legal-and-professional", 200.5),
];
test("a year with no interest shows no interest after rounding", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile(pennies));
  const { currentYear } = (await accountsSent(page)).smallCompany.profitAndLoss;
  expect(currentYear.interestReceivable).toBe(0);
});

// Fees of £87.50 and tax of £1,883.38: profit £8,029.12.
test("the profit kept in a first year is the profit of the year", async ({ page }) => {
  await open(page, "small", FIRST_ACCOUNTS_PROFILE);
  await fill(page, bookFile([sale("2025-05-01", 10000), cost("2025-05-02", "legal-and-professional", 87.5)]));
  const { profitAndLoss, balanceSheet } = (await accountsSent(page)).smallCompany;
  expect(balanceSheet.currentYear.profitAndLossAccount).toBe(profitAndLoss.currentYear.profit);
});

test("the same book gives the same net assets as a micro-entity and as a small company", async ({ page, context }) => {
  const lines = [
    ...pennies,
    ...opening("2025-04-01", { "current-account": 600.4, "stock": 300.4, "share-capital": -100, "retained-earnings": -800.8 }),
    bank("2025-06-01", "DR", "D", 4000.3),
  ];
  const set = (book) => {
    book.accounts.assets = { stock: { "accountMainDescription": "Stock", "diya-gl:accountClass": "asset" } };
    book.stock = { openingValue: 300.4, closingValue: 300.4 };
  };
  await open(page, "micro");
  await fill(page, bookFile(lines, { set }));
  const micro = (await accountsSent(page)).balanceSheet.currentYear;
  const other = await context.newPage();
  await open(other, "small");
  await fill(other, bookFile(lines, { set }));
  const small = await other.evaluate(() => globalThis.buildAccountsPayload().smallCompany.balanceSheet.currentYear);
  expect(small.profitAndLossAccount).toBe(micro.profitAndLossAccount);
});

test("a turnover typed over the book's stops the return, because the book's working no longer agrees", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(trading));
  await page.locator("#regimeSmall").check();
  await page.locator("#currentTurnover").fill("12000");
  const { problems } = await returnSent(page, previews);
  expect(problems).toContain("disagrees with the working sheet");
});

test("a first year sends no prior year", async ({ page }) => {
  await open(page, "micro", FIRST_ACCOUNTS_PROFILE);
  await fill(page, bookFile(trading));
  const sent = await accountsSent(page);
  expect([sent.dateOfIncorporation, sent.balanceSheet.priorYear]).toEqual(["2025-04-01", undefined]);
});

test("more credit notes than sales: no turnover under nil is filed", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile([sale("2025-05-01", 100), sale("2025-05-02", 300, { documentType: "credit-note" })]));
  const { problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toContain("The turnover is negative");
});

test("proposed and cancelled entries are in no figure", async ({ page }) => {
  await open(page, "small");
  const lines = [
    ...trading,
    sale("2025-05-03", 400, { postingStatus: "proposed" }),
    cost("2025-05-03", "legal-and-professional", 60, { postingStatus: "cancelled" }),
    journal("2026-03-31", "legal-and-professional", "D", 70, { documentReference: "J-1", postingStatus: "proposed" }),
    journal("2026-03-31", "accruals-and-deferred-income", "C", 70, { documentReference: "J-1", postingStatus: "proposed" }),
  ];
  await fill(page, bookFile(lines));
  const { currentYear } = (await accountsSent(page)).smallCompany.profitAndLoss;
  expect([currentYear.turnover, currentYear.administrativeExpenses]).toEqual([10000, 1000]);
});

test("a loss with no other income goes in box 780 with no tax", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile([sale("2025-05-01", 1000), cost("2025-05-02", "legal-and-professional", 2500)]));
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([boxes[780], boxes[155], boxes[315], boxes[525]]).toEqual([1500, undefined, 0, 0]);
});

test("a charitable donation comes out of the trade and goes in box 305", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile([sale("2025-05-01", 10000), cost("2025-05-02", "charitable-donations", 200)]));
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([boxes[155], boxes[305], boxes[315], boxes[525]]).toEqual([10000, 200, 9800, 1862]);
});
