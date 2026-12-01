// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaSavingsAccountsPost.js
// Adds a UK savings account, which HMRC answers with its savingsAccountId.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";
import { ACCOUNT_NAME, SAVINGS_API_VERSION } from "./hmrcItsaSavingsAccountsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/savings-accounts", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages, { taxYear: false });
  const accountName = String(parameters.body.accountName ?? "").trim();
  if (!ACCOUNT_NAME.test(accountName)) errorMessages.push("accountName must be 1 to 32 letters, numbers, spaces and & ' ( ) * , - . / @ £");
  return { ...parameters, body: undefined, accountName };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_SAVINGS_ACCOUNTS_POST_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "POST",
    path: `/individuals/savings-income/uk-accounts/${payload.nino}`,
    version: SAVINGS_API_VERSION,
    body: { accountName: payload.accountName },
    event: "itsa-savings-account-added",
    receiptKind: "itsa-savings",
  }),
});
