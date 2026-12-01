// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsGet.js
// Lists the state benefits HMRC holds and the person added for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, paths, RELIEFS_ACTIVITY_ID } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_STATE_BENEFITS_GET_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/state-benefits", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  return { ...parameters };
}

export function getItsaStateBenefits(payload) {
  return callAddOnApi(payload, {
    method: "GET",
    path: paths.stateBenefits(payload),
    version: API_VERSIONS.stateBenefits,
    event: "itsa-state-benefits-queried",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: getItsaStateBenefits,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: getItsaStateBenefits });
