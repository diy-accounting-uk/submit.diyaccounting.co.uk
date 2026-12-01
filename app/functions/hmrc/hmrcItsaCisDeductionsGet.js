// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-44 Manage a subcontractor's CIS deductions for Income Tax
// - **Use when:** the deductions contractors took off a self-employed subcontractor's pay must be read, added, amended or deleted at HMRC for a tax year.
// - **Does:** hmrcItsaCisDeductionsGet/Post/Put/Delete.js call HMRC's CIS Deductions (MTD) 3.0 through the shared add-on request path (app/services/itsaAddOnRequest.js). The read lists the contractor's lines HMRC holds beside the person's own; each write keeps a submission record. cisDeductions.html shows the year's deductions and fills them from a DIYA-GL book's CIS lines.
// - **Run:** `GET`, `POST`, `PUT`, `DELETE /api/v1/hmrc/itsa/cis-deductions`
// - **Entry:** `app/functions/hmrc/hmrcItsaCisDeductionsGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaCisDeductionsPost.js:ingestHandler`; `app/functions/hmrc/hmrcItsaCisDeductionsPut.js:ingestHandler`; `app/functions/hmrc/hmrcItsaCisDeductionsDelete.js:ingestHandler`
// - **Files:** app/functions/hmrc/hmrcItsaCisDeductionsGet.js, app/functions/hmrc/hmrcItsaCisDeductionsPost.js, app/functions/hmrc/hmrcItsaCisDeductionsPut.js, app/functions/hmrc/hmrcItsaCisDeductionsDelete.js, app/services/itsaAddOnRequest.js, app/http-simulator/routes/itsa-cis-deductions.js, web/public/hmrc/itsa/cisDeductions.html, web/public/lib/cis-from-book.js, behaviour-tests/itsaCisDeductions.behaviour.test.js
// - **Keywords:** cis deductions, construction industry scheme, subcontractor, contractor deductions, income tax add-on
// - **Related:** HMRC-17
// @end-capability

// app/functions/hmrc/hmrcItsaCisDeductionsGet.js

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";

export const CIS_API_VERSION = "3.0";
const TABLE_ENV = "HMRC_ITSA_CIS_DEDUCTIONS_GET_ASYNC_REQUESTS_TABLE_NAME";
const SOURCES = ["all", "contractor", "customer"];

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/cis-deductions", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const source = (event.queryStringParameters || {}).source || "all";
  if (!SOURCES.includes(source)) errorMessages.push("Invalid source - must be all, contractor or customer");
  return { ...parameters, source };
}

export function getItsaCisDeductions(payload) {
  return callAddOnApi(payload, {
    method: "GET",
    path: `/individuals/deductions/cis/${payload.nino}/current-position/${payload.taxYear}/${payload.source}`,
    version: CIS_API_VERSION,
    event: "itsa-cis-deductions-queried",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: getItsaCisDeductions,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: getItsaCisDeductions });
