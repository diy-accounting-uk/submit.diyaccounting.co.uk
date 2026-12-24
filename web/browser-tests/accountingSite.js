// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingSite.js
// The Accounting page with an account and a browser store that hold what is written to them. The account keeps
// each version, refuses a save whose If-Match is not its newest and stores nothing for it, as the API does. The
// DIYA-GL pages' store is kept in localStorage, so it is there after a reload.

import { expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { createHash } from "node:crypto";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { readBookSource, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

export const RESIDENT = { reason: "active-subscription", residentTier: true, retention: "resident", expiry: null, refusal: null };
const REFUSAL = {
  code: "records-need-resident-pro",
  message: "Keeping a DIYA-GL book comes with Resident Pro.",
  subscribeUrl: "/bundles.html",
};
export const NOT_RESIDENT = { reason: "no-subscription", residentTier: true, retention: "sandbox", expiry: null, refusal: REFUSAL };
export const ENDED = { ...NOT_RESIDENT, reason: "expired", expiry: "2026-12-20T09:00:00.000Z" };

const TAX_DATA = await loadTaxDataForBook(buildNewBook({ product: "se", businessName: "Any", yearEnd: "2027-04-05" }));

/** A sole trader's DIYA-GL book with this many sales lines. */
export function bookWithLines(businessName, count) {
  const book = buildNewBook({ product: "se", businessName, yearEnd: "2027-04-05" }, TAX_DATA);
  const [account] = Object.keys(book.accounts.sales);
  const line = { postingDate: "2026-05-04", sourceJournalID: "sales", accountMainID: account, amount: 210, amountCurrency: "GBP" };
  return {
    book,
    lines: Array.from({ length: count }, (_each, index) => ({ entryNumber: `S${index + 1}`, ...line, detailComment: "Takings" })),
  };
}

const zipOf = async ({ book, lines }) =>
  Buffer.from(await writeDiyaGlZip({ book, lines, report: { schemaVersion: "1", product: "se", results: {} } })).toString("base64");
const etagOf = (zipBase64) => createHash("md5").update(zipBase64).digest("hex");

/** One book of the account, with its versions, as the API stores them. */
export class AccountBook {
  constructor(bookId, title) {
    Object.assign(this, { bookId, title, versions: [], retention: "resident", expiresAt: null });
  }

  add({ zipBase64, savedAt, savedFrom = "submit", ...entry }) {
    const version = (this.versions.at(-1)?.version ?? 0) + 1;
    this.versions.push({ version, etag: etagOf(zipBase64), createdAt: savedAt, zipBase64, savedFrom, ...entry });
    return this;
  }

  async addContent(content, fields) {
    return this.add({ zipBase64: await zipOf(content), ...fields });
  }

  get metadata() {
    const latest = this.versions.at(-1);
    return {
      bookId: this.bookId,
      title: this.title,
      product: "se",
      companyName: this.title,
      periodCoveredStart: "2026-04-06",
      periodCoveredEnd: "2027-04-05",
      provenance: { formatVersion: "diya-gl/4", engineVersion: null, taxDataHash: null, templateHash: null, reconciledCommit: null },
      savedFrom: latest.savedFrom,
      retention: this.retention,
      expiresAt: this.expiresAt,
      updatedAt: latest.createdAt,
      latestVersion: latest.version,
      latestETag: latest.etag,
    };
  }

  /** The number of lines in each version, oldest first. */
  async lineCounts() {
    const read = ({ zipBase64 }) => readBookSource(new Uint8Array(Buffer.from(zipBase64, "base64")), "v.zip", { products: PRODUCTS });
    return (await Promise.all(this.versions.map(read))).map(({ lines }) => lines.length);
  }
}

const pagesStoreScript = `(function () {
  const read = (key) => JSON.parse(localStorage.getItem(key) || "{}");
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const change = (key, bookId, value) => write(key, { ...read(key), [bookId]: value });
  const fingerprintOf = async ({ book, lines }) => book.entityInformation.organizationIdentifier + "/" + lines.length;
  window.DiyaGlAutosave = {
    listBooks: async () => Object.values(read("test.books")).map((record) => ({ bookId: record.bookId, name: record.book.entityInformation.organizationIdentifier, product: record.source.product, savedAt: record.savedAt })),
    loadBook: async (bookId) => read("test.books")[bookId] ?? null,
    saveBook: async (record) => {
      if (window.pagesStoreRefuses) return false;
      change("test.books", record.bookId, record);
      return true;
    },
    deleteBook: async (bookId) => {
      const { [bookId]: gone, ...rest } = read("test.books");
      write("test.books", rest);
      return true;
    },
    fingerprintOf,
    noteOf: (bookId) => read("test.notes")[bookId] ?? { account: null, download: null },
    noteInAccount: async (bookId, copy, { version, savedAt }) =>
      change("test.notes", bookId, { download: null, account: { fingerprint: await fingerprintOf(copy), version, savedAt } }),
  };
})();`;

// The page's time stands at now, and the Date class stays the browser's own, because the reader of books tells a date by it.
function fixTime(now) {
  window.Date = new Proxy(Date, {
    construct: (date, given, asked) => Reflect.construct(date, given.length ? given : [now], asked),
    get: (date, name) => (name === "now" ? () => now : Reflect.get(date, name)),
  });
}

/**
 * Opens the page.
 * @param {import("@playwright/test").Page} page
 * @param {{now: Date, entitlement?: object, account?: AccountBook[], browser?: object[], notes?: object, welsh?: boolean,
 *   prepare?: (site: object) => Promise<void>, isPending?: boolean}} site - browser: the
 *   records of the DIYA-GL pages' store; notes: by book id, what the browser noted; prepare: work before the page opens;
 *   isPending: the account does not answer yet
 * @returns {Promise<{entitlement: object, books: Map<string, AccountBook>, puts: object[], beforePut: Function|null, beforeRead: Function|null}>}
 *   what the account holds, which a test reads and changes; beforePut(put) can answer in the account's place
 */
export async function openAccountingSite(
  page,
  { now, entitlement = RESIDENT, account = [], browser = [], notes = {}, welsh = false, prepare, isPending = false },
) {
  const site = {
    entitlement,
    bundles: [],
    books: new Map(account.map((book) => [book.bookId, book])),
    puts: [],
    beforePut: null,
    beforeRead: null,
  };
  await page.addInitScript(fixTime, now.getTime());
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) =>
      url.pathname === "/api/v1/diya-gl"
        ? { entitlement: site.entitlement, books: [...site.books.values()].map(({ metadata }) => metadata) }
        : {
            "/api/v1/bundle": { bundles: site.bundles },
            "/api/v1/pass/my-passes": { passes: [] },
            "/api/v1/affiliate/application": { state: "none" },
          }[url.pathname],
  });
  await page.addInitScript(
    ({ language, books, notes }) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("consent.rum", "declined");
      if (language) localStorage.setItem("siteLanguage", language);
      if (localStorage.getItem("test.books")) return;
      localStorage.setItem("test.books", JSON.stringify(books));
      localStorage.setItem("test.notes", JSON.stringify(notes));
    },
    { language: welsh ? "cy" : null, books: Object.fromEntries(browser.map((record) => [record.bookId, record])), notes },
  );
  await page.route(/\/(cy\/)?accounting\/(index\.html)?(\?.*)?$/, (route) => {
    const copy = new URL(route.request().url()).pathname.startsWith("/cy/") ? "cy/accounting/index.html" : "accounting/index.html";
    return route.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join("web/public", copy), "utf-8") });
  });
  await page.route("**/accounting/autosave.js", (route) =>
    route.fulfill({ contentType: "application/javascript", body: pagesStoreScript }),
  );
  await page.route(/\/accounting\/(se|ltd|bst|taxi)\.html/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>DIYA-GL</title>" }),
  );
  await page.route(/\/api\/v1\/diya-gl\/[^/]+\/versions\/latest$/, async (route) => {
    const answer = await site.beforeRead?.();
    if (answer) return route.fulfill(answer);
    const book = site.books.get(new URL(route.request().url()).pathname.split("/").at(-3));
    return route.fulfill({ json: { metadata: book.metadata, zipBase64: book.versions.at(-1).zipBase64 } });
  });
  await page.route(/\/api\/v1\/diya-gl\/[^/?]+$/, async (route) => {
    const request = route.request();
    const bookId = new URL(request.url()).pathname.split("/").at(-1);
    if (request.method() === "DELETE") {
      site.books.delete(bookId);
      return route.fulfill({ json: { bookId, deletedObjects: 2 } });
    }
    const put = { bookId, ifMatch: request.headers()["if-match"]?.replaceAll('"', ""), body: request.postDataJSON() };
    site.puts.push(put);
    const answer = await site.beforePut?.(put, site.puts.length);
    if (answer === "lost") return route.abort();
    if (answer) return route.fulfill(answer);
    const { metadata, stored } = store(site, put, now);
    if (!stored) return route.fulfill({ status: 412, json: { message: "etag-mismatch", code: "etag-mismatch", ...metadata } });
    return route.fulfill({ json: { metadata } });
  });
  // The payment is taken at once, as Stripe's notice would tell the account.
  await page.route("**/api/v1/billing/checkout", (route) => {
    const { returnTo } = route.request().postDataJSON();
    Object.assign(site, {
      entitlement: RESIDENT,
      bundles: [{ bundleId: "resident-pro", allocated: true, stripeSubscriptionId: "sub_1", expiry: "2099-01-01T00:00:00.000Z" }],
    });
    return route.fulfill({ json: { checkoutUrl: `${returnTo ?? `${SITE_ORIGIN}/bundles.html`}?checkout=success&session_id=cs_1` } });
  });
  await prepare?.(site);
  await page.goto(`${SITE_ORIGIN}${welsh ? "/cy/accounting/index.html" : "/accounting/"}`, { waitUntil: "load" });
  if (!isPending) await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
  return site;
}

/** Stores a save as the API does. */
export function store(site, { bookId, ifMatch, body }, now) {
  const existing = site.books.get(bookId);
  if ((existing?.metadata.latestETag ?? undefined) !== ifMatch) return { stored: false, metadata: existing?.metadata };
  const book = existing ?? new AccountBook(bookId, body.title);
  site.books.set(bookId, book.add({ zipBase64: body.zipBase64, savedAt: now.toISOString(), change: body.change }));
  return { stored: true, metadata: book.metadata };
}

/** The browser's record of a book, as the page's script reads it. */
export const browserRecord = (page, bookId) => page.evaluate((id) => JSON.parse(localStorage.getItem("test.books"))[id], bookId);

export const rowOf = (page, bookId) => page.locator(`#booksTable tr[data-book-id="${bookId}"]`);
export const tagOf = (page, bookId) => rowOf(page, bookId).locator(".accounting-tag");
