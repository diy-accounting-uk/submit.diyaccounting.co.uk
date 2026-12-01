// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaStateBenefitAmountsPut.js
// Sets the amount of a state benefit, and the tax paid on it, for a tax year with HMRC.

import { createItsaAddOnHandlers, callHmrcItsaAddOn } from "../../lib/hmrcItsaAddOnHandler.js";
import {
  API_VERSIONS,
  buildStateBenefitAmountsBody,
  paths,
  recordReliefsReceipt,
  RELIEFS_ACTIVITY_ID,
  validateBenefitId,
  validateNinoAndTaxYear,
} from "../../lib/hmrcItsaReliefsApi.js";

function validateParams(fields, errorMessages) {
  const { nino, taxYear } = validateNinoAndTaxYear(fields, errorMessages);
  const benefitId = validateBenefitId(fields, errorMessages);
  const body = buildStateBenefitAmountsBody({ ...fields, taxYear }, errorMessages);
  return { nino, taxYear, benefitId, body };
}

async function call(params, requestContext) {
  const { hmrcResponse, hmrcResponseBody } = await callHmrcItsaAddOn({
    method: "PUT",
    path: paths.stateBenefitAmounts(params),
    body: params.body,
    acceptVersion: API_VERSIONS.stateBenefits,
    context: requestContext,
  });
  if (!hmrcResponse.ok) return { hmrcResponse, hmrcResponseBody, data: null };
  const receiptId = await recordReliefsReceipt({
    requestContext,
    receiptKind: "itsa-state-benefits",
    taxYear: params.taxYear,
    receipt: { benefitId: params.benefitId, ...params.body },
    hmrcResponse,
    event: "itsa-state-benefit-amounts-filed",
    summary: "ITSA state benefit amounts filed",
  });
  return { hmrcResponse, hmrcResponseBody, data: { ...(hmrcResponseBody || {}), receiptId } };
}

export const { apiEndpoint, extractAndValidateParameters, ingestHandler, workerHandler } = createItsaAddOnHandlers({
  sourceName: "app/functions/hmrc/hmrcItsaStateBenefitAmountsPut.js",
  method: "put",
  route: "/api/v1/hmrc/itsa/state-benefit-amounts",
  asyncTableEnvName: "HMRC_ITSA_STATE_BENEFIT_AMOUNTS_PUT_ASYNC_REQUESTS_TABLE_NAME",
  operationName: "Income Tax state benefit amounts save",
  activityId: RELIEFS_ACTIVITY_ID,
  writesReceipt: true,
  validateParams,
  call,
});
