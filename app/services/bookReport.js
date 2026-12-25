// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/bookReport.js
// The report of a DIYA-GL book. The pages have it through the books bundle, and the assistant's tools and the versions
// file import it.

import { buildFileReportDocument } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

/**
 * The report of a book and its lines.
 * @param {object} book
 * @param {object[]} lines
 * @param {string} [product] - bst, taxi, se or ltd
 * @returns {object}
 */
export function reportOfBook(book, lines, product = productOf(book)) {
  return buildFileReportDocument(book, lines, product, productModule(product));
}
