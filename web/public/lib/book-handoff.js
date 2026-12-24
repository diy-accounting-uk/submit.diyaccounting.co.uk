// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-handoff.js
// The DIYA-GL book of a link that opens a company's form and holds no figures. The link carries the whole
// book, or, when the book is too long for an address, its id: the book is then the newest copy among the
// ones this browser keeps (lib/book-store.js and the DIYA-GL pages' own store) and the one in the account.
// Every book is read by the bundle's own reader, which refuses a format that it does not know, before a
// figure is made from it. It also says which accounts form the company's size takes.

import { readBook } from "./book-store.js";
import { qualifiesAsMicroEntity } from "./ct600-fields.js";
import { inflatedJson } from "./diya-gl-link.js";

const DIYA_GL_STORE_SCRIPT = "/accounting/autosave.js";
const DIYA_GL_STORE_WAIT_MS = 5000;

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/** A book that fills nothing, with the words for the person. */
export class BookNotUsed extends Error {}

function notRead(fileName) {
  return new BookNotUsed(
    siteText(
      "widget.books-link-not-read",
      "This form cannot read the DIYA-GL book in {file}. It may come from a newer version of DIYA-GL. Nothing filled. Load this page again, or open the book in DIYA-GL and send it again.",
      { file: fileName },
    ),
  );
}

function notFound() {
  return new BookNotUsed(
    siteText(
      "widget.books-link-not-found",
      "The link names a DIYA-GL book that is not in this browser and not in your account. Nothing filled. Open the book in DIYA-GL, save it to your account, and send it again.",
    ),
  );
}

const bytesOf = (text) => new TextEncoder().encode(text);

// The book as the DIYA-GL pages keep it in this browser. Their script makes its own database, so this page
// asks the script and never opens the database itself. A site that does not serve the script keeps none.
async function pagesStore() {
  if (!globalThis.DiyaGlAutosave) {
    await new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = DIYA_GL_STORE_SCRIPT;
      script.onload = resolve;
      script.onerror = resolve;
      setTimeout(resolve, DIYA_GL_STORE_WAIT_MS);
      document.head.append(script);
    });
  }
  return globalThis.DiyaGlAutosave ?? null;
}

// The product's name in a book, and its name in a DIYA-GL file.
const PRODUCT_OF_NAME = { Company: "ltd", SelfEmployed: "se", BasicSoleTrader: "bst", TaxiDriver: "taxi" };

// A book kept in the browser's database holds its days as dates, and a file holds them as text.
function withDaysAsText(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(withDaysAsText);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, withDaysAsText(part)]));
}

// The bundle's own writer gives a book the format of this site, which would hide a later one from the reader, so the
// file is made here from the record as it is.
async function pagesCopy(bookId) {
  const record = await (await pagesStore())?.loadBook(bookId);
  if (!record?.book) return null;
  const product = record.source?.product || PRODUCT_OF_NAME[record.book.entityInformation?.["diya-gl:product"]];
  const document = { format: "diya-gl", version: 1, product, book: record.book, lines: record.lines };
  return { savedAt: record.savedAt, bytes: async () => bytesOf(JSON.stringify(withDaysAsText(document))) };
}

async function submitCopy(bookId) {
  const record = await readBook(bookId);
  if (!record?.book) return null;
  return { savedAt: record.receivedAt, bytes: async () => bytesOf(JSON.stringify(record.book)) };
}

async function accountCopy(bookId) {
  const response = await globalThis.fetchWithIdToken(`/api/v1/diya-gl/${encodeURIComponent(bookId)}/versions/latest`, {});
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`the account did not give the DIYA-GL book (${response.status})`);
  const { zipBase64, metadata } = await response.json();
  if (!zipBase64) return null;
  return { savedAt: metadata?.updatedAt, bytes: async () => Uint8Array.from(atob(zipBase64), (character) => character.charCodeAt(0)) };
}

// The newest copy of a book that the link names by its id. A place that does not answer stops the search: the copy it
// holds may be the newest, and an older one would fill the form with old figures.
async function newestCopy(bookId) {
  const copies = (await Promise.all([pagesCopy(bookId), submitCopy(bookId), accountCopy(bookId)])).filter(Boolean);
  if (copies.length === 0) throw notFound();
  const timeOf = ({ savedAt }) => Date.parse(savedAt) || 0;
  return copies.reduce((newest, copy) => (timeOf(copy) > timeOf(newest) ? copy : newest));
}

async function bytesOfLink({ bookId, bookDeflated }, fileName) {
  if (bookDeflated === undefined) return (await newestCopy(bookId)).bytes();
  try {
    return bytesOf(JSON.stringify(await inflatedJson(bookDeflated)));
  } catch {
    throw notRead(fileName);
  }
}

/**
 * The book of a link with no figures, read by the bundle's reader.
 * @param {object} bundle - the books bundle
 * @param {{carried: {bookId?: string, bookDeflated?: string}, sourceFileName: string}} handoff - from handoff-arrival.js
 * @returns {Promise<{kind: string, product: string, book: object, lines: object[]}>}
 * @throws {BookNotUsed} when the book is of a format that this site does not read, or is in no place
 */
export async function bookOfHandoff(bundle, { carried, sourceFileName }) {
  const bytes = await bytesOfLink(carried, sourceFileName);
  // The reader works on these bytes alone, so whatever stops it is in the book.
  try {
    return await bundle.readBookSource(bytes, sourceFileName);
  } catch (error) {
    console.warn("The DIYA-GL book of a link could not be read:", error.message);
    throw notRead(sourceFileName);
  }
}

/**
 * The accounts form that a company book takes, from the size its own accounts give.
 * @param {object} bundle - the books bundle
 * @param {{book: object, lines: object[]}} source
 * @returns {Promise<"micro-entity-accounts"|"small-company-accounts">}
 */
export async function accountsFormOf(bundle, { book, lines }) {
  const { profitAndLoss, balanceSheet, averageNumberOfEmployees } = await bundle.microEntityAccountsFromBook(book, lines);
  // The balance sheet total is every asset: a micro-entity's sheet shows these two headings apart from the others.
  const { fixedAssets, currentAssets, calledUpShareCapitalNotPaid = 0, prepaymentsAccruedIncome = 0 } = balanceSheet.currentYear;
  const fits = qualifiesAsMicroEntity({
    turnover: profitAndLoss.turnover,
    balanceSheetTotal: fixedAssets + currentAssets + calledUpShareCapitalNotPaid + prepaymentsAccruedIncome,
    employees: averageNumberOfEmployees ?? 0,
  });
  return fits ? "micro-entity-accounts" : "small-company-accounts";
}
