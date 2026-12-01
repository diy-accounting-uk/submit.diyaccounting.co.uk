// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaEmploymentPayPut.js
// Creates or replaces one employment's pay and tax taken off for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute, moneyField } from "../../services/itsaAddOnRequest.js";
import { EMPLOYMENT_ID, EMPLOYMENTS_API_VERSION } from "./hmrcItsaEmploymentsGet.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/employment-pay", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { employmentId } = parameters.body;
  if (!EMPLOYMENT_ID.test(employmentId ?? "")) errorMessages.push("Missing or invalid employmentId");
  const taxablePayToDate = moneyField(parameters.body.taxablePayToDate, "taxablePayToDate", errorMessages);
  // A refund through the payroll leaves the tax to date below nothing.
  const totalTaxToDate = moneyField(parameters.body.totalTaxToDate, "totalTaxToDate", errorMessages, { negative: true });
  if (taxablePayToDate === null) errorMessages.push("Enter taxablePayToDate");
  if (totalTaxToDate === null) errorMessages.push("Enter totalTaxToDate");
  return { ...parameters, body: undefined, employmentId, pay: { taxablePayToDate, totalTaxToDate } };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENT_PAY_PUT_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "PUT",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}/${payload.employmentId}/financial-details`,
    version: EMPLOYMENTS_API_VERSION,
    body: { employment: { pay: payload.pay } },
    event: "itsa-employment-pay-saved",
    receiptKind: "itsa-employments",
  }),
});
