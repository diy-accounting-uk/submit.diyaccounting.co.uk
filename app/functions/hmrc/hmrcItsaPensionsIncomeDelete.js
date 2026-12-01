// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionsIncomeDelete.js
// Deletes the foreign pensions and overseas pension contributions for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { PENSIONS_API_VERSION } from "./hmrcItsaPensionsIncomeGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "delete", "/api/v1/hmrc/itsa/pensions-income", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  return addOnParameters(event, errorMessages);
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_PENSIONS_INCOME_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "DELETE",
    path: `/individuals/pensions-income/${payload.nino}/${payload.taxYear}`,
    version: PENSIONS_API_VERSION,
    event: "itsa-pensions-income-deleted",
    receiptKind: "itsa-pensions-income",
  }),
});
