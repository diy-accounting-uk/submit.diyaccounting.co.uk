// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatQuickEntryPeriod.browser.test.js
// The VAT form's "Enter your figures" links carry the period the form shows, however the period was set:
// from the page's link, from HMRC's open periods, or from the draft kept while the person was away.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";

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

const API_ANSWER_MS = 1500;

const OPEN_PERIODS = [
  { periodKey: "26C2", start: "2026-04-01", end: "2026-06-30", due: "2026-08-07", status: "O" },
  { periodKey: "26C3", start: "2026-07-01", end: "2026-09-30", due: "2026-11-07", status: "O" },
];

// The real page with the API answered here: a day pass, and HMRC's open periods when asked. The answers
// come late, as on the live site, where the page's scripts load from the cache before the API answers.
async function openSubmitVat(page, query = "", session = {}, { signedIn = true } = {}) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await delay(API_ANSWER_MS);
      let body = {};
      if (url.pathname === "/api/v1/bundle") {
        body = { bundles: [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }] };
      }
      if (url.pathname === "/api/v1/hmrc/vat/obligation") body = { obligations: OPEN_PERIODS };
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
  await page.addInitScript(
    ({ stored, withToken }) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("siteLanguage", "en");
      if (withToken) localStorage.setItem("cognitoIdToken", "test-id-token");
      for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
    },
    { stored: session, withToken: signedIn },
  );
  await page.goto(`${SITE}/hmrc/vat/submitVat.html${query}`, { waitUntil: "load" });
}

async function expectLinksFor(page, from, to) {
  for (const [id, product] of [
    ["#vatQuickEntryLink", "se"],
    ["#vatQuickEntryCompanyLink", "ltd"],
  ]) {
    await expect(page.locator(id)).toHaveAttribute("href", `/accounting/${product}.html?summary=vat&from=${from}&to=${to}`);
  }
}

test.describe("VAT form quick entry links follow the period", () => {
  // The page asks HMRC about the 365 days up to today, so today is fixed after the open periods.
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("the card names Accounting and links it, for a book already kept too", async ({ page }) => {
    await openSubmitVat(page);
    await expect(page.locator("#vatQuickEntryHeading")).toHaveText("No spreadsheet? Enter this quarter's figures in Accounting");
    await expect(page.locator("#vatOpenBookLink")).toHaveText("Open it in Accounting");
    await expect(page.locator("#vatOpenBookLink")).toHaveAttribute("href", "/accounting/");
    await expect(page.locator("#vatBoxes")).not.toContainText("diya-gl.co.uk");
  });

  test("signed out, the page shows the sign-in panel and none of the form's DIYA-GL links", async ({ page }) => {
    await openSubmitVat(page, "", {}, { signedIn: false });
    await expect(page.locator("#signedOutPanel")).toBeVisible();
    await expect(page.locator("#vatQuickEntryHeading")).toBeHidden();
    await expect(page.locator('main a[href*="diya-gl.co.uk"]:visible, main a[href*="/accounting/"]:visible')).toHaveCount(0);
  });

  test("a period named in the page's link reaches the links", async ({ page }) => {
    await openSubmitVat(page, "?periodStart=2026-07-01&periodEnd=2026-09-30");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-09-30");
    await expectLinksFor(page, "2026-07-01", "2026-09-30");
  });

  test("an open period chosen from HMRC's list reaches the links", async ({ page }) => {
    await openSubmitVat(page, "?vrn=123456789&periodStart=2026-04-01&periodEnd=2026-06-30", {
      hmrcGrantId: GRANT_ID,
      hmrcTokenScope: "write:vat read:vat",
    });
    await expect(page.locator("#obligationChoiceGroup")).toBeVisible({ timeout: 20000 });
    await expectLinksFor(page, "2026-04-01", "2026-06-30");

    await page.selectOption("#obligationChoice", "1");
    await expect(page.locator("#periodStart")).toHaveValue("2026-07-01");
    await expectLinksFor(page, "2026-07-01", "2026-09-30");
  });

  test("a period kept in the draft reaches the links", async ({ page }) => {
    await openSubmitVat(page, "", {
      vat_form_draft: JSON.stringify({ vatNumber: "123456789", periodStart: "2026-07-01", periodEnd: "2026-09-30" }),
    });
    await expect(page.locator("#periodStart")).toHaveValue("2026-07-01");
    await expectLinksFor(page, "2026-07-01", "2026-09-30");
  });
});
