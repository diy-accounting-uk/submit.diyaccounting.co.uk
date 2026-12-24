// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyPeriodFields.browser.test.js
// The foreign property period list and view pages: the periods and the running total that HMRC holds.
// The HMRC calls are stubbed; the pages, their form errors and their styles are the real ones.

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

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/foreign-property-period");

const PROPERTIES = [
  { propertyId: "FP1", propertyName: "Lyon apartment", countryCode: "FRA" },
  { propertyId: "FP2", propertyName: "Malaga villa", countryCode: "ESP" },
];

const CUMULATIVE_SUMMARY = {
  toDate: "2025-07-05",
  foreignProperty: [
    {
      countryCode: "FRA",
      income: { rentIncome: { rentAmount: 440.31 }, foreignTaxCreditRelief: true, premiumsOfLeaseGrant: 950.48 },
      expenses: { repairsAndMaintenance: 54.3, travelCosts: 560.99 },
    },
    { countryCode: "ESP", income: { rentIncome: { rentAmount: 300 } }, expenses: { consolidatedExpenses: 800 } },
  ],
};

const DATED_SUMMARY = {
  fromDate: "2024-04-06",
  toDate: "2024-07-05",
  foreignFhlEea: { income: { rentAmount: 200.22 }, expenses: { consolidatedExpenses: 80 } },
  foreignNonFhlProperty: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 90 }, foreignTaxCreditRelief: false }, expenses: {} }],
};

const STUBS = `
window.__sent = [];
window.__status = [];
window.__properties = ${JSON.stringify(PROPERTIES)};
window.__summary = null;
window.showStatus = function(message, type){ window.__status.push({ message: message, type: type }); };
window.hideStatus = function(){}; window.showLoading = function(){}; window.hideLoading = function(){};
window.generateRandomState = function(){ return "s"; };
window.getGovClientHeaders = function(){ return Promise.resolve({}); };
window.resolveSyntheticTestScenario = function(explicit, account, fallback){ return explicit || (account === "synthetic" ? fallback : null); };
window.__writes = [];
window.fileWithHmrc = function(words, send){
  window.__writes.push(Object.assign({}, words));
  return send().catch(function(error){ window.__writes[window.__writes.length - 1].failed = true; throw error; });
};
window.getForeignPropertyDetails = function(nino, businessId, taxYear){
  window.__sent.push({ call: "details", nino: nino, businessId: businessId, taxYear: taxYear });
  return Promise.resolve({ foreignPropertyDetails: window.__properties });
};
window.postForeignPropertyPeriod = function(period){
  window.__sent.push({ call: "post", period: period });
  return Promise.resolve({ submissionId: "2024-04-06_2024-07-05", correlationId: "c-fp-1", receiptId: "2024-07-20T10:00:00.000Z-fp" });
};
window.putForeignPropertyPeriod = function(period){
  window.__sent.push({ call: "put", period: period });
  return Promise.resolve({});
};
window.getForeignPropertyPeriod = function(query, token, headers, fpv, scenario){
  window.__sent.push({ call: "get", query: query, scenario: scenario });
  return window.__summary ? Promise.resolve(window.__summary) : Promise.reject(Object.assign(new Error("not found"), { status: 404 }));
};
window.getPropertyPeriods = function(nino, businessId, taxYear){
  window.__sent.push({ call: "list", nino: nino, businessId: businessId, taxYear: taxYear });
  return Promise.resolve({ periods: [{ submissionId: "2024-04-06_2024-07-05", fromDate: "2024-04-06", toDate: "2024-07-05" }] });
};
`;

async function openPage(page, fileName, { summary = null, synthetic = false } = {}) {
  const url = `http://localhost:3000/hmrc/itsa/${fileName}`;
  await page.addInitScript(
    ({ summary, synthetic }) => {
      sessionStorage.setItem("hmrcGrantId", "token");
      window.hmrcScopeCheck = {
        isTokenSufficient: async () => true,
        storedGrantId: () => sessionStorage.getItem("hmrcGrantId"),
        clearHmrcToken: () => sessionStorage.removeItem("hmrcGrantId"),
      };
      if (synthetic) sessionStorage.setItem("hmrcAccount", "synthetic");
      window.__initialSummary = summary;
    },
    { summary, synthetic },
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
  const html = fs
    .readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa", fileName), "utf-8")
    .replace("<head>", `<head><base href="${new URL(".", url)}">`)
    .replace("<body>", `<body><script>${STUBS}\nwindow.__summary = window.__initialSummary;</script>`);
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "load" });
}

async function chooseTaxYear(page, taxYear) {
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#taxYear").dispatchEvent("input");
}

async function fillIdentity(page, taxYear, extra = {}) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await chooseTaxYear(page, taxYear);
  for (const [id, value] of Object.entries(extra)) await page.locator(`#${id}`).fill(value);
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

const PROPERTY_TOTAL = {
  fromDate: "2026-04-06",
  toDate: "2026-07-05",
  foreignProperty: [
    { propertyId: "FP1", income: { rentIncome: { rentAmount: 900 } }, expenses: { repairsAndMaintenance: 80 } },
    { propertyId: "FP2", income: { rentIncome: { rentAmount: 640 } }, expenses: { repairsAndMaintenance: 30 } },
  ],
};

test.describe("foreign property period list", () => {
  test("lists the dated periods and remembers the chosen one", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriods.html");
    await fillIdentity(page, "2024-25");
    await page.locator("#retrieveBtn").click();
    const rows = page.locator("#periodsTable tbody tr");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("2024-04-06_2024-07-05");
    await rows.first().getByRole("button", { name: "Use this period" }).click();
    await expect(page.locator("#periodNextSteps")).toBeVisible();
    await expect(page.locator("#periodNextSteps a")).toHaveText(["View the chosen period", "Amend the chosen period"]);
    await shoot(page, "periods-dated");
  });

  test("shows the current total for each country in a cumulative year", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriods.html", { summary: CUMULATIVE_SUMMARY, synthetic: true });
    await fillIdentity(page, "2025-26");
    await expect(page.locator("#retrieveBtn")).toHaveText("Show current total");
    await page.locator("#retrieveBtn").click();
    const rows = page.locator("#periodsTable tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("France");
    await expect(rows.nth(0)).toContainText("440.31");
    await expect(rows.nth(0)).toContainText("615.29");
    await expect(rows.nth(1)).toContainText("Spain");
    await expect(rows.nth(1)).toContainText("800.00");
    await shoot(page, "periods-cumulative");
  });

  test("names each property as the person did in the current total of 2026-27, and by its id when HMRC gives no names", async ({
    page,
  }) => {
    await openPage(page, "foreignPropertyPeriods.html", { summary: PROPERTY_TOTAL });
    await fillIdentity(page, "2026-27");
    await page.locator("#retrieveBtn").click();
    const names = page.locator("#periodsTable tbody tr td:first-child");
    await expect(names).toHaveText(["Lyon apartment (France)", "Malaga villa (Spain)"]);
    await page.evaluate(() => {
      window.getForeignPropertyDetails = () => Promise.reject(new Error("HMRC is not available"));
    });
    await page.locator("#toggleSearchCriteriaBtn").evaluate((button) => button.click());
    await page.locator("#retrieveBtn").click();
    await expect(names).toHaveText(["Property FP1", "Property FP2"]);
  });

  test("says HMRC has no total when it holds none", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriods.html");
    await fillIdentity(page, "2025-26");
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#periodsTable")).toContainText("HMRC has no total on file yet for this tax year.");
  });
});

test.describe("foreign property period view", () => {
  test("shows one table for each entry of a cumulative total", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriodView.html", { summary: CUMULATIVE_SUMMARY, synthetic: true });
    await fillIdentity(page, "2025-26");
    await expect(page.locator("#submissionIdGroup")).toBeHidden();
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#periodViewResults")).toBeVisible();
    const text = await page.locator("#periodDetails").innerText();
    expect(text).toContain("France: income");
    expect(text).toContain("Spain: expenses");
    await expect(page.locator("#period-1-income-rentIncome-rentAmount")).toHaveText("440.31");
    await expect(page.locator("#period-1-income-foreignTaxCreditRelief")).toHaveText("Yes");
    await expect(page.locator("#period-2-expenses-consolidatedExpenses")).toHaveText("800.00");
    expect(text).not.toMatch(/undefined|NaN|null|\[object/);
    await shoot(page, "view-cumulative");
  });

  test("heads each table of 2026-27 with the name of the property", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriodView.html", { summary: PROPERTY_TOTAL });
    await fillIdentity(page, "2026-27");
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#periodDetails")).toContainText("Lyon apartment (France): income");
    await expect(page.locator("#periodDetails")).toContainText("Malaga villa (Spain): expenses");
  });

  test("keeps the words and the figures of a statement whole on a 320 pixel screen", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriodView.html", { summary: CUMULATIVE_SUMMARY, synthetic: true });
    await page.setViewportSize({ width: 320, height: 900 });
    await fillIdentity(page, "2025-26");
    await page.locator("#retrieveBtn").click();
    const table = page.locator("#periodDetails table.statement").first();
    await expect(table).toBeVisible();
    const fits = await table.evaluate((node) => {
      node.querySelector("th.figure").textContent = "6 Ebrill 2025 hyd at 5 Gorffennaf 2025";
      const label = node.querySelector("tbody td.label");
      label.textContent = "Atgyweiriadau";
      const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
      const text = document.createRange();
      text.selectNodeContents(label);
      return {
        lines: Math.round(text.getBoundingClientRect().height / lineHeight),
        over: node.scrollWidth - node.parentElement.clientWidth,
      };
    });
    expect(fits.lines).toBe(1);
    expect(fits.over).toBeLessThanOrEqual(0);
  });

  test("shows the FHL section and the countries of a dated period", async ({ page }) => {
    await openPage(page, "foreignPropertyPeriodView.html", { summary: DATED_SUMMARY });
    await fillIdentity(page, "2024-25", { submissionId: "2024-04-06_2024-07-05" });
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#periodViewResults")).toBeVisible();
    await expect(page.locator("#periodDetails")).toContainText("Furnished holiday lettings in the EEA: income");
    await expect(page.locator("#period-fhl-income-rentAmount")).toHaveText("200.22");
    await expect(page.locator("#period-fhl-expenses-consolidatedExpenses")).toHaveText("80.00");
    await expect(page.locator("#period-1-income-rentIncome-rentAmount")).toHaveText("90.00");
    await expect(page.locator(".customer-copy-header")).toContainText("2024-04-06_2024-07-05");
  });
});
