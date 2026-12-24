// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyAdjustments.browser.test.js
// The foreign property year-end page: the trigger, the summary for each country or property, and
// the adjustment request. The HMRC calls are stubbed; the page, its field tables and its styles
// are the real ones.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  serveCarriedIdentifiers,
  serveFormErrors,
  serveHmrcFieldTableAssets,
  serveItsaPageScripts,
  serveMoneyInput,
  serveSiteStyles,
} from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/foreign-property-adjustments");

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

const STUBS = `
window.__sent = [];
window.__summary = null;
window.__obligations = [];
window.__status = [];
window.showStatus = function(message, type){ window.__status.push({ message: message, type: type }); };
window.hideStatus = function(){}; window.showLoading = function(){}; window.hideLoading = function(){};
window.__writes = [];
window.fileWithHmrc = function(words, send){
  window.__writes.push(Object.assign({}, words));
  return send().catch(function(error){
    window.__writes[window.__writes.length - 1].failed = true;
    var panel = document.createElement("div");
    panel.id = "failureDetail";
    document.body.append(panel);
    throw error;
  });
};
window.generateRandomState = function(){ return "s"; };
window.getGovClientHeaders = function(){ return Promise.resolve({}); };
window.resolveSyntheticTestScenario = function(explicit, account, fallback){ return explicit || (account === "synthetic" ? fallback : null); };
window.getObligations = function(nino, token, headers, fpv, scenario, query){
  window.__sent.push({ call: "obligations", query: query });
  return Promise.resolve({ obligations: window.__obligations });
};
window.triggerBsas = function(details){
  window.__sent.push({ call: "trigger", details: details });
  return Promise.resolve({ calculationId: "c1" });
};
window.getBsasForeignProperty = function(nino, calculationId, taxYear, token, headers, fpv, scenario){
  window.__sent.push({ call: "retrieve", calculationId: calculationId, taxYear: taxYear, scenario: scenario });
  return Promise.resolve(window.__summary);
};
window.adjustBsasForeignProperty = function(details){
  window.__sent.push({ call: "adjust", details: details });
  return Promise.resolve({ correlationId: "corr-adjust-1" });
};
`;

async function openPage(page, { summary, obligations = [], synthetic = false, welsh = false }) {
  const pagePath = `${welsh ? "cy/" : ""}hmrc/itsa/foreignPropertyAdjustments.html`;
  const url = `http://localhost:3000/${pagePath}`;
  await page.addInitScript(
    ({ synthetic }) => {
      sessionStorage.setItem("hmrcGrantId", "token");
      window.hmrcScopeCheck = {
        isTokenSufficient: async () => true,
        storedGrantId: () => sessionStorage.getItem("hmrcGrantId"),
        clearHmrcToken: () => sessionStorage.removeItem("hmrcGrantId"),
      };
      if (synthetic) sessionStorage.setItem("hmrcAccount", "synthetic");
    },
    { synthetic },
  );
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await serveCarriedIdentifiers(page);
  await serveItsaPageScripts(page);
  await serveHmrcFieldTableAssets(page);
  await serveMoneyInput(page);
  await serveFormErrors(page);
  await serveSiteStyles(page);
  for (const file of welsh ? ["lib/welsh-text.js", "widgets/page-chrome.js"] : []) {
    const body = fs.readFileSync(path.join(process.cwd(), "web/public", file), "utf-8");
    await page.route(`**/${file}`, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body }));
  }
  const html = fs
    .readFileSync(path.join(process.cwd(), "web/public", pagePath), "utf-8")
    .replace("<head>", `<head><base href="${new URL(".", url)}">`)
    .replace(
      "<body>",
      `<body><script>${STUBS}\nwindow.__summary = ${JSON.stringify(summary)}; window.__obligations = ${JSON.stringify(obligations)};</script>`,
    );
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "load" });
}

async function trigger(page, taxYear) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#accountingPeriodStartDate").fill(`${taxYear.slice(0, 4)}-04-06`);
  await page.locator("#accountingPeriodEndDate").fill(`${Number(taxYear.slice(0, 4)) + 1}-04-05`);
  await page.locator("#triggerBtn").click();
  await expect(page.locator("#summaryContainer")).toBeVisible();
}

const sentCalls = (page, call) => page.evaluate((name) => window.__sent.filter((sent) => sent.call === name), call);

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

test.describe("foreign property year-end adjustments", () => {
  test("triggers a foreign-property summary and shows the figures for each country", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY, synthetic: true });
    await trigger(page, "2025-26");

    const [{ details }] = await sentCalls(page, "trigger");
    expect(details).toEqual({
      nino: "QQ123456C",
      businessId: "XAIS12345678910",
      accountingPeriodStartDate: "2025-04-06",
      accountingPeriodEndDate: "2026-04-05",
      typeOfBusiness: "foreign-property",
    });
    expect((await sentCalls(page, "retrieve"))[0].scenario).toBe("FOREIGN_PROPERTY_PROFIT");
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["France", "Spain"]);
    await expect(page.locator("#summary-entry-1 [data-hmrc-field='income.totalRentsReceived'] .field-amount")).toHaveText("£9,000.00");
    await expect(page.locator("#summary-entry-2 [data-hmrc-field='expenses.consolidatedExpenses']")).toBeVisible();
    await expect(page.locator("#summary-entry-2 [data-hmrc-field='expenses.repairsAndMaintenance']")).toHaveCount(0);
    expect(await page.locator("#summaryContainer").innerText()).not.toMatch(/NaN|undefined/);
    await shoot(page, "adjustments-summary");
  });

  test("sends each change under its country code, and shows HMRC's figure with the change added", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await expect(page.locator("#summaryContainer")).toContainText("if HMRC has £250 and it should be £200, enter -50");
    await expect(page.locator("#adjust-1-totalRentsReceived-money-hint")).toHaveText(
      "The change: for example, 50 to add £50 or -50 to take £50 off.",
    );
    await page.locator("#adjust-1-totalRentsReceived").fill("-500");
    await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));
    await page.locator("#adjust-1-repairsAndMaintenance").fill("-49.5");
    await page.locator("#adjust-2-expenses").evaluate((node) => (node.open = true));
    await page.locator("#adjust-2-consolidatedExpenses").fill("20");
    await shoot(page, "adjustments-form");
    await page.locator("#submitAdjustmentBtn").click();

    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details).toEqual({
      nino: "QQ123456C",
      calculationId: "c1",
      taxYear: "2025-26",
      zeroAdjustments: false,
      foreignProperty: [
        { countryCode: "FRA", income: { totalRentsReceived: -500 }, expenses: { repairsAndMaintenance: -49.5 } },
        { countryCode: "ESP", expenses: { consolidatedExpenses: 20 } },
      ],
    });
    await expect(page.locator("#adjustmentResults")).toBeVisible();
    const panel = page.locator("#adjustmentResults .filing-result");
    await expect(panel.locator("h3")).toHaveText("Adjustment submitted");
    await expect(panel).toContainText("FiledForeign property year-end summary, adjusted");
    await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
    await expect(panel).toContainText("HMRC calculation IDc1");
    await expect(panel).toContainText("HMRC referencecorr-adjust-1");
    const figures = page.locator("#adjustedFigures tbody tr");
    await expect(figures).toHaveCount(3);
    await expect(figures.nth(0).locator("td")).toHaveText(["France: Total rents received", "£9,000.00", "-£500.00", "£8,500.00"]);
    await expect(figures.nth(1).locator("td")).toHaveText(["France: Repairs and maintenance", "£500.00", "-£49.50", "£450.50"]);
    await expect(figures.nth(2).locator("td")).toHaveText(["Spain: Expenses as one total", "£300.00", "£20.00", "£320.00"]);
    const totals = page.locator("#adjustedTotals tbody tr");
    await expect(totals.nth(0)).toContainText("£12,000.00");
    await expect(totals.nth(0)).toContainText("£11,500.00");
    await expect(totals.nth(1)).toContainText("£1,270.50");
    await expect(totals.nth(2)).toContainText("£10,229.50");
    expect(await page.locator("#adjustmentResults").innerText()).not.toMatch(/NaN|undefined/);
    await shoot(page, "adjustments-result");
    expect(await page.evaluate(() => window.__writes.map((write) => write.sending))).toEqual([
      "Asking HMRC for the year-end summary...",
      "Sending the adjustment to HMRC...",
    ]);
  });

  test("ends a country's fields with their SA106 boxes in brackets, and links HMRC's SA106 notes", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));

    await expect(page.locator('label[for="adjust-1-totalRentsReceived"]')).toHaveText("Total rents received (SA106 box 14)");
    await expect(page.locator('label[for="adjust-1-consolidatedExpenses"]')).toHaveText("Expenses as one total (SA106 box 17)");
    await expect(page.locator("#adjust-1-travelCosts-hint")).toHaveText("Counts towards the total in box 17. Foreign (SA106) notes.");
    await shoot(page, "adjustments-sa106-fields");
  });

  test("an adjustment HMRC refuses is told in the failure panel, not in a message of the page's own", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.evaluate(() => {
      window.adjustBsasForeignProperty = () => Promise.reject(Object.assign(new Error("HMRC rejected the request"), { status: 422 }));
    });
    await page.locator("#adjust-1-totalRentsReceived").fill("8500");
    await page.locator("#submitAdjustmentBtn").click();

    await expect.poll(() => page.evaluate(() => window.__writes.map((write) => Boolean(write.failed)))).toEqual([false, true]);
    expect(await page.evaluate(() => window.__status.filter((status) => status.type === "error"))).toEqual([]);
    await expect(page.locator("#adjust-1-totalRentsReceived")).toHaveValue("8500");
  });

  test("sends zero adjustments alone", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#zeroAdjustmentsBtn").click();

    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details).toEqual({ nino: "QQ123456C", calculationId: "c1", taxYear: "2025-26", zeroAdjustments: true });
    await expect(page.locator("#adjustmentResults")).toContainText("No figure changed");
    await expect(page.locator("#adjustmentResults .filing-result")).toContainText(
      "FiledForeign property year-end summary, confirmed with no adjustments",
    );
    await expect(page.locator("#adjustedTotals tbody tr").nth(2)).toContainText("£10,700.00");
  });

  test("refuses an entry with one total and itemised expenses together, and an empty adjustment", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText("Enter at least one adjustment, or choose Nothing to adjust");

    await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));
    await page.locator("#adjust-1-travelCosts").fill("10");
    await page.locator("#adjust-1-consolidatedExpenses").fill("20");
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText(
      "France: enter either the total expenses or the itemised expenses, not both",
    );
    expect((await sentCalls(page, "adjust")).length).toBe(0);
  });

  test("sends an adjustment of the residential finance costs beside one of the total", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));
    await expect(page.locator("#adjust-1-expenses")).toContainText("Residential property finance costs can go with either.");
    await page.locator("#adjust-1-residentialFinancialCost").fill("10");
    await page.locator("#adjust-1-consolidatedExpenses").fill("20");
    await page.locator("#submitAdjustmentBtn").click();
    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details.foreignProperty).toEqual([{ countryCode: "FRA", expenses: { residentialFinancialCost: 10, consolidatedExpenses: 20 } }]);
    await expect(page.locator("#adjustedTotals tbody tr").nth(1).locator("td")).toHaveText(["Total expenses", "£1,300.00", "£1,320.00"]);
  });

  test("shows under each box what HMRC has and what the change makes of it, before the adjustment is sent", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    const sum = page.locator("#adjust-1-totalRentsReceived-sum");
    await expect(sum).toHaveText("HMRC has £9,000.00.");
    await page.locator("#adjust-1-totalRentsReceived").fill("8500");
    await expect(sum).toHaveText("HMRC has £9,000.00. After your change: £17,500.00.");
    await page.locator("#adjust-1-totalRentsReceived").fill("-500");
    await expect(sum).toHaveText("HMRC has £9,000.00. After your change: £8,500.00.");
    await page.locator("#adjust-1-totalRentsReceived").fill("about 500");
    await expect(sum).toHaveText("HMRC has £9,000.00.");
    await expect(page.locator("#adjust-1-totalRentsReceived")).toHaveAttribute("aria-describedby", /adjust-1-totalRentsReceived-sum$/);
    await expect(page.locator("#adjust-1-residentialFinancialCost-sum")).toHaveCount(0);
    expect(await page.evaluate(() => window.__sent.filter((sent) => sent.call === "adjust"))).toEqual([]);
  });

  test("says that HMRC leaves the residential finance costs out, and counts none in the totals", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));
    await expect(page.locator("#adjust-1-residentialFinancialCost-money-hint")).toContainText(
      "HMRC leaves this figure out of the year-end summary, so your totals stay the same.",
    );
    await page.locator("#adjust-1-residentialFinancialCost").fill("10");
    await page.locator("#adjust-1-travelCosts").fill("5");
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#adjustedFigures tbody tr").nth(1).locator("td")).toHaveText([
      "France: Residential property finance costs",
      "£0.00",
      "£10.00",
      "£0.00",
    ]);
    const totals = page.locator("#adjustedTotals tbody tr");
    await expect(totals.nth(1).locator("td")).toHaveText(["Total expenses", "£1,300.00", "£1,305.00"]);
    await expect(totals.nth(2).locator("td")).toHaveText(["Net profit or loss", "£10,700.00", "£10,695.00"]);
  });

  test("offers no adjustment of the residential finance costs from 2026-27, in English and in Welsh", async ({ page }) => {
    for (const welsh of [false, true]) {
      await openPage(page, { summary: PROPERTY_SUMMARY, welsh });
      await trigger(page, "2026-27");
      await expect(page.locator("#adjust-1 legend")).toHaveText(welsh ? "Eiddo FP1 (Ffrainc)" : "Property FP1 (France)");
      await page.locator("#adjust-1-expenses").evaluate((node) => (node.open = true));
      await expect(page.locator("#adjust-1-travelCosts")).toBeVisible();
      await expect(page.locator("#adjust-1-expenses summary")).toHaveText(welsh ? "Treuliau" : "Expenses");
      await expect(page.locator("#adjust-1-consolidatedExpenses")).toBeVisible();
      await expect(page.locator("#adjust-1-residentialFinancialCost")).toHaveCount(0);
      await expect(page.locator("#adjust-1-expenses")).not.toContainText(/Residential|preswyl/);
      await shoot(page, `adjust-property-${welsh ? "cy" : "en"}`);
    }
  });

  test("names each property as the person did", async ({ page }) => {
    await openPage(page, { summary: PROPERTY_SUMMARY });
    await page.evaluate(() => {
      window.getForeignPropertyDetails = () =>
        Promise.resolve({ foreignPropertyDetails: [{ propertyId: "FP1", propertyName: "Lyon apartment", countryCode: "FRA" }] });
    });
    await trigger(page, "2026-27");
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["Lyon apartment (France)"]);
    await expect(page.locator("#adjust-1 legend")).toHaveText("Lyon apartment (France)");
  });

  test("adjusts each property from 2026-27 under its property id", async ({ page }) => {
    await openPage(page, { summary: PROPERTY_SUMMARY });
    await trigger(page, "2026-27");
    await expect(page.locator(".foreign-summary-entry h4")).toHaveText(["Property FP1 (France)"]);
    await page.locator("#adjust-1-otherPropertyIncome").fill("5");
    await page.locator("#submitAdjustmentBtn").click();

    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details.foreignProperty).toEqual([{ propertyId: "FP1", income: { otherPropertyIncome: 5 } }]);
  });

  test("sends furnished holiday lettings in the EEA beside the countries for 2024-25", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2024-25");
    await expect(page.locator("#adjust-fhl legend")).toHaveText("Furnished holiday lettings in the EEA");
    await expect(page.locator("#adjust-fhl-premiumsOfLeaseGrant")).toHaveCount(0);
    await expect(page.locator("#adjust-fhl-residentialFinancialCost")).toHaveCount(0);
    await page.locator("#adjust-1-totalRentsReceived").fill("8500");
    await page.locator("#adjust-fhl-totalRentsReceived").fill("300");
    await page.locator("#adjust-fhl-expenses").evaluate((node) => (node.open = true));
    await page.locator("#adjust-fhl-travelCosts").fill("25");
    await shoot(page, "adjustments-form-fhl");
    await page.locator("#submitAdjustmentBtn").click();

    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details).toEqual({
      nino: "QQ123456C",
      calculationId: "c1",
      taxYear: "2024-25",
      zeroAdjustments: false,
      foreignProperty: [{ countryCode: "FRA", income: { totalRentsReceived: 8500 } }],
      foreignFhlEea: { income: { totalRentsReceived: 300 }, expenses: { travelCosts: 25 } },
    });
  });

  test("sends furnished holiday lettings in the EEA alone, and refuses its total with itemised expenses", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2024-25");
    await page.locator("#adjust-fhl-expenses").evaluate((node) => (node.open = true));
    await page.locator("#adjust-fhl-repairsAndMaintenance").fill("40");
    await page.locator("#adjust-fhl-consolidatedExpenses").fill("50");
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator("#form-error-summary")).toContainText(
      "Furnished holiday lettings in the EEA: enter either the total expenses or the itemised expenses, not both",
    );
    expect((await sentCalls(page, "adjust")).length).toBe(0);

    await page.locator("#adjust-fhl-repairsAndMaintenance").fill("");
    await page.locator("#submitAdjustmentBtn").click();
    await expect.poll(async () => (await sentCalls(page, "adjust")).length).toBe(1);
    const [{ details }] = await sentCalls(page, "adjust");
    expect(details.foreignProperty).toBeUndefined();
    expect(details.foreignFhlEea).toEqual({ expenses: { consolidatedExpenses: 50 } });
  });

  test("shows no furnished holiday lettings section from 2025-26", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY });
    await trigger(page, "2025-26");
    await expect(page.locator("#adjust-fhl")).toHaveCount(0);
  });

  test("does not trigger while a quarterly obligation is open", async ({ page }) => {
    await openPage(page, { summary: COUNTRY_SUMMARY, obligations: [{ status: "open" }] });
    await page.locator("#nino").fill("QQ123456C");
    await page.locator("#businessId").fill("XAIS12345678910");
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#accountingPeriodStartDate").fill("2025-04-06");
    await page.locator("#accountingPeriodEndDate").fill("2026-04-05");
    await page.locator("#triggerBtn").click();

    await expect(page.locator("#obligationsWarning")).toContainText("1 quarterly obligation(s)");
    expect((await sentCalls(page, "obligations"))[0].query.typeOfBusiness).toBe("foreign-property");
    expect((await sentCalls(page, "trigger")).length).toBe(0);
  });

  test("says so when HMRC returns no entry to adjust", async ({ page }) => {
    await openPage(page, { summary: { adjustableSummaryCalculation: { totalIncome: 0 } } });
    await trigger(page, "2025-26");
    await expect(page.locator("#adjustEntries")).toContainText("HMRC returned no country or property to adjust");
  });
});
