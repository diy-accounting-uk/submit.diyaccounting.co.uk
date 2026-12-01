// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-assessment-payment-links.js
// The GOV.UK pages a customer reads to pay their Self Assessment, and HMRC's Self Assessment bank
// details, as constants. The module uses no browser object.

/** GOV.UK's "Pay your Self Assessment tax bill" pages, each with its title as GOV.UK gives it. */
export const SELF_ASSESSMENT_PAYMENT_LINKS = Object.freeze({
  payBill: Object.freeze({ href: "https://www.gov.uk/pay-self-assessment-tax-bill", title: "Pay your Self Assessment tax bill" }),
  bankDetails: Object.freeze({
    href: "https://www.gov.uk/pay-self-assessment-tax-bill/bank-details",
    title: "Pay your Self Assessment tax bill: Make an online or telephone bank transfer",
  }),
  directDebit: Object.freeze({
    href: "https://www.gov.uk/pay-self-assessment-tax-bill/direct-debit",
    title: "Pay your Self Assessment tax bill: Direct Debit",
  }),
  budgetPaymentPlan: Object.freeze({
    href: "https://www.gov.uk/pay-self-assessment-tax-bill/pay-weekly-monthly",
    title: "Pay your Self Assessment tax bill: Pay weekly or monthly",
  }),
  throughTaxCode: Object.freeze({
    href: "https://www.gov.uk/pay-self-assessment-tax-bill/through-your-tax-code",
    title: "Pay your Self Assessment tax bill: Through your tax code",
  }),
});

/**
 * HMRC's two accounts for Self Assessment paid from a UK bank account, as GOV.UK's bank details page
 * gives them. A bill names the account to pay into; without a bill, either takes the payment. The
 * payment reference is the 10-digit UTR followed by the letter K.
 */
export const HMRC_SELF_ASSESSMENT_BANK_ACCOUNTS = Object.freeze([
  Object.freeze({ accountName: "HMRC Cumbernauld", sortCode: "08 32 10", accountNumber: "12001039" }),
  Object.freeze({ accountName: "HMRC Shipley", sortCode: "08 32 10", accountNumber: "12001020" }),
]);

/** The payment reference GOV.UK asks for: the UTR followed by K. */
export function selfAssessmentPaymentReference(utr) {
  return `${String(utr).replace(/\s+/g, "")}K`;
}

/** The working days GOV.UK says to allow for a first Direct Debit to Self Assessment. */
export const FIRST_DIRECT_DEBIT_WORKING_DAYS = 5;
