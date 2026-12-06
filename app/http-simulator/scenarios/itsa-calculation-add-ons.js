// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-calculation-add-ons.js
// The sections of an Individual Calculations 8.0 calculation that show the add-on income,
// deductions, reliefs and charges the simulator holds for a NINO and tax year: CIS deductions,
// dividends, savings interest, employments, foreign pensions, pension contributions, Gift Aid,
// state benefits and the High Income Child Benefit Charge.

import { getReliefOrCharge, heldStateBenefits, listCisDeductions, listIncomeRecords, getIncomeRecord } from "../state/store.js";
import { childBenefitChargeOf, incomeTaxOn } from "./itsa-income-tax.js";

// Submit's own scenario: the calculation read worked from what has been filed. HMRC's sandbox has
// no such scenario; its DYNAMIC answers its published example with the tax year's dates.
export const ADD_ONS_CALCULATION_SCENARIO = "SUBMIT_ADD_ONS_CALCULATION";

const BASIC_RATE = 0.2;
// Gift Aid is paid net of basic rate tax; the calculation shows the payments grossed up.
const GIFT_AID_GROSS_UP = 1.25;

function normalisedNino(nino) {
  return String(nino).replace(/\s+/g, "").toUpperCase();
}

function roundToPence(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sum(values) {
  return roundToPence(values.reduce((total, value) => total + (Number(value) || 0), 0));
}

function cisSection(nino, taxYear) {
  const periods = listCisDeductions(nino, taxYear).flatMap((submission) => submission.periodData);
  return periods.length ? { taxDeductedAtSource: { cis: sum(periods.map((period) => period.deductionAmount)) } } : {};
}

function dividendsSection(nino, taxYear) {
  const held = getIncomeRecord("dividends", `${nino}:${taxYear}`);
  if (!held) return {};
  const dividends = held.ukDividends ?? 0;
  const otherUkDividends = held.otherUkDividends ?? 0;
  const total = sum([dividends, otherUkDividends]);
  return {
    dividendsIncome: {
      totalChargeableDividends: total,
      totalUkDividends: total,
      ukDividends: { incomeSourceType: "uk-dividends", dividends, otherUkDividends },
    },
  };
}

function savingsSection(nino, taxYear) {
  const accounts = listIncomeRecords("savings-account", `${nino}:`);
  const detail = accounts
    .map((account) => ({ account, interest: getIncomeRecord("savings", `${nino}:${taxYear}:${account.savingsAccountId}`) }))
    .filter(({ interest }) => interest)
    .map(({ account, interest }) => {
      // Taxed interest is received net of basic rate tax, so it is grossed up and the tax shown.
      const taxedNet = interest.taxedUkInterest ?? 0;
      const taxedGross = roundToPence(taxedNet / (1 - BASIC_RATE));
      const netIncome = sum([taxedNet, interest.untaxedUkInterest]);
      return {
        incomeSourceId: account.savingsAccountId,
        incomeSourceType: "uk-savings-and-gains",
        incomeSourceName: account.accountName,
        grossIncome: sum([taxedGross, interest.untaxedUkInterest]),
        netIncome,
        taxDeducted: roundToPence(taxedGross - taxedNet),
      };
    });
  if (!detail.length) return { section: {}, taxDeducted: 0 };
  const total = sum(detail.map((entry) => entry.grossIncome));
  return {
    section: {
      savingsAndGainsIncome: { totalChargeableSavingsAndGains: total, totalUkSavingsAndGains: total, ukSavingsAndGainsIncome: detail },
    },
    taxDeducted: sum(detail.map((entry) => entry.taxDeducted)),
  };
}

function employmentsSection(nino, taxYear) {
  const detail = listIncomeRecords("employment", `${nino}:${taxYear}:`)
    .filter((employment) => employment.pay && !employment.dateIgnored)
    .map((employment) => ({
      incomeSourceId: employment.employmentId,
      source: employment.payFrom === "user" ? "customer" : "hmrc-held",
      occupationalPension: employment.occupationalPension,
      ...(employment.employerRef ? { employerRef: employment.employerRef } : {}),
      employerName: employment.employerName,
      ...(employment.payrollId ? { payrollId: employment.payrollId } : {}),
      ...(employment.offPayrollWorker !== undefined ? { offPayrollWorker: employment.offPayrollWorker } : {}),
      startDate: employment.startDate,
      ...(employment.cessationDate ? { dateEmploymentEnded: employment.cessationDate } : {}),
      taxablePayToDate: employment.pay.taxablePayToDate,
      totalTaxToDate: employment.pay.totalTaxToDate,
    }));
  if (!detail.length) return { section: {}, tax: [] };
  const pensions = detail.filter((entry) => entry.occupationalPension);
  const employments = detail.filter((entry) => !entry.occupationalPension);
  return {
    section: {
      employmentAndPensionsIncome: {
        totalPayeEmploymentAndLumpSumIncome: sum(employments.map((entry) => entry.taxablePayToDate)),
        totalOccupationalPensionIncome: sum(pensions.map((entry) => entry.taxablePayToDate)),
        employmentAndPensionsIncomeDetail: detail,
      },
    },
    tax: detail.map((entry) => ({ occupationalPension: entry.occupationalPension, totalTaxToDate: entry.totalTaxToDate })),
  };
}

function foreignPensionsSection(nino, taxYear) {
  const foreignPensions = getIncomeRecord("pensions-income", `${nino}:${taxYear}`)?.foreignPensions ?? [];
  if (!foreignPensions.length) return {};
  const detail = foreignPensions.map((pension) => ({
    countryCode: pension.countryCode,
    grossIncome: pension.taxableAmount,
    netIncome: roundToPence(pension.taxableAmount - (pension.taxTakenOff ?? 0)),
    ...(pension.taxTakenOff !== undefined ? { taxDeducted: pension.taxTakenOff } : {}),
    ...(pension.foreignTaxCreditRelief !== undefined ? { foreignTaxCreditRelief: pension.foreignTaxCreditRelief } : {}),
  }));
  return {
    foreignIncome: {
      chargeableOverseasPensionsStateBenefitsRoyalties: sum(detail.map((entry) => entry.grossIncome)),
      overseasPensionsStateBenefitsRoyaltiesDetail: detail,
    },
  };
}

// Relief at source contributions are pension contribution reliefs; retirement annuity payments,
// payments to an employer's scheme with no tax relief and overseas scheme contributions are
// deductions from income, in allowancesAndDeductions.
const RELIEF_AT_SOURCE_FIELDS = ["regularPensionContributions", "oneOffPensionContributionsPaid"];
const PENSION_DEDUCTION_FIELDS = ["retirementAnnuityPayments", "paymentToEmployersSchemeNoTaxRelief", "overseasPensionSchemeContributions"];

function heldFields(reliefs, fields) {
  return Object.fromEntries(fields.filter((field) => reliefs[field] !== undefined).map((field) => [field, reliefs[field]]));
}

function pensionReliefsSection(nino, taxYear) {
  const reliefs = getReliefOrCharge("pensionReliefs", nino, taxYear)?.body?.pensionReliefs;
  if (!reliefs) return { section: {}, deductions: {} };
  const pensionContributionDetail = heldFields(reliefs, RELIEF_AT_SOURCE_FIELDS);
  const pensionContributionsDetail = heldFields(reliefs, PENSION_DEDUCTION_FIELDS);
  return {
    section: Object.keys(pensionContributionDetail).length
      ? {
          pensionContributionReliefs: {
            totalPensionContributionReliefs: sum(Object.values(pensionContributionDetail)),
            pensionContributionDetail,
          },
        }
      : {},
    deductions: Object.keys(pensionContributionsDetail).length
      ? { pensionContributions: sum(Object.values(pensionContributionsDetail)), pensionContributionsDetail }
      : {},
  };
}

// The Gift Aid payments that count in the year: the year's total, less what is carried back to the
// year before, plus what the next year's payments carry back into this one.
function giftAidPaidInYear(payments) {
  return (payments.totalAmount ?? 0) - (payments.amountTreatedAsPreviousTaxYear ?? 0) + (payments.amountTreatedAsSpecifiedTaxYear ?? 0);
}

function giftAidSection(nino, taxYear) {
  const payments = getReliefOrCharge("giftAid", nino, taxYear)?.body?.giftAidPayments;
  if (payments?.totalAmount === undefined) return {};
  const net = giftAidPaidInYear(payments);
  // HMRC's grossGiftAidPayments is whole pounds.
  const grossGiftAidPayments = Math.round(net * GIFT_AID_GROSS_UP);
  return { giftAid: { grossGiftAidPayments, rate: 20, giftAidTax: roundToPence(grossGiftAidPayments * 0.2) } };
}

function stateBenefitsSection(nino, taxYear) {
  const benefits = heldStateBenefits(nino, taxYear).filter((benefit) => benefit.amount !== undefined);
  if (!benefits.length) return { section: {}, taxPaid: 0 };
  const stateBenefitsDetail = {};
  for (const benefit of benefits) {
    (stateBenefitsDetail[benefit.benefitType] ||= []).push({
      incomeSourceId: benefit.benefitId,
      amount: benefit.amount,
      ...(benefit.taxPaid !== undefined ? { taxPaid: benefit.taxPaid } : {}),
      source: benefit.source === "customer" ? "customer" : "hmrc-held",
    });
  }
  const taxPaid = sum(benefits.map((benefit) => benefit.taxPaid));
  return {
    section: {
      stateBenefitsIncome: {
        totalStateBenefitsIncome: sum(benefits.map((benefit) => benefit.amount)),
        totalStateBenefitsTaxPaid: taxPaid,
        stateBenefitsDetail,
      },
    },
    taxPaid,
  };
}

/**
 * The calculation sections for every add-on the simulator holds for a NINO and tax year. A
 * section is left out when nothing it shows is held, so a year with no add-ons adds nothing.
 * @param {string} nino
 * @param {string} taxYear
 * @returns {Object} sections to merge into the calculation's `calculation` object
 */
export function addOnSectionsOf(nino, taxYear) {
  const held = normalisedNino(nino);
  const employments = employmentsSection(held, taxYear);
  const pensionReliefs = pensionReliefsSection(held, taxYear);
  const savings = savingsSection(held, taxYear);
  const stateBenefits = stateBenefitsSection(held, taxYear);
  const sections = {
    ...dividendsSection(held, taxYear),
    ...savings.section,
    ...employments.section,
    ...foreignPensionsSection(held, taxYear),
    ...pensionReliefs.section,
    ...giftAidSection(held, taxYear),
    ...stateBenefits.section,
  };
  const cis = cisSection(held, taxYear).taxDeductedAtSource;
  const payeEmployments = sum(employments.tax.filter((entry) => !entry.occupationalPension).map((entry) => entry.totalTaxToDate));
  const occupationalPensions = sum(employments.tax.filter((entry) => entry.occupationalPension).map((entry) => entry.totalTaxToDate));
  const taxDeductedAtSource = {
    ...cis,
    ...(employments.tax.some((entry) => !entry.occupationalPension) ? { payeEmployments } : {}),
    ...(employments.tax.some((entry) => entry.occupationalPension) ? { occupationalPensions } : {}),
    ...(savings.taxDeducted > 0 ? { bbsi: savings.taxDeducted } : {}),
    ...(stateBenefits.taxPaid > 0 ? { stateBenefits: stateBenefits.taxPaid } : {}),
  };
  if (Object.keys(taxDeductedAtSource).length) sections.taxDeductedAtSource = taxDeductedAtSource;
  if (Object.keys(pensionReliefs.deductions).length) sections.allowancesAndDeductions = pensionReliefs.deductions;
  return sections;
}

const amount = (value) => (typeof value === "number" ? value : 0);

// The add-ons' income, deductions and band extension, read from their calculation sections.
function addOnIncomeOf(sections) {
  const employments = sections.employmentAndPensionsIncome;
  return {
    nonSavings: sum([
      employments?.totalPayeEmploymentAndLumpSumIncome,
      employments?.totalOccupationalPensionIncome,
      sections.foreignIncome?.chargeableOverseasPensionsStateBenefitsRoyalties,
      sections.stateBenefitsIncome?.totalStateBenefitsIncome,
    ]),
    savings: amount(sections.savingsAndGainsIncome?.totalChargeableSavingsAndGains),
    dividends: amount(sections.dividendsIncome?.totalChargeableDividends),
    deductions: amount(sections.allowancesAndDeductions?.pensionContributions),
    bandExtension: sum([sections.giftAid?.grossGiftAidPayments, sections.pensionContributionReliefs?.totalPensionContributionReliefs]),
  };
}

/**
 * A calculation with the add-ons held for its NINO and tax year in their sections, and its tax
 * totals moved by them. The add-ons' Income Tax is worked at the year's bands on top of the
 * example's business income (endOfYearEstimate.totalTaxableIncome), and the High Income Child
 * Benefit Charge from the adjusted net income; both add to incomeTax.totalIncomeTaxDue. The tax
 * the add-ons had deducted adds to totalTaxDeducted, and totalIncomeTaxAndNicsDue is the income
 * tax and NICs less it. Sections the add-ons and the example share (allowancesAndDeductions) keep
 * the example's own fields.
 * @param {Object} calculation - the calculation object of a retrieve body, changed in place
 * @param {string} nino
 * @param {string} taxYear
 * @returns {Object} the same calculation object
 */
export function applyAddOns(calculation, nino, taxYear) {
  const { allowancesAndDeductions, ...sections } = addOnSectionsOf(nino, taxYear);
  const childBenefit = getReliefOrCharge("childBenefitCharge", normalisedNino(nino), taxYear)?.body;
  if (Object.keys(sections).length === 0 && !allowancesAndDeductions && !childBenefit) return calculation;
  Object.assign(calculation, sections);
  if (allowancesAndDeductions) calculation.allowancesAndDeductions = { ...calculation.allowancesAndDeductions, ...allowancesAndDeductions };

  const business = amount(calculation.endOfYearEstimate?.totalTaxableIncome);
  const addOns = addOnIncomeOf({ ...sections, allowancesAndDeductions });
  const nonSavings = Math.max(0, business + addOns.nonSavings - addOns.deductions);
  const adjustedNetIncome = Math.max(0, nonSavings + addOns.savings + addOns.dividends - addOns.bandExtension);
  const businessOnly = { nonSavings: business, savings: 0, dividends: 0, bandExtension: 0, adjustedNetIncome: business };
  const withAddOns = {
    nonSavings,
    savings: addOns.savings,
    dividends: addOns.dividends,
    bandExtension: addOns.bandExtension,
    adjustedNetIncome,
  };
  const addOnTax = roundToPence(incomeTaxOn(withAddOns, taxYear) - incomeTaxOn(businessOnly, taxYear));

  let charge = 0;
  if (childBenefit) {
    calculation.highIncomeChildBenefitCharge = childBenefitChargeOf(childBenefit.amountOfChildBenefitReceived, adjustedNetIncome, taxYear);
    charge = calculation.highIncomeChildBenefitCharge.highIncomeBenefitCharge;
  }

  const totals = calculation.taxCalculation;
  if (totals) {
    const incomeTax = roundToPence(amount(totals.incomeTax?.totalIncomeTaxDue) + addOnTax + charge);
    const deducted = sum([totals.totalTaxDeducted, ...Object.values(sections.taxDeductedAtSource ?? {})]);
    calculation.taxCalculation = {
      ...totals,
      incomeTax: { ...totals.incomeTax, totalIncomeTaxDue: incomeTax },
      totalTaxDeducted: deducted,
      totalIncomeTaxAndNicsDue: roundToPence(incomeTax + amount(totals.nics?.totalNic) - deducted),
    };
  }
  return calculation;
}
