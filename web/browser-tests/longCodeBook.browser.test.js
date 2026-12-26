// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/longCodeBook.browser.test.js
// A diya-gl/5 DIYA-GL book names its accounts by long codes. The VAT form fills from it what the same book with account
// numbers gives, and the records page saves it. Each page that reads a book says what the person does with one in a
// later format, in English and in Welsh.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { AccountBook, bookWithLines, browserRecord, openAccountingSite, rowOf } from "./accountingSite.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";
import { FILLED_BOXES, vatBoxText } from "./vatBoxesFromRecords.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FIXTURES = path.join(process.cwd(), "mcp/test/fixtures");
const LONG_CODES = path.join(FIXTURES, "brickwork-pro-ltd-vat-long-codes");
const PERIOD_END = "2025-06-30";
const LATER =
  "This DIYA-GL book was made with a newer version of DIYA-GL than this page reads. Reload the page and open the book again. " +
  "If this message shows again, write to support@diyaccounting.co.uk";

const inFormat6 = (toml) => toml.replace(/"diya-gl\/\d+"/, '"diya-gl/6"');

async function bookFile({ later = false } = {}) {
  const toml = fs.readFileSync(path.join(LONG_CODES, "book.toml"), "utf8");
  const zip = new JSZip();
  zip.file("book.toml", later ? inFormat6(toml) : toml);
  zip.file("lines.jsonl", fs.readFileSync(path.join(LONG_CODES, "lines.jsonl")));
  return { name: "brickwork.zip", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
}

// The latest version of a book in the account, as a later DIYA-GL would have saved it.
async function saveInFormat6(account) {
  const stored = account.versions.at(-1);
  const zip = await JSZip.loadAsync(Buffer.from(stored.zipBase64, "base64"));
  const toml = await zip.file("book.toml").async("string");
  expect(inFormat6(toml)).not.toBe(toml);
  zip.file("book.toml", inFormat6(toml));
  stored.zipBase64 = await zip.generateAsync({ type: "base64" });
}

async function openPage(page, address, { welsh = false } = {}) {
  const puts = [];
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url, request) => {
      if (request.method() === "PUT") puts.push(request.postDataJSON());
      return url.pathname === "/api/v1/books" ? { books: [] } : undefined;
    },
  });
  if (welsh) await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
  await page.goto(`${SITE_ORIGIN}${welsh ? "/cy" : ""}${address}`, { waitUntil: "load" });
  return puts;
}

async function chooseOnVatForm(page, file, options) {
  await openPage(page, "/hmrc/vat/submitVat.html", options);
  await expect(page.locator("#booksImportFile")).toBeAttached();
  await page.fill("#periodEnd", PERIOD_END);
  await page.locator("#booksImportFile").setInputFiles(file);
}
const status = (page) => page.locator("#booksImportStatus");

test("the VAT form fills the nine boxes of the same book with account numbers", async ({ page }) => {
  const { book, lines } = loadDiyaGlData(path.join(FIXTURES, "brickwork-pro-ltd-vat"));
  const { hmrc } = await deriveVatReturn(book, lines, { periodEnd: PERIOD_END });
  await chooseOnVatForm(page, await bookFile());
  await expect(status(page)).toContainText("Filled the nine boxes", { timeout: 60_000 });
  for (const id of FILLED_BOXES) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, hmrc[id]));
});

test("the records page saves the book with its long codes", async ({ page }) => {
  const puts = await openPage(page, "/records.html");
  await page.locator("#uploadFile").setInputFiles(await bookFile());
  await expect(page.locator("#uploadResult")).toContainText("Saved BrickWork Pro Ltd", { timeout: 60_000 });
  const saved = await JSZip.loadAsync(Buffer.from(puts[0].zipBase64, "base64"));
  const toml = await saved.file("book.toml").async("string");
  expect(toml).toContain('"diya-gl/5"');
  expect(toml).toContain('[accounts.sales."sales-product-a"]');
});

test("the VAT form says what to do with a book in a later format", async ({ page }) => {
  await chooseOnVatForm(page, await bookFile({ later: true }));
  await expect(status(page)).toHaveText(`Could not import brickwork.zip: ${LATER}.`, { timeout: 60_000 });
  await expect(page.locator("#vatDueSales")).toHaveValue("");
});

test("the Welsh VAT form says it in Welsh", async ({ page }) => {
  await chooseOnVatForm(page, await bookFile({ later: true }), { welsh: true });
  await expect(status(page)).toContainText("Ail-lwythwch y dudalen ac agorwch y llyfr eto.", { timeout: 60_000 });
});

test("the records page says it and saves nothing", async ({ page }) => {
  const puts = await openPage(page, "/records.html");
  await page.locator("#uploadFile").setInputFiles(await bookFile({ later: true }));
  await expect(page.locator("#uploadResult")).toHaveText(`The file was not saved: ${LATER}`, { timeout: 60_000 });
  expect(puts).toEqual([]);
});

test.describe("the Accounting page", () => {
  const ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  const NAME = "Fenwick & Rowe";
  const now = new Date("2026-12-23T15:00:00Z");

  test("says it of a file", async ({ page }) => {
    await openAccountingSite(page, { now });
    await page.locator("#fromFileInput").setInputFiles(await bookFile({ later: true }));
    await expect(page.locator("#fromFileProblem")).toContainText(`brickwork.zip was not read: ${LATER}`, { timeout: 60_000 });
  });

  test("says it in the list of a copy in the account that it cannot compare", async ({ page }) => {
    const account = await new AccountBook(ID, NAME).addContent(bookWithLines(NAME, 4), { savedAt: "2026-12-21T09:12:00.000Z" });
    await saveInFormat6(account);
    const here = { bookId: ID, source: { kind: "file", label: "fenwick.xlsx", product: "se" }, ...bookWithLines(NAME, 5) };
    await openAccountingSite(page, { now, account: [account], browser: [{ ...here, savedAt: "2026-12-23T14:05:00.000Z" }] });
    await expect(rowOf(page, ID)).toContainText(`${LATER}.`, { timeout: 30_000 });
  });

  test("changes neither copy when the account's becomes one in a later format", async ({ page }) => {
    const account = await new AccountBook(ID, NAME).addContent(bookWithLines(NAME, 3), { savedAt: "2026-12-18T09:00:00.000Z" });
    await account.addContent(bookWithLines(NAME, 4), { savedAt: "2026-12-21T09:12:00.000Z" });
    const bothChanged = {
      [ID]: { download: null, account: { fingerprint: `${NAME}/3`, version: 1, savedAt: "2026-12-18T09:00:00.000Z" } },
    };
    const here = { bookId: ID, source: { kind: "file", label: "fenwick.xlsx", product: "se" }, ...bookWithLines(NAME, 5) };
    const site = await openAccountingSite(page, {
      now,
      account: [account],
      browser: [{ ...here, savedAt: "2026-12-23T14:05:00.000Z" }],
      notes: bothChanged,
    });
    const button = rowOf(page, ID).getByRole("button", { name: `Choose a copy: ${NAME}` });
    await expect(button).toBeVisible({ timeout: 30_000 });
    // DIYA-GL saves the book in a later format while this page is open.
    await saveInFormat6(account);
    await button.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("One copy was made with a newer version of DIYA-GL than this page reads", { timeout: 30_000 });
    await expect(dialog.getByRole("button", { name: /Use this copy/ })).toHaveCount(0);
    expect(site.puts).toEqual([]);
    expect((await browserRecord(page, ID)).lines).toHaveLength(5);
  });
});
