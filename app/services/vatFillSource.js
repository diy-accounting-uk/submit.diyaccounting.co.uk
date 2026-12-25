// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { isSamePeriodWithinTolerance } from "../lib/obligationFormatter.js";

// How the nine boxes of a VAT return were filled on the form: the route, and the file, engine version,
// period, and DIYA-GL book id and product where the route has them. The VAT form sends it with the return; the
// receipt and the activity event keep it. The boxes fill only from records: HMRC's VAT Notice 700/22
// para 3.2.1 does not permit typed figures, so a return that names no route, or names "typed", is refused.

export const VAT_FILL_ROUTES = ["spreadsheet", "diya-gl-book", "summary-entry", "mcp-link", "own-spreadsheet"];

// The two refusals a person can read on the VAT form, so they name the boxes and the records.
export const MISSING_FILL_SOURCE =
  "The return does not say which records the nine boxes came from. HMRC does not permit typed figures: fill the boxes from your records and send the return again";
export const TYPED_FILL_SOURCE =
  "The nine boxes were typed. HMRC does not permit typed figures in a VAT return: fill the boxes from your records and send the return again";

const NO_FILL_PERIOD =
  "The return does not say which VAT period its figures are for. Reload the page, fill the boxes from your records for the return's period and send it again";

function longDateText(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The refusal of a return whose figures are another period's. */
export function otherPeriodFillSource(filled, period) {
  const text = ({ periodStart, periodEnd }) => `${longDateText(periodStart)} to ${longDateText(periodEnd)}`;
  return `The nine boxes hold the figures for ${text(filled)}, but the return is for ${text(period)}. Nothing has been sent to HMRC: fill the boxes from your records for the return's period and send it again`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Days of the period that are outside the year of the records. A period can run over both ends of a short book's year, so there
// are two ranges at most. With leastLines, each range has the number of lines that count for it.
function areDayRanges(value, leastLines) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return false;
  return value.every((range) => {
    const fields = leastLines === undefined ? "from,to" : "from,lines,to";
    if (range === null || typeof range !== "object" || Object.keys(range).sort().join() !== fields) return false;
    const { from, to, lines } = range;
    if (leastLines !== undefined && !(Number.isInteger(lines) && lines >= leastLines)) return false;
    return [from, to].every((day) => typeof day === "string" && ISO_DATE.test(day)) && from <= to;
  });
}

const FIELD_CHECKS = {
  route: (value) => VAT_FILL_ROUTES.includes(value),
  fileName: (value) => typeof value === "string" && value.length > 0 && value.length <= 255,
  fileSha256: (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
  diyaGlVersion: (value) => typeof value === "string" && /^\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,40}$/.test(value),
  periodStart: (value) => typeof value === "string" && ISO_DATE.test(value),
  periodEnd: (value) => typeof value === "string" && ISO_DATE.test(value),
  bookId: (value) => typeof value === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(value),
  product: (value) => ["se", "ltd", "bst", "taxi"].includes(value),
  figuresOnly: (value) => value === true,
  // What the person said of those days: nothing was sold or bought, or the lines that the records hold for them are all.
  nothingOn: (value) => areDayRanges(value),
  allHeldOn: (value) => areDayRanges(value, 1),
  // The figures of a link hold these lines of another file.
  otherFileOn: (value) => areDayRanges(value, 0),
  // The second file of a period that runs over the year end of the first.
  otherFileName: (value) => FIELD_CHECKS.fileName(value),
  otherFileSha256: (value) => FIELD_CHECKS.fileSha256(value),
  // How many entries on the side of a refund the person said are no refunds.
  notRefunds: (value) => Number.isInteger(value) && value > 0,
};
// The routes whose figures come by a link, which can carry no lines.
const LINK_ROUTES = ["diya-gl-book", "summary-entry", "mcp-link"];

// A link's figures that came without their lines may be for dates near the return's, which the form says to the person.
// Any other figures are recorded for the return's own dates.
function isForReturnPeriod(fillSource, period) {
  if (fillSource.periodStart === period.periodStart && fillSource.periodEnd === period.periodEnd) return true;
  return Boolean(fillSource.figuresOnly) && isSamePeriodWithinTolerance(fillSource, period);
}

/**
 * Whether the figures count from a day inside a month, as those of a first VAT period do. They hold no line dated before
 * it, so they are for a period that HMRC starts on that very day and no other.
 * @param {{route: string, periodStart: string}} fillSource - checked by validatedVatFillSource
 * @returns {boolean}
 */
export function countsFromDayOfMonth({ route, periodStart }) {
  return route !== "own-spreadsheet" && !periodStart.endsWith("-01");
}

/**
 * The fill source of a VAT return request, checked. Each fault goes to errorMessages and the answer is null.
 * @param {unknown} fillSource - the request body's fillSource
 * @param {string[]} errorMessages - each fault is pushed here
 * @param {{periodStart?: string, periodEnd?: string}} period - the return's period, which the figures must be for
 * @returns {{route: string, fileName?: string, fileSha256?: string, diyaGlVersion?: string, periodStart?: string, periodEnd?: string, bookId?: string, product?: string, nothingOn?: {from: string, to: string}[], allHeldOn?: {from: string, to: string, lines: number}[], otherFileOn?: {from: string, to: string, lines: number}[], notRefunds?: number, otherFileName?: string, otherFileSha256?: string} | null}
 */
export function validatedVatFillSource(fillSource, errorMessages, period) {
  if (fillSource === undefined || fillSource === null) {
    errorMessages.push(MISSING_FILL_SOURCE);
    return null;
  }
  if (typeof fillSource !== "object" || Array.isArray(fillSource)) {
    errorMessages.push("Invalid fillSource - must be an object");
    return null;
  }
  const faults = [];
  if (!("route" in fillSource)) faults.push("Missing fillSource.route");
  if (fillSource.route === "typed") faults.push(TYPED_FILL_SOURCE);
  for (const [field, value] of Object.entries(fillSource)) {
    const check = FIELD_CHECKS[field];
    if (!check) faults.push(`Unknown fillSource field '${String(field).slice(0, 40)}'`);
    else if (!check(value) && !(field === "route" && value === "typed")) faults.push(`Invalid fillSource.${field}`);
  }
  if (faults.length === 0 && fillSource.figuresOnly && !LINK_ROUTES.includes(fillSource.route)) {
    faults.push("Invalid fillSource.figuresOnly");
  }
  // A period that is missing or malformed has its own message, on the return or on the fill source.
  if (faults.length === 0 && !(fillSource.periodStart && fillSource.periodEnd)) faults.push(NO_FILL_PERIOD);
  const comparable = faults.length === 0 && ISO_DATE.test(period.periodStart) && ISO_DATE.test(period.periodEnd);
  if (comparable && !isForReturnPeriod(fillSource, period)) {
    faults.push(otherPeriodFillSource(fillSource, period));
  }
  if (comparable) {
    const isOutside = ({ from, to }) => from < fillSource.periodStart || to > fillSource.periodEnd;
    for (const field of ["nothingOn", "allHeldOn", "otherFileOn"]) {
      if (fillSource[field]?.some(isOutside)) faults.push(`Invalid fillSource.${field}`);
    }
  }
  errorMessages.push(...faults);
  return faults.length === 0 ? { ...fillSource } : null;
}
