// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyPeriodFields.browser.test.js
// The UK property quarterly update and amend pages: every figure fills from the person's records or
// from HMRC, none takes typing, and each reaches the request in HMRC's shape.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { fileFromCheckPage, fillFromLandlordBook, landlordBook, loadBook, openSignedInPage } from "./ukPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/uk-property-period");
const PERIOD_API = "/api/v1/hmrc/itsa/uk-property/period";

const QUARTER = { fromDate: "2025-04-06", toDate: "2025-07-05" };
const DATED_QUARTER = { fromDate: "2024-04-06", toDate: "2024-07-05" };
const ITEMISED = {
  "income.periodAmount": 1000,
  "income.otherIncome": 10.5,
  "income.premiumsOfLeaseGrant": 20,
  "income.reversePremiums": 30,
  "income.taxDeducted": 40,
  "income.rentARoom.rentsReceived": 50,
  "expenses.repairsAndMaintenance": 60,
  "expenses.other": 70,
  "expenses.premisesRunningCosts": 80,
  "expenses.financialCosts": 90,
  "expenses.professionalFees": 100,
  "expenses.costOfServices": 110,
  "expenses.travelCosts": 120,
  "expenses.residentialFinancialCost": 130,
};
const INCOME_BODY = {
  periodAmount: 1000,
  otherIncome: 10.5,
  premiumsOfLeaseGrant: 20,
  reversePremiums: 30,
  taxDeducted: 40,
  rentARoom: { rentsReceived: 50 },
};
const ITEMISED_BODY = {
  repairsAndMaintenance: 60,
  other: 70,
  premisesRunningCosts: 80,
  financialCosts: 90,
  professionalFees: 100,
  costOfServices: 110,
  travelCosts: 120,
  residentialFinancialCost: 130,
};

const openPage = (page, fileName) => openSignedInPage(page, fileName, { answers: { [PERIOD_API]: {} } });

async function fillIdentity(page, taxYear, dates = {}) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption(taxYear);
  for (const [id, value] of Object.entries(dates)) await page.locator(`#${id}`).fill(value);
}

async function sentBody(page, sent) {
  await page.locator("#submitBtn").click();
  await fileFromCheckPage(page);
  await expect.poll(() => sent.length).toBe(1);
  return sent[0].body;
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${width}.png`), fullPage: true });
  }
}

test.describe("UK property quarterly update fields", () => {
  test("before a fill each figure says it fills from records, and shows no field", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    const rent = page.locator(".form-group:has(> .input-prefix #periodAmount)");
    await expect(rent.locator(".vat-box-pending")).toHaveText("Fills from your records");
    await expect(page.locator("#periodAmount")).toBeHidden();
    await expect(page.locator("#residentialFinancialCost")).toBeHidden();
    await expect(page.locator("#residentialFinancialCostsCarriedForward")).toBeEditable();
    await expect(page.locator("#residentialFinancialCostsCarriedForward-money-hint")).toContainText("Not from your records");
    await shoot(page, "period-empty");
  });

  test("typing into a figure from the records is refused, on every one of them", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: ITEMISED, day: "2025-05-01" });

    for (const id of await page.evaluate(() => window.ukPropertyPeriodFields.RECORD_IDS)) {
      await expect(page.locator(`#${id}`), id).not.toBeEditable();
    }
    await page.locator("#periodAmount").focus();
    await page.keyboard.type("999");
    await expect(page.locator("#periodAmount")).toHaveValue("1,000.00");
  });

  test("an update with no fill is not sent, and the message leads to the book", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await page.locator("#submitBtn").click();

    await expect(page.locator(".error-summary")).toContainText("Fill the figures from your records: choose your DIYA-GL book");
    expect(sent).toEqual([]);
    await fillFromLandlordBook(page, { figures: ITEMISED, day: "2025-05-01" });
    await expect(page.locator(".error-summary")).toHaveCount(0);
  });

  test("sends every figure of the book in a cumulative year, with the two typed figures", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: ITEMISED, day: "2025-05-01" });
    await expect(page.locator("details#moreExpenses")).toHaveAttribute("open", "");
    await page.locator("#rentARoomAmountClaimed").fill("140");
    await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
    await shoot(page, "period-itemised");

    expect(await sentBody(page, sent)).toMatchObject({
      taxYear: "2025-26",
      ...QUARTER,
      income: INCOME_BODY,
      expenses: { ...ITEMISED_BODY, rentARoom: { amountClaimed: 140 }, residentialFinancialCostsCarriedForward: 150 },
    });
  });

  test("the one total takes the sum of the expenses, beside the residential finance costs, the claim and the cost brought forward", async ({
    page,
  }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: ITEMISED, day: "2025-05-01" });
    await page.locator("#rentARoomAmountClaimed").fill("140");
    await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
    await page.locator("#expenseBasisTotal").check();

    await expect(page.locator("#repairsAndMaintenance")).toBeDisabled();
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("630.00");
    await expect(page.locator("#consolidatedExpenses")).not.toBeEditable();
    await expect(page.locator("#residentialFinancialCost")).toBeVisible();
    await shoot(page, "period-total");
    expect((await sentBody(page, sent)).expenses).toEqual({
      consolidatedExpenses: 630,
      residentialFinancialCost: 130,
      rentARoom: { amountClaimed: 140 },
      residentialFinancialCostsCarriedForward: 150,
    });
  });

  test("the one total is offered under £90,000 of property income and not at it", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 89999.99 }, day: "2025-05-01" });
    await expect(page.locator("#expenseBasisTotal")).toBeEnabled();

    await loadBook(page, landlordBook({ figures: { "income.periodAmount": 90000 }, day: "2025-05-01" }), "larger.json");
    await expect(page.locator("#recordsSourceLine")).toContainText("larger.json");
    await expect(page.locator("#expenseBasisTotal")).toBeDisabled();
    await expect(page.locator("#expenseBasis-hint")).toContainText("under £90,000");
  });

  test("a book with one total of expenses at £90,000 of income fills nothing", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    const figures = { "income.periodAmount": 90000, "expenses.consolidatedExpenses": 10 };
    await loadBook(page, landlordBook({ figures, day: "2025-05-01" }));

    await expect(page.locator("#booksImportStatus")).toContainText("One total is for property income under £90,000 a year");
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("");
  });

  test("a book's own total goes beside the residential finance costs", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
    const figures = { "income.periodAmount": 1000, "expenses.consolidatedExpenses": 300, "expenses.residentialFinancialCost": 130 };
    await fillFromLandlordBook(page, { figures, day: "2025-05-01" });
    await expect(page.locator("#expenseBasisTotal")).toBeChecked();
    await expect(page.locator("#expenseBasisItemised")).toBeDisabled();

    expect((await sentBody(page, sent)).expenses).toEqual({
      consolidatedExpenses: 300,
      residentialFinancialCost: 130,
      residentialFinancialCostsCarriedForward: 150,
    });
  });

  test("the income of the whole tax year decides whether one total is offered", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    // A year's income for a quarter in which the only line is an expense.
    const quarter = { figures: { "expenses.repairsAndMaintenance": 60 }, day: "2025-05-01" };
    await fillFromLandlordBook(page, { ...quarter, later: { figures: { "income.periodAmount": 90000 }, day: "2025-12-01" } });
    await expect(page.locator("#periodAmount")).toHaveValue("0.00");
    await expect(page.locator("#expenseBasisTotal")).toBeDisabled();
  });

  test("names the expenses of a joint let that wait for the last update, and takes them in it", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    const figures = { "income.periodAmount": 1000, "expenses.repairsAndMaintenance": 60 };
    await fillFromLandlordBook(page, { figures, day: "2025-05-01", jointlyLet: "2 Mill Lane" });
    await expect(page.locator("#recordsHeld")).toContainText("Kept for the last update of the tax year");
    await expect(page.locator("#recordsHeld li")).toHaveText(["Repairs and maintenance (UK property box 25), 2 Mill Lane: £60.00"]);
    await expect(page.locator("#repairsAndMaintenance")).toHaveValue("");
    await shoot(page, "period-held");

    await page.locator("#toDate").fill("2026-04-05");
    await expect(page.locator("#repairsAndMaintenance")).toHaveValue("60.00");
    await expect(page.locator("#recordsHeld")).toHaveCount(0);
  });

  test("a book with a property mark on a trade account fills nothing, and the status says what to do", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await loadBook(page, landlordBook({ figures: { "income.periodAmount": 5 }, day: "2025-05-01", tradeAccount: "sales-product-a" }));
    await expect(page.locator("#booksImportStatus")).toContainText(
      "Account sales-product-a of this DIYA-GL book is a trade account with a property mark",
    );
    await expect(page.locator("#periodAmount")).toHaveValue("");
  });

  test("sends the figures under the property type in a dated year", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2024-25", DATED_QUARTER);
    await fillFromLandlordBook(page, { figures: ITEMISED, day: "2024-05-01" });

    expect((await sentBody(page, sent)).ukNonFhlProperty).toEqual({ income: INCOME_BODY, expenses: ITEMISED_BODY });
  });

  test("sends the zero defaults for a book with just the rent, and hides the figures it lacks", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 800 }, day: "2025-05-01" });
    await expect(page.locator("#periodAmount")).toBeVisible();
    await expect(page.locator('label[for="otherIncome"]')).toBeHidden();

    const body = await sentBody(page, sent);
    expect(body.income).toEqual({ periodAmount: 800, otherIncome: 0 });
    expect(body.expenses).toEqual({ repairsAndMaintenance: 0, other: 0 });
  });

  test("a change of the period fills the figures again for the new one", async ({ page }) => {
    await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 800 }, day: "2025-05-01" });

    await page.locator("#toDate").fill("2025-10-05");
    await expect(page.locator("#recordsSourceLine")).toContainText("5 October 2025");
    await expect(page.locator("#periodAmount")).toHaveValue("800.00");

    await page.locator("#toDate").fill("2025-04-30");
    await expect(page.locator("#booksImportStatus")).toContainText("no line for these figures from 6 April 2025 to 30 April 2025");
    await expect(page.locator("#periodAmount")).toHaveValue("");
  });

  test("a period with no rent and no cost goes when the person says so, and for that period alone", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await page.locator("#nilUpdate").check();
    await expect(page.locator("#recordsSourceLine")).toHaveText(
      "You say that there was no rent and no property cost from 6 April 2025 to 5 July 2025.",
    );
    await page.locator("#toDate").fill("2025-10-05");
    await expect(page.locator("#nilUpdate")).not.toBeChecked();
    await expect(page.locator("#recordsSourceLine")).toHaveCount(0);

    await page.locator("#nilUpdate").check();
    const body = await sentBody(page, sent);
    expect(body).toMatchObject({ fromDate: "2025-04-06", toDate: "2025-10-05", income: { periodAmount: 0, otherIncome: 0 } });
  });

  test("a business that reports annually fills the whole tax year and sends no dates", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriod.html");
    await fillIdentity(page, "2025-26");
    await page.locator("#reportsAnnually").check();
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 800 }, day: "2026-03-01" });
    await expect(page.locator("#fromDate")).toBeDisabled();

    const body = await sentBody(page, sent);
    expect(body.income.periodAmount).toBe(800);
    expect(body).not.toHaveProperty("fromDate");
    expect(body).not.toHaveProperty("toDate");
  });
});

test.describe("UK property period amend fields", () => {
  test("sends the corrected figures of the book and no other", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriodAmend.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 50, "expenses.travelCosts": 120 }, day: "2025-05-01" });
    await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
    await shoot(page, "amend-itemised");

    const body = await sentBody(page, sent);
    expect(sent[0].method).toBe("PUT");
    expect(body).toMatchObject(QUARTER);
    expect(body.income).toEqual({ periodAmount: 50 });
    expect(body.expenses).toEqual({ travelCosts: 120, residentialFinancialCostsCarriedForward: 150 });
  });

  test("an amendment with no fill is not sent", async ({ page }) => {
    const sent = await openPage(page, "ukPropertyPeriodAmend.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await page.locator("#submitBtn").click();

    await expect(page.locator(".error-summary")).toContainText("choose your DIYA-GL book");
    expect(sent).toEqual([]);
  });

  test("shows a total from HMRC that carries every field, read-only, and names HMRC as its source", async ({ page }) => {
    await openPage(page, "ukPropertyPeriodAmend.html");
    await fillIdentity(page, "2025-26", QUARTER);
    await page.evaluate(() =>
      window.applyCurrentTotal({
        ukProperty: {
          income: { periodAmount: 1, taxDeducted: 2, rentARoom: { rentsReceived: 3 } },
          expenses: { consolidatedExpenses: 4, residentialFinancialCost: 6, residentialFinancialCostsCarriedForward: 5 },
        },
        fromDate: "2025-04-06",
        toDate: "2025-07-05",
      }),
    );
    await expect(page.locator("#recordsSourceLine")).toHaveText(
      "These are the figures HMRC holds, to 5 July 2025. Load your records to replace them.",
    );
    await expect(page.locator("#taxDeducted")).toHaveValue("2.00");
    await expect(page.locator("#rentARoomRentsReceived")).toHaveValue("3.00");
    await expect(page.locator("#rentARoomRentsReceived")).not.toBeEditable();
    await expect(page.locator("#expenseBasisTotal")).toBeChecked();
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("4.00");
    await expect(page.locator("#residentialFinancialCost")).toHaveValue("6.00");
    await expect(page.locator("#residentialFinancialCostsCarriedForward")).toHaveValue("5");
    await expect(page.locator("details#moreIncome")).toHaveAttribute("open", "");
  });
});
