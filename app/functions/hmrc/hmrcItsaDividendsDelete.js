// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaDividendsDelete.js
// Deletes the UK dividends summary for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { DIVIDENDS_API_VERSION } from "./hmrcItsaDividendsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "delete", "/api/v1/hmrc/itsa/dividends", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  return addOnParameters(event, errorMessages);
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_DIVIDENDS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "DELETE",
    path: `/individuals/dividends-income/uk/${payload.nino}/${payload.taxYear}`,
    version: DIVIDENDS_API_VERSION,
    event: "itsa-dividends-deleted",
    receiptKind: "itsa-dividends",
  }),
});
