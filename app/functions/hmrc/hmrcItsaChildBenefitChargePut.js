// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaChildBenefitChargePut.js
// Creates or amends a person's High Income Child Benefit Charge submission for a tax year with HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  buildChildBenefitChargeBody,
  paths,
  recordReliefsReceipt,
  RELIEFS_ACTIVITY_ID,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const body = buildChildBenefitChargeBody({ ...fields, taxYear }, errorMessages);
  return { nino, taxYear, body };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "PUT",
    path: paths.childBenefitCharge(params),
    body: params.body,
    acceptVersion: API_VERSIONS.charges,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  const receiptId = await recordReliefsReceipt({
    requestContext,
    receiptKind: "itsa-child-benefit-charge",
    taxYear: params.taxYear,
    receipt: params.body,
    hmrcResponse,
    event: "itsa-child-benefit-charge-filed",
    summary: "ITSA Child Benefit charge filed",
  });
  return { hmrcResponse, hmrcResponseBody, data: { ...(hmrcResponseBody || {}), receiptId } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaChildBenefitChargePut.js",
  method: "put",
  route: "/api/v1/hmrc/itsa/child-benefit-charge",
  asyncTableEnvName: "HMRC_ITSA_CHILD_BENEFIT_CHARGE_PUT_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax Child Benefit charge save",
  activityId: RELIEFS_ACTIVITY_ID,
  writesReceipt: true,
  validateParams,
  call,
});
