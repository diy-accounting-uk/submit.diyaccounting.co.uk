// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaDividendsPut.js
// Creates or replaces the UK dividends summary for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute, moneyField, presentFields } from "../../services/itsaAddOnRequest.js";
import { DIVIDENDS_API_VERSION } from "./hmrcItsaDividendsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/dividends", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const dividends = presentFields({
    ukDividends: moneyField(parameters.body.ukDividends, "ukDividends", errorMessages),
    otherUkDividends: moneyField(parameters.body.otherUkDividends, "otherUkDividends", errorMessages),
  });
  if (Object.keys(dividends).length === 0) errorMessages.push("Enter ukDividends or otherUkDividends");
  return { ...parameters, body: undefined, dividends };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_DIVIDENDS_PUT_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "PUT",
    path: `/individuals/dividends-income/uk/${payload.nino}/${payload.taxYear}`,
    version: DIVIDENDS_API_VERSION,
    body: payload.dividends,
    event: "itsa-dividends-saved",
    receiptKind: "itsa-dividends",
  }),
});
