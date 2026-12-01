// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/services/itsa-add-ons-service.js
// The browser client of the Income Tax add-on routes (CIS deductions, reliefs and benefits, year to date income). Each
// call carries the HMRC grant and the fraud prevention headers, and a refusal is thrown as the
// failure panel of hmrc-service.js reads it.

import { authorizedFetch } from "./api-client.js";
import { hmrcRequestFailure, hmrcWritePollOptions } from "./hmrc-service.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function failureReason(responseJson) {
  const reason = responseJson?.userMessage || responseJson?.message || responseJson?.error;
  return typeof reason === "string" && reason.trim() ? ` ${reason.trim()}` : "";
}

/**
 * One call to an add-on route.
 * @param {"GET"|"POST"|"PUT"|"DELETE"} method
 * @param {string} path - the route, e.g. "/api/v1/hmrc/itsa/cis-deductions"
 * @param {object} fields - the query of a GET or DELETE, or the body of a POST or PUT
 * @param {{hmrcGrantId: string, govClientHeaders?: object, runFraudPreventionHeaderValidation?: boolean, testScenario?: string|null}} context
 * @param {string} failure - what the person reads when the call fails
 * @returns {Promise<object>} the route's answer
 */
// The server answers an HMRC refusal flat, {message, hmrcResponseCode, responseBody}; the failure
// panel reads HMRC's status and codes under body.error, so the refusal carries them there too.
function panelBodyOf(responseJson) {
  if (typeof responseJson?.hmrcResponseCode !== "number" || responseJson.error) return responseJson;
  return { ...responseJson, error: { hmrcResponseCode: responseJson.hmrcResponseCode, responseBody: responseJson.responseBody } };
}

export async function addOnRequest(method, path, fields, context, failure) {
  const { hmrcGrantId, govClientHeaders = {}, runFraudPreventionHeaderValidation = false, testScenario = null } = context;
  const headers = { "x-mcp-hmrc-grant": hmrcGrantId, "Content-Type": "application/json", ...govClientHeaders, "x-wait-time-ms": "0" };
  const write = method === "POST" || method === "PUT";
  let url = path;
  const options = { method, headers };
  if (write) {
    if (testScenario) headers["Gov-Test-Scenario"] = testScenario;
    options.body = JSON.stringify({ ...fields, runFraudPreventionHeaderValidation });
  } else {
    const params = new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== ""));
    if (testScenario) params.append("Gov-Test-Scenario", testScenario);
    if (runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");
    url = `${path}?${params}`;
  }
  const response = await authorizedFetch(url, method === "GET" ? options : { ...options, ...hmrcWritePollOptions() });
  const responseJson = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (responseJson?.reason === "hmrc_scope_insufficient") {
      if (typeof window !== "undefined" && window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
      throw hmrcRequestFailure(
        responseJson.userMessage ||
          siteText(
            "widget.hmrc-scope-insufficient",
            "Your HMRC authorization does not include the required permissions. Please try again to re-authorize.",
          ),
        response,
        responseJson,
      );
    }
    throw hmrcRequestFailure(`${failure}${failureReason(responseJson)}`, response, panelBodyOf(responseJson));
  }
  return responseJson;
}

const CIS_PATH = "/api/v1/hmrc/itsa/cis-deductions";

/** The CIS deductions HMRC holds for a tax year: the contractors' lines and the person's own. */
export function getCisDeductions(nino, taxYear, context) {
  return addOnRequest(
    "GET",
    CIS_PATH,
    { nino, taxYear },
    context,
    siteText("itsa-cis.service-retrieve", "Could not read the CIS deductions."),
  );
}

/** Add the deductions one contractor took off for the whole tax year: { nino, taxYear, contractorName, employerRef, periodData }. */
export function createCisDeductions(deductions, context) {
  return addOnRequest("POST", CIS_PATH, deductions, context, siteText("itsa-cis.service-create", "Could not add the CIS deductions."));
}

/** Replace the months of a submission the person made: { nino, taxYear, submissionId, periodData }. */
export function amendCisDeductions(amendment, context) {
  return addOnRequest("PUT", CIS_PATH, amendment, context, siteText("itsa-cis.service-amend", "Could not change the CIS deductions."));
}

/** Delete a submission the person made. */
export function deleteCisDeductions(nino, taxYear, submissionId, context) {
  return addOnRequest(
    "DELETE",
    CIS_PATH,
    { nino, taxYear, submissionId },
    context,
    siteText("itsa-cis.service-delete", "Could not delete the CIS deductions."),
  );
}

const RELIEFS_PATH = "/api/v1/hmrc/itsa";

/** A business's year-to-date income, expenses and profit or loss; a business with no updates this year answers a failure whose status is 404. */
export function getItsaIncomeSummary(nino, taxYear, typeOfBusiness, businessId, context) {
  return addOnRequest(
    "GET",
    `${RELIEFS_PATH}/income-summary`,
    { nino, taxYear, typeOfBusiness, businessId },
    context,
    siteText("itsa-reliefs.service-retrieve-income-summary", "Failed to retrieve the year to date figures."),
  );
}

/** The pension contributions HMRC holds for a tax year. */
export function getPensionReliefs(nino, taxYear, context) {
  return addOnRequest(
    "GET",
    `${RELIEFS_PATH}/pension-reliefs`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-retrieve-pension", "Failed to retrieve pension contributions."),
  );
}

/** Replace the pension contributions: pensionReliefs is HMRC's object of contribution groups. */
export function putPensionReliefs(nino, taxYear, pensionReliefs, context) {
  return addOnRequest(
    "PUT",
    `${RELIEFS_PATH}/pension-reliefs`,
    { nino, taxYear, pensionReliefs },
    context,
    siteText("itsa-reliefs.service-save-pension", "Failed to save pension contributions."),
  );
}

export function deletePensionReliefs(nino, taxYear, context) {
  return addOnRequest(
    "DELETE",
    `${RELIEFS_PATH}/pension-reliefs`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-delete-pension", "Failed to delete pension contributions."),
  );
}

/** The Gift Aid HMRC holds for a tax year. */
export function getGiftAid(nino, taxYear, context) {
  return addOnRequest(
    "GET",
    `${RELIEFS_PATH}/gift-aid`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-retrieve-gift-aid", "Failed to retrieve Gift Aid."),
  );
}

/** Replace the Gift Aid: { giftAidPayments, gifts }. */
export function putGiftAid(nino, taxYear, giftAid, context) {
  return addOnRequest(
    "PUT",
    `${RELIEFS_PATH}/gift-aid`,
    { nino, taxYear, giftAidPayments: giftAid.giftAidPayments, gifts: giftAid.gifts },
    context,
    siteText("itsa-reliefs.service-save-gift-aid", "Failed to save Gift Aid."),
  );
}

export function deleteGiftAid(nino, taxYear, context) {
  return addOnRequest(
    "DELETE",
    `${RELIEFS_PATH}/gift-aid`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-delete-gift-aid", "Failed to delete Gift Aid."),
  );
}

/** The state benefits HMRC holds for a tax year. */
export function getStateBenefits(nino, taxYear, context) {
  return addOnRequest(
    "GET",
    `${RELIEFS_PATH}/state-benefits`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-retrieve-state-benefits", "Failed to retrieve state benefits."),
  );
}

/** Add a state benefit: { benefitType, startDate, endDate }. */
export function postStateBenefit(nino, taxYear, benefit, context) {
  return addOnRequest(
    "POST",
    `${RELIEFS_PATH}/state-benefits`,
    { nino, taxYear, benefitType: benefit.benefitType, startDate: benefit.startDate, endDate: benefit.endDate },
    context,
    siteText("itsa-reliefs.service-add-state-benefit", "Failed to add the state benefit."),
  );
}

export function deleteStateBenefit(nino, taxYear, benefitId, context) {
  return addOnRequest(
    "DELETE",
    `${RELIEFS_PATH}/state-benefits`,
    { nino, taxYear, benefitId },
    context,
    siteText("itsa-reliefs.service-delete-state-benefit", "Failed to delete the state benefit."),
  );
}

/** Set the amounts of one state benefit: { amount, taxPaid }. */
export function putStateBenefitAmounts(nino, taxYear, benefitId, amounts, context) {
  return addOnRequest(
    "PUT",
    `${RELIEFS_PATH}/state-benefit-amounts`,
    { nino, taxYear, benefitId, amount: amounts.amount, taxPaid: amounts.taxPaid },
    context,
    siteText("itsa-reliefs.service-save-state-benefit-amounts", "Failed to save the state benefit amounts."),
  );
}

/** The High Income Child Benefit Charge HMRC holds for a tax year. */
export function getChildBenefitCharge(nino, taxYear, context) {
  return addOnRequest(
    "GET",
    `${RELIEFS_PATH}/child-benefit-charge`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-retrieve-child-benefit-charge", "Failed to retrieve the High Income Child Benefit Charge."),
  );
}

/** Replace the charge: { amountOfChildBenefitReceived, numberOfChildren, dateCeased }. */
export function putChildBenefitCharge(nino, taxYear, charge, context) {
  return addOnRequest(
    "PUT",
    `${RELIEFS_PATH}/child-benefit-charge`,
    {
      nino,
      taxYear,
      amountOfChildBenefitReceived: charge.amountOfChildBenefitReceived,
      numberOfChildren: charge.numberOfChildren,
      dateCeased: charge.dateCeased,
    },
    context,
    siteText("itsa-reliefs.service-save-child-benefit-charge", "Failed to save the High Income Child Benefit Charge."),
  );
}

export function deleteChildBenefitCharge(nino, taxYear, context) {
  return addOnRequest(
    "DELETE",
    `${RELIEFS_PATH}/child-benefit-charge`,
    { nino, taxYear },
    context,
    siteText("itsa-reliefs.service-delete-child-benefit-charge", "Failed to delete the High Income Child Benefit Charge."),
  );
}
/** The UK dividends summary for a tax year. */
export const getDividends = (nino, taxYear, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/dividends",
    { nino, taxYear },
    context,
    siteText("itsa-income.service-dividends-read", "Could not read the dividends."),
  );
/** Save { nino, taxYear, ukDividends, otherUkDividends }. */
export const saveDividends = (dividends, context) =>
  addOnRequest(
    "PUT",
    "/api/v1/hmrc/itsa/dividends",
    dividends,
    context,
    siteText("itsa-income.service-dividends-save", "Could not save the dividends."),
  );
export const deleteDividends = (nino, taxYear, context) =>
  addOnRequest(
    "DELETE",
    "/api/v1/hmrc/itsa/dividends",
    { nino, taxYear },
    context,
    siteText("itsa-income.service-dividends-delete", "Could not delete the dividends."),
  );

/** The UK savings accounts the person has told HMRC about. */
export const getSavingsAccounts = (nino, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/savings-accounts",
    { nino },
    context,
    siteText("itsa-income.service-accounts-read", "Could not read the savings accounts."),
  );
export const addSavingsAccount = (nino, accountName, context) =>
  addOnRequest(
    "POST",
    "/api/v1/hmrc/itsa/savings-accounts",
    { nino, accountName },
    context,
    siteText("itsa-income.service-account-add", "Could not add the savings account."),
  );
/** One account's interest for a tax year. */
export const getSavings = (nino, taxYear, savingsId, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/savings",
    { nino, taxYear, savingsId },
    context,
    siteText("itsa-income.service-savings-read", "Could not read the interest."),
  );
/** Save { nino, taxYear, savingsId, taxedUkInterest, untaxedUkInterest }. */
export const saveSavings = (interest, context) =>
  addOnRequest(
    "PUT",
    "/api/v1/hmrc/itsa/savings",
    interest,
    context,
    siteText("itsa-income.service-savings-save", "Could not save the interest."),
  );

/** The employments HMRC holds for a tax year, and the person's custom ones. */
export const getEmployments = (nino, taxYear, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/employments",
    { nino, taxYear },
    context,
    siteText("itsa-income.service-employments-read", "Could not read the employments."),
  );
/** Add { nino, taxYear, employerName, employerRef, startDate, cessationDate, occupationalPension }. */
export const addEmployment = (employment, context) =>
  addOnRequest(
    "POST",
    "/api/v1/hmrc/itsa/employments",
    employment,
    context,
    siteText("itsa-income.service-employment-add", "Could not add the job."),
  );
export const deleteEmployment = (nino, taxYear, employmentId, context) =>
  addOnRequest(
    "DELETE",
    "/api/v1/hmrc/itsa/employments",
    { nino, taxYear, employmentId },
    context,
    siteText("itsa-income.service-employment-delete", "Could not delete the job."),
  );
export const getEmploymentPay = (nino, taxYear, employmentId, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/employment-pay",
    { nino, taxYear, employmentId },
    context,
    siteText("itsa-income.service-pay-read", "Could not read the pay."),
  );
/** Save { nino, taxYear, employmentId, taxablePayToDate, totalTaxToDate }. */
export const saveEmploymentPay = (pay, context) =>
  addOnRequest(
    "PUT",
    "/api/v1/hmrc/itsa/employment-pay",
    pay,
    context,
    siteText("itsa-income.service-pay-save", "Could not save the pay."),
  );
/** Leave an HMRC employment out of the year ({ ignore: true }) or count it again. */
export const setEmploymentIgnored = (choice, context) =>
  addOnRequest(
    "POST",
    "/api/v1/hmrc/itsa/employment-ignore",
    choice,
    context,
    siteText("itsa-income.service-ignore", "Could not change the job."),
  );

/** The foreign pensions and overseas pension contributions for a tax year. */
export const getPensionsIncome = (nino, taxYear, context) =>
  addOnRequest(
    "GET",
    "/api/v1/hmrc/itsa/pensions-income",
    { nino, taxYear },
    context,
    siteText("itsa-income.service-pensions-read", "Could not read the pensions."),
  );
/** Save { nino, taxYear, foreignPensions, overseasPensionContributions }. */
export const savePensionsIncome = (pensions, context) =>
  addOnRequest(
    "PUT",
    "/api/v1/hmrc/itsa/pensions-income",
    pensions,
    context,
    siteText("itsa-income.service-pensions-save", "Could not save the pensions."),
  );
export const deletePensionsIncome = (nino, taxYear, context) =>
  addOnRequest(
    "DELETE",
    "/api/v1/hmrc/itsa/pensions-income",
    { nino, taxYear },
    context,
    siteText("itsa-income.service-pensions-delete", "Could not delete the pensions."),
  );

if (typeof window !== "undefined") {
  window.itsaAddOns = {
    getCisDeductions,
    createCisDeductions,
    amendCisDeductions,
    deleteCisDeductions,
    getItsaIncomeSummary,
    getPensionReliefs,
    putPensionReliefs,
    deletePensionReliefs,
    getGiftAid,
    putGiftAid,
    deleteGiftAid,
    getStateBenefits,
    postStateBenefit,
    deleteStateBenefit,
    putStateBenefitAmounts,
    getChildBenefitCharge,
    putChildBenefitCharge,
    deleteChildBenefitCharge,
    getDividends,
    saveDividends,
    deleteDividends,
    getSavingsAccounts,
    addSavingsAccount,
    getSavings,
    saveSavings,
    getEmployments,
    addEmployment,
    deleteEmployment,
    getEmploymentPay,
    saveEmploymentPay,
    setEmploymentIgnored,
    getPensionsIncome,
    savePensionsIncome,
    deletePensionsIncome,
  };
}
