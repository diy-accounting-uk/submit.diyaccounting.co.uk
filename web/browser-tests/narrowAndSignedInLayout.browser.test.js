// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/narrowAndSignedInLayout.browser.test.js
// What a reader sees on the narrowest phones and in the signed-in header: no nav word broken inside itself,
// the account name whole beside the tokens, no page wider than the screen, and rates footnotes that read
// as sentences. Each page is checked in English and, where it has a copy, in Welsh, in both colour schemes.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = "target/narrow-and-signed-in-layout";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const SIGNED_IN = PEOPLE.samPatel.email;
const SOFT_HYPHEN = "\u00ad";

// Serves the site from disk with a signed-in customer who holds tokens.
async function openPage(page, pagePath, { width, scheme = "light" }) {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript((email) => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
  }, SIGNED_IN);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname === "/api/v1/bundle") {
      const bundles = [{ bundleId: "resident-vat", allocated: true, tokensGranted: 100, tokensRemaining: 90 }];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ bundles, tokensRemaining: 90 }) });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
  await expect(page.locator(".token-balance")).toBeVisible();
}

// The nav labels that break onto a new line between two letters, a soft hyphen apart.
const brokenNavWords = (page) =>
  page.locator("nav.main-nav a:visible").evaluateAll((links, softHyphen) => {
    const range = document.createRange();
    const topOf = (node, index) => {
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      return range.getBoundingClientRect().top;
    };
    return links.flatMap((link) => {
      const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      const broken = [];
      while (walker.nextNode()) {
        const { data } = walker.currentNode;
        for (let i = 1; i < data.length; i++) {
          const isInsideWord = /\S/.test(data[i - 1]) && /\S/.test(data[i]) && !data.slice(Math.max(0, i - 2), i + 1).includes(softHyphen);
          if (isInsideWord && topOf(walker.currentNode, i) - topOf(walker.currentNode, i - 1) > 4)
            broken.push(`${data.slice(0, i)}/${data.slice(i)}`);
        }
      }
      return broken;
    });
  }, SOFT_HYPHEN);

test.describe("the main navigation breaks no word on the narrowest phones", () => {
  for (const pagePath of ["index.html", "spreadsheets.html", "mtd-calendar.html", "cy/index.html", "cy/spreadsheets.html", "cy/rates.html"])
    for (const width of [320, 360, 390])
      test(`${pagePath} at ${width}px`, async ({ page }) => {
        await openPage(page, pagePath, { width });
        expect(await brokenNavWords(page)).toEqual([]);
      });
});

test.describe("the signed-in account name shows whole beside the tokens", () => {
  for (const pagePath of ["index.html", "cy/index.html"])
    for (const width of [1440, 1024, 800, 390, 320])
      test(`${pagePath} at ${width}px`, async ({ page }) => {
        await openPage(page, pagePath, { width });
        const name = page.locator(".login-status");
        await expect(name).toHaveText(SIGNED_IN);
        expect(await name.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

        const band = await page.locator(".header-nav").boundingBox();
        const boxes = [];
        for (const selector of [".login-status", ".token-balance", ".settings-cog", ".login-link"]) {
          const box = await page.locator(selector).boundingBox();
          expect(box.y, `${selector} starts inside the band`).toBeGreaterThanOrEqual(band.y);
          expect(box.y + box.height, `${selector} ends inside the band`).toBeLessThanOrEqual(band.y + band.height);
          boxes.push({ selector, ...box });
        }
        for (const [index, a] of boxes.entries())
          for (const b of boxes.slice(index + 1)) {
            const overlap =
              Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
              Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
            expect(overlap, `${a.selector} covers ${b.selector}`).toBe(false);
          }
      });
});

test.describe("each page fits the screen and passes axe-core", () => {
  const PAGES = [
    "index.html",
    "cy/index.html",
    "spreadsheets.html",
    "cy/spreadsheets.html",
    "rates.html",
    "cy/rates.html",
    "mtd-calendar.html",
    "cy/mtd-calendar.html",
    "mcp.html",
    "videos.html",
    "videos-account.html",
    "videos-ch.html",
    "videos-accounting.html",
    "videos-hmrc-vat.html",
    "videos-hmrc-itsa.html",
  ];
  for (const pagePath of PAGES)
    for (const width of [1440, 390, 320])
      for (const scheme of ["light", "dark"])
        test(`${pagePath} at ${width}px, ${scheme}`, async ({ page }) => {
          await openPage(page, pagePath, { width, scheme });
          if (pagePath.startsWith("videos")) await expect(page.locator(".video-section").first()).toBeVisible();

          const { scroll, client } = await page.evaluate(() => ({
            scroll: document.documentElement.scrollWidth,
            client: document.documentElement.clientWidth,
          }));
          expect(scroll).toBeLessThanOrEqual(client);

          const name = pagePath.replace(/\W+/g, "-");
          await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${width}-${scheme}.png`, fullPage: true });
          await page.addScriptTag({ path: AXE_CORE_PATH });
          const violations = await page.evaluate(
            async (tags) =>
              (await window.axe.run(document, { runOnly: tags })).violations.map(
                ({ id, nodes }) => `${id}: ${nodes[0].html.slice(0, 160)}`,
              ),
            WCAG_TAGS,
          );
          expect(violations).toEqual([]);
        });
});

test.describe("a rates footnote whose source is a table or a list gives its source by its link", () => {
  const TABLE_SOURCES = {
    "capital-allowances-main-rate-2026": "The main rate of writing down allowance changed from 18% to 14% on: 1 April 2026",
    "corporation-tax-marginal-relief": "Rate 2026 2025 2024",
    "corporation-tax-rates": "Rate 2026 2025 2024",
    "income-tax-additional-rate": "Higher rate 40% £37,701",
    "income-tax-basic-rate": "Band Rate Income after allowances",
    "income-tax-higher-rate": "Band Rate Income after allowances",
    "income-tax-personal-allowance": "Allowances 2026 to 2027 2025 to 2026",
    "mileage-rates": "Vehicle type First 10,000 business miles",
    "vat-standard-rate": "% of VAT What the rate applies to",
  };
  for (const pagePath of ["rates.html", "cy/rates.html"])
    test(`${pagePath} quotes no table as one run of words`, async ({ page }) => {
      await openPage(page, pagePath, { width: 390 });
      for (const [name, words] of Object.entries(TABLE_SOURCES)) {
        const footnote = page.locator(`#source-${name}`);
        await expect(footnote.getByRole("link")).toHaveAttribute("href", /^https:\/\/www\.gov\.uk\//);
        await expect(footnote.locator("blockquote > p")).toHaveCount(0);
        await expect(footnote).not.toContainText(words);
      }
    });
});

test.describe("the calendar and the rates page say what each entry's source shows", () => {
  const INTRO = "Each entry links to the gov.uk page it comes from and gives the day we read that page. Some also quote its words.";
  const WELSH_INTRO =
    "Mae pob cofnod yn cysylltu â’r dudalen gov.uk y daw ohoni, yn Saesneg, ac yn nodi’r diwrnod y gwnaethom ddarllen y dudalen honno. Mae rhai hefyd yn dyfynnu ei geiriau.";
  for (const [pagePath, intro] of [
    ["mtd-calendar.html", INTRO],
    ["rates.html", INTRO],
    ["cy/mtd-calendar.html", WELSH_INTRO],
    ["cy/rates.html", WELSH_INTRO],
  ])
    test(`${pagePath} has the intro, and every entry has its link`, async ({ page }) => {
      await openPage(page, pagePath, { width: 390 });
      await expect(page.locator("main p", { hasText: intro })).toHaveCount(1);
      const quotes = page.locator("main blockquote.source-quote");
      expect(await quotes.count()).toBeGreaterThan(10);
      expect(await quotes.evaluateAll((all) => all.filter((quote) => !quote.querySelector("footer a[href^='https://www.']")).length)).toBe(
        0,
      );
    });
});
