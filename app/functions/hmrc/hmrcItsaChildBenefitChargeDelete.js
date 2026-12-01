// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaChildBenefitChargeDelete.js
// Deletes a person's High Income Child Benefit Charge submission for a tax year at HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "DELETE",
    path: paths.childBenefitCharge(params),
    acceptVersion: API_VERSIONS.charges,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({
    requestContext,
    event: "itsa-child-benefit-charge-deleted",
    summary: "ITSA Child Benefit charge deleted",
  });
  return { hmrcResponse, hmrcResponseBody, data: { statusCode: 204 } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaChildBenefitChargeDelete.js",
  method: "delete",
  route: "/api/v1/hmrc/itsa/child-benefit-charge",
  asyncTableEnvName: "HMRC_ITSA_CHILD_BENEFIT_CHARGE_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax Child Benefit charge delete",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
