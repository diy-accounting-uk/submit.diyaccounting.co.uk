// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Whether the reader has sent HMRC another Company Tax Return for the company and period of a refused one, from what the
// receipts route lists. A refusal stays listed for 30 days, so an accepted return can stand beside it.

const paddedCompanyNumber = (number) => String(number).trim().toUpperCase().padStart(8, "0");

/**
 * @param {{correlationId: string, companyNumber?: string, periodStart?: string, periodEnd?: string}} refused
 * @param {{receipts?: object[], returnsInProgress?: object[]}} listed - the receipts, newest first, and the returns in progress
 * @returns {{accepted: object|null, waiting: object|null}} the newest accepted return's receipt, and a return that HMRC
 *   has not answered; null for each that is not there, or when the refused return does not name its company and period
 */
export function otherReturnsForThePeriod(refused, { receipts = [], returnsInProgress = [] }) {
  const { correlationId, companyNumber, periodStart, periodEnd } = refused;
  if (!companyNumber || !periodStart || !periodEnd) return { accepted: null, waiting: null };
  const samePeriod = (other) =>
    Boolean(other.companyNumber) &&
    paddedCompanyNumber(other.companyNumber) === paddedCompanyNumber(companyNumber) &&
    other.periodStart === periodStart &&
    other.periodEnd === periodEnd;
  return {
    accepted: receipts.find((receipt) => receipt.kind === "company-tax-return" && samePeriod(receipt)) ?? null,
    // The list was read before the refusal when Check now found it, so it can still hold the refused return as pending.
    waiting:
      returnsInProgress.find(
        (ctReturn) => ctReturn.status === "pending" && ctReturn.correlationId !== correlationId && samePeriod(ctReturn),
      ) ?? null,
  };
}
