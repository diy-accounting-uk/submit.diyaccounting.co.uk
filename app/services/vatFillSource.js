// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// How the nine boxes of a VAT return were filled on the form: the route, and the file, engine version,
// period and DIYA-GL book id where the route has them. The VAT form sends it with the return; the
// receipt and the activity event keep it.

export const VAT_FILL_ROUTES = ["spreadsheet", "diya-gl-book", "summary-entry", "mcp-link", "own-spreadsheet", "typed"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIELD_CHECKS = {
  route: (value) => VAT_FILL_ROUTES.includes(value),
  fileName: (value) => typeof value === "string" && value.length > 0 && value.length <= 255,
  fileSha256: (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
  diyaGlVersion: (value) => typeof value === "string" && /^\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,40}$/.test(value),
  periodStart: (value) => typeof value === "string" && ISO_DATE.test(value),
  periodEnd: (value) => typeof value === "string" && ISO_DATE.test(value),
  bookId: (value) => typeof value === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(value),
};

/**
 * The fill source of a VAT return request, checked. A request with none is recorded as typed: no
 * fill on the form vouches for its figures.
 * @param {unknown} fillSource - the request body's fillSource
 * @param {string[]} errorMessages - each fault is pushed here
 * @returns {{route: string, fileName?: string, fileSha256?: string, diyaGlVersion?: string, periodStart?: string, periodEnd?: string, bookId?: string}}
 */
export function validatedVatFillSource(fillSource, errorMessages) {
  if (fillSource === undefined || fillSource === null) return { route: "typed" };
  if (typeof fillSource !== "object" || Array.isArray(fillSource)) {
    errorMessages.push("Invalid fillSource - must be an object");
    return { route: "typed" };
  }
  const faults = [];
  if (!("route" in fillSource)) faults.push("Missing fillSource.route");
  for (const [field, value] of Object.entries(fillSource)) {
    const check = FIELD_CHECKS[field];
    if (!check) faults.push(`Unknown fillSource field '${String(field).slice(0, 40)}'`);
    else if (!check(value)) faults.push(`Invalid fillSource.${field}`);
  }
  if (fillSource.route === "typed" && Object.keys(fillSource).length > 1) faults.push("A typed fillSource carries no file");
  errorMessages.push(...faults);
  return faults.length === 0 ? { ...fillSource } : { route: "typed" };
}
