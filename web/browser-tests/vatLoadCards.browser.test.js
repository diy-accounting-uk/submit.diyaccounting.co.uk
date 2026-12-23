// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatLoadCards.browser.test.js
// The VAT form's two load cards: they close to one line that names the file after each way of filling,
// a button opens them again, a second load closes them again, and a file that fills nothing opens them.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/vat-load-cards";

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

const OWN_CSV = "1200.50\n0\n1200.50\n300.25\n900.25\n6002\n1501\n0\n0\n";

const ROUTES = [
  ["spreadsheet", "Vat.xlsx", "The boxes are filled from Vat.xlsx."],
  ["own-spreadsheet", "my-vat.xlsx", "The boxes are filled from my-vat.xlsx."],
  ["diya-gl-book", "harbour-cafe.diya-gl.zip", "The boxes are filled from harbour-cafe.diya-gl.zip."],
  ["mcp-link", "harbour-cafe.diya-gl.zip", "The boxes are filled from harbour-cafe.diya-gl.zip."],
  ["summary-entry", "Harbour Cafe", "The boxes are filled from the quarter's totals you entered."],
];

async function openVatPage(page, { language = "en" } = {}) {
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "owen@example.com" }));
  }, language);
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
  await page.goto(`http://localhost:3000/${language === "cy" ? "cy/" : ""}hmrc/vat/submitVat.html`, { waitUntil: "load" });
  await expect(page.locator("#vatWorkbookPictureImage")).toBeVisible();
  await expect(page.locator("#ownSpreadsheet")).toBeAttached();
}

async function fillAs(page, route, fileName) {
  await page.evaluate((fill) => window.booksImport.restoreVatFill(fill, {}), {
    route,
    fileName,
    periodStart: "2026-07-01",
    periodEnd: "2026-09-30",
  });
  await expect(page.locator("#vatBoxes")).toHaveAttribute("data-fill-route", route);
}

async function loadOwnCsv(page, name) {
  if (!(await page.locator("#ownSpreadsheet").evaluate((details) => details.open))) await page.locator("#ownSpreadsheet summary").click();
  await page.locator("#ownSpreadsheetFile").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(OWN_CSV) });
}

async function axeViolations(page) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    (tags) => window.axe.run({ include: [["#vatBoxes"]] }, { runOnly: { type: "tag", values: tags } }),
    WCAG_TAGS,
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`);
}

test.describe("the VAT form's load cards", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("before a fill both cards are open, with no line and no button", async ({ page }) => {
    await openVatPage(page);
    await expect(page.locator("#vatRoutes")).toBeVisible();
    await expect(page.locator("#vatLoadedLine")).toHaveText("");
    await expect(page.locator("#vatChangeSourceButton")).toBeHidden();
  });

  for (const [route, fileName, line] of ROUTES) {
    test(`a ${route} fill closes the cards to one line, and the button opens and closes them`, async ({ page }) => {
      await openVatPage(page);
      await fillAs(page, route, fileName);
      const button = page.getByRole("button", { name: "Change the source" });
      await expect(page.locator("#vatLoadedLine")).toHaveText(line);
      await expect(page.locator("#vatRoutes")).toBeHidden();
      await expect(page.locator("#vatWorkbookPicture")).toBeHidden();
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("#vatFillSourceLine")).toHaveCount(1);

      await button.click();
      await expect(page.locator("#vatWorkbookPicture")).toBeVisible();
      await expect(page.locator("#vatQuickEntryLink")).toBeVisible();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await button.click();
      await expect(page.locator("#vatRoutes")).toBeHidden();
    });
  }

  test("a second load closes the cards again, names the new file and keeps the keyboard's place", async ({ page }) => {
    await openVatPage(page);
    await page.fill("#periodStart", "2026-07-01");
    await page.fill("#periodEnd", "2026-09-30");
    await loadOwnCsv(page, "first.csv");
    await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from first.csv.");
    await expect(page.locator("#vatRoutes")).toBeHidden();

    await page.getByRole("link", { name: "Correct it in your spreadsheet and load it again" }).click();
    await expect(page.locator("#vatRoutes")).toBeVisible();
    await expect(page.locator("#booksImportChoose")).toBeFocused();

    await page.locator("#ownSpreadsheetFile").focus();
    await loadOwnCsv(page, "second.csv");
    await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from second.csv.");
    await expect(page.locator("#vatRoutes")).toBeHidden();
    await expect(page.locator("#vatChangeSourceButton")).toBeFocused();
  });

  test("a file that fills nothing opens the closed cards and shows why", async ({ page }) => {
    await openVatPage(page);
    await fillAs(page, "spreadsheet", "Vat.xlsx");
    await expect(page.locator("#vatRoutes")).toBeHidden();
    await page.locator("#booksImportFile").setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("notes") });
    await expect(page.locator("#booksImportStatus")).toBeVisible();
    await expect(page.locator("#booksImportStatus")).toContainText("Could not import notes.zip");
  });

  test("a reload with the figures kept in the tab shows the closed line", async ({ page }) => {
    await openVatPage(page);
    await page.fill("#periodStart", "2026-07-01");
    await page.fill("#periodEnd", "2026-09-30");
    await loadOwnCsv(page, "first.csv");
    await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from first.csv.");
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from first.csv.");
    await expect(page.locator("#vatRoutes")).toBeHidden();
  });

  for (const language of ["en", "cy"]) {
    for (const width of [1440, 390, 320]) {
      for (const scheme of ["light", "dark"]) {
        test(`the closed line and the opened cards pass axe and fit at ${width} px in ${scheme}, ${language}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: scheme });
          await openVatPage(page, { language });
          const shot = (name) =>
            page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/${name}-${language}-${width}-${scheme}.png` });
          await page.fill("#periodStart", "2026-07-01");
          await page.fill("#periodEnd", "2026-09-30");
          await loadOwnCsv(page, "Harbour Cafe VAT July to September 2026.csv");
          await expect(page.locator("#vatRoutes")).toBeHidden();
          expect(await axeViolations(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          const bottoms = await page.evaluate(() => {
            const cell = document.getElementById("vatDueSales").closest("td");
            return {
              figure: cell.querySelector("input").getBoundingClientRect().bottom,
              name: cell.querySelector(".vat-box-cell").getBoundingClientRect().bottom,
            };
          });
          expect(bottoms.name).toBeGreaterThan(bottoms.figure);
          await shot("closed");
          await page.locator("#vatChangeSourceButton").click();
          await page.locator("#vatWorkbookPictureImage").evaluate((image) => {
            image.loading = "eager";
            return image.decode();
          });
          expect(await axeViolations(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await shot("open");
        });
      }
    }
  }
});
