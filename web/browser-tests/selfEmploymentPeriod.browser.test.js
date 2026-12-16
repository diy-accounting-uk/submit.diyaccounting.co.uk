// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/selfEmploymentPeriod.browser.test.js
// Browser tests for the ITSA self-employment quarterly update page

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import {
  serveItsaPageScripts,
  serveCarriedIdentifiers,
  serveSelfEmploymentExpenses,
  serveItsaSubmissionModel,
} from "./hmrcFieldTableAssets.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

test.describe("ITSA Self-Employment Period - Form", () => {
  let periodHtmlContent;

  test.beforeAll(async () => {
    periodHtmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/selfEmploymentPeriod.html"), "utf-8");
  });

  test("displays the filing form and the file button", async ({ page }) => {
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.log(`[PAGE_CONSOLE:${msg.type()}]`, msg.text());
      }
    });
    page.on("pageerror", (err) => {
      console.log("[PAGE_ERROR]", err?.message || String(err));
    });

    await page.addInitScript(() => {
      window.showStatus = window.showStatus || (() => {});
      window.hideStatus = window.hideStatus || (() => {});
      window.showLoading = window.showLoading || (() => {});
      window.hideLoading = window.hideLoading || (() => {});
      window.generateRandomState = window.generateRandomState || (() => "test-state");
      window.getGovClientHeaders = window.getGovClientHeaders || (() => Promise.resolve({}));
      window.authorizedFetch = window.authorizedFetch || (() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
      window.hmrcScopeCheck = window.hmrcScopeCheck || {
        isTokenSufficient: () => Promise.resolve(true),
        getOAuthScopeString: () => Promise.resolve("write:self-assessment"),
        storedGrantId: () => sessionStorage.getItem("hmrcGrantId"),
        clearHmrcToken: () => {},
      };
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
    await serveCarriedIdentifiers(page);
    await serveSelfEmploymentExpenses(page);
    await serveItsaSubmissionModel(page);

    const modifiedHtml = periodHtmlContent.replace("<head>", '<head><base href="http://localhost:3000/hmrc/itsa/">').replace(
      "<body>",
      `<body><script>
window.showStatus = window.showStatus || function(){};
window.hideStatus = window.hideStatus || function(){};
window.showLoading = window.showLoading || function(){};
window.hideLoading = window.hideLoading || function(){};
window.generateRandomState = window.generateRandomState || function(){ return "test-state"; };
window.getGovClientHeaders = window.getGovClientHeaders || function(){ return Promise.resolve({}); };
window.authorizedFetch = window.authorizedFetch || function(){ return Promise.resolve({ ok: true, json: function(){ return Promise.resolve({}); }}); };
</script>`,
    );

    await page.setContent(modifiedHtml, {
      url: "http://localhost:3000/hmrc/itsa/selfEmploymentPeriod.html",
      waitUntil: "domcontentloaded",
    });

    await delay(200);

    const form = page.locator("#itsaSelfEmploymentPeriodForm");
    await expect(form).toBeVisible();

    const ninoInput = page.locator("#nino");
    await expect(ninoInput).toBeVisible();

    const businessIdInput = page.locator("#businessId");
    await expect(businessIdInput).toBeVisible();

    const submitBtn = page.locator("#submitBtn");
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toHaveText(/File quarterly update/);

    const resultsContainer = page.locator("#selfEmploymentPeriodResults");
    await expect(resultsContainer).toBeHidden();
  });

  test("uppercases the NINO as the user types", async ({ page }) => {
    await page.route("**/*.js", async (route) => {
      const request = route.request();
      if (request.resourceType() === "script") {
        await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      } else {
        await route.continue();
      }
    });
    await serveItsaPageScripts(page);
    await serveCarriedIdentifiers(page);
    await serveSelfEmploymentExpenses(page);
    await serveItsaSubmissionModel(page);

    const modifiedHtml = periodHtmlContent.replace("<head>", '<head><base href="http://localhost:3000/hmrc/itsa/">');
    await page.setContent(modifiedHtml, {
      url: "http://localhost:3000/hmrc/itsa/selfEmploymentPeriod.html",
      waitUntil: "domcontentloaded",
    });
    await delay(200);

    const ninoInput = page.locator("#nino");
    await ninoInput.fill("ab123456c");
    await expect(ninoInput).toHaveValue("AB123456C");
  });

  async function openPeriodPage(page) {
    await page.route("**/*.js", async (route) => {
      const request = route.request();
      if (request.resourceType() === "script") {
        await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      } else {
        await route.continue();
      }
    });
    await serveItsaPageScripts(page);
    await serveCarriedIdentifiers(page);
    await serveSelfEmploymentExpenses(page);
    await serveItsaSubmissionModel(page);

    // Served at its own address, so the page's import() of the result panel resolves.
    await page.route("**/hmrc/itsa/selfEmploymentPeriod.html", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: periodHtmlContent }),
    );
    await page.route("**/*.css", (route) => route.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await page.goto("http://localhost:3000/hmrc/itsa/selfEmploymentPeriod.html", { waitUntil: "domcontentloaded" });
    await delay(200);
  }

  const SENT = {
    nino: "AA123456A",
    businessId: "XAIS12345678901",
    taxYear: "2024-25",
    periodStartDate: "2024-04-06",
    periodEndDate: "2024-07-05",
    periodIncome: { turnover: 28050, other: 0 },
    periodExpenses: { costOfGoods: 6825, adminCosts: 360, otherExpenses: 1800 },
    periodDisallowableExpenses: {},
  };

  test("the result names the period, the business, the figures, HMRC's references and the receipt", async ({ page }) => {
    await openPeriodPage(page);

    await page.evaluate(
      (sent) =>
        window.displayResult(
          {
            model: "dated",
            periodId: "2024-04-06_2024-07-05",
            correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42",
            receiptId: "2024-07-20T10:00:00.000Z-2024-04-06_2024-07-05",
          },
          sent,
        ),
      SENT,
    );

    const panel = page.locator("#selfEmploymentPeriodResults");
    await expect(panel).toBeVisible();
    await expect(panel.locator("h3")).toHaveText("Quarterly update filed");
    await expect(panel.locator("h3")).toBeFocused();
    await expect(panel).toContainText("Period6 April 2024 to 5 July 2024");
    await expect(panel).toContainText("Business IDXAIS12345678901");
    await expect(panel).toContainText("HMRC period ID2024-04-06_2024-07-05");
    await expect(panel).toContainText("HMRC referencec75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42");
    await expect(panel).toContainText("Turnover£28,050.00");
    await expect(panel).toContainText("Expenses£8,985.00");
    await expect(panel).not.toContainText("Disallowable");
    await expect(panel).not.toContainText("accepted the period summary");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
      "href",
      "../receipt/receipts.html?receipt=2024-07-20T10%3A00%3A00.000Z-2024-04-06_2024-07-05.json",
    );
  });

  test("a cumulative result with no period ID and no reference leaves those rows out, never blank", async ({ page }) => {
    await openPeriodPage(page);

    await page.evaluate(
      (sent) =>
        window.displayResult(
          { model: "cumulative", correlationId: null },
          { ...sent, taxYear: "2025-26", periodStartDate: "2025-04-06", periodEndDate: "2025-10-05" },
        ),
      SENT,
    );

    const panel = page.locator("#selfEmploymentPeriodResults");
    await expect(panel).toContainText("Self-employment figures for the tax year so far");
    await expect(panel).toContainText("Period6 April 2025 to 5 October 2025");
    await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
    await expect(panel).not.toContainText("HMRC period ID");
    await expect(panel).not.toContainText("HMRC reference");
    await expect(panel).not.toContainText("Year to date");
    await expect(panel.locator("a.filing-result-receipt")).toHaveCount(0);
    for (const value of await panel.locator(".receipt-item span:last-child").allTextContents()) expect(value.trim()).not.toBe("");
  });
});
