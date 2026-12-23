// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/filed-receipts.js
// The filings a person made that can fill an accounts form or the Company Tax Return: their HMRC
// Company Tax Return receipts and Companies House accounts receipts, each for a company and a
// period. A filing of another company, or of another period than the form already holds, is left
// out. The filed accounts document a receipt keeps is what fills the form.

export const FILLING_RECEIPT_KINDS = ["company-tax-return", "companies-house-accounts"];

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const FILED_RECEIPT_KINDS = {
  "company-tax-return": () => siteText("widget.books-filed-kind-ct600", "Company Tax Return"),
  "companies-house-accounts": () => siteText("widget.books-filed-kind-accounts", "Accounts filed at Companies House"),
};

const dayText = (isoDate) => globalThis.longDate.dayText(isoDate);

/** The receipt as an option of the list of filings. */
export function filedReceiptLabel(receipt) {
  return siteText("widget.books-filed-option", "{kind}, {start} to {end}, filed {date}", {
    kind: FILED_RECEIPT_KINDS[receipt.kind](),
    start: dayText(receipt.periodStart),
    end: dayText(receipt.periodEnd),
    date: dayText(receipt.timestamp),
  });
}

/** How the card's status line names the filing the figures came from. */
export function filedReceiptName(receipt) {
  const dates = { start: dayText(receipt.periodStart), end: dayText(receipt.periodEnd) };
  return receipt.kind === "company-tax-return"
    ? siteText("widget.books-filed-name-ct600", "your Company Tax Return for {start} to {end}", dates)
    : siteText("widget.books-filed-name-accounts", "your accounts filed at Companies House for {start} to {end}", dates);
}

// The receiptKind of each stored receipt that can fill a form: Company Tax Returns and the three kinds of accounts.
const FILLING_RECEIPT_KIND_LIST = "company-tax-return,micro-entity-accounts,small-company-accounts,accounts";

/** The person's or a client's receipts that can fill a form, or null when the list cannot be read. */
export async function fetchFillingReceipts(clientId) {
  const clientQuery = clientId ? `clientId=${encodeURIComponent(clientId)}&` : "";
  const response = await globalThis.fetchWithIdToken(`/api/v1/hmrc/receipt?${clientQuery}receiptKind=${FILLING_RECEIPT_KIND_LIST}`, {});
  return response.ok ? (await response.json()).receipts : null;
}

const normalisedNumber = (number) =>
  String(number ?? "")
    .trim()
    .toUpperCase();

/**
 * The receipts that can fill the form, newest first.
 * @param {Array<object>} receipts - the receipts route's list
 * @param {{companyNumber: string, periodStart?: string, periodEnd?: string}} form
 */
export function receiptsForForm(receipts, { companyNumber, periodStart, periodEnd }) {
  const company = normalisedNumber(companyNumber);
  if (!company) return [];
  const formHoldsPeriod = Boolean(periodStart && periodEnd);
  return (receipts ?? [])
    .filter((receipt) => FILLING_RECEIPT_KINDS.includes(receipt.kind))
    .filter((receipt) => normalisedNumber(receipt.companyNumber) === company)
    .filter((receipt) => !formHoldsPeriod || (receipt.periodStart === periodStart && receipt.periodEnd === periodEnd))
    .sort((first, second) => String(second.timestamp ?? "").localeCompare(String(first.timestamp ?? "")));
}

/** The filed accounts document a receipt keeps, as text, or null when it kept none. */
export function filedAccountsDocumentOf(record) {
  if (record?.kind === "company-tax-return") return record.filed?.accountsIxbrl || null;
  if (record?.kind === "companies-house-accounts") return record.filedDocument || null;
  return null;
}

/** The Company Tax Return boxes a receipt was filed with, or null for accounts. */
export function filedBoxesOf(record) {
  return record?.kind === "company-tax-return" && record.filed?.boxes ? record.filed.boxes : null;
}
