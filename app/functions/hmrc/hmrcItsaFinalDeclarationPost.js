// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-21 Submit the ITSA final declaration
// - **Use when:** a taxpayer is ready to crystallise their ITSA liability for a tax year.
// - **Does:** hmrcItsaFinalDeclarationPost.js's ingestHandler submits the taxpayer's final declaration to HMRC. finalDeclaration.html carries the legal declaration checkboxes and confirmation.
// - **Run:** `POST /api/v1/hmrc/itsa/final-declaration`
// - **Entry:** `app/functions/hmrc/hmrcItsaFinalDeclarationPost.js:ingestHandler`
// - **Files:** app/functions/hmrc/hmrcItsaFinalDeclarationPost.js, app/unit-tests/functions/hmrcItsaFinalDeclarationPost.test.js, app/unit-tests/functions/hmrcItsaFinalDeclarationPost.activity.test.js, web/public/hmrc/itsa/finalDeclaration.html, web/browser-tests/finalDeclaration.browser.test.js, behaviour-tests/itsaFinalDeclaration.behaviour.test.js
// - **Keywords:** final declaration, crystallisation, itsa liability, tax year, legal declaration
// - **Related:** HMRC-19, HMRC-20
// @end-capability

// app/functions/hmrc/hmrcItsaFinalDeclarationPost.js

import { createLogger, context } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  parseRequestBody,
  buildValidationError,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http500ServerErrorResponse,
  getHeader,
  serializeResponseHeaders,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { processSqsRecords } from "../../lib/sqsWorkerHelper.js";
import { buildHttpResponseFromLambdaResult, buildLambdaEventFromHttpRequest } from "../../lib/httpServerToLambdaAdaptor.js";
import {
  UnauthorizedTokenError,
  validateHmrcAccessToken,
  hmrcHttpPost,
  extractHmrcAccessTokenFromLambdaEvent,
  generateHmrcErrorResponseWithRetryAdvice,
  http400BadRequestFromHmrcResponse,
  http403ForbiddenFromBundleEnforcement,
  validateFraudPreventionHeaders,
  buildHmrcHeaders,
} from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidNino, isValidTaxYear } from "../../lib/hmrcValidation.js";
import * as asyncApiServices from "../../services/asyncApiServices.js";
import { getAsyncRequest } from "../../data/dynamoDbAsyncRequestRepository.js";
import { recordFiledReceipt } from "../../services/filedReceipt.js";
import { filedAnswer } from "../../services/filedAnswer.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { emitMetric } from "../../lib/emfMetrics.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcItsaFinalDeclarationPost.js" });

// The final declaration is a year-end filing: Resident SE and the bundles that include it, not the day pass.
const FINAL_DECLARATION_ACTIVITY_ID = "self-employed-final-declaration";

const MAX_WAIT_MS = 25000;
const DEFAULT_WAIT_MS = 0;

// Individual Calculations v8.0 - the API version this endpoint requires.
const HMRC_API_VERSION = "8.0";

// HMRC's calculationId is either an 8-digit id or a UUID - see the Individual Calculations 8.0 spec.
const CALCULATION_ID_DIGITS_PATTERN = /^\d{8}$/;
const CALCULATION_ID_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// The two calculationType values this path accepts. confirm-amendment only applies from
// 2025-26, a business rule HMRC enforces itself rather than a format check made here.
const CALCULATION_TYPES = ["final-declaration", "confirm-amendment"];

const BUSINESS_METRICS_NAMESPACE = "Submit/Business";

function emitSubmissionMetric(metricName, actor) {
  emitMetric({ namespace: BUSINESS_METRICS_NAMESPACE, metricName, dimensions: { Actor: actor } });
}

/**
 * Record a failed final declaration attempt: one business metric and one activity event.
 *
 * A failed filing is a customer-facing incident, so every meaningful failure path reports
 * itself the same way the success path does. The event carries the failure category and the
 * hashed sub only - no NINO, no calculation payload.
 *
 * @param {Object} params
 * @param {string} params.failure - Failure category
 * @param {string} params.summary - Human-readable summary for alerting
 * @param {string} [params.userSub]
 * @param {Object} [params.detail] - Additional non-identifying detail fields
 * @param {boolean} [params.emitMetric=true] - Whether to emit the failure metric
 */
async function recordSubmissionFailure({ failure, summary, userSub, detail = {}, emitMetric = true }) {
  const actor = resolveActorClass();
  if (emitMetric) emitSubmissionMetric("ItsaSubmissionFailure", actor);
  await publishActivityFailureEvent({
    event: "itsa-final-declaration-failed",
    summary,
    failure,
    userSub,
    actor,
    detail,
  });
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  app.post("/api/v1/hmrc/itsa/final-declaration", async (httpRequest, httpResponse) => {
    const lambdaEvent = buildLambdaEventFromHttpRequest(httpRequest);
    const lambdaResult = await ingestHandler(lambdaEvent);
    return buildHttpResponseFromLambdaResult(lambdaResult, httpResponse);
  });
  app.head("/api/v1/hmrc/itsa/final-declaration", async (httpRequest, httpResponse) => {
    httpResponse.status(200).send();
  });
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parsedBody = parseRequestBody(event);
  const { nino, taxYear, calculationId, calculationType, totalIncomeTaxAndNicsDue, runFraudPreventionHeaderValidation } = parsedBody || {};

  if (!nino) errorMessages.push("Missing nino parameter from body");
  if (nino && !isValidNino(nino)) errorMessages.push("Invalid nino format");

  if (!taxYear) errorMessages.push("Missing taxYear parameter from body");
  if (taxYear && !isValidTaxYear(taxYear)) errorMessages.push("Invalid taxYear format - must be YYYY-YY");

  if (!calculationId) errorMessages.push("Missing calculationId parameter from body");
  if (calculationId && !CALCULATION_ID_DIGITS_PATTERN.test(calculationId) && !CALCULATION_ID_UUID_PATTERN.test(calculationId))
    errorMessages.push("Invalid calculationId format");

  if (!calculationType) errorMessages.push("Missing calculationType parameter from body");
  if (calculationType && !CALCULATION_TYPES.includes(calculationType)) {
    errorMessages.push(`Invalid calculationType - must be one of ${CALCULATION_TYPES.join(", ")}`);
  }

  // totalIncomeTaxAndNicsDue is not sent to HMRC - the page sends it so the receipt records the
  // figure the customer confirmed, which is what the receipt exists to prove.
  if (totalIncomeTaxAndNicsDue === undefined || totalIncomeTaxAndNicsDue === null || totalIncomeTaxAndNicsDue === "") {
    errorMessages.push("Missing totalIncomeTaxAndNicsDue parameter from body");
  }

  // Extract HMRC account (synthetic/live) from header hmrcAccount
  const hmrcAccountHeader = getHeader(event.headers, "hmrcAccount") || "";
  const hmrcAccount = hmrcAccountHeader.toLowerCase();
  if (hmrcAccount && hmrcAccount !== "synthetic" && hmrcAccount !== "live") {
    errorMessages.push("Invalid hmrcAccount header. Must be either 'synthetic' or 'live' if provided.");
  }

  const runFraudPreventionHeaderValidationBool =
    runFraudPreventionHeaderValidation === true || runFraudPreventionHeaderValidation === "true";

  return {
    nino,
    taxYear,
    calculationId,
    calculationType,
    totalIncomeTaxAndNicsDue,
    hmrcAccount,
    runFraudPreventionHeaderValidation: runFraudPreventionHeaderValidationBool,
  };
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  await initializeSalt();
  await detectVendorPublicIp();
  validateEnv([
    "HMRC_BASE_URI",
    "HMRC_SANDBOX_BASE_URI",
    "RECEIPTS_DYNAMODB_TABLE_NAME",
    "BUNDLE_DYNAMODB_TABLE_NAME",
    "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
    "HMRC_ITSA_FINAL_DECLARATION_POST_ASYNC_REQUESTS_TABLE_NAME",
    "SQS_QUEUE_URL",
  ]);

  const { request, requestId, traceparent, correlationId } = extractRequest(event);

  const asyncRequestsTableName = process.env.HMRC_ITSA_FINAL_DECLARATION_POST_ASYNC_REQUESTS_TABLE_NAME;
  const sqsQueueUrl = process.env.SQS_QUEUE_URL;

  let errorMessages = [];

  // Bundle enforcement
  let userSub;
  let bundleIds;
  try {
    ({ userSub, bundleIds } = await enforceBundles(event, { activityId: FINAL_DECLARATION_ACTIVITY_ID }));
  } catch (error) {
    await recordSubmissionFailure({
      failure: "access-denied",
      summary: "ITSA final declaration blocked: no entitlement",
      emitMetric: false,
    });
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  // If HEAD request, return 200 OK immediately after bundle enforcement
  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({
      request,
      headers: { "Content-Type": "application/json" },
      data: {},
    });
  }

  const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
  errorMessages = errorMessages.concat(govClientErrorMessages || []);

  // Extract and validate parameters
  const { nino, taxYear, calculationId, calculationType, totalIncomeTaxAndNicsDue, hmrcAccount, runFraudPreventionHeaderValidation } =
    extractAndValidateParameters(event, errorMessages);

  const responseHeaders = { ...govClientHeaders };

  // Non-authorization validation errors
  if (errorMessages.length > 0) {
    const hmrcAccessTokenMaybe = await extractHmrcAccessTokenFromLambdaEvent(event);
    if (!hmrcAccessTokenMaybe) errorMessages.push("Missing Authorization Bearer token");
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  const hmrcAccessToken = await extractHmrcAccessTokenFromLambdaEvent(event);
  if (!hmrcAccessToken) {
    return buildValidationError(request, ["Missing Authorization Bearer token"], responseHeaders);
  }
  try {
    validateHmrcAccessToken(hmrcAccessToken);
  } catch (err) {
    if (err instanceof UnauthorizedTokenError) {
      return http401UnauthorizedResponse({ request, headers: { ...responseHeaders }, message: err.message, error: {} });
    }
    return buildValidationError(request, [err.toString()], responseHeaders);
  }

  const govTestScenarioHeader = getHeader(govClientHeaders, "Gov-Test-Scenario");

  logger.info({ "Checking for test scenario": govTestScenarioHeader });
  if (govTestScenarioHeader === "SUBMIT_API_HTTP_500") {
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: `Simulated server error for testing scenario: ${govTestScenarioHeader}`,
    });
  }

  const waitTimeMs = parseInt(getHeader(event.headers, "x-wait-time-ms") || DEFAULT_WAIT_MS, 10);

  const payload = {
    nino,
    taxYear,
    calculationId,
    calculationType,
    totalIncomeTaxAndNicsDue,
    hmrcAccessToken,
    govClientHeaders,
    testScenario: govTestScenarioHeader,
    hmrcAccount,
    userSub,
    userEmail: context.get("userEmail") || null,
    runFraudPreventionHeaderValidation,
    requestId,
    traceparent,
    correlationId,
  };

  const isInitialRequest = getHeader(event.headers, "x-initial-request") === "true";
  let persistedRequest = null;
  if (!isInitialRequest) {
    persistedRequest = await getAsyncRequest(userSub, requestId, asyncRequestsTableName);
  }

  // Token enforcement: a caller with no tokens for the final declaration (the "value action")
  // is blocked before HMRC is ever called - initial request only. The token itself is charged
  // only once HMRC confirms success (see submitItsaFinalDeclaration), so a rejected submission
  // costs nothing.
  if (isInitialRequest) {
    const activityId = FINAL_DECLARATION_ACTIVITY_ID;
    try {
      const { hasTokensForActivity } = await import("../../services/tokenEnforcement.js");
      const { loadCatalogFromRoot } = await import("../../services/productCatalog.js");
      const catalog = loadCatalogFromRoot();
      const tokenCheck = await hasTokensForActivity(userSub, activityId, catalog);
      if (!tokenCheck.available) {
        logger.info({ message: "Token enforcement blocked submission", activityId, reason: tokenCheck.reason });
        await recordSubmissionFailure({
          failure: "tokens-exhausted",
          summary: "ITSA final declaration blocked: submission allowance used up",
          userSub,
        });
        return http403ForbiddenResponse({
          request,
          headers: responseHeaders,
          message: "Token limit reached",
          error: { reason: "tokens_exhausted", tokensRemaining: 0 },
        });
      }
    } catch (error) {
      logger.error({ message: "Token enforcement error", error: error.message, stack: error.stack });
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "ITSA final declaration failed while checking the submission allowance",
        userSub,
      });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Token enforcement failed",
      });
    }
  }

  logger.info({ message: "Handler entry", waitTimeMs, requestId, isInitialRequest });

  let result = null;
  try {
    if (persistedRequest) {
      logger.info({ message: "Found persisted request", requestId, status: persistedRequest.status });
      if (persistedRequest.status === "completed") {
        result = persistedRequest.data;
      } else if (persistedRequest.status === "failed") {
        throw asyncApiServices.storedFailureError(persistedRequest.data);
      }
      // If processing, result stays null and we skip initiation
    } else {
      logger.info({ message: "Initiating new processing", requestId });
      const processor = async (payload) => {
        const { finalDeclaration, hmrcResponse, hmrcResponseBody, receiptBody } = await submitItsaFinalDeclaration(
          payload.nino,
          payload.taxYear,
          payload.calculationId,
          payload.calculationType,
          payload.totalIncomeTaxAndNicsDue,
          payload.hmrcAccessToken,
          payload.govClientHeaders,
          payload.testScenario,
          payload.hmrcAccount,
          payload.userSub,
          payload.runFraudPreventionHeaderValidation,
          payload.requestId,
          payload.traceparent,
          payload.correlationId,
        );

        const serializableHmrcResponse = {
          ok: hmrcResponse.ok,
          status: hmrcResponse.status,
          statusText: hmrcResponse.statusText,
          headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
        };

        const resultData = { finalDeclaration, declaration: receiptBody, hmrcResponse: serializableHmrcResponse, hmrcResponseBody };

        if (!hmrcResponse.ok) {
          return resultData;
        }

        // The final declaration answers 204 with no body, so the receipt is built from the
        // calculation the customer confirmed plus HMRC's X-CorrelationId.
        if (payload.userSub && payload.calculationId) {
          const timestamp = new Date().toISOString();
          const receiptId = `${timestamp}-${payload.calculationId}`;
          await recordFiledReceipt({
            userSub: payload.userSub,
            receiptId,
            receipt: receiptBody,
            actor: resolveActorClass(),
            receiptKind: "itsa-final-declaration",
            synthetic: payload.hmrcAccount === "synthetic",
          });
          resultData.receiptId = receiptId;
        }

        return resultData;
      };

      result = await asyncApiServices.initiateProcessing({
        processor,
        userId: userSub,
        requestId,
        traceparent,
        correlationId,
        waitTimeMs,
        payload,
        tableName: asyncRequestsTableName,
        queueUrl: sqsQueueUrl,
        maxWaitMs: MAX_WAIT_MS,
      });
    }

    // If still no result (async path) and we have a wait time, poll for completion
    if (!result && waitTimeMs > 0) {
      result = await asyncApiServices.wait({ userId: userSub, requestId, waitTimeMs, tableName: asyncRequestsTableName });
    }

    // One last check before deciding whether to yield or return the final result
    if (!result) {
      result = await asyncApiServices.check({ userId: userSub, requestId, tableName: asyncRequestsTableName });
    }
  } catch (error) {
    const storedAnswer = asyncApiServices.storedFailureAnswer({ error, request, requestId, responseHeaders });
    if (storedAnswer) return storedAnswer;
    if (error instanceof asyncApiServices.RequestFailedError) {
      result = error.data;
    } else {
      logger.error({ message: "Unexpected error during ITSA final declaration", error: error.message, stack: error.stack });
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "ITSA final declaration failed unexpectedly",
        userSub,
      });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Internal server error",
        error: error.message,
      });
    }
  }

  // Map HMRC error responses to our HTTP responses. A 400 is the caller's to fix (RULE_
  // FINAL_DECLARATION_RECEIVED, RULE_RECENT_SUBMISSIONS_EXIST and the rest are all 400s in the
  // Individual Calculations 8.0 spec), so it comes back as a 400 carrying HMRC's own message.
  if (result && result.hmrcResponse && !result.hmrcResponse.ok) {
    if (result.hmrcResponse.status === 400) {
      result.hmrcResponse.data = result.hmrcResponseBody;
      return http400BadRequestFromHmrcResponse(request, result.hmrcResponse, responseHeaders);
    }
    return generateHmrcErrorResponseWithRetryAdvice(
      request,
      result.hmrcResponse,
      result.hmrcResponseBody,
      hmrcAccessToken,
      responseHeaders,
    );
  }

  return asyncApiServices.respond({
    request,
    requestId,
    responseHeaders,
    // HMRC answers the declaration with 204 and no body, so the answer names the calculation declared.
    data: result ? filedAnswer({ ...result.finalDeclaration, ...result.declaration }, result) : null,
  });
}

// SQS worker Lambda ingestHandler function
export async function workerHandler(event) {
  const asyncRequestsTableName = process.env.HMRC_ITSA_FINAL_DECLARATION_POST_ASYNC_REQUESTS_TABLE_NAME;

  return processSqsRecords(event, {
    requiredEnv: [
      "HMRC_BASE_URI",
      "HMRC_SANDBOX_BASE_URI",
      "RECEIPTS_DYNAMODB_TABLE_NAME",
      "BUNDLE_DYNAMODB_TABLE_NAME",
      "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
      "HMRC_ITSA_FINAL_DECLARATION_POST_ASYNC_REQUESTS_TABLE_NAME",
    ],
    logger,
    errorPolicy: "classify",
    processRecord: async (payload, { userId: userSub, requestId }) => {
      const { finalDeclaration, hmrcResponse, hmrcResponseBody, receiptBody } = await submitItsaFinalDeclaration(
        payload.nino,
        payload.taxYear,
        payload.calculationId,
        payload.calculationType,
        payload.totalIncomeTaxAndNicsDue,
        payload.hmrcAccessToken,
        payload.govClientHeaders,
        payload.testScenario,
        payload.hmrcAccount,
        payload.userSub,
        payload.runFraudPreventionHeaderValidation,
        payload.requestId,
        payload.traceparent,
        payload.correlationId,
      );

      const serializableHmrcResponse = {
        ok: hmrcResponse.ok,
        status: hmrcResponse.status,
        statusText: hmrcResponse.statusText,
        headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
      };

      const result = { finalDeclaration, declaration: receiptBody, hmrcResponse: serializableHmrcResponse, hmrcResponseBody };

      if (!hmrcResponse.ok) {
        // Distinguish retryable errors (e.g. 429, 503, 504)
        const isRetryable = [429, 503, 504].includes(hmrcResponse.status);
        if (isRetryable) {
          throw new Error(`HMRC temporary error ${hmrcResponse.status}`);
        }

        await asyncApiServices.complete({
          asyncRequestsTableName,
          requestId,
          userSub,
          result,
        });
        return;
      }

      // The final declaration answers 204 with no body, so the receipt is built from the
      // calculation the customer confirmed plus HMRC's X-CorrelationId.
      if (userSub && payload.calculationId) {
        const timestamp = new Date().toISOString();
        const receiptId = `${timestamp}-${payload.calculationId}`;
        await recordFiledReceipt({
          userSub,
          receiptId,
          receipt: receiptBody,
          actor: resolveActorClass(),
          receiptKind: "itsa-final-declaration",
          synthetic: payload.hmrcAccount === "synthetic",
        });
        result.receiptId = receiptId;
      }

      await asyncApiServices.complete({
        asyncRequestsTableName,
        requestId,
        userSub,
        result,
      });

      logger.info({ message: "Successfully processed SQS message", requestId });
    },
    onTerminalError: async (error, { userId: userSub, requestId }) => {
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "ITSA final declaration failed in the background worker",
        userSub,
      });
      await asyncApiServices.error({
        asyncRequestsTableName,
        requestId,
        userSub,
        error,
      });
    },
  });
}

// Service adaptor aware of the downstream service but not the consuming Lambda's incoming/outgoing HTTP request/response
export async function submitItsaFinalDeclaration(
  nino,
  taxYear,
  calculationId,
  calculationType,
  totalIncomeTaxAndNicsDue,
  hmrcAccessToken,
  govClientHeaders,
  testScenario,
  hmrcAccount,
  auditForUserSub,
  runFraudPreventionHeaderValidation = false,
  requestId = undefined,
  traceparent = undefined,
  correlationId = undefined,
) {
  // Validate fraud prevention headers for synthetic accounts
  if (hmrcAccount === "synthetic" && runFraudPreventionHeaderValidation) {
    logger.info("Validating fraud prevention headers for HMRC API request", hmrcAccount, runFraudPreventionHeaderValidation);
    try {
      await validateFraudPreventionHeaders(hmrcAccessToken, govClientHeaders, auditForUserSub, requestId, traceparent, correlationId);
    } catch (error) {
      logger.error({ message: `Error validating fraud prevention headers: ${error.message}` });
    }
  } else {
    logger.info({
      message: "Skipping fraud prevention header validation for HMRC API request",
      hmrcAccount,
      runFraudPreventionHeaderValidation,
    });
  }

  // hmrcHttpPost does not prepend the HMRC base URI itself - the caller builds the full URL.
  // The endpoint takes no request body: nino, taxYear, calculationId and calculationType are
  // all already in the path.
  const hmrcBase = hmrcAccount === "synthetic" ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
  const hmrcRequestUrl = `${hmrcBase}/individuals/calculations/${nino}/self-assessment/${taxYear}/${calculationId}/${calculationType}`;
  let hmrcResponse = {};
  let hmrcResponseBody;
  /* v8 ignore start */
  if (testScenario === "SUBMIT_HMRC_API_HTTP_500") {
    logger.error({ message: `Simulated server error for testing scenario: ${testScenario}` });
    hmrcResponse.ok = false;
    hmrcResponse.status = 500;
  } else if (testScenario === "SUBMIT_HMRC_API_HTTP_503") {
    logger.error({ message: `Simulated server unavailable for testing scenario: ${testScenario}` });
    hmrcResponse.ok = false;
    hmrcResponse.status = 503;
  } else {
    const hmrcRequestHeaders = buildHmrcHeaders(
      hmrcAccessToken,
      govClientHeaders,
      testScenario,
      requestId,
      traceparent,
      correlationId,
      HMRC_API_VERSION,
    );
    /* v8 ignore stop */
    const httpResult = await hmrcHttpPost(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, {}, auditForUserSub);
    hmrcResponse = httpResult.hmrcResponse;
    hmrcResponseBody = httpResult.hmrcResponseBody;
  }

  if (!hmrcResponse.ok) {
    await recordSubmissionFailure({
      failure: "hmrc-rejected",
      summary: "ITSA final declaration rejected by HMRC",
      userSub: auditForUserSub,
      detail: { hmrcStatus: hmrcResponse.status },
    });
    return { hmrcResponse, hmrcResponseBody, finalDeclaration: null };
  }

  const responseHeaderEntries = Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers));
  const receiptBody = {
    calculationId,
    taxYear,
    calculationType,
    totalIncomeTaxAndNicsDue,
    correlationId: responseHeaderEntries["x-correlationid"],
  };

  emitSubmissionMetric("ItsaSubmissionSuccess", resolveActorClass());
  await publishActivityEvent({
    event: "itsa-final-declaration-submitted",
    summary: "ITSA final declaration submitted",
    userSub: auditForUserSub,
  });
  const { chargeTokenOnSuccess } = await import("../../services/tokenEnforcement.js");
  await chargeTokenOnSuccess(auditForUserSub, FINAL_DECLARATION_ACTIVITY_ID);
  return { hmrcResponse, hmrcResponseBody, finalDeclaration: hmrcResponseBody, receiptBody, hmrcRequestUrl };
}
