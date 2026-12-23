// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatStatementRoutes.browser.test.js
// What the VAT statement shows for each way the boxes fill: the route cards' headings on one line,
// the spreadsheet cell of each box only for a spreadsheet fill, and the developer test data filling
// through a sample DIYA-GL book in synthetic mode.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/vat-statement-routes";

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

// A test account's bundles carry the synthetic qualifier, which puts the page in synthetic mode.
const SYNTHETIC_BUNDLES = [{ bundleId: "test", qualifiers: { synthetic: true } }];

const SPREADSHEET_FILL = { route: "spreadsheet", fileName: "Vat.xlsx", periodStart: "2026-01-01", periodEnd: "2026-03-31" };
const OWN_SPREADSHEET_FILL = { route: "own-spreadsheet", fileName: "my-vat.xlsx" };
const OWN_SPREADSHEET_CELLS = {
  vatDueSales: "B3",
  vatDueAcquisitions: "B4",
  totalVatDue: "B5",
  vatReclaimedCurrPeriod: "B6",
  netVatDue: "B7",
  totalValueSalesExVAT: "B8",
  totalValuePurchasesExVAT: "B9",
  totalValueGoodsSuppliedExVAT: "B10",
  totalAcquisitionsExVAT: "B11",
};
const BOOK_FILL = { route: "diya-gl-book", fileName: "harbour-cafe.diya-gl.zip" };
const LINK_FILL = { route: "mcp-link", fileName: "harbour-cafe.diya-gl.zip" };

// The site from web/public, with every API call answered empty, for a signed-in visitor.
async function serveSite(page, { synthetic = false } = {}) {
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
      const body = url.pathname === "/api/v1/bundle" ? { bundles: synthetic ? SYNTHETIC_BUNDLES : [], tokensRemaining: 0 } : {};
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

async function openVatPage(page, options) {
  await serveSite(page, options);
  await page.goto(VAT_URL, { waitUntil: "load" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
}

async function fillAs(page, fillSource, cells = {}) {
  await page.evaluate(({ fillSource, cells }) => window.booksImport.restoreVatFill(fillSource, cells), { fillSource, cells });
  await expect(page.locator("#vatBoxes")).toHaveAttribute("data-fill-route", fillSource.route);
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

async function headingLines(page, selector) {
  return page.locator(selector).evaluate((heading) => {
    const lineHeight = parseFloat(getComputedStyle(heading).lineHeight);
    return Math.round(heading.getBoundingClientRect().height / lineHeight);
  });
}

test.describe("the VAT statement for each route", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  for (const width of [1440, 390]) {
    test(`the spreadsheet card's heading is one line at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openVatPage(page);
      const heading = page.locator("#booksImportHeading");
      await expect(heading).toHaveText("Your DIY Accounting spreadsheet");
      expect(await headingLines(page, "#booksImportHeading")).toBe(1);
    });
  }

  test("a DIY Accounting spreadsheet fill shows each box's workbook cell once, and only where the workbook has one", async ({ page }) => {
    await openVatPage(page);
    await fillAs(page, SPREADSHEET_FILL);
    for (const id of ["vatDueSales", "totalVatDue", "netVatDue", "totalValuePurchasesExVAT"]) {
      await expect(page.locator(`#${id}`).locator("xpath=ancestor::tr").locator(".field-source:visible")).toHaveCount(1);
    }
    for (const id of ["totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"]) {
      await expect(page.locator(`#${id}`).locator("xpath=ancestor::tr").locator(".field-source")).toHaveCount(0);
    }
    await expect(page.locator("#vatBoxes .vat-box-cell")).toHaveCount(0);
  });

  for (const [product, fileName, workbook] of [
    ["se", "GB Accounts Self Employed.zip", "Vat.xlsx"],
    ["ltd", "GB Accounts Company.zip", "Vatreturns.xlsx"],
  ]) {
    test(`a fill from the ${product} package names ${workbook} under each box`, async ({ page }) => {
      await openVatPage(page);
      await fillAs(page, { ...SPREADSHEET_FILL, fileName, product });
      await expect(page.locator("#vatBoxes [data-workbook]")).toHaveText(Array(7).fill(workbook));
    });
  }

  test("a fill that does not say which package it came from names no workbook", async ({ page }) => {
    await openVatPage(page);
    await fillAs(page, { ...SPREADSHEET_FILL, fileName: "accounts.zip" });
    await page.locator("#vatDueSales-source summary").click();
    await expect(page.locator("#vatDueSales-source dt").filter({ hasText: "File" })).toBeHidden();
    await expect(page.locator("#vatDueSales-source dl")).not.toContainText(".xlsx");
    await expect(page.locator("#vatDueSales-source dl")).toContainText("VATQtr1");
  });

  test("with no period, box 5 says who pays, and the pay-by date comes with a fill for the period", async ({ page }) => {
    await openVatPage(page);
    const fillWith = async (sales, reclaimed, period = {}) => {
      await page.evaluate(
        ([box1, box4]) => {
          for (const [id, value] of Object.entries({ vatDueSales: box1, vatDueAcquisitions: "0", vatReclaimedCurrPeriod: box4 })) {
            const box = document.getElementById(id);
            box.value = value;
            box.dispatchEvent(new Event("input"));
          }
        },
        [sales, reclaimed],
      );
      await fillAs(page, { ...OWN_SPREADSHEET_FILL, ...period }, OWN_SPREADSHEET_CELLS);
    };
    const period = { periodStart: "2026-07-01", periodEnd: "2026-09-30" };
    await fillWith("1200.50", "300.25");
    await expect(page.locator("#vatPayBy")).toHaveText("You pay this to HMRC");
    await page.fill("#periodStart", period.periodStart);
    await page.fill("#periodEnd", period.periodEnd);
    await page.locator("#periodEnd").dispatchEvent("change");
    await expect(page.locator("#vatPayBy")).toHaveCount(0);
    await fillWith("1200.50", "300.25", period);
    await expect(page.locator("#vatPayBy")).toHaveText("Pay HMRC by 7 November 2026");
    await expect(page.locator("#vatPayBy")).toHaveCount(1);

    await fillWith("300.25", "1200.50", period);
    await expect(page.locator("#vatPayBy")).toHaveText("HMRC repays this to you");
    await fillWith("300.25", "300.25", period);
    await expect(page.locator("#vatPayBy")).toHaveText("Nothing to pay or reclaim");
  });

  test("an own spreadsheet fill names the cell of each box once, with no DIY Accounting disclosure", async ({ page }) => {
    await openVatPage(page);
    await fillAs(page, OWN_SPREADSHEET_FILL, OWN_SPREADSHEET_CELLS);
    await expect(page.locator("#vatBoxes .field-source:visible")).toHaveCount(0);
    await expect(page.locator("#vatBoxes .vat-box-cell")).toHaveCount(9);
    await expect(page.locator("#vatDueSales").locator("xpath=ancestor::td").locator(".vat-box-cell")).toHaveText("Cell B3");
  });

  for (const fill of [BOOK_FILL, LINK_FILL]) {
    test(`a ${fill.route} fill shows no spreadsheet cell, even with cells given`, async ({ page }) => {
      await openVatPage(page);
      await fillAs(page, fill, OWN_SPREADSHEET_CELLS);
      await expect(page.locator("#vatBoxes .field-source:visible")).toHaveCount(0);
      await expect(page.locator("#vatBoxes .vat-box-cell")).toHaveCount(0);
    });
  }

  test("a book fill after a spreadsheet fill hides the spreadsheet disclosures again", async ({ page }) => {
    await openVatPage(page);
    await fillAs(page, SPREADSHEET_FILL);
    await expect(page.locator("#vatBoxes .field-source:visible")).toHaveCount(7);
    await fillAs(page, BOOK_FILL);
    await expect(page.locator("#vatBoxes .field-source:visible")).toHaveCount(0);
  });

  test("the developer test data fills the boxes from a sample DIYA-GL book in synthetic mode", async ({ page }) => {
    await openVatPage(page, { synthetic: true });
    await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic");
    await page.evaluate(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      document.body.classList.add("developer-mode");
      window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
    });
    await expect(page.locator("#addTestDataLink")).toBeVisible();
    await page.locator("#addTestDataLink").click();

    await expect(page.locator("#vatBoxes")).toHaveAttribute("data-fill-route", "diya-gl-book");
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes from developer-test-data.diya-gl.json");
    const fillSource = await page.evaluate(() => window.booksImport.vatFillSource());
    expect(fillSource).toMatchObject({ route: "diya-gl-book", fileName: "developer-test-data.diya-gl.json" });
    expect(fillSource.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(fillSource.periodEnd).toBe(await page.locator("#periodEnd").inputValue());

    const figure = async (id) => Number((await page.locator(`#${id}`).inputValue()).replaceAll(",", ""));
    const sales = await figure("vatDueSales");
    const reclaimed = await figure("vatReclaimedCurrPeriod");
    expect(sales).toBeGreaterThan(0);
    expect(await figure("totalValueSalesExVAT")).toBe(sales * 5);
    expect(await figure("netVatDue")).toBeCloseTo(sales - reclaimed, 2);
    await expect(page.locator("#allowSyntheticObligations")).toBeChecked();
    await expect(page.locator("#declaration")).toBeChecked();
    await expect(page.locator("#vatBoxes .field-source:visible")).toHaveCount(0);
  });

  test("the developer test data does not fill outside synthetic mode", async ({ page }) => {
    await openVatPage(page);
    await page.evaluate(() => window.testDataGenerator.populateSubmitVatForm());
    await expect(page.locator("#booksImportStatus")).toContainText("a sample book files only in a test account's synthetic mode");
    await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--empty/);
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });

  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`the routes and the spreadsheet and own spreadsheet statements pass axe at ${width} px in ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await openVatPage(page);
        expect(await axeViolations(page, [".vat-routes"])).toEqual([]);
        await page.locator(".vat-routes").screenshot({ path: `${SCREENSHOT_DIR}/routes-${width}-${scheme}.png` });

        await fillAs(page, SPREADSHEET_FILL);
        await page.locator("#vatDueSales-source summary").click();
        expect(await axeViolations(page, ["#vatBoxes"])).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/spreadsheet-${width}-${scheme}.png` });

        await fillAs(page, OWN_SPREADSHEET_FILL, OWN_SPREADSHEET_CELLS);
        expect(await axeViolations(page, ["#vatBoxes"])).toEqual([]);
        await page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/own-spreadsheet-${width}-${scheme}.png` });

        await fillAs(page, BOOK_FILL);
        expect(await axeViolations(page, ["#vatBoxes"])).toEqual([]);
        await page.locator("#vatBoxes").screenshot({ path: `${SCREENSHOT_DIR}/book-${width}-${scheme}.png` });
      });
    }
  }
});
