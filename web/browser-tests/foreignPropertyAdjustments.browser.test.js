// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyAdjustments.browser.test.js
// The foreign property year-end page on the real site: the trigger, the summary for each country or
// property, and the changes that the journals of a DIYA-GL book make to it.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { fileFromCheckPage, fillFromForeignBook, foreignBook, journal, openForeignPage, writesOf } from "./foreignPropertyBooks.js";
import { loadBook } from "./ukPropertyBooks.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/foreign-property-adjustments");
const TRIGGER_API = "/api/v1/hmrc/itsa/bsas/trigger";
const SUMMARY_API = "/api/v1/hmrc/itsa/bsas/foreign-property";
const ADJUST_API = "/api/v1/hmrc/itsa/bsas/foreign-property/adjust";
const DETAILS_API = "/api/v1/hmrc/itsa/foreign-property/details";
const OBLIGATIONS_API = "/api/v1/hmrc/itsa/obligations";
const REFUSED = { status: 422, body: { message: "HMRC rejected the request", hmrcResponseCode: 422 } };
const ENDS =
  "A quarterly update or an annual submission that you send after a year-end adjustment cancels the adjustment. Send those first.";

const FIGURES = {
  totalIncome: 10000,
  income: { totalRentsReceived: 9000, premiumsOfLeaseGrant: 0, otherPropertyIncome: 1000 },
  totalExpenses: 1000,
  expenses: { premisesRunningCosts: 500, repairsAndMaintenance: 500 },
  netProfit: 9000,
  totalDeductions: 4000,
  deductions: { costOfReplacingDomesticItems: 1000, otherCapitalAllowance: 3000 },
  taxableProfit: 5000,
};

const COUNTRY_SUMMARY = {
  metadata: { calculationId: "c1", summaryStatus: "valid" },
  adjustableSummaryCalculation: {
    totalIncome: 12000,
    income: { totalRentsReceived: 11000, premiumsOfLeaseGrant: 0, otherPropertyIncome: 1000 },
    totalExpenses: 1300,
    expenses: { premisesRunningCosts: 500, repairsAndMaintenance: 500, consolidatedExpenses: 300 },
    netProfit: 10700,
    totalDeductions: 4200,
    deductions: { costOfReplacingDomesticItems: 1200, otherCapitalAllowance: 3000 },
    taxableProfit: 6500,
    countryLevelDetail: [
      { countryCode: "FRA", ...FIGURES },
      {
        countryCode: "ESP",
        totalIncome: 2000,
        income: { totalRentsReceived: 2000 },
        totalExpenses: 300,
        expenses: { consolidatedExpenses: 300 },
        netProfit: 1700,
        totalDeductions: 200,
        deductions: { costOfReplacingDomesticItems: 200 },
        taxableProfit: 1500,
      },
    ],
  },
};

const PROPERTY_SUMMARY = {
  metadata: { calculationId: "c1", summaryStatus: "valid" },
  adjustableSummaryCalculation: {
    ...FIGURES,
    countryLevelDetail: [{ countryCode: "FRA", ...FIGURES, propertyLevelDetail: [{ propertyId: "FP1", ...FIGURES }] }],
  },
};

const JOURNALS = [
  journal("foreign-property-rents-and-other-receipts", 500, "D", "NICE"),
  journal("foreign-property-repairs-and-maintenance", 49.5, "C", "LYON"),
  journal("foreign-property-repairs-and-maintenance", 20, "D", "MALAGA"),
];

function openPage(page, { summary, obligations = [], adjusted, properties = [], welsh, scopes } = {}) {
  return openForeignPage(page, "foreignPropertyAdjustments.html", {
    welsh,
    scopes,
    answers: {
      [TRIGGER_API]: { calculationId: "c1" },
      [SUMMARY_API]: summary,
      [ADJUST_API]: () => adjusted ?? { status: 200, body: { correlationId: "corr-adjust-1" } },
      [DETAILS_API]: { foreignPropertyDetails: properties },
      [OBLIGATIONS_API]: { obligations },
    },
  });
}

async function fillCriteria(page, taxYear) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#accountingPeriodStartDate").fill(`${taxYear.slice(0, 4)}-04-06`);
  await page.locator("#accountingPeriodEndDate").fill(`${Number(taxYear.slice(0, 4)) + 1}-04-05`);
}

async function trigger(page, taxYear) {
  await fillCriteria(page, taxYear);
  await page.locator("#triggerBtn").click();
  await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30_000 });
}

const adjustmentsOf = (calls) => writesOf(calls).filter(({ path: api }) => api === ADJUST_API);

async function sentAdjustment(page, calls) {
  await expect(page.locator("#adjustmentResults h3").first()).toBeVisible();
  const { runFraudPreventionHeaderValidation, ...details } = adjustmentsOf(calls)[0].body;
  expect(runFraudPreventionHeaderValidation).toBe(false);
  return details;
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${scheme}-${width}.png`), fullPage: true });
    }
  }
}

const status = (page) => page.locator("#booksImportStatus");

test.describe("foreign property year-end adjustments", () => {
  test("shows HMRC's figures for each country of a foreign property summary", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    expect(writesOf(calls)[0].body).toMatchObject({ typeOfBusiness: "foreign-property", businessId: "XAIS12345678910" });
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["France", "Spain"]);
    await expect(page.locator("#summary-entry-1 [data-hmrc-field='income.totalRentsReceived'] .field-amount")).toHaveText("£9,000.00");
    await expect(page.locator("#summary-entry-2 [data-hmrc-field='expenses.consolidatedExpenses']")).toBeVisible();
    await expect(page.locator("#adjustEntries")).toHaveText("Fills from your records");
    await expect(page.locator("#adjustmentEnds")).toContainText(ENDS);
    expect(await page.locator("#summaryContainer").innerText()).not.toMatch(/NaN|undefined/);
  });

  test("sends the change of each journal, and shows HMRC's figure with the change added", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await fillFromForeignBook(page, { lines: JOURNALS });
    await expect(status(page)).toContainText("Filled 3 figures from the journals of marlow.json dated 6 April 2025 to 5 April 2026.");
    const rents = page.locator("#adjust-1-totalRentsReceived");
    await expect(rents).toHaveValue("-£500.00");
    await expect(rents).not.toBeEditable();
    await expect(page.locator('label[for="adjust-1-totalRentsReceived"]')).toHaveText("Total rents received (SA106 box 14)");
    await expect(page.locator("#adjust-1-totalRentsReceived-sum")).toHaveText("HMRC has £9,000.00. After your change: £8,500.00.");
    await expect(rents).toHaveAttribute("aria-describedby", /adjust-1-totalRentsReceived-sum$/);
    await expect(page.locator("#adjust-2-consolidatedExpenses")).toHaveValue("£20.00");
    await shoot(page, "adjustments-form");
    await page.locator("#submitAdjustmentBtn").click();
    const check = page.locator("#checkPage");
    await expect(check).toContainText("Check your year-end adjustment");
    await expect(check).toContainText(ENDS);
    await expect(check.locator("tr", { hasText: "Repairs and maintenance" }).first()).toContainText("Lyon apartment");
    await shoot(page, "adjustments-check");
    await page.locator("#itsaCheckConfirmation").check();
    await page.locator("#itsaCheckFileBtn").click();

    expect(await sentAdjustment(page, calls)).toEqual({
      nino: "QQ123456C",
      calculationId: "c1",
      taxYear: "2025-26",
      zeroAdjustments: false,
      foreignProperty: [
        { countryCode: "FRA", income: { totalRentsReceived: -500 }, expenses: { repairsAndMaintenance: -49.5 } },
        { countryCode: "ESP", expenses: { consolidatedExpenses: 20 } },
      ],
    });
    const panel = page.locator("#adjustmentResults .filing-result");
    await expect(panel.locator("h3")).toHaveText("Adjustment submitted");
    await expect(panel).toContainText("FiledForeign property year-end summary, adjusted");
    await expect(panel).toContainText("HMRC referencecorr-adjust-1");
    const figures = page.locator("#adjustedFigures tbody tr");
    await expect(figures.nth(0).locator("td")).toHaveText(["France: Total rents received", "£9,000.00", "-£500.00", "£8,500.00"]);
    await expect(figures.nth(1).locator("td")).toHaveText(["France: Repairs and maintenance", "£500.00", "-£49.50", "£450.50"]);
    await expect(figures.nth(2).locator("td")).toHaveText(["Spain: Expenses as one total", "£300.00", "£20.00", "£320.00"]);
    const totals = page.locator("#adjustedTotals tbody tr");
    await expect(totals.nth(0).locator("td")).toHaveText(["Total income", "£12,000.00", "£11,500.00"]);
    await expect(totals.nth(1).locator("td")).toHaveText(["Total expenses", "£1,300.00", "£1,270.50"]);
    await expect(totals.nth(2).locator("td")).toHaveText(["Net profit or loss", "£10,700.00", "£10,229.50"]);
    await expect(page.locator("#adjustmentEndsNote")).toContainText(ENDS);
    await shoot(page, "adjustments-result");
  });

  test("says that HMRC leaves the residential finance costs out, and counts none in the totals", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await fillFromForeignBook(page, {
      lines: [
        journal("foreign-property-residential-finance-costs", 10, "D", "NICE"),
        journal("foreign-property-travel-expenses", 5, "D", "NICE"),
      ],
    });
    await expect(page.locator("#adjust-1-residentialFinancialCost-sum")).toHaveText(
      "HMRC leaves this figure out of the year-end summary, so your totals stay the same.",
    );
    await fileFromCheckPage(page, "submitAdjustmentBtn");
    await expect(page.locator("#adjustedFigures tbody tr").nth(1).locator("td")).toHaveText([
      "France: Residential property finance costs",
      "£0.00",
      "£10.00",
      "£0.00",
    ]);
    await expect(page.locator("#adjustedTotals tbody tr").nth(1).locator("td")).toHaveText(["Total expenses", "£1,300.00", "£1,305.00"]);
  });

  test("a refused adjustment leaves the page ready to send again, and two presses send one", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY, adjusted: REFUSED });
    await trigger(page, "2025-26");
    await fillFromForeignBook(page, { lines: JOURNALS });
    await fileFromCheckPage(page, "submitAdjustmentBtn");
    await expect(page.locator("#failureDetail")).toBeVisible();
    await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();
    await page.locator("#itsaCheckFileBtn").evaluate((button) => {
      button.click();
      button.click();
    });
    await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();
    expect(adjustmentsOf(calls)).toHaveLength(2);
    await page.locator("#itsaCheckBackBtn").click();
    await expect(page.locator("#submitAdjustmentBtn")).toBeFocused();
    await expect(page.locator("#adjust-1-totalRentsReceived")).toHaveValue("-£500.00");
  });

  test("a person who comes back from HMRC's sign-in meets the summary and their changes", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY, adjusted: REFUSED });
    await trigger(page, "2025-26");
    await fillFromForeignBook(page, { lines: JOURNALS });
    await page.evaluate(() => sessionStorage.setItem("hmrcTokenScope", "read:self-assessment"));
    await fileFromCheckPage(page, "submitAdjustmentBtn");
    await page.waitForURL((url) => url.hostname !== "localhost");
    await page.goto("http://localhost:3000/index.html", { waitUntil: "commit" });
    await page.evaluate(() => {
      sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
      sessionStorage.setItem("hmrcTokenScope", "write:self-assessment read:self-assessment");
    });
    await page.goto("http://localhost:3000/hmrc/itsa/foreignPropertyAdjustments.html", { waitUntil: "load" });
    await expect(page.locator("#failureDetail")).toBeVisible();
    expect(adjustmentsOf(calls)).toHaveLength(1);
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["France", "Spain"]);
    await expect(page.locator("#adjust-1-totalRentsReceived")).toHaveValue("-£500.00");
  });

  test("confirms the summary with no adjustment, through the check page", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#zeroAdjustmentsBtn").click();
    await expect(page.locator("#checkPage")).toContainText("I want to confirm it with no adjustment");
    await page.locator("#itsaCheckConfirmation").check();
    await page.locator("#itsaCheckFileBtn").click();
    expect(await sentAdjustment(page, calls)).toEqual({
      nino: "QQ123456C",
      calculationId: "c1",
      taxYear: "2025-26",
      zeroAdjustments: true,
    });
    await expect(page.locator("#adjustmentResults")).toContainText("No figure changed");
  });

  test("asks for the records, and empties the first book's changes when the corrected book has no journal", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText("Fill the figures from your records");
    await fillFromForeignBook(page, { lines: JOURNALS });
    await loadBook(page, foreignBook({ lines: [] }), "corrected.json");
    await expect(status(page)).toContainText("corrected.json has no journal dated");
    await expect(page.locator("#adjust-1")).toHaveCount(0);
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText("Fill the figures from your records");
    expect(adjustmentsOf(calls)).toEqual([]);
  });

  test("offers no adjustment of the residential finance costs from 2026-27, in English and in Welsh", async ({ page, context }) => {
    const properties = [{ propertyId: "FP1", propertyName: "Rue Verdi, Nice", countryCode: "FRA" }];
    for (const welsh of [false, true]) {
      const tab = welsh ? await context.newPage() : page;
      const calls = await openPage(tab, { summary: PROPERTY_SUMMARY, properties, welsh });
      await trigger(tab, "2026-27");
      const name = welsh ? "Rue Verdi, Nice (Ffrainc)" : "Rue Verdi, Nice (France)";
      await expect(tab.locator(".foreign-summary-entry h4")).toHaveText([name]);
      const lines = [
        journal("foreign-property-residential-finance-costs", 10, "D", "NICE"),
        journal("foreign-property-travel-expenses", 5, "D", "NICE"),
      ];
      await fillFromForeignBook(tab, { taxYear: "2026-27", hmrcIds: { NICE: "FP1" }, lines });
      await expect(status(tab)).toContainText(welsh ? "Costau ariannol eiddo preswyl" : "Residential property finance costs");
      await expect(tab.locator("#adjust-1-residentialFinancialCost")).toHaveCount(0);
      await fileFromCheckPage(tab, "submitAdjustmentBtn");
      const { foreignProperty } = await sentAdjustment(tab, calls);
      expect(foreignProperty).toEqual([{ propertyId: "FP1", expenses: { travelCosts: 5 } }]);
    }
  });

  test("names a property by HMRC's ID when HMRC gives no name", async ({ page }) => {
    await openPage(page, { summary: PROPERTY_SUMMARY });
    await trigger(page, "2026-27");
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["Property FP1 (France)"]);
  });

  test("adjusts foreign property alone up to 2024-25, the business that the summary is for", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2024-25");
    await expect(page.locator("#summaryContainer")).not.toContainText("Furnished holiday lettings");
    await fillFromForeignBook(page, {
      taxYear: "2024-25",
      lines: [journal("foreign-property-rents-and-other-receipts", 100, "C", "NICE")],
    });
    await fileFromCheckPage(page, "submitAdjustmentBtn");
    const details = await sentAdjustment(page, calls);
    expect(details.foreignProperty).toEqual([{ countryCode: "FRA", income: { totalRentsReceived: 100 } }]);
    expect(details).not.toHaveProperty("foreignFhlEea");
  });

  test("does not trigger while a quarterly obligation is open", async ({ page }) => {
    const calls = await openPage(page, { summary: COUNTRY_SUMMARY, obligations: [{ status: "open" }] });
    await fillCriteria(page, "2025-26");
    await page.locator("#triggerBtn").click();
    await expect(page.locator("#obligationsWarning")).toContainText("1 quarterly obligation(s)");
    expect(calls.find(({ path: api }) => api === OBLIGATIONS_API).query.typeOfBusiness).toBe("foreign-property");
    expect(writesOf(calls)).toEqual([]);
  });

  test("says so when HMRC returns no entry to adjust", async ({ page }) => {
    await openPage(page, { summary: { adjustableSummaryCalculation: { totalIncome: 0 } } });
    await trigger(page, "2025-26");
    await expect(page.locator("#adjustEntries")).toContainText("HMRC returned no country or property to adjust");
  });
});
