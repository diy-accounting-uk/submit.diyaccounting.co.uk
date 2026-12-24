// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyAdjustments.browser.test.js
// Browser tests for the ITSA UK property year-end adjustments (BSAS) page's retrieveSummary

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { fillFromLandlordBook, landlordBook, loadBook, openSignedInPage } from "./ukPropertyBooks.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  serveMoneyInput,
  serveFormErrors,
  serveCarriedIdentifiers,
  serveHmrcFieldTableAssets,
  serveSiteStyles,
  screenshotPath,
  expectCleanFigures,
  serveItsaPageScripts,
  serveUkPropertyRecordsFields,
} from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

test.describe("ITSA UK Property Adjustments - retrieveSummary", () => {
  let htmlContent;

  test.beforeAll(async () => {
    htmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/ukPropertyAdjustments.html"), "utf-8");
  });

  async function loadPage(page) {
    const modifiedHtml = htmlContent.replace("<head>", '<head><base href="http://localhost:3000/hmrc/itsa/">').replace(
      "<body>",
      `<body><script>
window.showStatus = window.showStatus || function(){};
window.hideStatus = window.hideStatus || function(){};
window.showLoading = window.showLoading || function(){};
window.hideLoading = window.hideLoading || function(){};
window.generateRandomState = window.generateRandomState || function(){ return "test-state"; };
window.getGovClientHeaders = window.getGovClientHeaders || function(){ return Promise.resolve({}); };
</script>`,
    );

    // Served through a real navigation (not page.setContent) so the document gets a committed
    // http://localhost:3000 origin - session storage throws a SecurityError on a document that
    // was never actually navigated to.
    await page.route("**/hmrc/itsa/ukPropertyAdjustments.html", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: modifiedHtml });
    });
    await page.route("**/*.js", async (route) => {
      const request = route.request();
      if (request.resourceType() === "script") {
        await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      } else {
        await route.continue();
      }
    });
    await serveItsaPageScripts(page);
    await serveUkPropertyRecordsFields(page);
    await serveHmrcFieldTableAssets(page);
    await serveMoneyInput(page);
    await serveFormErrors(page);
    await serveCarriedIdentifiers(page);

    await page.goto("http://localhost:3000/hmrc/itsa/ukPropertyAdjustments.html", { waitUntil: "domcontentloaded" });
    await delay(200);
  }

  test("retrieveSummary sends a canned success scenario for a synthetic run with no explicit test scenario", async ({ page }) => {
    await loadPage(page);

    const receivedScenario = await page.evaluate(async () => {
      sessionStorage.setItem("hmrcAccount", "synthetic");
      let receivedScenario;
      window.getBsasUkProperty = async (
        nino,
        calculationId,
        taxYear,
        hmrcGrantId,
        govClientHeaders,
        runFraudPreventionHeaderValidation,
        testScenario,
      ) => {
        receivedScenario = testScenario;
        return { adjustableSummaryCalculation: { netProfit: 6000 } };
      };
      await window.retrieveSummary("AB123456C", "calc-id", "2024-25", "token", null);
      return receivedScenario;
    });

    expect(receivedScenario).toBe("UK_PROPERTY_PROFIT");
  });

  test("retrieveSummary sends no test scenario for a live run with no explicit test scenario", async ({ page }) => {
    await loadPage(page);

    const receivedScenario = await page.evaluate(async () => {
      let receivedScenario = "unset";
      window.getBsasUkProperty = async (
        nino,
        calculationId,
        taxYear,
        hmrcGrantId,
        govClientHeaders,
        runFraudPreventionHeaderValidation,
        testScenario,
      ) => {
        receivedScenario = testScenario;
        return { adjustableSummaryCalculation: { netProfit: 6000 } };
      };
      await window.retrieveSummary("AB123456C", "calc-id", "2024-25", "token", null);
      return receivedScenario;
    });

    expect(receivedScenario).toBeNull();
  });

  test("retrieveSummary passes an explicit test scenario through unchanged", async ({ page }) => {
    await loadPage(page);

    const receivedScenario = await page.evaluate(async () => {
      sessionStorage.setItem("hmrcAccount", "synthetic");
      let receivedScenario;
      window.getBsasUkProperty = async (
        nino,
        calculationId,
        taxYear,
        hmrcGrantId,
        govClientHeaders,
        runFraudPreventionHeaderValidation,
        testScenario,
      ) => {
        receivedScenario = testScenario;
        return { adjustableSummaryCalculation: { netProfit: 6000 } };
      };
      await window.retrieveSummary("AB123456C", "calc-id", "2024-25", "token", "STATEFUL");
      return receivedScenario;
    });

    expect(receivedScenario).toBe("STATEFUL");
  });

  test("shows the year-end summary as named, defined rows with formatted amounts and no raw keys", async ({ page }) => {
    await serveSiteStyles(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadPage(page);
    await page.evaluate(() => {
      document.getElementById("triggerForm").style.display = "none";
      document.getElementById("summaryContainer").style.display = "block";
      window.displaySummary({
        adjustableSummaryCalculation: {
          totalIncome: 8430.43,
          income: { totalRentsReceived: 8000.43, otherPropertyIncome: 430 },
          totalDeductions: 1000,
          deductions: { costOfReplacingDomesticItems: 1000 },
          netProfit: 5430.43,
        },
      });
    });

    const table = page.locator("#summaryDetails table.field-table");
    const row = (field) => table.locator(`tr[data-hmrc-field="${field}"]`);
    await expect(row("income.totalRentsReceived").locator(".field-name")).toHaveText("Total rents received");
    await expect(row("income.totalRentsReceived").locator("td.field-amount")).toHaveText("£8,000.43");
    await expect(row("deductions.costOfReplacingDomesticItems").locator("td.field-amount")).toHaveText("£1,000.00");
    await expect(row("netProfit")).toHaveClass(/field-row-total/);
    await expect(row("netProfit").locator("td.field-amount")).toHaveText("£5,430.43");
    await expect(table.locator("tbody tr")).toHaveCount(6);
    expectCleanFigures(expect, await page.locator("#summaryContainer").innerText());
    await expect(page.locator("#adjustTotalRentsReceived")).toHaveAttribute("data-hmrc-field", "income.totalRentsReceived");

    await page.locator("#summaryContainer").screenshot({ path: screenshotPath("ukPropertyAdjustments") });
  });
});

test.describe("UK property adjustments from the journals of a DIYA-GL book", () => {
  const TRIGGER = "/api/v1/hmrc/itsa/bsas/trigger";
  const SUMMARY = "/api/v1/hmrc/itsa/bsas/uk-property";
  const ADJUST = "/api/v1/hmrc/itsa/bsas/uk-property/adjust";
  const JOURNALS = [
    { field: "income.periodAmount", amount: 100.5, side: "C" },
    { field: "expenses.repairsAndMaintenance", amount: 25, side: "D" },
    { field: "expenses.professionalFees", amount: 40, side: "C" },
    { field: "expenses.travelCosts", amount: 7, side: "D", day: "2025-04-06" },
    { field: "expenses.other", amount: 9, side: "D", reference: "OB-1" },
  ];

  async function openSummary(page, startYear = 2024) {
    const sent = await openSignedInPage(page, "ukPropertyAdjustments.html", {
      answers: {
        [TRIGGER]: { calculationId: "717f3a7a-db8e-11e9-8a34-2a2ae2dbcce4" },
        [SUMMARY]: {
          adjustableSummaryCalculation: {
            income: { totalRentsReceived: 5000 },
            expenses: { repairsAndMaintenance: 250 },
            netProfit: 6000,
          },
        },
        [ADJUST]: { correlationId: "corr-uk-1" },
      },
    });
    await page.locator("#nino").fill("QQ123456C");
    await page.locator("#businessId").fill("XPIS12345678901");
    await page.locator("#taxYear").selectOption(`${startYear}-${(startYear + 1) % 100}`);
    await page.locator("#accountingPeriodStartDate").fill(`${startYear}-04-06`);
    await page.locator("#accountingPeriodEndDate").fill(`${startYear + 1}-04-05`);
    await page.locator("#triggerBtn").click();
    await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 20_000 });
    return sent;
  }

  test("sends the period's journals under HMRC's names, a credit to an expense as a reduction", async ({ page }) => {
    const sent = await openSummary(page);
    // The year's own postings are in the quarterly figures, so they make no adjustment.
    await fillFromLandlordBook(page, { figures: { "income.periodAmount": 5000 }, journals: JOURNALS, day: "2025-04-05" });

    await expect(page.locator("#adjustTotalRentsReceived")).toHaveValue("100.50");
    await expect(page.locator("#adjustProfessionalFees")).toHaveValue("-40");
    await expect(page.locator("#adjustTravelCosts")).toHaveValue("");
    await expect(page.locator("#adjustTravelCosts")).toBeHidden();
    await expect(page.locator("#adjustTotalRentsReceived")).not.toBeEditable();
    await page.locator("#adjustTotalRentsReceived").focus();
    await page.keyboard.type("9");
    await expect(page.locator("#adjustTotalRentsReceived")).toHaveValue("100.50");
    await page.locator("#summaryContainer").screenshot({ path: screenshotPath("ukPropertyAdjustments-from-journals") });

    await page.locator("#submitAdjustmentBtn").click();
    const adjustments = () => sent.filter(({ path: apiPath }) => apiPath === ADJUST);
    await expect.poll(() => adjustments().length).toBe(1);
    expect(adjustments()[0].body.income).toEqual({ totalRentsReceived: 100.5 });
    expect(adjustments()[0].body.expenses).toEqual({ repairsAndMaintenance: 25, professionalFees: -40 });

    const panel = page.locator("#adjustmentResults .filing-result");
    await expect(panel.locator("h3")).toHaveText("Adjustment submitted");
    await expect(panel).toContainText("FiledUK property year-end summary, adjusted");
    await expect(panel).toContainText("Total rents received, change£100.50");
    await expect(panel).toContainText("Repairs and maintenance, change£25.00");
    await expect(panel).toContainText("HMRC referencecorr-uk-1");
    await expect(page.locator("#adjustmentResults")).not.toContainText("HMRC has accepted the adjustment");
  });

  for (const { kind, field, side, id, change, sum } of [
    {
      kind: "a credit to income",
      field: "income.periodAmount",
      side: "C",
      id: "adjustTotalRentsReceived",
      change: 50,
      sum: "£5,000.00, change +£50.00, new figure £5,050.00",
    },
    {
      kind: "a debit to income",
      field: "income.periodAmount",
      side: "D",
      id: "adjustTotalRentsReceived",
      change: -50,
      sum: "£5,000.00, change -£50.00, new figure £4,950.00",
    },
    {
      kind: "a debit to an expense",
      field: "expenses.repairsAndMaintenance",
      side: "D",
      id: "adjustRepairsAndMaintenance",
      change: 50,
      sum: "£250.00, change +£50.00, new figure £300.00",
    },
    {
      kind: "a credit to an expense",
      field: "expenses.repairsAndMaintenance",
      side: "C",
      id: "adjustRepairsAndMaintenance",
      change: -50,
      sum: "£250.00, change -£50.00, new figure £200.00",
    },
    {
      kind: "a debit to an expense HMRC has no figure for",
      field: "expenses.travelCosts",
      side: "D",
      id: "adjustTravelCosts",
      change: 50,
      sum: "£0.00, change +£50.00, new figure £50.00",
    },
  ]) {
    test(`${kind} is the change of ${change}, shown with HMRC's figure and their sum, and sent as the change`, async ({ page }) => {
      const sent = await openSummary(page);
      await fillFromLandlordBook(page, { journals: [{ field, amount: 50, side }], day: "2025-04-05" });
      await expect(page.locator(`#${id}`)).toHaveValue(String(change));
      await expect(page.locator(`#${id}-sum`)).toHaveText(`HMRC's figure ${sum}`);

      await page.locator("#submitAdjustmentBtn").click();
      await expect.poll(() => sent.filter(({ path: apiPath }) => apiPath === ADJUST).length).toBe(1);
      const { income, expenses } = sent.at(-1).body;
      expect(Object.values({ ...income, ...expenses })).toEqual([change]);
    });
  }

  test("a book with no journal in the period fills nothing, and no adjustment is sent without a fill", async ({ page }) => {
    const sent = await openSummary(page);
    await loadBook(page, landlordBook({ figures: { "income.periodAmount": 5000 }, day: "2025-04-05" }));
    await expect(page.locator("#booksImportStatus")).toContainText("has no journal dated");

    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator(".error-summary")).toContainText("choose your DIYA-GL book");
    expect(sent.filter(({ path: apiPath }) => apiPath === ADJUST)).toEqual([]);
  });

  test("from 2026-27 the residential finance costs are left out and named, and the other journals are sent", async ({ page }) => {
    const sent = await openSummary(page, 2026);
    const residential = { field: "expenses.residentialFinancialCost", amount: 30, side: "D" };
    await loadBook(page, landlordBook({ journals: [residential], day: "2027-04-05" }));
    await expect(page.locator("#booksImportStatus")).toContainText(
      "takes no adjustment to these fields, which have journals too: expenses.residentialFinancialCost. Nothing filled.",
    );

    await fillFromLandlordBook(page, { journals: [residential, JOURNALS[1]], day: "2027-04-05" });
    await expect(page.locator("#booksImportStatus")).toContainText("takes no adjustment to these fields");
    await expect(page.locator("#adjustResidentialFinancialCost")).toHaveValue("");
    await page.locator("#submitAdjustmentBtn").click();
    await expect.poll(() => sent.filter(({ path: apiPath }) => apiPath === ADJUST).length).toBe(1);
    expect(sent.at(-1).body.expenses).toEqual({ repairsAndMaintenance: 25 });
  });

  test("Nothing to adjust needs no fill", async ({ page }) => {
    const sent = await openSummary(page);
    await page.locator("#zeroAdjustmentsBtn").click();
    await expect.poll(() => sent.filter(({ path: apiPath }) => apiPath === ADJUST).length).toBe(1);
    expect(sent.at(-1).body.zeroAdjustments).toBe(true);
  });
});
