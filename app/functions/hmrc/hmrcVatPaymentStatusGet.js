// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcVatPaymentStatusGet.js
// How a VAT payment the customer started on HMRC's pages stands; paymentStatusHandler serves the
// Self Assessment route too. The journey is read by its key,
// the customer's hashed sub and HMRC's clientJourneyId, so a customer reads only the journeys they
// started; HMRC is asked under the account the journey was started with, and its answer is kept.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  http404NotFoundResponse,
  http502BadGatewayResponse,
  buildValidationError,
  getHeader,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { http403ForbiddenFromBundleEnforcement, HmrcFraudPreventionHeadersMissingError } from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { paymentStatus } from "../../services/hmrcPaymentClient.js";
import { getVatPaymentJourney, recordVatPaymentStatus } from "../../data/dynamoDbVatPaymentJourneyRepository.js";
import { VAT_PAYMENT_ACTIVITY, amountBand, missingHeadersResponse } from "./hmrcVatPaymentStartPost.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcVatPaymentStatusGet.js" });

const JOURNEY_ID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/vat/payment/:clientJourneyId", ingestHandler);
}
/* v8 ignore stop */

/**
 * The status route of one tax regime's payments: the activity it needs, the regime of the journeys
 * it reads, and the words of its answers and events.
 * @param {{activityId: string, taxRegime: "Vat"|"SelfAssessment", eventName: string, noun: string}} regime
 * @returns {(event: object) => Promise<object>}
 */
export function paymentStatusHandler({ activityId, taxRegime, eventName, noun }) {
  return async function ingestHandler(event) {
    await initializeSalt();
    await detectVendorPublicIp();
    validateEnv(["HMRC_BASE_URI", "HMRC_SANDBOX_BASE_URI", "BUNDLE_DYNAMODB_TABLE_NAME", "VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME"]);
    const { request } = extractRequest(event);

    let userSub;
    let bundleIds;
    try {
      ({ userSub, bundleIds } = await enforceBundles(event, { activityId }));
    } catch (error) {
      return http403ForbiddenFromBundleEnforcement(error, request);
    }

    const clientJourneyId = event.pathParameters?.clientJourneyId;
    if (!JOURNEY_ID.test(clientJourneyId ?? "")) return buildValidationError(request, ["clientJourneyId must be HMRC's journey id"]);

    const journey = await getVatPaymentJourney(userSub, clientJourneyId, taxRegime);
    if (!journey) return http404NotFoundResponse({ request, message: `No ${noun} you started has this id` });

    const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
    if (govClientErrorMessages?.length > 0) return buildValidationError(request, govClientErrorMessages);

    let status;
    try {
      const testScenario = event.queryStringParameters?.["Gov-Test-Scenario"] || getHeader(event.headers, "Gov-Test-Scenario") || undefined;
      status = await paymentStatus(clientJourneyId, { hmrcAccount: journey.hmrcAccount, govClientHeaders, testScenario });
    } catch (error) {
      if (error instanceof HmrcFraudPreventionHeadersMissingError) return missingHeadersResponse(request, error, govClientHeaders);
      logger.error({ message: "HMRC payment status failed", error: error.message, status: error.status });
      return http502BadGatewayResponse({ request, message: "HMRC could not say how the payment stands", error: { status: error.status } });
    }
    if (!status) return http404NotFoundResponse({ request, message: "HMRC has no record of this payment" });

    await recordVatPaymentStatus(journey, status.paymentStatus);
    // A page polls the status, so only a change of status is an event.
    if (status.paymentStatus === journey.lastStatus) return http200OkResponse({ request, data: { clientJourneyId, ...status } });
    await publishActivityEvent({
      event: eventName,
      summary: `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${status.paymentStatus}`,
      userSub,
      detail: { paymentStatus: status.paymentStatus, amountBand: amountBand(status.amountInPence ?? journey.amountInPence) },
    });
    return http200OkResponse({ request, data: { clientJourneyId, ...status } });
  };
}

export const ingestHandler = paymentStatusHandler({
  activityId: VAT_PAYMENT_ACTIVITY,
  taxRegime: "Vat",
  eventName: "hmrc-vat-payment-status",
  noun: "VAT payment",
});
