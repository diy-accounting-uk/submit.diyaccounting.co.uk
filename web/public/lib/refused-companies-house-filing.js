// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Whether a Companies House filing that Companies House accepted stands in the place of another one that it refused. The
// filing's page and the refusal email both ask here, so they say the same. A plain ES module, so the browser and app/ both
// read it.

const paddedCompanyNumber = (number) => String(number).trim().toUpperCase().padStart(8, "0");

const ACCOUNTS = "accounts";
const CONFIRMATION_STATEMENT = "confirmation-statement";

const sameKindAndCompany = (one, other) =>
  one.kind === other.kind &&
  Boolean(one.companyNumber && other.companyNumber) &&
  paddedCompanyNumber(one.companyNumber) === paddedCompanyNumber(other.companyNumber);

/** Whether a kind of filing names the period or the date it is for, so that two of them can be known to be the same filing. */
export const namesItsPeriod = (kind) => kind === ACCOUNTS || kind === CONFIRMATION_STATEMENT;

/**
 * What an accepted filing is to another one of the filer's.
 * - "same": accounts for the same period end, or a confirmation statement made up to the same date. Accounts sent to revise
 *   the accepted ones are not the same as those that they revise, so only accounts accepted since stand in their place.
 * - "later": a confirmation statement made up to a later date, or another form of the same kind, sent since. A later
 *   statement confirms all that an earlier one does. A form with no period can hold the same change or another one, such as
 *   another officer's, so only the filer can tell.
 * @param {{kind: string, companyNumber?: string, periodEnd?: string, amended?: boolean, sentAt: string}} filing
 * @param {{kind: string, companyNumber?: string, periodEnd?: string, sentAt: string}} accepted
 * @returns {"same"|"later"|null}
 */
export function standsFor(filing, accepted) {
  if (!sameKindAndCompany(filing, accepted)) return null;
  const since = accepted.sentAt > filing.sentAt;
  if (!namesItsPeriod(filing.kind)) return since ? "later" : null;
  if (!filing.periodEnd || !accepted.periodEnd) return null;
  if (accepted.periodEnd === filing.periodEnd) return filing.amended && !since ? null : "same";
  return filing.kind === CONFIRMATION_STATEMENT && since && accepted.periodEnd > filing.periodEnd ? "later" : null;
}

// The receipts list names accounts by the size of the company (receiptKind); a filing in progress is "accounts" for both.
const kindOfReceipt = ({ kind, receiptKind }) => (kind === "companies-house-accounts" ? ACCOUNTS : receiptKind);

/**
 * The filer's other filings of the same kind for the company of a refused one, from what the receipts route lists.
 * @param {{submissionNumber: string, kind: string, companyNumber?: string, periodEnd?: string, amended?: boolean, submittedAt: string}} refused
 * @param {{receipts?: object[], filingsInProgress?: object[]}} listed - the receipts, newest first, and the filings in progress
 * @returns {{same: object|null, later: object|null, waiting: object|null}} the receipt of the accepted filing that is the
 *   same or a later one, and a filing that Companies House has not decided; null for each that is not there
 */
export function otherFilingsOfTheKind(refused, { receipts = [], filingsInProgress = [] }) {
  const filing = { ...refused, sentAt: refused.submittedAt };
  const receiptThat = (stands) =>
    receipts.find(
      (receipt) =>
        standsFor(filing, {
          kind: kindOfReceipt(receipt),
          companyNumber: receipt.companyNumber,
          periodEnd: receipt.periodEnd,
          sentAt: receipt.timestamp,
        }) === stands,
    ) ?? null;
  const waits = (other) =>
    other.status === "pending" &&
    other.submissionNumber !== refused.submissionNumber &&
    sameKindAndCompany(other, refused) &&
    (!namesItsPeriod(refused.kind) || other.periodEnd === refused.periodEnd);
  return { same: receiptThat("same"), later: receiptThat("later"), waiting: filingsInProgress.find(waits) ?? null };
}
