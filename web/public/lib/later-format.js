// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/later-format.js
// What a page says of a DIYA-GL book in a format later than its books bundle reads. The bundle refuses such a book
// with an error that it does not export, so the error is known by its name. Its own words are English, and name a
// package that a reader of a page does not have.

const siteText = (id, english, values) =>
  globalThis.siteText ? globalThis.siteText(id, english, values) : english.replace(/\{(\w+)\}/g, (whole, name) => values?.[name] ?? whole);

export const isLaterFormatError = (error) => error?.name === "LaterFormatError";

/** What the person can do about a book in a later format. */
export const laterFormatText = () =>
  siteText(
    "books.later-format",
    "This DIYA-GL book was made with a newer version of DIYA-GL than this page reads. Reload the page and open the book again. If this message shows again, write to support@diyaccounting.co.uk",
  );

/**
 * Why a file was not read, in the reader's language for a book in a later format.
 * @param {Error} error - what the books bundle threw
 * @returns {string}
 */
export const notReadReason = (error) => (isLaterFormatError(error) ? laterFormatText() : error.message);
