// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIELD_CHECKS = {
  route: (value) => VAT_FILL_ROUTES.includes(value),
  fileName: (value) => typeof value === "string" && value.length > 0 && value.length <= 255,
  fileSha256: (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
  diyaGlVersion: (value) => typeof value === "string" && /^\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,40}$/.test(value),
  periodStart: (value) => typeof value === "string" && ISO_DATE.test(value),
  periodEnd: (value) => typeof value === "string" && ISO_DATE.test(value),
  bookId: (value) => typeof value === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(value),
  product: (value) => ["se", "ltd", "bst", "taxi"].includes(value),
};

/**
 * The fill source of a VAT return request, checked. Each fault goes to errorMessages and the answer is null.
 * @param {unknown} fillSource - the request body's fillSource
 * @param {string[]} errorMessages - each fault is pushed here
 * @returns {{route: string, fileName?: string, fileSha256?: string, diyaGlVersion?: string, periodStart?: string, periodEnd?: string, bookId?: string, product?: string} | null}
 */
export function validatedVatFillSource(fillSource, errorMessages) {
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
  errorMessages.push(...faults);
  return faults.length === 0 ? { ...fillSource } : null;
}
