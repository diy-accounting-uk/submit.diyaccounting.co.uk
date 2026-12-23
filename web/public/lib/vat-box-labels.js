// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-box-labels.js
// The nine boxes of the VAT return as every screen names and prints them: HMRC's API field, the
// box number, the label (which never holds the number) and the format of the figure: pounds and pence
// for boxes 1 to 5, whole pounds for boxes 6 to 9. The figures here are for reading; what goes to
// HMRC stays a plain number.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english) {
  return globalThis.siteText ? globalThis.siteText(id, english) : english;
}

export const VAT_BOXES = [
  { box: 1, field: "vatDueSales", label: siteText("vat.box-1", "VAT due in the period on sales and other outputs") },
  {
    box: 2,
    field: "vatDueAcquisitions",
    label: siteText("vat.box-2", "VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states"),
  },
  { box: 3, field: "totalVatDue", label: siteText("vat.box-3", "Total VAT due") },
  {
    box: 4,
    field: "vatReclaimedCurrPeriod",
    label: siteText("vat.box-4", "VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU)"),
  },
  { box: 5, field: "netVatDue", label: siteText("vat.box-5", "Net VAT to pay to HMRC or reclaim") },
  {
    box: 6,
    field: "totalValueSalesExVAT",
    label: siteText("vat.box-6", "Total value of sales and all other outputs excluding any VAT"),
  },
  {
    box: 7,
    field: "totalValuePurchasesExVAT",
    label: siteText("vat.box-7", "Total value of purchases and all other inputs excluding any VAT"),
  },
  {
    box: 8,
    field: "totalValueGoodsSuppliedExVAT",
    label: siteText("vat.box-8", "Total value of all supplies of goods and related costs, excluding any VAT, to EU member states"),
  },
  {
    box: 9,
    field: "totalAcquisitionsExVAT",
    label: siteText("vat.box-9", "Total value of all acquisitions of goods and related costs, excluding any VAT, from EU member states"),
  },
];

/** The box for an API field name, or undefined. */
export function vatBox(field) {
  return VAT_BOXES.find((box) => box.field === field);
}

/** How many decimals the figure of a box has. */
export function vatBoxDecimals(box) {
  return box <= 5 ? 2 : 0;
}

/** The figure of a box with commas and no pound sign, for a field that has the sign beside it: "3,690.00", "21,092". */
export function vatBoxFigure(box, value) {
  const decimals = vatBoxDecimals(box);
  return Number(value).toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** The figure of a box as text: "£3,690.00", "£21,092", "-£5.00". */
export function vatBoxPounds(box, value) {
  const figure = vatBoxFigure(box, value);
  return figure.startsWith("-") ? `-£${figure.slice(1)}` : `£${figure}`;
}
