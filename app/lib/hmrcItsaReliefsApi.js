// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/hmrcItsaReliefsApi.js
// The HMRC paths, request bodies and field checks of the Income Tax reliefs add-ons: pension
// contributions and Gift Aid (Individuals Reliefs 3.0), state benefits (Individuals State
// Benefits 2.0) and the High Income Child Benefit Charge (Individuals Charges 3.0).

import { isValidIsoDate, isValidNino, isValidTaxYear } from "./hmrcValidation.js";
import { serializeResponseHeaders } from "./httpResponseHelper.js";
import { recordFiledReceipt } from "../services/filedReceipt.js";
import { publishActivityEvent, resolveActorClass } from "./activityAlert.js";

export const RELIEFS_ACTIVITY_ID = "itsa-reliefs";

export const API_VERSIONS = {
  reliefs: "3.0",
  stateBenefits: "2.0",
  charges: "3.0",
  incomeSummary: "3.0",
};

export const INCOME_SUMMARY_ACTIVITY_ID = "self-employed-read";

export const TYPES_OF_BUSINESS = ["self-employment", "uk-property", "foreign-property"];

const BUSINESS_ID_PATTERN = /^X[A-Za-z0-9]IS\d{11}$/;

const MONEY_MAXIMUM = 99999999999.99;
const BENEFIT_ID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const PENSION_RELIEF_FIELDS = [
  "regularPensionContributions",
  "oneOffPensionContributionsPaid",
  "retirementAnnuityPayments",
  "paymentToEmployersSchemeNoTaxRelief",
  "overseasPensionSchemeContributions",
];

export const GIFT_AID_PAYMENT_FIELDS = ["totalAmount", "oneOffAmount", "amountTreatedAsPreviousTaxYear", "amountTreatedAsSpecifiedTaxYear"];

export const GIFT_FIELDS = ["landAndBuildings", "sharesOrSecurities"];

export const BENEFIT_TYPES = [
  "statePension",
  "statePensionLumpSum",
  "jobSeekersAllowance",
  "employmentSupportAllowance",
  "incapacityBenefit",
  "bereavementAllowance",
  "otherStateBenefits",
];

// HMRC's 2025-26 charitable giving schema has no non-UK charities; the years before it do.
const LAST_TAX_YEAR_WITH_NON_UK_CHARITIES = "2024-25";

export function hasNonUkCharities(taxYear) {
  return taxYear <= LAST_TAX_YEAR_WITH_NON_UK_CHARITIES;
}

export const paths = {
  pensionReliefs: ({ nino, taxYear }) => `/individuals/reliefs/pensions/${nino}/${taxYear}`,
  giftAid: ({ nino, taxYear }) => `/individuals/reliefs/charitable-giving/${nino}/${taxYear}`,
  stateBenefits: ({ nino, taxYear }) => `/individuals/state-benefits/${nino}/${taxYear}`,
  stateBenefit: ({ nino, taxYear, benefitId }) => `/individuals/state-benefits/${nino}/${taxYear}/${benefitId}`,
  stateBenefitAmounts: ({ nino, taxYear, benefitId }) => `/individuals/state-benefits/${nino}/${taxYear}/${benefitId}/amounts`,
  childBenefitCharge: ({ nino, taxYear }) => `/individuals/charges/high-income-child-benefit/${nino}/${taxYear}`,
  incomeSummary: ({ nino, typeOfBusiness, taxYear, businessId }) =>
    `/individuals/self-assessment/income-summary/${nino}/${typeOfBusiness}/${taxYear}/${businessId}`,
};

function isBlank(value) {
  return value === undefined || value === null || value === "";
}

function roundToPence(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Check one money field: absent is fine unless required, otherwise a number from 0 to HMRC's maximum.
 * @returns {number|undefined} the amount rounded to pence, or undefined when absent
 */
function moneyField(value, label, errorMessages, { required = false } = {}) {
  if (isBlank(value)) {
    if (required) errorMessages.push(`Missing ${label}`);
    return undefined;
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > MONEY_MAXIMUM) {
    errorMessages.push(`Invalid ${label} - must be an amount from 0 to ${MONEY_MAXIMUM}`);
    return undefined;
  }
  return roundToPence(amount);
}

function moneySection(section, fields, prefix, errorMessages) {
  if (!section || typeof section !== "object") return undefined;
  const entries = fields
    .map((field) => [field, moneyField(section[field], `${prefix}.${field}`, errorMessages)])
    .filter(([, amount]) => amount !== undefined);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** The NINO and the tax year every endpoint takes. */
export function validateNinoAndTaxYear(fields, errorMessages) {
  const { nino, taxYear } = fields;
  if (!nino) errorMessages.push("Missing nino parameter");
  if (nino && !isValidNino(nino)) errorMessages.push("Invalid nino format");
  if (!taxYear) errorMessages.push("Missing taxYear parameter");
  if (taxYear && !isValidTaxYear(taxYear)) errorMessages.push("Invalid taxYear format - must be YYYY-YY");
  return { nino, taxYear };
}

export function validateBenefitId(fields, errorMessages) {
  const { benefitId } = fields;
  if (!benefitId) errorMessages.push("Missing benefitId parameter");
  if (benefitId && !BENEFIT_ID_PATTERN.test(benefitId)) errorMessages.push("Invalid benefitId format");
  return benefitId;
}

/** The business a Business Income Source Summary is read for: its type and its id. */
export function validateBusiness(fields, errorMessages) {
  const { typeOfBusiness, businessId } = fields;
  if (!typeOfBusiness) errorMessages.push("Missing typeOfBusiness parameter");
  if (typeOfBusiness && !TYPES_OF_BUSINESS.includes(typeOfBusiness)) errorMessages.push("Invalid typeOfBusiness");
  if (!businessId) errorMessages.push("Missing businessId parameter");
  if (businessId && !BUSINESS_ID_PATTERN.test(businessId)) errorMessages.push("Invalid businessId format");
  return { typeOfBusiness, businessId };
}

/** The Create and Amend Pensions Reliefs body: pensionReliefs with at least one amount. */
export function buildPensionReliefsBody(fields, errorMessages) {
  const pensionReliefs = moneySection(fields.pensionReliefs, PENSION_RELIEF_FIELDS, "pensionReliefs", errorMessages);
  if (!pensionReliefs) {
    errorMessages.push("Enter at least one pension contribution");
    return undefined;
  }
  return { pensionReliefs };
}

function nonUkCharitiesOf(section, prefix, errorMessages) {
  const charities = section?.nonUkCharities;
  if (!charities || typeof charities !== "object") return undefined;
  const totalAmount = moneyField(charities.totalAmount, `${prefix}.nonUkCharities.totalAmount`, errorMessages);
  const names = Array.isArray(charities.charityNames) ? charities.charityNames.map((name) => String(name).trim()).filter(Boolean) : [];
  if (totalAmount === undefined && names.length === 0) return undefined;
  if (totalAmount === undefined) {
    errorMessages.push(`Missing ${prefix}.nonUkCharities.totalAmount`);
    return undefined;
  }
  return names.length > 0 ? { charityNames: names, totalAmount } : { totalAmount };
}

/**
 * The Create and Amend Charitable Giving Tax Relief body. Non-UK charities are part of the
 * schema up to 2024-25 only, so a later year refuses them.
 */
export function buildGiftAidBody(fields, errorMessages) {
  const { taxYear } = fields;
  const body = {};
  const payments = moneySection(fields.giftAidPayments, GIFT_AID_PAYMENT_FIELDS, "giftAidPayments", errorMessages) || {};
  const gifts = moneySection(fields.gifts, GIFT_FIELDS, "gifts", errorMessages) || {};
  const paymentCharities = nonUkCharitiesOf(fields.giftAidPayments, "giftAidPayments", errorMessages);
  const giftCharities = nonUkCharitiesOf(fields.gifts, "gifts", errorMessages);
  if ((paymentCharities || giftCharities) && taxYear && !hasNonUkCharities(taxYear)) {
    errorMessages.push(`Non-UK charities are not part of the return from 2025-26; remove them for ${taxYear}`);
  }
  if (paymentCharities) payments.nonUkCharities = paymentCharities;
  if (giftCharities) gifts.nonUkCharities = giftCharities;
  if (Object.keys(payments).length > 0) body.giftAidPayments = payments;
  if (Object.keys(gifts).length > 0) body.gifts = gifts;
  if (Object.keys(body).length === 0) {
    errorMessages.push("Enter at least one Gift Aid payment or gift");
    return undefined;
  }
  return body;
}

/** The Create State Benefit body: a benefit type, a start date and an optional end date. */
export function buildStateBenefitBody(fields, errorMessages) {
  const { benefitType, startDate, endDate } = fields;
  if (!benefitType) errorMessages.push("Missing benefitType");
  if (benefitType && !BENEFIT_TYPES.includes(benefitType)) errorMessages.push("Invalid benefitType");
  if (!startDate) errorMessages.push("Missing startDate");
  if (startDate && !isValidIsoDate(startDate)) errorMessages.push("Invalid startDate - must be YYYY-MM-DD");
  if (!isBlank(endDate) && !isValidIsoDate(endDate)) errorMessages.push("Invalid endDate - must be YYYY-MM-DD");
  if (startDate && !isBlank(endDate) && isValidIsoDate(startDate) && isValidIsoDate(endDate) && endDate < startDate) {
    errorMessages.push("The end date cannot be before the start date");
  }
  return isBlank(endDate) ? { benefitType, startDate } : { benefitType, startDate, endDate };
}

/** The Amend State Benefit Amounts body: the amount, and the tax paid when there was any. */
export function buildStateBenefitAmountsBody(fields, errorMessages) {
  const amount = moneyField(fields.amount, "amount", errorMessages, { required: true });
  const taxPaid = moneyField(fields.taxPaid, "taxPaid", errorMessages);
  const body = { amount };
  if (taxPaid !== undefined) body.taxPaid = taxPaid;
  return body;
}

/** The Create or Amend High Income Child Benefit Charge body. */
export function buildChildBenefitChargeBody(fields, errorMessages) {
  const amountOfChildBenefitReceived = moneyField(fields.amountOfChildBenefitReceived, "amountOfChildBenefitReceived", errorMessages, {
    required: true,
  });
  const children = fields.numberOfChildren;
  const numberOfChildren = Number(children);
  if (isBlank(children)) errorMessages.push("Missing numberOfChildren");
  else if (!Number.isInteger(numberOfChildren) || numberOfChildren < 1 || numberOfChildren > 99) {
    errorMessages.push("Invalid numberOfChildren - must be a whole number from 1 to 99");
  }
  const { dateCeased } = fields;
  if (!isBlank(dateCeased) && !isValidIsoDate(dateCeased)) errorMessages.push("Invalid dateCeased - must be YYYY-MM-DD");
  const body = { amountOfChildBenefitReceived, numberOfChildren };
  if (!isBlank(dateCeased)) body.dateCeased = dateCeased;
  return body;
}

/**
 * After an accepted write: store the receipt, under its kind, and publish the activity event.
 * @returns {Promise<string>} the receipt id
 */
export async function recordReliefsReceipt({ requestContext, receiptKind, taxYear, receipt, hmrcResponse, event, summary }) {
  const headers = Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers));
  const receiptId = `${new Date().toISOString()}-${receiptKind}-${taxYear}`;
  await recordFiledReceipt({
    userSub: requestContext.userSub,
    receiptId,
    receipt: { taxYear, ...receipt, correlationId: headers["x-correlationid"] },
    actor: resolveActorClass(),
    receiptKind,
    synthetic: requestContext.hmrcAccount === "synthetic",
  });
  await publishActivityEvent({ event, summary, userSub: requestContext.userSub });
  return receiptId;
}

/** After an accepted read or delete: publish the activity event. */
export async function publishReliefsActivity({ requestContext, event, summary }) {
  await publishActivityEvent({ event, summary, userSub: requestContext.userSub });
}
