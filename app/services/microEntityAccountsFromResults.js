// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/microEntityAccountsFromResults.js
//
// The seven FRS 105 balance-sheet lines the accounts filing takes, and the prepayments and
// accruals headings when a year carries them, for the current year from the engine's accountsFacts
// (its published balance sheet, PubBalSht, with the filing's presentation rules) and for the prior
// year from the book's opening balance, rounded to whole pounds so the filing endpoint's own check
// (capital and reserves equals net assets) holds. The module has no fs, so the browser's books
// bundle runs it too.

import { accountsFacts } from "@diy-accounting-uk/diya-gl/dist/app/lib/accounts-facts.js";

export const BALANCE_SHEET_LINES = [
  "fixedAssets",
  "currentAssets",
  "creditorsWithinOneYear",
  "creditorsAfterOneYear",
  "calledUpShareCapital",
  "profitAndLossAccount",
  "capitalAndReserves",
];

// The prepayments (1350) and accruals (2350) headings a micro-entity shows as lines of their own,
// outside current assets and creditors (FRS 105, Format 1 items D and J).
export const ACCRUAL_HEADINGS = ["prepaymentsAccruedIncome", "accrualsDeferredIncome"];

const BALANCE_TOLERANCE = 0.005;

// Balance sheet lines the engine publishes that the book paths do not file yet, each with the
// published cell and the opening balance key that carry it.
const LINES_NOT_FILED_FROM_A_BOOK = [
  { label: "called up share capital not paid", cell: "F5", openingKey: "share_capital_not_paid" },
  { label: "debtors due after more than one year", cell: "F24", openingKey: "long_term_debtors" },
  { label: "provisions for liabilities", cell: "F27", openingKey: "provisions_for_liabilities" },
  { label: "deferred tax", openingKey: "deferred_tax" },
];

/**
 * Refuses a book whose published balance sheet or opening balance carries a line the book paths
 * do not file yet, naming the line and its amount.
 * @param {Object} sheet - results.PubBalSht
 * @param {Object} [opening] - scenario.opening_balance, snake_case keys
 */
export function refuseLinesNotFiledFromABook(sheet, opening = {}) {
  for (const { label, cell, openingKey } of LINES_NOT_FILED_FROM_A_BOOK) {
    const amounts = [cell ? sheet?.[cell] : 0, openingKey ? opening?.[openingKey] : 0];
    const amount = amounts.find((value) => Math.abs(value || 0) > BALANCE_TOLERANCE);
    if (amount !== undefined) {
      throw new Error(
        `The DIYA-GL book carries ${label} of ${pence(amount)}, which Submit does not yet file from a book; enter the accounts on the form instead`,
      );
    }
  }
}

function isoDate(value) {
  if (value === undefined || value === null) return null;
  return new Date(value).toISOString().slice(0, 10);
}

function dayBefore(isoDay) {
  return new Date(new Date(isoDay).getTime() - 86_400_000).toISOString().slice(0, 10);
}

function pence(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Why a published balance sheet cannot be filed from: its net assets (F33) differ from its
 * shareholders' funds (F39). Null when they agree.
 * @param {Object} sheet - results.PubBalSht
 * @returns {string|null}
 */
export function unbalancedPublishedBalanceSheet(sheet) {
  const netAssets = sheet.F33 ?? 0;
  const shareholdersFunds = sheet.F39 ?? 0;
  if (Math.abs(netAssets - shareholdersFunds) <= BALANCE_TOLERANCE) return null;
  return (
    `The published balance sheet does not balance: net assets ${pence(netAssets)} against shareholders' funds ${pence(shareholdersFunds)} ` +
    `(a difference of ${pence(netAssets - shareholdersFunds)})`
  );
}

/**
 * The values of the named accountsFacts lines.
 * @param {Object<string, {value: number}>} facts - accountsFacts(results).frs105 or .frs102
 * @param {string[]} lines
 */
export function factValues(facts, lines) {
  return Object.fromEntries(lines.map((line) => [line, facts[line].value]));
}

const PUBLISHED_BALANCE_SHEET_LINES = [
  ...BALANCE_SHEET_LINES.slice(0, 4),
  "amountsOwedByDirectors",
  ...ACCRUAL_HEADINGS,
  ...BALANCE_SHEET_LINES.slice(4),
];

/**
 * The seven lines, the amount owed by directors and the prepayments and accruals headings,
 * unrounded, from the engine's accountsFacts for its published balance sheet. Refuses a sheet
 * whose own net assets (F33) do not equal shareholders' funds (F39), and a sheet carrying a line
 * the book paths do not file yet.
 * @param {Object} sheet - results.PubBalSht
 */
export function linesFromPublishedBalanceSheet(sheet) {
  if (!sheet)
    throw new Error("The book's product carries no published balance sheet; only a Company (ltd) book answers micro-entity accounts");
  const unbalanced = unbalancedPublishedBalanceSheet(sheet);
  if (unbalanced) throw new Error(unbalanced);
  refuseLinesNotFiledFromABook(sheet);
  // The balance sheet lines of accountsFacts read the balance sheet alone.
  return factValues(accountsFacts({ "PubBalSht": sheet, "PubP&L": {} }).frs105, PUBLISHED_BALANCE_SHEET_LINES);
}

// The trial balance's closing cells for the bank nominal accounts 1200 current, 1210 savings,
// 1220 cash and 1230 credit card.
const BANK_CLOSING_CELLS = ["EJ22", "EJ23", "EJ25", "EJ24"];

/**
 * Pounds held across the bank nominal accounts (1200 to 1230) at the book's last transaction, to
 * the penny, from the engine's trial balance.
 * @param {Object} results - calculatedResultsFor output
 */
export function cashAtBankFromResults(results) {
  const trialBalance = results.TrialBalance;
  if (!trialBalance) throw new Error("The book's product carries no trial balance; only a Company (ltd) book answers a cash balance");
  return pence(BANK_CLOSING_CELLS.reduce((total, cell) => total + (trialBalance[cell] ?? 0), 0));
}

function sumValues(object) {
  return Object.values(object || {}).reduce((total, value) => total + (value || 0), 0);
}

/**
 * The three headline P&L figures for the financial year, from the engine's accountsFacts for its
 * published profit and loss account. Turnover and profit are rounded to whole pounds first and costs is their
 * difference, so turnover minus costs equals profit exactly rather than drifting from separate
 * roundings of cost of sales, administrative expenses and tax.
 * @param {Object} sheet - results["PubP&L"]
 */
export function profitAndLossFromPublishedAccount(sheet) {
  if (!sheet)
    throw new Error(
      "The book's product carries no published profit and loss account; only a Company (ltd) book answers micro-entity accounts",
    );
  // The turnover and profit lines of accountsFacts read the profit and loss account alone.
  const facts = accountsFacts({ "PubBalSht": {}, "PubP&L": sheet }).frs105;
  const turnover = Math.round(facts.turnover.value);
  const profit = Math.round(facts.profit.value);
  return { turnover, costs: turnover - profit, profit };
}

/**
 * The seven lines and the prepayments and accruals headings, unrounded, from
 * the book's opening balance (the figures the engine's OpenAccounts sheet
 * shows). Refuses an opening balance whose assets do not equal its
 * liabilities and equity.
 * @param {Object} opening - scenario.opening_balance, snake_case keys
 */
export function linesFromOpeningBalance(opening = {}) {
  const at = (key) => opening[key] || 0;
  const fixedAssets = sumValues(opening.fixed_asset_cost) - sumValues(opening.fixed_asset_depreciation);
  const amountsOwedByDirectors = Math.max(0, -at("directors_loan"));
  const currentAssets =
    at("stock") +
    at("trade_debtors") +
    at("current_account") +
    at("savings_account") +
    at("credit_card") +
    at("cash") +
    at("long_term_debtors") +
    amountsOwedByDirectors;
  const creditorsWithinOneYear =
    at("trade_creditors") +
    at("net_wages_due") +
    at("wage_deductions_due") +
    at("dividends_due") +
    at("corporation_tax") +
    at("cis_due") +
    at("vat_due") +
    at("paye_due");
  const creditorsAfterOneYear = Math.max(0, at("directors_loan")) + at("long_term_creditors");
  const prepaymentsAccruedIncome = at("prepayments_accrued_income");
  const accrualsDeferredIncome = at("accruals_deferred_income");
  const calledUpShareCapital = at("share_capital");
  const profitAndLossAccount = at("retained_earnings") + at("capital_reserves");
  const capitalAndReserves = calledUpShareCapital + profitAndLossAccount;
  const netAssets =
    fixedAssets + currentAssets + prepaymentsAccruedIncome - creditorsWithinOneYear - creditorsAfterOneYear - accrualsDeferredIncome;
  if (Math.abs(netAssets - capitalAndReserves) > BALANCE_TOLERANCE) {
    throw new Error(
      `The opening balance sheet does not balance: net assets ${pence(netAssets)} against capital and reserves ${pence(capitalAndReserves)} ` +
        `(a difference of ${pence(netAssets - capitalAndReserves)})`,
    );
  }
  return {
    fixedAssets,
    currentAssets,
    creditorsWithinOneYear,
    creditorsAfterOneYear,
    amountsOwedByDirectors,
    ...(prepaymentsAccruedIncome ? { prepaymentsAccruedIncome } : {}),
    ...(accrualsDeferredIncome ? { accrualsDeferredIncome } : {}),
    calledUpShareCapital,
    profitAndLossAccount,
    capitalAndReserves,
  };
}

/**
 * Whole pounds with the filing's identity intact: the asset and liability
 * lines, the prepayments and accruals headings the lines carry, and share
 * capital are rounded, capital and reserves is derived from them, and the
 * profit and loss account is the remainder.
 */
export function roundForFiling(lines) {
  const fixedAssets = Math.round(lines.fixedAssets);
  const currentAssets = Math.round(lines.currentAssets);
  const creditorsWithinOneYear = Math.round(lines.creditorsWithinOneYear);
  const creditorsAfterOneYear = Math.round(lines.creditorsAfterOneYear);
  const calledUpShareCapital = Math.round(lines.calledUpShareCapital);
  const headings = Object.fromEntries(
    ACCRUAL_HEADINGS.filter((heading) => lines[heading] !== undefined).map((heading) => [heading, Math.round(lines[heading])]),
  );
  const capitalAndReserves =
    fixedAssets +
    currentAssets +
    (headings.prepaymentsAccruedIncome ?? 0) -
    creditorsWithinOneYear -
    creditorsAfterOneYear -
    (headings.accrualsDeferredIncome ?? 0);
  return {
    fixedAssets,
    currentAssets,
    ...(headings.prepaymentsAccruedIncome === undefined ? {} : { prepaymentsAccruedIncome: headings.prepaymentsAccruedIncome }),
    creditorsWithinOneYear,
    creditorsAfterOneYear,
    ...(headings.accrualsDeferredIncome === undefined ? {} : { accrualsDeferredIncome: headings.accrualsDeferredIncome }),
    calledUpShareCapital,
    profitAndLossAccount: capitalAndReserves - calledUpShareCapital,
    capitalAndReserves,
  };
}

/**
 * The two years' rounded lines, keeping a prepayments or accruals heading in both years when
 * either year carries it and dropping it from both when neither does.
 */
export function withHeadingsBothYearsShow(currentYear, priorYear) {
  const years = [{ ...currentYear }, { ...priorYear }];
  for (const heading of ACCRUAL_HEADINGS) {
    const shown = years.some((year) => (year[heading] ?? 0) !== 0);
    for (const year of years) {
      if (shown) year[heading] = year[heading] ?? 0;
      else delete year[heading];
    }
  }
  return { currentYear: years[0], priorYear: years[1] };
}

// The lines to the penny, leaving out a prepayments or accruals heading the balance sheet does not show.
function rounded(lines, shown) {
  return Object.fromEntries(
    Object.entries(lines)
      .filter(([key]) => !ACCRUAL_HEADINGS.includes(key) || key in shown)
      .map(([key, value]) => [key, pence(value)]),
  );
}

/**
 * The section 413 note rows for a director's loan account that is overdrawn at either balance
 * sheet date, as { directorsAdvances }, or nothing. The book holds the two balances and no
 * gross movements, so a year's net rise is the advance and a net fall is the repayment. The
 * interest rate and the main conditions are the company's to state, and so are any amounts written
 * off or waived and any guarantee given for the director, which the book does not hold. A book
 * with an overdrawn loan and no director throws when the note is required (a filed document must
 * carry it) and gives no note otherwise (figures only).
 */
export function directorsAdvancesFrom(currentYear, priorYear, directorName, { requireNote }) {
  const balanceAtEnd = Math.round(currentYear.amountsOwedByDirectors ?? 0);
  const balanceAtStart = Math.round(priorYear.amountsOwedByDirectors ?? 0);
  if (balanceAtEnd === 0 && balanceAtStart === 0) return {};
  if (!directorName) {
    if (requireNote) throw new Error("The book names no director to carry the advances to directors note");
    return {};
  }
  return {
    directorsAdvances: [
      {
        name: directorName,
        balanceAtStart,
        advanced: Math.max(0, balanceAtEnd - balanceAtStart),
        repaid: Math.max(0, balanceAtStart - balanceAtEnd),
        balanceAtEnd,
      },
    ],
  };
}

/**
 * The figures the micro-entity accounts filing takes, from a loaded Company book and its
 * calculated results. Pure, so the browser's books bundle runs it too.
 * @param {Object} book
 * @param {Object} results - calculatedResultsFor output
 * @param {Object} scenario - diyaGlToScenario output
 * @param {Object} [options]
 * @param {boolean} [options.requireDirectorsNote] - true (the default) throws when the book owes the company a director's loan and names no director; false leaves the note out
 */
export function microEntityAccountsFromResults(book, results, scenario, { requireDirectorsNote = true } = {}) {
  const info = book.documentInfo ?? {};
  const entity = book.entityInformation ?? {};
  const periodStart = isoDate(info.periodCoveredStart);
  const periodEnd = isoDate(info.periodCoveredEnd);
  if (!periodStart || !periodEnd) throw new Error("The book's documentInfo carries no periodCoveredStart and periodCoveredEnd");

  const current = linesFromPublishedBalanceSheet(results.PubBalSht);
  refuseLinesNotFiledFromABook({}, scenario.opening_balance);
  const prior = linesFromOpeningBalance(scenario.opening_balance);
  const { currentYear, priorYear } = withHeadingsBothYearsShow(roundForFiling(current), roundForFiling(prior));
  const profitAndLoss = profitAndLossFromPublishedAccount(results["PubP&L"]);

  const capitalReserve = scenario.opening_balance?.capital_reserves || 0;
  const notes = [
    "Whole pounds: capital and reserves is derived from the rounded assets and creditors, and the profit and loss account is the remainder after share capital.",
    "The average number of employees is the count of the book's employees table; confirm it before filing.",
  ];
  if (current.amountsOwedByDirectors > 0 || prior.amountsOwedByDirectors > 0)
    notes.push(
      "The director's loan account is overdrawn, so it is a current asset. Add the interest rate and the main conditions of the advance to the advances to directors note; the book holds neither.",
    );
  if (capitalReserve)
    notes.push(
      `A capital reserve of ${pence(capitalReserve)} is folded into the profit and loss account; the seven-line set has no other reserve line.`,
    );

  return {
    companyNumber: entity["diya-gl:companyNumber"] ?? null,
    companyName: entity.organizationIdentifier ?? null,
    periodStart,
    periodEnd,
    priorBalanceSheetDate: dayBefore(periodStart),
    averageNumberOfEmployees: (book.employees ?? []).length,
    directorName: book.directors?.[0]?.name ?? null,
    ...directorsAdvancesFrom(current, prior, book.directors?.[0]?.name, { requireNote: requireDirectorsNote }),
    dormant: false,
    profitAndLoss,
    balanceSheet: { currentYear, priorYear },
    derivation: {
      currentYear: { sheet: "PubBalSht", lines: rounded(current, currentYear) },
      priorYear: { sheet: "OpenAccounts", lines: rounded(prior, priorYear) },
    },
    notes,
  };
}
