// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/services/itsa-add-ons-service.js
// The browser client of the Income Tax add-on routes (CIS deductions, other income, reliefs). Each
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
    throw hmrcRequestFailure(`${failure}${failureReason(responseJson)}`, response, responseJson);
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

/** Add the deductions one contractor took off: { nino, taxYear, fromDate, toDate, contractorName, employerRef, periodData }. */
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

if (typeof window !== "undefined") {
  window.itsaAddOns = { getCisDeductions, createCisDeductions, amendCisDeductions, deleteCisDeductions };
}
