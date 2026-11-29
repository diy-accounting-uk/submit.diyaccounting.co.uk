// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/receiptKind.js
// The kind of filing a stored receipt records, read from the receipt alone. A receipt stored since
// the receipt writer kept the kind names it; an earlier one is known by its own fields: the kind
// Companies House and Company Tax Return receipts carry, HMRC's VAT receipt fields, or an Income
// Tax receipt's fields.

const ACCOUNTS = "companies-house-accounts";
const COMPANY_TAX_RETURN = "company-tax-return";
const COMPANIES_HOUSE_FORM_KINDS = new Set([
  "confirmation-statement",
  "psc-verification-statement",
  "psc-cessation",
  "psc-change-details",
  "accounting-reference-date",
  "officer-resignation",
  "sail-address",
  "record-location",
  "change-of-name",
  "psc-statement-notification",
  "psc-statement-withdrawal",
  "psc-notification",
  "officer-appointment",
  "officer-change",
  "allotment-of-shares",
]);
const WRITER_KINDS = { "ct-return": COMPANY_TAX_RETURN };

// The filed iXBRL names the entity's size: the micro-entity and the small company builders each
// mark their own.
function accountsKindOf(filedDocument) {
  if (typeof filedDocument !== "string") return "accounts";
  if (filedDocument.includes("bus:Micro-entities")) return "micro-entity-accounts";
  if (filedDocument.includes("bus:SmallEntities")) return "small-company-accounts";
  return "accounts";
}

const has = (receipt, ...fields) => fields.some((field) => Object.hasOwn(receipt, field));

/**
 * The kind of filing a stored receipt records, or null when the receipt does not say.
 * @param {object} receipt - the stored receipt
 * @returns {string|null}
 */
export function receiptKindOf(receipt) {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) return null;
  if (receipt.kind === ACCOUNTS) return accountsKindOf(receipt.filedDocument);
  if (receipt.kind === COMPANY_TAX_RETURN) return COMPANY_TAX_RETURN;
  if (COMPANIES_HOUSE_FORM_KINDS.has(receipt.kind)) return receipt.kind;
  if (typeof receipt.receiptKind === "string" && receipt.receiptKind !== "accounts") {
    return WRITER_KINDS[receipt.receiptKind] ?? receipt.receiptKind;
  }
  if (has(receipt, "chargeRefNumber", "paymentIndicator", "processingDate")) return "vat-return";
  if (has(receipt, "calculationType", "totalIncomeTaxAndNicsDue")) return "itsa-final-declaration";
  if (has(receipt, "model")) return "itsa-update";
  if (has(receipt, "submissionNumber")) return "companies-house-filing";
  return null;
}
