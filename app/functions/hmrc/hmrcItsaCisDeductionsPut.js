// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaCisDeductionsPut.js
// Replaces the deduction months of one CIS submission the person made.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { CIS_API_VERSION } from "./hmrcItsaCisDeductionsGet.js";
import { cisPeriodData } from "./hmrcItsaCisDeductionsPost.js";

const TABLE_ENV = "HMRC_ITSA_CIS_DEDUCTIONS_PUT_ASYNC_REQUESTS_TABLE_NAME";
export const SUBMISSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/cis-deductions", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { submissionId, periodData } = parameters.body;
  if (!SUBMISSION_ID.test(submissionId ?? "")) errorMessages.push("Missing or invalid submissionId");
  return { ...parameters, body: undefined, submissionId, periodData: cisPeriodData(periodData, errorMessages) };
}

export function putItsaCisDeductions(payload) {
  return callAddOnApi(payload, {
    method: "PUT",
    path: `/individuals/deductions/cis/${payload.nino}/amendments/${payload.submissionId}`,
    version: CIS_API_VERSION,
    body: { periodData: payload.periodData },
    event: "itsa-cis-deductions-amended",
    receiptKind: "itsa-cis-deductions",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: putItsaCisDeductions,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: putItsaCisDeductions });
