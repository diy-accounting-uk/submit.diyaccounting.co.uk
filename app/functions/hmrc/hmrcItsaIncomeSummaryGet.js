// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaIncomeSummaryGet.js
// Retrieves a business's Business Income Source Summary for a tax year from HMRC: the year-to-date
// income, expenses and resulting profit or loss.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  INCOME_SUMMARY_ACTIVITY_ID,
  paths,
  publishReliefsActivity,
  validateBusiness,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const { typeOfBusiness, businessId } = validateBusiness(fields, errorMessages);
  return { nino, taxYear, typeOfBusiness, businessId };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "GET",
    path: paths.incomeSummary(params),
    acceptVersion: API_VERSIONS.incomeSummary,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-income-summary-queried", summary: "ITSA income summary queried" });
  return { hmrcResponse, hmrcResponseBody, data: hmrcResponseBody || {} };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaIncomeSummaryGet.js",
  method: "get",
  route: "/api/v1/hmrc/itsa/income-summary",
  asyncTableEnvName: "HMRC_ITSA_INCOME_SUMMARY_GET_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax income summary retrieve",
  activityId: INCOME_SUMMARY_ACTIVITY_ID,
  validateParams,
  call,
});
