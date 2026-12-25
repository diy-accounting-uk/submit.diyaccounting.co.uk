// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/second-return-standing.js
// How return 2 of a long period of account stands, from what the receipts route lists, for the filing's page and the form.

const CT_RETURN_KIND = "company-tax-return";
export const RECEIPT_ROUTE = "/api/v1/hmrc/receipt";

/** The form's address that sends return 2 alone, from the receipt name of return 1. */
export function secondReturnHref(receiptName, clientId) {
  return `fileCompanyTaxReturn.html?${new URLSearchParams({ second: receiptName, ...(clientId ? { clientId } : {}) })}`;
}

/**
 * Where return 2 of a filing stands, from what the receipts route lists. A return that HMRC can hold goes before a refused
 * one, because a second send of it is the worst outcome.
 * @param {string} filingId - the filing id that both returns share
 * @param {{receipts?: object[], companyTaxReturnsInProgress?: object[]}} listed - the receipts are newest first
 * @returns {{first: object|null, state: "accepted"|"waiting"|"no-answer"|"refused"|"not-sent", second: object|null}} the newest
 *   receipt of return 1, which an amendment can have replaced, and the entry that gives return 2 its state
 */
export function secondReturnOf(filingId, { receipts = [], companyTaxReturnsInProgress = [] }) {
  const ofFiling = (part) => (entry) => entry.longPeriod?.filingId === filingId && entry.longPeriod.part === part;
  const accepted = receipts.filter(({ kind }) => kind === CT_RETURN_KIND);
  const first = accepted.find(ofFiling(1)) ?? null;
  const second = accepted.find(ofFiling(2));
  if (second) return { first, state: "accepted", second };
  const sent = companyTaxReturnsInProgress.filter(ofFiling(2)).sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  for (const [state, status] of [
    ["waiting", "pending"],
    ["no-answer", "no-answer"],
    ["refused", "rejected"],
  ]) {
    const entry = sent.find((ctReturn) => ctReturn.status === status);
    if (entry) return { first, state, second: entry };
  }
  return { first, state: "not-sent", second: null };
}

const listPath = (clientId) => (clientId ? `${RECEIPT_ROUTE}?clientId=${encodeURIComponent(clientId)}` : RECEIPT_ROUTE);

/** A route's JSON answer, or null when it does not answer. */
export async function readJson(path) {
  const response = await window.fetchWithIdToken(path, {});
  return response.ok ? response.json() : null;
}

/** What the receipts route lists for the reader, or for one of a practice's clients; null when it does not answer. */
export const listedReturns = (clientId) => readJson(listPath(clientId));
