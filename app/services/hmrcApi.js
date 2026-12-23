// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-29 Call the HMRC API
// - **Use when:** a Lambda or browser page must call an HMRC endpoint and classify the response.
// - **Does:** app/services/hmrcApi.js builds HMRC request headers and issues hmrcHttpGet, hmrcHttpPost, hmrcHttpPut and hmrcHttpDelete, all through sendToHmrc, the one send path to HMRC. sendToHmrc refuses a production request that has no Gov-Client-Connection-Method, counts every send and every request with a missing fraud-prevention header as a Submit/HmrcSend metric, and writes one outbound call record for each attempt. It classifies HMRC error responses into the application's own 401, 403, 404 and 500 responses. hmrc-service.js is its browser counterpart, wrapping every HMRC endpoint behind one authorizedFetch-based client.
// - **Run:** `import { hmrcHttpGet, hmrcHttpPost } from "app/services/hmrcApi.js"`; `import from "web/public/lib/services/hmrc-service.js"`
// - **Entry:** `app/services/hmrcApi.js:hmrcHttpGet`; `app/services/hmrcApi.js:sendToHmrc`; `app/services/hmrcApi.js:validateHmrcAccessToken`; `web/public/lib/services/hmrc-service.js`
// - **Files:** app/services/hmrcApi.js, app/unit-tests/services/hmrcApi.test.js, app/unit-tests/services/hmrcSendPath.test.js, web/public/lib/services/hmrc-service.js, web/unit-tests/hmrc-service.test.js
// - **Keywords:** hmrc http client, send path, fraud prevention header violation, error classification, access token validation, authorizedfetch, hmrc-service
// - **Related:** HMRC-25, HMRC-30, OPS-164
// @end-capability

// app/services/hmrcApi.js

import { v4 as uuidv4 } from "uuid";
import { createLogger, context } from "../lib/logger.js";
import { BundleEntitlementError, BundleAuthorizationError } from "./bundleManagement.js";
import {
  http400BadRequestResponse,
  http500ServerErrorResponse,
  http403ForbiddenResponse,
  http404NotFoundResponse,
  http401UnauthorizedResponse,
} from "../lib/httpResponseHelper.js";
import { grantAccessTokenFromEvent, HMRC_GRANT_NOT_USABLE } from "../lib/mcpHmrcGrantAccess.js";
import { putHmrcApiRequest } from "../data/dynamoDbHmrcApiRequestRepository.js";
import { checkFraudPreventionHeaderRules } from "../lib/fraudPreventionHeaderRules.js";
import { emitMetric } from "../lib/emfMetrics.js";
import { integrationPathTemplate } from "../lib/dataMasking.js";
import { HMRC_PRODUCTION_HOST, HMRC_SANDBOX_HOST, hmrcCallTarget } from "../lib/hmrcHosts.js";
import { callActorClass, integrationApi, recordedFetch, recordIntegrationCall } from "../lib/integrationCalls.js";
import { enqueueFraudPreventionHeaderCheck } from "../lib/fraudPreventionHeaderCheckQueue.js";

/**
 * Get a header value case-insensitively from a headers object.
 * @param {object} headers - The headers object
 * @param {string} name - The header name to look for
 * @returns {string|null} The header value or null if not found
 */
function getHeader(headers, name) {
  if (!headers || !name) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerName) {
      return value;
    }
  }
  return null;
}
import { getHmrcErrorMessage, extractHmrcErrorCode } from "../lib/hmrcValidation.js";
import { loggedQueryOf, loggedUrlOf } from "../lib/loggedPath.js";
import { keptFilingAnswer, markFilingSent, settleFilingAnswer, settleFilingSendError } from "./hmrcFiling.js";

const logger = createLogger({ source: "app/services/hmrcApi.js" });

export function getHmrcBaseUrl(hmrcAccount) {
  const isSynthetic = hmrcAccount === "synthetic";
  const base = isSynthetic ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
  if (!base || String(base).trim() === "") {
    throw new Error(`Missing required environment variable ${isSynthetic ? "HMRC_SANDBOX_BASE_URI" : "HMRC_BASE_URI"}`);
  }
  return base;
}

const HMRC_OAUTH_TOKEN_PATH = "/oauth/token";
const CONNECTION_METHOD_HEADER = "Gov-Client-Connection-Method";
export const HMRC_SEND_METRICS_NAMESPACE = "Submit/HmrcSend";
export const HMRC_SEND_METRIC = "HmrcSend";
export const HMRC_FRAUD_HEADER_VIOLATION_METRIC = "HmrcFraudHeaderViolation";
export const HMRC_FRAUD_HEADER_RULE_FAILURE_METRIC = "HmrcFraudHeaderRuleFailure";

// Headers buildFraudHeaders sets on the server for every request. Gov-Client-Multi-Factor is
// absent for a password-only sign-in, Gov-Vendor-License-IDs is omitted on purpose (HMRC
// confirmed), and Gov-Client-Browser-Do-Not-Track is sent only by browsers that expose it, so
// none of the three is required.
const SERVER_BUILT_REQUIRED_HEADERS = [
  "Gov-Client-Public-IP",
  "Gov-Client-Public-Port",
  "Gov-Client-User-IDs",
  "Gov-Vendor-Forwarded",
  "Gov-Vendor-Product-Name",
  "Gov-Vendor-Public-IP",
  "Gov-Vendor-Version",
];
const BROWSER_SENT_REQUIRED_HEADERS = [
  "Gov-Client-Browser-JS-User-Agent",
  "Gov-Client-Device-ID",
  "Gov-Client-Public-IP-Timestamp",
  "Gov-Client-Screens",
  "Gov-Client-Timezone",
  "Gov-Client-Window-Size",
];
// The stdio MCP server reads these from its own machine. It has no window, so
// Gov-Client-Window-Size waits on HMRC's answer about a process with no user interface.
const STDIO_SENT_REQUIRED_HEADERS = [
  "Gov-Client-Device-ID",
  "Gov-Client-Local-IPs",
  "Gov-Client-Local-IPs-Timestamp",
  "Gov-Client-MAC-Addresses",
  "Gov-Client-Public-IP-Timestamp",
  "Gov-Client-Screens",
  "Gov-Client-Timezone",
  "Gov-Client-User-Agent",
];
// The hosted MCP endpoint receives no device data from an AI client. The device headers on HMRC's
// other-via-server page wait on HMRC's answer about a server that we host and a client calls.
const HOSTED_SENT_REQUIRED_HEADERS = ["Gov-Client-Public-IP-Timestamp"];
const REQUIRED_HEADERS_BY_CONNECTION_METHOD = {
  WEB_APP_VIA_SERVER: [...SERVER_BUILT_REQUIRED_HEADERS, ...BROWSER_SENT_REQUIRED_HEADERS],
  DESKTOP_APP_VIA_SERVER: [...SERVER_BUILT_REQUIRED_HEADERS, ...STDIO_SENT_REQUIRED_HEADERS],
  OTHER_VIA_SERVER: [...SERVER_BUILT_REQUIRED_HEADERS, ...HOSTED_SENT_REQUIRED_HEADERS],
};

export class HmrcFraudPreventionHeadersMissingError extends Error {
  constructor() {
    super(
      "This request was not sent to HMRC because the information HMRC requires about your connection was missing. Reload the page and try again.",
    );
    this.name = "HmrcFraudPreventionHeadersMissingError";
  }
}

function isPresentHeaderValue(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  return text !== "" && text !== "undefined" && text !== "null";
}

// Names of the headers that carry a usable value, lower-cased, whatever the case or container
// (plain object or Headers) the caller used.
function presentHeaderValues(headers) {
  const present = new Map();
  if (!headers) return present;
  const entries =
    typeof headers.forEach === "function" && typeof headers.get === "function" ? [...headers.entries()] : Object.entries(headers);
  for (const [name, value] of entries) {
    if (isPresentHeaderValue(value)) present.set(name.toLowerCase(), String(value).trim());
  }
  return present;
}

export function missingFraudPreventionHeaders(headers) {
  const present = presentHeaderValues(headers);
  const connectionMethod = present.get(CONNECTION_METHOD_HEADER.toLowerCase());
  if (!connectionMethod) return { connectionMethod: undefined, missing: [CONNECTION_METHOD_HEADER] };
  const required = REQUIRED_HEADERS_BY_CONNECTION_METHOD[connectionMethod] ?? REQUIRED_HEADERS_BY_CONNECTION_METHOD.WEB_APP_VIA_SERVER;
  return { connectionMethod, missing: required.filter((name) => !present.has(name.toLowerCase())) };
}

function classifyHmrcTarget(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === HMRC_PRODUCTION_HOST) {
      return { kind: parsed.pathname === HMRC_OAUTH_TOKEN_PATH ? "exempt" : "production", path: integrationPathTemplate(parsed.pathname) };
    }
    if (parsed.hostname === HMRC_SANDBOX_HOST) {
      return { kind: parsed.pathname === HMRC_OAUTH_TOKEN_PATH ? "exempt" : "sandbox", path: integrationPathTemplate(parsed.pathname) };
    }
  } catch {
    // An unparsable URL is not an HMRC host; fetch reports it.
  }
  return { kind: "other" };
}

// HMRC's 429 refuses a request without acting on it, so the send waits and makes it once more:
// for the Retry-After HMRC gives when it is short enough, else for a short backoff.
export const HMRC_RATE_LIMIT_BACKOFF_MS = 1000;
export const HMRC_RATE_LIMIT_LONGEST_WAIT_MS = 5000;

/**
 * How long to wait before the one retry of a 429, from its Retry-After (seconds or an HTTP date),
 * or null when HMRC asks for a longer wait than a request can hold.
 * @param {string|null|undefined} retryAfter
 * @param {number} [now]
 * @returns {number|null}
 */
export function rateLimitWaitMs(retryAfter, now = Date.now()) {
  const value = String(retryAfter ?? "").trim();
  if (!value) return HMRC_RATE_LIMIT_BACKOFF_MS;
  const waitMs = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  if (Number.isNaN(waitMs)) return HMRC_RATE_LIMIT_BACKOFF_MS;
  if (waitMs > HMRC_RATE_LIMIT_LONGEST_WAIT_MS) return null;
  return Math.max(waitMs, 0);
}

/**
 * The one place the service sends a request to HMRC. A request to the HMRC production API with
 * no Gov-Client-Connection-Method is refused before it leaves. A request that lacks another
 * required fraud-prevention header is sent and counted, so a browser that withholds one header
 * never stops a filing. HMRC production and sandbox sends are counted; other hosts (the
 * simulator) and the OAuth token path are sent without a metric. Every attempt, a refusal
 * included, writes one outbound call record. A 429 is sent once more after rateLimitWaitMs.
 */
export async function sendToHmrc(url, init = {}) {
  const target = classifyHmrcTarget(url);
  const method = init.method || "GET";
  const call = { org: "hmrc", target: hmrcCallTarget(url), api: integrationApi(method, url), actor: callActorClass() };
  if (target.kind === "production" || target.kind === "sandbox") {
    const { refused, fph } = checkFraudPreventionHeaders(target, init);
    call.fph = fph;
    if (refused) {
      await recordIntegrationCall({
        ...call,
        url,
        method,
        startedAt: new Date(),
        durationMs: 0,
        outcome: "refused",
        requestHeaders: init.headers,
        requestBody: init.body,
      });
      throw new HmrcFraudPreventionHeadersMissingError();
    }
    // Best effort, and not awaited: the send runs while the HMRC call is in flight, so a slow or
    // failed queue never delays or fails the customer's request.
    void enqueueFraudPreventionHeaderCheck({ api: call.api, headers: init.headers });
  }
  for (let attempt = 1; ; attempt++) {
    const response = await recordedFetch(url, init, call);
    if (response.status !== 429 || attempt === 2) return response;
    const waitMs = rateLimitWaitMs(getHeader(response.headers, "Retry-After"));
    if (waitMs === null) return response;
    logger.warn({ message: "HMRC answered 429; sending once more after a wait", api: call.api, waitMs });
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

function checkFraudPreventionHeaders(target, init) {
  const { connectionMethod, missing } = missingFraudPreventionHeaders(init.headers);
  const dimensions = {
    Environment: process.env.ENVIRONMENT_NAME || "unknown",
    HmrcHost: target.kind,
  };
  const refused = !connectionMethod && target.kind === "production";
  emitMetric({ namespace: HMRC_SEND_METRICS_NAMESPACE, metricName: HMRC_SEND_METRIC, dimensions });
  if (missing.length > 0) {
    emitMetric({ namespace: HMRC_SEND_METRICS_NAMESPACE, metricName: HMRC_FRAUD_HEADER_VIOLATION_METRIC, dimensions });
    logger.warn({
      message: "HMRC request is missing fraud prevention headers",
      host: target.kind === "production" ? HMRC_PRODUCTION_HOST : HMRC_SANDBOX_HOST,
      path: target.path,
      method: init.method || "GET",
      connectionMethod: connectionMethod ?? null,
      missingHeaders: missing,
      refused,
    });
  }
  const rulesFailed = [...missing.map((name) => `${name}:missing`), ...checkFraudPreventionHeaderRules(init.headers, connectionMethod)];
  if (rulesFailed.length > missing.length) {
    const ruleFailures = rulesFailed.slice(missing.length);
    emitMetric({ namespace: HMRC_SEND_METRICS_NAMESPACE, metricName: HMRC_FRAUD_HEADER_RULE_FAILURE_METRIC, dimensions });
    logger.warn({
      message: "HMRC request has fraud prevention headers that break a format rule",
      host: target.kind === "production" ? HMRC_PRODUCTION_HOST : HMRC_SANDBOX_HOST,
      path: target.path,
      method: init.method || "GET",
      connectionMethod: connectionMethod ?? null,
      ruleFailures,
    });
  }
  return { refused, fph: { rules: rulesFailed.length > 0 ? "fail" : "pass", rulesFailed } };
}

async function auditHmrcRequest(auditForUserSub, { url, httpRequest, httpResponse, duration }) {
  const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
  try {
    await putHmrcApiRequest(userSubOrUuid, { url, httpRequest, httpResponse, duration });
  } catch (auditError) {
    logger.error({
      message: "Error auditing HMRC API request/response to DynamoDB",
      error: auditError.message,
      stack: auditError.stack,
    });
  }
}

// A call that ended without an HMRC response (timeout, network error, refusal) still leaves a record.
function failedHttpResponse(error) {
  return { statusCode: 0, headers: {}, body: { error: error?.message ?? String(error), name: error?.name ?? "Error" } };
}

export function buildHmrcHeaders(
  accessToken,
  govClientHeaders = {},
  testScenario = undefined,
  requestId = undefined,
  traceparent = undefined,
  correlationId = undefined,
  apiVersion = "1.0",
) {
  const headers = {
    "Content-Type": "application/json",
    "Accept": `application/vnd.hmrc.${apiVersion}+json`,
    "Authorization": `Bearer ${accessToken}`,
    "x-request-id": requestId,
    "traceparent": traceparent,
    "x-correlationid": correlationId,
    ...govClientHeaders,
  };

  // Add Gov-Test-Scenario header // && isSyntheticBase(getHmrcBaseUrl()) if provided and we're in synthetic mode
  if (testScenario) {
    headers["Gov-Test-Scenario"] = testScenario;
  }

  return headers;
}

export class UnauthorizedTokenError extends Error {
  constructor(message = "Unauthorized - invalid or expired HMRC access token") {
    super(message);
    this.name = "UnauthorizedTokenError";
  }
}

// The HMRC access token a request carries. A request that names a grant (the x-mcp-hmrc-grant
// header, or an Authorization bearer shaped like a grant id) gets that grant's token, or
// HMRC_GRANT_NOT_USABLE when the grant does not open. Any other bearer value gives null.
export async function extractHmrcAccessTokenFromLambdaEvent(event) {
  return grantAccessTokenFromEvent(event);
}

export function validateHmrcAccessToken(hmrcAccessToken) {
  // Test hook to force Unauthorized for coverage
  if (process.env.TEST_FORCE_UNAUTHORIZED_TOKEN === "true") {
    throw new UnauthorizedTokenError();
  }
  if (hmrcAccessToken === HMRC_GRANT_NOT_USABLE) {
    throw new UnauthorizedTokenError("Unauthorized - the HMRC sign-in has expired or does not exist");
  }
  // Validate access token format
  const tokenValidation = {
    hasAccessToken: !!hmrcAccessToken,
    accessTokenLength: hmrcAccessToken ? hmrcAccessToken.length : 0,
    isValidFormat: hmrcAccessToken && typeof hmrcAccessToken === "string" && hmrcAccessToken.length > 10,
  };
  logger.info({
    message: "Validating access token",
    tokenValidation,
  });
  if (!hmrcAccessToken || typeof hmrcAccessToken !== "string" || hmrcAccessToken.length < 2) {
    logger.error({
      message: "Invalid access token provided",
      tokenValidation,
      error: "Access token is missing, not a string, or too short",
    });
    // Keep existing behavior for tests: throw a generic Error to produce HTTP 400
    throw new Error("Invalid access token provided");
  }
}

/**
 * Validate fraud prevention headers for synthetic HMRC accounts.
 * Calls the HMRC Test Fraud Prevention Headers API to validate headers before making actual API calls.
 *
 * This is a fire-and-forget validation that logs results but does not block the main API request.
 * The validation helps identify header issues during development and testing.
 *
 * @param {string} accessToken - HMRC OAuth access token
 * @param {Object} govClientHeaders - Gov-Client-* fraud prevention headers
 * @param {string|null} auditForUserSub - User sub for auditing to DynamoDB
 * @param {string|null} requestId - Optional request ID to use for the validation request
 * @param {string|null} traceparent - Optional traceparent header for distributed tracing
 * @param {string|null} correlationId - Optional correlation ID for tracing
 * @returns {Promise<Object>} Validation result with isValid flag and response details
 */
export async function validateFraudPreventionHeaders(
  accessToken,
  govClientHeaders = {},
  auditForUserSub = null,
  requestId = undefined,
  traceparent = undefined,
  correlationId = undefined,
) {
  const hmrcBase = process.env.HMRC_SANDBOX_BASE_URI || "https://test-api.service.hmrc.gov.uk";
  const validationUrl = `${hmrcBase}/test/fraud-prevention-headers/validate`;
  const nonValidatedHeaders = ["gov-test-scenario"];
  const govClientHeadersWithoutNonValidated = Object.fromEntries(
    Object.entries(govClientHeaders).filter(([key]) => !nonValidatedHeaders.includes(key.toLowerCase())),
  );
  const headers = {
    "Accept": "application/vnd.hmrc.1.0+json",
    "Authorization": `Bearer ${accessToken}`,
    ...govClientHeadersWithoutNonValidated,
    "x-request-id": requestId,
    "traceparent": traceparent,
    "x-correlationid": correlationId,
  };

  logger.info({
    message: `Validating fraud prevention headers`,
    url: validationUrl,
    headers: Object.keys(govClientHeaders),
  });

  // Prepare request object and capture duration
  const httpRequest = { method: "GET", headers };
  let duration = 0;
  const controller = new AbortController();
  const timeoutMs = 20000;
  const timeout = setTimeout(() => controller.abort(), Number(timeoutMs));

  try {
    const startTime = Date.now();
    const response = await recordedFetch(
      validationUrl,
      { method: "GET", headers, signal: controller.signal },
      { org: "hmrc", target: "test", api: integrationApi("GET", validationUrl), actor: callActorClass() },
    );
    duration = Date.now() - startTime;

    const responseBody = await response.json().catch(() => ({}));

    // Normalise response headers to a plain object (Headers is not marshallable)
    let responseHeadersObj = {};
    try {
      if (response && typeof response.headers?.forEach === "function") {
        response.headers.forEach((value, key) => {
          responseHeadersObj[key] = value;
        });
      } else if (response?.headers && typeof response.headers === "object") {
        responseHeadersObj = { ...response.headers };
      }
    } catch (error) {
      logger.error({
        message: "Error normalizing HMRC response headers",
        error: error.message,
        stack: error.stack,
      });
    }

    logger.info({
      message: `Fraud prevention header validation response`,
      status: response.status,
      code: responseBody.code,
      validationMessage: responseBody.message,
    });

    // Log any errors or warnings from the validation
    if (responseBody.errors && responseBody.errors.length > 0) {
      logger.warn({
        message: "Fraud prevention header validation errors",
        errors: responseBody.errors,
      });
    }
    if (responseBody.warnings && responseBody.warnings.length > 0) {
      logger.warn({
        message: "Fraud prevention header validation warnings",
        warnings: responseBody.warnings,
      });
    }

    // Audit request/response to DynamoDB
    const httpResponse = {
      statusCode: response.status,
      headers: responseHeadersObj,
      body: responseBody,
    };
    const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
    try {
      await putHmrcApiRequest(userSubOrUuid, { url: validationUrl, httpRequest, httpResponse, duration });
      // await new Promise((resolve) => setTimeout(resolve, 100)); // 100ms delay
    } catch (auditError) {
      logger.error({
        message: "Error auditing HMRC API request/response to DynamoDB",
        error: auditError.message,
        stack: auditError.stack,
      });
    }

    return {
      isValid: response.ok && responseBody.code === "VALID_HEADERS",
      response: responseBody,
      status: response.status,
    };
  } catch (error) {
    clearTimeout(timeout);
    logger.error({
      message: "Error validating fraud prevention headers",
      error: error.message,
      stack: error.stack,
    });
    // Optionally audit failed attempt even if fetch throws before response
    const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
    try {
      await putHmrcApiRequest(userSubOrUuid, {
        url: validationUrl,
        httpRequest,
        httpResponse: { statusCode: 0, headers: {}, body: { error: error.message } },
        duration,
      });
      // await new Promise((resolve) => setTimeout(resolve, 100)); // 100ms delay
    } catch (auditError) {
      logger.error({
        message: "Error auditing HMRC API request/response to DynamoDB",
        error: auditError.message,
        stack: auditError.stack,
      });
    }
    // Don't fail the main request if validation fails
    return {
      isValid: false,
      error: error.message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// The top-level field names of an HMRC answer, for a log line: the answer itself goes only to the
// audit record, because it holds a customer's figures, periods and references.
function responseFieldsOf(body) {
  if (Array.isArray(body)) return ["[array]"];
  return body && typeof body === "object" ? Object.keys(body) : [];
}

export async function hmrcHttpGet(
  endpoint,
  hmrcRequestHeaders,
  govClientHeaders,
  testScenario = null,
  hmrcAccount,
  queryParams = {},
  auditForUserSub,
) {
  const baseUrl = getHmrcBaseUrl(hmrcAccount);
  // Sanitize query params: drop undefined, null, and blank strings
  const cleanParams = Object.fromEntries(
    Object.entries(queryParams || {}).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== ""),
  );
  const queryString = new URLSearchParams(cleanParams).toString();
  // eslint-disable-next-line sonarjs/no-nested-template-literals
  const hmrcRequestUrl = `${baseUrl}${endpoint}${queryString ? `?${queryString}` : ""}`;
  const httpRequest = {
    method: "GET",
    headers: {
      ...hmrcRequestHeaders,
      ...govClientHeaders,
      ...(context.get("requestId") ? { "x-request-id": context.get("requestId") } : {}),
      ...(context.get("amznTraceId") ? { "x-amzn-trace-id": context.get("amznTraceId") } : {}),
      ...(context.get("traceparent") ? { traceparent: context.get("traceparent") } : {}),
    },
  };
  // Ensure x-correlationid is set; prefer existing header, otherwise mirror requestId/correlationId from context
  if (!getHeader(httpRequest.headers, "x-correlationid")) {
    const cid = context.get("correlationId") || context.get("requestId");
    if (cid) httpRequest.headers["x-correlationid"] = cid;
  }

  logger.info({
    message: `Request to GET ${loggedUrlOf(hmrcRequestUrl)}`,
    url: loggedUrlOf(hmrcRequestUrl),
    ...httpRequest,
    testScenario,
    environment: {
      hmrcBase: baseUrl,
      // nodeEnv: process.env.NODE_ENV,
    },
  });

  let duration;
  let hmrcResponse;
  const timeoutMs = hmrcRequestTimeoutMillis(HMRC_WORKER_READ_TIMEOUT_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const startTime = Date.now();
  try {
    hmrcResponse = await sendToHmrc(hmrcRequestUrl, { ...httpRequest, signal: controller.signal });
    duration = Date.now() - startTime;
  } catch (error) {
    await auditHmrcRequest(auditForUserSub, {
      url: hmrcRequestUrl,
      httpRequest,
      httpResponse: failedHttpResponse(error),
      duration: Date.now() - startTime,
    });
    throw toHmrcTimeoutError(error, "GET", hmrcRequestUrl, timeoutMs);
  } finally {
    clearTimeout(timeout);
  }

  const hmrcResponseBody = await hmrcResponse.json().catch(() => ({}));

  // Normalise response headers to a plain object (Headers is not marshallable)
  let responseHeadersObj = {};
  try {
    if (hmrcResponse && typeof hmrcResponse.headers?.forEach === "function") {
      hmrcResponse.headers.forEach((value, key) => {
        responseHeadersObj[key] = value;
      });
    } else if (hmrcResponse?.headers && typeof hmrcResponse.headers === "object") {
      responseHeadersObj = { ...hmrcResponse.headers };
    }
  } catch (error) {
    logger.error({
      message: "Error normalizing HMRC response headers",
      error: error.message,
      stack: error.stack,
    });
  }

  logger.info({
    message: `Response from GET ${loggedUrlOf(hmrcRequestUrl)}`,
    url: loggedUrlOf(hmrcRequestUrl),
    status: hmrcResponse.status,
    responseFields: responseFieldsOf(hmrcResponseBody),
  });

  const httpResponse = {
    statusCode: hmrcResponse.status,
    headers: responseHeadersObj,
    body: hmrcResponseBody,
  };
  const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
  try {
    await putHmrcApiRequest(userSubOrUuid, { url: hmrcRequestUrl, httpRequest, httpResponse, duration });
  } catch (auditError) {
    logger.error({
      message: "Error auditing HMRC API request/response to DynamoDB",
      error: auditError.message,
      stack: auditError.stack,
    });
  }

  return {
    ok: hmrcResponse.ok,
    status: hmrcResponse.status,
    data: hmrcResponseBody,
    response: hmrcResponse,
  };
}

// An API Gateway request is cut at 29 s and the ingest Lambda at 28 s. A call to HMRC made
// inline in an ingest Lambda is aborted at 25 s, leaving time to audit the call and answer JSON.
export const HMRC_INGEST_REQUEST_TIMEOUT_MS = 25000;
// An SQS worker Lambda has its own, longer timeout, and a call in it waits at most this long.
const HMRC_WORKER_READ_TIMEOUT_MS = 115000;
const HMRC_WORKER_WRITE_TIMEOUT_MS = 295000;

export class HmrcTimeoutError extends Error {
  constructor(method, url, timeoutMs) {
    super(`HMRC did not answer ${method} ${loggedUrlOf(url)} within ${timeoutMs} ms`);
    this.name = "HmrcTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

// What a worker keeps of its own time after a call to HMRC, to audit the call and store its outcome.
const WORKER_TIME_AFTER_HMRC_MS = 10000;

// Less time than this for a call to HMRC is no time to answer it, so the message goes back to the queue for a full run.
const LEAST_HMRC_CALL_MS = 5000;

/** The worker's run has no time left for a call to HMRC, which has not gone. The queue delivers the message again. */
class WorkerTimeSpentError extends Error {
  constructor() {
    super("The worker's run has no time left for a call to HMRC");
    this.name = "WorkerTimeSpentError";
    this.retryable = true;
  }
}

// A worker Lambda that stops before its call does stores nothing, and the queue then sends the filing
// again: the call ends first. WORKER_TIMEOUT_MS is the Lambda's own limit, from its stack, and what the run did before
// this call (a header check, a read, another message of the batch) has come off it.
function hmrcRequestTimeoutMillis(workerTimeoutMillis) {
  if (!context.get("sqsWorker")) return HMRC_INGEST_REQUEST_TIMEOUT_MS;
  const lambdaTimeoutMillis = Number(process.env.WORKER_TIMEOUT_MS ?? "") || Infinity;
  const now = Date.now();
  const spentMillis = now - (context.get("workerStartedAt") ?? now);
  const leftMillis = lambdaTimeoutMillis - spentMillis - WORKER_TIME_AFTER_HMRC_MS;
  if (leftMillis < LEAST_HMRC_CALL_MS) throw new WorkerTimeSpentError();
  return Math.min(workerTimeoutMillis, leftMillis);
}

function toHmrcTimeoutError(error, method, url, timeoutMs) {
  return error?.name === "AbortError" ? new HmrcTimeoutError(method, url, timeoutMs) : error;
}

export async function hmrcHttpPost(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub) {
  return hmrcHttpWriteRequest("POST", hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub);
}

export async function hmrcHttpPut(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub) {
  return hmrcHttpWriteRequest("PUT", hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub);
}

export async function hmrcHttpDelete(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, auditForUserSub) {
  return hmrcHttpWriteRequest("DELETE", hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, undefined, auditForUserSub);
}

async function hmrcHttpWriteRequest(method, hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub) {
  let hmrcResponse;
  const httpRequest = {
    method,
    headers: {
      ...hmrcRequestHeaders,
      ...govClientHeaders,
      ...(context.get("requestId") ? { "x-request-id": context.get("requestId") } : {}),
      ...(context.get("amznTraceId") ? { "x-amzn-trace-id": context.get("amznTraceId") } : {}),
      ...(context.get("traceparent") ? { traceparent: context.get("traceparent") } : {}),
    },
    body: JSON.stringify(hmrcRequestBody),
  };
  // Ensure x-correlationid is set; prefer existing header, otherwise mirror requestId/correlationId from context
  if (!getHeader(httpRequest.headers, "x-correlationid")) {
    const cid = context.get("correlationId") || context.get("requestId");
    if (cid) httpRequest.headers["x-correlationid"] = cid;
  }

  logger.info({
    message: `Request to ${method} ${loggedUrlOf(hmrcRequestUrl)}`,
    url: loggedUrlOf(hmrcRequestUrl),
    ...httpRequest,
  });

  const kept = keptFilingAnswer(method, hmrcRequestUrl);
  if (kept) return kept;
  const timeoutMs = hmrcRequestTimeoutMillis(HMRC_WORKER_WRITE_TIMEOUT_MS);
  await markFilingSent(method, hmrcRequestUrl);

  let duration;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const startTime = Date.now();
  try {
    hmrcResponse = await sendToHmrc(hmrcRequestUrl, { ...httpRequest, signal: controller.signal });
    duration = Date.now() - startTime;
  } catch (error) {
    await settleFilingSendError({ method, url: hmrcRequestUrl, error });
    await auditHmrcRequest(auditForUserSub, {
      url: hmrcRequestUrl,
      httpRequest,
      httpResponse: failedHttpResponse(error),
      duration: Date.now() - startTime,
    });
    throw toHmrcTimeoutError(error, method, hmrcRequestUrl, timeoutMs);
  } finally {
    clearTimeout(timeout);
  }
  // HMRC's amend-period-summary PUT returns 204 with no body, unlike every other write
  // endpoint here - fall back to {} rather than let response.json() throw on an empty body.
  const hmrcResponseBody = await hmrcResponse.json().catch(() => ({}));

  // Normalise response headers to a plain object (Headers is not marshallable)
  let responseHeadersObj = {};
  try {
    if (hmrcResponse && typeof hmrcResponse.headers?.forEach === "function") {
      hmrcResponse.headers.forEach((value, key) => {
        responseHeadersObj[key] = value;
      });
    } else if (hmrcResponse?.headers && typeof hmrcResponse.headers === "object") {
      responseHeadersObj = { ...hmrcResponse.headers };
    }
  } catch (error) {
    logger.error({
      message: "Error normalizing HMRC response headers",
      error: error.message,
      stack: error.stack,
    });
  }

  const answer = await settleFilingAnswer({
    method,
    url: hmrcRequestUrl,
    headers: responseHeadersObj,
    hmrcResponse,
    hmrcResponseBody,
  });

  logger.info({
    message: `Response from ${method} ${loggedUrlOf(hmrcRequestUrl)}`,
    url: loggedUrlOf(hmrcRequestUrl),
    status: hmrcResponse.status,
    responseFields: responseFieldsOf(hmrcResponseBody),
  });

  const httpResponse = {
    statusCode: hmrcResponse.status,
    headers: responseHeadersObj,
    body: hmrcResponseBody,
  };
  const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
  try {
    await putHmrcApiRequest(userSubOrUuid, { url: hmrcRequestUrl, httpRequest, httpResponse, duration });
  } catch (auditError) {
    logger.error({
      message: "Error auditing HMRC API request/response to DynamoDB",
      error: auditError.message,
      stack: auditError.stack,
    });
  }

  return answer;
}

export function generateHmrcErrorResponseWithRetryAdvice(
  request,
  hmrcResponse,
  hmrcResponseBody,
  hmrcAccessToken,
  responseHeaders,
  { vrn } = {},
) {
  // Attach parsed body for downstream error helpers
  hmrcResponse.data = hmrcResponseBody;

  // Extract HMRC error code and get user-friendly message
  const errorCode = extractHmrcErrorCode(hmrcResponseBody);
  const errorDetails = errorCode ? { ...getHmrcErrorMessage(errorCode, { vrn }), ...(vrn ? { vatNumber: vrn } : {}) } : null;

  if (hmrcResponse.status === 403) {
    return http403ForbiddenFromHmrcResponse(hmrcAccessToken, hmrcResponse, responseHeaders, errorDetails);
  } else if (hmrcResponse.status === 404) {
    return http404NotFoundFromHmrcResponse(request, hmrcResponse, responseHeaders, errorDetails);
  } else if (hmrcResponse.status === 429) {
    const retryAfter = getHeader(hmrcResponse.headers, "Retry-After") || undefined;
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Upstream rate limited. Please retry later.",
      error: { hmrcResponseCode: hmrcResponse.status, responseBody: hmrcResponse.data, retryAfter },
    });
  } else if (hmrcResponse.status >= 400 && hmrcResponse.status < 500) {
    // HMRC's refusal of the request. A 401 of HMRC's goes out as a 400 too, because a 401 of this
    // API's own means that the Submit sign-in has ended.
    return http400BadRequestFromHmrcResponse(request, hmrcResponse, responseHeaders, errorDetails);
  } else {
    return http500ServerErrorFromHmrcResponse(request, hmrcResponse, responseHeaders, errorDetails);
  }
}

export function http500ServerErrorFromBundleEnforcement(error, request) {
  if (error instanceof BundleEntitlementError) {
    logger.error({
      message: "Bundle enforcement failed",
      error: error.message,
      details: error.details,
    });
    return http500ServerErrorResponse({
      request,
      message: error.message,
      error: error.details,
    });
  }
  // Re-throw unexpected errors
  logger.error({
    message: "Unexpected error during bundle enforcement",
    error: error.message,
    stack: error.stack,
  });
  return http500ServerErrorResponse({
    request,
    message: "Authorization failure while checking entitlements",
    error: error.message || String(error),
  });
}

export function http403ForbiddenFromBundleEnforcement(error, request) {
  if (error instanceof BundleAuthorizationError) {
    logger.warn({
      message: "Unauthorized - missing or invalid authorization token",
      error: error.message,
      details: error.details,
    });
    return http401UnauthorizedResponse({
      request,
      message: error.message,
      error: { code: error.details?.code || "UNAUTHORIZED", ...error.details },
    });
  }
  // Only intended for BundleEntitlementError, fall back to 500 otherwise
  if (!(error instanceof BundleEntitlementError)) {
    return http500ServerErrorFromBundleEnforcement(error, request);
  }
  logger.warn({
    message: "Forbidden - bundle entitlement missing or insufficient",
    error: error.message,
    details: error.details,
  });
  return http403ForbiddenResponse({
    request,
    message: "Forbidden - missing or insufficient bundle entitlement",
    error: { code: error.details?.code || "BUNDLE_ENTITLEMENT_REQUIRED", ...error.details },
  });
}

/**
 * The 403 to send when HMRC refuses a VAT read because the HMRC sign-in does not hold the VAT
 * number, or null for any other HMRC failure.
 */
export function http403VrnNotHeldFromHmrcResponse(hmrcAccessToken, hmrcResponse, govClientHeaders, vrn) {
  if (hmrcResponse.status !== 403) return null;
  const errorCode = extractHmrcErrorCode(hmrcResponse.data);
  if (errorCode !== "CLIENT_OR_AGENT_NOT_AUTHORISED") return null;
  return http403ForbiddenFromHmrcResponse(hmrcAccessToken, hmrcResponse, govClientHeaders, {
    ...getHmrcErrorMessage(errorCode, { vrn }),
    vatNumber: vrn,
  });
}

export function http403ForbiddenFromHmrcResponse(hmrcAccessToken, hmrcResponse, govClientHeaders, errorDetails = null) {
  const hmrcAccessTokenData = {
    tokenInfo: {
      hasAccessToken: !!hmrcAccessToken,
      accessTokenLength: hmrcAccessToken ? hmrcAccessToken.length : 0,
    },
    requestHeaders: {
      authorization: hmrcAccessToken ? "present" : "missing",
      govClientHeadersCount: Object.keys(govClientHeaders || {}).length,
      govClientHeaderKeys: Object.keys(govClientHeaders || {}),
    },
  };
  logger.warn({
    message: "Forbidden - Access token may be invalid, expired, or lack required permissions",
    hmrcAccessTokenData,
    hmrcResponseCode: hmrcResponse.status,
    hmrcError: loggedHmrcErrorOf(hmrcResponse.data),
  });

  const message = errorDetails
    ? errorDetails.userMessage
    : "Forbidden - Access token may be invalid, expired, or lack required permissions";
  const errorResponse = {
    hmrcResponseCode: hmrcResponse.status,
    responseBody: hmrcResponse.data,
  };

  if (errorDetails) {
    errorResponse.userMessage = errorDetails.userMessage;
    errorResponse.actionAdvice = errorDetails.actionAdvice;
    if (errorDetails.reason) {
      errorResponse.reason = errorDetails.reason;
    }
    if (errorDetails.vatNumber) {
      errorResponse.vatNumber = errorDetails.vatNumber;
    }
  }

  return http403ForbiddenResponse({
    hmrcAccessTokenData,
    headers: { ...govClientHeaders },
    message,
    error: errorResponse,
  });
}

// The request of a failed HMRC answer as a log line may print it: the route's pattern, with each path
// parameter named, and its query's names with no values.

/**
 * HMRC's error answer as a log line may hold it: its code, and the code and field path of each error
 * under it. HMRC's message stays out: it can repeat a submitted name or reference in letters alone,
 * and the codes and paths already say which error it was.
 * @param {object} body - HMRC's answer, for example { code, message, paths, errors: [{ code, message, path }] }
 * @returns {{code?: string, paths: string[], errors: {code?: string, path?: string}[], messageOmitted?: boolean}}
 */
export function loggedHmrcErrorOf(body) {
  if (!body || typeof body !== "object") return { paths: [], errors: [] };
  const errors = (Array.isArray(body.errors) ? body.errors : []).map((error) => ({
    ...(typeof error?.code === "string" ? { code: error.code } : {}),
    ...(typeof error?.path === "string" ? { path: error.path } : {}),
  }));
  const paths = [
    ...(Array.isArray(body.paths) ? body.paths.filter((path) => typeof path === "string") : []),
    ...errors.map((error) => error.path).filter(Boolean),
  ];
  const logged = { ...(typeof body.code === "string" ? { code: body.code } : {}), paths: [...new Set(paths)], errors };
  return typeof body.message === "string" ? { ...logged, messageOmitted: true } : logged;
}

function loggedRequestOf(request) {
  if (!(request instanceof URL)) return undefined;
  return `${request.origin}${context.get("loggedPath") ?? "{path}"}${loggedQueryOf(request.searchParams)}`;
}

export function http404NotFoundFromHmrcResponse(request, hmrcResponse, govClientHeaders, errorDetails = null) {
  logger.warn({
    message: "Not found for request",
    request: loggedRequestOf(request),
    hmrcResponseCode: hmrcResponse.status,
    hmrcError: loggedHmrcErrorOf(hmrcResponse.data),
  });

  const message = errorDetails ? errorDetails.userMessage : "Not found for the specified query";
  const errorResponse = {
    hmrcResponseCode: hmrcResponse.status,
    responseBody: hmrcResponse.data,
  };

  if (errorDetails) {
    errorResponse.userMessage = errorDetails.userMessage;
    errorResponse.actionAdvice = errorDetails.actionAdvice;
  }

  return http404NotFoundResponse({
    request,
    headers: { ...govClientHeaders },
    message,
    error: errorResponse,
  });
}

// HMRC error codes not in getHmrcErrorMessage's curated map still carry a plain-English
// message (and sometimes the field paths it applies to) - forward that instead of a generic
// "rejected" line, the way an unmapped VAT code would otherwise lose its detail.
export function buildHmrcRejectionMessage(responseBody, fallbackMessage) {
  if (!responseBody || typeof responseBody.message !== "string") {
    return fallbackMessage;
  }
  const paths = Array.isArray(responseBody.paths) && responseBody.paths.length > 0 ? `: ${responseBody.paths.join(", ")}` : "";
  return `${responseBody.message}${paths}`;
}

export function http400BadRequestFromHmrcResponse(request, hmrcResponse, govClientHeaders, errorDetails = null) {
  logger.warn({
    message: "Bad request rejected by HMRC",
    request: loggedRequestOf(request),
    hmrcResponseCode: hmrcResponse.status,
    hmrcError: loggedHmrcErrorOf(hmrcResponse.data),
  });

  const message = errorDetails ? errorDetails.userMessage : buildHmrcRejectionMessage(hmrcResponse.data, "HMRC rejected the request");
  const errorResponse = {
    hmrcResponseCode: hmrcResponse.status,
    responseBody: hmrcResponse.data,
  };

  if (errorDetails) {
    errorResponse.userMessage = errorDetails.userMessage;
    errorResponse.actionAdvice = errorDetails.actionAdvice;
  }

  return http400BadRequestResponse({
    request,
    headers: { ...govClientHeaders },
    message,
    error: errorResponse,
  });
}

export function http500ServerErrorFromHmrcResponse(request, hmrcResponse, govClientHeaders, errorDetails = null) {
  logger.error({
    message: "HMRC request failed for request",
    request: loggedRequestOf(request),
    hmrcResponseCode: hmrcResponse.status,
    hmrcError: loggedHmrcErrorOf(hmrcResponse.data),
  });

  const message = errorDetails ? errorDetails.userMessage : "HMRC request failed";
  const errorResponse = {
    hmrcResponseCode: hmrcResponse.status,
    responseBody: hmrcResponse.data,
  };

  if (errorDetails) {
    errorResponse.userMessage = errorDetails.userMessage;
    errorResponse.actionAdvice = errorDetails.actionAdvice;
  }

  return http500ServerErrorResponse({
    request,
    headers: { ...govClientHeaders },
    message,
    error: errorResponse,
  });
}
