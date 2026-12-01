// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaGiftAidPut.js
// Creates or amends a person's Gift Aid payments and gifts to charity for a tax year with HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  buildGiftAidBody,
  paths,
  recordReliefsReceipt,
  RELIEFS_ACTIVITY_ID,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const body = buildGiftAidBody({ ...fields, taxYear }, errorMessages);
  return { nino, taxYear, body };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "PUT",
    path: paths.giftAid(params),
    body: params.body,
    acceptVersion: API_VERSIONS.reliefs,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  const receiptId = await recordReliefsReceipt({
    requestContext,
    receiptKind: "itsa-gift-aid",
    taxYear: params.taxYear,
    receipt: params.body,
    hmrcResponse,
    event: "itsa-gift-aid-filed",
    summary: "ITSA Gift Aid filed",
  });
  return { hmrcResponse, hmrcResponseBody, data: { ...(hmrcResponseBody || {}), receiptId } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaGiftAidPut.js",
  method: "put",
  route: "/api/v1/hmrc/itsa/gift-aid",
  asyncTableEnvName: "HMRC_ITSA_GIFT_AID_PUT_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax Gift Aid save",
  activityId: RELIEFS_ACTIVITY_ID,
  writesReceipt: true,
  validateParams,
  call,
});
