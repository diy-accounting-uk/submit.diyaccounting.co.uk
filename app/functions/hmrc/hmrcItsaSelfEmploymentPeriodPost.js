// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-12 Submit and manage self-employment periodic updates
// - **Use when:** quarterly or cumulative self-employment income and expense updates must be filed or read.
// - **Does:** Four Lambdas create, read, amend and list self-employment periodic updates against HMRC's Self Employment Business API. itsaSubmissionModel.js picks dated-quarter or cumulative-total behaviour by tax year on the client.
// - **Run:** `POST /api/v1/hmrc/itsa/self-employment/period`; `GET /api/v1/hmrc/itsa/self-employment/period`; `PUT /api/v1/hmrc/itsa/self-employment/period`; `GET /api/v1/hmrc/itsa/self-employment/periods`
// - **Entry:** `app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPost.js:ingestHandler`; `app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPut.js:ingestHandler`; `web/public/lib/itsaSubmissionModel.js:resolveItsaSubmissionModel`
// - **Files:** app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPost.js, app/functions/hmrc/hmrcItsaSelfEmploymentPeriodGet.js, app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPut.js, app/functions/hmrc/hmrcItsaSelfEmploymentPeriodsGet.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodPost.test.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodPost.activity.test.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodGet.test.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodPut.test.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodPut.activity.test.js, app/unit-tests/functions/hmrcItsaSelfEmploymentPeriodsGet.test.js, app/unit-tests/http-simulator/routes/itsa-self-employment-period.test.js, web/public/hmrc/itsa/selfEmploymentPeriod.html, web/public/hmrc/itsa/selfEmploymentPeriodAmend.html, web/public/hmrc/itsa/selfEmploymentPeriodView.html, web/public/hmrc/itsa/selfEmploymentPeriods.html, web/browser-tests/selfEmploymentPeriod.browser.test.js, web/browser-tests/itsaCumulativeModel.browser.test.js, behaviour-tests/itsaSelfEmploymentPeriod.behaviour.test.js, web/public/lib/itsaSubmissionModel.js
// - **Keywords:** self-employment period, quarterly update, cumulative model, dated quarters, itsa periods, tax year 2025-26
// - **Related:** HMRC-14, HMRC-27
// @end-capability

// app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPost.js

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
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { processSqsRecords } from "../../lib/sqsWorkerHelper.js";
import { buildHttpResponseFromLambdaResult, buildLambdaEventFromHttpRequest } from "../../lib/httpServerToLambdaAdaptor.js";
import {
  UnauthorizedTokenError,
  validateHmrcAccessToken,
  hmrcHttpPost,
  hmrcHttpPut,
  extractHmrcAccessTokenFromLambdaEvent,
  generateHmrcErrorResponseWithRetryAdvice,
  http400BadRequestFromHmrcResponse,
  http403ForbiddenFromBundleEnforcement,
  validateFraudPreventionHeaders,
  buildHmrcHeaders,
} from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidNino, isValidIsoDate, isValidTaxYear, resolveItsaSubmissionModel } from "../../lib/hmrcValidation.js";
import * as asyncApiServices from "../../services/asyncApiServices.js";
import { getAsyncRequest } from "../../data/dynamoDbAsyncRequestRepository.js";
import { recordFiledReceipt } from "../../services/filedReceipt.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { emitMetric } from "../../lib/emfMetrics.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcItsaSelfEmploymentPeriodPost.js" });

const MAX_WAIT_MS = 25000;
const DEFAULT_WAIT_MS = 0;

// Self Employment Business v5.0 - the API version this endpoint requires.
const HMRC_API_VERSION = "5.0";

const BUSINESS_ID_PATTERN = /^X[A-Za-z0-9]IS\d{11}$/;

const BUSINESS_METRICS_NAMESPACE = "Submit/Business";

function emitSubmissionMetric(metricName, actor) {
  emitMetric({ namespace: BUSINESS_METRICS_NAMESPACE, metricName, dimensions: { Actor: actor } });
}

/**
 * Record a failed ITSA quarterly update attempt: one business metric and one activity event.
 *
 * A failed filing is a customer-facing incident, so every meaningful failure path reports
 * itself the same way the success path does. The event carries the failure category and the
 * hashed sub only - no NINO, no business id, no HMRC payload.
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
    event: "itsa-self-employment-period-failed",
    summary,
    failure,
    userSub,
    actor,
    detail,
  });
}

/**
 * Round a money value to 2 decimal places, the way every amount in the Self Employment
 * Business v5.0 schema is specified ("up to 2 decimal places").
 * @param {number|string} value
 * @returns {number}
 */
function roundToTwoDecimalPlaces(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Build one of periodIncome/periodExpenses/periodDisallowableExpenses for the HMRC request
 * body. HMRC's Self Employment Business v5.0 spec makes each of these objects optional, but
 * rejects an empty object at its path with "An empty or non-matching body was submitted" - so
 * a section with no entered values must be left out of the body entirely, never sent as {}.
 * @param {Object|undefined} section - the caller's income/expenses/disallowable-expenses object
 * @returns {Object|undefined} the section with numeric values, or undefined if it has nothing in it
 */
function buildMoneySection(section) {
  if (!section || typeof section !== "object") return undefined;
  const entries = Object.entries(section).filter(([, value]) => value !== undefined && value !== null && value !== "");
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries.map(([key, value]) => [key, roundToTwoDecimalPlaces(value)]));
}

/**
 * Build the Self Employment Business v5.0 period summary request body, shared by the dated
 * create (POST .../period) and the cumulative create-or-amend (PUT .../cumulative/{taxYear}).
 *
 * periodDates is present only when the caller supplied both periodStartDate and periodEndDate.
 * The dated model always supplies both (HMRC identifies the period by its dates). The
 * cumulative model supplies both only when the customer picked a quarterly obligation; an
 * annual or latent obligation carries none, and HMRC rejects a request that sends dates it did
 * not ask for.
 *
 * periodIncome, periodExpenses and periodDisallowableExpenses are each included only when the
 * caller entered a value for at least one of their fields - and within an included section,
 * every field the caller answered survives into the body exactly as answered, including a
 * zero. Only a field the caller never answered is left out. HMRC's cumulative model requires
 * this: a business with no income so far still sends `turnover: 0`, never an omitted turnover.
 * @param {Object} periodDetails - periodStartDate, periodEndDate, periodIncome, periodExpenses, periodDisallowableExpenses
 * @returns {Object} the HMRC request body
 */
export function buildSelfEmploymentPeriodRequestBody(periodDetails) {
  const hmrcRequestBody = {};

  if (periodDetails.periodStartDate && periodDetails.periodEndDate) {
    hmrcRequestBody.periodDates = {
      periodStartDate: periodDetails.periodStartDate,
      periodEndDate: periodDetails.periodEndDate,
    };
  }

  const periodIncome = buildMoneySection(periodDetails.periodIncome);
  if (periodIncome) hmrcRequestBody.periodIncome = periodIncome;

  const periodExpenses = buildMoneySection(periodDetails.periodExpenses);
  if (periodExpenses) hmrcRequestBody.periodExpenses = periodExpenses;

  const periodDisallowableExpenses = buildMoneySection(periodDetails.periodDisallowableExpenses);
  if (periodDisallowableExpenses) hmrcRequestBody.periodDisallowableExpenses = periodDisallowableExpenses;

  return hmrcRequestBody;
}

/**
 * Serialize response headers to a plain object with lowercase keys
 * Handles both Headers objects (with forEach) and plain objects
 * @param {Headers|Object|null} headers - Response headers
 * @returns {Array<[string, string]>} Array of [key, value] pairs for Object.fromEntries
 */
function serializeResponseHeaders(headers) {
  if (!headers) {
    return [];
  }
  if (typeof headers.forEach === "function") {
    const headerEntries = {};
    headers.forEach((value, key) => {
      headerEntries[key.toLowerCase()] = value;
    });
    return Object.entries(headerEntries);
  }
  return Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]);
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  app.post("/api/v1/hmrc/itsa/self-employment/period", async (httpRequest, httpResponse) => {
    const lambdaEvent = buildLambdaEventFromHttpRequest(httpRequest);
    const lambdaResult = await ingestHandler(lambdaEvent);
    return buildHttpResponseFromLambdaResult(lambdaResult, httpResponse);
  });
  app.head("/api/v1/hmrc/itsa/self-employment/period", async (httpRequest, httpResponse) => {
    httpResponse.status(200).send();
  });
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parsedBody = parseRequestBody(event);
  const {
    nino,
    businessId,
    taxYear,
    periodStartDate,
    periodEndDate,
    periodIncome,
    periodExpenses,
    periodDisallowableExpenses,
    runFraudPreventionHeaderValidation,
  } = parsedBody || {};

  if (!nino) errorMessages.push("Missing nino parameter from body");
  if (nino && !isValidNino(nino)) errorMessages.push("Invalid nino format");

  if (!businessId) errorMessages.push("Missing businessId parameter from body");
  if (businessId && !BUSINESS_ID_PATTERN.test(businessId)) errorMessages.push("Invalid businessId format");

  if (!taxYear) errorMessages.push("Missing taxYear parameter from body");
  if (taxYear && !isValidTaxYear(taxYear)) errorMessages.push("Invalid taxYear format - must be YYYY-YY");

  // Which model the tax year resolves to decides whether periodStartDate/periodEndDate are
  // required. The dated model (2024-25 and earlier) always identifies the period by its
  // dates. The cumulative model (2025-26 and later) carries dates only for a quarterly
  // obligation - an annual or latent one carries none - so both are optional there, but one
  // without the other is never valid.
  const submissionModel = taxYear && isValidTaxYear(taxYear) ? resolveItsaSubmissionModel(taxYear) : "dated";

  if (submissionModel === "cumulative") {
    if (Boolean(periodStartDate) !== Boolean(periodEndDate)) {
      errorMessages.push("periodStartDate and periodEndDate must both be present or both be absent");
    }
    if (periodStartDate && !isValidIsoDate(periodStartDate)) errorMessages.push("Invalid periodStartDate format - must be YYYY-MM-DD");
    if (periodEndDate && !isValidIsoDate(periodEndDate)) errorMessages.push("Invalid periodEndDate format - must be YYYY-MM-DD");
  } else {
    if (!periodStartDate) errorMessages.push("Missing periodStartDate parameter from body");
    if (periodStartDate && !isValidIsoDate(periodStartDate)) errorMessages.push("Invalid periodStartDate format - must be YYYY-MM-DD");

    if (!periodEndDate) errorMessages.push("Missing periodEndDate parameter from body");
    if (periodEndDate && !isValidIsoDate(periodEndDate)) errorMessages.push("Invalid periodEndDate format - must be YYYY-MM-DD");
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
    businessId,
    taxYear,
    periodStartDate,
    periodEndDate,
    // Pass through whatever the caller sent for income, expenses and disallowable expenses
    // and let HMRC validate the amounts, the way every other write handler in this repo
    // defers box-level validation to HMRC. buildSelfEmploymentPeriodRequestBody drops any of
    // these three that end up empty - HMRC rejects an empty object at any of their paths.
    periodIncome: periodIncome || {},
    periodExpenses: periodExpenses || {},
    periodDisallowableExpenses: periodDisallowableExpenses || {},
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
    "HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME",
    "SQS_QUEUE_URL",
  ]);

  const { request, requestId, traceparent, correlationId } = extractRequest(event);

  const asyncRequestsTableName = process.env.HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME;
  const sqsQueueUrl = process.env.SQS_QUEUE_URL;

  let errorMessages = [];

  // Bundle enforcement
  let userSub;
  let bundleIds;
  try {
    ({ userSub, bundleIds } = await enforceBundles(event));
  } catch (error) {
    await recordSubmissionFailure({
      failure: "access-denied",
      summary: "ITSA quarterly update blocked: no entitlement",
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
  const {
    nino,
    businessId,
    taxYear,
    periodStartDate,
    periodEndDate,
    periodIncome,
    periodExpenses,
    periodDisallowableExpenses,
    hmrcAccount,
    runFraudPreventionHeaderValidation,
  } = extractAndValidateParameters(event, errorMessages);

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
    businessId,
    taxYear,
    periodStartDate,
    periodEndDate,
    periodIncome,
    periodExpenses,
    periodDisallowableExpenses,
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

  // Token enforcement: consume 1 token for the quarterly update (the "value action") - initial request only
  if (isInitialRequest) {
    const activityId = "self-employed";
    try {
      const { hasTokensForActivity } = await import("../../services/tokenEnforcement.js");
      const { loadCatalogFromRoot } = await import("../../services/productCatalog.js");
      const catalog = loadCatalogFromRoot();
      const tokenCheck = await hasTokensForActivity(userSub, activityId, catalog);
      if (!tokenCheck.available) {
        logger.info({ message: "Token enforcement blocked submission", activityId, reason: tokenCheck.reason });
        await recordSubmissionFailure({
          failure: "tokens-exhausted",
          summary: "ITSA quarterly update blocked: submission allowance used up",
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
        summary: "ITSA quarterly update failed while checking the submission allowance",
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
        throw new asyncApiServices.RequestFailedError(persistedRequest.data);
      }
      // If processing, result stays null and we skip initiation
    } else {
      logger.info({ message: "Initiating new processing", requestId });
      const processor = async (payload) => {
        const { periodSummary, hmrcResponse, hmrcResponseBody } = await createSelfEmploymentPeriod(
          payload.nino,
          payload.businessId,
          payload.taxYear,
          {
            periodStartDate: payload.periodStartDate,
            periodEndDate: payload.periodEndDate,
            periodIncome: payload.periodIncome,
            periodExpenses: payload.periodExpenses,
            periodDisallowableExpenses: payload.periodDisallowableExpenses,
          },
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

        const resultData = { periodSummary, hmrcResponse: serializableHmrcResponse, hmrcResponseBody };

        if (!hmrcResponse.ok) {
          return resultData;
        }

        // The dated create answers a periodId to key the receipt on; the cumulative
        // create-or-amend answers nothing (204), so the receipt keys on the tax year instead.
        // Either way a successful write gets a receipt.
        const receiptKey = periodSummary?.periodId || payload.taxYear;
        if (payload.userSub && receiptKey) {
          const timestamp = new Date().toISOString();
          const receiptId = `${timestamp}-${receiptKey}`;
          await recordFiledReceipt({
            userSub: payload.userSub,
            receiptId,
            receipt: periodSummary,
            actor: resolveActorClass(),
            receiptKind: "itsa-period-self-employment",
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
    if (error instanceof asyncApiServices.RequestFailedError) {
      result = error.data;
    } else {
      logger.error({ message: "Unexpected error during self-employment period creation", error: error.message, stack: error.stack });
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "ITSA quarterly update failed unexpectedly",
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

  // Map HMRC error responses to our HTTP responses. A 400 is the caller's to fix (a
  // malformed period, not a system fault), so it comes back as a 400 carrying HMRC's own
  // message, the way hmrcVatPaymentsGet.js and its siblings map their 400s.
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
    data: result ? filedPeriodAnswer(result) : null,
  });
}

// The page's result names HMRC's reference for the call (its X-CorrelationId response header) and links the
// stored receipt.
function filedPeriodAnswer(result) {
  return {
    ...result.periodSummary,
    correlationId: result.hmrcResponse?.headers?.["x-correlationid"] ?? null,
    ...(result.receiptId ? { receiptId: result.receiptId } : {}),
  };
}

// SQS worker Lambda ingestHandler function
export async function workerHandler(event) {
  const asyncRequestsTableName = process.env.HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME;

  return processSqsRecords(event, {
    requiredEnv: [
      "HMRC_BASE_URI",
      "HMRC_SANDBOX_BASE_URI",
      "RECEIPTS_DYNAMODB_TABLE_NAME",
      "BUNDLE_DYNAMODB_TABLE_NAME",
      "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
      "HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME",
    ],
    logger,
    errorPolicy: "classify",
    processRecord: async (payload, { userId: userSub, requestId }) => {
      const { periodSummary, hmrcResponse, hmrcResponseBody } = await createSelfEmploymentPeriod(
        payload.nino,
        payload.businessId,
        payload.taxYear,
        {
          periodStartDate: payload.periodStartDate,
          periodEndDate: payload.periodEndDate,
          periodIncome: payload.periodIncome,
          periodExpenses: payload.periodExpenses,
          periodDisallowableExpenses: payload.periodDisallowableExpenses,
        },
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

      const result = { periodSummary, hmrcResponse: serializableHmrcResponse, hmrcResponseBody };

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

      const receiptKey = periodSummary?.periodId || payload.taxYear;
      if (userSub && receiptKey) {
        const timestamp = new Date().toISOString();
        const receiptId = `${timestamp}-${receiptKey}`;
        await recordFiledReceipt({
          userSub,
          receiptId,
          receipt: periodSummary,
          actor: resolveActorClass(),
          receiptKind: "itsa-period-self-employment",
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
        summary: "ITSA quarterly update failed in the background worker",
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
export async function createSelfEmploymentPeriod(
  nino,
  businessId,
  taxYear,
  periodDetails,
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

  // The tax year decides which HMRC operation this create actually is. 2024-25 and earlier
  // dates the period and POSTs it as a new resource, answering 200 with a periodId. 2025-26
  // and later has no separate create: it PUTs the year's running total to the cumulative
  // resource, creating it if this is the first submission and amending it otherwise, and
  // answers 204 with nothing. Same body builder either way - only the dates it carries differ.
  const submissionModel = resolveItsaSubmissionModel(taxYear);
  const hmrcRequestBody = buildSelfEmploymentPeriodRequestBody(periodDetails);

  // hmrcHttpPost/hmrcHttpPut, unlike hmrcHttpGet, do not prepend the HMRC base URI themselves -
  // the caller builds the full URL, the way hmrcVatReturnPost.js's submitVat does.
  const hmrcBase = hmrcAccount === "synthetic" ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
  const hmrcRequestUrl =
    submissionModel === "cumulative"
      ? `${hmrcBase}/individuals/business/self-employment/${nino}/${businessId}/cumulative/${taxYear}`
      : `${hmrcBase}/individuals/business/self-employment/${nino}/${businessId}/period`;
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
    const hmrcHttpVerb = submissionModel === "cumulative" ? hmrcHttpPut : hmrcHttpPost;
    const httpResult = await hmrcHttpVerb(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub);
    hmrcResponse = httpResult.hmrcResponse;
    hmrcResponseBody = httpResult.hmrcResponseBody;
  }

  if (!hmrcResponse.ok) {
    await recordSubmissionFailure({
      failure: "hmrc-rejected",
      summary: "ITSA quarterly update rejected by HMRC",
      userSub: auditForUserSub,
      detail: { hmrcStatus: hmrcResponse.status },
    });
    return { hmrcResponse, hmrcResponseBody, periodSummary: null };
  }
  emitSubmissionMetric("ItsaSubmissionSuccess", resolveActorClass());
  await publishActivityEvent({
    event: "itsa-self-employment-period-created",
    summary: "ITSA self-employment quarterly update filed",
    userSub: auditForUserSub,
  });
  const { chargeTokenOnSuccess } = await import("../../services/tokenEnforcement.js");
  await chargeTokenOnSuccess(auditForUserSub, "self-employed");
  // Our own response says which model was used and carries the periodId only when HMRC gave
  // one - the dated create does, the cumulative create-or-amend's 204 does not.
  const periodSummary = { model: submissionModel, ...(hmrcResponseBody?.periodId ? { periodId: hmrcResponseBody.periodId } : {}) };
  return { hmrcResponse, hmrcResponseBody, periodSummary, hmrcRequestUrl };
}
