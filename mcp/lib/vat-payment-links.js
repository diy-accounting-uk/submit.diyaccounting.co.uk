// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mcp/lib/vat-payment-links.js
// The GOV.UK pages a customer reads to pay their VAT, and HMRC's VAT bank details, as constants.
// A copy of web/public/lib/vat-payment-links.js, which the npm package and the Lambda image cannot
// import from here; mcp/test/handoff-tools.test.js holds the two equal.

/** GOV.UK's pages on paying VAT, each with its title as GOV.UK gives it. */
export const VAT_PAYMENT_LINKS = Object.freeze({
  payVat: Object.freeze({ href: "https://www.gov.uk/pay-vat", title: "Pay your VAT bill" }),
  otherPaymentMethods: Object.freeze({
    href: "https://www.gov.uk/pay-vat/pay-using-another-payment-method",
    title: "Pay your VAT bill: pay using another payment method",
  }),
  directDebit: Object.freeze({ href: "https://www.gov.uk/pay-vat/direct-debit", title: "Pay your VAT bill: pay by Direct Debit" }),
  paymentDeadlines: Object.freeze({ href: "https://www.gov.uk/vat-payment-deadlines", title: "VAT payment deadline calculator" }),
  latePaymentPenalties: Object.freeze({
    href: "https://www.gov.uk/guidance/how-late-payment-penalties-work-if-you-pay-vat-late",
    title: "How late payment penalties work if you pay VAT late",
  }),
  latePaymentInterest: Object.freeze({
    href: "https://www.gov.uk/guidance/late-payment-interest-if-you-do-not-pay-vat-or-penalties-on-time",
    title: "Late payment interest if you do not pay VAT or penalties on time",
  }),
});

/**
 * HMRC's bank account for VAT paid from a UK bank account, as GOV.UK's "Pay using another payment
 * method" page gives it. The payment reference is the 9-digit VAT registration number.
 */
export const HMRC_VAT_BANK_DETAILS = Object.freeze({
  accountName: "HMRC VAT",
  sortCode: "08 32 00",
  accountNumber: "11963155",
  source: VAT_PAYMENT_LINKS.otherPaymentMethods.href,
});

/** The working days before a VAT return is sent by which GOV.UK says a Direct Debit must be set up. */
export const DIRECT_DEBIT_SETUP_WORKING_DAYS = 3;
