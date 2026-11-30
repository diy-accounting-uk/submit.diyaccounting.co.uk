// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/dueListCompaniesHouse.js
// The due list rows of a company business, from its Companies House profile, and of a sole trader,
// from the due rules alone. A company's accounts and confirmation statement rows come from the
// profile and are replaced on each write, so a filed period's rows go when the profile moves on. Its
// Company Tax Return and Corporation Tax payment rows are worked out from the accounting period and
// are never replaced: they stay due after the accounts are filed, until the user closes them or
// their ttl ends.

import { createLogger } from "../lib/logger.js";
import { ct600Rows, ctPaymentRows, itsaStandardRows, saPaymentRows } from "../../web/public/lib/due/due-rules.js";
import { filterTypeOf } from "../../web/public/lib/due/due-row-types.js";
import { putRows } from "../data/dynamoDbDueListRepository.js";
import { companiesHouseStopSecondsLeft, stopCompaniesHouseLookups } from "./companiesHouseLookupLimit.js";

const logger = createLogger({ source: "app/services/dueListCompaniesHouse.js" });

// The row types a company's profile states, which each profile read replaces.
export const PROFILE_ROW_TYPES = ["accounts", "confirmation-statement"];

const PAYMENT_TYPES = new Set(["ct-payment", "vat-payment", "sa-payment-on-account", "sa-balancing-payment"]);

function kindOf(type) {
  return PAYMENT_TYPES.has(type) ? "payment" : "filing";
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = (value) => typeof value === "string" && ISO_DATE.test(value);

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// A row as the due list stores it. A row with no period is keyed by its due date.
function storedRow(businessId, { type, periodStart, periodEnd, dueDate, source, rule }, readAt) {
  return {
    businessId,
    type,
    filterType: filterTypeOf(type),
    kind: kindOf(type),
    ...(periodStart ? { periodStart } : {}),
    ...(periodEnd ? { periodEnd } : { date: dueDate }),
    dueDate,
    source,
    ...(rule ? { rule } : {}),
    readAt,
  };
}

function computedRows(businessId, ruleRows, readAt) {
  return ruleRows.map((row) =>
    storedRow(
      businessId,
      { type: row.kind, periodStart: row.periodStart, periodEnd: row.periodEnd, dueDate: row.due, source: "computed", rule: row.rule },
      readAt,
    ),
  );
}

// The Company Tax Return and payment rows of a period of account, or none when its dates are not known.
function corporationTaxRows(businessId, periodStart, periodEnd, readAt) {
  if (!isIsoDate(periodStart) || !isIsoDate(periodEnd) || periodEnd < periodStart) return [];
  const period = { periodStart, periodEnd };
  return computedRows(businessId, [...ct600Rows(period), ...ctPaymentRows(period)], readAt);
}

/**
 * The rows of one company business from its profile: the accounts and confirmation statement as
 * Companies House states them, and the Company Tax Return and payment rows of the next accounts'
 * period. The last filed period's tax rows are added too while its return is not yet due, because a
 * return is often still to file after the accounts are.
 * @param {string} businessId
 * @param {object} profile - getCompanyProfile's profile
 * @param {string} readAt - ISO time of the read
 * @param {string} today - YYYY-MM-DD
 * @returns {object[]}
 */
export function companyRowsFromProfile(businessId, profile, readAt, today) {
  const rows = [];
  if (isIsoDate(profile?.accountsNextDue)) {
    rows.push(
      storedRow(
        businessId,
        {
          type: "accounts",
          periodStart: isIsoDate(profile.accountsNextPeriodStart) ? profile.accountsNextPeriodStart : undefined,
          periodEnd: isIsoDate(profile.accountsNextPeriodEnd) ? profile.accountsNextPeriodEnd : undefined,
          dueDate: profile.accountsNextDue,
          source: "companies-house",
        },
        readAt,
      ),
    );
  }
  if (isIsoDate(profile?.confirmationStatementNextDue)) {
    rows.push(
      storedRow(
        businessId,
        {
          type: "confirmation-statement",
          periodEnd: isIsoDate(profile.confirmationStatementNextMadeUpTo) ? profile.confirmationStatementNextMadeUpTo : undefined,
          dueDate: profile.confirmationStatementNextDue,
          source: "companies-house",
        },
        readAt,
      ),
    );
  }
  rows.push(...corporationTaxRows(businessId, profile?.accountsNextPeriodStart, profile?.accountsNextPeriodEnd, readAt));
  const lastTaxRows = corporationTaxRows(businessId, profile?.accountsLastPeriodStart, profile?.accountsLastPeriodEnd, readAt);
  if (lastTaxRows.some((row) => row.type === "ct600" && row.dueDate >= today)) rows.push(...lastTaxRows);
  return rows;
}

/** Selects the stored rows of a business that a profile read replaces: its accounts and confirmation statement. */
export function profileRowsOf(businessId) {
  return (stored) => stored.businessId === businessId && PROFILE_ROW_TYPES.includes(stored.type);
}

/** The tax year a date falls in, written like 2026-27: it starts on 6 April. */
export function taxYearOf(today) {
  const year = Number(today.slice(0, 4));
  const first = today >= `${year}-04-06` ? year : year - 1;
  return `${first}-${String((first + 1) % 100).padStart(2, "0")}`;
}

/** The next 6 April after a date, when a sole trader's rows move on a tax year. */
export function nextTaxYearStart(today) {
  const year = Number(today.slice(0, 4));
  return today < `${year}-04-06` ? `${year}-04-06` : `${year + 1}-04-06`;
}

function followingTaxYear(taxYear) {
  const first = Number(taxYear.slice(0, 4)) + 1;
  return `${first}-${String((first + 1) % 100).padStart(2, "0")}`;
}

/**
 * The rows of a sole trader for the current and next tax year: the Self Assessment payments, and
 * the standard Income Tax updates when the business is in Making Tax Digital for Income Tax and
 * HMRC has not been read for it.
 * @param {string} businessId
 * @param {{itsa?: boolean, hmrcReadAt?: string}} business
 * @param {string} readAt - ISO time of the write
 * @param {string} today - YYYY-MM-DD
 * @returns {object[]}
 */
export function soleTraderRows(businessId, business, readAt, today) {
  const current = taxYearOf(today);
  const years = [current, followingTaxYear(current)];
  const ruleRows = years.flatMap((taxYear) => [
    ...saPaymentRows(taxYear),
    ...(business?.itsa && !business?.hmrcReadAt ? itsaStandardRows(taxYear) : []),
  ]);
  return computedRows(businessId, ruleRows, readAt);
}

/** The day after a date: when a company is read again. */
export function nextReadDay(today) {
  return addDays(today, 1);
}

/**
 * Writes a sole trader's rows and moves its refresh to the next 6 April.
 * @param {string} userSub
 * @param {{businessId: string, itsa?: boolean, hmrcReadAt?: string}} business
 * @param {Date} [now]
 */
export async function writeSoleTraderRows(userSub, business, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const rows = soleTraderRows(business.businessId, business, now.toISOString(), today);
  return putRows(userSub, rows, () => false, { forBusiness: { id: business.businessId, set: { jobOn: nextTaxYearStart(today) } } });
}

const ACCOUNTS_TYPE = /^[a-z][a-z-]{0,40}$/;

/**
 * Writes a company's rows from a profile already read and moves its refresh to tomorrow.
 * @param {string} userSub
 * @param {{businessId: string}} business
 * @param {object} profile
 * @param {Date} [now]
 */
export async function writeCompanyRows(userSub, business, profile, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const rows = companyRowsFromProfile(business.businessId, profile, now.toISOString(), today);
  logger.info({ message: "Due list company rows built", rows: rows.length });
  // The kind of the last accounts filed tells the page which accounts form is the company's.
  const accountsType =
    typeof profile?.accountsLastType === "string" && ACCOUNTS_TYPE.test(profile.accountsLastType) ? profile.accountsLastType : null;
  return putRows(userSub, rows, profileRowsOf(business.businessId), {
    forBusiness: { id: business.businessId, set: { jobOn: nextReadDay(today), ...(accountsType ? { accountsType } : {}) } },
  });
}

/**
 * Reads a company's profile when the business is added, and writes its rows. During a Companies
 * House stop, or when the read fails, nothing is written and the hourly refresh reads it instead; a
 * 429 sets the stop.
 * @param {string} userSub
 * @param {{businessId: string, companyNumber: string}} business
 * @param {(companyNumber: string) => Promise<{chResponse: object, profile: object|null}>} readProfile
 * @returns {Promise<boolean>} Whether the rows were written
 */
export async function readAndWriteCompanyRows(userSub, business, readProfile) {
  if ((await companiesHouseStopSecondsLeft()) > 0) return false;
  const { chResponse, profile } = await readProfile(business.companyNumber);
  if (chResponse?.status === 429) await stopCompaniesHouseLookups(chResponse.headers?.["retry-after"]);
  if (!profile) return false;
  await writeCompanyRows(userSub, business, profile);
  return true;
}
