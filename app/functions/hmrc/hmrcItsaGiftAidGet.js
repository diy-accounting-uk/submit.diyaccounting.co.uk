// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaGiftAidGet.js
// Retrieves a person's Gift Aid payments and gifts to charity for a tax year from HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import { API_VERSIONS, paths, publishReliefsActivity, RELIEFS_ACTIVITY_ID, validateNinoAndTaxYear } from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  return { nino, taxYear };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "GET",
    path: paths.giftAid(params),
    acceptVersion: API_VERSIONS.reliefs,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  await publishReliefsActivity({ requestContext, event: "itsa-gift-aid-queried", summary: "ITSA Gift Aid queried" });
  return { hmrcResponse, hmrcResponseBody, data: hmrcResponseBody || {} };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaGiftAidGet.js",
  method: "get",
  route: "/api/v1/hmrc/itsa/gift-aid",
  asyncTableEnvName: "HMRC_ITSA_GIFT_AID_GET_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax Gift Aid retrieve",
  activityId: RELIEFS_ACTIVITY_ID,
  validateParams,
  call,
});
