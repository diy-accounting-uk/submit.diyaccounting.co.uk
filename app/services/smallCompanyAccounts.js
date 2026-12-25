// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/smallCompanyAccounts.js
//
// deriveSmallCompanyAccounts: calculates a loaded Company book and gives the figures a small
// company's FRS 102 section 1A filing takes (smallCompanyAccountsFromResults).

import { companyBookResults } from "./companyBookResults.js";
import { smallCompanyAccountsFromResults } from "./smallCompanyAccountsFromResults.js";

/**
 * derive_small_company_accounts: the figures a small company accounts filing takes, from the
 * session's loaded book.
 * @param {Object} session
 * @param {Object} [options]
 * @param {Object} [options.priorYearProfitAndLoss] - the prior year's profit and loss lines, whole pounds, when the company has them; the book publishes none
 */
export async function deriveSmallCompanyAccounts(session, { priorYearProfitAndLoss } = {}) {
  if (!session.book || !session.lines) throw new Error("No book is loaded. Call open_book first.");
  const { book, lines } = session;
  const { results, scenario, companyTax } = await companyBookResults(book, lines);
  const accounts = smallCompanyAccountsFromResults(book, results, scenario, { priorYearProfitAndLoss });
  return { ...accounts, workbookDifferences: companyTax.workbookDifferences, sideUnclear: companyTax.sideUnclear };
}
