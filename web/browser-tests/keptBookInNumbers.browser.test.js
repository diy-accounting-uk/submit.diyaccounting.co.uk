// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/keptBookInNumbers.browser.test.js
// A DIYA-GL book that this browser kept in an earlier format, with its accounts by number: a form fills from it with the
// figures that the book has, the browser keeps it once and in the format of today, and its link carries that format.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { deriveItsaQuarterlyUpdate, deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { loadDiyaGlData, readDiyaGlFiles } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { FORMAT_VERSION_V5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";
import { FILLED_BOXES, vatBoxText } from "./vatBoxesFromRecords.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FIXTURES = path.join(process.cwd(), "mcp/test/fixtures");
const FILE_NAME = "brickwork.diya-gl.json";
const BOOK_ID = "0b1f3c52-6a0e-4a6e-9d0b-2f1f0f3a7c11";
const HELD = [{ bundleId: "resident-pro", allocated: true, tokensGranted: 100, tokensRemaining: 100 }];

// The fixture as it was saved, at the format named: its days are text and its accounts are numbers.
function documentInNumbers(name, product, format) {
  const read = (file) => fs.readFileSync(path.join(FIXTURES, name, file), "utf8");
  const saved = readDiyaGlFiles(read("book.toml"), read("lines.jsonl"));
  const document = JSON.parse(
    JSON.stringify({ format: "diya-gl", version: 1, product, ...saved }, (_key, value) =>
      typeof value === "string" && /T00:00:00\.000Z$/.test(value) ? value.slice(0, 10) : value,
    ),
  );
  document.book.documentInfo["diya-gl:formatVersion"] = format;
  // Both formats state each member's nominal value, which the fixture is too old to have.
  document.book.members?.forEach((member) => (member.nominalValue ??= 1));
  return document;
}

const accountsOf = ({ book, lines }) => [
  ...Object.values(book.accounts).flatMap((table) => Object.keys(table)),
  ...lines.map((line) => String(line.accountMainID)),
];
const numbersIn = (document) => accountsOf(document).filter((account) => /^\d+$/.test(account));

async function serveAccount(page) {
  await page.addInitScript(() => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("consent.rum", "declined");
    sessionStorage.setItem("hmrcGrantId", "grant-1");
    sessionStorage.setItem("hmrcTokenScope", "read:self-assessment write:self-assessment");
  });
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/bundle") return { bundles: HELD, tokensRemaining: 100 };
      const company = /^\/api\/v1\/companies-house\/company\/([A-Z0-9]+)$/.exec(url.pathname);
      if (company) return { companyNumber: company[1], companyName: "BRICKWORK PRO LTD", dateOfCreation: "2020-01-01" };
      return undefined;
    },
  });
  await page.route(`**/api/v1/diya-gl/${BOOK_ID}/versions/latest`, (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: '{"code":"book-not-found"}' }),
  );
}

// Puts the book in this browser's database as an earlier release of the site did.
async function keepAsBefore(page, document) {
  await page.goto(`${SITE_ORIGIN}/about.html`);
  await page.evaluate(
    async ({ bookId, book }) => {
      const store = await import("/lib/book-store.js");
      await store.saveBook({ bookId, product: book.product, book, source: "handoff" });
    },
    { bookId: BOOK_ID, book: document },
  );
}

const linkTo = (pathname, handoff) =>
  `${SITE_ORIGIN}${pathname}#books=${Buffer.from(
    JSON.stringify({ sourceFileName: FILE_NAME, packageVersion: "1.2.123", bookId: BOOK_ID, ...handoff }),
  ).toString("base64url")}`;
const deflated = (document) => deflateRawSync(JSON.stringify(document)).toString("base64url");

// What the database holds, read past the store's own reader.
const storedBooks = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open("diya-gl-books", 1);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const all = opening.result.transaction("books").objectStore("books").getAll();
          all.onsuccess = () => resolve(all.result);
        };
      }),
  );

async function expectKeptOnceInLongCodes(page, document) {
  await expect
    .poll(async () => (await storedBooks(page)).map(({ book }) => book.book.documentInfo["diya-gl:formatVersion"]), { timeout: 20_000 })
    .toEqual([FORMAT_VERSION_V5]);
  const [{ bookId, book }] = await storedBooks(page);
  expect(bookId).toBe(BOOK_ID);
  expect(numbersIn(book)).toEqual([]);
  expect(book.lines).toHaveLength(document.lines.length);
}

for (const format of ["diya-gl/3", "diya-gl/4"]) {
  test.describe(`a book kept at ${format}`, () => {
    test("fills the VAT return with its figures, and the link back carries it in long codes", async ({ page }) => {
      const document = documentInNumbers("brickwork-pro-ltd-vat", "ltd", format);
      const { book, lines } = loadDiyaGlData(path.join(FIXTURES, "brickwork-pro-ltd-vat"));
      const { hmrc, periodStart, periodEnd } = await deriveVatReturn(book, lines, { periodEnd: "2026-03-31" });
      expect(hmrc.vatDueSales).toBeGreaterThan(0);
      await serveAccount(page);
      await keepAsBefore(page, document);
      const figures = Object.fromEntries(FILLED_BOXES.map((id) => [id, hmrc[id]]));
      await page.goto(
        linkTo("/hmrc/vat/submitVat.html", {
          kind: "vat",
          period: { periodStart, periodEnd },
          figures,
          product: "ltd",
          bookDeflated: deflated(document),
        }),
      );
      for (const id of FILLED_BOXES) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, hmrc[id]), { timeout: 60_000 });
      await expectKeptOnceInLongCodes(page, document);
      const href = await page.locator("#vatOpenFilledBookLink").getAttribute("href");
      const carried = JSON.parse(inflateRawSync(Buffer.from(href.split("#book=")[1], "base64url")).toString("utf8"));
      expect(numbersIn(carried.book)).toEqual([]);
    });

    test("fills the self-employment quarterly update with its figures", async ({ page }) => {
      const document = documentInNumbers("brickwork-pro-se-vat", "se", format);
      const { book, lines } = loadDiyaGlData(path.join(FIXTURES, "brickwork-pro-se-vat"));
      const { periods, taxYear } = await deriveItsaQuarterlyUpdate(book, lines, {});
      const period = periods.find(({ periodDates }) => periodDates.periodEndDate === "2025-07-05");
      const { periodDates, periodIncome, periodExpenses, periodDisallowableExpenses } = period;
      expect(periodIncome.turnover).toBeGreaterThan(0);
      await serveAccount(page);
      await keepAsBefore(page, document);
      await page.goto(
        linkTo("/hmrc/itsa/selfEmploymentPeriod.html", {
          kind: "itsa-quarterly",
          period: { taxYear, ...periodDates },
          figures: { periodIncome, periodExpenses, periodDisallowableExpenses },
          product: "se",
          bookDeflated: deflated(document),
        }),
      );
      const shown = async (id) => Number((await page.locator(`#${id}`).inputValue()).replaceAll(",", ""));
      await expect.poll(() => shown("turnover"), { timeout: 60_000 }).toBe(periodIncome.turnover);
      expect(await shown("costOfGoods")).toBe(periodExpenses.costOfGoods);
      await expectKeptOnceInLongCodes(page, document);
    });

    for (const [form, kind, field, value] of [
      ["fileMicroEntityAccounts.html", "micro-entity-accounts", "currentFixedAssets", "10800"],
      ["fileSmallCompanyAccounts.html", "small-company-accounts", "currentFixedAssets", "10800"],
      ["fileCompanyTaxReturn.html", "ct600", "microCurrentFixedAssets", "10800"],
    ]) {
      test(`fills ${form} from a link that names it by its id`, async ({ page }) => {
        const document = documentInNumbers("brickwork-pro-ltd-vat", "ltd", format);
        await serveAccount(page);
        await keepAsBefore(page, document);
        await page.goto(
          linkTo(`/companies-house/${form}`, {
            kind,
            period: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
            product: "ltd",
          }),
        );
        await expect(page.locator("#booksImportStatus")).toContainText(`from ${FILE_NAME} for the period`, { timeout: 60_000 });
        await expect(page.locator(`#${field}`)).toHaveValue(value);
        await expectKeptOnceInLongCodes(page, document);
      });
    }
  });
}

test("the store's own reader gives a book in long codes, and leaves a book of a later format as it is", async ({ page }) => {
  await serveAccount(page);
  const document = documentInNumbers("brickwork-pro-ltd-vat", "ltd", "diya-gl/4");
  await keepAsBefore(page, document);
  const read = () => page.evaluate(async (id) => (await import("/lib/book-store.js")).readBook(id), BOOK_ID);
  const { book } = await read();
  expect(numbersIn(book)).toEqual([]);
  expect((await storedBooks(page))[0].book).toEqual(book);
  expect((await page.evaluate(async () => (await import("/lib/book-store.js")).WRITTEN_FORMAT)).toString()).toBe(
    FORMAT_VERSION_V5.split("/")[1],
  );
  const later = documentInNumbers("brickwork-pro-ltd-vat", "ltd", "diya-gl/9");
  await keepAsBefore(page, later);
  expect((await read()).book).toEqual(later);
});
