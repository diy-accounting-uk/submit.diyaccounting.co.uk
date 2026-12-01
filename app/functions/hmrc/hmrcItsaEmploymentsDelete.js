// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaEmploymentsDelete.js
// Deletes a custom employment the person added.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { EMPLOYMENT_ID, EMPLOYMENTS_API_VERSION } from "./hmrcItsaEmploymentsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "delete", "/api/v1/hmrc/itsa/employments", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { employmentId } = event.queryStringParameters || {};
  if (!EMPLOYMENT_ID.test(employmentId ?? "")) errorMessages.push("Missing or invalid employmentId");
  return { ...parameters, employmentId };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENTS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "DELETE",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}/${payload.employmentId}`,
    version: EMPLOYMENTS_API_VERSION,
    event: "itsa-employment-deleted",
    receiptKind: "itsa-employments",
  }),
});
