// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsDelete.js
// Deletes a state benefit the person added for a tax year at HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  paths,
  publishReliefsActivity,
  RELIEFS_ACTIVITY_ID,
  validateBenefitId,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const benefitId = validateBenefitId(fields, errorMessages);
  return { nino, taxYear, benefitId };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "DELETE",
    path: paths.stateBenefit(params),
    acceptVersion: API_VERSIONS.stateBenefits,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-state-benefits-deleted", summary: "ITSA state benefit deleted" });
  return { hmrcResponse, hmrcResponseBody, data: { statusCode: 204 } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaStateBenefitsDelete.js",
  method: "delete",
  route: "/api/v1/hmrc/itsa/state-benefits",
  asyncTableEnvName: "HMRC_ITSA_STATE_BENEFITS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax state benefit delete",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
