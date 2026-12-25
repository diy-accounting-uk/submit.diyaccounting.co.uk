// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/micro-profit-and-loss.js
// The profit and loss account that a micro-entity sends HMRC with its Company Tax Return, from the lines of a small company's.

/**
 * A micro-entity's profit and loss account from a small company's: other operating income, grants among it, counts in
 * turnover, interest receivable is other income, the cost of sales is the raw materials and consumables, and the administrative expenses,
 * the distribution costs and the interest payable less the staff costs and the depreciation are other charges.
 * @param {object} smallYear - the small company profit and loss lines
 * @param {number} depreciation - the depreciation written off in the year
 * @param {number} staffCosts - the staff costs within the administrative expenses
 */
export function microProfitAndLossFromSmall(smallYear, depreciation, staffCosts) {
  const { distributionCosts = 0, otherOperatingIncome = 0, interestPayable = 0, ...year } = smallYear;
  return {
    turnover: year.turnover + otherOperatingIncome,
    otherIncome: year.interestReceivable,
    rawMaterials: year.costOfSales,
    staffCosts,
    depreciation,
    otherCharges: year.administrativeExpenses + distributionCosts + interestPayable - staffCosts - depreciation,
    profitBeforeTax: year.profitBeforeTax,
    tax: year.tax,
    profit: year.profit,
  };
}
