// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The groups the operator dashboard puts each outbound api in, by organisation. A group lists the
// api templates it holds as SQL LIKE patterns, matched in order: the first group with a pattern
// that matches takes the call, and a call that none matches reads "other". A group can name the
// calling function instead, so the scheduled Stripe reconcile reads apart from the webhook's calls
// to the same api.

export const OTHER_API_GROUP = "other";

/**
 * @type {Array<{org: string, id: string, label: string, apis?: string[], functions?: string[]}>}
 */
export const INTEGRATION_API_GROUPS = [
  { org: "hmrc", id: "hmrc-vat", label: "VAT", apis: ["% /organisations/vat/%"] },
  { org: "hmrc", id: "hmrc-sign-in", label: "Sign-in", apis: ["% /oauth/token"] },
  { org: "hmrc", id: "hmrc-fraud-prevention", label: "Fraud prevention test", apis: ["% /test/fraud-prevention-headers/%"] },
  { org: "hmrc", id: "hmrc-corporation-tax", label: "Corporation Tax", apis: ["TE HMRC-CT-%"] },
  {
    org: "companies-house",
    id: "companies-house-lookups",
    label: "Lookups",
    apis: ["% /search/companies%", "% /company/%", "% /officers/%", "% /disqualified-officers/%"],
  },
  { org: "companies-house", id: "companies-house-documents", label: "Documents", apis: ["% /document/%"] },
  { org: "companies-house", id: "companies-house-filing", label: "XML Gateway filing", apis: ["XMLGW %"] },
  { org: "stripe", id: "stripe-reconcile", label: "Reconcile", functions: ["%-env-stripe-reconcile"] },
  {
    org: "stripe",
    id: "stripe-affiliates",
    label: "Affiliates",
    apis: ["% /v1/accounts%", "% /v1/account_links%", "% /v1/transfers%"],
  },
  {
    org: "stripe",
    id: "stripe-checkout",
    label: "Checkout and portal",
    apis: ["% /v1/checkout/%", "% /v1/billing_portal/%", "% /v1/payment_links%"],
  },
  {
    org: "stripe",
    id: "stripe-subscriptions",
    label: "Subscriptions and invoices",
    apis: [
      "% /v1/subscriptions%",
      "% /v1/invoices%",
      "% /v1/invoice_payments%",
      "% /v1/customers%",
      "% /v1/charges%",
      "% /v1/payment_intents%",
      "% /v1/refunds%",
      "% /v1/disputes%",
      "% /v1/balance_transactions%",
    ],
  },
];

// A LIKE pattern as a regular expression: % is any run of characters and _ any one character.
function likeToRegExp(pattern) {
  const body = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${body}$`);
}

const sqlString = (value) => `'${value.replace(/'/g, "''")}'`;

/**
 * The group of one call.
 * @param {{org: string, api: string|null, functionName?: string|null}} call
 * @returns {string} a group id, or "other"
 */
export function integrationApiGroupOf({ org, api, functionName = null }) {
  const group = INTEGRATION_API_GROUPS.find(
    (each) =>
      each.org === org &&
      ((each.functions || []).some((pattern) => functionName && likeToRegExp(pattern).test(functionName)) ||
        (each.apis || []).some((pattern) => api && likeToRegExp(pattern).test(api))),
  );
  return group ? group.id : OTHER_API_GROUP;
}

/**
 * The label of a group id.
 * @param {string} id
 * @returns {string}
 */
export function integrationApiGroupLabel(id) {
  return INTEGRATION_API_GROUPS.find((group) => group.id === id)?.label ?? "Other";
}

/**
 * The groups of one organisation, in the table's order.
 * @param {string} org
 * @returns {string[]}
 */
export function integrationApiGroupIds(org) {
  return INTEGRATION_API_GROUPS.filter((group) => group.org === org).map((group) => group.id);
}

/**
 * The SQL expression of a call's group over the integration call views' columns.
 * @param {string} org
 * @returns {string}
 */
export function integrationApiGroupSql(org) {
  const cases = INTEGRATION_API_GROUPS.filter((group) => group.org === org).map((group) => {
    const conditions = [
      ...(group.functions || []).map((pattern) => `function_name LIKE ${sqlString(pattern)}`),
      ...(group.apis || []).map((pattern) => `api LIKE ${sqlString(pattern)}`),
    ];
    return `WHEN ${conditions.join(" OR ")} THEN ${sqlString(group.id)}`;
  });
  return `CASE ${cases.join(" ")} ELSE ${sqlString(OTHER_API_GROUP)} END`;
}
