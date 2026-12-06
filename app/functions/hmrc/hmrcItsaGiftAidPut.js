// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaGiftAidPut.js
// Creates or amends a person's Gift Aid payments and gifts to charity for a tax year with HMRC.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { API_VERSIONS, buildGiftAidBody, paths, RELIEFS_ACTIVITY_ID } from "../../lib/hmrcItsaReliefsApi.js";

const TABLE_ENV = "HMRC_ITSA_GIFT_AID_PUT_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/gift-aid", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const hmrcBody = buildGiftAidBody({ ...parameters.body, taxYear: parameters.taxYear }, errorMessages);
  return { ...parameters, hmrcBody };
}

export function putItsaGiftAid(payload) {
  return callAddOnApi(payload, {
    method: "PUT",
    path: paths.giftAid(payload),
    version: API_VERSIONS.reliefs,
    body: payload.hmrcBody,
    receiptKind: "itsa-gift-aid",
    event: "itsa-gift-aid-filed",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: putItsaGiftAid,
  activityId: RELIEFS_ACTIVITY_ID,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: putItsaGiftAid });
