// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-store.js
// The DIYA-GL books this browser read or received, kept in IndexedDB so a fill can link back to its book
// and the Accounting page can list it. One record per bookId in the store "books":
//   { bookId, product, book, receivedAt, source: "handoff" | "package" | "book-file" }
// where book is the document the diya-gl download writes ({ format: "diya-gl", version,
// product, book, lines }). A second record with the same bookId replaces the first, except in keepBook. The books stay
// in this browser: nothing here reaches a server. A book kept in an earlier format, which names its accounts by number,
// takes the format that this site writes the first time that it is read, so no reader meets an older form.

import { inflatedJson } from "./diya-gl-link.js";

const DATABASE = "diya-gl-books";
const STORE = "books";
export const BOOK_PRODUCTS = ["se", "ltd", "bst", "taxi"];
const BOOK_ID = /^[A-Za-z0-9_-]{8,64}$/;
const BOOK_SOURCES = ["handoff", "package", "book-file"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * A new id for a book that arrives with none: a UUID v4, the form the account's /api/v1/diya-gl books take,
 * so the DIYA-GL pages can save the book to the account under the same id and a receipt's link finds it there.
 * Ids kept before, in base64url, still pass BOOK_ID.
 */
export function newBookId() {
  return crypto.randomUUID();
}

/**
 * The book fields a hand-off carries, each kept only when it is valid: a field that fails is left out
 * and the rest of the hand-off still fills. The book travels as "bookDeflated", its JSON compressed with
 * deflate-raw as base64url.
 * @param {{bookId?: unknown, product?: unknown, bookDeflated?: unknown}} carried
 * @returns {Promise<{bookId?: string, product?: string, book?: object}>}
 */
export async function validBookFields(carried = {}) {
  const fields = {};
  if (typeof carried.bookId === "string" && BOOK_ID.test(carried.bookId)) fields.bookId = carried.bookId;
  if (BOOK_PRODUCTS.includes(carried.product)) fields.product = carried.product;
  const book = carried.bookDeflated === undefined ? undefined : await inflatedJson(carried.bookDeflated).catch(() => undefined);
  if (isPlainObject(book) && book.format === "diya-gl" && isPlainObject(book.book) && Array.isArray(book.lines)) fields.book = book;
  return fields;
}

let opened;
function database() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "bookId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opened;
}

async function inStore(mode, act) {
  const transaction = (await database()).transaction(STORE, mode);
  const request = act(transaction.objectStore(STORE));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

// Each read waits for the writes before it, so a link drawn just after a fill finds the book.
let lastWrite = Promise.resolve();

/** The number of the DIYA-GL format that the books bundle writes. */
export const WRITTEN_FORMAT = 5;
const formatOf = (book) => Number(/^diya-gl\/(\d+)$/.exec(book?.documentInfo?.["diya-gl:formatVersion"])?.[1] ?? 0);

// A book that cannot be read stays as it is: each page that opens it says what is wrong with it.
async function inWrittenFormat(record) {
  if (!record?.book?.book || formatOf(record.book.book) >= WRITTEN_FORMAT) return record;
  try {
    const bundle = await import("./books-bundle.js");
    const { book, lines } = await bundle.readBookSource(new TextEncoder().encode(JSON.stringify(record.book)), "book.json");
    return { ...record, book: JSON.parse(bundle.writeBookJson(book, lines)) };
  } catch (error) {
    console.warn(`The DIYA-GL book ${record.bookId} stays in its earlier format:`, error);
    return record;
  }
}

// Puts a converted record in the place of the one it was made from, unless another write came between.
async function replaceKept(record) {
  const transaction = (await database()).transaction(STORE, "readwrite");
  const store = transaction.objectStore(STORE);
  const held = store.get(record.bookId);
  held.onsuccess = () => {
    if (held.result?.receivedAt === record.receivedAt) store.put(record);
  };
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function convertedOnce(record) {
  const converted = await inWrittenFormat(record);
  if (converted !== record) {
    lastWrite = lastWrite.catch(() => {}).then(() => replaceKept(converted));
    await lastWrite.catch((error) => console.warn(`The converted DIYA-GL book ${record.bookId} was not kept:`, error));
  }
  return converted;
}

/**
 * Keeps a book, replacing any record with the same bookId.
 * @param {{bookId: string, product: string, book: object, source: string}} record
 * @returns {Promise<void>}
 */
export function saveBook({ bookId, product, book, source }) {
  if (!BOOK_ID.test(bookId) || !BOOK_PRODUCTS.includes(product) || !BOOK_SOURCES.includes(source)) {
    return Promise.reject(new Error(`A book record needs a bookId, a product and a source: ${bookId}, ${product}, ${source}`));
  }
  const record = { bookId, product, book, receivedAt: new Date().toISOString(), source };
  lastWrite = lastWrite.catch(() => {}).then(() => inStore("readwrite", (store) => store.put(record)));
  return lastWrite;
}

/**
 * Keeps a book that arrived, and with it any other book that has the same bookId: the one that arrived takes the id,
 * which its return and the account name, and the one before it goes under a new id.
 * @param {{bookId: string, product: string, book: object, source: string}} arrived
 * @returns {Promise<void>}
 */
export async function keepBook(arrived) {
  const record = await inWrittenFormat(arrived);
  const before = await readBook(record.bookId);
  if (before && JSON.stringify(before.book) !== JSON.stringify(record.book)) {
    const moved = { ...before, bookId: newBookId() };
    lastWrite = lastWrite.catch(() => {}).then(() => inStore("readwrite", (store) => store.put(moved)));
  }
  await saveBook(record);
}

/**
 * Removes the book kept under bookId; a book that is not kept needs nothing.
 * @param {string} bookId
 * @returns {Promise<void>}
 */
export function deleteBook(bookId) {
  lastWrite = lastWrite.catch(() => {}).then(() => inStore("readwrite", (store) => store.delete(bookId)));
  return lastWrite;
}

/**
 * The book that a file holds, read in this browser: a workbook, a package zip or a DIYA-GL book.
 * @param {{readBookSource: Function, flatRateWorkbookOf: Function, withFlatRateScheme: Function}} bundle - the books bundle
 * @param {Uint8Array} bytes
 * @param {string} name - the file's name
 * @returns {Promise<{kind: string, product?: string, book: object, lines: object[]}>} no product: a book that this site does not read
 */
export async function readBookFile(bundle, bytes, name) {
  const { kind, product, book, lines } = await bundle.readBookSource(bytes, name);
  return { kind, product, lines, book: (await bundle.flatRateWorkbookOf(bytes)) ? bundle.withFlatRateScheme(book) : book };
}

/**
 * The book kept under bookId, or undefined.
 * @param {string} bookId
 * @returns {Promise<object|undefined>}
 */
export async function readBook(bookId) {
  await lastWrite.catch(() => {});
  return convertedOnce(await inStore("readonly", (store) => store.get(bookId)));
}

/** Every book kept in this browser. */
export async function listBooks() {
  await lastWrite.catch(() => {});
  return Promise.all((await inStore("readonly", (store) => store.getAll())).map(convertedOnce));
}
