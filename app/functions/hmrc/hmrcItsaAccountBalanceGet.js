// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-45 Read the Income Tax (MTD) account from HMRC
// - **Use when:** a customer's Self Assessment account must be read from HMRC: the balance and its charges, the payments and their allocations, a charge's history, the coding-out amounts and status, or the penalties.
// - **Does:** hmrcItsaAccountBalanceGet, hmrcItsaAccountPaymentsGet, hmrcItsaAccountChargeHistoryGet, hmrcItsaCodingOutAmountsGet, hmrcItsaCodingOutStatusGet and hmrcItsaPenaltiesGet read HMRC's Self Assessment Accounts (MTD) API 4.0 under /accounts/self-assessment/{nino}, each an ingest and SQS worker pair; app/lib/hmrcItsaAccountValidation.js checks the date range and the flags. They read only.
// - **Run:** `GET /api/v1/hmrc/itsa/account/balance`; `GET /api/v1/hmrc/itsa/account/payments`; `GET /api/v1/hmrc/itsa/account/charge-history`; `GET /api/v1/hmrc/itsa/account/coding-out`; `GET /api/v1/hmrc/itsa/account/coding-out-status`; `GET /api/v1/hmrc/itsa/account/penalties`
// - **Entry:** `app/functions/hmrc/hmrcItsaAccountBalanceGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaAccountPaymentsGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaAccountChargeHistoryGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaCodingOutAmountsGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaCodingOutStatusGet.js:ingestHandler`; `app/functions/hmrc/hmrcItsaPenaltiesGet.js:ingestHandler`
// - **Files:** app/functions/hmrc/hmrcItsaAccountBalanceGet.js, app/functions/hmrc/hmrcItsaAccountPaymentsGet.js, app/functions/hmrc/hmrcItsaAccountChargeHistoryGet.js, app/functions/hmrc/hmrcItsaCodingOutAmountsGet.js, app/functions/hmrc/hmrcItsaCodingOutStatusGet.js, app/functions/hmrc/hmrcItsaPenaltiesGet.js, app/lib/hmrcItsaAccountValidation.js, app/unit-tests/functions/hmrcItsaAccountReads.test.js, app/http-simulator/routes/itsa-accounts.js
// - **Keywords:** self assessment accounts, itsa account, balance and transactions, payments and allocations, charge history, coding out, penalties, self-employed-account
// - **Related:** HMRC-18
// @end-capability

// app/functions/hmrc/hmrcItsaAccountBalanceGet.js

import { createLogger, context } from "../../lib/logger.js";
import {
  extractRequest,
  buildValidationError,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http500ServerErrorResponse,
  getHeader,
  serializeResponseHeaders,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { processSqsRecords } from "../../lib/sqsWorkerHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import {
  UnauthorizedTokenError,
  validateHmrcAccessToken,
  hmrcHttpGet,
  extractHmrcAccessTokenFromLambdaEvent,
  http403ForbiddenFromHmrcResponse,
  http404NotFoundFromHmrcResponse,
  http400BadRequestFromHmrcResponse,
  http500ServerErrorFromHmrcResponse,
  http403ForbiddenFromBundleEnforcement,
  validateFraudPreventionHeaders,
  buildHmrcHeaders,
} from "../../services/hmrcApi.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { isValidNino } from "../../lib/hmrcValidation.js";
import { BALANCE_FLAG_NAMES, validateDateRange, validateFlags, clientScopedNino } from "../../lib/hmrcItsaAccountValidation.js";
import * as asyncApiServices from "../../services/asyncApiServices.js";
import { getAsyncRequest } from "../../data/dynamoDbAsyncRequestRepository.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcItsaAccountBalanceGet.js" });

const MAX_WAIT_MS = 25000;
const DEFAULT_WAIT_MS = 0;

// Self Assessment Accounts (MTD) 4.0 - the API version this endpoint requires.
const HMRC_API_VERSION = "4.0";

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/account/balance", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const queryParams = event.queryStringParameters || {};
  const { nino, runFraudPreventionHeaderValidation } = queryParams;
  const { "Gov-Test-Scenario": testScenario } = queryParams;

  if (!nino) errorMessages.push("Missing nino parameter");
  if (nino && !isValidNino(nino)) errorMessages.push("Invalid nino format");

  const params = {
    fromDate: queryParams.fromDate,
    toDate: queryParams.toDate,
    docNumber: queryParams.docNumber,
    ...Object.fromEntries(BALANCE_FLAG_NAMES.map((flag) => [flag, queryParams[flag]])),
  };
  validateDateRange(params.fromDate, params.toDate, errorMessages);
  validateFlags(params, BALANCE_FLAG_NAMES, errorMessages);
  if (params.docNumber && !/^[a-zA-Z0-9]{12}$/.test(params.docNumber))
    errorMessages.push("Invalid docNumber format - must be 12 letters or digits");
  // HMRC answers RULE_INCONSISTENT_QUERY_PARAMS unless open items alone, a date range or a document is asked for.
  if (params.onlyOpenItems !== "true" && !params.fromDate && !params.toDate && !params.docNumber) {
    errorMessages.push("Give fromDate and toDate, or docNumber, unless onlyOpenItems is true");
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
    params,
    testScenario,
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
    "BUNDLE_DYNAMODB_TABLE_NAME",
    "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
    "HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME",
    "SQS_QUEUE_URL",
  ]);

  const { request, requestId, traceparent, correlationId } = extractRequest(event);

  const asyncRequestsTableName = process.env.HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME;
  const sqsQueueUrl = process.env.SQS_QUEUE_URL;

  let errorMessages = [];

  // A practice acting for a client names the client; read early so bundle enforcement runs its
  // practice check.
  const clientId = event.queryStringParameters?.clientId || undefined;

  // Bundle enforcement
  let userSub;
  let bundleIds;
  let client;
  try {
    ({ userSub, bundleIds, client } = await enforceBundles(event, { clientId }));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
  errorMessages = errorMessages.concat(govClientErrorMessages || []);

  // Extract and validate parameters
  const {
    nino: requestedNino,
    params,
    testScenario,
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

  // A client-scoped request sends the NINO on the client's row, never one the request names alone.
  const { nino, refusal } = clientScopedNino({ clientId, client, nino: requestedNino });
  if (refusal) {
    logger.warn({ message: "Client-scoped account read refused", clientId, code: refusal.code });
    return http403ForbiddenResponse({ request, headers: responseHeaders, message: refusal.message, error: { code: refusal.code } });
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

  const govTestScenarioHeader = getHeader(govClientHeaders, "Gov-Test-Scenario") || testScenario;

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
    params,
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
        const { balanceAndTransactions, hmrcResponse } = await getItsaAccountBalance(
          payload.nino,
          payload.params,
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
          data: hmrcResponse.data,
          headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
        };
        return { balanceAndTransactions, hmrcResponse: serializableHmrcResponse };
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
      logger.error({
        message: "Unexpected error during account balance retrieval",
        error: error.message,
        stack: error.stack,
      });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Internal server error",
        error: error.message,
      });
    }
  }

  // Map HMRC error responses to our HTTP responses
  if (result && result.hmrcResponse && !result.hmrcResponse.ok) {
    const status = result.hmrcResponse.status;
    if (status === 403) return http403ForbiddenFromHmrcResponse(hmrcAccessToken, result.hmrcResponse, responseHeaders);
    if (status === 404) return http404NotFoundFromHmrcResponse(request, result.hmrcResponse, responseHeaders);
    if (status === 400) return http400BadRequestFromHmrcResponse(request, result.hmrcResponse, responseHeaders);
    return http500ServerErrorFromHmrcResponse(request, result.hmrcResponse, responseHeaders);
  }

  return asyncApiServices.respond({
    request,
    requestId,
    responseHeaders,
    data: result ? result.balanceAndTransactions : null,
  });
}

// SQS worker Lambda ingestHandler function
export async function workerHandler(event) {
  const asyncRequestsTableName = process.env.HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME;

  return processSqsRecords(event, {
    requiredEnv: [
      "HMRC_BASE_URI",
      "HMRC_SANDBOX_BASE_URI",
      "BUNDLE_DYNAMODB_TABLE_NAME",
      "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
      "HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME",
    ],
    logger,
    errorPolicy: "classify",
    processRecord: async (payload, { userId: userSub, requestId }) => {
      const { balanceAndTransactions, hmrcResponse } = await getItsaAccountBalance(
        payload.nino,
        payload.params,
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
        data: hmrcResponse.data,
        headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
      };

      const result = { balanceAndTransactions, hmrcResponse: serializableHmrcResponse };

      if (!hmrcResponse.ok) {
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

      await asyncApiServices.complete({
        asyncRequestsTableName,
        requestId,
        userSub,
        result,
      });

      logger.info({ message: "Successfully processed SQS message", requestId });
    },
    onTerminalError: async (error, { userId: userSub, requestId }) => {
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
export async function getItsaAccountBalance(
  nino,
  params,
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

  const hmrcRequestUrl = `/accounts/self-assessment/${nino}/balance-and-transactions`;
  let hmrcResponse = {};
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
    hmrcResponse = await hmrcHttpGet(
      hmrcRequestUrl,
      hmrcRequestHeaders,
      govClientHeaders,
      testScenario,
      hmrcAccount,
      params,
      auditForUserSub,
    );
  }

  if (!hmrcResponse.ok) {
    return { hmrcResponse, balanceAndTransactions: null };
  }
  await publishActivityEvent({
    event: "itsa-account-balance-queried",
    summary: "ITSA account balance and transactions retrieved",
    userSub: auditForUserSub,
  });
  return { hmrcResponse, balanceAndTransactions: hmrcResponse.data, hmrcRequestUrl };
}
