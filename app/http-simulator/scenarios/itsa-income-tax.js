// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-income-tax.js
// The Income Tax on a year's income at the rates for England, Wales and Northern Ireland, and the
// High Income Child Benefit Charge, for the simulator's calculation. Non-savings income is taxed
// first, then savings, then dividends. Gift Aid and relief at source pension contributions, both
// grossed up, extend the basic and higher rate limits. Scottish rates are not modelled.

const PERSONAL_ALLOWANCE = 12570;
// The allowance falls by 1 for every 2 of adjusted net income over this.
const PERSONAL_ALLOWANCE_TAPER_START = 100000;
const BASIC_RATE_LIMIT = 37700;
const HIGHER_RATE_LIMIT = 125140;
const STARTING_RATE_FOR_SAVINGS = 5000;
const RATES = {
  nonSavings: [0.2, 0.4, 0.45],
  savings: [0.2, 0.4, 0.45],
  dividends: [0.0875, 0.3375, 0.3935],
};

function startYearOf(taxYear) {
  return parseInt(String(taxYear).slice(0, 4), 10);
}

/** The dividend allowance: 1,000 in 2023-24, 500 from 2024-25. */
function dividendAllowance(taxYear) {
  return startYearOf(taxYear) >= 2024 ? 500 : 1000;
}

/** The child benefit charge's threshold and taper: 60,000 and 200 from 2024-25, 50,000 and 100 before. */
export function childBenefitChargeTerms(taxYear) {
  return startYearOf(taxYear) >= 2024
    ? { incomeThreshold: 60000, childBenefitChargeTaper: 200 }
    : { incomeThreshold: 50000, childBenefitChargeTaper: 100 };
}

function personalAllowanceFor(adjustedNetIncome) {
  const reduction = Math.max(0, Math.floor((adjustedNetIncome - PERSONAL_ALLOWANCE_TAPER_START) / 2));
  return Math.max(0, PERSONAL_ALLOWANCE - reduction);
}

// Tax a slice of taxable income that starts `from` up the bands, at the three rates given.
function taxSlice(from, amount, limits, rates) {
  let tax = 0;
  let position = from;
  let left = amount;
  for (const [index, limit] of [limits.basic, limits.higher, Infinity].entries()) {
    if (left <= 0) break;
    const room = Math.max(0, limit - position);
    const taxed = Math.min(left, room);
    tax += taxed * rates[index];
    position += taxed;
    left -= taxed;
  }
  return tax;
}

/**
 * The Income Tax on a year's income.
 * @param {Object} income
 * @param {number} income.nonSavings - employment, pensions, benefits and profits, after deductions
 * @param {number} income.savings - gross savings interest
 * @param {number} income.dividends
 * @param {number} income.bandExtension - grossed-up Gift Aid and relief at source contributions
 * @param {number} income.adjustedNetIncome
 * @param {string} taxYear
 * @returns {number} the tax, to the penny
 */
export function incomeTaxOn({ nonSavings, savings, dividends, bandExtension, adjustedNetIncome }, taxYear) {
  const limits = { basic: BASIC_RATE_LIMIT + bandExtension, higher: HIGHER_RATE_LIMIT + bandExtension };
  let allowance = personalAllowanceFor(adjustedNetIncome);
  const take = (amount) => {
    const used = Math.min(allowance, amount);
    allowance -= used;
    return amount - used;
  };
  const taxableNonSavings = take(nonSavings);
  const taxableSavings = take(savings);
  const taxableDividends = take(dividends);
  const totalTaxable = taxableNonSavings + taxableSavings + taxableDividends;

  let tax = taxSlice(0, taxableNonSavings, limits, RATES.nonSavings);

  // The starting rate for savings shrinks by the taxable non-savings income; the personal savings
  // allowance depends on the highest rate band the income reaches.
  const startingRate = Math.max(0, STARTING_RATE_FOR_SAVINGS - taxableNonSavings);
  const savingsAllowance = totalTaxable > limits.higher ? 0 : totalTaxable > limits.basic ? 500 : 1000;
  const savingsAtNil = Math.min(taxableSavings, startingRate + savingsAllowance);
  tax += taxSlice(taxableNonSavings + savingsAtNil, taxableSavings - savingsAtNil, limits, RATES.savings);

  const dividendsStart = taxableNonSavings + taxableSavings;
  const dividendsAtNil = Math.min(taxableDividends, dividendAllowance(taxYear));
  tax += taxSlice(dividendsStart + dividendsAtNil, taxableDividends - dividendsAtNil, limits, RATES.dividends);
  return Math.round(tax * 100) / 100;
}

/**
 * The High Income Child Benefit Charge: 1% of the benefit for every whole taper step of adjusted net
 * income over the threshold, up to the whole benefit, in whole pounds.
 * @param {number} amountOfChildBenefitReceived
 * @param {number} adjustedNetIncome
 * @param {string} taxYear
 * @returns {{adjustedNetIncome: number, amountOfChildBenefitReceived: number, incomeThreshold: number, childBenefitChargeTaper: number, rate: number, highIncomeBenefitCharge: number}}
 */
export function childBenefitChargeOf(amountOfChildBenefitReceived, adjustedNetIncome, taxYear) {
  const { incomeThreshold, childBenefitChargeTaper } = childBenefitChargeTerms(taxYear);
  const steps = Math.max(0, Math.floor((adjustedNetIncome - incomeThreshold) / childBenefitChargeTaper));
  const percent = Math.min(100, steps);
  return {
    adjustedNetIncome: Math.round(adjustedNetIncome * 100) / 100,
    amountOfChildBenefitReceived,
    incomeThreshold,
    childBenefitChargeTaper,
    rate: 1,
    highIncomeBenefitCharge: Math.floor((amountOfChildBenefitReceived * percent) / 100),
  };
}
