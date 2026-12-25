// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-workbook-picture.js
// The picture beside the VAT form's load button: the quarter tab of the DIY Accounting VAT workbook
// with the cells of the return's boxes framed, for Self Employed (Vat.xlsx) or Company
// (Vatreturns.xlsx). Two buttons switch the product; a fill from a spreadsheet switches it to the
// product the spreadsheet is. lib/workbook-picture.js draws it.

import { loadWorkbookShots, mountWorkbookPicture } from "./workbook-picture.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// The width and height of each picture, in the order of a shot's files: the inline one, then the
// full-size one. The page keeps its layout while a picture loads.
const PICTURE_SIZES = {
  se: { inline: [480, 282], full: [980, 575] },
  ltd: { inline: [480, 356], full: [980, 726] },
};

const PRODUCTS = {
  se: {
    label: () => siteText("vat.picture-product-se", "Self Employed"),
    alt: (sheet, workbook) =>
      siteText(
        "vat.picture-alt-se",
        "The {sheet} tab of {workbook} in the DIY Accounting Self Employed package. VAT return boxes 1 to 7 are marked.",
        { sheet, workbook },
      ),
  },
  ltd: {
    label: () => siteText("vat.picture-product-ltd", "Company"),
    alt: (sheet, workbook) =>
      siteText(
        "vat.picture-alt-ltd",
        "The {sheet} tab of {workbook} in the DIY Accounting Company package. The nine VAT return boxes are marked.",
        { sheet, workbook },
      ),
  },
};

/** The product a DIYA-GL product name stands for: "ltd" for a company, "se" for the rest. */
export function pictureProductOf(diyaGlProduct) {
  return diyaGlProduct === "Company" ? "ltd" : "se";
}

/**
 * The shot of the quarter tab whose period ends in the month the form's period ends in; the first
 * tab when no tab does or the form has no period.
 * @param {Array<{sheet: string, periodEnd: string, files: string[]}>} shots
 * @param {string} [periodEnd] - YYYY-MM-DD
 */
export function shotFor(shots, periodEnd) {
  const month = periodEnd ? periodEnd.slice(5, 7) : "";
  return shots.find((shot) => month && shot.periodEnd.slice(5, 7) === month) ?? shots[0];
}

/**
 * Puts the picture, its product switch and its caption after the element given: the load button's drop zone.
 * @param {HTMLElement} anchor
 * @param {{periodEnd?: string}} [options]
 * @returns {Promise<{showProductOf: (diyaGlProduct: string) => void, showPeriod: (periodEnd: string) => void}>}
 */
export async function mountVatWorkbookPicture(anchor, { periodEnd } = {}) {
  const pictures = { se: await loadWorkbookShots("vat-se"), ltd: await loadWorkbookShots("vat-ltd") };
  let shownPeriodEnd = periodEnd;

  const products = Object.fromEntries(
    Object.entries(PRODUCTS).map(([product, { label, alt }]) => {
      const { workbook, shots } = pictures[product];
      const picture = () => {
        const { sheet, files } = shotFor(shots, shownPeriodEnd);
        const caption = siteText(
          "vat.picture-caption",
          "Drop the package zip, or {workbook} with the other workbooks from the same folder. {workbook} on its own is not read.",
          { workbook },
        );
        return { workbook, sheet, files, sizes: PICTURE_SIZES[product], alt: alt(sheet, workbook), caption };
      };
      return [product, { label: label(), picture }];
    }),
  );
  const { showProduct, redraw } = mountWorkbookPicture(anchor, { id: "vatWorkbookPicture", products });
  return {
    showProductOf: (diyaGlProduct) => showProduct(pictureProductOf(diyaGlProduct)),
    showPeriod(nextPeriodEnd) {
      shownPeriodEnd = nextPeriodEnd;
      redraw();
    },
  };
}
