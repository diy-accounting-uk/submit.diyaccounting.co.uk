// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionReliefsPut.js
// Creates or amends the pension contributions a person claims relief on for a tax year with HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  buildPensionReliefsBody,
  paths,
  recordReliefsReceipt,
  RELIEFS_ACTIVITY_ID,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const body = buildPensionReliefsBody({ ...fields, taxYear }, errorMessages);
  return { nino, taxYear, body };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "PUT",
    path: paths.pensionReliefs(params),
    body: params.body,
    acceptVersion: API_VERSIONS.reliefs,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  const receiptId = await recordReliefsReceipt({
    requestContext,
    receiptKind: "itsa-pension-reliefs",
    taxYear: params.taxYear,
    receipt: params.body,
    hmrcResponse,
    event: "itsa-pension-reliefs-filed",
    summary: "ITSA pension reliefs filed",
  });
  return { hmrcResponse, hmrcResponseBody, data: { ...(hmrcResponseBody || {}), receiptId } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaPensionReliefsPut.js",
  method: "put",
  route: "/api/v1/hmrc/itsa/pension-reliefs",
  asyncTableEnvName: "HMRC_ITSA_PENSION_RELIEFS_PUT_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax pension reliefs save",
  activityId: RELIEFS_ACTIVITY_ID,
  writesReceipt: true,
  validateParams,
  call,
});
