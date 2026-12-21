// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatStatement.browser.test.js
// The VAT form's nine boxes before and after they fill from the person's records: the two ways to
// fill them, the statement with its pay-by date, and the line that names the source.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/vat-statement";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

const HANDOFF = {
  kind: "vat",
  sourceFileName: "harbour-cafe.diya-gl.zip",
  packageVersion: "1.0.0",
  period: { periodStart: "2026-01-01", periodEnd: "2026-03-31" },
  figures: {
    vatDueSales: 2304.5,
    vatDueAcquisitions: 0,
    vatReclaimedCurrPeriod: 483.5,
    totalValueSalesExVAT: 11522,
    totalValuePurchasesExVAT: 2417,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  },
};

function fragmentOf(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
}

// The site from web/public, with every API call answered empty, for a signed-in visitor.
async function serveSite(page) {
  await page.addInitScript(() => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "owen@example.com" }));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const body = url.pathname === "/api/v1/bundle" ? { bundles: [], tokensRemaining: 0 } : {};
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "text/plain",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

async function axeViolations(page, selectors) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    async ({ include, tags }) => window.axe.run({ include }, { runOnly: { type: "tag", values: tags } }),
    { include: selectors.map((selector) => [selector]), tags: WCAG_TAGS },
  );
  return results.violations.map(
    (violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target).join(", ")})`,
  );
}

async function expectNoSidewaysScroll(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe("the nine boxes fill from the records", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("one notice above the boxes names the digital link, the three routes and VAT Notice 700/22", async ({ page }) => {
    await serveSite(page);
    await page.goto(SITE + "/hmrc/vat/submitVat.html", { waitUntil: "domcontentloaded" });
    const notice = page.locator("#vatBoxes .vat-hmrc-notice");
    await expect(notice).toHaveCount(1);
    await expect(notice).toHaveText(
      "HMRC does not permit typed figures. The nine boxes must come from your records through a digital link: load your DIY Accounting spreadsheet or your DIYA-GL book (one business's sales, purchases and bank lines), or enter the quarter's totals on diya-gl.co.uk, which makes a DIYA-GL book from them.",
    );
    await expect(notice.getByRole("link", { name: "HMRC does not permit typed figures" })).toHaveAttribute("href", /#para3-2-1$/);
    await expect(notice).not.toContainText(/your books/i);
  });
  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`the empty and the filled statement pass axe and fit the page at ${width} px in ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await serveSite(page);

        await page.goto(SITE + "/hmrc/vat/submitVat.html", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--empty/);
        await expect(page.locator(".vat-routes")).toBeVisible();
        await expect(page.locator("#vatQuickEntryLink")).toBeVisible();
        expect(await axeViolations(page, [".vat-routes", "#vatBoxes"])).toEqual([]);
        await expectNoSidewaysScroll(page);
        const headings = await page.evaluate(() =>
          ["#booksImportHeading", "#vatQuickEntryHeading"].map((selector) => {
            const heading = document.querySelector(selector);
            const card = heading.closest(".vat-route-card");
            const style = getComputedStyle(heading);
            return {
              fontSize: style.fontSize,
              color: style.color,
              offset: Math.round(heading.getBoundingClientRect().top - card.getBoundingClientRect().top),
            };
          }),
        );
        expect(headings[1]).toEqual(headings[0]);
        await page.locator(".vat-routes").screenshot({ path: `${SCREENSHOT_DIR}/routes-${width}-${scheme}.png` });
        await page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/empty-${width}-${scheme}.png` });

        await page.goto("about:blank");
        await page.goto(SITE + "/hmrc/vat/submitVat.html" + fragmentOf(HANDOFF), { waitUntil: "domcontentloaded" });
        await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--filled/);
        await expect(page.locator("#netVatDue")).toHaveValue("1821.00");
        await expect(page.locator("#vatPayBy")).toContainText("7 May 2026");
        await expect(page.locator("#vatFillSourceLine")).toContainText("harbour-cafe.diya-gl.zip");
        expect(await axeViolations(page, ["#vatBoxes", "#vatFillSourceDetail"])).toEqual([]);
        await expectNoSidewaysScroll(page);
        const edges = await page.evaluate(() => ({
          payBy: document.getElementById("vatPayBy").getBoundingClientRect().right,
          figures: [...document.querySelectorAll("#vatBoxes .input-prefix input")].map((input) => input.getBoundingClientRect().right),
        }));
        for (const right of edges.figures) expect(Math.abs(right - edges.payBy)).toBeLessThanOrEqual(2);
        await page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/filled-${width}-${scheme}.png` });
      });
    }
  }
});
