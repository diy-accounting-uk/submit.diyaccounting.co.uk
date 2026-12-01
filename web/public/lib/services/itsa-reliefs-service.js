// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/services/itsa-reliefs-service.js
// The browser's calls for the Income Tax reliefs and benefits page: pension contributions, Gift Aid,
// state benefits and the High Income Child Benefit Charge.

import { authorizedFetch } from "./api-client.js";
import { hmrcRequestFailure, hmrcWritePollOptions } from "./hmrc-service.js";

// page-chrome.js gives the text in the reader's language; under Node, and without it, the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const BASE = "/api/v1/hmrc/itsa";

function failureReason(responseJson) {
  const reason = responseJson?.userMessage || responseJson?.message || responseJson?.error;
  return typeof reason === "string" && reason.trim() ? ` ${reason.trim()}` : "";
}

function requestHeaders(hmrcGrantId, govClientHeaders, testScenario) {
  const headers = {
    "x-mcp-hmrc-grant": hmrcGrantId,
    "Content-Type": "application/json",
    ...govClientHeaders,
    "x-wait-time-ms": "0",
  };
  if (testScenario) headers["Gov-Test-Scenario"] = testScenario;
  return headers;
}

/** One call to the server; a refusal is thrown as hmrcRequestFailure, saying what could not be done. */
async function send({ method, url, body, hmrcGrantId, govClientHeaders, testScenario, failed }) {
  const options = { method, headers: requestHeaders(hmrcGrantId, govClientHeaders, testScenario) };
  if (body !== undefined) options.body = JSON.stringify(body);
  if (method !== "GET") Object.assign(options, hmrcWritePollOptions());
  const response = await authorizedFetch(url, options);
  // A delete is answered with 204 and no body.
  const responseJson = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    if (responseJson?.reason === "hmrc_scope_insufficient") {
      const message =
        responseJson.userMessage ||
        siteText(
          "widget.hmrc-scope-insufficient",
          "Your HMRC authorization does not include the required permissions. Please try again to re-authorize.",
        );
      console.warn(message);
      if (typeof window !== "undefined" && window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
      throw hmrcRequestFailure(message, response, responseJson);
    }
    console.error(
      `${failed} Remote call failed: ${method} ${url} - Status: ${response.status} ${response.statusText} - Body: ${JSON.stringify(responseJson)}`,
    );
    throw hmrcRequestFailure(`${failed}${failureReason(responseJson)}`, response, responseJson);
  }
  return responseJson;
}

function readOne(route, failed) {
  return async function read(
    { nino, taxYear },
    hmrcGrantId,
    govClientHeaders = {},
    runFraudPreventionHeaderValidation = false,
    testScenario = null,
  ) {
    const params = new URLSearchParams({ nino, taxYear });
    if (testScenario) params.append("Gov-Test-Scenario", testScenario);
    if (runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");
    return send({ method: "GET", url: `${BASE}/${route}?${params}`, hmrcGrantId, govClientHeaders, failed: failed() });
  };
}

function writeOne(method, route, failed, bodyOf) {
  return async function write(
    details,
    hmrcGrantId,
    govClientHeaders = {},
    runFraudPreventionHeaderValidation = false,
    testScenario = null,
  ) {
    return send({
      method,
      url: `${BASE}/${route}`,
      body: { nino: details.nino, taxYear: details.taxYear, runFraudPreventionHeaderValidation, ...bodyOf(details) },
      hmrcGrantId,
      govClientHeaders,
      testScenario,
      failed: failed(),
    });
  };
}

const none = () => ({});

/** A business's year-to-date income, expenses and profit or loss; a business with no updates this year answers a failure whose status is 404. */
export async function getItsaIncomeSummary(
  { nino, taxYear, typeOfBusiness, businessId },
  hmrcGrantId,
  govClientHeaders = {},
  runFraudPreventionHeaderValidation = false,
  testScenario = null,
) {
  const params = new URLSearchParams({ nino, taxYear, typeOfBusiness, businessId });
  if (testScenario) params.append("Gov-Test-Scenario", testScenario);
  if (runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");
  return send({
    method: "GET",
    url: `${BASE}/income-summary?${params}`,
    hmrcGrantId,
    govClientHeaders,
    failed: siteText("itsa-reliefs.service-retrieve-income-summary", "Failed to retrieve the year to date figures."),
  });
}

export const getPensionReliefs = readOne("pension-reliefs", () =>
  siteText("itsa-reliefs.service-retrieve-pension", "Failed to retrieve pension contributions."),
);
export const putPensionReliefs = writeOne(
  "PUT",
  "pension-reliefs",
  () => siteText("itsa-reliefs.service-save-pension", "Failed to save pension contributions."),
  (details) => ({ pensionReliefs: details.pensionReliefs }),
);
export const deletePensionReliefs = writeOne(
  "DELETE",
  "pension-reliefs",
  () => siteText("itsa-reliefs.service-delete-pension", "Failed to delete pension contributions."),
  none,
);

export const getGiftAid = readOne("gift-aid", () => siteText("itsa-reliefs.service-retrieve-gift-aid", "Failed to retrieve Gift Aid."));
export const putGiftAid = writeOne(
  "PUT",
  "gift-aid",
  () => siteText("itsa-reliefs.service-save-gift-aid", "Failed to save Gift Aid."),
  (details) => ({ giftAidPayments: details.giftAidPayments, gifts: details.gifts }),
);
export const deleteGiftAid = writeOne(
  "DELETE",
  "gift-aid",
  () => siteText("itsa-reliefs.service-delete-gift-aid", "Failed to delete Gift Aid."),
  none,
);

export const getStateBenefits = readOne("state-benefits", () =>
  siteText("itsa-reliefs.service-retrieve-state-benefits", "Failed to retrieve state benefits."),
);
export const postStateBenefit = writeOne(
  "POST",
  "state-benefits",
  () => siteText("itsa-reliefs.service-add-state-benefit", "Failed to add the state benefit."),
  (details) => ({ benefitType: details.benefitType, startDate: details.startDate, endDate: details.endDate }),
);
export const deleteStateBenefit = writeOne(
  "DELETE",
  "state-benefits",
  () => siteText("itsa-reliefs.service-delete-state-benefit", "Failed to delete the state benefit."),
  (details) => ({ benefitId: details.benefitId }),
);
export const putStateBenefitAmounts = writeOne(
  "PUT",
  "state-benefit-amounts",
  () => siteText("itsa-reliefs.service-save-state-benefit-amounts", "Failed to save the state benefit amounts."),
  (details) => ({ benefitId: details.benefitId, amount: details.amount, taxPaid: details.taxPaid }),
);

export const getChildBenefitCharge = readOne("child-benefit-charge", () =>
  siteText("itsa-reliefs.service-retrieve-child-benefit-charge", "Failed to retrieve the High Income Child Benefit Charge."),
);
export const putChildBenefitCharge = writeOne(
  "PUT",
  "child-benefit-charge",
  () => siteText("itsa-reliefs.service-save-child-benefit-charge", "Failed to save the High Income Child Benefit Charge."),
  (details) => ({
    amountOfChildBenefitReceived: details.amountOfChildBenefitReceived,
    numberOfChildren: details.numberOfChildren,
    dateCeased: details.dateCeased,
  }),
);
export const deleteChildBenefitCharge = writeOne(
  "DELETE",
  "child-benefit-charge",
  () => siteText("itsa-reliefs.service-delete-child-benefit-charge", "Failed to delete the High Income Child Benefit Charge."),
  none,
);

if (typeof window !== "undefined") {
  Object.assign(window, {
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
    getItsaIncomeSummary,
  });
}
