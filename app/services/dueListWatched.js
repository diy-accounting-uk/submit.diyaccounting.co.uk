// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/dueListWatched.js
// The watched companies on the due list: each company on an account's watch list is a business of
// kind watched while the account's watch alerts are on, and the daily refresh compares each one's
// latest filings with the last it saw for that account.

import { createHash } from "node:crypto";

/**
 * A watched company's business id. A due list business id holds no identifier, so the company
 * number goes in as letters made from its hash.
 * @param {string} companyNumber
 * @returns {string}
 */
export function watchedBusinessId(companyNumber) {
  const letters = createHash("sha256")
    .update(`watched:${companyNumber}`)
    .digest("hex")
    .slice(0, 16)
    .replace(/[0-9a-f]/g, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)));
  return `watched-${letters}`;
}

/**
 * What a settings write changes on the due list's watched businesses: a business for each company
 * on the watch list that has none, and the removal of each that is no longer on it. With watch
 * alerts off every watched business goes.
 * @param {{watchedCompanies: string[], watchAlerts: boolean, businesses: Array<{businessId: string, kind: string, companyNumber?: string}>}} input
 * @returns {{add: string[], remove: string[]}} Company numbers to add, business ids to remove
 */
export function watchedBusinessChanges({ watchedCompanies, watchAlerts, businesses }) {
  const wanted = new Set(watchAlerts ? watchedCompanies : []);
  const watched = businesses.filter((business) => business.kind === "watched");
  const held = new Set(watched.map((business) => business.companyNumber));
  return {
    add: [...wanted].filter((companyNumber) => !held.has(companyNumber)),
    remove: watched.filter((business) => !wanted.has(business.companyNumber)).map((business) => business.businessId),
  };
}

/**
 * The filings on page 1 of a company's history, newest first, that are newer than the last one an
 * account saw. The seen transaction marks the line when it is still on the page; otherwise the
 * filings dated after the seen date are new.
 * @param {Array<{transactionId: string, date: string}>} filings - Newest first
 * @param {{lastTransactionId: string|null, lastTransactionDate: string|null}} seen
 * @returns {Array<object>}
 */
export function newFilingsSince(filings, seen) {
  const at = seen.lastTransactionId ? filings.findIndex((filing) => filing.transactionId === seen.lastTransactionId) : -1;
  if (at >= 0) return filings.slice(0, at);
  if (!seen.lastTransactionDate) return filings;
  return filings.filter((filing) => filing.date > seen.lastTransactionDate);
}

/** What an account last saw of a company: its newest filing, or nothing when the history is empty. */
export function seenOf(filings) {
  const newest = filings[0];
  return { lastTransactionId: newest?.transactionId ?? null, lastTransactionDate: newest?.date ?? null };
}
