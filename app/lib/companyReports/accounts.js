// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/accounts.js
// The accounts figures report: one column for each year end the company's filed accounts give (up
// to five filings, and the prior year of the oldest), and the change between the two latest years.
// Each year's figures come from the filing whose own year it is. A set filed on paper, one with no
// iXBRL document, and one the reader refuses each say so in their column; nothing is guessed.

import { cachedAccountsFigures } from "../../services/companiesHouseAccountsFigures.js";
import { cachedCompaniesHouseGetAllPages } from "../../services/companiesHouseCache.js";
import { isAccountsFiling, accountsTypeOf } from "../../services/companiesHouseFiledAccounts.js";

// The module states figures and outcomes only; the words its view shows are on the reports page.
export const REPORT_WORDING = [];

/** The most filings the report reads figures from. */
export const MAX_FILINGS = 5;

/** The figures the report shows, in order, and where each one is stated. */
export const FIGURES = [
  { name: "netAssets", from: "balanceSheet" },
  { name: "cashAtBank", from: "balanceSheet" },
  { name: "debtors", from: "balanceSheet" },
  { name: "creditorsWithinOneYear", from: "balanceSheet" },
  { name: "creditorsAfterOneYear", from: "balanceSheet" },
  { name: "turnover", from: "profitAndLoss" },
  { name: "profit", from: "profitAndLoss" },
  { name: "averageEmployees", from: "employees" },
];

function numberOrNull(value) {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
}

// Each set once: an amended set made up to the same date as an earlier one replaces it, and the
// register lists the newer filing first.
function newestSetPerYearEnd(items) {
  const seen = new Set();
  return items.filter((item) => {
    const madeUpDate = item.description_values?.made_up_date;
    if (!madeUpDate) return true;
    if (seen.has(madeUpDate)) return false;
    seen.add(madeUpDate);
    return true;
  });
}

// One year's figures from a mapped set: "currentYear" or "priorYear". A figure the set does not
// state is null; turnover and profit are absent when the set delivers no profit and loss account.
function yearFigures(data, year) {
  const balanceSheet = data.balanceSheet?.[year] ?? {};
  const profitAndLoss = data.profitAndLoss?.[year] ?? null;
  return Object.fromEntries(
    FIGURES.map(({ name, from }) => {
      if (from === "balanceSheet") return [name, numberOrNull(balanceSheet[name])];
      if (from === "profitAndLoss") return [name, profitAndLoss ? numberOrNull(profitAndLoss[name]) : null];
      return [name, year === "currentYear" ? numberOrNull(data.averageEmployees) : null];
    }),
  );
}

function hasBalanceSheet(balanceSheet) {
  return Object.values(balanceSheet ?? {}).some((value) => numberOrNull(value) !== null);
}

// Why turnover and profit are not stated, when they are not: the set is micro-entity accounts, or
// small company accounts filed without the profit and loss account.
function profitAndLossNotStated(data) {
  if (data.profitAndLoss) return null;
  if (data.dormant) return "dormant";
  return data.regime === "micro" ? "micro-entity" : "filleted";
}

// Why a set's figures were not read, each cause apart: the view's call limit, the stop after
// Companies House's own limit, a document too large to keep, or another failure of the read.
function unreadState(answer) {
  if (answer.callLimitReached) return { state: "not-read-call-limit" };
  if (answer.status === 429) return { state: "not-read-rate-limited" };
  if (answer.tooLarge) return { state: "too-large" };
  return { state: "not-read-failed", status: answer.status };
}

function columnOfSet(item, answer) {
  const base = {
    transactionId: item.transaction_id,
    periodEnd: item.description_values?.made_up_date ?? null,
    filedOn: item.date ?? null,
    accountsType: accountsTypeOf(item) ?? null,
    fromPriorYear: false,
  };
  if (!answer.ok) return { ...base, ...unreadState(answer) };
  const data = answer.data;
  if (data.outcome !== "mapped") return { ...base, state: data.outcome, ...(data.reason ? { reason: data.reason } : {}) };
  return {
    ...base,
    state: "figures",
    periodStart: data.period?.start ?? null,
    periodEnd: data.period?.end ?? base.periodEnd,
    regime: data.regime,
    dormant: Boolean(data.dormant),
    profitAndLossNotStated: profitAndLossNotStated(data),
    figures: yearFigures(data, "currentYear"),
  };
}

// The prior year of the oldest set read, as one more column, when the set states it.
function priorYearColumn(item, data) {
  if (data?.outcome !== "mapped" || !hasBalanceSheet(data.balanceSheet?.priorYear) || !data.priorPeriod?.end) return null;
  return {
    transactionId: item.transaction_id,
    periodStart: data.priorPeriod.start ?? null,
    periodEnd: data.priorPeriod.end,
    filedOn: item.date ?? null,
    accountsType: accountsTypeOf(item) ?? null,
    fromPriorYear: true,
    state: "figures",
    regime: data.regime,
    dormant: Boolean(data.dormant),
    profitAndLossNotStated: profitAndLossNotStated(data),
    figures: yearFigures(data, "priorYear"),
  };
}

/**
 * The change in each figure between the two latest columns: a signed amount, and a percentage of
 * the earlier figure, which is left out when the earlier figure is zero.
 * @param {Array<object>} columns - newest first
 * @returns {Object<string, {amount: number, percent: number|null}>}
 */
export function changesBetweenLatestYears(columns) {
  const [latest, earlier] = columns;
  if (latest?.state !== "figures" || earlier?.state !== "figures") return {};
  return Object.fromEntries(
    FIGURES.map(({ name }) => [name, latest.figures[name], earlier.figures[name]])
      .filter(([, now, before]) => now !== null && before !== null)
      .map(([name, now, before]) => [
        name,
        { amount: now - before, percent: before === 0 ? null : Math.round(((now - before) / Math.abs(before)) * 100) },
      ]),
  );
}

// A report cut short by a limit says which: the view's call limit, or the stop after Companies
// House's own limit with the seconds it lasts. Any other failure is not a limit.
function limitsOf(answers) {
  const limited = answers.filter((answer) => !answer.ok && answer.status === 429);
  if (limited.length === 0) return {};
  const retryAfterSeconds = limited.find((answer) => answer.retryAfterSeconds)?.retryAfterSeconds;
  return {
    partial: true,
    ...(limited.some((answer) => answer.callLimitReached) ? { callLimitReached: true } : {}),
    ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
  };
}

function oldest(readAts) {
  return readAts.filter(Boolean).sort()[0];
}

/**
 * The accounts figures report of one company.
 * @param {string} companyNumber
 * @returns {Promise<object>} columns newest first, the changes between the two latest, the read time,
 *   and partial with retryAfterSeconds or callLimitReached when Companies House's limit cut it short
 */
export async function accountsReport(companyNumber) {
  // The whole filing history, through the cache pages every report that reads it shares; the report
  // takes the accounts filings from it.
  const history = await cachedCompaniesHouseGetAllPages(
    companyNumber,
    `/company/${companyNumber}/filing-history`,
    {},
    { kind: "filingHistory" },
  );
  if (!history.ok && history.status === 404) return { notFound: true, columns: [], changes: {}, readAt: history.readAt };
  const listed = history.ok ? history.data.items : history.partialItems || [];
  const filings = newestSetPerYearEnd(listed.filter(isAccountsFiling));
  // The oldest accounts filing in a history read to its end is the company's first accounts.
  const oldestFiling = history.ok && !history.data.truncated ? filings.at(-1) : undefined;

  const columns = [];
  const readAts = [history.readAt];
  const answers = [history];
  let lastRead = null;
  // Each set is asked for, one after another: a set already in the figure cache is answered from it,
  // and under the stop the layer answers 429 without calling Companies House.
  for (const item of filings.slice(0, MAX_FILINGS)) {
    const answer = await cachedAccountsFigures(companyNumber, item, { firstAccounts: item === oldestFiling });
    answers.push(answer);
    if (answer.ok) readAts.push(answer.readAt);
    columns.push(columnOfSet(item, answer));
    lastRead = answer.ok ? { item, data: answer.data } : null;
  }
  const prior = lastRead ? priorYearColumn(lastRead.item, lastRead.data) : null;
  if (prior && !columns.some((column) => column.periodEnd === prior.periodEnd)) columns.push(prior);

  return {
    columns,
    changes: changesBetweenLatestYears(columns),
    readAt: oldest(readAts),
    ...limitsOf(answers),
    ...(!history.ok && history.status !== 429 ? { historyReadFailed: true } : {}),
  };
}
