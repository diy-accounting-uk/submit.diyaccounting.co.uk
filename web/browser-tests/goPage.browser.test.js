// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/goPage.browser.test.js
// The /go/<video id> page: it sends the reader on to the video's task page, and for an id it does
// not list it shows the site's header and the links by family, readable at a phone's width.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

// Serves web/public from disk as the edge does: a /go/ path with no dot is the one go page.
async function serveSite(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, body: "" });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const pathname = /^\/go\/[^.]*$/.test(url.pathname) ? "/go/index.html" : url.pathname;
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
}

test("a known id sends the reader to its task page with the video's campaign", async ({ page }) => {
  await serveSite(page);
  await page.goto("http://localhost:3000/go/file-micro-entity-accounts");
  await page.waitForURL(/\/micro-entity-accounts\.html\?/);
  const landed = new URL(page.url());
  expect(landed.searchParams.get("utm_campaign")).toBe("file-micro-entity-accounts");
  await expect(page.locator("h1")).toContainText("micro-entity accounts");
});

for (const width of [1440, 390, 320]) {
  test(`an unknown id shows the site's header and the links by family, without sideways scroll, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serveSite(page);
    await page.goto("http://localhost:3000/go/no-such-video", { waitUntil: "load" });

    await expect(page.locator("#goStatus")).toHaveText(
      "This link names no video we know. Choose the video you watched to open the page where you do the task.",
    );
    await expect(page.locator("header h1")).toHaveText("The page for this video");
    const fontFamily = await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily);
    expect(fontFamily).not.toMatch(/^"?Times/);
    await expect(page.locator("#goLinks section.form-container h2").first()).toHaveText("VAT");
    await expect(page.locator("#goLinks a[data-go-id]").first()).not.toContainText("| DIY Accounting");
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);

    await page.addScriptTag({ path: AXE_CORE_PATH });
    const violations = await page.evaluate(
      async (tags) => (await window.axe.run("main", { runOnly: { type: "tag", values: tags } })).violations.map((v) => v.id),
      WCAG_TAGS,
    );
    expect(violations).toEqual([]);
  });
}
