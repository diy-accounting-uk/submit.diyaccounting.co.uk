// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-workbook-picture.js
// The picture beside the load button of the self-employment forms: the profit and loss tab of the DIY Accounting
// workbook, for Self Employed, Basic Sole Trader or Taxi Driver. It shows the row names, the year's total and April to
// June. A fill from a spreadsheet switches it to the product the spreadsheet is, and puts it away: the figures then take
// its place, and it comes back when they go. lib/workbook-picture.js draws it.

import { loadWorkbookShots, mountWorkbookPicture } from "./workbook-picture.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const PICTURE_SIZES = {
  se: { inline: [480, 622], full: [980, 1270] },
  bst: { inline: [480, 450], full: [980, 918] },
  taxi: { inline: [480, 465], full: [980, 949] },
};

const LABELS = {
  se: () => siteText("vat.picture-product-se", "Self Employed"),
  bst: () => siteText("itsa.picture-product-bst", "Basic Sole Trader"),
  taxi: () => siteText("itsa.picture-product-taxi", "Taxi Driver"),
};

const altText = (wholeYear) =>
  wholeYear
    ? siteText(
        "itsa.picture-alt-year",
        "The Profit and Loss tab of your DIY Accounting workbook. Submit reads the year's figures from the whole workbook.",
      )
    : siteText(
        "itsa.picture-alt",
        "The Profit and Loss tab of your DIY Accounting workbook. Submit reads the quarter's figures from the whole workbook.",
      );

// The Self Employed package is several workbooks, and one of them on its own is not read. The others are one workbook.
function captionText(product, workbook) {
  const shows = siteText("itsa.picture-shows", "The picture shows the row names, the year's total and April to June.");
  const toDrop =
    product === "se"
      ? siteText(
          "vat.picture-caption",
          "Drop the package zip, or {workbook} with the other workbooks from the same folder. {workbook} on its own is not read.",
          { workbook },
        )
      : siteText("itsa.picture-drop", "Drop {workbook} or the package zip.", { workbook });
  return `${shows} ${toDrop}`;
}

/**
 * Puts the picture after the load button's drop zone.
 * @param {HTMLElement} anchor
 * @param {{wholeYear?: boolean}} [form] - wholeYear: the form takes the year's figures
 * @returns {Promise<{figuresFilled: (fillSource: {route?: string, product?: string}) => void, figuresGone: () => void}>}
 */
export async function mountItsaWorkbookPicture(anchor, { wholeYear = false } = {}) {
  const products = {};
  for (const product of Object.keys(LABELS)) {
    const { workbook, sheet, files } = await loadWorkbookShots(`itsa-${product}`);
    const picture = () => ({
      workbook,
      sheet,
      files,
      sizes: PICTURE_SIZES[product],
      alt: altText(wholeYear),
      caption: captionText(product, workbook),
    });
    products[product] = { label: LABELS[product](), picture };
  }
  const { figure, showProduct } = mountWorkbookPicture(anchor, { id: "itsaWorkbookPicture", products });
  return {
    figuresFilled({ route, product }) {
      if (route === "spreadsheet") showProduct(product);
      figure.hidden = true;
    },
    figuresGone() {
      figure.hidden = false;
    },
  };
}
