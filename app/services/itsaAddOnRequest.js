// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/itsaAddOnRequest.js
// The request path every Income Tax add-on route shares (CIS deductions, other income, reliefs):
// the bundle check, the fraud prevention headers, the HMRC token, the asynchronous request that an
// SQS worker completes when HMRC is slow, and the map from HMRC's answer to Submit's. Each route
// file supplies what is its own: the parameters it reads and the one HMRC call it makes.

import { createLogger, context } from "../lib/logger.js";
import {
  extractRequest,
  buildValidationError,
  http200OkResponse,
  http404NotFoundResponse,
  http401UnauthorizedResponse,
  http422UnprocessableEntityResponse,
  http500ServerErrorResponse,
  getHeader,
} from "../lib/httpResponseHelper.js";
import { validateEnv } from "../lib/env.js";
import { refuseOversizedBody } from "../lib/requestBodyLimit.js";
import { isRetriedByQueue, processSqsRecords } from "../lib/sqsWorkerHelper.js";
import { FilingOutcomeUnknownError, filingAcceptedAt, wasFilingUnanswered } from "./hmrcFiling.js";
import { polledFiling } from "./hmrcFilingOutcome.js";
import { processFiling, sendFiling } from "./hmrcFilingSend.js";
import {
  UnauthorizedTokenError,
  validateHmrcAccessToken,
  hmrcHttpGet,
  hmrcHttpPost,
  hmrcHttpPut,
  hmrcHttpDelete,
  extractHmrcAccessTokenFromLambdaEvent,
  http400BadRequestFromHmrcResponse,
  buildHmrcRejectionMessage,
  http403ForbiddenFromHmrcResponse,
  http404NotFoundFromHmrcResponse,
  http500ServerErrorFromHmrcResponse,
  http403ForbiddenFromBundleEnforcement,
  validateFraudPreventionHeaders,
  buildHmrcHeaders,
} from "./hmrcApi.js";
import { enforceBundles } from "./bundleManagement.js";
import { loadCatalogFromRoot, isActivityListedInEnvironment } from "./productCatalog.js";
import { isValidNino, isValidTaxYear } from "../lib/hmrcValidation.js";
import * as asyncApiServices from "./asyncApiServices.js";
import { getAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";
import { filedAnswer } from "./filedAnswer.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../lib/buildFraudHeaders.js";
import { initializeSalt } from "./subHasher.js";
import { publishActivityEvent, resolveActorClass } from "../lib/activityAlert.js";

const logger = createLogger({ source: "app/services/itsaAddOnRequest.js" });

const MAX_WAIT_MS = 25000;
const COMMON_ENV = ["HMRC_BASE_URI", "HMRC_SANDBOX_BASE_URI", "BUNDLE_DYNAMODB_TABLE_NAME", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME"];

/**
 * The parameters every add-on route reads: the NINO, the tax year, the HMRC account and the two
 * sandbox switches. A GET or DELETE carries them in the query; a POST or PUT in the JSON body,
 * which also carries the figures.
 * @param {object} event
 * @param {string[]} errorMessages - each problem found is pushed here
 * @param {{taxYear?: boolean}} [needs] - taxYear: false for a route HMRC keys by the NINO alone
 * @returns {{nino: string, taxYear: string, hmrcAccount: string, testScenario?: string, runFraudPreventionHeaderValidation: boolean, body: object}}
 */
export function addOnParameters(event, errorMessages, { taxYear: needsTaxYear = true } = {}) {
  const method = event?.requestContext?.http?.method ?? "GET";
  let body = {};
  if (method === "POST" || method === "PUT") {
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      errorMessages.push("The request body is not JSON");
    }
  }
  const source = method === "POST" || method === "PUT" ? body : event.queryStringParameters || {};
  const { nino, taxYear, runFraudPreventionHeaderValidation, suspendTemporalValidations } = source;
  if (!nino) errorMessages.push("Missing nino parameter");
  else if (!isValidNino(nino)) errorMessages.push("Invalid nino format");
  if (!taxYear) {
    if (needsTaxYear) errorMessages.push("Missing taxYear parameter");
  } else if (!isValidTaxYear(taxYear)) errorMessages.push("Invalid taxYear format - must be YYYY-YY");

  const hmrcAccount = (getHeader(event.headers, "hmrcAccount") || "").toLowerCase();
  if (hmrcAccount && hmrcAccount !== "synthetic" && hmrcAccount !== "live") {
    errorMessages.push("Invalid hmrcAccount header. Must be either 'synthetic' or 'live' if provided.");
  }
  return {
    nino: nino ? String(nino).replace(/\s+/g, "").toUpperCase() : nino,
    taxYear,
    hmrcAccount,
    testScenario: (event.queryStringParameters || {})["Gov-Test-Scenario"] || source.testScenario,
    runFraudPreventionHeaderValidation: runFraudPreventionHeaderValidation === true || runFraudPreventionHeaderValidation === "true",
    suspendTemporalValidations: suspendTemporalValidations === true || suspendTemporalValidations === "true",
    body,
  };
}

function serializable(hmrcResponse) {
  const headers = hmrcResponse?.headers;
  return {
    ok: Boolean(hmrcResponse?.ok),
    status: hmrcResponse?.status,
    statusText: hmrcResponse?.statusText,
    data: hmrcResponse?.data,
    headers: headers && typeof headers.entries === "function" ? Object.fromEntries(headers.entries()) : headers || {},
  };
}

// Before a create goes a second time, after a try with no answer: a read of what HMRC holds. HMRC has no code for a
// second one of these, and the read cannot say which send made what it shows, so a likely match stops the send with
// the outcome not known, and only a list without one lets it go.
async function refuseSecondCreate({ path, mayHold }, read) {
  let held;
  try {
    held = await read(path);
  } catch (error) {
    logger.warn({ message: "Could not read what HMRC holds before a second create", errorName: error.name });
    throw new FilingOutcomeUnknownError({ reason: "HMRC did not say what it holds after a try with no answer", retryable: true });
  }
  if (!held.ok && held.status !== 404) {
    const reason = `HMRC answered ${held.status} to a read of what it holds after a try with no answer`;
    throw new FilingOutcomeUnknownError({ reason, retryable: isRetriedByQueue(held.status) });
  }
  if (held.ok && mayHold(held.data)) {
    throw new FilingOutcomeUnknownError({ reason: "HMRC holds one like it after a try with no answer", retryable: false });
  }
}

/**
 * One call to an add-on API, made the same way from the ingest handler and the worker, which give it to
 * sendFiling to keep the receipt of a write.
 * @param {object} payload - the request as the ingest handler queued it
 * @param {object} call
 * @param {"GET"|"POST"|"PUT"|"DELETE"} call.method
 * @param {string} call.path - HMRC's path, starting /individuals/
 * @param {string} call.version - the API version HMRC's Accept header names, e.g. "3.0"
 * @param {object} [call.body] - the JSON a write sends
 * @param {(held: object) => boolean} [call.mayHold] - for a create that HMRC takes twice: whether HMRC's answer to a GET of the
 *   same path may show this one
 * @param {string} call.event - the activity event a success publishes
 * @param {string} [call.receiptKind] - for a write, the kind its submission record carries
 * @param {boolean} [call.suspendTemporalValidations] - asks HMRC's sandbox to take a write for a tax year that has not ended; production ignores it
 * @returns {Promise<{result: {hmrcResponse: object, data: object|null}, userSub: string, receiptKind?: string, receipt?: object}>}
 */
export async function callAddOnApi(payload, { method, path, version, body, mayHold, event, receiptKind, suspendTemporalValidations }) {
  const { hmrcAccessToken, govClientHeaders, testScenario, hmrcAccount, userSub, requestId, traceparent, correlationId } = payload;
  if (hmrcAccount === "synthetic" && payload.runFraudPreventionHeaderValidation) {
    try {
      await validateFraudPreventionHeaders(hmrcAccessToken, govClientHeaders, userSub, requestId, traceparent, correlationId);
    } catch (error) {
      logger.error({ message: `Error validating fraud prevention headers: ${error.message}` });
    }
  }

  /* v8 ignore start */
  if (testScenario === "SUBMIT_HMRC_API_HTTP_500" || testScenario === "SUBMIT_HMRC_API_HTTP_503") {
    logger.error({ message: `Simulated HMRC failure for testing scenario: ${testScenario}` });
    return { result: { hmrcResponse: { ok: false, status: testScenario.endsWith("500") ? 500 : 503, headers: {} }, data: null }, userSub };
  }
  /* v8 ignore stop */

  const headers = buildHmrcHeaders(hmrcAccessToken, govClientHeaders, testScenario, requestId, traceparent, correlationId, version);
  if (suspendTemporalValidations) headers["suspend-temporal-validations"] = "true";
  let hmrcResponse;
  let data;
  if (method === "GET") {
    hmrcResponse = await hmrcHttpGet(path, headers, govClientHeaders, testScenario, hmrcAccount, {}, userSub);
    data = hmrcResponse.data;
  } else {
    const base = hmrcAccount === "synthetic" ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
    if (mayHold && wasFilingUnanswered(method, `${base}${path}`)) {
      await refuseSecondCreate({ path, mayHold }, (listPath) =>
        hmrcHttpGet(listPath, headers, govClientHeaders, testScenario, hmrcAccount, {}, userSub),
      );
    }
    const write = { POST: hmrcHttpPost, PUT: hmrcHttpPut, DELETE: hmrcHttpDelete }[method];
    const result =
      method === "DELETE"
        ? await write(`${base}${path}`, headers, govClientHeaders, userSub)
        : await write(`${base}${path}`, headers, govClientHeaders, body, userSub);
    // A write answers with a fetch Response, whose ok and status are getters a spread would drop.
    hmrcResponse = { ...serializable(result.hmrcResponse), data: result.hmrcResponseBody };
    data = result.hmrcResponseBody ?? {};
  }

  const answer = serializable(hmrcResponse);
  if (!answer.ok) return { result: { hmrcResponse: answer, data: null }, userSub };

  await publishActivityEvent({ event, summary: `${event} (${method})`, userSub });
  const result = { hmrcResponse: answer, data };
  if (!receiptKind || !userSub) return { result, userSub };
  return {
    result,
    userSub,
    receiptKind,
    receipt: {
      receiptId: [filingAcceptedAt() ?? new Date().toISOString(), receiptKind, payload.taxYear].filter(Boolean).join("-"),
      receipt: {
        request: body ?? null,
        response: data,
        method,
        taxYear: payload.taxYear,
        correlationId: answer.headers["x-correlationid"] ?? null,
      },
      actor: resolveActorClass(),
      synthetic: hmrcAccount === "synthetic",
    },
  };
}

// The answer to the page: HMRC's data, and for a filing its reference and receipt.
function addOnAnswer(result) {
  const isFiling = Boolean(result?.receiptId || result?.receiptMissing);
  return isFiling ? filedAnswer(result.data, result) : (result?.data ?? null);
}

function hmrcFailureResponse(request, hmrcAccessToken, hmrcResponse, responseHeaders) {
  const status = hmrcResponse.status;
  if (status === 403) return http403ForbiddenFromHmrcResponse(hmrcAccessToken, hmrcResponse, responseHeaders);
  if (status === 404) return http404NotFoundFromHmrcResponse(request, hmrcResponse, responseHeaders);
  if (status === 400) return http400BadRequestFromHmrcResponse(request, hmrcResponse, responseHeaders);
  // HMRC answers a business rule it cannot apply (RULE_REQUEST_CANNOT_BE_FULFILLED and its peers)
  // with 422: the person's request, not a fault, so its code goes back as HMRC gave it.
  if (status === 422) {
    return http422UnprocessableEntityResponse({
      request,
      headers: { ...responseHeaders },
      data: {
        message: buildHmrcRejectionMessage(hmrcResponse.data, "HMRC could not act on the request"),
        hmrcResponseCode: 422,
        responseBody: hmrcResponse.data,
      },
    });
  }
  return http500ServerErrorFromHmrcResponse(request, hmrcResponse, responseHeaders);
}

function answerOfResult({ result, request, requestId, responseHeaders, hmrcAccessToken }) {
  if (result?.hmrcResponse && !result.hmrcResponse.ok)
    return hmrcFailureResponse(request, hmrcAccessToken, result.hmrcResponse, responseHeaders);
  return asyncApiServices.respond({ request, requestId, responseHeaders, data: addOnAnswer(result) });
}

/**
 * The ingest handler of one add-on route.
 * @param {object} route
 * @param {string} route.tableEnv - the environment variable naming the route's async-requests table
 * @param {(event: object, errorMessages: string[]) => object} route.extractParameters - the route's
 *   parameters, built on addOnParameters
 * @param {(payload: object) => Promise<object>} route.send - the route's HMRC call
 * @param {string} [route.activityId] - the catalogue activity that must be listed in this environment; when it is not, the route answers 404
 * @returns {(event: object) => Promise<object>}
 */
export function addOnIngestHandler({ tableEnv, extractParameters, send, activityId }) {
  return async function ingestHandler(event) {
    await initializeSalt();
    await detectVendorPublicIp();
    validateEnv([...COMMON_ENV, tableEnv, "SQS_QUEUE_URL"]);
    const { request, requestId, traceparent, correlationId } = extractRequest(event);
    const oversized = refuseOversizedBody(event, request);
    if (oversized) return oversized;
    const tableName = process.env[tableEnv];

    // A poll of a read may ask HMRC again; a poll of a write reads its stored request.
    const polled = event?.requestContext?.http?.method === "GET" ? null : await polledFiling({ event, request, requestId, tableName });
    if (polled) return polled.answer ?? answerOfResult({ result: polled.result, request, requestId, responseHeaders: {} });

    if (activityId) {
      const activity = loadCatalogFromRoot().activities.find((candidate) => candidate.id === activityId);
      if (!isActivityListedInEnvironment(activity, process.env.ENVIRONMENT_NAME)) {
        return http404NotFoundResponse({
          request,
          message: "Not available in this environment",
          error: { error: "not-available-in-environment" },
        });
      }
    }

    let userSub;
    let bundleIds;
    try {
      ({ userSub, bundleIds } = await enforceBundles(event));
    } catch (error) {
      return http403ForbiddenFromBundleEnforcement(error, request);
    }

    // The API builds a HEAD route beside each GET route, for a page that warms the Lambda.
    if (event?.requestContext?.http?.method === "HEAD") {
      return http200OkResponse({ request, headers: { "Content-Type": "application/json" }, data: {} });
    }

    const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
    const errorMessages = [...(govClientErrorMessages || [])];
    const parameters = extractParameters(event, errorMessages);
    const responseHeaders = { ...govClientHeaders };

    const hmrcAccessToken = await extractHmrcAccessTokenFromLambdaEvent(event);
    if (!hmrcAccessToken) errorMessages.push("Missing Authorization Bearer token");
    if (errorMessages.length > 0) return buildValidationError(request, errorMessages, responseHeaders);
    try {
      validateHmrcAccessToken(hmrcAccessToken);
    } catch (error) {
      if (error instanceof UnauthorizedTokenError) {
        return http401UnauthorizedResponse({ request, headers: { ...responseHeaders }, message: error.message, error: {} });
      }
      return buildValidationError(request, [error.toString()], responseHeaders);
    }

    const testScenario = getHeader(govClientHeaders, "Gov-Test-Scenario") || parameters.testScenario;
    if (testScenario === "SUBMIT_API_HTTP_500") {
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: `Simulated server error for testing scenario: ${testScenario}`,
      });
    }

    const payload = {
      ...parameters,
      hmrcAccessToken,
      govClientHeaders,
      testScenario,
      userSub,
      userEmail: context.get("userEmail") || null,
      requestId,
      traceparent,
      correlationId,
    };
    const waitTimeMs = parseInt(getHeader(event.headers, "x-wait-time-ms") || "0", 10);
    const isInitialRequest = getHeader(event.headers, "x-initial-request") === "true";

    let result = null;
    try {
      const persisted = isInitialRequest ? null : await getAsyncRequest(userSub, requestId, tableName);
      if (persisted?.status === "completed") result = persisted.data;
      else if (persisted?.status === "failed") throw asyncApiServices.storedFailureError(persisted.data);
      else if (!persisted) {
        result = await asyncApiServices.initiateProcessing({
          processor: (queued) => sendFiling({ send: () => send(queued) }),
          userId: userSub,
          requestId,
          traceparent,
          correlationId,
          waitTimeMs,
          payload,
          tableName,
          queueUrl: process.env.SQS_QUEUE_URL,
          maxWaitMs: MAX_WAIT_MS,
        });
      }
      if (!result && waitTimeMs > 0) result = await asyncApiServices.wait({ userId: userSub, requestId, waitTimeMs, tableName });
      if (!result) result = await asyncApiServices.check({ userId: userSub, requestId, tableName });
    } catch (error) {
      const storedAnswer = asyncApiServices.storedFailureAnswer({ error, request, requestId, responseHeaders });
      if (storedAnswer) return storedAnswer;
      if (error instanceof asyncApiServices.RequestFailedError) {
        result = error.data;
      } else {
        logger.error({ message: "Unexpected error in an Income Tax add-on request", error: error.message, stack: error.stack });
        return http500ServerErrorResponse({
          request,
          headers: { ...responseHeaders },
          message: "Internal server error",
          error: error.message,
        });
      }
    }

    return answerOfResult({ result, request, requestId, responseHeaders, hmrcAccessToken });
  };
}

/**
 * The SQS worker of one add-on route: it makes the HMRC call the ingest handler queued, retries a
 * temporary HMRC failure through the queue, and records any other answer for the ingest handler.
 * @param {object} route
 * @param {string} route.tableEnv
 * @param {(payload: object) => Promise<object>} route.send
 * @returns {(event: object) => Promise<object>}
 */
export function addOnWorkerHandler({ tableEnv, send }) {
  return async function workerHandler(event) {
    const asyncRequestsTableName = process.env[tableEnv];
    return processSqsRecords(event, {
      requiredEnv: [...COMMON_ENV, tableEnv],
      logger,
      errorPolicy: "classify",
      filingTableName: asyncRequestsTableName,
      processRecord: async (payload, { userId: userSub, requestId }) => {
        await processFiling({ asyncRequestsTableName, requestId, userSub, send: () => send(payload) });
      },
      onTerminalError: async (error, { userId: userSub, requestId }) => {
        await asyncApiServices.error({ asyncRequestsTableName, requestId, userSub, error });
      },
    });
  };
}

/**
 * The ingest and worker handlers of one add-on route, from its parameters and its HMRC call.
 * @param {object} route
 * @param {string} route.tableEnv - the environment variable naming the route's async-requests table
 * @param {(event: object, errorMessages: string[]) => object} route.extractParameters
 * @param {(payload: object) => object} route.call - the callAddOnApi call for a payload:
 *   { method, path, version, body?, event, receiptKind? }
 * @returns {{send: (payload: object) => Promise<object>, ingestHandler: Function, workerHandler: Function}}
 */
export function defineAddOnRoute({ tableEnv, extractParameters, call }) {
  const send = (payload) => callAddOnApi(payload, call(payload));
  return {
    send,
    ingestHandler: addOnIngestHandler({ tableEnv, extractParameters, send }),
    workerHandler: addOnWorkerHandler({ tableEnv, send }),
  };
}

/** A money figure HMRC takes, 0 to 99,999,999,999.99, rounded to pence; null when blank. */
export function moneyField(value, name, errorMessages, { negative = false } = {}) {
  if (value === undefined || value === null || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  const lowest = negative ? -99999999999.99 : 0;
  if (!Number.isFinite(amount) || amount < lowest || amount > 99999999999.99) {
    errorMessages.push(`${name} must be a number from ${lowest} to 99999999999.99`);
    return null;
  }
  return Math.round(amount * 100) / 100;
}

/** The fields of a body that hold a figure, without the blank ones. */
export function presentFields(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined));
}
