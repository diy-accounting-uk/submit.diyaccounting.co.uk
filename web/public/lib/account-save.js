// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/account-save.js
// Saves this browser's copy of a DIYA-GL book to the person's account as its next version. The copy is read
// again by the library before a file is made from it, so a book in any format the library knows is saved as it reads it.

import { fetchWithIdToken } from "./services/api-client.js";

const ACCOUNT_BOOK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The most DIYA-GL books that an account keeps. */
export const ACCOUNT_BOOK_LIMIT = 20;

/** Whether the account takes a book under this id. */
export const isAccountBookId = (bookId) => ACCOUNT_BOOK_ID.test(bookId);

function base64Of(bytes) {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}

const isoDate = (value) => value?.toISOString?.().slice(0, 10) ?? value?.slice(0, 10) ?? null;

// A date of a book read from TOML is a Date, and a DIYA-GL JSON file holds a day.
function withDays(value) {
  if (value instanceof Date) return isoDate(value);
  if (Array.isArray(value)) return value.map(withDays);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, withDays(each)]));
}

/**
 * The copy as the bytes of a DIYA-GL JSON file.
 * @param {{product: string, book: object, lines: object[]}} copy
 * @returns {Uint8Array}
 */
export function bookFileOf({ product, book, lines }) {
  const text = JSON.stringify({ format: "diya-gl", version: 1, product, book: withDays(book), lines: withDays(lines) });
  return new TextEncoder().encode(text);
}

/**
 * A copy's book and lines as the library reads them. The account's copy is read so, and names each account by its long
 * code, so a browser's copy in an earlier format is the same book only when it is read too.
 * @param {{readBookSource: Function}} bundle - the books bundle
 * @param {{product: string, book: object, lines: object[]}} copy
 * @returns {Promise<{book: object, lines: object[]}>}
 */
export async function copyAsRead(bundle, copy) {
  const { book, lines } = await bundle.readBookSource(bookFileOf(copy), "book.json");
  return { book, lines };
}

/**
 * The book of a zip that the account answers.
 * @param {{readBookSource: Function}} bundle - the books bundle
 * @param {string} zipBase64
 * @returns {Promise<{book: object, lines: object[]}>}
 */
export async function bookOfZip(bundle, zipBase64) {
  const bytes = Uint8Array.from(atob(zipBase64), (character) => character.charCodeAt(0));
  const { book, lines } = await bundle.readBookSource(bytes, "account.zip");
  return { book, lines };
}

const formatNumberOf = (book) => Number(/^diya-gl\/(\d+)$/.exec(book?.documentInfo?.["diya-gl:formatVersion"])?.[1] ?? 0);

/**
 * Whether a book is in a format later than the library writes. The library reads such a book as an older one, so what
 * it does not know would be lost in a save or in a copy that is written over.
 * @param {{stampBook: Function}} bundle - the books bundle
 * @param {object} book
 */
export const isLaterFormat = (bundle, book) => formatNumberOf(book) > formatNumberOf(bundle.stampBook(book));

/**
 * The body of a save.
 * @param {{readBookSource: Function, reportOfBook: Function, writeDiyaGlZip: Function}} bundle
 * @param {{product: string, book: object, lines: object[]}} copy
 * @param {string} title - for a book that states no business
 */
export async function saveBodyOf(bundle, copy, title) {
  const { book, lines, product } = await bundle.readBookSource(bookFileOf(copy), "book.json");
  const report = await bundle.reportOfBook(book, lines, product);
  const zip = await bundle.writeDiyaGlZip({ book, lines, report });
  const info = book.documentInfo ?? {};
  return {
    title: (title || book.entityInformation?.organizationIdentifier || "DIYA-GL book").slice(0, 120),
    product,
    periodCoveredStart: isoDate(info.periodCoveredStart),
    periodCoveredEnd: isoDate(info.periodCoveredEnd),
    provenance: {
      formatVersion: info["diya-gl:formatVersion"] ?? null,
      engineVersion: info["diya-gl:engineVersion"] ?? null,
      taxDataHash: info["diya-gl:taxDataHash"] ?? null,
      templateHash: info["diya-gl:templateHash"] ?? null,
      reconciledCommit: info["diya-gl:reconciledCommit"] ?? null,
    },
    zipBase64: base64Of(zip),
  };
}

// An answer that is neither stored nor a refusal below is not known to have stored nothing, so it throws.
async function putBook(bookId, body, etag) {
  const response = await fetchWithIdToken(`/api/v1/diya-gl/${encodeURIComponent(bookId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(etag ? { "If-Match": `"${etag}"` } : {}) },
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return { result: "saved", metadata: answer.metadata };
  const { code } = answer;
  if (response.status === 412 || response.status === 409) return { result: "changed-there" };
  if (code === "records-need-resident-pro") return { result: "needs-resident-pro" };
  if (code === "book-limit-reached") return { result: "limit" };
  throw new Error(`HTTP ${response.status}`);
}

/**
 * The account's latest version of a book: its metadata, its zip as stored, and what the zip holds.
 * @param {{readBookSource: Function}} bundle - the books bundle
 * @param {string} bookId
 * @returns {Promise<{metadata: object, zipBase64: string, content: {book: object, lines: object[]}}>}
 */
export async function latestInAccount(bundle, bookId) {
  const response = await fetchWithIdToken(`/api/v1/diya-gl/${encodeURIComponent(bookId)}/versions/latest`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { metadata, zipBase64 } = await response.json();
  return { metadata, zipBase64, content: await bookOfZip(bundle, zipBase64) };
}

/**
 * Makes an earlier version of a book its newest again, as a version of its own with the same zip. The version names
 * the one that it brings back, and is no automatic save, so no later save takes its place.
 * @param {{bookId: string, version: {metadata: object, zipBase64: string}, etag: string}} restore - version: as
 *   latestInAccount gave it; etag: of the version that is the newest now
 * @returns {Promise<{result: string, metadata?: object}>} as saveToAccount
 */
export function restoreInAccount({ bookId, version, etag }) {
  const { title, product, periodCoveredStart, periodCoveredEnd, provenance, latestVersion } = version.metadata;
  const change = { tool: "undo_book_change", restoredVersion: latestVersion };
  return putBook(bookId, { title, product, periodCoveredStart, periodCoveredEnd, provenance, zipBase64: version.zipBase64, change }, etag);
}

/**
 * Saves the copy. With an etag it is the next version of the book that the account has; the account refuses it when
 * its copy has changed since, and stores nothing.
 * @param {object} bundle - the books bundle
 * @param {{bookId: string, copy: {product: string, book: object, lines: object[]}, title?: string, etag?: string|null}} save
 * @returns {Promise<{result: "saved", metadata: object}|{result: "changed-there"|"needs-resident-pro"|"limit"|"later-format"}>} throws for any other answer
 */
export async function saveToAccount(bundle, { bookId, copy, title, etag }) {
  if (isLaterFormat(bundle, copy.book)) return { result: "later-format" };
  return putBook(bookId, await saveBodyOf(bundle, copy, title), etag);
}
