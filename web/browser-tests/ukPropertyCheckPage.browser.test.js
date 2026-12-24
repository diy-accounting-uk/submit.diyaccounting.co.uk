// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyCheckPage.browser.test.js
// The check page before the send, on the UK property update, amendment and annual submission: what it
// shows, the way back, a refused send, two presses, and the return from HMRC's sign-in.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { fileFromCheckPage, fillFromLandlordBook, openSignedInPage } from "./ukPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PERIOD_API = "/api/v1/hmrc/itsa/uk-property/period";
const ANNUAL_API = "/api/v1/hmrc/itsa/uk-property/annual";
const REFUSED = {
  status: 400,
  body: { message: "refused", error: { hmrcResponseCode: 400, responseBody: { code: "RULE_X", message: "HMRC says no" } } },
};

async function fillPeriod(page) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XPIS12345678901");
  await page.locator("#taxYear").selectOption("2025-26");
  await page.locator("#fromDate").fill("2025-04-06");
  await page.locator("#toDate").fill("2025-07-05");
  const figures = { "income.periodAmount": 1000, "expenses.repairsAndMaintenance": 60, "expenses.residentialFinancialCost": 130 };
  await fillFromLandlordBook(page, { figures, day: "2025-05-01" });
  await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
}

async function fillAnnual(page) {
  await page.evaluate(() => {
    loadedNino = "QQ123456C";
    loadedBusinessId = "XPIS12345678901";
    loadedTaxYear = "2025-26";
    populateEditForm({});
    document.getElementById("loadCriteriaForm").style.display = "none";
    document.getElementById("annualEditForm").style.display = "block";
  });
  const figures = { "adjustments.balancingCharge": 40, "allowances.annualInvestmentAllowance": 1800 };
  await fillFromLandlordBook(page, { figures, day: "2025-05-01" });
  await page.locator("#nonResidentLandlord").check();
  await page.locator("#sba-add").click();
  await page.locator("#sba-1-amount").fill("90");
  await page.locator("#sba-1-buildingName").fill("Zone block");
  await page.locator("#sba-1-postcode").fill("LS1 1AA");
}

const PAGES = [
  {
    file: "ukPropertyPeriod.html",
    api: PERIOD_API,
    opener: "#submitBtn",
    form: "#ukPropertyPeriodForm",
    result: "#ukPropertyPeriodResults",
    fill: fillPeriod,
    heading: "Check your quarterly update",
    typed: "#residentialFinancialCostsCarriedForward",
    rows: [
      ["Rental income (UK property box 20)", "Total rent", "£1,000.00"],
      ["Other property income (UK property box 20)", "No record in this period", "£0.00"],
      ["Repairs and maintenance (UK property box 25)", "Property repairs and maintenance", "£60.00"],
      ["Other property expenses (UK property box 29)", "No record in this period", "£0.00"],
      ["Residential property finance costs (UK property box 44)", "Residential property finance costs", "£130.00"],
      ["Residential finance costs carried forward (UK property box 45)", /^Not from your records Change/, "£150.00"],
    ],
  },
  {
    file: "ukPropertyPeriodAmend.html",
    api: PERIOD_API,
    opener: "#submitBtn",
    form: "#periodAmendForm",
    result: "#periodAmendResults",
    fill: fillPeriod,
    heading: "Check your amendment",
    typed: "#residentialFinancialCostsCarriedForward",
    rows: [
      ["Rental income (UK property box 20)", "Total rent", "£1,000.00"],
      ["Repairs and maintenance (UK property box 25)", "Property repairs and maintenance", "£60.00"],
      ["Residential property finance costs (UK property box 44)", "Residential property finance costs", "£130.00"],
      ["Residential finance costs carried forward (UK property box 45)", /^Not from your records Change/, "£150.00"],
    ],
  },
  {
    file: "ukPropertyAnnualSubmission.html",
    api: ANNUAL_API,
    opener: "#saveBtn",
    form: "#annualEditForm",
    result: "#annualSubmissionResults",
    fill: fillAnnual,
    heading: "Check your annual submission",
    typed: "#sba-1-amount",
    rows: [
      ["Balancing charge (UK property box 31)", "Balancing charge", "£40.00"],
      [/^Non-resident landlord/, /^Not from your records Change/, "Yes"],
      [/^Rent a room: jointly let/, /^Not from your records Change/, "No"],
      ["Annual investment allowance (UK property box 32)", "Property plant and machinery", "£1,800.00"],
      ["Structures and Buildings Allowance: Zone block, LS1 1AA", /^A claim Change/, "£90.00"],
    ],
  },
];

const formValues = (page, form) =>
  page
    .locator(`${form} :is(input, select)[id]:not([type=file])`)
    .evaluateAll((fields) =>
      fields.map((field) => [field.id, field.type === "checkbox" || field.type === "radio" ? field.checked : field.value]),
    );

for (const { file, api, opener, form, result, fill, heading, typed, rows } of PAGES) {
  test.describe(`The check page of ${file}`, () => {
    test("shows each figure with the record it came from, each typed figure marked, and sends nothing yet", async ({ page }) => {
      const sent = await openSignedInPage(page, file, { answers: { [api]: {} } });
      await fill(page);
      await page.locator(opener).click();

      await expect(page.locator("#itsaCheckHeading")).toHaveText(heading);
      await expect(page.locator(form)).toBeHidden();
      const table = page.locator("#checkPage tbody tr");
      await expect(table).toHaveCount(rows.length);
      for (const [index, [label, source, amount]] of rows.entries()) {
        await expect(table.nth(index).locator("th")).toHaveText(label);
        await expect(table.nth(index).locator("td").first()).toHaveText(source);
        await expect(table.nth(index).locator("td").last()).toHaveText(amount);
      }
      await expect(page.locator("#checkPage .vat-source")).toContainText("landlord.json");
      await page.screenshot({ path: `target/uk-property-check/${file}.png`, fullPage: true });
      expect(sent).toEqual([]);
    });

    test("the way back keeps every figure and the focus", async ({ page }) => {
      await openSignedInPage(page, file, { answers: { [api]: {} } });
      await fill(page);
      const before = await formValues(page, form);
      await page.locator(opener).click();
      await page.locator("#itsaCheckBackBtn").click();
      await expect(page.locator(form)).toBeVisible();
      await expect(page.locator(opener)).toBeFocused();
      expect(await formValues(page, form)).toEqual(before);

      await page.locator(opener).click();
      await page.locator("#checkPage a.review-change").last().click();
      await expect(page.locator(typed)).toBeFocused();
      expect(await formValues(page, form)).toEqual(before);
    });

    test("a refused send leaves the page ready to send again", async ({ page }) => {
      let refuse = true;
      const sent = await openSignedInPage(page, file, { answers: { [api]: () => (refuse ? REFUSED : { status: 200, body: {} }) } });
      await fill(page);
      await page.locator(opener).click();
      await fileFromCheckPage(page);
      await expect(page.locator(".failure-detail")).toContainText("HMRC says no");
      await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();

      refuse = false;
      await page.locator("#itsaCheckFileBtn").click();
      await expect(page.locator(`${result} .filing-result`)).toBeVisible();
      await expect(page.locator("#checkPage")).toBeHidden();
      expect(sent).toHaveLength(2);
    });

    test("two presses send one filing", async ({ page }) => {
      const sent = await openSignedInPage(page, file, { answers: { [api]: {} } });
      await fill(page);
      await page.locator(opener).click();
      await page.locator("#itsaCheckConfirmation").check();
      await page.locator("#itsaCheckFileBtn").dblclick();
      await expect(page.locator(`${result} .filing-result`)).toBeVisible();
      expect(sent).toHaveLength(1);
    });

    for (const signedIn of [true, false]) {
      const outcome = signedIn ? "and is refused" : "without signing in";
      test(`a person who comes back from HMRC's sign-in ${outcome} meets their figures`, async ({ page }) => {
        const sent = await openSignedInPage(page, file, { answers: { [api]: () => REFUSED }, grant: false });
        await page.route("**/hmrc-sign-in", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<h1>HMRC</h1>" }));
        await fill(page);
        await page.evaluate(() => {
          window.authUrlBuilder.buildHmrcAuthUrl = () => Promise.resolve(`${location.origin}/hmrc-sign-in`);
        });
        const before = await formValues(page, form);
        await page.locator(opener).click();
        await fileFromCheckPage(page);
        await expect(page.locator("h1")).toHaveText("HMRC");
        expect(sent).toEqual([]);

        if (signedIn) {
          await page.evaluate(() => {
            sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
            sessionStorage.setItem("hmrcTokenScope", "write:self-assessment read:self-assessment");
          });
        }
        await page.goto(`http://localhost:3000/hmrc/itsa/${file}`, { waitUntil: "load" });
        if (signedIn) await expect(page.locator(".failure-detail")).toContainText("HMRC says no");
        await expect(page.locator(form)).toBeVisible();
        await expect(page.locator("#recordsSourceLine")).toContainText("landlord.json");
        expect(await formValues(page, form)).toEqual(before);
        expect(sent).toHaveLength(signedIn ? 1 : 0);
        await page.locator(opener).click();
        await expect(page.locator("#itsaCheckHeading")).toHaveText(heading);
      });
    }
  });
}
