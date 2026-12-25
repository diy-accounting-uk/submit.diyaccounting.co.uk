// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/legalPages.browser.test.js
//
// The legal pages show their last-updated date in en-GB words and pass the reader-view check.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { assertReaderView } from "../../behaviour-tests/helpers/behaviour-helpers.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

async function serveRealSite(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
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
}

const legalPages = [
  ["privacy.html", "25 December 2026"],
  ["terms.html", "24 December 2026"],
  ["accessibility.html", "1 December 2026"],
  ["security.html", "1 December 2026"],
];

test.describe("Legal pages", () => {
  for (const [file, date] of legalPages) {
    test(`${file} shows its last-updated date as ${date} and reads cleanly`, async ({ page }) => {
      await serveRealSite(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".legal-meta")).toHaveText(`Last updated: ${date}`);
      await assertReaderView(page);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `target/screenshots/${file.replace(".html", "")}-${width}.png`, fullPage: true });
      }
    });
  }

  for (const [file, introText, datePattern] of [
    [
      "accessibility.html",
      "Each result gives the date its tool ran.",
      /\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/,
    ],
    [
      "cy/accessibility.html",
      "Mae pob canlyniad yn rhoi’r dyddiad y rhedodd ei offeryn.",
      /\d{1,2} (Ionawr|Chwefror|Mawrth|Ebrill|Mai|Mehefin|Gorffennaf|Awst|Medi|Hydref|Tachwedd|Rhagfyr) \d{4}/,
    ],
  ]) {
    test(`${file} dates every automated test result with a date its opening paragraph names`, async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "domcontentloaded" });
      const table = page.locator("main table").first();
      await expect(table.locator("xpath=preceding-sibling::p[1]")).toHaveText(introText);
      const opening = await page.locator("main > section").first().innerText();
      const results = await table.locator("tbody td.pass").allInnerTexts();
      expect(results).toHaveLength(3);
      for (const result of results) {
        const date = result.match(datePattern)?.[0];
        expect(date, result).toBeTruthy();
        expect(opening).toContain(date);
      }
    });
  }

  test("the footer Security link reaches the security statement", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/privacy.html", { waitUntil: "domcontentloaded" });
    await page.locator("footer a", { hasText: "Security" }).first().click();
    await expect(page).toHaveURL(/\/security\.html$/);
    await expect(page.locator("h1")).toHaveText("Security statement");
  });
});
