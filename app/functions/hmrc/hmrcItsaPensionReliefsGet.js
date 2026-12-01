// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionReliefsGet.js
// Retrieves the pension contributions a person claims relief on for a tax year from HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "GET",
    path: paths.pensionReliefs(params),
    acceptVersion: API_VERSIONS.reliefs,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-pension-reliefs-queried", summary: "ITSA pension reliefs queried" });
  return { hmrcResponse, hmrcResponseBody, data: hmrcResponseBody || {} };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaPensionReliefsGet.js",
  method: "get",
  route: "/api/v1/hmrc/itsa/pension-reliefs",
  asyncTableEnvName: "HMRC_ITSA_PENSION_RELIEFS_GET_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax pension reliefs retrieve",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
