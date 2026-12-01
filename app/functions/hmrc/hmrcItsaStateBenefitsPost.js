// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitsPost.js
// Adds a state benefit, its type and dates, for a tax year with HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  buildStateBenefitBody,
  paths,
  recordReliefsReceipt,
  RELIEFS_ACTIVITY_ID,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const body = buildStateBenefitBody({ ...fields, taxYear }, errorMessages);
  return { nino, taxYear, body };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "POST",
    path: paths.stateBenefits(params),
    body: params.body,
    acceptVersion: API_VERSIONS.stateBenefits,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  const receiptId = await recordReliefsReceipt({
    requestContext,
    receiptKind: "itsa-state-benefits",
    taxYear: params.taxYear,
    receipt: params.body,
    hmrcResponse,
    event: "itsa-state-benefits-filed",
    summary: "ITSA state benefit filed",
  });
  return { hmrcResponse, hmrcResponseBody, data: { ...(hmrcResponseBody || {}), receiptId } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaStateBenefitsPost.js",
  method: "post",
  route: "/api/v1/hmrc/itsa/state-benefits",
  asyncTableEnvName: "HMRC_ITSA_STATE_BENEFITS_POST_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax state benefit add",
  activityId: RELIEFS_ACTIVITY_ID,
  writesReceipt: true,
  validateParams,
  call,
});
