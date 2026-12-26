// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companyBookResults.js
// A Company book's calculated results with the Corporation Tax of the diya-gl package's own computation in them, so that
// the Company Tax Return and the accounts of one book state one charge. The Company workbook's tax cells hold a working of
// their own (each asset a pool of its own, one period of twelve months), and companyTax.workbookDifferences names each
// figure where the two part. The module has no fs of its own, so the browser's books bundle runs it too.

import { companyTaxFromResults } from "@diy-accounting-uk/diya-gl";
import { calculateFromDiyaGl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-calculator.js";
import { diyaGlToScenario } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

const COMPANY_PRODUCT = "ltd";

function movedBy(sheet, moves) {
  return { ...sheet, ...Object.fromEntries(Object.entries(moves).map(([cell, more]) => [cell, (sheet[cell] ?? 0) + more])) };
}

/**
 * The results with the computation's tax in every cell that the accounts read it from. Each cell moves by the difference,
 * so a balance sheet that balanced still does.
 * @param {Object} results - calculateFromDiyaGl output for a Company book
 * @param {Object} companyTax - companyTaxFromResults output for the same book
 */
export function resultsWithCompanyTax(results, companyTax) {
  const more = (figure) => companyTax.accounts[figure].difference;
  return {
    ...results,
    "CorporationTax": movedBy(results.CorporationTax, { K35: more("corporationTaxCharge"), K43: more("deferredTaxProvision") }),
    "PubP&L": movedBy(results["PubP&L"], {
      F50: more("taxOnProfit"),
      F51: more("profitAfterTax"),
      F54: more("retainedProfitForTheYear"),
    }),
    "PubBalSht": movedBy(results.PubBalSht, {
      E17: more("corporationTaxCreditor"),
      E20: more("creditorsWithinOneYear"),
      F22: more("netCurrentAssets"),
      F26: more("totalAssetsLessCurrentLiabilities"),
      F27: more("provisionsForLiabilities"),
      F33: more("netAssets"),
      F39: more("shareholdersFunds"),
    }),
    "TrialBalance": movedBy(results.TrialBalance, {
      EJ35: -more("corporationTaxCreditor"),
      EJ45: -more("deferredTaxProvision"),
      EJ50: more("deferredTaxProvision"),
    }),
  };
}

/**
 * One calculation of a book, for the Company Tax Return and the accounts to share.
 * @param {Object} book
 * @param {Object[]} lines
 * @param {{associatedCompanies?: number[], lossesBroughtForward?: number, claimLossAgainstTotalProfits?: number[]}} [answers] - what
 *   a person says on the return and the book does not; a list has one entry for each accounting period of the book
 * @returns {Promise<{results: Object, scenario: Object, companyTax?: Object}>} companyTax is absent for a book of another
 *   product, whose results carry no accounts either
 */
export async function companyBookResults(book, lines, answers = {}) {
  const product = productOf(book);
  const taxData = await loadTaxDataForBook(book);
  const scenario = diyaGlToScenario(book, lines, product);
  const results = calculateFromDiyaGl(book, lines, product, taxData, scenario);
  if (product !== COMPANY_PRODUCT) return { results, scenario };
  const companyTax = await companyTaxFromResults(book, lines, taxData, results, answers);
  return { results: resultsWithCompanyTax(results, companyTax), scenario, companyTax };
}
