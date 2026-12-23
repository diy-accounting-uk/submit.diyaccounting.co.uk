// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaEmploymentsPost.js
// Adds a custom employment, one HMRC has no employer return for.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute, presentFields } from "../../services/itsaAddOnRequest.js";
import { EMPLOYMENTS_API_VERSION } from "./hmrcItsaEmploymentsGet.js";

const EMPLOYER_REF = /^\d{3}\/[^ ].{0,9}$/;
const PAYROLL_ID = /^[A-Za-z0-9 .,\-()/=!"%&*;<>'+:?#]{0,38}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/employments", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { employerRef, employerName, startDate, cessationDate, payrollId, occupationalPension } = parameters.body;
  if (typeof employerName !== "string" || !/^.{1,74}$/.test(employerName.trim()))
    errorMessages.push("employerName must be 1 to 74 characters");
  if (employerRef && !EMPLOYER_REF.test(employerRef))
    errorMessages.push("employerRef must be three numbers, a slash and up to ten characters that do not start with a space");
  if (!ISO_DATE.test(startDate ?? "")) errorMessages.push("startDate must be a date, YYYY-MM-DD");
  if (cessationDate && !ISO_DATE.test(cessationDate)) errorMessages.push("cessationDate must be a date, YYYY-MM-DD");
  if (payrollId && !PAYROLL_ID.test(payrollId))
    errorMessages.push("payrollId must be up to 38 letters, numbers, spaces and . , - ( ) / = ! \" % & * ; < > ' + : ? #");
  if (typeof occupationalPension !== "boolean") errorMessages.push("occupationalPension must be true or false");
  const employment = presentFields({
    employerRef: employerRef || null,
    employerName: typeof employerName === "string" ? employerName.trim() : employerName,
    startDate,
    cessationDate: cessationDate || null,
    payrollId: payrollId || null,
    occupationalPension,
  });
  return { ...parameters, body: undefined, employment };
}

const normalisedName = (name) =>
  String(name ?? "")
    .trim()
    .toLowerCase();

// HMRC's list names the employer of each custom employment, and neither its dates nor when it was added.
function mayHold({ customEmployments = [] }, { employerName }) {
  return customEmployments.some((held) => normalisedName(held.employerName) === normalisedName(employerName));
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_EMPLOYMENTS_POST_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "POST",
    path: `/individuals/employments-income/${payload.nino}/${payload.taxYear}`,
    version: EMPLOYMENTS_API_VERSION,
    body: payload.employment,
    mayHold: (held) => mayHold(held, payload.employment),
    event: "itsa-employment-added",
    receiptKind: "itsa-employments",
    suspendTemporalValidations: payload.suspendTemporalValidations,
  }),
});
