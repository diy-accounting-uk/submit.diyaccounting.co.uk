// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsGet.js
// Lists the state benefits HMRC holds and the person added for a tax year.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "GET",
    path: paths.stateBenefits(params),
    acceptVersion: API_VERSIONS.stateBenefits,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-state-benefits-queried", summary: "ITSA state benefits queried" });
  return { hmrcResponse, hmrcResponseBody, data: hmrcResponseBody || {} };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaStateBenefitsGet.js",
  method: "get",
  route: "/api/v1/hmrc/itsa/state-benefits",
  asyncTableEnvName: "HMRC_ITSA_STATE_BENEFITS_GET_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax state benefits list",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
