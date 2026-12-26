// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyPeriodFill.browser.test.js
// The foreign property quarterly update and the amend page on the real site: the figures come from a
// DIYA-GL book, belong to one business and one period, and go to HMRC from the check page.

import { deflateRawSync } from "node:zlib";
import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";
import {
  HMRC_PROPERTIES,
  MALAGA_ID,
  NICE_ID,
  fileFromCheckPage,
  fillFromForeignBook,
  foreignBook,
  openForeignPage,
  posting,
  writesOf,
} from "./foreignPropertyBooks.js";
import { loadBook } from "./ukPropertyBooks.js";

const PERIOD_API = "/api/v1/hmrc/itsa/foreign-property/period";
const DETAILS_API = "/api/v1/hmrc/itsa/foreign-property/details";
const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/foreign-property-fill");
const FIRST_QUARTER = { taxYear: "2025-26", fromDate: "2025-04-06", toDate: "2025-07-05" };
const LINES = [
  posting("foreign-property-rents-and-other-receipts", 700, "NICE"),
  posting("foreign-property-rents-and-other-receipts", 300, "LYON"),
  posting("foreign-property-repairs-and-maintenance", 80.5, "NICE"),
  posting("foreign-property-travel-expenses", 20, "LYON"),
  posting("foreign-property-residential-finance-costs", 5, "NICE"),
  posting("foreign-property-rents-and-other-receipts", 50, "MALAGA"),
];
const HMRC_TOTAL = {
  fromDate: "2025-04-06",
  toDate: "2025-07-05",
  foreignProperty: [
    {
      countryCode: "FRA",
      income: { rentIncome: { rentAmount: 999 }, foreignTaxCreditRelief: true },
      expenses: { repairsAndMaintenance: 60, broughtFwdResidentialFinancialCost: 150 },
    },
    { countryCode: "ITA", income: { rentIncome: { rentAmount: 10 } }, expenses: {} },
  ],
};

async function fillIdentity(page, { taxYear, fromDate, toDate } = FIRST_QUARTER, businessId = "XFIS12345678910") {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill(businessId);
  await page.locator("#taxYear").selectOption(taxYear);
  if (fromDate) await page.locator("#fromDate").fill(fromDate);
  if (toDate) await page.locator("#toDate").fill(toDate);
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${width}.png`), fullPage: true });
  }
}

const status = (page) => page.locator("#booksImportStatus");
const summary = (page) => page.locator(".error-summary");

async function expectNothingFiles(page, calls) {
  await page.locator("#submitBtn").click();
  await expect(summary(page)).toContainText("Fill the figures from your records: choose your DIYA-GL book");
  expect(writesOf(calls)).toEqual([]);
}

test.describe("foreign property quarterly update from a DIYA-GL book", () => {
  test("fills each country, takes no typing in a figure, and sends what the check page shows", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: { correlationId: "c-1" } } });
    await expect(page.locator("#foreignEntries")).toHaveText("Fills from your records");
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await expect(status(page)).toContainText("Filled 5 figures from marlow.json for the period 6 April 2025 to 5 July 2025.");
    await expect(page.locator("#recordsBusiness")).toHaveText(
      "The book is for Marlow Lettings, with Rue Verdi, Nice; Lyon apartment; Malaga villa.",
    );
    await expect(page.locator("#fp-1 legend")).toHaveText("France");

    const rent = page.locator("#fp-1-rentAmount");
    await expect(rent).toHaveValue("£1,000.00");
    await expect(rent).not.toBeEditable();
    await rent.focus();
    await page.keyboard.type("9");
    await expect(rent).toHaveValue("£1,000.00");
    await expect(page.locator('label[for="fp-1-rentAmount"]')).toHaveText("Rental income (SA106 box 14)");

    await page.locator("#fp-1-foreignTaxCreditRelief").check();
    await page.locator("#fp-1-broughtFwdResidentialFinancialCost").fill("130");
    await shoot(page, "period-filled");
    await page.locator("#submitBtn").click();
    const check = page.locator("#checkPage");
    await expect(page.locator("#itsaCheckHeading")).toBeFocused();
    await expect(check).toContainText("Filled from your records: marlow.json");
    await expect(check).toContainText("Marlow Lettings");
    const france = check.locator("table", { hasText: "France" });
    await expect(france.locator("tr", { hasText: "Rental income" })).toContainText(
      "Foreign rents and other receipts: Rue Verdi, Nice; Lyon apartment",
    );
    await expect(france.locator("tr", { hasText: "Claim foreign tax credit relief" })).toContainText("A claim");
    await expect(france.locator("tr", { hasText: "brought forward" })).toContainText("Not from your records");
    await shoot(page, "period-check");
    expect(writesOf(calls)).toEqual([]);
    await page.locator("#itsaCheckConfirmation").check();
    await page.locator("#itsaCheckFileBtn").click();

    await expect(page.locator("#foreignPropertyPeriodResults h3")).toHaveText("Quarterly update filed");
    expect(writesOf(calls)).toHaveLength(1);
    expect(writesOf(calls)[0].body).toMatchObject({
      nino: "QQ123456C",
      businessId: "XFIS12345678910",
      ...FIRST_QUARTER,
      foreignProperty: [
        {
          countryCode: "FRA",
          income: { rentIncome: { rentAmount: 1000 }, foreignTaxCreditRelief: true },
          expenses: {
            repairsAndMaintenance: 80.5,
            travelCosts: 20,
            residentialFinancialCost: 5,
            broughtFwdResidentialFinancialCost: 130,
          },
        },
        { countryCode: "ESP", income: { rentIncome: { rentAmount: 50 } }, expenses: {} },
      ],
    });
  });

  test("goes back from the check page with every figure and the focus, and opens the claim that a Change link names", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html");
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await page.locator("#fp-1-broughtFwdResidentialFinancialCost").fill("130");
    await page.locator("#submitBtn").click();
    await page.locator("#itsaCheckBackBtn").click();
    await expect(page.locator("#submitBtn")).toBeFocused();
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,000.00");
    await expect(page.locator("#fp-1-broughtFwdResidentialFinancialCost")).toHaveValue("130");
    await page.locator("#submitBtn").click();
    await page.locator("#checkPage a.review-change").first().click();
    await expect(page.locator("#fp-1-broughtFwdResidentialFinancialCost")).toBeFocused();
  });

  test("stays ready after a refused send, and sends one filing for two presses", async ({ page }) => {
    let refused = false;
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const answer = ({ method }) => {
      if (method === "GET" || refused) return { status: 200, body: { correlationId: "c-2" } };
      refused = true;
      return { status: 400, body: { message: "HMRC refused", hmrcResponseCode: 400 } };
    };
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: answer } });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#failureDetail")).toBeVisible();
    await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();
    await page.route(`**${PERIOD_API}`, async (route) => {
      await held;
      await route.fallback();
    });
    await page.locator("#itsaCheckFileBtn").evaluate((button) => {
      button.click();
      button.click();
    });
    release();
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    expect(writesOf(calls)).toHaveLength(2);
  });

  test("a person who comes back from HMRC's sign-in meets their figures when HMRC refuses them", async ({ page }) => {
    const answer = () => ({ status: 400, body: { message: "HMRC refused", hmrcResponseCode: 400 } });
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: answer }, scopes: null });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await page.locator("#fp-1-broughtFwdResidentialFinancialCost").fill("130");
    await fileFromCheckPage(page, "submitBtn");
    await page.waitForURL((url) => url.hostname !== "localhost");
    expect(writesOf(calls)).toEqual([]);

    await page.goto("http://localhost:3000/index.html", { waitUntil: "commit" });
    await page.evaluate(() => {
      sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
      sessionStorage.setItem("hmrcTokenScope", "write:self-assessment read:self-assessment");
    });
    await page.goto("http://localhost:3000/hmrc/itsa/foreignPropertyPeriod.html", { waitUntil: "load" });
    await expect(page.locator("#failureDetail")).toBeVisible();
    expect(writesOf(calls)).toHaveLength(1);
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,000.00");
    await expect(page.locator("#fp-1-broughtFwdResidentialFinancialCost")).toHaveValue("130");
    await expect(page.locator("#toDate")).toHaveValue("2025-07-05");
    await expect(page.locator("#recordsSourceLine")).toContainText("marlow.json");
  });

  test("sends one total of the expenses beside the residential finance costs, with one choice for every country", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: [...LINES, posting("foreign-property-repairs-and-maintenance", 7, "MALAGA")] });
    await page.locator("#fp-1-broughtFwdResidentialFinancialCost").fill("130");
    await page.locator("#fp-expenseBasisTotal").check();
    await expect(page.locator("#fp-1-consolidatedExpenses")).toHaveValue("£100.50");
    await expect(page.locator("#fp-2-consolidatedExpenses")).toHaveValue("£7.00");
    await expect(page.locator("#fp-1-repairsAndMaintenance")).toHaveCount(0);
    await expect(page.locator("#fp-1-broughtFwdResidentialFinancialCost")).toHaveValue("130");
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    expect(writesOf(calls)[0].body.foreignProperty.map(({ expenses }) => expenses)).toEqual([
      { consolidatedExpenses: 100.5, residentialFinancialCost: 5, broughtFwdResidentialFinancialCost: 130 },
      { consolidatedExpenses: 7 },
    ]);
  });

  test("leaves out a proposed entry and says so", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html");
    await fillIdentity(page);
    await fillFromForeignBook(page, {
      lines: [
        posting("foreign-property-rents-and-other-receipts", 1000, "NICE"),
        posting("foreign-property-rents-and-other-receipts", 400, "NICE", { entryNumber: "S-9", postingStatus: "proposed" }),
      ],
    });
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,000.00");
    await expect(status(page)).toContainText(
      "These entries are proposed or cancelled, so they are not in the figures: S-9 for R-2 of 1 May 2025.",
    );
  });

  test("shows the total that HMRC holds and never files it, and keeps its claims for the records that replace it", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: HMRC_TOTAL } });
    await fillIdentity(page, { ...FIRST_QUARTER, toDate: "2025-10-05" });
    await page.locator("#loadCurrentTotalBtn").click();
    await expect(page.locator("#recordsSourceLine")).toContainText("They do not file again");
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£999.00");
    await expect(page.locator("#statusMessagesContainer")).toContainText("Loaded the total that HMRC holds.");
    await expectNothingFiles(page, calls);
    await fillFromForeignBook(page, { lines: LINES });
    await expect(page.locator("#statusMessagesContainer")).not.toContainText("Loaded the total");
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,000.00");
    await expect(page.locator("#fp-1-foreignTaxCreditRelief")).toBeChecked();
    await expect(page.locator("#fp-1-broughtFwdResidentialFinancialCost")).toHaveValue("150");
    await expect(status(page)).toContainText(
      "HMRC holds these figures and your records do not. They go when you send this form: Italy, Rental income £10.00.",
    );
  });

  test("empties the figures when the business changes, and does not fill them again from the first business's book", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await page.locator("#businessId").fill("XFIS99999999999");
    await page.locator("#businessId").blur();
    await expect(page.locator("#recordsNote")).toContainText("The figures were for another business");
    await page.locator("#toDate").fill("2025-10-05");
    await page.locator("#toDate").blur();
    await expect(page.locator("#fp-1")).toHaveCount(0);
    await expectNothingFiles(page, calls);
  });

  test("keeps the figures when the person names the business after the fill", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html");
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");
    await fillFromForeignBook(page, { lines: LINES });
    await page.locator("#nino").fill("QQ123456C");
    await page.locator("#businessId").fill("XFIS12345678910");
    await page.locator("#submitBtn").click();
    await expect(page.locator("#itsaCheckHeading")).toBeVisible();
  });

  test("starts empty after File another, whatever the first filing's book held", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await fileFromCheckPage(page, "submitBtn");
    await page.locator("#newSearchBtn").click();
    await fillIdentity(page, FIRST_QUARTER, "XFIS99999999999");
    await page.locator("#toDate").blur();
    await page.locator("#submitBtn").click();
    await expect(summary(page)).toContainText("Fill the figures from your records");
    expect(writesOf(calls)).toHaveLength(1);
  });

  test("fills again for another period, and empties for another tax year", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await fillFromForeignBook(page, {
      lines: [...LINES, posting("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2025-08-01" })],
    });
    await page.locator("#toDate").fill("2025-10-05");
    await page.locator("#toDate").blur();
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,500.00");
    await page.locator("#taxYear").selectOption("2026-27");
    await expect(page.locator("#fp-1")).toHaveCount(0);
    await expect(status(page)).toContainText("is in the tax year 2025-26, and the form is for 2026-27");
    await expectNothingFiles(page, calls);
  });

  test("empties the first file's figures when a second file is refused", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await loadBook(
      page,
      foreignBook({ lines: [posting("foreign-property-rents-and-other-receipts", 5, undefined, { entryNumber: "S-1" })] }),
      "second.json",
    );
    await expect(status(page)).toContainText("These entries name no property: S-1 for R-1 of 1 May 2025.");
    await expect(page.locator("#fp-1")).toHaveCount(0);
    await expectNothingFiles(page, calls);
  });

  test("refuses a running total that starts at the quarter", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html");
    await fillIdentity(page, { taxYear: "2025-26", fromDate: "2025-07-06", toDate: "2025-10-05" });
    await loadBook(page, foreignBook({ lines: LINES }));
    await expect(status(page)).toContainText("Start the period on 6 April 2025.");
  });

  test("files nil for a period with no entry only when the person says so", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page);
    await loadBook(
      page,
      foreignBook({ lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE", { postingDate: "2025-08-01" })] }),
    );
    await expect(status(page)).toContainText("has no line for these figures from 6 April 2025 to 5 July 2025.");
    await expectNothingFiles(page, calls);
    await page.locator("#recordsNilConfirmed").check();
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    expect(writesOf(calls)[0].body.foreignProperty).toEqual([
      { countryCode: "FRA", income: { rentIncome: { rentAmount: 0 } }, expenses: {} },
      { countryCode: "ESP", income: { rentIncome: { rentAmount: 0 } }, expenses: {} },
    ]);
  });

  test("refuses last year's book and names the year that it covers", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html");
    await fillIdentity(page);
    await loadBook(
      page,
      foreignBook({ taxYear: "2024-25", lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE")] }),
      "last-year.json",
    );
    await expect(status(page)).toContainText("last-year.json is a DIYA-GL book for 6 April 2024 to 5 April 2025");
  });

  test("sends the whole year and no dates for a business that reports annually", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page, { taxYear: "2025-26" });
    await page.locator("#reportsAnnually").check();
    await fillFromForeignBook(page, {
      lines: [...LINES, posting("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2026-03-01" })],
    });
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    const { body } = writesOf(calls)[0];
    expect(body.foreignProperty[0].income.rentIncome.rentAmount).toBe(1500);
    expect(body).not.toHaveProperty("fromDate");
    expect(body).not.toHaveProperty("toDate");
  });

  test("keys the figures by HMRC's property ID from 2026-27, and says which property has none", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: {} } });
    await fillIdentity(page, { taxYear: "2026-27", fromDate: "2026-04-06", toDate: "2026-07-05" });
    const lines = [
      posting("foreign-property-rents-and-other-receipts", 700, "NICE"),
      posting("foreign-property-rents-and-other-receipts", 50, "MALAGA"),
    ];
    await loadBook(page, foreignBook({ taxYear: "2026-27", lines, hmrcIds: { NICE: NICE_ID } }));
    await expect(status(page)).toContainText("Malaga villa has no HMRC property ID");
    await expect(status(page)).toContainText("The foreign property details page gives the ID");
    await fillFromForeignBook(page, { taxYear: "2026-27", lines, hmrcIds: { NICE: NICE_ID, MALAGA: MALAGA_ID } });
    await expect(page.locator("#fp-1 legend")).toHaveText("Rue Verdi, Nice (France)");
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    expect(
      writesOf(calls)[0]
        .body.foreignProperty.map(({ propertyId }) => propertyId)
        .sort(),
    ).toEqual([MALAGA_ID, NICE_ID].sort());
  });

  test("sends a dated period with the relief of each country, and the typed holiday lettings beside it", async ({ page }) => {
    const calls = await openForeignPage(page, "foreignPropertyPeriod.html", { answers: { [PERIOD_API]: { submissionId: "s-1" } } });
    await fillIdentity(page, { taxYear: "2024-25", fromDate: "2024-04-06", toDate: "2024-07-05" });
    await expect(page.locator("#fhlEea")).toContainText("Not from your records: type it here.");
    await page.locator("#fhl-rentAmount").fill("300");
    await fillFromForeignBook(page, { taxYear: "2024-25", lines: [posting("foreign-property-repairs-and-maintenance", 80, "NICE")] });
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#foreignPropertyPeriodResults h3")).toBeVisible();
    expect(writesOf(calls)[0]).toMatchObject({
      method: "POST",
      body: {
        fromDate: "2024-04-06",
        toDate: "2024-07-05",
        foreignFhlEea: { income: { rentAmount: 300 }, expenses: {} },
        foreignNonFhlProperty: [
          {
            countryCode: "FRA",
            income: { rentIncome: { rentAmount: 0 }, foreignTaxCreditRelief: false },
            expenses: { repairsAndMaintenance: 80 },
          },
        ],
      },
    });
  });

  test("fills from a link that holds the book, for the period that the link names", async ({ page }) => {
    const book = JSON.parse(foreignBook({ lines: LINES }).toString("utf8"));
    const link = {
      kind: "foreign-property",
      sourceFileName: "Marlow Lettings.diya-gl.zip",
      packageVersion: "1.0.0",
      route: "summary-entry",
      period: { taxYear: "2025-26", periodStart: "2025-04-06", periodEnd: "2025-07-05" },
      bookDeflated: deflateRawSync(Buffer.from(JSON.stringify(book))).toString("base64url"),
    };
    const fragment = `#books=${Buffer.from(JSON.stringify(link)).toString("base64url")}`;
    await openForeignPage(page, "foreignPropertyPeriod.html", { fragment });
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£1,000.00", { timeout: 20_000 });
    await expect(page.locator("#taxYear")).toHaveValue("2025-26");
    await expect(page.locator("#toDate")).toHaveValue("2025-07-05");
    await expect(page.locator("#handoffArrival")).toContainText("Foreign property quarterly update for");
    await expect(page.locator("#recordsSourceLine")).toContainText("From the quarter's totals you entered");
  });

  test("shows the receipt's figures inside a narrow screen", async ({ page }) => {
    const name = "2025-07-20T10:00:00.000Z-2025-26.json";
    const receipt = {
      ...HMRC_TOTAL,
      businessId: "XFIS12345678910",
      taxYear: "2025-26",
      model: "cumulative",
      receiptKind: "itsa-period-foreign-property",
    };
    await page.setViewportSize({ width: 390, height: 900 });
    await openForeignPage(page, `../receipt/receipts.html?receipt=${encodeURIComponent(name)}`, {
      answers: { [`/api/v1/hmrc/receipt/${encodeURIComponent(name)}`]: receipt },
    });
    const copy = page.locator("#receiptContent");
    await expect(copy).toContainText("Accepted by HMRC");
    await expect(copy).toContainText("Italy: income");
    const rent = await copy.locator("#period-1-income-rentIncome-rentAmount").boundingBox();
    expect(rent.x + rent.width).toBeLessThanOrEqual(390);
  });

  test("says all of it in Welsh on the Welsh page", async ({ page }) => {
    await openForeignPage(page, "foreignPropertyPeriod.html", { welsh: true });
    await fillIdentity(page);
    await fillFromForeignBook(page, { lines: LINES });
    await expect(page.locator("#fp-1 legend")).toHaveText("Ffrainc");
    await page.locator("#submitBtn").click();
    await expect(page.locator("#checkPage")).toContainText("Rhenti tramor a derbyniadau eraill: Rue Verdi, Nice; Lyon apartment");
    await shoot(page, "period-check-cy");
  });
});

test.describe("foreign property amendment from a DIYA-GL book", () => {
  const amendAnswers = (summaryOfHmrc) => ({
    [PERIOD_API]: ({ method }) => ({ status: 200, body: method === "GET" ? summaryOfHmrc : {} }),
    [DETAILS_API]: { foreignPropertyDetails: HMRC_PROPERTIES },
  });

  async function openAmend(page, summaryOfHmrc, taxYear, submissionId) {
    const calls = await openForeignPage(page, "foreignPropertyPeriodAmend.html", { answers: amendAnswers(summaryOfHmrc) });
    await page.locator("#nino").fill("QQ123456C");
    await page.locator("#businessId").fill("XFIS12345678910");
    await page.locator("#taxYear").selectOption(taxYear);
    if (submissionId) await page.locator("#submissionId").fill(submissionId);
    return calls;
  }

  test("fills the dates of the submission that HMRC holds, and no others", async ({ page }) => {
    const held = {
      fromDate: "2024-04-06",
      toDate: "2024-07-05",
      foreignNonFhlProperty: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 1 } }, expenses: {} }],
    };
    const calls = await openAmend(page, held, "2024-25", "4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    const lines = [
      posting("foreign-property-rents-and-other-receipts", 1000, "NICE"),
      posting("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2024-08-01" }),
    ];
    await loadBook(page, foreignBook({ taxYear: "2024-25", lines }));
    await expect(status(page)).toContainText("Load the period from HMRC first");
    await page.locator("#loadBtn").click();
    await expect(page.locator("#recordsSourceLine")).toContainText("They do not file again");
    await fillFromForeignBook(page, { taxYear: "2024-25", lines });
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#periodAmendResults h3")).toHaveText("Period summary amended");
    expect(writesOf(calls)[0].body).toMatchObject({
      submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
      foreignNonFhlProperty: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 1000 }, foreignTaxCreditRelief: false } }],
    });
  });

  test("empties the figures when the submission ID changes", async ({ page }) => {
    const held = { fromDate: "2024-04-06", toDate: "2024-07-05", foreignNonFhlProperty: [] };
    const calls = await openAmend(page, held, "2024-25", "4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    await page.locator("#loadBtn").click();
    await expect(page.locator("#recordsSourceLine")).toBeVisible();
    await fillFromForeignBook(page, { taxYear: "2024-25", lines: [posting("foreign-property-rents-and-other-receipts", 1000, "NICE")] });
    await page.locator("#submissionId").fill("4557ecb5-fd32-48cc-81f5-e6acd1099f3d");
    await page.locator("#submissionId").blur();
    await expect(page.locator("#fp-1")).toHaveCount(0);
    await expectNothingFiles(page, calls);
  });

  test("replaces the running total for the dates that HMRC holds", async ({ page }) => {
    const calls = await openAmend(page, HMRC_TOTAL, "2025-26");
    await page.locator("#loadBtn").click();
    await expect(page.locator("#fp-1-rentAmount")).toHaveValue("£999.00");
    await expect(page.locator("#fp-1-rentAmount")).not.toBeEditable();
    await fillFromForeignBook(page, { lines: LINES });
    await shoot(page, "amend-filled");
    await fileFromCheckPage(page, "submitBtn");
    await expect(page.locator("#periodAmendResults h3")).toBeVisible();
    await expect(page.locator("#periodAmendResults")).toContainText("Period6 April 2025 to 5 July 2025");
    expect(writesOf(calls)[0].body).toMatchObject({ taxYear: "2025-26", fromDate: "2025-04-06", toDate: "2025-07-05" });
    expect(writesOf(calls)[0].body.foreignProperty[0].income).toEqual({ rentIncome: { rentAmount: 1000 }, foreignTaxCreditRelief: true });
  });
});
