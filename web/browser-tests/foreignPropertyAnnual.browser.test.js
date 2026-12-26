// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyAnnual.browser.test.js
// The foreign property annual submission: adjustments and allowances for each country or property,
// the 2024-25 furnished holiday letting section, the loaded figures, and the request body. The HMRC
// calls are stubbed; the page, its form errors and its styles are the real ones.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { NOTHING_HELD, fileFromCheckPage, fillFromForeignBook, openForeignPage, posting, writesOf } from "./foreignPropertyBooks.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/foreign-property-annual");
const ANNUAL_API = "/api/v1/hmrc/itsa/foreign-property/annual";
const DETAILS_API = "/api/v1/hmrc/itsa/foreign-property/details";
const REFUSED = { status: 400, body: { message: "HMRC rejected the request", hmrcResponseCode: 400 } };

const PROPERTIES = [
  { propertyId: "FP1", propertyName: "Lyon apartment", countryCode: "FRA" },
  { propertyId: "FP2", propertyName: "Malaga villa", countryCode: "ESP" },
];

const SBA_CLAIM = {
  amount: 3545.12,
  firstYear: { qualifyingDate: "2020-03-29", qualifyingAmountExpenditure: 3453.34 },
  building: { name: "Blue Oaks", number: "12", postcode: "TF3 4GH" },
};

// Opens the page of the real site. annual is what HMRC holds, or null for a year with no submission yet.
function openPage(page, { annual = null, properties = PROPERTIES, saved, scopes } = {}) {
  const held = annual ? { status: 200, body: annual } : NOTHING_HELD;
  const save = saved ?? { status: 200, body: { correlationId: "corr-1", receiptId: "2025-05-01T09:00:00.000Z-fp-annual" } };
  return openForeignPage(page, "foreignPropertyAnnualSubmission.html", {
    scopes,
    answers: {
      [ANNUAL_API]: ({ method }) => (method === "GET" ? held : save),
      [DETAILS_API]: { foreignPropertyDetails: properties },
    },
  });
}

async function loadSubmission(page, taxYear) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#loadBtn").click();
  await expect(page.locator("#annualEditForm")).toBeVisible();
}

const save = (page) => fileFromCheckPage(page, "saveBtn");

// What the save sends, once it has gone.
async function savedDetails(page, calls) {
  await expect(page.locator("#annualSubmissionResults h3").first()).toBeVisible();
  const [{ body }] = writesOf(calls);
  const { runFraudPreventionHeaderValidation, ...details } = body;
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

async function addCountry(page, prefix, code) {
  await page.locator("#fa-add").click();
  await page.locator(`#${prefix}-country`).selectOption(code);
}

test.describe("foreign property annual submission: countries", () => {
  test("sends the adjustments, the itemised allowances and a building claim for each country", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await expect(page.locator("#fhlEea")).toHaveCount(0);

    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-balancingCharge").fill("120.5");
    await page.locator("#fa-1-privateUseAdjustment").fill("30");
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await page.locator("#fa-1-annualInvestmentAllowance").fill("500");
    await expect(page.locator("#fa-1-costOfReplacingDomesticItems")).not.toBeEditable();
    await page.locator("#fa-1-otherCapitalAllowance").fill("60");
    await page.locator("#fa-1-zeroEmissionsCarAllowance").fill("70");
    await page.locator("#fa-1-sba-add").click();
    await page.locator("#fa-1-sba-1-amount").fill("3545.12");
    await page.locator("#fa-1-sba-1-qualifyingDate").fill("2020-03-29");
    await page.locator("#fa-1-sba-1-qualifyingAmountExpenditure").fill("3453.34");
    await page.locator("#fa-1-sba-1-buildingName").fill("Blue Oaks");
    await page.locator("#fa-1-sba-1-buildingNumber").fill("12");
    await page.locator("#fa-1-sba-1-postcode").fill("TF3 4GH");
    await addCountry(page, "fa-2", "ESP");
    await page.locator("#fa-2-allowanceTypeItemised").check();
    await page.locator("#fa-2-otherCapitalAllowance").fill("1000");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-replacing-domestic-items", 41.25, "NICE")] });
    await expect(page.locator("#fa-1-costOfReplacingDomesticItems")).toHaveValue("£41.25");
    await shoot(page, "annual-countries");
    await save(page);

    const details = await savedDetails(page, calls);
    expect(details).toEqual({
      nino: "QQ123456C",
      businessId: "XAIS12345678910",
      taxYear: "2025-26",
      foreignProperty: [
        {
          countryCode: "FRA",
          adjustments: { balancingCharge: 120.5, privateUseAdjustment: 30 },
          allowances: {
            annualInvestmentAllowance: 500,
            costOfReplacingDomesticItems: 41.25,
            otherCapitalAllowance: 60,
            zeroEmissionsCarAllowance: 70,
            structuredBuildingAllowance: [SBA_CLAIM],
          },
        },
        { countryCode: "ESP", adjustments: {}, allowances: { otherCapitalAllowance: 1000 } },
      ],
    });
    await expect(page.locator("#annualSubmissionResults")).toBeVisible();
    const panel = page.locator("#annualSubmissionResults .filing-result");
    await expect(panel.locator("h3")).toHaveText("Annual submission saved");
    await expect(panel).toContainText("FiledForeign property annual submission");
    await expect(panel).toContainText("HMRC referencecorr-1");
    await expect(panel).toContainText(
      "This is one part of your tax return for 2025-26. HMRC has the return when you make your final declaration, due by 31 January 2027.",
    );
    await expect(panel.locator(".filing-result-tax-return a")).toHaveAttribute("href", "finalDeclaration.html");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
      "href",
      "../receipt/receipts.html?receipt=2025-05-01T09%3A00%3A00.000Z-fp-annual.json",
    );
    await expect(page.locator("#annualSubmissionCopy")).toContainText("France: adjustments");
    await expect(page.locator("#annualSubmissionCopy")).toContainText("Spain: allowances");
    await expect(page.locator("#annual-1-allowances-structuredBuildingAllowance-Claim\\ 1-amount")).toBeVisible();
    await expect(page.locator("#annual-1-allowances-structuredBuildingAllowance-Claim\\ 1-building-postcode")).toHaveText("TF3 4GH");
    await shoot(page, "annual-saved");
  });

  test("takes one property income allowance of £1,000 across all the entries", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-allowanceTypePropertyIncome").check();
    await expect(page.locator("#fa-1-propertyIncomeAllowance-money-hint")).toContainText(
      "At most £1,000 for the tax year, across all your properties in the UK and abroad.",
    );
    await page.locator("#fa-1-propertyIncomeAllowance").fill("600");
    await addCountry(page, "fa-2", "ESP");
    await page.locator("#fa-2-allowanceTypePropertyIncome").check();
    await page.locator("#fa-2-propertyIncomeAllowance").fill("1000");
    await page.locator("#saveBtn").click();
    await expect(page.locator(".error-summary a")).toHaveText(
      "The property income allowance is at most £1,000 for the tax year across all your properties, and you have entered £1,600.00",
    );
    expect(writesOf(calls)).toEqual([]);

    await page.locator("#fa-2-propertyIncomeAllowance").fill("400");
    await save(page);
    await savedDetails(page, calls);
  });

  test("refuses the property income allowance for one country beside another allowance or a private use adjustment for another", async ({
    page,
  }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-allowanceTypePropertyIncome").check();
    await page.locator("#fa-1-propertyIncomeAllowance").fill("600");
    await expect(page.locator("#fa-1-propertyIncomeAllowance-money-hint")).toContainText(
      "It takes the place of every expense and every other allowance of those properties, the UK ones included.",
    );
    await addCountry(page, "fa-2", "ESP");
    await page.locator("#fa-2-privateUseAdjustment").fill("40");
    const refusal = page.locator(".error-summary a");
    const expectRefused = async () => {
      await page.locator("#saveBtn").click();
      await expect(refusal).toHaveText(
        "The property income allowance is for all your properties or for none, and there are other claims for Spain. Choose Neither for Spain and clear its private use adjustment, or choose another answer for France.",
      );
      await expect(page.locator("#itsaCheckHeading")).toHaveCount(0);
      expect(writesOf(calls)).toEqual([]);
    };
    await expectRefused();
    await page.locator("#fa-2-privateUseAdjustment").fill("");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-replacing-domestic-items", 41.25, "MALAGA")] });
    await expectRefused();
    await shoot(page, "annual-allowance-mixed");
    await refusal.click();
    await expect(page.locator("#fa-1-allowanceTypePropertyIncome")).toBeFocused();

    await page.locator("#fa-2-allowanceTypeNone").check();
    await expect(refusal).toHaveCount(0);
    await save(page);
    const { foreignProperty } = await savedDetails(page, calls);
    expect(foreignProperty).toEqual([{ countryCode: "FRA", adjustments: {}, allowances: { propertyIncomeAllowance: 600 } }]);
  });

  test("ends a country's fields with their SA106 boxes in brackets, and links HMRC's SA106 notes once", async ({ page }) => {
    await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-allowanceTypeItemised").check();

    await expect(page.locator('label[for="fa-1-balancingCharge"]')).toHaveText("Balancing charge (SA106 box 20)");
    await expect(page.locator('label[for="fa-1-privateUseAdjustment"]')).toHaveText("Private use adjustment (SA106 box 19)");
    await expect(page.locator('label[for="fa-1-zeroEmissionsCarAllowance"]')).toHaveText("Zero emissions car allowance (SA106 box 21.1)");
    await expect(page.locator("#annualBoxes")).toContainText("Figures with the same box add up to that box. Foreign (SA106) notes.");
    await expect(page.locator("#annualEditForm a", { hasText: "Foreign (SA106) notes" })).toHaveCount(1);
    await expect(page.locator("#fa-1-sbaRows legend").first()).toHaveText("Structures and Buildings Allowance (SA106 box 22.1)");
    await shoot(page, "annual-sa106-fields");
  });

  test("a save HMRC refuses is told in the failure panel, and the page is ready to send again", async ({ page }) => {
    const calls = await openPage(page, { saved: REFUSED });
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-balancingCharge").fill("120.5");
    await save(page);
    await expect(page.locator("#failureDetail")).toBeVisible();
    await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();
    await page.locator("#itsaCheckFileBtn").click();
    await expect.poll(() => writesOf(calls).length).toBe(2);
    await page.locator("#itsaCheckBackBtn").click();
    await expect(page.locator("#fa-1-balancingCharge")).toHaveValue("120.5");
    await expect(page.locator("#saveBtn")).toBeFocused();
  });

  test("marks each typed figure on the check page, and the records' own with its account", async ({ page }) => {
    await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-balancingCharge").fill("120.5");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-replacing-domestic-items", 41.25, "NICE")] });
    await expect(page.locator("#fa-1-allowanceTypeItemised")).toBeChecked();
    await page.locator("#fa-1-annualInvestmentAllowance").fill("500");
    await page.locator("#saveBtn").click();
    await expect(page.locator("#checkPage")).toContainText("The tax return itself is still to make, after the tax year ends.");
    const row = (name) => page.locator("#checkPage tr", { hasText: name });
    await expect(row("Balancing charge")).toContainText("Not from your records");
    await expect(row("Annual investment allowance")).toContainText("A claim");
    await expect(row("Cost of replacing domestic items")).toContainText("Replacing domestic items, foreign property: Rue Verdi, Nice");
    await shoot(page, "annual-check");
  });

  test("sends no figure that HMRC holds and the book has lost", async ({ page }) => {
    const annual = {
      foreignProperty: [{ countryCode: "FRA", allowances: { costOfReplacingDomesticItems: 640, otherCapitalAllowance: 9 } }],
    };
    const calls = await openPage(page, { annual });
    await loadSubmission(page, "2025-26");
    await expect(page.locator("#fa-1-heldByHmrc")).toHaveText("HMRC holds £640.00 now.");
    await page.locator("#saveBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText("Fill the figures from your records");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE")] });
    await expect(page.locator("#booksImportStatus")).toContainText("no cost of replacing domestic items for 2025-26, so none goes to HMRC");
    await save(page);
    const details = await savedDetails(page, calls);
    expect(details.foreignProperty[0].allowances).toEqual({ otherCapitalAllowance: 9 });
  });

  test("fills the book's cost when the person leaves the property income allowance", async ({ page }) => {
    const annual = { foreignProperty: [{ countryCode: "FRA", allowances: { propertyIncomeAllowance: 1000 } }] };
    const calls = await openPage(page, { annual });
    await loadSubmission(page, "2025-26");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-replacing-domestic-items", 210, "NICE")] });
    await expect(page.locator("#booksImportStatus")).toContainText("France claims the property income allowance");
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await save(page);
    const details = await savedDetails(page, calls);
    expect(details.foreignProperty[0].allowances).toEqual({ costOfReplacingDomesticItems: 210 });
  });

  test("a person who comes back from HMRC's sign-in meets their figures when HMRC refuses them", async ({ page }) => {
    const calls = await openPage(page, { saved: REFUSED });
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-balancingCharge").fill("120.5");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-replacing-domestic-items", 41.25, "NICE")] });
    await page.evaluate(() => sessionStorage.setItem("hmrcTokenScope", "read:self-assessment"));
    await save(page);
    await page.waitForURL((url) => url.hostname !== "localhost");
    await page.goto("http://localhost:3000/index.html", { waitUntil: "commit" });
    await page.evaluate(() => {
      sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
      sessionStorage.setItem("hmrcTokenScope", "write:self-assessment read:self-assessment");
    });
    await page.goto("http://localhost:3000/hmrc/itsa/foreignPropertyAnnualSubmission.html", { waitUntil: "load" });
    await expect(page.locator("#failureDetail")).toBeVisible();
    expect(writesOf(calls)).toHaveLength(1);
    await expect(page.locator("#fa-1-balancingCharge")).toHaveValue("120.5");
    await expect(page.locator("#fa-1-costOfReplacingDomesticItems")).toHaveValue("£41.25");
  });

  test("offers the allowances of 2025-26 and not the two that end with 2024-25", async ({ page }) => {
    await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await expect(page.locator("#fa-1-zeroEmissionsCarAllowance")).toHaveCount(1);
    await expect(page.locator("#fa-1-electricChargePointAllowance")).toHaveCount(0);
    await expect(page.locator("#fa-1-zeroEmissionsGoodsVehicleAllowance")).toHaveCount(0);
  });

  test("enables only the chosen set of allowances", async ({ page }) => {
    await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await expect(page.locator("#fa-1-propertyIncomeAllowance")).toBeDisabled();
    await expect(page.locator("#fa-1-annualInvestmentAllowance")).toBeDisabled();
    await expect(page.locator("#fa-1-sba-add")).toBeDisabled();
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await expect(page.locator("#fa-1-annualInvestmentAllowance")).toBeEnabled();
    await expect(page.locator("#fa-1-sba-add")).toBeEnabled();
    await expect(page.locator("#fa-1-propertyIncomeAllowance")).toBeDisabled();
    await page.locator("#fa-1-allowanceTypePropertyIncome").check();
    await expect(page.locator("#fa-1-propertyIncomeAllowance")).toBeEnabled();
    await expect(page.locator("#fa-1-itemisedAllowanceFields")).toBeHidden();
    await expect(page.locator("#fa-1-sba-add")).toBeDisabled();
  });

  test("keeps the building claims of each country apart", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await addCountry(page, "fa-2", "ESP");
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await page.locator("#fa-2-allowanceTypeItemised").check();
    await page.locator("#fa-1-sba-add").click();
    await page.locator("#fa-1-sba-1-amount").fill("10");
    await page.locator("#fa-1-sba-1-postcode").fill("AB1 2CD");
    await page.locator("#fa-2-sba-add").click();
    await page.locator("#fa-2-sba-add").click();
    await page.locator("#fa-2-sba-1-amount").fill("20");
    await page.locator("#fa-2-sba-1-postcode").fill("EF3 4GH");
    await page.locator("#fa-2-sba-2-amount").fill("30");
    await page.locator("#fa-2-sba-2-postcode").fill("IJ5 6KL");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE")] });
    await save(page);

    const details = await savedDetails(page, calls);
    expect(details.foreignProperty.map((entry) => entry.allowances.structuredBuildingAllowance.map((claim) => claim.amount))).toEqual([
      [10],
      [20, 30],
    ]);
  });

  test("refuses an incomplete building claim and a missing country, and sends nothing", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await page.locator("#fa-add").click();
    await page.locator("#fa-add").click();
    await page.locator("#fa-1-country").selectOption("FRA");
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await page.locator("#fa-1-sba-add").click();
    await page.locator("#saveBtn").click();

    const summary = page.locator("#form-error-summary");
    await expect(summary).toContainText("Country 2: choose the country or territory");
    await expect(summary).toContainText("Claim 1: enter the allowance claimed");
    await expect(summary).toContainText("Claim 1: enter the building postcode");
    expect(writesOf(calls)).toEqual([]);
  });

  test("refuses a save with no figure to send", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#saveBtn").click();

    await expect(page.locator("#form-error-summary")).toContainText("There is no adjustment and no allowance to send.");
    expect(writesOf(calls)).toEqual([]);
  });

  test("refuses an adjustment that HMRC would refuse for a money field", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2025-26");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-balancingCharge").fill("12abc");
    await page.locator("#saveBtn").click();

    await expect(page.locator("#form-error-summary")).toBeVisible();
    expect(writesOf(calls)).toEqual([]);
  });

  test("fills each country from the submission HMRC holds", async ({ page }) => {
    await openPage(page, {
      annual: {
        submittedOn: "2020-06-17T10:59:47.544Z",
        foreignProperty: [
          {
            countryCode: "FRA",
            adjustments: { privateUseAdjustment: 4553.34, balancingCharge: 3453.34 },
            allowances: { annualInvestmentAllowance: 500, otherCapitalAllowance: 100, structuredBuildingAllowance: [SBA_CLAIM] },
          },
          { countryCode: "ESP", allowances: { propertyIncomeAllowance: 100.25 } },
        ],
      },
    });
    await loadSubmission(page, "2025-26");

    await expect(page.locator("#fa-1-country")).toHaveValue("FRA");
    await expect(page.locator("#fa-1-privateUseAdjustment")).toHaveValue("4553.34");
    await expect(page.locator("#fa-1-allowanceTypeItemised")).toBeChecked();
    await expect(page.locator("#fa-1-annualInvestmentAllowance")).toHaveValue("500");
    await expect(page.locator("#fa-1-sba-1-buildingName")).toHaveValue("Blue Oaks");
    await expect(page.locator("#fa-1-sba-1-amount")).toBeEnabled();
    await expect(page.locator("#fa-2-country")).toHaveValue("ESP");
    await expect(page.locator("#fa-2-allowanceTypePropertyIncome")).toBeChecked();
    await expect(page.locator("#fa-2-propertyIncomeAllowance")).toHaveValue("100.25");
    await shoot(page, "annual-loaded");
  });

  test("starts with an empty form and a note when HMRC holds no submission yet", async ({ page }) => {
    await openPage(page);
    await loadSubmission(page, "2025-26");

    await expect(page.locator("#loadNotes")).toContainText("HMRC holds no annual submission yet");
    await expect(page.locator("#fa-add")).toHaveText("Add a country");
  });

  test("asks HMRC's sandbox for a year with no submission by sending no test scenario, which HMRC refuses by that name", async ({
    page,
  }) => {
    const calls = await openPage(page);
    const loadedWith = async (choice) => {
      await page.evaluate((value) => {
        document.getElementById("testScenario").value = value;
      }, choice);
      await loadSubmission(page, "2025-26");
      return calls.findLast(({ method, path }) => method === "GET" && path === ANNUAL_API).query["Gov-Test-Scenario"];
    };

    expect(await loadedWith("NOT_FOUND")).toBeUndefined();
    await page.reload();
    expect(await loadedWith("FOREIGN_PROPERTY_ALLOWANCE")).toBe("FOREIGN_PROPERTY_ALLOWANCE");
  });
});

test.describe("foreign property annual submission: 2024-25 and before", () => {
  test("sends the furnished holiday lettings in the EEA beside the countries, with the two older allowances", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2024-25");
    await expect(page.locator("#fhlEea")).toBeVisible();

    await page.locator("#fhl-balancingCharge").fill("53.5");
    await page.locator("#fhl-periodOfGraceAdjustment").check();
    await page.locator("#fhl-allowanceTypeItemised").check();
    await page.locator("#fhl-electricChargePointAllowance").fill("100");
    await addCountry(page, "fa-1", "FRA");
    await page.locator("#fa-1-allowanceTypeItemised").check();
    await page.locator("#fa-1-zeroEmissionsGoodsVehicleAllowance").fill("11");
    await page.locator("#fa-1-electricChargePointAllowance").fill("22");
    await fillFromForeignBook(page, { taxYear: "2024-25", lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE")] });
    await shoot(page, "annual-dated");
    await save(page);

    const details = await savedDetails(page, calls);
    expect(details).toEqual({
      nino: "QQ123456C",
      businessId: "XAIS12345678910",
      taxYear: "2024-25",
      foreignFhlEea: {
        adjustments: { balancingCharge: 53.5, periodOfGraceAdjustment: true },
        allowances: { electricChargePointAllowance: 100 },
      },
      foreignProperty: [
        { countryCode: "FRA", adjustments: {}, allowances: { zeroEmissionsGoodsVehicleAllowance: 11, electricChargePointAllowance: 22 } },
      ],
    });
    await expect(page.locator("#annualSubmissionCopy")).toContainText("Furnished holiday lettings in the EEA: adjustments");
  });

  test("sends the furnished holiday lettings alone", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2024-25");
    await page.locator("#fhl-allowanceTypePropertyIncome").check();
    await page.locator("#fhl-propertyIncomeAllowance").fill("500");
    await save(page);

    const details = await savedDetails(page, calls);
    expect(details.foreignFhlEea).toEqual({ adjustments: {}, allowances: { propertyIncomeAllowance: 500 } });
    expect(details.foreignProperty).toEqual([]);
  });

  test("fills the furnished holiday lettings from the submission HMRC holds", async ({ page }) => {
    await openPage(page, {
      annual: {
        foreignFhlEea: {
          adjustments: { balancingCharge: 53543.23, periodOfGraceAdjustment: true },
          allowances: { propertyIncomeAllowance: 100.25 },
        },
        foreignProperty: [{ countryCode: "LBN", adjustments: { balancingCharge: 5 } }],
      },
    });
    await loadSubmission(page, "2024-25");

    await expect(page.locator("#fhl-balancingCharge")).toHaveValue("53543.23");
    await expect(page.locator("#fhl-periodOfGraceAdjustment")).toBeChecked();
    await expect(page.locator("#fhl-allowanceTypePropertyIncome")).toBeChecked();
    await expect(page.locator("#fa-1-country")).toHaveValue("LBN");
  });
});

test.describe("foreign property annual submission: properties", () => {
  test("shows one fieldset for each property and sends the figures under its property id", async ({ page }) => {
    const calls = await openPage(page);
    await loadSubmission(page, "2026-27");
    await expect(page.locator("#fa-add")).toHaveCount(0);
    await expect(page.locator("fieldset.foreign-property-entry > legend").allTextContents()).resolves.toEqual([
      "Lyon apartment (France)",
      "Malaga villa (Spain)",
    ]);

    await page.locator("#fa-2-balancingCharge").fill("75");
    await page.locator("#fa-2-allowanceTypeItemised").check();
    await page.locator("#fa-2-sba-add").click();
    await page.locator("#fa-2-sba-1-amount").fill("40");
    await page.locator("#fa-2-sba-1-postcode").fill("AB1 2CD");
    await fillFromForeignBook(page, {
      taxYear: "2026-27",
      hmrcIds: { NICE: "FP1" },
      lines: [posting("foreign-property-rents-and-other-receipts", 700, "NICE")],
    });
    await shoot(page, "annual-properties");
    await save(page);

    const details = await savedDetails(page, calls);
    expect(details.foreignProperty).toEqual([
      {
        propertyId: "FP2",
        adjustments: { balancingCharge: 75 },
        allowances: { structuredBuildingAllowance: [{ amount: 40, building: { postcode: "AB1 2CD" } }] },
      },
    ]);
    await expect(page.locator("#annualSubmissionCopy")).toContainText("Malaga villa (Spain): adjustments");
  });

  test("fills a property from the submission HMRC holds and names a property that is not in the list", async ({ page }) => {
    await openPage(page, {
      annual: {
        foreignProperty: [
          { propertyId: "FP1", allowances: { propertyIncomeAllowance: 250 } },
          { propertyId: "GONE", adjustments: { balancingCharge: 9 } },
        ],
      },
    });
    await loadSubmission(page, "2026-27");

    await expect(page.locator("#fa-1-allowanceTypePropertyIncome")).toBeChecked();
    await expect(page.locator("#fa-1-propertyIncomeAllowance")).toHaveValue("250");
    await expect(page.locator("#loadNotes")).toContainText("not in your list");
  });

  test("tells the person to add a property when HMRC holds none", async ({ page }) => {
    await openPage(page, { properties: [] });
    await loadSubmission(page, "2026-27");

    await expect(page.locator("#loadNotes")).toContainText("HMRC holds no foreign properties for this tax year");
    await expect(page.locator("#loadNotes a")).toHaveAttribute("href", "foreignPropertyDetails.html");
  });
});
