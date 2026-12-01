// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaSavingsPut.js
// Creates or replaces the interest one UK savings account paid in a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute, moneyField, presentFields } from "../../services/itsaAddOnRequest.js";
import { SAVINGS_API_VERSION } from "./hmrcItsaSavingsAccountsGet.js";
import { SAVINGS_ID } from "./hmrcItsaSavingsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/savings", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { savingsId } = parameters.body;
  if (!SAVINGS_ID.test(savingsId ?? "")) errorMessages.push("Missing or invalid savingsId");
  const interest = presentFields({
    taxedUkInterest: moneyField(parameters.body.taxedUkInterest, "taxedUkInterest", errorMessages),
    untaxedUkInterest: moneyField(parameters.body.untaxedUkInterest, "untaxedUkInterest", errorMessages),
  });
  if (Object.keys(interest).length === 0) errorMessages.push("Enter taxedUkInterest or untaxedUkInterest");
  return { ...parameters, body: undefined, savingsId, interest };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_SAVINGS_PUT_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "PUT",
    path: `/individuals/savings-income/uk-accounts/${payload.nino}/${payload.taxYear}/${payload.savingsId}`,
    version: SAVINGS_API_VERSION,
    body: payload.interest,
    event: "itsa-savings-saved",
    receiptKind: "itsa-savings",
  }),
});
