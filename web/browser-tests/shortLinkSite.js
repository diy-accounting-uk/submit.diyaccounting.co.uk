// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/shortLinkSite.js
// What the tests of the /go/ page and the /watch/ page share.

import fs from "fs";
import path from "path";
import { expect } from "@playwright/test";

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

export const PHONE_AND_DESKTOP_WIDTHS = [1440, 390, 320];

// Serves web/public from disk as the edge does: a /go/ or /watch/ path with no dot is that kind's one page.
export async function serveShortLinkSite(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "text/html", body: "" });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const shortLink = /^\/(go|watch)\/[^.]*$/.exec(url.pathname);
    const pathname = shortLink ? `/${shortLink[1]}/index.html` : url.pathname;
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
}

// The list of a kind's page: the site's header and style, the links by family, no sideways scroll and no WCAG failure.
export async function expectLinksByFamily(page, kind, heading) {
  await expect(page.locator("header h1")).toHaveText(heading);
  const fontFamily = await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily);
  expect(fontFamily).not.toMatch(/^"?Times/);
  await expect(page.locator(`#${kind}Links section.form-container h2`).first()).toHaveText("VAT");
  await expect(page.locator(`#${kind}Links a[data-${kind}-id]`).first()).not.toContainText("| DIY Accounting");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);

  await page.addScriptTag({ path: AXE_CORE_PATH });
  const violations = await page.evaluate(
    async (tags) => (await window.axe.run("main", { runOnly: { type: "tag", values: tags } })).violations.map((v) => v.id),
    WCAG_TAGS,
  );
  expect(violations).toEqual([]);
}
