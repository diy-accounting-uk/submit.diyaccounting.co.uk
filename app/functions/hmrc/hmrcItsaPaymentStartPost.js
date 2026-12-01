// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPaymentStartPost.js
// Starts a Self Assessment payment on HMRC's pages for a UTR and an amount, and keeps the journey
// for the customer who started it. HMRC's Initiate payment API is application-restricted, so the
// route needs the Submit sign-in and the itsa-payment activity and no customer HMRC token: GOV.UK
// takes a Self Assessment payment for any UTR without a sign-in, and HMRC links no NINO to a UTR in
// any read Submit makes, so the panel shows the UTR for the customer to confirm.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  http201CreatedResponse,
  http400BadRequestResponse,
  http502BadGatewayResponse,
  buildValidationError,
  getHeader,
  parseRequestBody,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { http403ForbiddenFromBundleEnforcement, HmrcFraudPreventionHeadersMissingError } from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidUtr } from "../../lib/hmrcValidation.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { startPayment, HmrcPaymentRequestError } from "../../services/hmrcPaymentClient.js";
import { putVatPaymentJourney } from "../../data/dynamoDbVatPaymentJourneyRepository.js";
import { amountBand, missingHeadersResponse, withoutTestScenario } from "./hmrcVatPaymentStartPost.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcItsaPaymentStartPost.js" });

export const ITSA_PAYMENT_ACTIVITY = "itsa-payment";
export const SELF_ASSESSMENT = "SelfAssessment";

// The pages HMRC's pages may send the customer back to, in English or in Welsh.
export const ITSA_PAYMENT_BACK_PATHS = ["hmrc/itsa/account.html"];

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/itsa/payment", ingestHandler);
}
/* v8 ignore stop */

function isBackPath(backPath) {
  const path = typeof backPath === "string" && backPath.startsWith("cy/") ? backPath.slice("cy/".length) : backPath;
  return ITSA_PAYMENT_BACK_PATHS.includes(path);
}

/**
 * The request's UTR, amount, back path and HMRC account, with a message for each that is wrong.
 * @param {object} event
 * @param {string[]} errorMessages
 */
export function extractAndValidateParameters(event, errorMessages) {
  const body = parseRequestBody(event);
  if (!body) {
    errorMessages.push("The request body is not JSON");
    return {};
  }
  const { utr, amountInPence, backPath } = body;
  const reference = String(utr ?? "").replace(/\s+/g, "");
  if (!utr) errorMessages.push("Missing Unique Taxpayer Reference");
  else if (!isValidUtr(reference)) errorMessages.push("Invalid Unique Taxpayer Reference format - must be 10 digits");
  if (!Number.isSafeInteger(amountInPence) || amountInPence < 1)
    errorMessages.push("amountInPence must be a whole number of pence, more than 0");
  if (!isBackPath(backPath)) errorMessages.push(`backPath must be one of ${ITSA_PAYMENT_BACK_PATHS.join(", ")}, with or without cy/`);
  const hmrcAccount = (getHeader(event.headers, "hmrcAccount") || "").toLowerCase();
  if (hmrcAccount && hmrcAccount !== "synthetic" && hmrcAccount !== "live") {
    errorMessages.push("Invalid hmrcAccount header. Must be either 'synthetic' or 'live' if provided.");
  }
  const testScenario = event.queryStringParameters?.["Gov-Test-Scenario"] || getHeader(event.headers, "Gov-Test-Scenario") || undefined;
  return { utr: reference, amountInPence, backPath, hmrcAccount, testScenario };
}

export async function ingestHandler(event) {
  await initializeSalt();
  await detectVendorPublicIp();
  validateEnv([
    "DIY_SUBMIT_BASE_URL",
    "HMRC_BASE_URI",
    "HMRC_SANDBOX_BASE_URI",
    "BUNDLE_DYNAMODB_TABLE_NAME",
    "VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME",
  ]);
  const { request } = extractRequest(event);

  let userSub;
  let bundleIds;
  try {
    ({ userSub, bundleIds } = await enforceBundles(event, { activityId: ITSA_PAYMENT_ACTIVITY }));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
  const errorMessages = [...(govClientErrorMessages || [])];
  const { utr, amountInPence, backPath, hmrcAccount, testScenario } = extractAndValidateParameters(event, errorMessages);
  if (errorMessages.length > 0) return buildValidationError(request, errorMessages);

  const backURL = new URL(backPath, `${process.env.DIY_SUBMIT_BASE_URL.replace(/\/?$/, "/")}`).toString();
  let started;
  try {
    started = await startPayment({
      taxRegime: SELF_ASSESSMENT,
      reference: utr,
      amountInPence,
      backURL,
      hmrcAccount,
      govClientHeaders: withoutTestScenario(govClientHeaders),
      testScenario,
    });
  } catch (error) {
    if (error instanceof HmrcPaymentRequestError) {
      return http400BadRequestResponse({ request, message: error.message, error: { errors: error.errors } });
    }
    if (error instanceof HmrcFraudPreventionHeadersMissingError) {
      return missingHeadersResponse(request, error, withoutTestScenario(govClientHeaders));
    }
    logger.error({ message: "HMRC payment start failed", error: error.message, status: error.status });
    return http502BadGatewayResponse({ request, message: "HMRC could not start the payment", error: { status: error.status } });
  }

  // HMRC makes the journey id, so the journey can be kept only after HMRC has started it. A store
  // that fails still answers the redirect, so the customer can pay; the journey's status then has
  // no record to read, and the log says so.
  try {
    await putVatPaymentJourney(userSub, {
      clientJourneyId: started.clientJourneyId,
      taxRegime: SELF_ASSESSMENT,
      reference: utr,
      amountInPence,
      hmrcAccount,
    });
  } catch (error) {
    logger.error({
      message: "Self Assessment payment journey not stored; its status cannot be read",
      clientJourneyId: started.clientJourneyId,
      error: error.message,
    });
  }
  await publishActivityEvent({
    event: "hmrc-itsa-payment-started",
    summary: "Self Assessment payment started on HMRC's pages",
    userSub,
    detail: { amountBand: amountBand(amountInPence), hmrcAccount: hmrcAccount || "live" },
  });
  return http201CreatedResponse({ request, data: { redirectURL: started.redirectURL, clientJourneyId: started.clientJourneyId } });
}
