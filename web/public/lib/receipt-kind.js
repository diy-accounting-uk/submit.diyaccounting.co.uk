// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/receipt-kind.js
// The words a receipts row names its filing with, from the receipt list's receiptKind, and the
// company and period the list gives for it. An amended receipt and a receipt filed with another keep
// the titles that say so.

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  typeof window !== "undefined" && window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

const KIND_TITLES = {
  "vat-return": () => siteText("receipts.kind-vat-return", "VAT return"),
  "company-tax-return": () => siteText("receipts.kind-company-tax-return", "Company Tax Return"),
  "micro-entity-accounts": () => siteText("receipts.kind-micro-entity-accounts", "Micro-entity accounts"),
  "small-company-accounts": () => siteText("receipts.kind-small-company-accounts", "Small company accounts"),
  "accounts": () => siteText("receipts.kind-accounts", "Accounts"),
  "confirmation-statement": () => siteText("receipts.kind-confirmation-statement", "Confirmation statement"),
  "psc-verification-statement": () => siteText("receipts.kind-psc-verification-statement", "PSC verification statement"),
  "psc-cessation": () => siteText("receipts.kind-psc-cessation", "PSC cessation"),
  "psc-change-details": () => siteText("receipts.kind-psc-change-details", "PSC change of details"),
  "accounting-reference-date": () => siteText("receipts.kind-accounting-reference-date", "Change of accounting reference date"),
  "officer-resignation": () => siteText("receipts.kind-officer-resignation", "Director or secretary removed"),
  "sail-address": () => siteText("receipts.kind-sail-address", "SAIL address"),
  "record-location": () => siteText("receipts.kind-record-location", "Location of company records"),
  "change-of-name": () => siteText("receipts.kind-change-of-name", "Change of company name"),
  "psc-statement-notification": () => siteText("receipts.kind-psc-statement-notification", "PSC statement"),
  "psc-statement-withdrawal": () => siteText("receipts.kind-psc-statement-withdrawal", "PSC statement withdrawal"),
  "psc-notification": () => siteText("receipts.kind-psc-notification", "New PSC notified"),
  "officer-appointment": () => siteText("receipts.kind-officer-appointment", "Director or secretary appointed"),
  "officer-change": () => siteText("receipts.kind-officer-change", "Director's or secretary's details changed"),
  "allotment-of-shares": () => siteText("receipts.kind-allotment-of-shares", "Return of allotment of shares"),
  "companies-house-filing": () => siteText("receipts.kind-filing", "Companies House filing"),
  "itsa-period-self-employment": () =>
    siteText("receipts.kind-itsa-period-self-employment", "Income Tax quarterly update: self-employment"),
  "itsa-period-uk-property": () => siteText("receipts.kind-itsa-period-uk-property", "Income Tax quarterly update: UK property"),
  "itsa-period-foreign-property": () =>
    siteText("receipts.kind-itsa-period-foreign-property", "Income Tax quarterly update: foreign property"),
  "itsa-annual-self-employment": () => siteText("receipts.kind-itsa-annual-self-employment", "Income Tax annual update: self-employment"),
  "itsa-annual-uk-property": () => siteText("receipts.kind-itsa-annual-uk-property", "Income Tax annual update: UK property"),
  "itsa-annual-foreign-property": () =>
    siteText("receipts.kind-itsa-annual-foreign-property", "Income Tax annual update: foreign property"),
  "itsa-final-declaration": () => siteText("receipts.kind-itsa-final-declaration", "Income Tax final declaration"),
  "itsa-losses-and-claims": () => siteText("receipts.kind-itsa-losses-and-claims", "Income Tax losses and claims"),
  "itsa-tax-liability-adjustments": () => siteText("receipts.kind-itsa-tax-liability-adjustments", "Income Tax liability adjustments"),
  "itsa-pension-reliefs": () => siteText("receipts.kind-itsa-pension-reliefs", "Income Tax pension contributions"),
  "itsa-gift-aid": () => siteText("receipts.kind-itsa-gift-aid", "Income Tax Gift Aid"),
  "itsa-state-benefits": () => siteText("receipts.kind-itsa-state-benefits", "Income Tax state benefits"),
  "itsa-child-benefit-charge": () => siteText("receipts.kind-itsa-child-benefit-charge", "Income Tax High Income Child Benefit Charge"),
  "itsa-update": () => siteText("receipts.kind-itsa-update", "Income Tax update"),
  "itsa-cis-deductions": () => siteText("receipts.kind-itsa-cis-deductions", "Income Tax CIS deductions"),
  "itsa-dividends": () => siteText("receipts.kind-itsa-dividends", "Income Tax dividends"),
  "itsa-savings": () => siteText("receipts.kind-itsa-savings", "Income Tax savings interest"),
  "itsa-employments": () => siteText("receipts.kind-itsa-employments", "Income Tax employments"),
  "itsa-pensions-income": () => siteText("receipts.kind-itsa-pensions-income", "Income Tax foreign pensions"),
};

const JOINT_TITLES = {
  "companies-house-accounts": () => siteText("receipts.kind-accounts", "Accounts"),
  "company-tax-return": () => siteText("receipts.kind-ct600", "Company Tax Return"),
};
const AMENDED_TITLES = {
  "companies-house-accounts": () => siteText("receipts.kind-revised-accounts", "Revised accounts"),
  "company-tax-return": () => siteText("receipts.kind-amended-ct600", "Amended Company Tax Return"),
};

/**
 * The title of a receipt's filing: "Revised accounts" or "Amended Company Tax Return" for an amended
 * receipt, "Accounts" or "Company Tax Return" inside a joint or long-period filing, otherwise the
 * filing's own kind, and "Receipt" when the list does not say.
 * @param {{kind?: string, receiptKind?: string, amended?: boolean}} receipt - one row of the receipt list
 * @param {{inJointFiling?: boolean, longPeriodLabel?: string}} [where] - longPeriodLabel names which return of a long
 *   period the receipt is ("1 of 2 (dates)")
 * @returns {string}
 */
export function receiptKindTitle(receipt, { inJointFiling = false, longPeriodLabel = "" } = {}) {
  const suffix = longPeriodLabel ? ` ${longPeriodLabel}` : "";
  if (receipt.amended && AMENDED_TITLES[receipt.kind]) return AMENDED_TITLES[receipt.kind]() + suffix;
  if ((inJointFiling || longPeriodLabel) && JOINT_TITLES[receipt.kind]) return JOINT_TITLES[receipt.kind]() + suffix;
  const title = KIND_TITLES[receipt.receiptKind];
  return title ? title() : siteText("receipts.kind-receipt", "Receipt");
}

/**
 * The company the receipt list gives for a receipt, as one line, or "" when it gives none.
 * @param {{companyName?: string, companyNumber?: string}} receipt
 * @returns {string}
 */
export function receiptDetail(receipt) {
  const name = typeof receipt.companyName === "string" ? receipt.companyName.trim() : "";
  const number = typeof receipt.companyNumber === "string" ? receipt.companyNumber.trim() : "";
  return name && number ? `${name} (${number})` : name || number;
}

/**
 * The period a receipt's filing refers to: one date for a single day or a point in time, otherwise
 * the start then the end; "" when the list gives no period.
 * @param {{periodStart?: string, periodEnd?: string}} receipt
 * @param {(iso: string) => string} dateText - an ISO date as the reader reads it
 * @returns {string}
 */
export function receiptPeriodText(receipt, dateText) {
  if (!receipt.periodEnd) return "";
  if (!receipt.periodStart || receipt.periodStart === receipt.periodEnd) return dateText(receipt.periodEnd);
  return siteText("widget.date-range", "{start} to {end}", { start: dateText(receipt.periodStart), end: dateText(receipt.periodEnd) });
}

/**
 * The receipts table's order: by the period's end, most recent first, then by the submission's kind,
 * then by when it was submitted, most recent first. A row with no period follows every row with one.
 * @param {{periodEnd?: string, kindTitle?: string, timestamp?: string}} first
 * @param {{periodEnd?: string, kindTitle?: string, timestamp?: string}} second
 * @returns {number}
 */
export function compareReceiptRows(first, second) {
  if (Boolean(first.periodEnd) !== Boolean(second.periodEnd)) return first.periodEnd ? -1 : 1;
  const byPeriod = String(second.periodEnd ?? "").localeCompare(String(first.periodEnd ?? ""));
  if (byPeriod) return byPeriod;
  const byKind = String(first.kindTitle ?? "").localeCompare(String(second.kindTitle ?? ""));
  if (byKind) return byKind;
  return String(second.timestamp ?? "").localeCompare(String(first.timestamp ?? ""));
}
