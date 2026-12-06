// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-04 Derive micro-entity accounts figures for Companies House filing
// - **Use when:** a Company (ltd) book's FRS 105 balance-sheet lines are needed before a Companies House accounts filing.
// - **Does:** deriveMicroEntityAccounts in app/services/microEntityAccounts.js reads the current year from the engine's published balance sheet, PubBalSht. It reads the prior year from the book's opening balance. It checks each sheet balances before rounding both years to whole pounds. mcp/lib/accounts-tools.js re-exports it for the derive_micro_entity_accounts tool; DATA-52's nightly company book pull imports the same function.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/services/microEntityAccounts.js:deriveMicroEntityAccounts`
// - **Files:** app/services/microEntityAccounts.js, mcp/lib/accounts-tools.js, mcp/test/accounts-tools.test.js
// - **Keywords:** derive_micro_entity_accounts, frs 105, balance sheet, companies house, micro-entity, pubbalsht, accounts filing
// - **Related:** MCP-03, MCP-08, DATA-52
// @end-capability

// app/services/microEntityAccounts.js
//
// deriveMicroEntityAccounts: calculates a loaded Company book and gives the figures the micro-entity
// accounts filing takes (microEntityAccountsFromResults).

import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { diyaGlToScenario } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { microEntityAccountsFromResults, cashAtBankFromResults } from "./microEntityAccountsFromResults.js";

/**
 * The figures the accounts filing takes and the cash held across the bank nominal accounts, from
 * one calculation of the session's loaded book.
 * @param {Object} session
 * @param {Object} [options]
 * @param {boolean} [options.requireDirectorsNote] - false lets a book with an overdrawn director's loan and no director give its figures without the note
 */
export async function deriveCompanyBookFigures(session, { requireDirectorsNote = true } = {}) {
  if (!session.book || !session.lines) {
    throw new Error("No book is loaded. Call open_book first.");
  }
  const { book, lines } = session;
  const taxData = await loadTaxDataForBook(book);
  const results = calculatedResultsFor(book, lines, taxData);
  const scenario = diyaGlToScenario(book, lines, productOf(book));
  return {
    accounts: microEntityAccountsFromResults(book, results, scenario, { requireDirectorsNote }),
    cashAtBank: cashAtBankFromResults(results),
    cashAsOf: lastPostingDate(lines),
  };
}

/** The date of the book's last transaction, as YYYY-MM-DD, or null when no line carries a posting date. */
export function lastPostingDate(lines) {
  let latest = null;
  for (const line of lines) {
    const day = typeof line.postingDate === "string" ? line.postingDate.slice(0, 10) : null;
    if (day && (latest === null || day > latest)) latest = day;
  }
  return latest;
}

/**
 * derive_micro_entity_accounts: the figures the accounts filing takes, from
 * the session's loaded book.
 * @param {Object} session
 */
export async function deriveMicroEntityAccounts(session) {
  return (await deriveCompanyBookFigures(session)).accounts;
}

/**
 * One year of a micro-entity profit and loss account (MICRO_PROFIT_AND_LOSS_LINES) from a small
 * company's profit and loss lines. The cost of sales (PubP&L!F16) is the raw materials and
 * consumables, the staff costs (MnthP&L!B18+B19+B20) and the depreciation come out of the
 * administrative expenses, and what is left of them is other charges. Interest receivable is other
 * income. Other operating income counts in turnover, and the distribution costs and interest payable
 * in other charges, as the Company Tax Return's accounts section holds them. Profit before tax, tax
 * and profit are the small company's own.
 * @param {{turnover: number, costOfSales: number, administrativeExpenses: number, interestReceivable: number, profitBeforeTax: number, tax: number, profit: number}} year
 * @param {number} depreciation - the depreciation charge within the costs, whole pounds
 * @param {number} staffCosts - the staff costs within the administrative expenses, whole pounds
 */
export function microProfitAndLossYear(year, depreciation, staffCosts) {
  return {
    turnover: year.turnover + (year.otherOperatingIncome ?? 0),
    otherIncome: year.interestReceivable,
    rawMaterials: year.costOfSales,
    staffCosts,
    depreciation,
    otherCharges: year.administrativeExpenses + (year.distributionCosts ?? 0) + (year.interestPayable ?? 0) - staffCosts - depreciation,
    profitBeforeTax: year.profitBeforeTax,
    tax: year.tax,
    profit: year.profit,
  };
}
