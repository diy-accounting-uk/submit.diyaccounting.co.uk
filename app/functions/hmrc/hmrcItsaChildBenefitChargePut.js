// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaChildBenefitChargePut.js
// Creates or amends a person's High Income Child Benefit Charge submission for a tax year with HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, buildChildBenefitChargeBody, paths, RELIEFS_ACTIVITY_ID } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_CHILD_BENEFIT_CHARGE_PUT_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/child-benefit-charge", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const hmrcBody = buildChildBenefitChargeBody({ ...parameters.body, taxYear: parameters.taxYear }, errorMessages);
  return { ...parameters, hmrcBody };
}

export function putItsaChildBenefitCharge(payload) {
  return callAddOnApi(payload, {
    method: "PUT",
    path: paths.childBenefitCharge(payload),
    version: API_VERSIONS.charges,
    body: payload.hmrcBody,
    receiptKind: "itsa-child-benefit-charge",
    event: "itsa-child-benefit-charge-filed",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: putItsaChildBenefitCharge,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: putItsaChildBenefitCharge });
