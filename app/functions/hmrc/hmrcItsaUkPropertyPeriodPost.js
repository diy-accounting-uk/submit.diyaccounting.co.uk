// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-14 Submit and manage UK property periodic updates
// - **Use when:** quarterly or cumulative UK property rental income and expense updates must be filed or read.
// - **Does:** Four Lambdas create, read, amend and list UK property periodic updates against HMRC's UK Property Business API. They share the dated/cumulative model split with the self-employment periods.
// - **Run:** `POST /api/v1/hmrc/itsa/uk-property/period`; `GET /api/v1/hmrc/itsa/uk-property/period`; `PUT /api/v1/hmrc/itsa/uk-property/period`; `GET /api/v1/hmrc/itsa/uk-property/periods`
// - **Entry:** `app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js:ingestHandler`; `app/functions/hmrc/hmrcItsaUkPropertyPeriodPut.js:ingestHandler`
// - **Files:** app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js, app/functions/hmrc/hmrcItsaUkPropertyPeriodGet.js, app/functions/hmrc/hmrcItsaUkPropertyPeriodPut.js, app/functions/hmrc/hmrcItsaUkPropertyPeriodsGet.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodPost.test.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodPost.activity.test.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodGet.test.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodPut.test.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodPut.activity.test.js, app/unit-tests/functions/hmrcItsaUkPropertyPeriodsGet.test.js, web/public/hmrc/itsa/ukPropertyPeriod.html, web/public/hmrc/itsa/ukPropertyPeriodAmend.html, web/public/hmrc/itsa/ukPropertyPeriodView.html, web/public/hmrc/itsa/ukPropertyPeriods.html, behaviour-tests/itsaUkPropertyPeriod.behaviour.test.js
// - **Keywords:** uk property period, rental income, cumulative model, dated quarters, itsa property, quarterly update
// - **Related:** HMRC-12, HMRC-15
// @end-capability

// app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js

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
import { filedAnswer } from "../../services/filedAnswer.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { emitMetric } from "../../lib/emfMetrics.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js" });

const MAX_WAIT_MS = 25000;
const DEFAULT_WAIT_MS = 0;

// Property Business v6.0 - the API version this endpoint requires.
const HMRC_API_VERSION = "6.0";

const BUSINESS_ID_PATTERN = /^X[A-Za-z0-9]IS\d{11}$/;

const BUSINESS_METRICS_NAMESPACE = "Submit/Business";

function emitSubmissionMetric(metricName, actor) {
  emitMetric({ namespace: BUSINESS_METRICS_NAMESPACE, metricName, dimensions: { Actor: actor } });
}

/**
 * Record a failed ITSA UK property quarterly update attempt: one business metric and one
 * activity event.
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
    event: "itsa-uk-property-period-failed",
    summary,
    failure,
    userSub,
    actor,
    detail,
  });
}

/**
 * Round a money value to 2 decimal places, the way every amount in the Property Business v6.0
 * schema is specified ("up to 2 decimal places").
 * @param {number|string} value
 * @returns {number}
 */
function roundToTwoDecimalPlaces(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Build a flat money section, dropping any field the caller left unanswered. HMRC rejects an
 * empty object at a section's path with "An empty or non-matching body was submitted" - so a
 * section with no entered values must be left out of the body entirely, never sent as {}.
 * @param {Object|undefined} section - the caller's object of numeric fields
 * @returns {Object|undefined} the section with numeric values, or undefined if it has nothing in it
 */
function buildMoneySection(section) {
  if (!section || typeof section !== "object") return undefined;
  const entries = Object.entries(section).filter(([, value]) => value !== undefined && value !== null && value !== "");
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries.map(([key, value]) => [key, roundToTwoDecimalPlaces(value)]));
}

/**
 * Build the "income" section of a UK property income type: the flat money fields plus a nested
 * rentARoom.rentsReceived, included only when the caller entered it.
 * @param {Object|undefined} income
 * @returns {Object|undefined}
 */
function buildPropertyIncomeSection(income) {
  if (!income || typeof income !== "object") return undefined;
  const { rentARoom, ...flatIncome } = income;
  const flatMoney = buildMoneySection(flatIncome);
  const rentARoomMoney = buildMoneySection(rentARoom);
  const hmrcIncome = {};
  if (flatMoney) Object.assign(hmrcIncome, flatMoney);
  if (rentARoomMoney) hmrcIncome.rentARoom = rentARoomMoney;
  return Object.keys(hmrcIncome).length > 0 ? hmrcIncome : undefined;
}

/**
 * Build the "expenses" section of a UK property income type: the flat money fields (which
 * includes consolidatedExpenses, mutually exclusive with the itemised fields - HMRC validates
 * that, the way it validates every other amount, so this passes the caller's fields through
 * unchanged) plus a nested rentARoom.amountClaimed, included only when the caller entered it.
 * @param {Object|undefined} expenses
 * @returns {Object|undefined}
 */
function buildPropertyExpensesSection(expenses) {
  if (!expenses || typeof expenses !== "object") return undefined;
  const { rentARoom, ...flatExpenses } = expenses;
  const flatMoney = buildMoneySection(flatExpenses);
  const rentARoomMoney = buildMoneySection(rentARoom);
  const hmrcExpenses = {};
  if (flatMoney) Object.assign(hmrcExpenses, flatMoney);
  if (rentARoomMoney) hmrcExpenses.rentARoom = rentARoomMoney;
  return Object.keys(hmrcExpenses).length > 0 ? hmrcExpenses : undefined;
}

/**
 * Build one property income type's object (ukFhlProperty or ukNonFhlProperty): its income and
 * expenses sections, included only when the caller entered something in either.
 * @param {Object|undefined} propertyType
 * @returns {Object|undefined}
 */
function buildPropertyTypeSection(propertyType) {
  if (!propertyType || typeof propertyType !== "object") return undefined;
  const income = buildPropertyIncomeSection(propertyType.income);
  const expenses = buildPropertyExpensesSection(propertyType.expenses);
  const hmrcPropertyType = {};
  if (income) hmrcPropertyType.income = income;
  if (expenses) hmrcPropertyType.expenses = expenses;
  return Object.keys(hmrcPropertyType).length > 0 ? hmrcPropertyType : undefined;
}

/**
 * Build the Property Business v6.0 "Create a UK Property Period Summary" request body, for tax
 * years 2024-25 and earlier. fromDate and toDate are always required; ukFhlProperty and
 * ukNonFhlProperty are each included only when the caller entered a value for at least one of
 * their income or expenses fields.
 * @param {Object} periodDetails - fromDate, toDate, ukFhlProperty, ukNonFhlProperty
 * @returns {Object} the HMRC request body
 */
export function buildUkPropertyPeriodRequestBody(periodDetails) {
  const hmrcRequestBody = {
    fromDate: periodDetails.fromDate,
    toDate: periodDetails.toDate,
  };

  const ukFhlProperty = buildPropertyTypeSection(periodDetails.ukFhlProperty);
  if (ukFhlProperty) hmrcRequestBody.ukFhlProperty = ukFhlProperty;

  const ukNonFhlProperty = buildPropertyTypeSection(periodDetails.ukNonFhlProperty);
  if (ukNonFhlProperty) hmrcRequestBody.ukNonFhlProperty = ukNonFhlProperty;

  return hmrcRequestBody;
}

/**
 * Build the Property Business v6.0 cumulative period summary request body, for tax years
 * 2025-26 onwards. Furnished holiday lettings ended on 5 April 2025, so this model carries one
 * flat `ukProperty` object rather than the dated model's ukFhlProperty/ukNonFhlProperty split.
 *
 * fromDate and toDate sit at the top level (not nested, unlike the dated model's periodDates
 * equivalent) and are included only when the caller supplied both - present for a quarterly
 * obligation, absent for an annual or latent one. ukProperty carries income and expenses; each
 * field the caller answered survives exactly as answered, including a zero, and only an
 * unanswered field is left out - the same rule buildPropertyIncomeSection/
 * buildPropertyExpensesSection already implement for the dated model.
 * @param {Object} periodDetails - fromDate, toDate, income, expenses
 * @returns {Object} the HMRC request body
 */
export function buildUkPropertyCumulativeRequestBody(periodDetails) {
  const hmrcRequestBody = {};

  if (periodDetails.fromDate && periodDetails.toDate) {
    hmrcRequestBody.fromDate = periodDetails.fromDate;
    hmrcRequestBody.toDate = periodDetails.toDate;
  }

  const ukProperty = buildPropertyTypeSection({ income: periodDetails.income, expenses: periodDetails.expenses });
  if (ukProperty) hmrcRequestBody.ukProperty = ukProperty;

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
  app.post("/api/v1/hmrc/itsa/uk-property/period", async (httpRequest, httpResponse) => {
    const lambdaEvent = buildLambdaEventFromHttpRequest(httpRequest);
    const lambdaResult = await ingestHandler(lambdaEvent);
    return buildHttpResponseFromLambdaResult(lambdaResult, httpResponse);
  });
  app.head("/api/v1/hmrc/itsa/uk-property/period", async (httpRequest, httpResponse) => {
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
    fromDate,
    toDate,
    ukFhlProperty,
    ukNonFhlProperty,
    income,
    expenses,
    runFraudPreventionHeaderValidation,
  } = parsedBody || {};

  if (!nino) errorMessages.push("Missing nino parameter from body");
  if (nino && !isValidNino(nino)) errorMessages.push("Invalid nino format");

  if (!businessId) errorMessages.push("Missing businessId parameter from body");
  if (businessId && !BUSINESS_ID_PATTERN.test(businessId)) errorMessages.push("Invalid businessId format");

  if (!taxYear) errorMessages.push("Missing taxYear parameter from body");
  if (taxYear && !isValidTaxYear(taxYear)) errorMessages.push("Invalid taxYear format - must be YYYY-YY");

  // The dated model (2024-25 and earlier) always identifies the period by fromDate/toDate. The
  // cumulative model (2025-26 and later) carries them only for a quarterly obligation - an
  // annual or latent one carries neither - so both are optional there, but one without the
  // other is never valid.
  const submissionModel = taxYear && isValidTaxYear(taxYear) ? resolveItsaSubmissionModel(taxYear) : "dated";

  if (submissionModel === "cumulative") {
    if (Boolean(fromDate) !== Boolean(toDate)) {
      errorMessages.push("fromDate and toDate must both be present or both be absent");
    }
    if (fromDate && !isValidIsoDate(fromDate)) errorMessages.push("Invalid fromDate format - must be YYYY-MM-DD");
    if (toDate && !isValidIsoDate(toDate)) errorMessages.push("Invalid toDate format - must be YYYY-MM-DD");
  } else {
    if (!fromDate) errorMessages.push("Missing fromDate parameter from body");
    if (fromDate && !isValidIsoDate(fromDate)) errorMessages.push("Invalid fromDate format - must be YYYY-MM-DD");

    if (!toDate) errorMessages.push("Missing toDate parameter from body");
    if (toDate && !isValidIsoDate(toDate)) errorMessages.push("Invalid toDate format - must be YYYY-MM-DD");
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
    fromDate,
    toDate,
    // Pass through whatever the caller sent for each property income type and let HMRC
    // validate the amounts, the way every other write handler in this repo defers box-level
    // validation to HMRC. buildUkPropertyPeriodRequestBody/buildUkPropertyCumulativeRequestBody
    // drop any section that ends up empty - HMRC rejects an empty object at any of their paths.
    ukFhlProperty: ukFhlProperty || {},
    ukNonFhlProperty: ukNonFhlProperty || {},
    // The cumulative model's flat ukProperty carries these two directly - furnished holiday
    // lettings ended 5 April 2025, so there is no FHL/non-FHL split to make from 2025-26.
    income: income || {},
    expenses: expenses || {},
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
    "HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME",
    "SQS_QUEUE_URL",
  ]);

  const { request, requestId, traceparent, correlationId } = extractRequest(event);

  const asyncRequestsTableName = process.env.HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME;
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
      summary: "ITSA UK property quarterly update blocked: no entitlement",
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
    fromDate,
    toDate,
    ukFhlProperty,
    ukNonFhlProperty,
    income,
    expenses,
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
    fromDate,
    toDate,
    ukFhlProperty,
    ukNonFhlProperty,
    income,
    expenses,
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
          summary: "ITSA UK property quarterly update blocked: submission allowance used up",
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
        summary: "ITSA UK property quarterly update failed while checking the submission allowance",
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
        const { periodSummary, hmrcResponse, hmrcResponseBody } = await createUkPropertyPeriod(
          payload.nino,
          payload.businessId,
          payload.taxYear,
          {
            fromDate: payload.fromDate,
            toDate: payload.toDate,
            ukFhlProperty: payload.ukFhlProperty,
            ukNonFhlProperty: payload.ukNonFhlProperty,
            income: payload.income,
            expenses: payload.expenses,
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

        // The dated create answers a submissionId to key the receipt on; the cumulative
        // create-or-amend answers nothing (204), so the receipt keys on the tax year instead.
        const receiptKey = periodSummary?.submissionId || payload.taxYear;
        if (payload.userSub && receiptKey) {
          const timestamp = new Date().toISOString();
          const receiptId = `${timestamp}-${receiptKey}`;
          await recordFiledReceipt({
            userSub: payload.userSub,
            receiptId,
            receipt: periodSummary,
            actor: resolveActorClass(),
            receiptKind: "itsa-period-uk-property",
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
      logger.error({ message: "Unexpected error during UK property period creation", error: error.message, stack: error.stack });
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "ITSA UK property quarterly update failed unexpectedly",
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
    data: result ? filedAnswer(result.periodSummary, result) : null,
  });
}

// SQS worker Lambda ingestHandler function
export async function workerHandler(event) {
  const asyncRequestsTableName = process.env.HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME;

  return processSqsRecords(event, {
    requiredEnv: [
      "HMRC_BASE_URI",
      "HMRC_SANDBOX_BASE_URI",
      "RECEIPTS_DYNAMODB_TABLE_NAME",
      "BUNDLE_DYNAMODB_TABLE_NAME",
      "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
      "HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME",
    ],
    logger,
    errorPolicy: "classify",
    processRecord: async (payload, { userId: userSub, requestId }) => {
      const { periodSummary, hmrcResponse, hmrcResponseBody } = await createUkPropertyPeriod(
        payload.nino,
        payload.businessId,
        payload.taxYear,
        {
          fromDate: payload.fromDate,
          toDate: payload.toDate,
          ukFhlProperty: payload.ukFhlProperty,
          ukNonFhlProperty: payload.ukNonFhlProperty,
          income: payload.income,
          expenses: payload.expenses,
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

      const receiptKey = periodSummary?.submissionId || payload.taxYear;
      if (userSub && receiptKey) {
        const timestamp = new Date().toISOString();
        const receiptId = `${timestamp}-${receiptKey}`;
        await recordFiledReceipt({
          userSub,
          receiptId,
          receipt: periodSummary,
          actor: resolveActorClass(),
          receiptKind: "itsa-period-uk-property",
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
        summary: "ITSA UK property quarterly update failed in the background worker",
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
export async function createUkPropertyPeriod(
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

  // The tax year decides which HMRC operation this create actually is - the same fork
  // hmrcItsaSelfEmploymentPeriodPost.js's createSelfEmploymentPeriod makes. 2024-25 and
  // earlier POSTs a new dated period, answering 200 with a submissionId. 2025-26 and later
  // has no separate create: it PUTs the year's running total to the cumulative resource,
  // answering 204 with nothing.
  const submissionModel = resolveItsaSubmissionModel(taxYear);
  const hmrcRequestBody =
    submissionModel === "cumulative"
      ? buildUkPropertyCumulativeRequestBody(periodDetails)
      : buildUkPropertyPeriodRequestBody(periodDetails);

  // hmrcHttpPost/hmrcHttpPut, unlike hmrcHttpGet, do not prepend the HMRC base URI themselves -
  // the caller builds the full URL, the way hmrcVatReturnPost.js's submitVat does.
  const hmrcBase = hmrcAccount === "synthetic" ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
  const hmrcRequestUrl =
    submissionModel === "cumulative"
      ? `${hmrcBase}/individuals/business/property/uk/${nino}/${businessId}/cumulative/${taxYear}`
      : `${hmrcBase}/individuals/business/property/uk/${nino}/${businessId}/period/${taxYear}`;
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
      summary: "ITSA UK property quarterly update rejected by HMRC",
      userSub: auditForUserSub,
      detail: { hmrcStatus: hmrcResponse.status },
    });
    return { hmrcResponse, hmrcResponseBody, periodSummary: null };
  }
  emitSubmissionMetric("ItsaSubmissionSuccess", resolveActorClass());
  await publishActivityEvent({
    event: "itsa-uk-property-period-created",
    summary: "ITSA UK property quarterly update filed",
    userSub: auditForUserSub,
  });
  const { chargeTokenOnSuccess } = await import("../../services/tokenEnforcement.js");
  await chargeTokenOnSuccess(auditForUserSub, "self-employed");
  // Our own response says which model was used and carries the submissionId only when HMRC
  // gave one - the dated create does, the cumulative create-or-amend's 204 does not.
  const periodSummary = {
    model: submissionModel,
    ...(hmrcResponseBody?.submissionId ? { submissionId: hmrcResponseBody.submissionId } : {}),
  };
  return { hmrcResponse, hmrcResponseBody, periodSummary, hmrcRequestUrl };
}
