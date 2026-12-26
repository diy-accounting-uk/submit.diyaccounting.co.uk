// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatFlatRate.browser.test.js
// Records on the VAT Flat Rate Scheme fill nothing on the VAT form, and the message leads to the way that does fill: the
// VAT workbook of the same package on the person's own spreadsheet card.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { deflateRawSync } from "zlib";
import JSZip from "jszip";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { FLAT_RATE_PRODUCTS, packageWithFlatRate, workbookOf } from "@app/test-helpers/flatRatePackage.js";
import { withFlatRateScheme } from "@app/services/vatFlatRate.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOK_DIR = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");
const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2025-07-20T12:00:01.000Z", paymentIndicator: "BANK" };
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

const JUNE_QUARTER = { periodStart: "2025-04-01", periodEnd: "2025-06-30" };

// The site signed in with an HMRC grant and a pass, the API answered here; answers the bodies of the returns sent.
async function openVatForm(page, { language = "en", address = "", withoutBundle = false, asksConsent = false } = {}) {
  const sent = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (url.pathname === "/api/v1/bundle") body = { bundles: HELD_DAY_PASS };
      if (url.pathname === "/api/v1/hmrc/vat/return" && route.request().method() === "POST") {
        sent.push(JSON.parse(route.request().postData()));
        body = { receipt: FILED };
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    if (withoutBundle && url.pathname.endsWith("/lib/books-bundle.js")) return route.abort();
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  if (!asksConsent) await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
    sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
  }, language);
  await page.goto(`http://localhost:3000/${language === "cy" ? "cy/" : ""}hmrc/vat/submitVat.html${address}`, { waitUntil: "load" });
  await expect(page.locator("#ownSpreadsheet")).toBeAttached();
  await expect.poll(() => page.evaluate(() => typeof window.saveFormDraft)).toBe("function");
  return sent;
}

const handoffAddress = (handoff) => "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");

async function enterPeriod(page, { periodStart, periodEnd }) {
  await page.fill("#periodStart", periodStart);
  await page.fill("#periodEnd", periodEnd);
}

const drop = (page, name, buffer) => page.locator("#booksImportFile").setInputFiles({ name, mimeType: "application/zip", buffer });

async function expectNothingFilled(page) {
  await expect(page.locator("#vatDueSales")).toHaveValue("");
  await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("");
  expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("typed");
}

// The page reads every workbook of a package in the browser.
const PACKAGE_READ = { timeout: 120_000 };

test.describe("records on the VAT Flat Rate Scheme", () => {
  test.setTimeout(180_000);

  for (const [product, { vatWorkbook }] of Object.entries(FLAT_RATE_PRODUCTS)) {
    test(`a ${product} package fills nothing, and its VAT workbook fills the scheme's boxes as the message says`, async ({ page }) => {
      const packageBytes = await packageWithFlatRate(product, { rate: 12.5, box8Label: 8 });
      const sent = await openVatForm(page);
      await enterPeriod(page, JUNE_QUARTER);
      await drop(page, "package.zip", packageBytes);
      const status = page.locator("#booksImportStatus");
      await expect(status).toHaveText(
        "These records use the VAT Flat Rate Scheme, and Submit cannot work out that return from them yet. Nothing filled. " +
          `Your VAT workbook ${vatWorkbook} has the nine boxes. On the VAT form, open “Your own spreadsheet?” and load ${vatWorkbook}. ` +
          "Choose the sheet VATQtr1, and G9 as the cell that holds box 1.",
        PACKAGE_READ,
      );
      await expectNothingFilled(page);
      // The picture over the message is of the same product, so its caption names the same workbook.
      await expect(page.locator("#vatWorkbookPicture")).toHaveAttribute("data-product", product);
      await expect(page.locator("#vatWorkbookPictureCaption")).toContainText(vatWorkbook);

      await page.locator("#ownSpreadsheet summary").click();
      await page.locator("#ownSpreadsheetFile").setInputFiles({
        name: vatWorkbook,
        mimeType: "application/octet-stream",
        buffer: await workbookOf(packageBytes, vatWorkbook),
      });
      // The tab of the return's quarter is chosen for the person, and another quarter's tab fills nothing.
      await expect(page.locator("#ownSpreadsheetSheet")).toHaveValue("VATQtr1");
      await page.locator("#ownSpreadsheetCell").fill("G9");
      await page.locator("#ownSpreadsheetSheet").selectOption("VATQtr2");
      await page.locator("#ownSpreadsheetFill").click();
      await expect(page.locator("#ownSpreadsheetStatus")).toHaveText(
        "The sheet VATQtr2 is for the quarter that ends on 30 September 2025, and the return ends on 30 June 2025. " +
          "Choose the sheet of the return's quarter. Nothing filled.",
      );
      await expectNothingFilled(page);
      await page.locator("#ownSpreadsheetSheet").selectOption("VATQtr1");
      await page.locator("#ownSpreadsheetFill").click();
      await expect(page.locator("#vatDueSales")).toHaveValue("4,207.50");
      await expect(page.locator("#vatRatesNote")).toHaveText("");
      await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("0.00");
      await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("33,660");
      await expect(page.locator("#vatLoadedLine")).toHaveText(`The boxes are filled from ${vatWorkbook}.`);

      if (await page.locator("#vatNumber").isEditable()) await page.fill("#vatNumber", "123456789");
      await page.check("#declaration");
      await page.locator("#submitBtn").click();
      await expect(page.locator("#receiptDisplay")).toBeVisible();
      expect(sent[0]).toMatchObject({
        ...JUNE_QUARTER,
        vatDueSales: 4207.5,
        totalVatDue: 4207.5,
        netVatDue: 4207.5,
        totalValueSalesExVAT: 33660,
        totalAcquisitionsExVAT: 0,
        fillSource: { route: "own-spreadsheet", fileName: vatWorkbook, ...JUNE_QUARTER },
      });
    });

    test(`a ${product} package at the standard rate fills, and says who does not send its boxes`, async ({ page }) => {
      const packageBytes = await packageWithFlatRate(product, { rate: 0 });
      await openVatForm(page);
      await enterPeriod(page, JUNE_QUARTER);
      await drop(page, "package.zip", packageBytes);
      await expect(page.locator("#vatDueSales")).toHaveValue("5,610.00", PACKAGE_READ);
      await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from package.zip.");
      await page.locator("#vatSchemes summary").click();
      await expect(page.locator("#vatRatesNote")).toBeVisible();
      await expect(page.locator("#vatRatesNote")).toContainText("If your business is on the VAT Flat Rate Scheme, do not send them");
      for (const words of ["“Change the source”", "“Your own spreadsheet?”", vatWorkbook, "G9"])
        await expect(page.locator("#vatRatesNote")).toContainText(words);
    });
  }

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    test(`the reason a chosen file filled nothing comes onto the screen at ${width} pixels, and a change of period moves nothing`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const packageBytes = await packageWithFlatRate("ltd", { rate: 12.5 });
      await openVatForm(page);
      await enterPeriod(page, JUNE_QUARTER);
      await expect(page.locator("#vatWorkbookPictureImage")).toBeVisible();
      await page.locator("#booksImportChoose").evaluate((button) => button.scrollIntoView({ block: "center" }));
      const status = page.locator("#booksImportStatus");
      await drop(page, "package.zip", packageBytes);
      await expect(status).toContainText("Choose the sheet VATQtr1", PACKAGE_READ);
      await expect(status).toBeInViewport({ ratio: 0.99 });

      await page.locator("#periodEnd").evaluate((input) => input.scrollIntoView({ block: "center" }));
      const before = await page.evaluate(() => window.scrollY);
      await page.fill("#periodEnd", "2025-09-30");
      await expect(status).toContainText("Choose the sheet VATQtr2");
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(1);
      await expect(page.locator("#periodEnd")).toBeInViewport();
    });
  }

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 800],
  ]) {
    test(`the reason a chosen file filled nothing stands clear of the open cookie banner at ${width} pixels`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const packageBytes = await packageWithFlatRate("ltd", { rate: 12.5 });
      await openVatForm(page, { asksConsent: true });
      const banner = page.locator("#consent-banner");
      await expect(banner).toBeVisible();
      await enterPeriod(page, JUNE_QUARTER);
      const status = page.locator("#booksImportStatus");
      await expect(page.locator("#vatWorkbookPictureImage")).toBeVisible();
      // The line's place, still empty, is on the screen and under the banner.
      await status.evaluate((line) => line.scrollIntoView({ block: "center" }));
      await page.evaluate(() => {
        const line = document.getElementById("booksImportStatus").getBoundingClientRect();
        window.scrollBy(0, line.top - (window.innerHeight - 20));
      });
      await page.locator("#booksImportFile").setInputFiles({ name: "package.zip", mimeType: "application/zip", buffer: packageBytes });
      await expect(status).toContainText("Choose the sheet VATQtr1", PACKAGE_READ);
      const bottomOf = (locator) => locator.evaluate((node) => node.getBoundingClientRect());
      await expect.poll(async () => (await bottomOf(status)).bottom <= (await bottomOf(banner)).top).toBe(true);
      expect((await bottomOf(status)).top).toBeGreaterThanOrEqual(0);
    });
  }

  test("the reason stands clear of the banner when the screen could hold it only under the banner", async ({ page }) => {
    await openVatForm(page, { asksConsent: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("#consent-banner")).toBeVisible();
    const clear = await page.evaluate(() => {
      const line = document.getElementById("booksImportStatus");
      const banner = document.getElementById("consent-banner");
      line.textContent = "One line. Nothing filled.";
      line.scrollIntoView({ block: "center" });
      window.scrollBy(0, line.getBoundingClientRect().bottom - (window.innerHeight - 10));
      const wasUnder = line.getBoundingClientRect().bottom > banner.getBoundingClientRect().top;
      window.handoffArrival.bringIntoView(line);
      return [wasUnder, line.getBoundingClientRect().bottom <= banner.getBoundingClientRect().top];
    });
    expect(clear).toEqual([true, true]);
  });

  for (const width of [1440, 390, 320]) {
    test(`the button that fills from an own spreadsheet stands 16 pixels from the lines around it at ${width} pixels`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const workbook = await workbookOf(await packageWithFlatRate("ltd", { rate: 12.5 }), "Vatreturns.xlsx");
      await openVatForm(page);
      await enterPeriod(page, JUNE_QUARTER);
      await page.locator("#ownSpreadsheet summary").click();
      await expect(page.locator("#ownSpreadsheetFill")).toBeHidden();
      await page
        .locator("#ownSpreadsheetFile")
        .setInputFiles({ name: "Vatreturns.xlsx", mimeType: "application/octet-stream", buffer: workbook });
      await page.locator("#ownSpreadsheetSheet").selectOption("VATQtr2");
      await page.locator("#ownSpreadsheetCell").fill("G9");
      await page.locator("#ownSpreadsheetFill").click();
      await expect(page.locator("#ownSpreadsheetStatus")).toContainText("Nothing filled");
      const box = (id) => page.locator(id).evaluate((node) => node.getBoundingClientRect().toJSON());
      const [cell, button, line] = [await box("#ownSpreadsheetCell"), await box("#ownSpreadsheetFill"), await box("#ownSpreadsheetStatus")];
      expect(button.top - cell.bottom).toBeGreaterThanOrEqual(16);
      expect(line.top - button.bottom).toBeGreaterThanOrEqual(16);
      expect(button.left).toBe(cell.left);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test("the VAT workbook alone on the first card says the same, before a period is chosen too", async ({ page }) => {
    const workbook = await workbookOf(await packageWithFlatRate("ltd", { rate: 12.5 }), "Vatreturns.xlsx");
    await openVatForm(page);
    await drop(page, "my vat.xlsx", workbook);
    await expect(page.locator("#booksImportStatus")).toContainText("Choose the sheet of your quarter, from VATQtr1 to VATQtr5");
    await expectNothingFilled(page);
    await enterPeriod(page, JUNE_QUARTER);
    await expect(page.locator("#booksImportStatus")).toContainText("Choose the sheet VATQtr1");
    await expectNothingFilled(page);
  });

  for (const [language, words, dropped] of [
    ["en", "If your business is on the VAT Flat Rate Scheme, do not send them", "a DIYA-GL book"],
    ["cy", "Os yw’ch busnes ar Gynllun Cyfradd Unffurf TAW, peidiwch â’u hanfon", "a link"],
  ]) {
    test(`boxes from ${dropped} that does not name the scheme say who does not send them (${language})`, async ({ page }) => {
      const figures = { vatDueSales: 1, vatDueAcquisitions: 0, vatReclaimedCurrPeriod: 0, totalValueSalesExVAT: 5 };
      const others = { totalValuePurchasesExVAT: 0, totalValueGoodsSuppliedExVAT: 0, totalAcquisitionsExVAT: 0 };
      const link = { kind: "vat", route: "mcp-link", sourceFileName: "harbour", packageVersion: "1.0.0", period: JUNE_QUARTER };
      const isLink = dropped === "a link";
      const address = isLink ? handoffAddress({ ...link, figures: { ...figures, ...others } }) : "";
      await openVatForm(page, { language, address });
      const note = page.locator("#vatRatesNote");
      if (!isLink) {
        await expect(note).toHaveText("");
        await enterPeriod(page, JUNE_QUARTER);
        const zip = new JSZip();
        for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(BOOK_DIR, name)));
        await drop(page, "book.zip", await zip.generateAsync({ type: "nodebuffer" }));
      }
      await expect(page.locator("#vatDueSales")).not.toHaveValue("");
      await page.locator("#vatSchemes summary").click();
      await expect(note).toBeVisible();
      await expect(note).toContainText(words);
      await page.fill("#periodEnd", "");
      await expect(page.locator("#vatSchemes")).toBeHidden();
      await expect(note).toHaveText("");
    });
  }

  test("a link whose DIYA-GL book needs the books bundle, which does not load, says to load the page again", async ({ page }) => {
    const { book, lines } = loadDiyaGlData(BOOK_DIR);
    const carried = { format: "diya-gl", version: 1, product: "ltd", book: withFlatRateScheme(book), lines: lines.slice(0, 3) };
    const names = ["vatDueSales", "vatDueAcquisitions", "vatReclaimedCurrPeriod", "totalValueSalesExVAT", "totalValuePurchasesExVAT"];
    const figures = Object.fromEntries([...names, "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"].map((field) => [field, 1]));
    const link = {
      kind: "vat",
      sourceFileName: "harbour.diya-gl.zip",
      packageVersion: "1.0.0",
      period: JUNE_QUARTER,
      product: "ltd",
      figures,
    };
    const bookDeflated = deflateRawSync(Buffer.from(JSON.stringify(carried), "utf8")).toString("base64url");
    await openVatForm(page, { address: handoffAddress({ ...link, bookDeflated }), withoutBundle: true });
    await expect(page.locator("#handoffArrival")).toContainText("Load the page again to put them in.");
    await expect(page.locator("#handoffArrival")).not.toContainText("file it");
    await expectNothingFilled(page);
  });

  for (const [language, words, nothing] of [
    [
      "en",
      "is on the VAT Flat Rate Scheme and gives no flat rate percentage, so its VAT return cannot be worked out",
      "The figures sent to this form filled nothing.",
    ],
    [
      "cy",
      "ar Gynllun Cyfradd Unffurf TAW ac nid yw’n rhoi canran cyfradd unffurf",
      "Ni lenwodd y ffigurau a anfonwyd i’r ffurflen hon ddim.",
    ],
  ]) {
    test(`a link that carries a DIYA-GL book on the scheme with no percentage fills nothing (${language})`, async ({ page }) => {
      const { book, lines } = loadDiyaGlData(BOOK_DIR);
      const carried = { format: "diya-gl", version: 1, product: "ltd", book: withFlatRateScheme(book), lines };
      const handoff = {
        kind: "vat",
        sourceFileName: "harbour.diya-gl.zip",
        packageVersion: "1.0.0",
        period: JUNE_QUARTER,
        product: "ltd",
        bookDeflated: deflateRawSync(Buffer.from(JSON.stringify(carried), "utf8")).toString("base64url"),
        figures: Object.fromEntries(
          [
            "vatDueSales",
            "vatDueAcquisitions",
            "vatReclaimedCurrPeriod",
            "totalValueSalesExVAT",
            "totalValuePurchasesExVAT",
            "totalValueGoodsSuppliedExVAT",
            "totalAcquisitionsExVAT",
          ].map((field) => [field, 1]),
        ),
      };
      await openVatForm(page, { language, address: handoffAddress(handoff) });
      await expect(page.locator("#booksImportStatus")).toBeVisible();
      await expect(page.locator("#booksImportStatus")).toContainText(words);
      await expectNothingFilled(page);
      // The top of the page, where the reader stands, says so and leads to the reason, with no return named to file.
      const arrival = page.locator("#handoffArrival");
      await expect(arrival).toBeInViewport();
      await expect(arrival).toContainText(nothing);
      await expect(arrival).not.toContainText("£");
      await expect(page.locator("#booksImportStatus")).not.toBeInViewport();
      await arrival.getByRole("link").click();
      await expect(page.locator("#booksImportStatus")).toBeInViewport({ ratio: 0.99 });
    });
  }
});
