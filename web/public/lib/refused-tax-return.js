// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Whether the reader has sent HMRC another Company Tax Return for the company and period of a refused one, from what the
// receipts route lists. A refusal stays listed for 30 days, so an accepted return can stand beside it.

const paddedCompanyNumber = (number) => String(number).trim().toUpperCase().padStart(8, "0");

// A receipt of one of the two returns of a long period of account names the period of account beside its own.
const ownPeriod = ({ accountingPeriod, periodStart, periodEnd }) => accountingPeriod ?? { start: periodStart, end: periodEnd };

/**
 * An amendment is refused beside the accepted return that it amends, so a return accepted before the amendment was sent does
 * not stand in its place: only one accepted since does.
 * @param {{correlationId: string, companyNumber?: string, periodStart?: string, periodEnd?: string, amended?: boolean, submittedAt?: string}} refused
 * @param {{receipts?: object[], returnsInProgress?: object[]}} listed - the receipts, newest first, and the returns in progress
 * @returns {{accepted: object|null, amends: object|null, waiting: object|null, unanswered: object|null}} the receipt of the
 *   newest accepted return that stands in the refused one's place, or of the one that a refused amendment amends; a return that
 *   HMRC has not answered yet; one that it gave no answer to in 30 days. Null for each that is not there, or when the refused
 *   return does not name its company and period
 */
export function otherReturnsForThePeriod(refused, { receipts = [], returnsInProgress = [] }) {
  const { correlationId, companyNumber, periodStart, periodEnd, amended, submittedAt } = refused;
  if (!companyNumber || !periodStart || !periodEnd) return { accepted: null, amends: null, waiting: null, unanswered: null };
  const samePeriod = (other) =>
    Boolean(other.companyNumber) &&
    paddedCompanyNumber(other.companyNumber) === paddedCompanyNumber(companyNumber) &&
    ownPeriod(other).start === periodStart &&
    ownPeriod(other).end === periodEnd;
  const newest = receipts.find((receipt) => receipt.kind === "company-tax-return" && samePeriod(receipt)) ?? null;
  const isAmended = Boolean(amended && newest && newest.timestamp < submittedAt);
  // The list was read before the refusal when Check now found it, so it can still hold the refused return as pending.
  const another = (status) =>
    returnsInProgress.find((ctReturn) => ctReturn.status === status && ctReturn.correlationId !== correlationId && samePeriod(ctReturn)) ??
    null;
  return {
    accepted: isAmended ? null : newest,
    amends: isAmended ? newest : null,
    waiting: another("pending"),
    unanswered: another("no-answer"),
  };
}
