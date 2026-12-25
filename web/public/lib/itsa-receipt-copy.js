// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-receipt-copy.js
// The receipts page's copy of a foreign property filing: the figures that HMRC accepted, under the names that
// the filing page uses. An earlier quarterly receipt holds no figures, and the page then shows its fields.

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

/**
 * @param {object} receipt - as the filing stored it
 * @param {string} filedAt - ISO time of the filing
 * @param {{href: string, text: string}[]} links
 * @returns {string|null} the copy's HTML, or null for a receipt of another kind or with no figures
 */
export function foreignPropertyReceiptHtml(receipt, filedAt, links) {
  const { receiptKind, businessId, taxYear, submissionId, correlationId } = receipt ?? {};
  const holdsFigures = Boolean(receipt?.foreignFhlEea || receipt?.foreignNonFhlProperty || receipt?.foreignProperty);
  if (!holdsFigures) return null;
  const common = { kind: "foreign-property", businessId, taxYear, links };
  if (receiptKind === "itsa-annual-foreign-property") {
    return annualCopyHtml({ ...common, savedAt: filedAt, correlationId, sent: { entries: annualEntries(receipt) } });
  }
  if (receiptKind !== "itsa-period-foreign-property") return null;
  const idLabel = siteText("itsa.submission-id", "Submission ID");
  return periodCopyHtml({ ...common, period: receipt, periodId: submissionId, idLabel, acceptedAt: filedAt, correlationId });
}
