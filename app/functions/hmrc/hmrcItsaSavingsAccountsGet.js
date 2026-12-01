// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaSavingsAccountsGet.js
// The UK savings accounts a person has told HMRC about.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";

export const SAVINGS_API_VERSION = "2.0";
// HMRC's account name: 1 to 32 letters, numbers, spaces and & ' ( ) * , - . / @ £
export const ACCOUNT_NAME = /^[A-Za-z0-9 &'()*,\-./@£]{1,32}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/savings-accounts", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  return addOnParameters(event, errorMessages, { taxYear: false });
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_SAVINGS_ACCOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "GET",
    path: `/individuals/savings-income/uk-accounts/${payload.nino}`,
    version: SAVINGS_API_VERSION,
    event: "itsa-savings-accounts-queried",
  }),
});
