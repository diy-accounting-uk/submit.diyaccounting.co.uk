// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-size.js
// The size of a company in the words of the Companies Act 2006: a micro-entity (section 384A), a small company
// (section 382) or a larger one. The accounts forms and the Company Tax form use this one rule, and its words.
//
// A company is within a limit when it meets two or more of the three: turnover, balance sheet total and employees. The
// balance sheet total is "the aggregate of the amounts shown as assets in the company's balance sheet". The turnover
// limit follows the length of a period that is not a year. A company's size changes only when it goes over, or comes
// back within, for two financial years running.

// The limits for financial years that begin on or after 6 April 2025 (SI 2024/1303), and the ones before them. For a year
// that begins from that date, the year before is measured by the new limits too (regulation 3).
const NEW_LIMITS_FROM = "2025-04-06";
const LIMITS = {
  micro: { turnover: 1_000_000, balanceSheetTotal: 500_000, employees: 10 },
  small: { turnover: 15_000_000, balanceSheetTotal: 7_500_000, employees: 50 },
};
const EARLIER_LIMITS = {
  micro: { turnover: 632_000, balanceSheetTotal: 316_000, employees: 10 },
  small: { turnover: 10_200_000, balanceSheetTotal: 5_100_000, employees: 50 },
};

const DAY_MS = 86_400_000;

// The part of a year that a period is: 1 for twelve months, whatever days they have.
function partOfYear(periodStart, periodEnd) {
  const start = new Date(`${periodStart}T00:00:00Z`);
  const yearLater = new Date(start);
  yearLater.setUTCFullYear(start.getUTCFullYear() + 1);
  const afterEnd = Date.parse(`${periodEnd}T00:00:00Z`) + DAY_MS;
  return (afterEnd - start.getTime()) / (yearLater.getTime() - start.getTime());
}

// Whether a year is within the limits, or undefined when the measures that are known do not decide it.
function isWithin(limits, year) {
  const known = Object.keys(limits).filter((measure) => typeof year?.[measure] === "number");
  const met = known.filter((measure) => year[measure] <= limits[measure]).length;
  if (met >= 2) return true;
  return known.length - met >= 2 ? false : undefined;
}

/**
 * The size of a company for a financial year.
 * - "micro": within the micro-entity limits this year, and not known to be over them last year.
 * - "larger": over the small company limits this year, and not known to be within them last year.
 * - "small": every other company. The small company form takes a micro-entity's accounts too, so it is the safe answer.
 * @param {Object} accounts
 * @param {string} accounts.periodStart - YYYY-MM-DD
 * @param {string} accounts.periodEnd - YYYY-MM-DD
 * @param {{turnover?: number, balanceSheetTotal?: number, employees?: number}} accounts.thisYear
 * @param {{turnover?: number, balanceSheetTotal?: number, employees?: number}} [accounts.lastYear]
 * @returns {"micro"|"small"|"larger"}
 */
export function companySize({ periodStart, periodEnd, thisYear, lastYear }) {
  const yearLimits = periodStart >= NEW_LIMITS_FROM ? LIMITS : EARLIER_LIMITS;
  const share = partOfYear(periodStart, periodEnd);
  const forPeriod = (limits) => ({ ...limits, turnover: limits.turnover * share });
  const { micro, small } = yearLimits;
  if (isWithin(forPeriod(micro), thisYear) === true && isWithin(micro, lastYear) !== false) return "micro";
  if (isWithin(forPeriod(small), thisYear) === false && isWithin(small, lastYear) !== true) return "larger";
  return "small";
}

// Every heading of a micro-entity's balance sheet that shows an asset.
const ASSET_HEADINGS = ["calledUpShareCapitalNotPaid", "fixedAssets", "currentAssets", "prepaymentsAccruedIncome"];

function balanceSheetTotal(sheet) {
  return ASSET_HEADINGS.reduce((total, heading) => total + (sheet?.[heading] ?? 0), 0);
}

/**
 * The size of a company from its small company accounts, which give no balance sheet total: it is "larger" only when
 * the turnover and the employees are both over the limits.
 * @param {object} accounts - smallCompanyAccountsFromBook output
 * @returns {"micro"|"small"|"larger"}
 */
export function sizeOfSmallAccounts({ periodStart, periodEnd, profitAndLoss, averageNumberOfEmployees, priorAverageNumberOfEmployees }) {
  return companySize({
    periodStart,
    periodEnd,
    thisYear: { turnover: profitAndLoss.currentYear.turnover, employees: averageNumberOfEmployees },
    lastYear: { turnover: profitAndLoss.priorYear?.turnover, employees: priorAverageNumberOfEmployees },
  });
}

/**
 * The size of a book's company, from its micro-entity accounts. A book gives last year's balance sheet by its opening
 * balances, and the turnover and employees only when it holds the year itself.
 * @param {object} microAccounts - microEntityAccountsFromBook output
 * @returns {"micro"|"small"|"larger"}
 */
export function sizeOfBookCompany(microAccounts) {
  const { periodStart, periodEnd, profitAndLoss, balanceSheet, averageNumberOfEmployees } = microAccounts;
  // A book that starts with no balances says nothing of last year.
  const lastTotal = balanceSheetTotal(balanceSheet.priorYear) || undefined;
  return companySize({
    periodStart,
    periodEnd,
    thisYear: {
      turnover: profitAndLoss.turnover,
      balanceSheetTotal: balanceSheetTotal(balanceSheet.currentYear),
      employees: averageNumberOfEmployees ?? 0,
    },
    lastYear: {
      turnover: microAccounts.priorYearProfitAndLoss?.turnover,
      balanceSheetTotal: lastTotal,
      employees: microAccounts.priorAverageNumberOfEmployees,
    },
  });
}

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english, values = {}) =>
  globalThis.siteText ? globalThis.siteText(id, english, values) : english.replace(/\{([a-z]+)\}/g, (_, name) => values[name]);

/** Why the book of a larger company fills nothing. The Company Tax form takes a small company's figures itself. */
export function largerCompanyText(fileName, kind) {
  const file = { file: fileName };
  return kind === "ct600"
    ? siteText(
        "ch.books-larger-company",
        "The company in {file} is over the small company limits, and Submit files the accounts of micro-entities and small companies only. Nothing filled. In the first year over the limits a company that was small last year is still small: if yours is, type its figures in the form.",
        file,
      )
    : siteText(
        "ch.books-larger-company-accounts",
        "The company in {file} is over the small company limits, and Submit files the accounts of micro-entities and small companies only. Nothing filled. In the first year over the limits a company that was small last year is still small: if yours is, type its figures in the small company accounts form.",
        file,
      );
}

/** What the micro-entity form says when it filled from the book of a company over the micro-entity limits. */
export function overMicroFileText(fileName) {
  return siteText(
    "ch.books-over-micro-file",
    "The company in {file} is over the micro-entity limits this year, or was last year. File small company accounts, unless it was a micro-entity last year and this is its first year over the limits.",
    { file: fileName },
  );
}

/** What the small company form says when a link for the micro-entity form came on to it. */
export function overMicroLinkText() {
  return siteText(
    "widget.books-over-micro",
    "The company is over the micro-entity limits this year, or was last year, so this is the small company accounts form. If it was a micro-entity last year and this is its first year over the limits, it can still file micro-entity accounts: type its figures in the micro-entity accounts form.",
  );
}
