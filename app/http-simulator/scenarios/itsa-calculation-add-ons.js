// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-calculation-add-ons.js
// The sections of an Individual Calculations 8.0 calculation that show the add-on income,
// deductions, reliefs and charges the simulator holds for a NINO and tax year: CIS deductions,
// dividends, savings interest, employments, foreign pensions, pension contributions, Gift Aid,
// state benefits and the High Income Child Benefit Charge.

import { getReliefOrCharge, heldStateBenefits, listCisDeductions, listIncomeRecords, getIncomeRecord } from "../state/store.js";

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

function childBenefitChargeSection(nino, taxYear) {
  const charge = getReliefOrCharge("childBenefitCharge", nino, taxYear)?.body;
  if (!charge) return {};
  return { highIncomeChildBenefitCharge: { amountOfChildBenefitReceived: charge.amountOfChildBenefitReceived } };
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
    ...childBenefitChargeSection(held, taxYear),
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

/**
 * A calculation with the add-ons held for its NINO and tax year in their sections. Sections the
 * add-ons and the example share (allowancesAndDeductions) keep the example's own fields.
 * @param {Object} calculation - the calculation object of a retrieve body, changed in place
 * @param {string} nino
 * @param {string} taxYear
 * @returns {Object} the same calculation object
 */
export function applyAddOns(calculation, nino, taxYear) {
  const { allowancesAndDeductions, ...sections } = addOnSectionsOf(nino, taxYear);
  Object.assign(calculation, sections);
  if (allowancesAndDeductions) calculation.allowancesAndDeductions = { ...calculation.allowancesAndDeductions, ...allowancesAndDeductions };
  return calculation;
}
