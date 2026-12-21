// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/bookYears.js
//
// A video drops a DIYA-GL book on diya-gl.co.uk and files the VAT period that HMRC holds open. A
// book answers only the periods of its own year, so the same business's book is written again for
// a later year: every date and year-month from the first year it covers onward moves forward by
// whole years, and the amounts, accounts and VAT rates stay.

const DATE_OR_MONTH = /\b(\d{4})-(\d{2})(-\d{2})?\b/g;

/**
 * The text with each date (YYYY-MM-DD) and year-month (YYYY-MM) from fromYear onward moved by years.
 * @param {string} text
 * @param {number} years
 * @param {number} fromYear - earlier years, such as a VAT registration date, stay as they are
 * @returns {string}
 */
export function shiftDateText(text, years, fromYear) {
  return text.replace(DATE_OR_MONTH, (found, year, month, day = "") => {
    if (Number(year) < fromYear) return found;
    if (month === "02" && day === "-29") throw new Error(`${found} has no day in ${Number(year) + years}`);
    return `${Number(year) + years}-${month}${day}`;
  });
}

/**
 * The book and its lines with every string value's dates moved, from the year the book starts.
 * @param {{book: object, lines: object[]}} data
 * @param {number} years
 * @returns {{book: object, lines: object[]}}
 */
export function shiftBookYears({ book, lines }, years) {
  const fromYear = Number(dateText(book.documentInfo.periodCoveredStart).slice(0, 4));
  const shift = (value) => {
    if (typeof value === "string") return shiftDateText(value, years, fromYear);
    // A date the TOML loader read is a Date whose JSON form is its date as written; the book is
    // written out as JSON, so the moved date goes back as that text.
    if (value instanceof Date) return shiftDateText(dateText(value), years, fromYear);
    if (Array.isArray(value)) return value.map(shift);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shift(inner)]));
    return value;
  };
  return { book: shift(book), lines: shift(lines) };
}

function dateText(value) {
  return value instanceof Date ? JSON.parse(JSON.stringify(value)) : String(value);
}
