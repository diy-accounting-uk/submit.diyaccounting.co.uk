// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaEmploymentIgnorePost.js
// Tells HMRC to leave an employment it holds out of the year's calculation, or to count it again.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { EMPLOYMENT_ID, EMPLOYMENTS_API_VERSION } from "./hmrcItsaEmploymentsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/employment-ignore", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { employmentId, ignore } = parameters.body;
  if (!EMPLOYMENT_ID.test(employmentId ?? "")) errorMessages.push("Missing or invalid employmentId");
  if (typeof ignore !== "boolean") errorMessages.push("ignore must be true or false");
  return { ...parameters, body: undefined, employmentId, ignore };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENT_IGNORE_POST_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "POST",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}/${payload.employmentId}/${payload.ignore ? "ignore" : "unignore"}`,
    version: EMPLOYMENTS_API_VERSION,
    body: {},
    event: payload.ignore ? "itsa-employment-ignored" : "itsa-employment-unignored",
    receiptKind: "itsa-employments",
    suspendTemporalValidations: payload.suspendTemporalValidations,
  }),
});
