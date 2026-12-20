// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatFillSource.browser.test.js
// The record of how a VAT return's boxes were filled: the route a file, a DIYA-GL page's hand-off or an
// assistant's link sets, the return sent with it, and the line the receipt shows in each language.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOKS_DIR = path.join(process.cwd(), "mcp/test/fixtures");
const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2026-04-20T12:00:01.000Z", paymentIndicator: "BANK" };
const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl/package.json"), "utf8"),
).version;
const VAT_BOX_IDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function zippedBook(directory) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(BOOKS_DIR, directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(BOOKS_DIR, directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

async function readInTestProcess(fileName, bytes) {
  return readBookSource(new Uint8Array(bytes), fileName, { products: PRODUCTS });
}

async function chooseFile(page, name, buffer, mimeType = "application/zip") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType, buffer });
}

function toFragment(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
}

async function vatHandoffFor(directory, periodEnd) {
  const source = await readInTestProcess("book.diya-gl.zip", await zippedBook(directory));
  const derived = await deriveVatReturn(source.book, source.lines, { periodEnd });
  const figures = Object.fromEntries(VAT_BOX_IDS.map((id) => [id, derived.hmrc[id]]));
  return {
    derived,
    handoff: {
      kind: "vat",
      sourceFileName: "brickwork.diya-gl.zip",
      packageVersion: PACKAGE_VERSION,
      period: { periodStart: derived.periodStart, periodEnd: derived.periodEnd },
      figures,
    },
  };
}

// The real site signed in with an HMRC grant and a pass, the API answered here; answers the bodies of the returns sent.
async function serveSite(page) {
  const sent = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (url.pathname === "/api/v1/bundle") body = { bundles: HELD_DAY_PASS };
      if (url.pathname === "/api/v1/hmrc/vat/return" && route.request().method() === "POST") {
        sent.push(JSON.parse(route.request().postData()));
        body = { receipt: FILED, receiptId: `2026-04-20T12:00:01.000Z-${FILED.formBundleNumber}` };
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
  await page.addInitScript((grantId) => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    sessionStorage.setItem("hmrcGrantId", grantId);
    sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
  }, GRANT_ID);
  return sent;
}

test.describe("the route figures sent in the URL fragment record", () => {
  test("the VAT figures record their route: a DIYA-GL book page names none, an assistant's link names mcp-link", async ({ page }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveSite(page);
    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({
      route: "diya-gl-book",
      fileName: "brickwork.diya-gl.zip",
      periodEnd: "2026-03-31",
    });

    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment({ ...handoff, route: "mcp-link" }), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("mcp-link");
  });

  test("a fragment naming a route this site does not know is refused and nothing fills", async ({ page }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveSite(page);

    await page.goto(VAT_URL + toFragment({ ...handoff, route: "pasted" }), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText('the route "pasted" is not one this site knows');
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });
});

test.describe("the source of a VAT return's figures, from the fill to the receipt", () => {
  async function openFilingPage(page) {
    const sent = await serveSite(page);
    await page.goto(VAT_URL, { waitUntil: "load" });
    await expect(page.locator("#booksImportFile")).toBeAttached();
    return sent;
  }

  async function sha256Of(buffer) {
    const { createHash } = await import("node:crypto");
    return createHash("sha256").update(buffer).digest("hex");
  }

  test("a return filled from a spreadsheet package is sent with its source and shows it on the receipt", async ({ page }) => {
    test.setTimeout(180000);
    const source = await readInTestProcess("brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    const { zip, filename } = await savePackageZip(source.book, source.lines, {});
    const sent = await openFilingPage(page);
    await page.fill("#vatNumber", "123456789");
    await page.fill("#periodEnd", "2026-03-31");

    await chooseFile(page, filename, Buffer.from(zip));
    await expect(page.locator("#booksImportStatus")).toContainText(`Filled the nine boxes from ${filename}`, { timeout: 120000 });
    await page.check("#declaration");
    await page.locator("#submitBtn").click();

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].fillSource).toMatchObject({
      route: "spreadsheet",
      fileName: filename,
      fileSha256: await sha256Of(Buffer.from(zip)),
      periodEnd: "2026-03-31",
    });
    expect(sent[0].fillSource.diyaGlVersion).toMatch(/^\d+\.\d+\.\d+/);
    await expect(page.locator("#filedFillSource")).toContainText(`From your spreadsheet ${filename}`);
    await expect(page.locator("#filedFillSource")).not.toContainText("DIYA-GL");
  });

  test("a box the person changes after a fill sends the return as typed", async ({ page }) => {
    const sent = await openFilingPage(page);
    await page.fill("#vatNumber", "123456789");
    await page.fill("#periodEnd", "2026-03-31");
    await chooseFile(page, "brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("diya-gl-book");

    await page.fill("#vatDueSales", "1");
    await page.check("#declaration");
    await page.locator("#submitBtn").click();

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent[0].fillSource).toEqual({ route: "typed" });
    await expect(page.locator("#filedFillSource")).toHaveText("Typed on the form.");
  });

  test("the stored receipt shows where the figures came from, in English and in Welsh", async ({ browser }) => {
    const receipt = {
      ...FILED,
      vrn: "123456789",
      receiptKind: "vat-return",
      fillSource: { route: "spreadsheet", fileName: "Vatreturns.xlsx", fileSha256: "e".repeat(64) },
    };
    for (const [language, words] of [
      ["en", "From your spreadsheet Vatreturns.xlsx."],
      ["cy", "O’ch taenlen Vatreturns.xlsx."],
    ]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
        if (url.pathname.startsWith("/api/v1/hmrc/receipt/")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(receipt) });
        }
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
        const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          return route.fulfill({
            status: 200,
            contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
            body: fs.readFileSync(filePath),
          });
        }
        return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
      });
      await page.addInitScript((chosen) => {
        localStorage.setItem("siteLanguage", chosen);
        localStorage.setItem("cognitoIdToken", "test-id-token");
      }, language);
      await page.goto("http://localhost:3000/hmrc/receipt/receipts.html?receipt=2026-04-20T12%3A00%3A01.000Z-123456789012.json", {
        waitUntil: "load",
      });
      await expect(page.locator("#receiptContent"), language).toContainText(words);
      await expect(page.locator("#receiptContent"), language).toContainText("e".repeat(64));
      await context.close();
    }
  });
});
