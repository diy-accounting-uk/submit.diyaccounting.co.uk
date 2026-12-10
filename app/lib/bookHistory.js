// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/bookHistory.js
// An account's saved versions of one DIYA-GL book as diya-gl's versions file, and a versions file
// back as the zips the account stores. The versions file is what the person keeps in a git
// repository or a .diya-gl-history/ folder with `diya-gl history export` and `diya-gl history import`.

import { readBookSource, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import {
  bookOfVersion,
  readHistoryFile,
  versionOf,
  writeHistoryFile,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-portable-history.js";
import { buildFileReportDocument, calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { runBookChecks, bookChecksJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/book-checks.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { PRODUCTS, productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

/**
 * The versions file of a book's saved versions, oldest first. A version keeps the time, author
 * and message it was imported with; otherwise its time is when the account saved it, and its
 * message comes from the book's own history, or names the tool that saved it.
 * @param {object} metadata - the book's stored metadata, with versions oldest first
 * @param {(version: number) => Promise<Buffer>} readVersion - a stored version's zip bytes
 * @returns {Promise<string>} the versions file's text
 */
export async function versionsFileOf(metadata, readVersion) {
  const versions = [];
  let previousBook;
  for (const entry of metadata.versions) {
    const bytes = await readVersion(entry.version);
    const { book, lines } = await readBookSource(bytes, `${metadata.bookId}-v${entry.version}.zip`, { products: PRODUCTS });
    const version = versionOf({
      book,
      lines,
      savedAt: entry.savedAt ?? entry.createdAt,
      savedBy: entry.savedBy,
      message: entry.message,
      previousBook,
    });
    if (!version.message && entry.change?.tool) version.message = `Saved by ${entry.change.tool}`;
    versions.push(version);
    previousBook = book;
  }
  return writeHistoryFile(versions);
}

/**
 * The zip the account stores for one version's book and lines, with the report and the book
 * checks computed from them.
 * @returns {Promise<Buffer>}
 */
async function storedZipOf(book, lines) {
  const product = productOf(book);
  const taxData = await loadTaxDataForBook(book);
  const results = calculatedResultsFor(book, lines, taxData);
  const { results: checks } = runBookChecks({ book, lines, taxData, results });
  const report = buildFileReportDocument(book, lines, product, productModule(product));
  return Buffer.from(await writeDiyaGlZip({ book, lines, report, bookchecks: JSON.parse(bookChecksJson(checks)) }));
}

/**
 * The versions a versions file carries, each as the zip the account stores and what it records.
 * Throws when the file is not a valid versions file, naming what is wrong.
 * @param {string} text - the versions file
 * @returns {Promise<Array<{bytes: Buffer, product: string, savedAt: string, savedBy?: string, message: string,
 *   periodCoveredStart: string|null, periodCoveredEnd: string|null}>>} oldest first
 */
export async function storedVersionsOf(text) {
  const stored = [];
  for (const version of readHistoryFile(text)) {
    const { book, lines } = bookOfVersion(version);
    const info = book.documentInfo ?? {};
    stored.push({
      bytes: await storedZipOf(book, lines),
      product: productOf(book),
      savedAt: version.savedAt,
      ...(version.savedBy ? { savedBy: version.savedBy } : {}),
      message: version.message,
      periodCoveredStart: isoDateOrNull(info.periodCoveredStart),
      periodCoveredEnd: isoDateOrNull(info.periodCoveredEnd),
    });
  }
  return stored;
}

function isoDateOrNull(value) {
  if (!value) return null;
  const text = value instanceof Date ? value.toISOString() : String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}
