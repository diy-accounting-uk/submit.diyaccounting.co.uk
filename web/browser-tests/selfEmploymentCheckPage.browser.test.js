// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/selfEmploymentCheckPage.browser.test.js
// The check page before the send, on the self-employment update, its amendment, the annual submission and the year-end
// adjustments: what it shows, the way back, a refused send, two presses, and the return from HMRC's sign-in.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { fileFromCheckPage, loadBook, openSignedInPage } from "./ukPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PERIOD_API = "/api/v1/hmrc/itsa/self-employment/period";
const ANNUAL_API = "/api/v1/hmrc/itsa/self-employment/annual";
const TRIGGER_API = "/api/v1/hmrc/itsa/bsas/trigger";
const SUMMARY_API = "/api/v1/hmrc/itsa/bsas/self-employment";
const ADJUST_API = "/api/v1/hmrc/itsa/bsas/self-employment/adjust";
const FILE_NAME = "brickwork.json";
const SCREENSHOT_DIR = "target/browser-test-results/self-employment-check";
const REFUSED = {
  status: 400,
  body: { message: "refused", error: { hmrcResponseCode: 400, responseBody: { code: "RULE_X", message: "HMRC says no" } } },
};
const ALWAYS = {
  [TRIGGER_API]: { calculationId: "717f3a7a-db8e-11e9-8a34-2a2ae2dbcce4" },
  [SUMMARY_API]: {
    adjustableSummaryCalculation: { totalIncome: 112500, income: { turnover: 112500 }, expenses: { professionalFees: 900 } },
  },
};

function book() {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-se-vat"));
  const legs = [
    ["legal-and-professional", "D"],
    ["current-account", "C"],
  ].map(([accountMainID, debitCreditCode], index) => ({
    entryNumber: `JNL-${index}`,
    sourceJournalID: "journal",
    postingDate: "2026-03-31",
    accountMainID,
    debitCreditCode,
    amount: 450.5,
    documentType: "journal",
    documentReference: "JNL-1",
    detailComment: "Year-end adjustment",
  }));
  return Buffer.from(writeBookJson(book, [...lines, ...legs]));
}

async function identify(page) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678901");
  await page.locator("#taxYear").selectOption("2025-26");
}

async function fillFromBook(page) {
  await loadBook(page, book(), FILE_NAME);
  await expect(page.locator("[data-records-source]")).toContainText(FILE_NAME, { timeout: 60_000 });
}

async function fillPeriod(page) {
  await identify(page);
  await page.locator("#periodEndDate").fill("2025-07-05");
  await fillFromBook(page);
  await page.locator("#taxTakenOffTradingIncome").fill("125.50");
}

async function fillAnnual(page) {
  await page.evaluate(() => {
    loadedNino = "QQ123456C";
    loadedBusinessId = "XAIS12345678901";
    loadedTaxYear = "2025-26";
    populateEditForm({});
    document.getElementById("loadCriteriaForm").style.display = "none";
    document.getElementById("annualEditForm").style.display = "block";
  });
  await fillFromBook(page);
  await page.locator("#basisAdjustment").fill("-1,310.50");
  await page.locator("#sba-add").click();
  await page.locator("#sba-1-amount").fill("90");
  await page.locator("#sba-1-buildingName").fill("Zone block");
  await page.locator("#sba-1-postcode").fill("LS1 1AA");
  await page.locator("#class4NicsExemptionReason").selectOption("trustee");
}

async function fillAdjustments(page) {
  await identify(page);
  await page.locator("#accountingPeriodStartDate").fill("2025-04-06");
  await page.locator("#accountingPeriodEndDate").fill("2026-04-05");
  await page.locator("#triggerBtn").click();
  await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30_000 });
  await fillFromBook(page);
}

const PERIOD_ROWS = [
  [/^Turnover \(/, /Building work/, /^£[1-9]/],
  [/^Tax taken off trading income/, /^Not from your records Change/, "£125.50"],
  [/^Repairs and renewals of property and equipment \(/, "No record in this period", "£0.00"],
];
const PAGES = [
  {
    file: "selfEmploymentPeriod.html",
    api: PERIOD_API,
    opener: "#submitBtn",
    form: "#selfEmploymentPeriodForm",
    result: "#selfEmploymentPeriodResults",
    fill: fillPeriod,
    heading: "Check your quarterly update",
    says: ["Each figure is the total for the tax year so far", "These figures match my records for the tax year so far"],
    typed: "#taxTakenOffTradingIncome",
    rows: PERIOD_ROWS,
  },
  {
    file: "selfEmploymentPeriodAmend.html",
    api: PERIOD_API,
    opener: "#submitBtn",
    form: "#periodAmendForm",
    result: "#periodAmendResults",
    fill: fillPeriod,
    heading: "Check your amendment",
    says: ["Each figure is the total for the tax year so far", "The corrected totals for the tax year so far match my records"],
    typed: "#taxTakenOffTradingIncome",
    rows: PERIOD_ROWS,
  },
  {
    file: "annualSubmission.html",
    api: ANNUAL_API,
    opener: "#saveBtn",
    form: "#annualEditForm",
    result: "#annualSubmissionResults",
    fill: fillAnnual,
    heading: "Check your annual submission",
    says: ["This is part of your tax return. The tax return itself is still to make, after the tax year ends."],
    typed: "#class4NicsExemptionReason",
    rows: [
      [/^Basis period adjustment/, /^A claim Change/, "-£1,310.50"],
      [/^Annual investment allowance/, "The equipment and vehicles in your records", "£12,000.00"],
      ["Structures and Buildings Allowance: Zone block, LS1 1AA", /^A claim Change/, "£90.00"],
      ["Class 4 National Insurance exemption reason", /^A claim Change/, "Trustee"],
    ],
  },
  {
    file: "adjustments.html",
    api: ADJUST_API,
    opener: "#submitAdjustmentBtn",
    form: "#summaryContainer",
    result: "#adjustmentResults",
    fill: fillAdjustments,
    heading: "Check your year-end adjustment",
    says: ["These changes match the journals in my records", "cancels the adjustment. Send those first."],
    rows: [[/^Accountancy, legal and other professional fees/, "The year's journals in your DIYA-GL book", "£450.50"]],
  },
];

const formValues = (page, form) =>
  page
    .locator(`${form} :is(input, select)[id]:not([type=file])`)
    .evaluateAll((fields) =>
      fields.map((field) => [field.id, field.type === "checkbox" || field.type === "radio" ? field.checked : field.value]),
    );
const writesTo = (sent, api) => sent.filter((write) => write.path === api);

test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

for (const { file, api, opener, form, result, fill, heading, says, typed, rows } of PAGES) {
  test.describe(`The check page of ${file}`, () => {
    test("shows each figure with the record it came from, each typed figure marked, and sends nothing yet", async ({ page }) => {
      const sent = await openSignedInPage(page, file, { answers: { ...ALWAYS, [api]: {} } });
      await fill(page);
      await page.locator(opener).click();

      const check = page.locator("#checkPage");
      await expect(page.locator("#itsaCheckHeading")).toHaveText(heading);
      await expect(page.locator("#itsaCheckHeading")).toBeFocused();
      await expect(page.locator(form)).toBeHidden();
      for (const [label, source, amount] of rows) {
        const row = check
          .locator("tbody tr")
          .filter({ has: page.locator("th", { hasText: label }) })
          .first();
        if (amount === "£0.00") {
          // A nil that the form leaves blank does not go to HMRC, so it has no row.
          await expect(check.locator("tbody th", { hasText: label })).toHaveCount(0);
          continue;
        }
        await expect(row.locator("td").first()).toHaveText(source);
        await expect(row.locator("td").last()).toHaveText(amount);
      }
      for (const text of [...says, "year-end adjustment"]) await expect(check).toContainText(text);
      await expect(check.locator(".vat-source")).toContainText(FILE_NAME);
      await expect(check).toContainText("BrickWork Pro Trading");
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/${file}-${width}.png`, fullPage: true });
      }
      expect(writesTo(sent, api)).toEqual([]);
    });

    test("the way back keeps every figure and the focus", async ({ page }) => {
      await openSignedInPage(page, file, { answers: { ...ALWAYS, [api]: {} } });
      await fill(page);
      const before = await formValues(page, form);
      await page.locator(opener).click();
      await page.locator("#itsaCheckBackBtn").click();
      await expect(page.locator(form)).toBeVisible();
      await expect(page.locator(opener)).toBeFocused();
      expect(await formValues(page, form)).toEqual(before);
      if (!typed) return;

      await page.locator(opener).click();
      await page.locator("#checkPage a.review-change").last().click();
      await expect(page.locator(typed)).toBeFocused();
      expect(await formValues(page, form)).toEqual(before);
    });

    test("a refused send leaves the page ready to send again", async ({ page }) => {
      let refuse = true;
      const sent = await openSignedInPage(page, file, {
        answers: { ...ALWAYS, [api]: () => (refuse ? REFUSED : { status: 200, body: {} }) },
      });
      await fill(page);
      await page.locator(opener).click();
      await fileFromCheckPage(page);
      await expect(page.locator(".failure-detail")).toContainText("HMRC says no");
      await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();

      refuse = false;
      await page.locator("#itsaCheckFileBtn").click();
      await expect(page.locator(`${result} .filing-result`)).toBeVisible();
      await expect(page.locator("#checkPage")).toBeHidden();
      await expect(page.locator(form)).toBeHidden();
      expect(writesTo(sent, api)).toHaveLength(2);
    });

    test("two presses send one filing", async ({ page }) => {
      const sent = await openSignedInPage(page, file, { answers: { ...ALWAYS, [api]: {} } });
      await fill(page);
      await page.locator(opener).click();
      await page.locator("#itsaCheckConfirmation").check();
      await page.locator("#itsaCheckFileBtn").dblclick();
      await expect(page.locator(`${result} .filing-result`)).toBeVisible();
      expect(writesTo(sent, api)).toHaveLength(1);
    });

    for (const signedIn of [true, false]) {
      const outcome = signedIn ? "and is refused" : "without signing in";
      test(`a person who comes back from HMRC's sign-in ${outcome} meets their figures`, async ({ page }) => {
        const sent = await openSignedInPage(page, file, { answers: { ...ALWAYS, [api]: () => REFUSED }, grant: api === ADJUST_API });
        await page.route("**/hmrc-sign-in", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<h1>HMRC</h1>" }));
        await fill(page);
        await page.evaluate(() => {
          sessionStorage.removeItem("hmrcGrantId");
          window.authUrlBuilder.buildHmrcAuthUrl = () => Promise.resolve(`${location.origin}/hmrc-sign-in`);
        });
        const before = await formValues(page, form);
        await page.locator(opener).click();
        await fileFromCheckPage(page);
        await expect(page.locator("h1")).toHaveText("HMRC");
        expect(writesTo(sent, api)).toEqual([]);

        // The page's own start puts a grant in the tab, so a person who did not sign in has it taken out again.
        await page.addInitScript((held) => {
          if (held) {
            sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
            sessionStorage.setItem("hmrcTokenScope", "write:self-assessment read:self-assessment");
          } else sessionStorage.removeItem("hmrcGrantId");
        }, signedIn);
        await page.goto(`http://localhost:3000/hmrc/itsa/${file}`, { waitUntil: "load" });
        if (signedIn) await expect(page.locator(".failure-detail")).toContainText("HMRC says no");
        await expect(page.locator(form)).toBeVisible();
        await expect(page.locator("[data-records-source]")).toContainText(FILE_NAME);
        expect(await formValues(page, form)).toEqual(before);
        expect(writesTo(sent, api)).toHaveLength(signedIn ? 1 : 0);
        await page.locator(opener).click();
        await expect(page.locator("#itsaCheckHeading")).toHaveText(heading);
      });
    }
  });
}

for (const width of [1920, 390, 320]) {
  test(`a claim that is words stands whole on the annual check page, ${width} pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const held = { nonFinancials: { class4NicsExemptionReason: "over-state-pension-age" } };
    await openSignedInPage(page, "annualSubmission.html", { answers: { [ANNUAL_API]: held } });
    await identify(page);
    await page.locator("#loadBtn").click();
    await page.locator("#saveBtn").click();
    const claim = page.locator("#checkPage tbody td:last-child", { hasText: "Over State Pension age" });
    await expect(claim).toBeVisible();
    const [right, edge] = await claim.evaluate((cell) => {
      const words = document.createRange();
      words.selectNodeContents(cell);
      return [words.getBoundingClientRect().right, cell.closest("table").getBoundingClientRect().right];
    });
    expect(right).toBeLessThanOrEqual(edge);
  });
}

test("the annual check page shows each claim that HMRC held and that goes again", async ({ page }) => {
  const held = {
    adjustments: { basisAdjustment: 100, balancingChargeBpra: 20 },
    allowances: { businessPremisesRenovationAllowance: 45, annualInvestmentAllowance: 5 },
    nonFinancials: { class4NicsExemptionReason: "diver" },
  };
  const sent = await openSignedInPage(page, "annualSubmission.html", { answers: { [ANNUAL_API]: held } });
  await identify(page);
  await page.locator("#loadBtn").click();
  await page.locator("#saveBtn").click();
  await expect(page.locator("#itsaCheckHeading")).toBeVisible();
  const rows = await page
    .locator("#checkPage tbody tr")
    .evaluateAll((all) =>
      all.map((row) => [row.querySelector("td").firstChild.textContent, row.querySelector("td:last-child").textContent]),
    );
  expect(rows).toEqual([
    ["A claim", "£100.00"],
    ["A claim", "£20.00"],
    ["HMRC's own figure", "£5.00"],
    ["A claim", "£45.00"],
    ["A claim", "Diver"],
  ]);
  await fileFromCheckPage(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].body).toMatchObject(held);
});

test("the result of an adjustment calls each figure a change, and says what cancels it", async ({ page }) => {
  await openSignedInPage(page, "adjustments.html", { answers: { ...ALWAYS, [ADJUST_API]: {} } });
  await fillAdjustments(page);
  await expect(page.locator("#adjustmentEnds")).toContainText("cancels the adjustment");
  await page.locator("#submitAdjustmentBtn").click();
  await fileFromCheckPage(page);
  const result = page.locator("#adjustmentResults .filing-result");
  await expect(result).toContainText("Accountancy, legal and other professional fees, change");
  await expect(result).toContainText("cancels the adjustment");
});

test("“Nothing to adjust” asks the person to confirm HMRC's summary, with no records", async ({ page }) => {
  const sent = await openSignedInPage(page, "adjustments.html", { answers: { ...ALWAYS, [ADJUST_API]: {} } });
  await fillAdjustments(page);
  await page.locator("#zeroAdjustmentsBtn").click();
  await expect(page.locator("#checkPage")).toContainText("HMRC's summary matches my records, and I want to confirm it with no adjustment.");
  await expect(page.locator("#checkPage table")).toHaveCount(0);
  await expect(page.locator("#checkPage .vat-source")).toHaveCount(0);
  await fileFromCheckPage(page);
  await expect(page.locator("#adjustmentResults .filing-result")).toBeVisible();
  expect(writesTo(sent, ADJUST_API)[0].body.zeroAdjustments).toBe(true);
});
