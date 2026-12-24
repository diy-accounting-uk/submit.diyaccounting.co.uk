// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/refusedCompanyTaxReturn.browser.test.js
// A Company Tax Return that HMRC refused, on the receipts page and on its own page, as a reader sees both: the real
// pages in English and in Welsh, at three widths and in both colour schemes.

import { test, expect } from "@playwright/test";
import { serveRealSite } from "./companyTaxReturnForm.js";

const CORRELATION_ID = "46DCD4CC7E194088B99857931C185829";
const REFUSED = {
  correlationId: CORRELATION_ID,
  status: "rejected",
  submittedAt: "2026-11-25T10:00:00.000Z",
  answeredAt: "2026-11-25T10:44:00.000Z",
  companyName: "EXAMPLE TRADING LIMITED",
  companyNumber: "00000003",
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  clientId: null,
  errors: [{ number: "3001", text: "Your submission failed due to business validation errors. Please see below for details." }],
  businessErrors: [
    { number: "9043", text: "For V3 submissions - Check that Box 435 agrees with the result of the computation of marginal relief." },
  ],
};
const ACCEPTED = {
  name: "2026-11-26T09:00:00.000Z-9B1F4C6D8A104A399A552F1F4C6D8A10.json",
  timestamp: "2026-11-26T09:00:00.000Z",
  formBundleNumber: "9B1F4C6D8A104A399A552F1F4C6D8A10",
  kind: "company-tax-return",
  receiptKind: "ct-return",
  companyNumber: "00000003",
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
};

const WORDS = {
  en: {
    tag: "Rejected by HMRC",
    reason: "Error 9043:",
    sendAgain: "Correct it and send it again.",
    accepted: "so do not send this one again.",
    until: "until 25 December 2026",
  },
  cy: {
    tag: "Gwrthodwyd gan CThEF",
    reason: "Gwall 9043:",
    sendAgain: "Cywirwch hi a’i hanfon eto.",
    accepted: "felly peidiwch ag anfon yr un hon eto.",
    until: "tan 25 Rhagfyr 2026",
  },
};

async function fitsAndPasses(page, scope, picture) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const violations = await page.evaluate(async (selector) => {
    const results = await window.axe.run(document.querySelector(selector), {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`);
  }, scope);
  await page.screenshot({ path: `target/screenshots/refused-return/${picture}.png`, fullPage: true });
  expect(violations).toEqual([]);
  const cut = await page.locator(scope).evaluate((box) => {
    const right = Math.min(box.getBoundingClientRect().right, document.documentElement.clientWidth);
    return [...box.querySelectorAll("*")]
      .filter((node) => node.getClientRects().length && node.getBoundingClientRect().right > right + 1)
      .map((node) => node.textContent);
  });
  expect(cut).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const language of ["en", "cy"])
  for (const colorScheme of ["light", "dark"])
    for (const width of [1440, 390, 320])
      test(`a refused return reads whole on both pages at ${width} px in ${colorScheme}, ${language}`, async ({ page }) => {
        const words = WORDS[language];
        const site = `http://localhost:3000/${language === "cy" ? "cy/" : ""}`;
        const picture = (name) => `${name}-${language}-${colorScheme}-${width}`;
        let receipts = [];
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await serveRealSite(page);
        await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
        await page.route("**/api/v1/hmrc/receipt**", (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ receipts, filingsInProgress: [], companyTaxReturnsInProgress: [REFUSED] }),
          }),
        );

        await page.goto(`${site}hmrc/receipt/receipts.html`, { waitUntil: "domcontentloaded" });
        const row = page.locator("#receiptsTable tbody tr");
        await expect(row).toContainText(words.tag);
        await expect(row).toContainText(words.reason);
        await fitsAndPasses(page, "#receiptsTable tbody", picture("receipts"));

        const filing = `${site}companies-house/filings.html?filing=${CORRELATION_ID}&kind=ct600`;
        await page.goto(filing, { waitUntil: "domcontentloaded" });
        const panel = page.locator("#filingStatus");
        await expect(panel).toContainText(words.sendAgain);
        await expect(panel).toContainText(words.reason);
        await expect(panel).toContainText(words.until);
        await fitsAndPasses(page, "#filingStatus", picture("filing"));

        receipts = [ACCEPTED];
        await page.goto(filing, { waitUntil: "domcontentloaded" });
        await expect(panel).toContainText(words.accepted);
        await expect(panel).not.toContainText(words.sendAgain);
        await fitsAndPasses(page, "#filingStatus", picture("filing-accepted-since"));
      });
