// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/submitVatTestScenario.browser.test.js
// The VAT form's developer test scenario reaches its open periods read. Choosing another scenario reads
// them again. The scenario goes with the page to HMRC's sign-in and back, and no other visit inherits it.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const SCENARIO = "QUARTERLY_2026_Q3_OPEN";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const DEFAULT_OPEN = [{ periodKey: "17A2", start: "2017-04-01", end: "2017-06-30", due: "2017-08-07", status: "O" }];
const SCENARIO_OPEN = [{ periodKey: "26A2", start: "2026-07-01", end: "2026-09-30", due: "2026-11-07", status: "O" }];

// The real page with the API answered here. Returns the scenario each open periods read carried.
async function openSubmitVat(page, query, session = {}) {
  const obligationReads = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (url.pathname === "/api/v1/bundle") {
        body = { bundles: [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }] };
      }
      if (url.pathname === "/api/v1/hmrc/vat/obligation") {
        const scenario = route.request().headers()["gov-test-scenario"] || "";
        obligationReads.push(scenario);
        body = { obligations: scenario === SCENARIO ? SCENARIO_OPEN : DEFAULT_OPEN };
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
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
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
  }, session);
  await page.goto(`${SITE}/hmrc/vat/submitVat.html${query}`, { waitUntil: "load" });
  return obligationReads;
}

const GRANT = { hmrcGrantId: GRANT_ID, hmrcTokenScope: "write:vat read:vat" };
const LINK = "?vrn=123456789&periodStart=2026-07-01&periodEnd=2026-09-30";

test.describe("VAT form developer test scenario", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("choosing a scenario reads the open periods again under it", async ({ page }) => {
    const reads = await openSubmitVat(page, LINK, GRANT);
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 April 2017/);

    await page.evaluate((value) => {
      const select = document.getElementById("testScenario");
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, SCENARIO);
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 July 2026/);
    expect(reads).toEqual(["", SCENARIO]);
  });

  test("a scenario chosen on a visit that left for an HMRC sign-in never finished does not reach a later visit", async ({ page }) => {
    const reads = await openSubmitVat(page, LINK, { ...GRANT, vat_test_scenario: SCENARIO, oauth_state: "abandoned" });
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 April 2017/);
    await expect(page.locator("#testScenario")).toHaveValue("");
    expect(reads).toEqual([""]);
    expect(await page.evaluate(() => sessionStorage.getItem("vat_test_scenario"))).toBeNull();
  });

  test("a scenario chosen on a visit with no HMRC sign-in does not reach the next visit", async ({ page }) => {
    const reads = await openSubmitVat(page, LINK, GRANT);
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 April 2017/);
    await page.evaluate((value) => {
      const select = document.getElementById("testScenario");
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, SCENARIO);
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 July 2026/);
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#testScenario")).toHaveValue("");
    await expect.poll(() => reads.length).toBe(3);
    expect(reads).toEqual(["", SCENARIO, ""]);
  });

  test("the scenario reaches the open periods read on the return from the HMRC sign-in", async ({ page }) => {
    const reads = await openSubmitVat(page, "", {
      ...GRANT,
      vat_test_scenario: SCENARIO,
      vat_form_draft: JSON.stringify({ vatNumber: "123456789", periodStart: "2026-07-01", periodEnd: "2026-09-30" }),
    });
    await expect(page.locator("#testScenario")).toHaveValue(SCENARIO);
    await expect(page.locator("#obligationChoice option").first()).toHaveText(/1 July 2026/);
    expect(reads).toEqual([SCENARIO]);
  });
});
