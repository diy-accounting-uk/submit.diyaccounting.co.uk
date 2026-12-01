// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitAmountsPut.js
// Sets the amount of a state benefit, and the tax paid on it, for a tax year with HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, buildStateBenefitAmountsBody, paths, RELIEFS_ACTIVITY_ID, validateBenefitId } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_STATE_BENEFIT_AMOUNTS_PUT_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/state-benefit-amounts", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const benefitId = validateBenefitId(parameters.body, errorMessages);
  const hmrcBody = buildStateBenefitAmountsBody({ ...parameters.body, taxYear: parameters.taxYear }, errorMessages);
  return { ...parameters, benefitId, hmrcBody };
}

export function putItsaStateBenefitAmounts(payload) {
  return callAddOnApi(payload, {
    method: "PUT",
    path: paths.stateBenefitAmounts(payload),
    version: API_VERSIONS.stateBenefits,
    body: payload.hmrcBody,
    receiptKind: "itsa-state-benefits",
    event: "itsa-state-benefit-amounts-filed",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: putItsaStateBenefitAmounts,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: putItsaStateBenefitAmounts });
