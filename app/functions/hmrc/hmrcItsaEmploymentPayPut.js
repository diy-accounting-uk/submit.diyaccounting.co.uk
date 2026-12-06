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

// HMRC's financial details take offPayrollWorker from 2023-24, and refuse it before.
const FIRST_OFF_PAYROLL_TAX_YEAR = "2023-24";

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { employmentId } = parameters.body;
  if (!EMPLOYMENT_ID.test(employmentId ?? "")) errorMessages.push("Missing or invalid employmentId");
  const taxablePayToDate = moneyField(parameters.body.taxablePayToDate, "taxablePayToDate", errorMessages);
  // A refund through the payroll leaves the tax to date below nothing.
  const totalTaxToDate = moneyField(parameters.body.totalTaxToDate, "totalTaxToDate", errorMessages, { negative: true });
  if (taxablePayToDate === null) errorMessages.push("Enter taxablePayToDate");
  if (totalTaxToDate === null) errorMessages.push("Enter totalTaxToDate");
  const { offPayrollWorker } = parameters.body;
  const asksOffPayroll = Boolean(parameters.taxYear) && parameters.taxYear >= FIRST_OFF_PAYROLL_TAX_YEAR;
  if (asksOffPayroll && typeof offPayrollWorker !== "boolean") {
    errorMessages.push(`offPayrollWorker must be true or false from ${FIRST_OFF_PAYROLL_TAX_YEAR}`);
  }
  if (!asksOffPayroll && offPayrollWorker !== undefined && offPayrollWorker !== null) {
    errorMessages.push(`offPayrollWorker is not part of the financial details before ${FIRST_OFF_PAYROLL_TAX_YEAR}`);
  }
  const employment = { pay: { taxablePayToDate, totalTaxToDate }, ...(asksOffPayroll ? { offPayrollWorker } : {}) };
  return { ...parameters, body: undefined, employmentId, employment };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENT_PAY_PUT_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "PUT",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}/${payload.employmentId}/financial-details`,
    version: EMPLOYMENTS_API_VERSION,
    body: { employment: payload.employment },
    event: "itsa-employment-pay-saved",
    receiptKind: "itsa-employments",
    suspendTemporalValidations: payload.suspendTemporalValidations,
  }),
});
