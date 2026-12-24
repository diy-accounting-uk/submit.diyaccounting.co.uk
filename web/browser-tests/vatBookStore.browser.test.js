// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatBookStore.browser.test.js
// The DIYA-GL book travels with the VAT figures: each book the VAT form reads or receives is kept in
// this browser under its bookId, the fill record carries the bookId and the product, and the link back
// opens the book whole in the Accounting area through "#book=", or offers it as a download when it is too long.
// The book travels compressed with deflate-raw both ways: "bookDeflated" in the hand-off, the whole "#book=" JSON back.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { readBookSource, writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { FILLED_BOXES, vatBoxText } from "./vatBoxesFromRecords.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOKS_DIR = path.join(process.cwd(), "mcp/test/fixtures");
const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2026-04-20T12:00:01.000Z", paymentIndicator: "BANK" };
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/vat-book-store";
const QUARTER = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };
const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl/package.json"), "utf8"),
).version;

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

// A company book's year as its DIYA-GL zip. A comment of random bytes on each line does not compress, so
// it sets the length of the book's link.
async function bookZip(directory, { commentBytes = 0 } = {}) {
  const kept = fs
    .readFileSync(path.join(BOOKS_DIR, directory, "lines.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) =>
      commentBytes ? JSON.stringify({ ...JSON.parse(line), lineItemComment: randomBytes(commentBytes).toString("hex") }) : line,
    );
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(BOOKS_DIR, directory, "book.toml")));
  zip.file("lines.jsonl", `${kept.join("\n")}\n`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function readInTestProcess(fileName, bytes) {
  return readBookSource(new Uint8Array(bytes), fileName, { products: PRODUCTS });
}

function deflated(value) {
  return deflateRawSync(Buffer.from(JSON.stringify(value), "utf8")).toString("base64url");
}

// The figures a DIYA-GL page sends for a quarter, with the whole year's book as the diya-gl download writes it, compressed.
async function yearHandoff(extra = {}) {
  const source = await readInTestProcess("brickwork.diya-gl.zip", await bookZip("brickwork-pro-ltd-vat"));
  const derived = await deriveVatReturn(source.book, source.lines, { periodEnd: QUARTER.periodEnd });
  return {
    source,
    handoff: {
      kind: "vat",
      sourceFileName: "brickwork.diya-gl.zip",
      packageVersion: PACKAGE_VERSION,
      period: { periodStart: derived.periodStart, periodEnd: derived.periodEnd },
      figures: Object.fromEntries(FILLED_BOXES.map((id) => [id, derived.hmrc[id]])),
      bookId: "brickwork_Book-01",
      product: "ltd",
      bookDeflated: deflated(JSON.parse(writeBookJson(source.book, source.lines))),
      ...extra,
    },
  };
}

function toFragment(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
}

// The query of a book address, as an object in its order.
function queryOf(href) {
  return Object.fromEntries(new URL(href, VAT_URL).searchParams);
}

// The JSON a "#book=" address carries, inflated.
function carriedBook(href) {
  const [, payload] = href.split("#book=");
  expect(payload.length).toBeLessThanOrEqual(1000000);
  return JSON.parse(inflateRawSync(Buffer.from(payload, "base64url")).toString("utf8"));
}

function bookOf(handoff) {
  return JSON.parse(inflateRawSync(Buffer.from(handoff.bookDeflated, "base64url")).toString("utf8"));
}

function keptBooks(page) {
  return page.evaluate(async () => (await import("/lib/book-store.js")).listBooks());
}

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
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    sessionStorage.setItem("hmrcGrantId", grantId);
    sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
  }, GRANT_ID);
  return sent;
}

async function openForm(page) {
  const sent = await serveSite(page);
  await page.goto(VAT_URL, { waitUntil: "load" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
  await page.fill("#vatNumber", "376543219");
  await page.fill("#periodEnd", QUARTER.periodEnd);
  return sent;
}

async function dropFile(page, name, buffer) {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType: "application/zip", buffer });
  await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes", { timeout: 120_000 });
}

async function submitReturn(page, sent) {
  await page.check("#declaration");
  await page.locator("#submitBtn").click();
  await expect(page.locator("#receiptDisplay")).toBeVisible();
  return sent[0].fillSource;
}

test.describe("the DIYA-GL book travels with the VAT figures", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("a package dropped on the VAT form is kept with a new bookId, and its link opens it whole in the Accounting area", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const source = await readInTestProcess("brickwork.diya-gl.zip", await bookZip("brickwork-pro-ltd-vat"));
    const { zip, filename } = await savePackageZip(source.book, source.lines, {});
    const sent = await openForm(page);

    await dropFile(page, filename, Buffer.from(zip));

    const books = await keptBooks(page);
    expect(books).toHaveLength(1);
    const [kept] = books;
    expect(kept).toMatchObject({ product: "ltd", source: "package" });
    expect(kept.bookId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(kept.book).toMatchObject({ format: "diya-gl", product: "ltd" });
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({ bookId: kept.bookId, product: "ltd" });

    const link = page.locator("#vatOpenFilledBookLink");
    await expect(link).toHaveText("Change the figures in your DIYA-GL book");
    const href = await link.getAttribute("href");
    expect(href.startsWith("/accounting/ltd.html?return=vat&")).toBe(true);
    const formPeriod = { from: await page.inputValue("#periodStart"), to: await page.inputValue("#periodEnd") };
    expect(queryOf(href)).toEqual({ return: "vat", ...formPeriod });
    expect(carriedBook(href)).toEqual({ bookId: kept.bookId, product: "ltd", book: kept.book });

    expect(await submitReturn(page, sent)).toMatchObject({ route: "spreadsheet", bookId: kept.bookId, product: "ltd" });
    const filedLink = page.locator("#filedOpenBookLink");
    await expect(filedLink).toHaveText("Open it in your DIYA-GL book");
    const filedHref = await filedLink.getAttribute("href");
    expect(filedHref.startsWith("/accounting/ltd.html#book=")).toBe(true);
    expect(carriedBook(filedHref)).toEqual(carriedBook(href));
  });

  test("a hand-off with a bookId and a whole year's book keeps one record that round-trips, and a second with the same bookId keeps both", async ({
    page,
  }) => {
    const { handoff, source } = await yearHandoff();
    expect(toFragment(handoff).length).toBeLessThanOrEqual(32768 + "#books=".length);
    const sent = await serveSite(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    let books = await keptBooks(page);
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ bookId: "brickwork_Book-01", product: "ltd", source: "handoff", book: bookOf(handoff) });
    const href = await page.locator("#vatOpenFilledBookLink").getAttribute("href");
    expect(queryOf(href)).toEqual({ return: "vat", from: QUARTER.periodStart, to: QUARTER.periodEnd });
    const carried = carriedBook(href);
    expect(carried).toEqual({ bookId: "brickwork_Book-01", product: "ltd", book: bookOf(handoff) });
    expect(`${JSON.stringify(carried.book, null, 2)}\n`).toBe(writeBookJson(source.book, source.lines));

    const bookSent = bookOf(handoff);
    const renamed = {
      ...bookSent,
      book: { ...bookSent.book, entityInformation: { ...bookSent.book.entityInformation, name: "Brickwork Renamed Ltd" } },
    };
    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment({ ...handoff, bookDeflated: deflated(renamed) }), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    books = await keptBooks(page);
    expect(books).toHaveLength(2);
    expect(books.find(({ bookId }) => bookId === "brickwork_Book-01").book).toEqual(renamed);
    const moved = books.find(({ bookId }) => bookId !== "brickwork_Book-01");
    expect(moved).toMatchObject({ product: "ltd", source: "handoff", book: bookSent });
    expect(moved.bookId).toMatch(/^[0-9a-f-]{36}$/);

    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment({ ...handoff, bookDeflated: deflated(renamed) }), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await keptBooks(page)).toHaveLength(2);

    await page.fill("#vatNumber", "376543219");
    expect(await submitReturn(page, sent)).toMatchObject({ route: "diya-gl-book", bookId: "brickwork_Book-01", product: "ltd" });
  });

  test("a hand-off with a bookId and a product but no book links to the book in the Accounting area by its id", async ({ page }) => {
    const { handoff } = await yearHandoff({ bookDeflated: undefined });
    await serveSite(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");

    expect(await keptBooks(page)).toEqual([]);
    await expect(page.locator("#vatOpenFilledBookLink")).toHaveAttribute(
      "href",
      "/accounting/ltd.html?open=brickwork_Book-01&return=vat&from=2026-01-01&to=2026-03-31",
    );
  });

  test("a fill from the quick entry links back to the quick entry for the form's period, and new figures handed back replace the old", async ({
    page,
  }) => {
    const { handoff } = await yearHandoff({ route: "summary-entry" });
    await serveSite(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#vatFillSourceLine")).toContainText("From the quarter's totals you entered");
    const link = page.locator("#vatOpenFilledBookLink");
    await expect(link).toHaveText("Change the figures in your DIYA-GL book");
    await expect(link).not.toHaveAttribute("target", /.+/);
    const href = await link.getAttribute("href");
    expect(href.startsWith("/accounting/ltd.html?summary=vat&from=2026-01-01&to=2026-03-31&return=vat#book=")).toBe(true);
    expect(carriedBook(href)).toEqual({ bookId: "brickwork_Book-01", product: "ltd", book: bookOf(handoff) });

    // The DIYA-GL page hands the changed totals back to the form in the same tab: a new page load.
    await page.goto("about:blank");
    const { vatDueSales, totalValueSalesExVAT } = handoff.figures;
    const changed = { ...handoff.figures, vatDueSales: vatDueSales + 100, totalValueSalesExVAT: totalValueSalesExVAT + 500 };
    const book = bookOf(handoff);
    const sale = book.lines.find((line) => line.sourceJournalID === "sales" && line.postingDate >= QUARTER.periodStart);
    const changedBook = { ...book, lines: [...book.lines, { ...sale, entryNumber: "TXN-9001", amount: 600 }] };
    await page.goto(VAT_URL + toFragment({ ...handoff, figures: changed, bookDeflated: deflated(changedBook) }), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    await expect(page.locator("#vatDueSales")).toHaveValue(vatBoxText("vatDueSales", changed.vatDueSales));
    await expect(page.locator("#vatPeriodNote")).toHaveText("");
    await expect(page.locator("#totalVatDue")).toHaveValue(vatBoxText("totalVatDue", changed.vatDueSales + changed.vatDueAcquisitions));
    await expect(page.locator("#periodStart")).toHaveValue(QUARTER.periodStart);
    await expect(page.locator("#periodEnd")).toHaveValue(QUARTER.periodEnd);
    await expect(page.locator("#vatOpenFilledBookLink")).toHaveText("Change the figures in your DIYA-GL book");
  });

  test("each book field that fails its check is left out, and the figures still fill", async ({ page }) => {
    const { handoff } = await yearHandoff({ bookId: "not an id!", product: "partnership", bookDeflated: "not-deflated-text" });
    const sent = await serveSite(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    await expect(page.locator("#vatDueSales")).toHaveValue(vatBoxText("vatDueSales", handoff.figures.vatDueSales));

    expect(await keptBooks(page)).toEqual([]);
    await expect(page.locator("#vatOpenFilledBookLink")).toHaveCount(0);
    await page.fill("#vatNumber", "376543219");
    const fillSource = await submitReturn(page, sent);
    expect(fillSource).not.toHaveProperty("bookId");
    expect(fillSource).not.toHaveProperty("product");

    const { handoff: partly } = await yearHandoff({ product: "partnership" });
    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment(partly), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({ bookId: "brickwork_Book-01" });
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).not.toHaveProperty("product");
  });

  test("a book too long for a link to diya-gl.co.uk opens whole in the Accounting area", async ({ page }) => {
    await openForm(page);

    await dropFile(page, "brickwork-year.diya-gl.zip", await bookZip("brickwork-pro-ltd-vat", { commentBytes: 200 }));

    const [kept] = await keptBooks(page);
    const link = page.locator("#vatOpenFilledBookLink");
    await expect(link).toHaveText("Change the figures in your DIYA-GL book");
    const href = await link.getAttribute("href");
    expect(href.startsWith("/accounting/ltd.html?return=vat&")).toBe(true);
    expect(href.split("#book=")[1].length).toBeGreaterThan(32768);
    expect(carriedBook(href)).toEqual({ bookId: kept.bookId, product: "ltd", book: kept.book });
  });

  test("a book still too long for a link after compression is offered as a download of the DIYA-GL book", async ({ page }) => {
    await openForm(page);

    await dropFile(page, "brickwork-year.diya-gl.zip", await bookZip("brickwork-pro-ltd-vat", { commentBytes: 6000 }));

    const [kept] = await keptBooks(page);
    expect(kept).toMatchObject({ product: "ltd", source: "book-file" });
    const link = page.locator("#vatOpenFilledBookLink");
    await expect(link).toHaveText("Download the DIYA-GL book");
    await expect(link).toHaveAttribute("download", "brickwork-year.diya-gl.json");
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(JSON.parse(fs.readFileSync(await download.path(), "utf8"))).toEqual(kept.book);
  });

  for (const width of [1440, 390, 320]) {
    test(`the link back to the book passes axe and fits the page at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const { handoff } = await yearHandoff();
      await serveSite(page);

      await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
      await expect(page.locator("#vatOpenFilledBookLink")).toBeVisible();

      await page.addScriptTag({ path: AXE_CORE_PATH });
      const results = await page.evaluate(
        async (tags) => window.axe.run("#vatFillSourceDetail", { runOnly: { type: "tag", values: tags } }),
        WCAG_TAGS,
      );
      expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.locator("#vatFillSourceDetail").screenshot({ path: `${SCREENSHOT_DIR}/book-link-${width}.png` });
    });
  }
});
