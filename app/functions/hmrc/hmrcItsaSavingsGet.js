// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaSavingsGet.js
// The interest one UK savings account paid in a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { SAVINGS_API_VERSION } from "./hmrcItsaSavingsAccountsGet.js";

export const SAVINGS_ID = /^[A-Za-z0-9]{15}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/savings", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { savingsId } = event.queryStringParameters || {};
  if (!SAVINGS_ID.test(savingsId ?? "")) errorMessages.push("Missing or invalid savingsId");
  return { ...parameters, savingsId };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_SAVINGS_GET_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "GET",
    path: `/individuals/savings-income/uk-accounts/${payload.nino}/${payload.taxYear}/${payload.savingsId}`,
    version: SAVINGS_API_VERSION,
    event: "itsa-savings-queried",
  }),
});
