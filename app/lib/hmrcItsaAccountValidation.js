// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/hmrcItsaAccountValidation.js
// The query checks the Income Tax account reads share, as HMRC's Self Assessment Accounts API 4.0
// states them: a date range of at most 732 days, the balance flags, and the coding-out sources.

import { isValidIsoDate } from "./hmrcValidation.js";

export const MAX_DATE_RANGE_DAYS = 732;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export const BALANCE_FLAG_NAMES = [
  "onlyOpenItems",
  "includeLocks",
  "calculateAccruedInterest",
  "customerPaymentInformation",
  "removePOA",
  "includeEstimatedCharges",
];

export const CODING_OUT_SOURCES = ["latest", "hmrcHeld", "user"];

/** Pushes a message for each fault of an optional fromDate and toDate pair. */
export function validateDateRange(fromDate, toDate, errorMessages) {
  if (!fromDate && !toDate) return;
  if (!fromDate) {
    errorMessages.push("Missing fromDate parameter: give fromDate with toDate");
    return;
  }
  if (!toDate) {
    errorMessages.push("Missing toDate parameter: give toDate with fromDate");
    return;
  }
  if (!isValidIsoDate(fromDate)) errorMessages.push("Invalid fromDate format - must be YYYY-MM-DD");
  if (!isValidIsoDate(toDate)) errorMessages.push("Invalid toDate format - must be YYYY-MM-DD");
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) return;
  const days = (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / MILLISECONDS_PER_DAY;
  if (days < 0) errorMessages.push("Invalid date range - toDate must not be before fromDate");
  if (days > MAX_DATE_RANGE_DAYS) errorMessages.push(`Invalid date range - at most ${MAX_DATE_RANGE_DAYS} days`);
}

/** Pushes a message for each named flag that is set to something other than true or false. */
export function validateFlags(params, names, errorMessages) {
  for (const name of names) {
    if (params[name] !== undefined && params[name] !== "true" && params[name] !== "false") {
      errorMessages.push(`Invalid ${name} - must be true or false`);
    }
  }
}
