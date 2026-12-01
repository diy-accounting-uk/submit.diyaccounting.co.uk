// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcVatPaymentStartPost.js
// Starts a VAT payment on HMRC's pages for a VAT registration number and an amount, and keeps the
// journey for the customer who started it. HMRC's Initiate payment API is application-restricted,
// so the route needs the Submit sign-in and the vat-payment activity and no customer HMRC token:
// GOV.UK takes a VAT payment for any VRN without a sign-in, so a check of the VRN protects no one.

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
import {
  http403ForbiddenFromBundleEnforcement,
  HmrcFraudPreventionHeadersMissingError,
  missingFraudPreventionHeaders,
} from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidVrn } from "../../lib/hmrcValidation.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { startPayment, HmrcPaymentRequestError } from "../../services/hmrcPaymentClient.js";
import { putVatPaymentJourney } from "../../data/dynamoDbVatPaymentJourneyRepository.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcVatPaymentStartPost.js" });

export const VAT_PAYMENT_ACTIVITY = "vat-payment";

// The pages HMRC's pages may send the customer back to, in English or in Welsh.
export const VAT_PAYMENT_BACK_PATHS = ["hmrc/receipt/receipts.html", "hmrc/vat/vatLiabilities.html", "hmrc/vat/vatPayments.html"];

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/vat/payment", ingestHandler);
}
/* v8 ignore stop */

/** The pounds band an amount falls in, so an event names no exact sum. */
export function amountBand(amountInPence) {
  const pounds = amountInPence / 100;
  if (pounds === 0) return "customer-enters";
  if (pounds < 100) return "under-100";
  if (pounds < 1000) return "100-999";
  if (pounds < 10000) return "1000-9999";
  return "10000-and-over";
}

function isBackPath(backPath) {
  const path = typeof backPath === "string" && backPath.startsWith("cy/") ? backPath.slice("cy/".length) : backPath;
  return VAT_PAYMENT_BACK_PATHS.includes(path);
}

// The fraud prevention headers alone: a test scenario goes to HMRC only through the client, which
// sends it for a synthetic account only.
export function withoutTestScenario(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => name.toLowerCase() !== "gov-test-scenario"));
}

/**
 * The 400 for a request whose fraud prevention headers HMRC requires are missing: nothing reached
 * HMRC, so the request is at fault and names the headers it lacks.
 * @param {URL} request
 * @param {HmrcFraudPreventionHeadersMissingError} error
 * @param {object} govClientHeaders - the headers the request would have sent
 */
export function missingHeadersResponse(request, error, govClientHeaders) {
  const { missing } = missingFraudPreventionHeaders(govClientHeaders);
  return http400BadRequestResponse({
    request,
    message: `${error.message} Missing: ${missing.join(", ")}`,
    error: { missingHeaders: missing },
  });
}

/**
 * The request's VRN, amount, back path and HMRC account, with a message for each that is wrong.
 * @param {object} event
 * @param {string[]} errorMessages
 */
export function extractAndValidateParameters(event, errorMessages) {
  const body = parseRequestBody(event);
  if (!body) {
    errorMessages.push("The request body is not JSON");
    return {};
  }
  const { vrn, amountInPence, backPath } = body;
  if (!vrn) errorMessages.push("Missing VAT registration number");
  else if (!isValidVrn(String(vrn))) errorMessages.push("Invalid VAT registration number format - must be 9 digits");
  if (!Number.isSafeInteger(amountInPence) || amountInPence < 0)
    errorMessages.push("amountInPence must be a whole number of pence, 0 or more");
  if (!isBackPath(backPath)) errorMessages.push(`backPath must be one of ${VAT_PAYMENT_BACK_PATHS.join(", ")}, with or without cy/`);
  const hmrcAccount = (getHeader(event.headers, "hmrcAccount") || "").toLowerCase();
  if (hmrcAccount && hmrcAccount !== "synthetic" && hmrcAccount !== "live") {
    errorMessages.push("Invalid hmrcAccount header. Must be either 'synthetic' or 'live' if provided.");
  }
  const testScenario = event.queryStringParameters?.["Gov-Test-Scenario"] || getHeader(event.headers, "Gov-Test-Scenario") || undefined;
  return { vrn: String(vrn), amountInPence, backPath, hmrcAccount, testScenario };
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
    ({ userSub, bundleIds } = await enforceBundles(event, { activityId: VAT_PAYMENT_ACTIVITY }));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
  const errorMessages = [...(govClientErrorMessages || [])];
  const { vrn, amountInPence, backPath, hmrcAccount, testScenario } = extractAndValidateParameters(event, errorMessages);
  if (errorMessages.length > 0) return buildValidationError(request, errorMessages);

  const backURL = new URL(backPath, `${process.env.DIY_SUBMIT_BASE_URL.replace(/\/?$/, "/")}`).toString();
  let started;
  try {
    started = await startPayment({
      taxRegime: "Vat",
      reference: vrn,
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
      taxRegime: "Vat",
      reference: vrn,
      amountInPence,
      hmrcAccount,
    });
  } catch (error) {
    logger.error({
      message: "VAT payment journey not stored; its status cannot be read",
      clientJourneyId: started.clientJourneyId,
      error: error.message,
    });
  }
  await publishActivityEvent({
    event: "hmrc-vat-payment-started",
    summary: "VAT payment started on HMRC's pages",
    userSub,
    detail: { amountBand: amountBand(amountInPence), hmrcAccount: hmrcAccount || "live" },
  });
  return http201CreatedResponse({ request, data: { redirectURL: started.redirectURL, clientJourneyId: started.clientJourneyId } });
}
