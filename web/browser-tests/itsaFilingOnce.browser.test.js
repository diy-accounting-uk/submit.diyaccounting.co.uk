// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaFilingOnce.browser.test.js
//
// A filing on an Income Tax (MTD) page goes to HMRC once however many times its button is pressed
// while the first press is being sent.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const NINO = "AB123456C";
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const HELD_PASSES = ["day-guest", "resident-se", "resident-pro"].map((bundleId) => ({
  bundleId,
  allocated: true,
  tokensGranted: 3,
  tokensRemaining: 3,
}));

// The real page with the API answered here. Returns the filings that reach the API: every write to
// an ITSA route, as "METHOD /path". Each write takes a moment to answer, which is when a second press lands.
async function openPage(page, pagePath, { answers = {}, session = {} } = {}) {
  const writes = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const method = route.request().method();
      let answer = answers[`${method} ${url.pathname}`] || { status: 200, body: {} };
      if (url.pathname === "/api/v1/bundle") answer = { status: 200, body: { bundles: HELD_PASSES } };
      if (method !== "GET" && url.pathname.startsWith("/api/v1/hmrc/itsa/")) {
        writes.push(`${method} ${url.pathname}`);
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      await route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  await page.addInitScript((stored) => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
  }, session);
  await page.goto(`http://localhost:3000${pagePath}`, { waitUntil: "load" });
  return writes;
}

const grantSession = (extra = {}) => ({
  hmrcGrantId: GRANT_ID,
  hmrcTokenScope: "write:self-assessment read:self-assessment read:self-assessment-assist write:self-assessment-assist",
  ...extra,
});

async function fillIdentity(page, taxYear = "2025-26") {
  await page.fill("#nino", NINO);
  await page.fill("#businessId", "XAIS12345678901");
  await page.selectOption("#taxYear", taxYear);
}

// The writes that have reached the API once the first filing has had time to be repeated.
async function writesAfterSettling(page, writes) {
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  return writes;
}

test.describe("Income Tax filings sent once", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("a double press on the quarterly update pages sends one filing each", async ({ page }) => {
    const pages = [
      ["/hmrc/itsa/selfEmploymentPeriod.html", "#turnover", "POST /api/v1/hmrc/itsa/self-employment/period"],
      ["/hmrc/itsa/ukPropertyPeriod.html", "#periodAmount", "POST /api/v1/hmrc/itsa/uk-property/period"],
    ];
    for (const [pagePath, figure, filing] of pages) {
      const writes = await openPage(page, pagePath, { session: grantSession() });
      await fillIdentity(page);
      await page.fill(figure, "1000");
      await page.locator("#submitBtn").dblclick();
      expect(await writesAfterSettling(page, writes), pagePath).toEqual([filing]);
    }
  });

  test("a double press on the foreign property quarterly update sends one filing", async ({ page }) => {
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyPeriod.html", { session: grantSession() });
    await fillIdentity(page);
    await page.locator("#fp-add").click();
    await page.selectOption("#fp-1-country", "FRA");
    await page.fill("#fp-1-rentAmount", "1000");

    await page.locator("#submitBtn").dblclick();

    expect(await writesAfterSettling(page, writes)).toEqual(["PUT /api/v1/hmrc/itsa/foreign-property/period"]);
  });

  test("a double press on the amend pages sends one filing each", async ({ page }) => {
    const pages = [
      ["/hmrc/itsa/selfEmploymentPeriodAmend.html", "#turnover"],
      ["/hmrc/itsa/ukPropertyPeriodAmend.html", "#periodAmount"],
      ["/hmrc/itsa/foreignPropertyPeriodAmend.html", "#fp-1-rentAmount"],
    ];
    for (const [pagePath, figure] of pages) {
      const writes = await openPage(page, pagePath, { session: grantSession() });
      await fillIdentity(page);
      if (pagePath.includes("foreign")) {
        await page.locator("#fp-add").click();
        await page.selectOption("#fp-1-country", "FRA");
      }
      await page.fill(figure, "1000");
      await page.locator("#submitBtn").dblclick();
      const sent = await writesAfterSettling(page, writes);
      expect(sent, pagePath).toHaveLength(1);
      expect(sent[0], pagePath).toMatch(/^(PUT|POST) \/api\/v1\/hmrc\/itsa\//);
    }
  });

  test("a double press on Submit final declaration sends one declaration", async ({ page }) => {
    const calculation = {
      metadata: { calculationType: "intent-to-finalise" },
      calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 1234.5 } },
    };
    const writes = await openPage(page, "/hmrc/itsa/finalDeclaration.html", {
      session: grantSession(),
      answers: { "GET /api/v1/hmrc/itsa/calculation": { status: 200, body: calculation } },
    });
    await page.fill("#nino", NINO);
    await page.selectOption("#taxYear", "2025-26");
    await page.fill("#calculationId", "f2e1d0c9-b8a7-4655-9433-221100ffeedd");
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#declarationContainer")).toBeVisible();
    await page.check("#declarationTick");

    await page.locator("#submitDeclarationBtn").dblclick();

    expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/final-declaration"]);
  });

  for (const [name, pagePath, kind] of [
    ["self-employment", "/hmrc/itsa/adjustments.html", "self-employment"],
    ["UK property", "/hmrc/itsa/ukPropertyAdjustments.html", "uk-property"],
    ["foreign property", "/hmrc/itsa/foreignPropertyAdjustments.html", "foreign-property"],
  ]) {
    test(`a double press on the ${name} year-end summary request and a press of both adjustment buttons send one request each`, async ({
      page,
    }) => {
      const writes = await openPage(page, pagePath, {
        session: grantSession(),
        answers: {
          "POST /api/v1/hmrc/itsa/bsas/trigger": { status: 200, body: { calculationId: "c1a2b3d4-0000-4000-8000-000000000001" } },
        },
      });
      await fillIdentity(page);
      await page.fill("#accountingPeriodStartDate", "2025-04-06");
      await page.fill("#accountingPeriodEndDate", "2026-04-05");

      await page.locator("#triggerBtn").dblclick();

      expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/bsas/trigger"]);
      await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30000 });

      writes.length = 0;
      await page.evaluate(() => {
        document.getElementById("zeroAdjustmentsBtn").click();
        document.getElementById("submitAdjustmentBtn").click();
        document.getElementById("zeroAdjustmentsBtn").click();
      });

      expect(await writesAfterSettling(page, writes)).toEqual([`POST /api/v1/hmrc/itsa/bsas/${kind}/adjust`]);
    });
  }

  test("a double press on Save property sends one property", async ({ page }) => {
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyDetails.html", { session: grantSession() });
    await fillIdentity(page, "2026-27");
    await page.locator("#loadBtn").click();
    await page.locator("#addPropertyBtn").click();
    await page.fill("#propertyName", "Flat in Lyon");
    await page.selectOption("#propertyCountry", "FRA");

    await page.locator("#savePropertyBtn").dblclick();

    expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/foreign-property/details"]);
  });
});
