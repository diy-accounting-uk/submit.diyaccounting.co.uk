// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyAdjustmentsSent.browser.test.js
// The year-end adjustments: what HMRC must get, worked out by hand, beside what the page sends.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { openSignedInPage } from "./ukPropertyBooks.js";
import { adjustBody, bookFile, choose, cost, fill, journal, press, rent, vatRegistered, BSAS_API } from "./ukPropertyHmrcBodies.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const ADJUST = `${BSAS_API}/uk-property/adjust`;
const DEDUCTIONS = { premisesRunningCosts: 500, repairsAndMaintenance: 600 };

async function openSummary(page, { taxYear = "2025-26", start = "2025-04-06", end = "2026-04-05", deductions = DEDUCTIONS } = {}) {
  const sent = await openSignedInPage(page, "ukPropertyAdjustments.html", {
    answers: {
      "/api/v1/hmrc/itsa/obligations": { obligations: [] },
      [`${BSAS_API}/trigger`]: { calculationId: "717f3a7a-db8e-11e9-8a34-2a2ae2dbcce4" },
      [`${BSAS_API}/uk-property`]: {
        adjustableSummaryCalculation: { totalIncome: 1000, income: { totalRentsReceived: 1000 }, deductions },
      },
      [ADJUST]: {},
    },
  });
  await request(page, taxYear, start, end);
  return sent;
}

async function request(page, taxYear, start, end) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XPIS12345678901");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#accountingPeriodStartDate").fill(start);
  await page.locator("#accountingPeriodEndDate").fill(end);
  await page.locator("#triggerBtn").click();
  await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 20_000 });
}

async function submit(page, sent, button = "#submitAdjustmentBtn") {
  await press(page, sent, button);
  return sent.filter((write) => write.path === ADJUST).at(-1) ?? null;
}

test("the sign of each kind of journal line, on income and on expenses", async ({ page }) => {
  const sent = await openSummary(page);
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      cost("2025-05-02", "uk-property-rent-rates-insurance-and-ground-rents", 500),
      journal("2026-04-05", "uk-property-total-rent", "C", 200), // rent due and not yet in the records
      journal("2026-04-05", "uk-property-total-rent", "D", 50), // rent of the next year
      journal("2026-04-05", "uk-property-other-income", "D", 5),
      journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 25), // an accrual
      journal("2026-04-05", "uk-property-travel-expenses", "C", 17.5), // private travel taken out
      journal("2026-04-05", "uk-property-legal-management-and-other-professional-fees", "D", 30),
      journal("2026-04-05", "uk-property-legal-management-and-other-professional-fees", "C", 30),
    ]),
  );
  expect(adjustBody(await submit(page, sent))).toEqual({
    ukProperty: {
      income: { totalRentsReceived: 150, otherPropertyIncome: -5 },
      expenses: { premisesRunningCosts: 25, travelCosts: -17.5 },
    },
  });
});

test("a journal outside the accounting period, an opening balance and a proposed one are left out", async ({ page }) => {
  const sent = await openSummary(page);
  await fill(
    page,
    bookFile([
      journal("2025-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 1),
      journal("2026-04-06", "uk-property-rent-rates-insurance-and-ground-rents", "D", 2),
      journal("2025-04-06", "uk-property-rent-rates-insurance-and-ground-rents", "D", 4, { documentReference: "OB-7" }),
      journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 8, { postingStatus: "proposed" }),
      journal("2025-04-06", "uk-property-rent-rates-insurance-and-ground-rents", "D", 16),
      journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 32),
    ]),
  );
  expect(adjustBody(await submit(page, sent))).toEqual({ ukProperty: { expenses: { premisesRunningCosts: 48 } } });
});

test("filed again after another journal, the adjustment is the whole year's, because HMRC's guide says each one replaces the last", async ({
  page,
}) => {
  const sent = await openSummary(page);
  const first = journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 25);
  await fill(page, bookFile([first]));
  await submit(page, sent);
  await page.locator("#newSearchBtn").click();
  await request(page, "2025-26", "2025-04-06", "2026-04-05");
  await expect(page.locator("#recordsSourceLine")).toHaveCount(0);
  await fill(page, bookFile([first, journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "C", 2)]));
  expect(adjustBody(await submit(page, sent))).toEqual({ ukProperty: { expenses: { premisesRunningCosts: 23 } } });
});

test("a journal on residential finance costs for 2026-27 is not sent, because HMRC refuses the whole adjustment", async ({ page }) => {
  const sent = await openSummary(page, { taxYear: "2026-27", start: "2026-04-06", end: "2027-04-05" });
  const line = await fill(
    page,
    bookFile(
      [
        journal("2027-04-05", "uk-property-residential-finance-costs", "D", 90),
        journal("2027-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 25),
      ],
      { yearEnd: "2027-04-05" },
    ),
  );
  expect(line).toContain("takes no adjustment to these fields, which have journals too: Residential property finance costs.");
  expect(adjustBody(await submit(page, sent)).ukProperty.expenses).toEqual({ premisesRunningCosts: 25 });
});

test("where HMRC holds one total of expenses, a journal on repairs adjusts the total", async ({ page }) => {
  const sent = await openSummary(page, { deductions: { consolidatedExpenses: 1100 } });
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      cost("2025-05-02", "uk-property-repairs-and-maintenance", 1100),
      journal("2026-04-05", "uk-property-repairs-and-maintenance", "D", 25),
    ]),
  );
  const body = adjustBody(await submit(page, sent));
  expect(body).toEqual({ ukProperty: { expenses: { consolidatedExpenses: 25 } } });
});

test("a journal line with VAT counts net, as the quarterly figures do", async ({ page }) => {
  const sent = await openSummary(page);
  await fill(
    page,
    bookFile([journal("2026-04-05", "uk-property-repairs-and-maintenance", "D", 120, { taxCode: "S", taxRate: 0.2 })], {
      set: vatRegistered,
    }),
  );
  const body = adjustBody(await submit(page, sent));
  expect(body).toEqual({ ukProperty: { expenses: { repairsAndMaintenance: 100 } } });
});

test("a journal line with no side stops the fill, and is not taken as a fall", async ({ page }) => {
  const sent = await openSummary(page);
  await choose(page, bookFile([journal("2026-04-05", "uk-property-repairs-and-maintenance", undefined, 120)]));
  const write = await submit(page, sent);
  expect(write).toBeNull();
});

test("a second file with no journal leaves no adjustment of the first to send", async ({ page }) => {
  const sent = await openSummary(page);
  await fill(page, bookFile([journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "D", 25)]));
  await choose(page, bookFile([rent("2025-05-01", 1000)]), "second.json");
  await expect(page.locator("#booksImportStatus")).toContainText("second.json has no journal", { timeout: 20_000 });
  const write = await submit(page, sent);
  expect(write).toBeNull();
});

test("a journal on an account that the adjustment does not take is named in words, and its place is given", async ({ page }) => {
  const sent = await openSummary(page);
  const line = await fill(
    page,
    bookFile([
      journal("2026-04-05", "uk-property-private-use-adjustment", "C", 120),
      journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "C", 120),
    ]),
  );
  expect(adjustBody(await submit(page, sent))).toEqual({ ukProperty: { expenses: { premisesRunningCosts: -120 } } });
  expect(line).toContain("Load this book on the UK property annual submission page, which takes them: Private use adjustment.");
});

test("an annual submission or an update sent after an adjustment is said to cancel it", async ({ page }) => {
  await openSummary(page);
  const adjust = await page.locator("body").innerText();
  await openSignedInPage(page, "ukPropertyAnnualSubmission.html", { answers: {} });
  const annual = await page.locator("body").innerText();
  await openSignedInPage(page, "ukPropertyPeriodAmend.html", { answers: {} });
  const amend = await page.locator("body").innerText();
  const told = [adjust, annual, amend].map((text) => /(adjustment|year-end summary)[^.]*(invalid|cancel|again|lost|replac)/i.test(text));
  expect(told.some(Boolean)).toBe(true);
});
