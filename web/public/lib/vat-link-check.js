// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-link-check.js
// The words for the VAT form's check of a link's figures against the DIYA-GL book that the link carried.

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const BOX_NUMBERS = {
  vatDueSales: 1,
  vatDueAcquisitions: 2,
  vatReclaimedCurrPeriod: 4,
  totalValueSalesExVAT: 6,
  totalValuePurchasesExVAT: 7,
  totalValueGoodsSuppliedExVAT: 8,
  totalAcquisitionsExVAT: 9,
};

function poundsText(field, value) {
  const isWhole = BOX_NUMBERS[field] >= 6;
  return value.toLocaleString("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: isWhole ? 0 : 2 });
}

/** What the form says when the figures of a link are not those of the DIYA-GL book that came with it, or "". */
export function linkCheckText(linkCheck) {
  if (!linkCheck) return "";
  if (linkCheck.unchecked) {
    return siteText(
      "vat.statement-link-unchecked",
      "The figures are the link's. They could not be worked out from the DIYA-GL book that came with it, so check them against your records.",
    );
  }
  if (linkCheck.differs.length === 0) return "";
  const boxes = linkCheck.differs
    .map(({ field, link, book }) =>
      siteText("vat.statement-link-box", "box {box} is {book} in the book and was {link} in the link", {
        box: BOX_NUMBERS[field],
        book: poundsText(field, book),
        link: poundsText(field, link),
      }),
    )
    .join("; ");
  return siteText(
    "vat.statement-link-differs",
    "The link's figures were not those of the DIYA-GL book that came with it, so the boxes hold the book's: {boxes}.",
    { boxes },
  );
}
