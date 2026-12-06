// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsPost.js
// Adds a state benefit, its type and dates, for a tax year with HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, buildStateBenefitBody, paths, RELIEFS_ACTIVITY_ID } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_STATE_BENEFITS_POST_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/state-benefits", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const hmrcBody = buildStateBenefitBody({ ...parameters.body, taxYear: parameters.taxYear }, errorMessages);
  return { ...parameters, hmrcBody };
}

export function postItsaStateBenefits(payload) {
  return callAddOnApi(payload, {
    method: "POST",
    path: paths.stateBenefits(payload),
    version: API_VERSIONS.stateBenefits,
    body: payload.hmrcBody,
    receiptKind: "itsa-state-benefits",
    event: "itsa-state-benefits-filed",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: postItsaStateBenefits,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: postItsaStateBenefits });
