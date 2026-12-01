// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaCisDeductionsDelete.js
// Deletes one CIS submission the person made for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { CIS_API_VERSION } from "./hmrcItsaCisDeductionsGet.js";
import { SUBMISSION_ID } from "./hmrcItsaCisDeductionsPut.js";

const TABLE_ENV = "HMRC_ITSA_CIS_DEDUCTIONS_DELETE_ASYNC_REQUESTS_TABLE_NAME";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "delete", "/api/v1/hmrc/itsa/cis-deductions", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { submissionId } = event.queryStringParameters || {};
  if (!SUBMISSION_ID.test(submissionId ?? "")) errorMessages.push("Missing or invalid submissionId");
  return { ...parameters, submissionId };
}

export function deleteItsaCisDeductions(payload) {
  return callAddOnApi(payload, {
    method: "DELETE",
    path: `/individuals/deductions/cis/${payload.nino}/amendments/${payload.submissionId}/${payload.taxYear}`,
    version: CIS_API_VERSION,
    event: "itsa-cis-deductions-deleted",
    receiptKind: "itsa-cis-deductions",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: deleteItsaCisDeductions,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: deleteItsaCisDeductions });
