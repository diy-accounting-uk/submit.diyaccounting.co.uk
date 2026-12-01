// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaChildBenefitChargeGet.js
// Retrieves a person's High Income Child Benefit Charge submission for a tax year from HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "GET",
    path: paths.childBenefitCharge(params),
    acceptVersion: API_VERSIONS.charges,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({
    requestContext,
    event: "itsa-child-benefit-charge-queried",
    summary: "ITSA Child Benefit charge queried",
  });
  return { hmrcResponse, hmrcResponseBody, data: hmrcResponseBody || {} };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaChildBenefitChargeGet.js",
  method: "get",
  route: "/api/v1/hmrc/itsa/child-benefit-charge",
  asyncTableEnvName: "HMRC_ITSA_CHILD_BENEFIT_CHARGE_GET_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax Child Benefit charge retrieve",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
