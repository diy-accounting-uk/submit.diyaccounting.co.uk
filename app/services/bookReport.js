// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/bookReport.js
// The report of a DIYA-GL book, and the book with the tax rates that the engine needs for it. The pages have the report
// through the books bundle, and the assistant's tools and the versions file import both.

import { buildFileReportDocument } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { taxTablesForProduct } from "@diy-accounting-uk/diya-gl/dist/app/lib/xlsx-exporter.js";

// The engine takes each rate that a book does not state from the book's own tax year, except the Class 2 rate, which
// it asks a book for unless the book is a company's.
const isMissingRate = (book, product) => product !== "ltd" && book.tax?.nationalInsurance?.class2WeeklyRate === undefined;

/**
 * The book as the engine can work it out. A book that a DIYA-GL page started states no rates, so it takes those of its
 * own tax year. A rate that the book states stands, and the book given is not changed.
 * @param {object} book
 * @param {string} [product] - bst, taxi, se or ltd
 * @returns {Promise<object>} the book itself when it states what the engine asks for
 */
export async function bookWithRates(book, product = productOf(book)) {
  if (!isMissingRate(book, product)) return book;
  const yearTax = taxTablesForProduct(await loadTaxDataForBook(book), product);
  const tax = { ...yearTax, ...book.tax };
  for (const table of Object.keys(yearTax)) tax[table] = { ...yearTax[table], ...book.tax?.[table] };
  return { ...book, tax };
}

/**
 * An edited book without the rates that bookWithRates put in it, so that the book saved states what the person's does.
 * @param {object} edited - what an edit made of rated
 * @param {object} rated - what bookWithRates answered for stated
 * @param {object} stated - the person's book
 * @returns {object}
 */
export function withoutAddedRates(edited, rated, stated) {
  if (rated === stated) return edited;
  const isAdded = (table, field, value) => stated.tax?.[table]?.[field] === undefined && rated.tax[table]?.[field] === value;
  const { tax: editedTax, ...book } = edited;
  const tax = {};
  for (const [table, fields] of Object.entries(editedTax)) {
    const kept = Object.fromEntries(Object.entries(fields).filter(([field, value]) => !isAdded(table, field, value)));
    if (Object.keys(kept).length > 0 || stated.tax?.[table]) tax[table] = kept;
  }
  return Object.keys(tax).length > 0 || stated.tax ? { ...book, tax } : book;
}

/**
 * The report of a book and its lines.
 * @param {object} book
 * @param {object[]} lines
 * @param {string} [product] - bst, taxi, se or ltd
 * @returns {Promise<object>}
 */
export async function reportOfBook(book, lines, product = productOf(book)) {
  return buildFileReportDocument(await bookWithRates(book, product), lines, product, productModule(product));
}
