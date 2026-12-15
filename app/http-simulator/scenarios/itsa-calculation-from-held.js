// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-calculation-from-held.js
// Works an Individual Calculations v8.0 retrieve body from the self-employment figures the
// simulator holds for a NINO and tax year: each business's cumulative summary and annual
// submission. Rates are the rest-of-UK 2026-27 rates: a 12,570 Personal Allowance tapered by
// 1 for every 2 of income over 100,000; Income Tax at 20%, 40% and 45%; Class 4 National
// Insurance at 6% from 12,570 to 50,270 and 2% above, none when an exemption reason is given.

const PERSONAL_ALLOWANCE = 12570;
const TAPER_THRESHOLD = 100000;
const BASIC_RATE_BAND = 37700;
const ADDITIONAL_RATE_THRESHOLD = 125140;
const CLASS4_LOWER = 12570;
const CLASS4_UPPER = 50270;

const sumNumbers = (section) =>
  Object.values(section && typeof section === "object" ? section : {}).reduce(
    (total, value) => total + (Number.isFinite(value) ? value : 0),
    0,
  );
const pounds = (amount) => Math.round(amount * 100) / 100;

function businessProfit(businessId, summary, annual) {
  const totalIncome = sumNumbers(summary?.periodIncome);
  const allowances = annual?.allowances || {};
  const tradingAllowance = Number.isFinite(allowances.tradingIncomeAllowance) ? allowances.tradingIncomeAllowance : null;
  const totalExpenses =
    tradingAllowance === null ? sumNumbers(summary?.periodExpenses) - sumNumbers(summary?.periodDisallowableExpenses) : tradingAllowance;
  const capitalAllowances = tradingAllowance === null ? sumNumbers(allowances) : 0;
  const profit = pounds(totalIncome - totalExpenses - capitalAllowances);
  return {
    incomeSourceId: businessId,
    incomeSourceType: "self-employment",
    totalIncome: pounds(totalIncome),
    totalExpenses: pounds(totalExpenses),
    totalDeductions: pounds(capitalAllowances),
    netProfit: Math.max(profit, 0),
    netLoss: Math.max(-profit, 0),
    taxableProfit: Math.max(profit, 0),
    class4Exempt: Boolean(annual?.nonFinancials?.class4NicsExemptionReason),
  };
}

function personalAllowanceFor(income) {
  return Math.max(PERSONAL_ALLOWANCE - Math.floor(Math.max(income - TAPER_THRESHOLD, 0) / 2), 0);
}

function incomeTaxOn(income, personalAllowance) {
  const taxable = Math.max(income - personalAllowance, 0);
  const basic = Math.min(taxable, BASIC_RATE_BAND);
  const higher = Math.min(
    Math.max(taxable - BASIC_RATE_BAND, 0),
    Math.max(ADDITIONAL_RATE_THRESHOLD - BASIC_RATE_BAND - personalAllowance, 0),
  );
  const additional = Math.max(taxable - basic - higher, 0);
  return pounds(basic * 0.2 + higher * 0.4 + additional * 0.45);
}

function class4On(profit) {
  const main = Math.min(Math.max(profit - CLASS4_LOWER, 0), CLASS4_UPPER - CLASS4_LOWER);
  const upper = Math.max(profit - CLASS4_UPPER, 0);
  return pounds(main * 0.06 + upper * 0.02);
}

/**
 * @param {Object} request
 * @param {string} request.nino
 * @param {string} request.taxYear - such as 2026-27
 * @param {string} request.calculationId
 * @param {string} request.calculationType
 * @param {string} request.calculationTimestamp - when the calculation was triggered
 * @param {{businessId: string, summary: Object, annual?: Object, tradingName?: string}[]} request.businesses
 * @returns {Object} the retrieve body
 */
export function calculationFromHeldFigures({ nino, taxYear, calculationId, calculationType, calculationTimestamp, businesses }) {
  const startYear = Number(String(taxYear).split("-")[0]);
  const profits = businesses.map(({ businessId, summary, annual }) => businessProfit(businessId, summary, annual));
  const totalProfit = pounds(profits.reduce((total, business) => total + business.taxableProfit, 0));
  const personalAllowance = personalAllowanceFor(totalProfit);
  const totalIncomeTaxDue = incomeTaxOn(totalProfit, personalAllowance);
  const class4Profit = pounds(
    profits.filter((business) => !business.class4Exempt).reduce((total, business) => total + business.taxableProfit, 0),
  );
  const totalNic = class4On(class4Profit);

  return {
    metadata: {
      calculationId,
      taxYear,
      requestedBy: "customer",
      calculationReason: "customer-request",
      calculationType,
      intentToSubmitFinalDeclaration: calculationType === "intent-to-finalise",
      finalDeclaration: false,
      periodFrom: `${startYear}-04-06`,
      periodTo: `${startYear + 1}-04-05`,
      calculationTimestamp,
    },
    inputs: {
      personalInformation: { identifier: nino, taxRegime: "uk" },
      incomeSources: {
        businessIncomeSources: businesses.map(({ businessId, summary, tradingName }) => ({
          incomeSourceId: businessId,
          incomeSourceType: "self-employment",
          ...(tradingName ? { incomeSourceName: tradingName } : {}),
          latestPeriodEndDate: summary?.periodDates?.periodEndDate || `${startYear + 1}-04-05`,
        })),
      },
    },
    calculation: {
      allowancesAndDeductions: { personalAllowance },
      businessProfitAndLoss: profits.map(({ class4Exempt, ...business }) => business),
      taxCalculation: {
        incomeTax: {
          totalIncomeReceivedFromAllSources: totalProfit,
          totalTaxableIncome: Math.max(totalProfit - personalAllowance, 0),
          totalIncomeTaxDue,
        },
        nics: { class4Nics: { totalAmount: totalNic }, totalNic },
        totalTaxDeducted: 0,
        totalIncomeTaxAndNicsDue: pounds(totalIncomeTaxDue + totalNic),
      },
    },
    messages: { info: [], warnings: [], errors: [] },
  };
}
