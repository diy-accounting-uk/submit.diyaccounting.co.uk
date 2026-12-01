// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionReliefsDelete.js
// Deletes the pension contributions a person claims relief on for a tax year at HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "DELETE",
    path: paths.pensionReliefs(params),
    acceptVersion: API_VERSIONS.reliefs,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-pension-reliefs-deleted", summary: "ITSA pension reliefs deleted" });
  return { hmrcResponse, hmrcResponseBody, data: { statusCode: 204 } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaPensionReliefsDelete.js",
  method: "delete",
  route: "/api/v1/hmrc/itsa/pension-reliefs",
  asyncTableEnvName: "HMRC_ITSA_PENSION_RELIEFS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax pension reliefs delete",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
