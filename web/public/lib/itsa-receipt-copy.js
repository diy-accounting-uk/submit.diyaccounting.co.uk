// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-receipt-copy.js
// The receipts page's copy of an Income Tax filing: the figures that HMRC accepted, under the names that the filing
// page uses. An earlier quarterly receipt holds no figures, and the page then says so.

import { annualCopyHtml, periodCopyHtml } from "./itsa-submission-record.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const entryName = ({ countryCode, propertyId }) =>
  countryCode
    ? (globalThis.countryCodes?.countryName(countryCode) ?? countryCode)
    : siteText("itsa.record-property-id", "Property {id}", { id: propertyId });

function annualEntries({ foreignFhlEea, foreignProperty = [] }) {
  const named = foreignProperty.map((entry, index) => ({ ...entry, id: String(index + 1), name: entryName(entry) }));
  const fhl = siteText("itsa.fhl-eea", "Furnished holiday lettings in the EEA");
  return foreignFhlEea ? [{ ...foreignFhlEea, id: "fhl", name: fhl }, ...named] : named;
}

// The quarterly receipts, by kind: the page's name for the business, and the page that shows what HMRC holds.
const QUARTERLY = {
  "itsa-period-self-employment": { kind: "self-employment", view: "selfEmploymentPeriodView.html" },
  "itsa-period-uk-property": { kind: "uk-property", view: "ukPropertyPeriodView.html" },
  "itsa-period-foreign-property": { kind: "foreign-property", view: "foreignPropertyPeriodView.html" },
};
const FIGURES = [
  "periodIncome",
  "periodExpenses",
  "ukProperty",
  "ukFhlProperty",
  "ukNonFhlProperty",
  "foreignProperty",
  "foreignFhlEea",
  "foreignNonFhlProperty",
];

const holdsFigures = (receipt) => FIGURES.some((name) => receipt[name]);

/**
 * @param {object} receipt - as the filing stored it
 * @param {string} filedAt - ISO time of the filing
 * @param {{href: string, text: string}[]} links
 * @param {string} [answer] - what the person said of their records before the filing
 * @returns {string|null} the copy's HTML, or null for a receipt of another kind or with no figures
 */
export function incomeTaxReceiptHtml(receipt, filedAt, links, answer) {
  if (!receipt || !holdsFigures(receipt)) return null;
  const { receiptKind, businessId, taxYear, periodId, submissionId, correlationId } = receipt;
  if (receiptKind === "itsa-annual-foreign-property") {
    const sent = { entries: annualEntries(receipt) };
    return annualCopyHtml({ kind: "foreign-property", businessId, taxYear, links, savedAt: filedAt, correlationId, sent });
  }
  const quarterly = QUARTERLY[receiptKind];
  if (!quarterly) return null;
  return periodCopyHtml({
    kind: quarterly.kind,
    period: receipt,
    businessId,
    taxYear,
    periodId: periodId ?? submissionId,
    idLabel: periodId ? siteText("itsa.period-id", "Period ID") : siteText("itsa.submission-id", "Submission ID"),
    acceptedAt: filedAt,
    correlationId,
    answer,
    links,
  });
}

/**
 * What the page says of a quarterly receipt that was stored without its figures, and where the figures are.
 * @param {object} receipt
 * @returns {{text: string, link: {href: string, text: string}}|null} null for any other receipt
 */
export function keptNoFigures(receipt) {
  const quarterly = QUARTERLY[receipt?.receiptKind];
  if (!quarterly || holdsFigures(receipt)) return null;
  return {
    text: siteText("receipts.kept-no-figures", "HMRC accepted this update. This receipt kept no figures."),
    link: { href: `../itsa/${quarterly.view}`, text: siteText("receipts.see-held-figures", "See the figures that HMRC holds") },
  };
}
