// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-07 Format HTTP responses and errors
// - **Use when:** a Lambda function needs a standard JSON response, or Express needs a JSON error page.
// - **Does:** httpResponseHelper.js builds the Lambda-style response objects, such as http200OkResponse and http400BadRequestResponse, with correlation headers merged in. jsonErrorHandler.js is the Express error-handling middleware that turns an uncaught throw into a JSON 500 response instead of an HTML error page.
// - **Run:** `import { http200OkResponse } from "app/lib/httpResponseHelper.js"`
// - **Entry:** `app/lib/httpResponseHelper.js:http200OkResponse`; `app/lib/jsonErrorHandler.js:jsonErrorHandler`
// - **Files:** app/lib/httpResponseHelper.js, app/lib/jsonErrorHandler.js, app/unit-tests/lib/jsonErrorHandler.test.js
// - **Keywords:** http response helper, json error, correlation headers, error middleware, status codes
// - **Related:** SITE-06
// @end-capability

// app/lib/httpResponseHelper.js

import { v4 as uuidv4 } from "uuid";
import { createLogger, context, sanitiseString, sanitiseData } from "./logger.js";
import { requestSourceOf } from "./requestSource.js";
import { putHmrcApiRequest } from "../data/dynamoDbHmrcApiRequestRepository.js";
import { fetchWithTimeout } from "./httpFetch.js";
import { hmrcCallTarget } from "./hmrcHosts.js";
import { callActorClass, integrationApi, recordedFetch } from "./integrationCalls.js";
import { warmOperators } from "./operators.js";
import { eventWithLoggedPath, loggedPathOf, loggedQueryOf } from "./loggedPath.js";

const logger = createLogger({ source: "app/lib/httpResponseHelper.js" });

// Correlation headers (x-request-id, x-amzn-trace-id, traceparent, x-correlationid) are
// merged into the response by httpResponse() below, so callers only need to pass through
// any headers of their own plus status-specific extras (Retry-After, Location).

// The fields of an error that go in an answer. An error given as text is a message for the log: it can
// name a table or a host, and a spread would make a field of each of its letters.
function errorFields(error) {
  if (typeof error !== "string") return error;
  logger.error({ message: "The error behind an answer", error });
  return {};
}

export function http200OkResponse({ request, headers, data }) {
  return httpResponse({
    statusCode: 200,
    request,
    headers,
    data,
    levelledLogger: logger.info.bind(logger),
  });
}

/**
 * A 200 answer whose body is binary, in the Lambda proxy shape: the bytes base64 encoded and
 * `isBase64Encoded` true. The Content-Type comes from the caller.
 */
export function http200OkBinaryResponse({ request, headers, contentType, data }) {
  const response = httpResponse({
    statusCode: 200,
    request,
    headers: { ...(headers || {}), "Content-Type": contentType },
    data: {},
    levelledLogger: logger.info.bind(logger),
  });
  return { ...response, body: Buffer.from(data).toString("base64"), isBase64Encoded: true };
}

export function http201CreatedResponse({ request, headers, data }) {
  return httpResponse({
    statusCode: 201,
    request,
    headers,
    data,
    levelledLogger: logger.info.bind(logger),
  });
}

export function http422UnprocessableEntityResponse({ request, headers, data }) {
  return httpResponse({
    statusCode: 422,
    request,
    headers,
    data,
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http400BadRequestResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 400,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http500ServerErrorResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 500,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.error.bind(logger),
  });
}

export function http502BadGatewayResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 502,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.error.bind(logger),
  });
}

export function http504GatewayTimeoutResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 504,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.error.bind(logger),
  });
}

export function http403ForbiddenResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 403,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http402PaymentRequiredResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 402,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http409ConflictResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 409,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http404NotFoundResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 404,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http412PreconditionFailedResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 412,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http413PayloadTooLargeResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 413,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http429TooManyRequestsResponse({ request, headers, message, error, retryAfterSeconds }) {
  const merged = { ...(headers || {}) };
  if (retryAfterSeconds !== undefined && retryAfterSeconds !== null) merged["Retry-After"] = String(retryAfterSeconds);
  return httpResponse({
    statusCode: 429,
    request,
    headers: merged,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http401UnauthorizedResponse({ request, headers, message, error }) {
  return httpResponse({
    statusCode: 401,
    request,
    headers,
    data: { message, ...errorFields(error) },
    levelledLogger: logger.warn.bind(logger),
  });
}

export function http202AcceptedResponse({ request, headers, message, location }) {
  const merged = { ...(headers || {}) };
  if (location) merged["Location"] = location;
  return httpResponse({
    statusCode: 202,
    request,
    headers: merged,
    data: { message },
    levelledLogger: logger.info.bind(logger),
  });
}

function httpResponse({ statusCode, headers, data, request, levelledLogger }) {
  const merged = { "Content-Type": "application/json", ...(headers || {}) };
  // Always provide an x-request-id for client correlation; generate if not supplied
  if (!merged["x-request-id"]) {
    merged["x-request-id"] = context.get("requestId") || String(Date.now());
  }
  if (context.get("amznTraceId") && !merged["x-amzn-trace-id"]) {
    merged["x-amzn-trace-id"] = context.get("amznTraceId");
  }
  if (context.get("traceparent") && !merged["traceparent"]) {
    merged["traceparent"] = context.get("traceparent");
  }
  // Ensure x-correlationid is present; if missing, mirror x-request-id
  if (!merged["x-correlationid"]) {
    merged["x-correlationid"] = context.get("correlationId") || merged["x-request-id"];
  }

  // Ensure client can read correlation and polling headers, plus the ETag the books routes use
  // for optimistic concurrency.
  merged["Access-Control-Expose-Headers"] = "x-request-id,x-correlationid,Location,Retry-After,ETag";

  const response = {
    statusCode: statusCode,
    headers: {
      ...merged,
    },
    body: JSON.stringify({
      ...data,
    }),
  };
  // Log only fields that cannot carry a secret: the route pattern of the request (no query string,
  // no path parameter values), the response status and the request id. Never the raw response
  // body/headers or anything sourced from process.env, both of which can carry customer or
  // credential data.
  const requestPath = request instanceof URL ? (context.get("loggedPath") ?? request.pathname) : undefined;
  if (requestPath) {
    levelledLogger({
      message: "Responding to request with response",
      path: requestPath,
      statusCode,
      requestId: merged["x-request-id"],
    });
  } else {
    levelledLogger({ message: "Responding with response", statusCode, requestId: merged["x-request-id"] });
  }
  return response;
}

// The header an MCP request names its HMRC grant in; the HMRC handlers open the grant instead of reading a token.
export const MCP_HMRC_GRANT_HEADER = "x-mcp-hmrc-grant";

/**
 * Get a header value case-insensitively from a headers object.
 * @param {object} headers - The headers object (e.g. event.headers)
 * @param {string} name - The header name to look for
 * @returns {string|null} The header value or null if not found
 */
export function getHeader(headers, name) {
  if (!headers || !name) return null;
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerName) {
      return value;
    }
  }
  return null;
}

/**
 * Serialize response headers to a plain object with lowercase keys
 * Handles both Headers objects (with forEach) and plain objects
 * @param {Headers|Object|null} headers - Response headers
 * @returns {Array<[string, string]>} Array of [key, value] pairs for Object.fromEntries
 */
export function serializeResponseHeaders(headers) {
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

// A header whose name carries "presenter" holds a Companies House presenter credential: the value never reaches a log.
function redactPresenterHeaders(headers) {
  if (!headers || typeof headers !== "object") return headers;
  return Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, /presenter/i.test(name) ? "[REDACTED]" : value]));
}

// The event minus its body: request line, route, headers and requestContext, plus the body's size and content type.
export function describeEventWithoutBody(event) {
  const { body, ...eventWithoutBody } = eventWithLoggedPath(event) || {};
  let bodyLength = 0;
  if (typeof body === "string") bodyLength = body.length;
  else if (body !== undefined && body !== null) bodyLength = JSON.stringify(body).length;
  return {
    ...sanitiseData({ ...eventWithoutBody, headers: redactPresenterHeaders(eventWithoutBody.headers) }),
    bodyLength,
    bodyContentType: getHeader(event?.headers || {}, "content-type") || null,
  };
}

export function extractRequest(event) {
  let request;
  // Initialise the store if it doesn't exist
  if (!context.getStore()) {
    context.enterWith(new Map());
  }
  resetActorForNewEvent(event);
  // Extract correlation headers and set context explicitly to avoid leakage across invocations
  // PRIORITISE client-supplied headers over the AWS-generated requestId
  const requestId = getHeader(event.headers, "x-request-id") || event?.requestContext?.requestId || uuidv4();
  const amznTraceId = getHeader(event.headers, "x-amzn-trace-id") || null;
  const traceparent = getHeader(event.headers, "traceparent") || null;
  const correlationId = getHeader(event.headers, "x-correlationid") || requestId;
  context.set("requestId", requestId);
  context.set("amznTraceId", amznTraceId);
  context.set("traceparent", traceparent);
  context.set("correlationId", correlationId);
  context.set("hmrcCorrelationId", undefined);
  context.set("requestSource", requestSourceOf(event.headers, event.rawPath || event.path || event.requestContext?.http?.path));
  const loggedPath = loggedPathOf(event);
  context.set("loggedPath", loggedPath || undefined);
  context.set("callActor", undefined);
  if (event.headers) {
    try {
      let baseRequestUrl;
      const referer = getHeader(event.headers, "referer");
      if (referer) {
        const refererUrl = new URL(referer);
        baseRequestUrl = `${refererUrl.protocol}//${refererUrl.host}`;
      } else {
        baseRequestUrl = `https://${getHeader(event.headers, "host") || "unknown-host"}`;
      }
      const path = event.rawPath || event.path || event.requestContext?.http?.path || "";
      // Build URL without query string first, then add queryStringParameters
      // (avoids duplication when both rawQueryString and queryStringParameters are present)
      request = new URL(`${baseRequestUrl}${path}`);
      if (event.queryStringParameters) {
        Object.keys(event.queryStringParameters).forEach((key) => {
          request.searchParams.append(key, event.queryStringParameters[key]);
        });
      }
      logger.info({
        message: "Processing request with event",
        request: sanitiseString(`${request.origin}${loggedPath}${loggedQueryOf(request.searchParams)}`),
        event: describeEventWithoutBody(event),
      });
    } catch (err) {
      logger.warn({ message: "Error building request URL from event", error: err, event: describeEventWithoutBody(event) });
      request = "https://unknown-url"; // Fallback URL in case of error
    }
  } else {
    logger.warn({ message: "Event has missing URL path or host header", event: describeEventWithoutBody(event) });
    request = "https://unknown";
  }
  return { request, requestId, amznTraceId, traceparent, correlationId };
}

/**
 * Plumb userSub and email through the async context so downstream observability
 * (activity events → telegram routing, resolveActorClass) can classify a
 * customer-journey event by who signed in, even when the caller doesn't pass
 * `actor` explicitly. A Cognito access token has no email claim, but a native-pool user's
 * username is their email address, so that stands in when the claim is absent.
 * @param {{sub?: string, email?: string, username?: string}} claims
 */
export function setActorContextFromClaims(claims) {
  if (!context.getStore()) return;
  context.set("userSub", claims.sub);
  const signInName = claims["cognito:username"] || claims.username || "";
  const classifiableEmail = claims.email || (signInName.includes("@") ? signInName : "");
  context.set("userEmail", classifiableEmail || null);
  if (classifiableEmail) {
    // Load the operator list now so it is ready when a submission is classified later
    warmOperators();
  }
}

// A warm container keeps one request context across invocations, so a request with no signed-in
// user would otherwise classify as the previous caller. The reset is keyed on the event object, not
// on the call, because one invocation can read its user and then call extractRequest again.
function resetActorForNewEvent(event) {
  if (!context.getStore() || context.get("actorEvent") === event) return;
  context.set("actorEvent", event);
  context.set("userSub", undefined);
  context.set("userEmail", null);
}

export function extractUserFromAuthorizerContext(event) {
  resetActorForNewEvent(event);
  // HTTP API JWT authorizer: claims at event.requestContext.authorizer.jwt.claims
  // Custom Lambda authorizer: claims at event.requestContext.authorizer.lambda
  const authz = event.requestContext?.authorizer;
  if (!authz) return null;

  const ctx = authz.jwt?.claims ?? authz.lambda ?? authz;

  if (ctx && ctx.sub) {
    setActorContextFromClaims(ctx);
    return {
      sub: ctx.sub,
      username: ctx["cognito:username"] || ctx.username || ctx.sub,
      email: ctx.email || "",
      scope: ctx.scope || ctx.scopes || "",
      // Cognito access tokens carry client_id, not aud; an ID token carries aud instead. Either
      // one names the app client the caller signed in on -- see app/lib/appClientResolver.js.
      appClientId: ctx.client_id || ctx.aud || "",
    };
  }
  return null;
}

export function parseRequestBody(event) {
  try {
    return JSON.parse(event.body || "{}");
  } catch (error) {
    logger.error({
      message: "Failed to parse request body as JSON",
      error: error.message,
      body: event.body,
    });
    return null;
  }
}

export function buildValidationError(request, errorMessages, govClientHeaders = {}) {
  return http400BadRequestResponse({
    request,
    headers: { ...govClientHeaders },
    message: errorMessages.join(", "),
  });
}

// An exchange with an outside organisation names it in org, and that writes an outbound call record.
export async function performTokenExchange(providerUrl, body, auditForUserSub, { org } = {}) {
  const requestHeaders = {
    "Content-Type": "application/x-www-form-urlencoded",
    ...(context.get("requestId") ? { "x-request-id": context.get("requestId") } : {}),
    ...(context.get("amznTraceId") ? { "x-amzn-trace-id": context.get("amznTraceId") } : {}),
    ...(context.get("traceparent") ? { traceparent: context.get("traceparent") } : {}),
    ...(context.get("correlationId") || context.get("requestId")
      ? { "x-correlationid": context.get("correlationId") || context.get("requestId") }
      : {}),
  };
  const requestBody = new URLSearchParams(body);

  // The body always holds a code or a refresh token and a client secret, so the log names its fields only.
  logger.info({
    message: `Request to POST ${providerUrl}`,
    url: providerUrl,
    headers: { ...requestHeaders },
    bodyFields: [...requestBody.keys()],
  });

  const httpRequest = {
    method: "POST",
    headers: { ...requestHeaders },
    // Store a plain string for auditing to ensure DynamoDB marshalling works
    // (URLSearchParams is a class instance and not supported by the marshaller)
    body: requestBody.toString(),
  };

  logger.info({ message: "Performing HTTP POST for token exchange", providerUrl });
  let duration;
  const fetchWithinLimit = async (url, init) => {
    const fetchResult = await fetchWithTimeout(url, init, 25000);
    duration = fetchResult.duration;
    return fetchResult.response;
  };
  const response = org
    ? await recordedFetch(providerUrl, httpRequest, {
        org,
        target: hmrcCallTarget(providerUrl),
        api: integrationApi("POST", providerUrl),
        actor: callActorClass(),
        fetchImplementation: fetchWithinLimit,
      })
    : await fetchWithinLimit(providerUrl, httpRequest);
  logger.info({ message: "HTTP POST response received with status and duration", status: response?.status, duration });

  let responseTokens;
  try {
    responseTokens = await response.json();
  } catch (err) {
    logger.warn({ message: "Failed to parse response as JSON, attempting text parse", error: err.message });
    try {
      const text = await response.text();
      logger.info({ message: "Response text received", text });
      responseTokens = JSON.parse(text);
    } catch {
      logger.error({ message: "Failed to parse response as text, returning empty tokens" });
      responseTokens = {};
    }
  }

  // Normalise headers to a plain object for DynamoDB marshalling
  let responseHeadersObj = {};
  try {
    if (response && typeof response.headers?.forEach === "function") {
      response.headers.forEach((value, key) => {
        responseHeadersObj[key] = value;
      });
    } else if (response?.headers && typeof response.headers === "object") {
      responseHeadersObj = { ...response.headers };
    }
  } catch (err) {
    logger.warn({ message: "Failed to extract response headers", error: err.message, stack: err.stack });
  }
  const httpResponse = {
    statusCode: response.status,
    headers: responseHeadersObj,
    body: responseTokens,
  };
  const userSubOrUuid = auditForUserSub || `unknown-user-${uuidv4()}`;
  if (userSubOrUuid) {
    try {
      await putHmrcApiRequest(userSubOrUuid, { url: providerUrl, httpRequest, httpResponse, duration });
    } catch (auditError) {
      logger.error({
        message: "Error auditing HMRC API request/response to DynamoDB",
        error: auditError.message,
        stack: auditError.stack,
      });
    }
  }

  logger.info({
    message: "exchangeClientSecretForAccessToken response",
    responseStatus: response.status,
    responseTokens,
    tokenValidation: {
      hasAccessToken: !!responseTokens.access_token,
      accessTokenLength: responseTokens.access_token ? responseTokens.access_token.length : 0,
      tokenType: responseTokens.token_type,
      scope: responseTokens.scope,
      expiresIn: responseTokens.expires_in,
      hasRefreshToken: !!responseTokens.refresh_token,
    },
  });

  const accessToken = responseTokens.access_token;
  const responseBody = { ...responseTokens };
  delete responseBody.access_token;

  return { accessToken, response: response, responseBody };
}

// OAuth error codes that mean the caller's credentials or client registration were rejected,
// as opposed to the caller's authorisation code/grant being expired, reused or malformed.
const OAUTH_UNAUTHORIZED_ERROR_CODES = new Set(["invalid_client", "unauthorized_client"]);

export function safeHostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "upstream-token-endpoint";
  }
}

/**
 * Map an already-received non-2xx token-exchange reply to the response we send the caller.
 * Shared by every token-exchange endpoint (HMRC, Companies House, Cognito) so their status
 * mapping cannot drift apart: a 5xx becomes 502 naming the upstream host; a 4xx becomes 401
 * for invalid_client/unauthorized_client, 400 otherwise, carrying the provider's own OAuth
 * error and error_description so the page can tell the customer to reconnect. Neither case
 * pages the 5xx alarm for a rejection that is the caller's problem, not ours.
 *
 * @param {Object} params
 * @param {URL|string} params.request
 * @param {string} params.upstreamHost - Hostname of the provider that answered
 * @param {number} params.responseStatus - The provider's HTTP status
 * @param {Object} params.responseBody - The provider's parsed response body
 * @param {Object} [params.headers]
 */
export function buildUpstreamRejectionResponse({ request, upstreamHost, responseStatus, responseBody, headers }) {
  if (responseStatus >= 500) {
    logger.error({
      message: "Upstream token endpoint returned a server error",
      responseCode: responseStatus,
      responseBody,
    });
    return http502BadGatewayResponse({
      request,
      headers,
      message: "Upstream token endpoint returned a server error",
      error: { upstream: upstreamHost, responseCode: responseStatus },
    });
  }

  // A 4xx here is the upstream provider rejecting the caller's authorisation code or
  // consent, not a failure of ours. Answer with the same status class and the provider's
  // own OAuth error so the page can tell the customer to reconnect, and keep this off
  // the 5xx alarm.
  logger.warn({
    message: "Upstream token endpoint rejected the token exchange",
    responseCode: responseStatus,
    responseBody,
  });
  const oauthErrorCode = responseBody?.error;
  const errorFields = {
    error: oauthErrorCode,
    error_description: responseBody?.error_description,
    responseCode: responseStatus,
  };
  return OAUTH_UNAUTHORIZED_ERROR_CODES.has(oauthErrorCode)
    ? http401UnauthorizedResponse({ request, headers, message: "Upstream token endpoint rejected the token exchange", error: errorFields })
    : http400BadRequestResponse({ request, headers, message: "Upstream token endpoint rejected the token exchange", error: errorFields });
}

export async function buildTokenExchangeResponse(request, url, body, auditForUserSub = undefined, { org } = {}) {
  const upstreamHost = safeHostname(url);
  let accessToken;
  let response;
  let responseBody;
  try {
    ({ accessToken, response, responseBody } = await performTokenExchange(url, body, auditForUserSub, { org }));
  } catch (error) {
    logger.error({
      message: "Token exchange request to upstream provider failed",
      error: error.message,
      stack: error.stack,
    });
    return http502BadGatewayResponse({
      request,
      message: "Unable to reach the upstream token endpoint",
      error: { upstream: upstreamHost },
    });
  }

  if (!response.ok) {
    return buildUpstreamRejectionResponse({ request, upstreamHost, responseStatus: response.status, responseBody });
  }

  const idToken = responseBody.id_token;
  const refreshToken = responseBody.refresh_token;
  const expiresIn = responseBody.expires_in;
  const tokenType = responseBody.token_type;
  const scope = responseBody.scope;

  logger.info({
    message: "Token exchange succeeded",
    accessTokenLength: accessToken.length,
    hasIdToken: !!idToken,
    hasRefreshToken: !!refreshToken,
    expiresIn,
    tokenType,
    scope,
  });
  return http200OkResponse({
    request,
    data: {
      accessToken,
      idToken,
      refreshToken,
      expiresIn,
      tokenType,
      scope,
    },
  });
}
