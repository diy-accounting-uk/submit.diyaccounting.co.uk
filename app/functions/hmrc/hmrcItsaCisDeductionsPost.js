// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaCisDeductionsPost.js
// Adds the CIS deductions one contractor took off for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnIngestHandler, addOnParameters, addOnWorkerHandler, callAddOnApi } from "../../services/itsaAddOnRequest.js";
import { CIS_API_VERSION } from "./hmrcItsaCisDeductionsGet.js";

const TABLE_ENV = "HMRC_ITSA_CIS_DEDUCTIONS_POST_ASYNC_REQUESTS_TABLE_NAME";
// HMRC's CIS Deductions API checks [0-9]{3}/[^ ]{0,9}; at least one character follows the slash.
const EMPLOYER_REFERENCE = /^\d{3}\/[^ ]{1,9}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_FIELDS = ["deductionFromDate", "deductionToDate", "deductionAmount", "costOfMaterials", "grossAmountPaid"];

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/cis-deductions", ingestHandler);
}
/* v8 ignore stop */

/**
 * The deduction months a body sends HMRC: the dates and the amounts, rounded to pence, and no
 * field the person left empty (HMRC refuses a null).
 * @param {unknown} periodData
 * @param {string[]} errorMessages
 * @returns {object[]}
 */
export function cisPeriodData(periodData, errorMessages) {
  if (!Array.isArray(periodData) || periodData.length === 0) {
    errorMessages.push("Missing periodData - at least one month of deductions");
    return [];
  }
  return periodData.map((period, index) => {
    if (!ISO_DATE.test(period?.deductionFromDate ?? "")) errorMessages.push(`periodData[${index}].deductionFromDate must be YYYY-MM-DD`);
    if (!ISO_DATE.test(period?.deductionToDate ?? "")) errorMessages.push(`periodData[${index}].deductionToDate must be YYYY-MM-DD`);
    if (typeof period?.deductionAmount !== "number") errorMessages.push(`periodData[${index}].deductionAmount must be a number`);
    return Object.fromEntries(
      PERIOD_FIELDS.filter((field) => period?.[field] !== undefined && period?.[field] !== null && period?.[field] !== "").map((field) => [
        field,
        typeof period[field] === "number" ? Math.round(period[field] * 100) / 100 : period[field],
      ]),
    );
  });
}

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const { contractorName, employerRef, periodData } = parameters.body;
  if (typeof contractorName !== "string" || contractorName.trim() === "") errorMessages.push("Missing contractorName");
  if (!EMPLOYER_REFERENCE.test(employerRef ?? ""))
    errorMessages.push("employerRef must be three digits, a slash and up to nine more characters with no space, e.g. 123/AB56797");
  // HMRC takes the whole tax year's dates; they come from the tax year, so the record and HMRC agree.
  const start = parseInt(String(parameters.taxYear ?? "").slice(0, 4), 10);
  const cisDeductions = {
    fromDate: `${start}-04-06`,
    toDate: `${start + 1}-04-05`,
    contractorName: contractorName?.trim(),
    employerRef,
    periodData: cisPeriodData(periodData, errorMessages),
  };
  return { ...parameters, body: undefined, cisDeductions };
}

export function postItsaCisDeductions(payload) {
  return callAddOnApi(payload, {
    method: "POST",
    path: `/individuals/deductions/cis/${payload.nino}/amendments`,
    version: CIS_API_VERSION,
    body: payload.cisDeductions,
    event: "itsa-cis-deductions-created",
    receiptKind: "itsa-cis-deductions",
  });
}

export const ingestHandler = addOnIngestHandler({
  tableEnv: TABLE_ENV,
  extractParameters: extractAndValidateParameters,
  send: postItsaCisDeductions,
});
export const workerHandler = addOnWorkerHandler({ tableEnv: TABLE_ENV, send: postItsaCisDeductions });
