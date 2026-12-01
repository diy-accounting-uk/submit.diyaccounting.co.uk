// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionReliefsPut.js
// Creates or amends the pension contributions a person claims relief on for a tax year with HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, buildPensionReliefsBody, paths, RELIEFS_ACTIVITY_ID } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_PENSION_RELIEFS_PUT_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/pension-reliefs", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const hmrcBody = buildPensionReliefsBody({ ...parameters.body, taxYear: parameters.taxYear }, errorMessages);
  return { ...parameters, hmrcBody };
}

export function putItsaPensionReliefs(payload) {
  return callAddOnApi(payload, {
    method: "PUT",
    path: paths.pensionReliefs(payload),
    version: API_VERSIONS.reliefs,
    body: payload.hmrcBody,
    receiptKind: "itsa-pension-reliefs",
    event: "itsa-pension-reliefs-filed",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: putItsaPensionReliefs,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: putItsaPensionReliefs });
