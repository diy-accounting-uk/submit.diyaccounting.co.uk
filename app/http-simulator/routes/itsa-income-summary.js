// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-income-summary.js
// HMRC Business Income Source Summary (MTD) 3.0
// Handles: GET /individuals/self-assessment/income-summary/{nino}/{typeOfBusiness}/{taxYear}/{businessId}
// The totals are worked from the cumulative summary the simulator holds for the business and year.

import { getPeriodSummary, periodSummaryKey } from "../state/store.js";

const TYPES_OF_BUSINESS = ["self-employment", "uk-property", "foreign-property"];
// "The minimum tax year for UK property and Self Employment is 2017-18, and for Foreign property is
// 2019-20." (Business Income Source Summary 3.0, the taxYear parameter.)
const MINIMUM_SUPPORTED_TAX_YEAR_START = { "self-employment": 2017, "uk-property": 2017, "foreign-property": 2019 };

function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function roundToPence(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// The sum of the numbers under a section, leaving out the disallowable parts of expenses.
function sumOf(section) {
  if (typeof section === "number") return section;
  if (!section || typeof section !== "object") return 0;
  return Object.entries(section)
    .filter(([key]) => !/Disallowable$/.test(key) && !/^taxTakenOff/.test(key))
    .reduce((total, [, value]) => total + sumOf(value), 0);
}

function sectionsMatching(summary, pattern) {
  return Object.entries(summary)
    .filter(([key]) => pattern.test(key))
    .reduce((total, [, value]) => total + sumOf(value), 0);
}

/**
 * The Business Income Source Summary of a cumulative summary: income and expenses, and the net
 * and taxable profit or loss (no additions, deductions or adjustments are held).
 */
export function incomeSummaryOf(summary) {
  const income = roundToPence(sectionsMatching(summary, /[Ii]ncome$/));
  const expenses = roundToPence(sectionsMatching(summary, /[Ee]xpenses$/));
  const net = roundToPence(income - expenses);
  return {
    total: { income, expenses, additions: 0, deductions: 0, accountingAdjustments: 0 },
    // HMRC always returns both, the one that does not apply as nothing.
    profit: { net: Math.max(net, 0), taxable: Math.max(net, 0) },
    loss: { net: Math.max(-net, 0), taxable: Math.max(-net, 0) },
  };
}

export function apiEndpoint(app) {
  app.get("/individuals/self-assessment/income-summary/:nino/:typeOfBusiness/:taxYear/:businessId", (req, res) => {
    const { nino, typeOfBusiness, taxYear, businessId } = req.params;
    console.log(
      `[http-simulator:itsa-income-summary] GET /individuals/self-assessment/income-summary/${nino}/${typeOfBusiness}/${taxYear}/${businessId}`,
    );

    if (!isValidNino(nino)) return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    if (!TYPES_OF_BUSINESS.includes(typeOfBusiness)) {
      return res.status(400).json({ code: "FORMAT_TYPE_OF_BUSINESS", message: "The provided type of business is invalid" });
    }
    if (!/^\d{4}-\d{2}$/.test(taxYear))
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    const start = parseInt(taxYear.slice(0, 4), 10);
    if (parseInt(taxYear.slice(5), 10) !== (start + 1) % 100) {
      return res
        .status(400)
        .json({ code: "RULE_TAX_YEAR_RANGE_INVALID", message: "Tax year range invalid. A tax year range of one year is required" });
    }
    if (start < MINIMUM_SUPPORTED_TAX_YEAR_START[typeOfBusiness]) {
      return res
        .status(400)
        .json({ code: "RULE_TAX_YEAR_NOT_SUPPORTED", message: "The tax year specified does not lie within the supported range" });
    }
    if (!/^X[A-Za-z0-9]IS\d{11}$/.test(businessId)) {
      return res.status(400).json({ code: "FORMAT_BUSINESS_ID", message: "The provided Business ID is invalid" });
    }

    const summary = getPeriodSummary(periodSummaryKey(nino, businessId, taxYear));
    if (!summary) {
      return res
        .status(400)
        .json({ code: "RULE_NO_INCOME_SUBMISSIONS_EXIST", message: "No income submissions exist for the business and tax year" });
    }
    return res.status(200).json(incomeSummaryOf(summary));
  });
}
