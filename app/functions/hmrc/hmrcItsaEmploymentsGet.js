// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaEmploymentsGet.js
// The employments HMRC holds for a tax year from employers' returns, and the custom ones the person added.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";

export const EMPLOYMENTS_API_VERSION = "2.0";
export const EMPLOYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/employments", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  return addOnParameters(event, errorMessages);
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "GET",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}`,
    version: EMPLOYMENTS_API_VERSION,
    event: "itsa-employments-queried",
  }),
});
