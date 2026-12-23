// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatBoxesFromRecords.js
// Fills the VAT form's nine boxes the way a person's records do, through the figures a DIYA-GL page
// sends: the boxes are read-only and take no typing. The page must be signed in and mounted.

import { expect } from "@playwright/test";
import { vatBox, vatBoxFigure } from "../public/lib/vat-box-labels.js";

/** The boxes a fill writes; the form works out boxes 3 and 5 from them. */
export const FILLED_BOXES = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

/**
 * @param {import("@playwright/test").Page} page
 * @param {Object<string, number>} boxes - boxes 1, 2, 4 and 6 to 9 by field id; a box left out is 0
 * @param {{periodStart: string, periodEnd: string}} period
 * @param {string} [route] - the fill route the hand-off names
 */
export async function fillVatBoxesFromRecords(page, boxes, period, route = "diya-gl-book") {
  const figures = Object.fromEntries(FILLED_BOXES.map((id) => [id, boxes[id] ?? 0]));
  const handoff = {
    kind: "vat",
    sourceFileName: "harbour.diya-gl.zip",
    packageVersion: "1.0.0",
    route,
    period,
    figures,
  };
  await page.evaluate((text) => {
    sessionStorage.setItem("booksHandoff", JSON.stringify({ text }));
    window.booksImport.applyPendingHandoff();
  }, JSON.stringify(handoff));
  await expect.poll(() => page.evaluate(() => window.booksImport.vatFillSource().route)).toBe(route);
  await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue(vatBoxText("vatReclaimedCurrPeriod", figures.vatReclaimedCurrPeriod));
}

/**
 * The text a box shows once filled, beside its pound sign: commas, with pence in boxes 1 to 5.
 * @param {string} id - the box's field id
 * @param {number} value
 */
export function vatBoxText(id, value) {
  return vatBoxFigure(vatBox(id).box, value);
}

/**
 * A date as the pages print it in English: "2026-03-31" becomes "31 March 2026".
 * @param {string} isoDate
 */
export function longDateText(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
