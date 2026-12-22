// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/diya-gl-book-name.js
// A person can name a DIYA-GL book's file "Holt Carpentry DIYA-GL book". A sentence that also calls it a
// DIYA-GL book then says the words twice.

/**
 * Whether a book's name says that it is a DIYA-GL book, in English or in Welsh.
 * @param {string} [name]
 * @returns {boolean}
 */
export function saysDiyaGlBook(name) {
  return /DIYA-GL book|llyfr DIYA-GL/i.test(name ?? "");
}
