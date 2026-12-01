// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsDelete.js
// Deletes a state benefit the person added for a tax year at HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, paths, RELIEFS_ACTIVITY_ID, validateBenefitId } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_STATE_BENEFITS_DELETE_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "delete", "/api/v1/hmrc/itsa/state-benefits", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const benefitId = validateBenefitId(event.queryStringParameters || {}, errorMessages);
  return { ...parameters, benefitId };
}

export function deleteItsaStateBenefits(payload) {
  return callAddOnApi(payload, {
    method: "DELETE",
    path: paths.stateBenefit(payload),
    version: API_VERSIONS.stateBenefits,
    event: "itsa-state-benefits-deleted",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: deleteItsaStateBenefits,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: deleteItsaStateBenefits });
