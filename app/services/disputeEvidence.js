// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/disputeEvidence.js
//
// The evidence a dispute of a filing fee payment is contested with, as Stripe's dispute evidence
// text fields: what was bought, by whom, the Companies House filing it paid for and when Companies
// House accepted it, and the terms' fee and refund clauses. Only a fee whose filing Companies House
// accepted is contested; the webhook decides that from the charge's acceptedAt.

export const TERMS_FEES_URL = "https://submit.diyaccounting.co.uk/terms.html#fees-and-bundles";

// What each fee-bearing activity files, in the words a card issuer reads.
const FILING_KINDS = {
  "file-confirmation-statement": "a confirmation statement (CS01)",
  "change-company-name": "a change of company name (NM01)",
};

// The terms' section 10, "Bundles, tokens, fees and subscriptions": the filing fee clause for each
// fee-bearing activity, and the refunds clause. The filing fee clause names the confirmation
// statement only, so a change of name's dispute says what the terms do say about its fee.
const TERMS_FEE_CLAUSES = {
  "file-confirmation-statement":
    "Filing a confirmation statement through Submit's Companies House presenter costs £61.35 for each filing, on top of the " +
    "bundle; the £61.35 includes Companies House's £50 fee.",
  "change-company-name":
    "The terms' filing fee clause names the confirmation statement and states no fee for a change of company name. The " +
    "customer paid the change of name fee at a Stripe Checkout that showed its amount before payment, and the terms' refunds " +
    "clause covers every filing fee.",
};
const TERMS_REFUND_CLAUSE =
  "We do not refund a subscription or a filing fee, except where the law requires it or where the Service has been unavailable " +
  "for more than 7 days in a row. A filing fee for a Companies House filing that Companies House rejects, because of a fault in " +
  "the Service, is refunded or the filing is made again at no charge. This Service is for business use. Consumer cancellation " +
  "rights, including the 14-day cooling-off period, do not apply.";

/** The company number a fee charge's subject names: the part before its first separator. */
export function companyNumberOf(subjectKey) {
  return String(subjectKey ?? "").split(/[#:]/)[0] || null;
}

function moneyText(amount, currency) {
  if (typeof amount !== "number") return null;
  const code = (currency ?? "gbp").toUpperCase();
  const symbol = code === "GBP" ? "£" : `${code} `;
  return symbol + (amount / 100).toFixed(2);
}

/**
 * The evidence for a dispute of a fee payment whose filing Companies House accepted.
 * @param {{dispute: object, charge: {activityId: string, subjectKey: string, acceptedAt: string, submissionNumber: string,
 *   amount?: number, currency?: string}, customerEmail?: string}} input
 * @returns {{product_description: string, customer_email_address?: string, service_date: string,
 *   uncategorized_text: string, refund_policy_disclosure: string}}
 */
export function feeDisputeEvidence({ dispute, charge, customerEmail }) {
  if (!charge?.acceptedAt) throw new Error(`Dispute ${dispute?.id}: the fee's filing has no acceptance to contest with`);
  const kind = FILING_KINDS[charge.activityId] ?? `a Companies House filing (${charge.activityId})`;
  const companyNumber = companyNumberOf(charge.subjectKey);
  const paid = moneyText(charge.amount ?? dispute?.amount, charge.currency ?? dispute?.currency);
  const paidText = paid ? `, paid ${paid}` : "";
  return {
    product_description:
      `The filing fee for ${kind}, which DIY Accounting Submit filed with Companies House for company ${companyNumber} ` +
      `through its Companies House presenter account${paidText}. The fee includes Companies House's own fee, ` +
      "which Submit paid to Companies House when it made the filing.",
    ...(customerEmail ? { customer_email_address: customerEmail } : {}),
    service_date: String(charge.acceptedAt).slice(0, 10),
    uncategorized_text: [
      `Company number: ${companyNumber}`,
      `Filing: ${kind}`,
      `Companies House submission number: ${charge.submissionNumber}`,
      `Accepted by Companies House: ${charge.acceptedAt}`,
      "Companies House accepted the filing and put it on the public register, so the service paid for was delivered in full.",
    ].join("\n"),
    refund_policy_disclosure: [TERMS_FEE_CLAUSES[charge.activityId], TERMS_REFUND_CLAUSE, `The terms: ${TERMS_FEES_URL}`]
      .filter(Boolean)
      .join(" "),
  };
}
