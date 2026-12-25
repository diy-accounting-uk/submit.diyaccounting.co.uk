// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/receiptBook.browser.test.js
// A VAT return filled from a DIYA-GL book links the book from its receipt and from its row of the
// receipts list. The receipt says once that a copy kept only in this browser can go; the list says it
// once above the table. diya-gl-book.html opens Submit's copy, or says this browser holds none.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/receipt-book";
const SENTENCE =
  "A copy of your DIYA-GL book kept only in this browser can be deleted by the browser: Safari deletes a site's stored data after 7 days with no visit, and any browser deletes it when you clear its site data.";

const BOOK_ID = "harbour_Book-01";
const KEPT_BOOK = {
  format: "diya-gl",
  version: 1,
  product: "ltd",
  book: { entityInformation: { name: "Harbour Café Ltd" } },
  lines: [{ entryNumber: "TXN-0001", postingDate: "2026-01-05", amount: 1200 }],
};
// Lines whose words do not repeat, so that the link holds well over 32,768 characters.
const LONG_BOOK = {
  ...KEPT_BOOK,
  lines: Array.from({ length: 300 }, (_, index) => ({
    ...KEPT_BOOK.lines[0],
    detailComment: `${index} ${randomBytes(100).toString("hex")}`,
  })),
};
const RECEIPT_NAME = "2026-04-20T12:00:01.000Z-123456789012.json";
const VAT_RECEIPT = {
  processingDate: "2026-04-20T12:00:01.000Z",
  paymentIndicator: "BANK",
  formBundleNumber: "123456789012",
  vrn: "123456789",
  fillSource: { route: "diya-gl-book", fileName: "harbour.diya-gl.zip", bookId: BOOK_ID, product: "ltd" },
};
const LISTED = [
  {
    name: RECEIPT_NAME,
    receiptId: RECEIPT_NAME.replace(".json", ""),
    timestamp: "2026-04-20T12:00:01.000Z",
    formBundleNumber: "123456789012",
    kind: null,
    receiptKind: "vat-return",
    vrn: "123456789",
    book: { bookId: BOOK_ID, product: "ltd" },
  },
  {
    name: "2026-01-20T12:00:01.000Z-123456789000.json",
    receiptId: "2026-01-20T12:00:01.000Z-123456789000",
    timestamp: "2026-01-20T12:00:01.000Z",
    formBundleNumber: "123456789000",
    kind: null,
    receiptKind: "vat-return",
    vrn: "123456789",
  },
];

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function serveSite(page, { receipts = LISTED, signedIn = true } = {}) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (url.pathname === "/api/v1/hmrc/receipt") body = { receipts };
      if (decodeURIComponent(url.pathname) === `/api/v1/hmrc/receipt/${RECEIPT_NAME}`) body = VAT_RECEIPT;
      if (url.pathname === "/api/v1/bundle") body = { bundles: [] };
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
  await page.addInitScript((withToken) => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("consent.analytics", "declined");
    if (!withToken) return;
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
  }, signedIn);
}

// Keeps the book in this browser, as the VAT form does when the return is filled from it.
async function keepBook(page, book = KEPT_BOOK) {
  await page.goto(`${SITE}/diya-gl-book.html`, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    async ({ bookId, book }) => (await import("/lib/book-store.js")).saveBook({ bookId, product: "ltd", book, source: "handoff" }),
    { bookId: BOOK_ID, book },
  );
}

function carried(href) {
  return JSON.parse(inflateRawSync(Buffer.from(href.split("#book=")[1], "base64url")).toString("utf8"));
}

async function axeViolations(page, selector) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(async ({ include, tags }) => window.axe.run(include, { runOnly: { type: "tag", values: tags } }), {
    include: selector,
    tags: WCAG_TAGS,
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

const openReceipt = (page) => page.goto(`${SITE}/hmrc/receipt/receipts.html?receipt=${RECEIPT_NAME}`, { waitUntil: "domcontentloaded" });

test.describe("the receipts list and a receipt link the DIYA-GL book", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("the list says once, above the table, that a browser copy can go, and links the book of each row that has one", async ({ page }) => {
    await serveSite(page);
    await page.goto(`${SITE}/hmrc/receipt/receipts.html`, { waitUntil: "domcontentloaded" });

    const note = page.locator("#receiptsBookNote");
    await expect(note).toBeVisible();
    await expect(note).toContainText(SENTENCE);
    await expect(page.getByText("Safari deletes a site's stored data")).toHaveCount(1);
    const [noteBox, tableBox] = [await note.boundingBox(), await page.locator("#receiptsTable").boundingBox()];
    expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(tableBox.y);

    const bookLinks = page.locator("#receiptsTable .receipt-book-link");
    await expect(bookLinks).toHaveCount(1);
    await expect(bookLinks).toHaveText("DIYA-GL book");
    await expect(bookLinks).toHaveAttribute("href", `/accounting/ltd.html?open=${BOOK_ID}`);
  });

  for (const width of [1440, 320]) {
    test(`at ${width} px the book link stands apart from the download arrow and keeps its words on one line`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page);
      await page.goto(`${SITE}/hmrc/receipt/receipts.html`, { waitUntil: "domcontentloaded" });
      const link = page.locator("#receiptsTable .receipt-book-link");
      await expect(link).toBeVisible();
      const placed = await link.evaluate((bookLink) => {
        const arrow = bookLink.previousElementSibling.getBoundingClientRect();
        const box = bookLink.getBoundingClientRect();
        const lineHeight = parseFloat(getComputedStyle(bookLink).lineHeight);
        const sameLine = Math.abs(box.top - arrow.top) < 4;
        return { gap: sameLine ? box.left - arrow.right : null, lines: Math.round(box.height / lineHeight) };
      });
      if (placed.gap !== null) expect(placed.gap).toBeGreaterThanOrEqual(8);
      expect(placed.lines).toBe(1);
    });
  }

  test("a list with no book shows no sentence", async ({ page }) => {
    await serveSite(page, { receipts: [LISTED[1]] });
    await page.goto(`${SITE}/hmrc/receipt/receipts.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#receiptsTable")).toBeVisible();
    await expect(page.locator("#receiptsBookNote")).toBeHidden();
  });

  test("a receipt whose book this browser holds opens it, downloads it and the spreadsheet, and offers Resident Pro", async ({ page }) => {
    await serveSite(page);
    await keepBook(page);
    await openReceipt(page);

    const section = page.locator("#receiptBook");
    await expect(section.locator("#receiptBookBrowserCopy")).toHaveText(SENTENCE);
    const open = section.locator("#receiptBookOpen");
    await expect(open).toHaveText("Open it in your DIYA-GL book");
    expect(carried(await open.getAttribute("href"))).toEqual({ bookId: BOOK_ID, product: "ltd", book: KEPT_BOOK });
    expect(await open.getAttribute("href")).toMatch(/^\/accounting\/ltd\.html#book=/);

    const download = section.locator("#receiptBookDownload");
    await expect(download).toHaveText("Download the DIYA-GL book");
    await expect(download).toHaveAttribute("download", "harbour.diya-gl.json");
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    expect(JSON.parse(fs.readFileSync(await file.path(), "utf8"))).toEqual(KEPT_BOOK);

    const spreadsheet = section.locator("#receiptBookSpreadsheet");
    await expect(spreadsheet).toHaveText("Download your spreadsheet again");
    expect(await spreadsheet.getAttribute("href")).toMatch(/^\/accounting\/ltd\.html\?download=package#book=/);
    await expect(section.locator("#receiptBookResidentPro")).toHaveText("Keep your DIYA-GL books in your account with Resident Pro");
    expect(await section.locator("#receiptBookResidentPro").getAttribute("href")).toBe("../../bundles.html");
  });

  test("a receipt whose book this browser no longer holds links Submit's book page, which says so", async ({ page }) => {
    await serveSite(page);
    await openReceipt(page);

    const section = page.locator("#receiptBook");
    await expect(section.locator("#receiptBookOpen")).toHaveAttribute("href", `/accounting/ltd.html?open=${BOOK_ID}`);
    const pageHref = `../../diya-gl-book.html?bookId=${BOOK_ID}&product=ltd`;
    await expect(section.locator("#receiptBookDownload")).toHaveAttribute("href", pageHref);
    await expect(section.locator("#receiptBookSpreadsheet")).toHaveAttribute("href", pageHref);

    await section.locator("#receiptBookDownload").click();
    await expect(page.locator("#bookMissingHeading")).toHaveText(
      "DIY Accounting Submit holds no copy of this DIYA-GL book in this browser",
    );
    await expect(page.locator("#bookMissingOpenInAccounting")).toHaveText("Open a DIYA-GL book file in Accounting");
    await expect(page.locator("#bookMissingOpenInAccounting")).toHaveAttribute("href", "/accounting/ltd.html");
    await expect(page.locator("#bookMissing").getByText("diya-gl.co.uk")).toHaveCount(2);
    for (const line of await page.locator("#bookMissing").getByText("diya-gl.co.uk").all()) await expect(line).toBeHidden();
    await expect(page.locator("#bookMissingResidentPro")).toHaveAttribute("href", "bundles.html");
    await expect(page.locator("#bookKept")).toBeHidden();
  });

  test("Submit's book page opens its copy, and a link that names no book says so", async ({ page }) => {
    await serveSite(page);
    await keepBook(page);
    await page.goto(`${SITE}/diya-gl-book.html?bookId=${BOOK_ID}&product=ltd`, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#bookKeptHeading")).toHaveText("DIY Accounting Submit has a copy of this DIYA-GL book");
    expect(carried(await page.locator("#keptBookOpen").getAttribute("href"))).toEqual({ bookId: BOOK_ID, product: "ltd", book: KEPT_BOOK });
    await expect(page.locator("#keptBookOpen")).toHaveAttribute("href", /^\/accounting\/ltd\.html#book=/);
    await expect(page.locator("#bookKept")).toContainText("Open it in Accounting, or download it.", { useInnerText: true });
    await expect(page.locator("#bookKept")).not.toContainText("diya-gl.co.uk", { useInnerText: true });
    await expect(page.locator("#keptBookDownload")).toHaveAttribute("download", "book.diya-gl.json");
    await expect(page.locator("#bookMissing")).toBeHidden();

    await page.goto(`${SITE}/diya-gl-book.html?bookId=bad%20id&product=ltd`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#bookNotNamedHeading")).toHaveText("This link names no DIYA-GL book");
  });

  test("the Welsh book page says in Welsh that this browser holds no copy", async ({ page }) => {
    await serveSite(page);
    await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
    await page.goto(`${SITE}/cy/diya-gl-book.html?bookId=${BOOK_ID}&product=se`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#bookMissingHeading")).toHaveText(
      "Nid oes gan DIY Accounting Submit gopi o’r llyfr DIYA-GL hwn yn y porwr hwn",
    );
    await expect(page.locator("#bookMissingOpenInAccounting")).toHaveText("Agor ffeil llyfr DIYA-GL yn yr adran Cyfrifyddu");
    await expect(page.locator("#bookMissingOpenInAccounting")).toHaveAttribute("href", "/accounting/se.html");
    await expect(page.locator("#bookMissingOpenFile")).toBeHidden();
  });

  test("signed out, Submit's book page names and links diya-gl.co.uk, with a copy and with none", async ({ page }) => {
    await serveSite(page, { signedIn: false });
    await keepBook(page);
    await page.goto(`${SITE}/diya-gl-book.html?bookId=${BOOK_ID}&product=ltd`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#keptBookOpen")).toHaveAttribute("href", /^https:\/\/diya-gl\.co\.uk\/ltd\.html#book=/);
    await expect(page.locator("#keptBookSpreadsheet")).toHaveAttribute(
      "href",
      /^https:\/\/diya-gl\.co\.uk\/ltd\.html\?download=package#book=/,
    );
    await expect(page.locator("#bookKept")).toContainText("Open it on diya-gl.co.uk, or download it.", { useInnerText: true });
    await expect(page.locator("#bookKept")).not.toContainText("in Accounting", { useInnerText: true });

    await page.goto(`${SITE}/diya-gl-book.html?bookId=other_Book-02&product=se`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#bookMissingOpenFile")).toHaveText("Open a DIYA-GL book file on diya-gl.co.uk");
    await expect(page.locator("#bookMissingOpenFile")).toHaveAttribute("href", "https://diya-gl.co.uk/se.html");
    await expect(page.locator("#bookMissingOpenInAccounting")).toBeHidden();
  });

  for (const [reader, signedIn, site] of [
    ["signed in", true, "/accounting/"],
    ["signed out", false, "https://diya-gl.co.uk/"],
  ])
    test(`${reader}, the links of a filed return carry a DIYA-GL book of more than 32,768 characters whole`, async ({ page }) => {
      await serveSite(page, { signedIn });
      await keepBook(page, LONG_BOOK);
      // The receipts page needs a sign-in; the book page that a receipt links is for either reader.
      if (signedIn) await openReceipt(page);
      else await page.goto(`${SITE}/diya-gl-book.html?bookId=${BOOK_ID}&product=ltd`, { waitUntil: "domcontentloaded" });
      const prefix = signedIn ? "receiptBook" : "keptBook";
      for (const [link, query] of [
        ["Open", ""],
        ["Spreadsheet", "?download=package"],
      ]) {
        const href = await page.locator(`#${prefix}${link}`).getAttribute("href");
        expect(href.split("#book=")[0]).toBe(`${site}ltd.html${query}`);
        expect(href.split("#book=")[1].length).toBeGreaterThan(32768);
        expect(carried(href)).toEqual({ bookId: BOOK_ID, product: "ltd", book: LONG_BOOK });
      }
    });

  test("signed out, the receipts page shows the sign-in panel and no book link", async ({ page }) => {
    await serveSite(page, { signedIn: false });
    await page.goto(`${SITE}/hmrc/receipt/receipts.html`, { waitUntil: "load" });
    await expect(page.locator("#signedOutPanel")).toBeVisible();
    await expect(page.locator('main a[href*="diya-gl.co.uk"]:visible, main a[href*="/accounting/"]:visible')).toHaveCount(0);
  });

  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`the receipt's book section, the list and the book page pass axe and fit at ${width} px in ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await serveSite(page);
        await keepBook(page);

        await openReceipt(page);
        await expect(page.locator("#receiptBook")).toBeVisible();
        expect(await axeViolations(page, "#receiptBook")).toEqual([]);
        expect(await axeViolations(page, "#receiptsBookNote")).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.locator("#receiptBook").screenshot({ path: `${SCREENSHOT_DIR}/receipt-book-${width}-${scheme}.png` });

        for (const query of [`bookId=${BOOK_ID}&product=ltd`, "bookId=missing_Book-9&product=ltd"]) {
          await page.goto(`${SITE}/diya-gl-book.html?${query}`, { waitUntil: "domcontentloaded" });
          await expect(page.locator("#bookKept:visible, #bookMissing:visible")).toHaveCount(1);
          expect(await axeViolations(page, "#mainContent")).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        }
        await page.screenshot({ path: `${SCREENSHOT_DIR}/book-page-missing-${width}-${scheme}.png` });
      });
    }
  }
});
