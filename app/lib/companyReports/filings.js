// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/filings.js
// The filing record and timeliness report: each accounts filing and confirmation statement (or
// annual return) with its made-up date, the date Companies House processed it, the days between
// them, and the usual time limit for it; above them, the next due dates and whether the register
// marks either as overdue.
//
// The usual time limits are GOV.UK's for a private company:
//   https://www.gov.uk/prepare-file-annual-accounts-for-limited-company - the first accounts 21
//   months after incorporation, later accounts 9 months after the end of the financial year;
//   https://www.gov.uk/guidance/confirmation-statement-guidance - a confirmation statement up to 14
//   days after the end of the review period.
// A public company's limits, and an annual return's, are not in those sources, so their rows show
// the days only. The register gives the date Companies House processed a filing, not the date it
// received it.

import { cachedCompaniesHouseGet, cachedCompaniesHouseGetAllPages } from "../../services/companiesHouseCache.js";
import { addDays, addMonths } from "../../services/ct600Figures.js";
import { isAccountsFiling, isAmendedAccounts } from "../../services/companiesHouseFiledAccounts.js";

// The module returns dates, counts and codes; the page words them. This is the text it returns.
export const REPORT_WORDING = [];

const FIRST_ACCOUNTS_MONTHS = 21;
const LATER_ACCOUNTS_MONTHS = 9;
const CONFIRMATION_STATEMENT_DAYS = 14;

// The company types GOV.UK's private company time limits are for.
const PRIVATE_COMPANY_TYPES = new Set([
  "ltd",
  "private-unlimited",
  "private-limited-guarant-nsc",
  "private-limited-guarant-nsc-limited-exemption",
  "private-limited-shares-section-30-exemption",
  "private-unlimited-nsc",
]);

// The row a filing history item gives, or null. The register files more than accounts under the
// accounts category (a change of accounting reference date is AA01), so accounts are told by their
// type: a set of accounts is timed against its limit, and amended accounts are a second filing for a
// period already filed, listed beside it and timed against nothing.
function kindOf(item) {
  if (isAccountsFiling(item)) return isAmendedAccounts(item) ? "amended-accounts" : "accounts";
  if (item.category === "confirmation-statement") return "confirmation-statement";
  if (item.category === "annual-return") return "annual-return";
  return null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The whole days from one ISO date to a later one; negative when the second is earlier. */
export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);
}

// The made-up date of a filing: the register's description value, else the action date it gives.
function madeUpDateOf(item) {
  return item.description_values?.made_up_date ?? item.action_date ?? null;
}

/**
 * The usual time limit of one filing, or null when the sources give none for it.
 * @param {{kind: string, madeUpTo: string|null}} row
 * @param {{privateCompany: boolean, incorporatedOn: string|undefined, firstAccounts: boolean}} company
 * @returns {{rule: string, limitDate: string}|null}
 */
export function usualTimeLimit(row, { privateCompany, incorporatedOn, firstAccounts }) {
  if (!privateCompany || !row.madeUpTo) return null;
  if (row.kind === "accounts") {
    if (firstAccounts) {
      return incorporatedOn ? { rule: "first-accounts", limitDate: addMonths(incorporatedOn, FIRST_ACCOUNTS_MONTHS) } : null;
    }
    return { rule: "accounts", limitDate: addMonths(row.madeUpTo, LATER_ACCOUNTS_MONTHS) };
  }
  if (row.kind === "confirmation-statement") {
    return { rule: "confirmation-statement", limitDate: addDays(row.madeUpTo, CONFIRMATION_STATEMENT_DAYS) };
  }
  return null;
}

// The report's state when a read did not answer: the call limit, the stop after a 429, or a part
// too large to keep.
function cutShortOf(answer) {
  if (answer.ok) return {};
  if (answer.callLimitReached) return { callLimitReached: true };
  if (answer.status === 429) return { partial: true, ...(answer.retryAfterSeconds ? { retryAfterSeconds: answer.retryAfterSeconds } : {}) };
  if (answer.tooLarge) return { tooLarge: true };
  return {};
}

/**
 * Build the report from a company's profile and the items of its filing history.
 * @param {object|null} profile - the trimmed profile, or null when it was not read
 * @param {object[]} items - the filing history items, newest first
 * @param {{historyComplete: boolean}} options - whether the items are the whole history, so the
 *   oldest accounts filing among them is the company's first
 */
export function filingsFromRecord(profile, items, { historyComplete }) {
  const privateCompany = PRIVATE_COMPANY_TYPES.has(profile?.type);
  const incorporatedOn = profile?.date_of_creation;
  const filings = items
    .filter((item) => kindOf(item))
    .map((item) => ({
      kind: kindOf(item),
      type: item.type,
      transactionId: item.transaction_id,
      madeUpTo: madeUpDateOf(item),
      processedOn: item.date,
    }));
  const accountsMadeUpDates = filings.filter((row) => row.kind === "accounts" && row.madeUpTo).map((row) => row.madeUpTo);
  const firstMadeUpTo = historyComplete && accountsMadeUpDates.length > 0 ? accountsMadeUpDates.sort()[0] : null;

  const rows = filings.map((row) => {
    const daysAfterPeriodEnd = row.madeUpTo && row.processedOn ? daysBetween(row.madeUpTo, row.processedOn) : null;
    const limit = usualTimeLimit(row, { privateCompany, incorporatedOn, firstAccounts: row.madeUpTo === firstMadeUpTo });
    if (!limit) return { ...row, daysAfterPeriodEnd, rule: null };
    const daysAfterLimit = row.processedOn ? daysBetween(limit.limitDate, row.processedOn) : null;
    return {
      ...row,
      daysAfterPeriodEnd,
      rule: limit.rule,
      limitDate: limit.limitDate,
      limitDays: daysBetween(row.madeUpTo, limit.limitDate),
      ...(daysAfterLimit !== null && daysAfterLimit > 0 ? { daysAfterLimit } : {}),
    };
  });

  const countOf = (kind) => rows.filter((row) => row.kind === kind).length;
  const afterLimitOf = (kind) => rows.filter((row) => row.kind === kind && row.daysAfterLimit).length;
  const accounts = profile?.accounts;
  const statement = profile?.confirmation_statement;
  return {
    companyType: profile?.type ?? null,
    limitsApply: privateCompany,
    next: {
      accounts: accounts?.next_accounts
        ? {
            madeUpTo: accounts.next_accounts.period_end_on ?? null,
            dueOn: accounts.next_accounts.due_on ?? null,
            overdue: Boolean(accounts.next_accounts.overdue),
          }
        : null,
      confirmationStatement: statement
        ? { madeUpTo: statement.next_made_up_to ?? null, dueOn: statement.next_due ?? null, overdue: Boolean(statement.overdue) }
        : null,
    },
    referenceDateChanges: items
      .filter((item) => item.type === "AA01")
      .map((item) => ({ transactionId: item.transaction_id, processedOn: item.date, newDate: item.description_values?.new_date ?? null })),
    rows,
    counts: {
      accounts: countOf("accounts"),
      accountsAfterLimit: afterLimitOf("accounts"),
      confirmationStatements: countOf("confirmation-statement"),
      confirmationStatementsAfterLimit: afterLimitOf("confirmation-statement"),
      amendedAccounts: countOf("amended-accounts"),
      annualReturns: countOf("annual-return"),
    },
  };
}

/**
 * The filing record and timeliness report of one company.
 * @param {string} companyNumber
 * @returns {Promise<object>} the report, with readAt when a read answered and, when a read was cut
 *   short, its state; notFound when the register has no such company
 */
export async function filingsReport(companyNumber) {
  const profileAnswer = await cachedCompaniesHouseGet(companyNumber, `/company/${companyNumber}`, {}, { kind: "profile" });
  if (!profileAnswer.ok && profileAnswer.status === 404)
    return { notFound: true, ...(profileAnswer.readAt ? { readAt: profileAnswer.readAt } : {}) };
  const historyAnswer = await cachedCompaniesHouseGetAllPages(
    companyNumber,
    `/company/${companyNumber}/filing-history`,
    {},
    {
      kind: "filingHistory",
    },
  );
  const items = historyAnswer.ok ? historyAnswer.data.items : historyAnswer.partialItems || [];
  const historyComplete = historyAnswer.ok && !historyAnswer.data.truncated;
  const readTimes = [profileAnswer.readAt, historyAnswer.readAt].filter(Boolean).sort();
  return {
    ...filingsFromRecord(profileAnswer.ok ? profileAnswer.data : null, items, { historyComplete }),
    ...(readTimes.length > 0 ? { readAt: readTimes[0] } : {}),
    ...cutShortOf(profileAnswer),
    ...cutShortOf(historyAnswer),
  };
}
