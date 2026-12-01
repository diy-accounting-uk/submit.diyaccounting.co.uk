// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaIncomeSummaryGet.js
// Retrieves a business's Business Income Source Summary for a tax year from HMRC: the year-to-date
// income, expenses and resulting profit or loss.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, INCOME_SUMMARY_ACTIVITY_ID, paths, validateBusiness } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_INCOME_SUMMARY_GET_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/income-summary", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { typeOfBusiness, businessId } = validateBusiness(event.queryStringParameters || {}, errorMessages);
  return { ...parameters, typeOfBusiness, businessId };
}

export function getItsaIncomeSummary(payload) {
  return callAddOnApi(payload, {
    method: "GET",
    path: paths.incomeSummary(payload),
    version: API_VERSIONS.incomeSummary,
    event: "itsa-income-summary-queried",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: getItsaIncomeSummary,
  activityId: INCOME_SUMMARY_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: getItsaIncomeSummary });
