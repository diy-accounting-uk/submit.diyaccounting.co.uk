// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-21 Start an HMRC grant from the MCP
// - **Use when:** a VAT (or later Income Tax) tool call through the MCP needs an HMRC access token, or the grant, its callback branch, its seal or its refresh needs tracing.
// - **Does:** request_hmrc_authorisation posts to `/api/v1/mcp/hmrc-grants` and answers HMRC's authorisation link, whose state is `mcp.<grantId>.<secret>`; the grant id stays on the MCP session. HMRC returns the user to activities/submitVatCallback.html, which sees the `mcp.` state and posts the code and state to `/api/v1/mcp/hmrc-grants/callback` (no sign-in in that browser). mcpHmrcGrant.js checks the state's hash, lets one callback claim the grant, exchanges the code, and seals the access and refresh tokens with AES-256-GCM under a key derived from the MCP blob key (`hmrc-grant` purpose in codesSeal.js). The grant item lives in the mcp-sessions table under `hmrc-grant:<grantId>`: ten minutes pending, 24 hours granted. `GET /api/v1/mcp/hmrc-grants/{grantId}` answers the grant's status, expiry, scope and HMRC account to the owner only (403 to another user) and no token; `DELETE` on the same path ends the grant for its owner (204). Each HMRC handler opens the grant itself: the MCP sends the grant id in `x-mcp-hmrc-grant` with the user's own sign-in token, and app/lib/mcpHmrcGrantAccess.js checks the owner, opens the seal and uses HMRC's refresh_token grant when the access token is within thirty minutes of expiry, one caller at a time. The hosted endpoint copies the grant id to and from the session item. A browser sign-in lives in the same item with origin `web`: `POST /api/v1/hmrc/token` (hmrcTokenPost.js, whose exchangeOrFail the callback route shares) writes it already granted and answers the grant id as `accessToken` and `hmrcGrantId`, with no token. No route or tool answers a token.
// - **Run:** `npm run test:mcpHmrcGrantBehaviour-simulator` walks the whole grant on the simulator lane; `npm --prefix mcp run test:system` starts a grant and files a return against the simulator.
// - **Entry:** `app/functions/mcp/mcpHmrcGrant.js`; `app/data/dynamoDbHmrcGrantRepository.js`; `mcp/lib/submit-tools.js:requestHmrcAuthorisation`; `app/lib/mcpHmrcGrantAccess.js:grantAccessTokenFromEvent`; `mcp/lib/submit-tools.js:hmrcGrantFor`
// - **Files:** app/functions/mcp/mcpHmrcGrant.js, app/lib/mcpHmrcGrantAccess.js, app/data/dynamoDbHmrcGrantRepository.js, app/data/dynamoDbMcpSessionRepository.js, app/lib/codesSeal.js, app/functions/hmrc/hmrcTokenPost.js, app/functions/mcp/mcpHttp.js, web/public/activities/submitVatCallback.page.js, mcp/lib/submit-tools.js, mcp/lib/server.js, mcp/lib/hosted-tools.js, infra/main/java/co/uk/diyaccounting/submit/stacks/McpStack.java, behaviour-tests/mcpHmrcGrant.behaviour.test.js, app/unit-tests/functions/mcpHmrcGrant.test.js, mcp/test/hmrc-grant.test.js, ../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_MCP.md
// - **Keywords:** hmrc grant, request_hmrc_authorisation, mcp hmrc token, hmrc oauth mcp, hmrc-grants, mcp state, hmrc refresh token, submitVatCallback
// - **Related:** MCP-07, MCP-18, MCP-20
// @end-capability

// app/functions/mcp/mcpHmrcGrant.js
// The HMRC grant an MCP tool starts. A tool call requests a grant (POST, signed in) and gets
// HMRC's authorisation link, whose state is "mcp.<grantId>.<secret>". HMRC sends the user back to
// the web callback page, which posts the code and state to the callback route (public: the state
// is the capability). The route exchanges the code and seals the tokens. The MCP reads the grant's
// status back by the grant id (GET, signed in, owner only) and ends it (DELETE, owner only). The
// HMRC handlers open the tokens in mcpHmrcGrantAccess.js; no route answers a token.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  extractUserFromAuthorizerContext,
  parseRequestBody,
  http200OkResponse,
  http201CreatedResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http404NotFoundResponse,
  http409ConflictResponse,
  http500ServerErrorResponse,
  http502BadGatewayResponse,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import {
  createHmrcGrant,
  getHmrcGrant,
  claimHmrcGrant,
  completeHmrcGrant,
  deleteHmrcGrant,
} from "../../data/dynamoDbHmrcGrantRepository.js";
import { sealFor, HMRC_GRANT_PURPOSE } from "../../lib/codesSeal.js";
import { prepareTokenExchangeRequest, exchangeOrFail } from "../hmrc/hmrcTokenPost.js";
import { ownCallbackRedirectUri } from "../../lib/oauthRedirectUri.js";
import { openGrantFor, GRANT_ID_PATTERN } from "../../lib/mcpHmrcGrantAccess.js";
import { getFraudPreventionHeadersFeedback } from "../../services/hmrcFraudPreventionFeedback.js";
import { publishActivityEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { setCallActor } from "../../lib/integrationCalls.js";

const logger = createLogger({ source: "app/functions/mcp/mcpHmrcGrant.js" });

const GRANTS_PATH = "/api/v1/mcp/hmrc-grants";
const CALLBACK_PATH = `${GRANTS_PATH}/callback`;
const CALLBACK_PAGE_PATH = "activities/submitVatCallback.html";
const SCOPES_BY_SERVICE = {
  vat: ["read:vat", "write:vat"],
  itsa: ["read:self-assessment", "write:self-assessment"],
  agent: ["read:sent-invitations", "write:sent-invitations", "write:cancel-invitations", "read:check-relationship"],
};
const HMRC_ACCOUNTS = ["synthetic", "live"];
const STATE_PREFIX = "mcp";
const FEEDBACK_APIS = ["vat-mtd"];
const EXPIRED_MESSAGE = "This HMRC authorisation has expired or does not exist. Call request_hmrc_authorisation again.";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", GRANTS_PATH, ingestHandler);
  registerLambdaRoute(app, "post", CALLBACK_PATH, ingestHandler);
  registerLambdaRoute(app, "get", `${GRANTS_PATH}/:grantId`, ingestHandler);
  registerLambdaRoute(app, "delete", `${GRANTS_PATH}/:grantId`, ingestHandler);
}
/* v8 ignore stop */

function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function sameHash(a, b) {
  const left = Buffer.from(String(a), "utf8");
  const right = Buffer.from(String(b), "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function authoriseUrl({ hmrcAccount, scope, state }) {
  const synthetic = hmrcAccount === "synthetic";
  const base = (synthetic ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI).replace(/\/$/, "");
  const clientId = synthetic ? process.env.HMRC_SANDBOX_CLIENT_ID : process.env.HMRC_CLIENT_ID;
  const redirectUri = ownCallbackRedirectUri(CALLBACK_PAGE_PATH);
  const query = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope, state });
  return `${base}/oauth/authorize?${query.toString()}`;
}

function parseState(state) {
  const [prefix, grantId, secret, ...rest] = String(state ?? "").split(".");
  if (prefix !== STATE_PREFIX || !GRANT_ID_PATTERN.test(grantId ?? "") || !secret || rest.length > 0) return null;
  return { grantId, secret };
}

async function requestGrant(event, request, responseHeaders) {
  const user = extractUserFromAuthorizerContext(event);
  if (!user) return http401UnauthorizedResponse({ request, headers: responseHeaders, message: "Authentication required" });

  const body = parseRequestBody(event) || {};
  const services = body.services === undefined ? ["vat"] : body.services;
  const hmrcAccount = body.hmrcAccount === undefined ? "live" : body.hmrcAccount;
  const errorMessages = [];
  if (!Array.isArray(services) || services.length === 0 || !services.every((service) => SCOPES_BY_SERVICE[service])) {
    errorMessages.push(`services must list one or more of ${Object.keys(SCOPES_BY_SERVICE).join(", ")}`);
  }
  if (!HMRC_ACCOUNTS.includes(hmrcAccount)) errorMessages.push(`hmrcAccount must be one of ${HMRC_ACCOUNTS.join(", ")}`);
  if (errorMessages.length > 0) {
    return http400BadRequestResponse({
      request,
      headers: responseHeaders,
      message: errorMessages.join("; "),
      error: { errors: errorMessages },
    });
  }

  const scope = [...new Set(services.flatMap((service) => SCOPES_BY_SERVICE[service]))].join(" ");
  const secret = randomBytes(32).toString("base64url");
  await initializeSalt();
  const hashedSub = hashSub(user.sub);
  const grant = await createHmrcGrant({
    hashedSub,
    actor: resolveActorClass(undefined, hashedSub),
    hmrcAccount,
    scope,
    stateHash: sha256Hex(secret),
  });
  const state = `${STATE_PREFIX}.${grant.grantId}.${secret}`;
  return http201CreatedResponse({
    request,
    headers: responseHeaders,
    data: {
      grantId: grant.grantId,
      url: authoriseUrl({ hmrcAccount, scope, state }),
      expiresAt: new Date(grant.ttl * 1000).toISOString(),
      scope,
      hmrcAccount,
    },
  });
}

async function callback(event, request, responseHeaders) {
  const body = parseRequestBody(event) || {};
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const parsed = parseState(body.state);
  if (!code || !parsed) {
    return http400BadRequestResponse({ request, headers: responseHeaders, message: "code and an MCP state are required", error: {} });
  }

  const grant = await getHmrcGrant(parsed.grantId);
  if (!grant || !sameHash(grant.stateHash, sha256Hex(parsed.secret))) {
    return http404NotFoundResponse({
      request,
      headers: responseHeaders,
      message: "This HMRC link has expired or does not exist",
      error: {},
    });
  }
  if (!(await claimHmrcGrant(parsed.grantId))) {
    return http409ConflictResponse({ request, headers: responseHeaders, message: "This HMRC link was already used", error: {} });
  }

  await initializeSalt();
  // The callback carries no signed-in user; the grant holds the class of the account that started it.
  setCallActor(grant.actor);
  const exchangeRequest = await prepareTokenExchangeRequest(code, grant.hmrcAccount, ownCallbackRedirectUri(CALLBACK_PAGE_PATH));
  const exchanged = await exchangeOrFail(request, responseHeaders, exchangeRequest, `mcp-hmrc-grant:${parsed.grantId}`, grant.hmrcAccount);
  if (exchanged.failure) {
    await deleteHmrcGrant(parsed.grantId);
    return exchanged.failure;
  }

  const { accessToken, responseBody } = exchanged;
  await completeHmrcGrant(parsed.grantId, {
    sealed: await sealFor(HMRC_GRANT_PURPOSE, { accessToken, refreshToken: responseBody.refresh_token ?? null }, parsed.grantId),
    accessExpiresAt: nowSeconds() + Number(responseBody.expires_in ?? 0),
    scope: responseBody.scope || grant.scope,
  });
  logger.info({ message: "MCP HMRC grant completed", grantId: parsed.grantId, hmrcAccount: grant.hmrcAccount });
  // As hmrcTokenPost.js does for the website's grant, so the account activity history lists a grant
  // made through an assistant. The callback carries no signed-in user; the grant holds the hash.
  await publishActivityEvent({
    event: "hmrc-token-exchanged",
    summary: "HMRC token exchanged",
    detail: { hashedSub: grant.hashedSub },
  });
  return http200OkResponse({ request, headers: responseHeaders, data: { state: "granted" } });
}

// HMRC's fraud prevention header feedback for the grant's sandbox sign-in. The token is used here
// and not answered.
async function fraudPreventionFeedback(event, grant, api, user, request, responseHeaders) {
  if (grant.hmrcAccount !== "synthetic") {
    return http404NotFoundResponse({ request, headers: responseHeaders, message: "Not found", error: {} });
  }
  const { requestId, traceparent, correlationId } = extractRequest(event);
  // extractRequest clears the call actor that openGrantFor set from the grant.
  setCallActor(grant.actor);
  const result = await getFraudPreventionHeadersFeedback(api, grant.accessToken, user.sub, requestId, traceparent, correlationId);
  return http200OkResponse({ request, headers: responseHeaders, data: result });
}

async function remove(event, grantId, request, responseHeaders) {
  const user = extractUserFromAuthorizerContext(event);
  if (!user) return http401UnauthorizedResponse({ request, headers: responseHeaders, message: "Authentication required" });
  await initializeSalt();
  const grant = await getHmrcGrant(grantId);
  if (!grant) return http404NotFoundResponse({ request, headers: responseHeaders, message: EXPIRED_MESSAGE, error: {} });
  if (grant.hashedSub !== hashSub(user.sub)) {
    return http403ForbiddenResponse({
      request,
      headers: responseHeaders,
      message: "This HMRC authorisation belongs to another user.",
      error: {},
    });
  }
  await deleteHmrcGrant(grantId);
  // The customer's account activity history records the removal (app/services/accountActivity.js).
  await publishActivityEvent({ event: "hmrc-access-removed", summary: "HMRC access removed", userSub: user.sub });
  return { statusCode: 204, headers: { ...responseHeaders }, body: "" };
}

async function read(event, grantId, request, responseHeaders) {
  const user = extractUserFromAuthorizerContext(event);
  if (!user) return http401UnauthorizedResponse({ request, headers: responseHeaders, message: "Authentication required" });
  const feedbackApi = event?.queryStringParameters?.validationFeedback;
  if (feedbackApi !== undefined && !FEEDBACK_APIS.includes(feedbackApi)) {
    return http400BadRequestResponse({
      request,
      headers: responseHeaders,
      message: `validationFeedback must be one of ${FEEDBACK_APIS.join(", ")}`,
      error: {},
    });
  }
  const grant = await openGrantFor(grantId, user.sub);
  if (grant.status === "missing") {
    return http404NotFoundResponse({ request, headers: responseHeaders, message: EXPIRED_MESSAGE, error: {} });
  }
  if (grant.status === "unavailable") {
    return http502BadGatewayResponse({
      request,
      headers: responseHeaders,
      message: "HMRC could not be reached to refresh this authorisation. Try again shortly.",
      error: {},
    });
  }
  if (grant.status === "forbidden") {
    return http403ForbiddenResponse({
      request,
      headers: responseHeaders,
      message: "This HMRC authorisation belongs to another user.",
      error: {},
    });
  }
  if (grant.status === "pending") {
    return http200OkResponse({ request, headers: responseHeaders, data: { status: "pending", hmrcAccount: grant.hmrcAccount } });
  }
  if (feedbackApi !== undefined) return fraudPreventionFeedback(event, grant, feedbackApi, user, request, responseHeaders);
  return http200OkResponse({
    request,
    headers: responseHeaders,
    data: {
      status: "granted",
      expiresAt: new Date(grant.accessExpiresAt * 1000).toISOString(),
      scope: grant.scope,
      hmrcAccount: grant.hmrcAccount,
    },
  });
}

export async function ingestHandler(event) {
  validateEnv([
    "MCP_SESSIONS_DYNAMODB_TABLE_NAME",
    "DIY_SUBMIT_BASE_URL",
    "HMRC_BASE_URI",
    "HMRC_CLIENT_ID",
    "HMRC_SANDBOX_BASE_URI",
    "HMRC_SANDBOX_CLIENT_ID",
  ]);

  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const method = event?.requestContext?.http?.method;
  const path = event?.requestContext?.http?.path ?? event?.path ?? "";
  const grantId = event?.pathParameters?.grantId;

  try {
    if (method === "POST" && path.endsWith(CALLBACK_PATH)) return await callback(event, request, responseHeaders);
    if (method === "POST" && !grantId) return await requestGrant(event, request, responseHeaders);
    if ((method === "GET" || method === "DELETE") && grantId) {
      if (!GRANT_ID_PATTERN.test(grantId)) {
        return http404NotFoundResponse({ request, headers: responseHeaders, message: EXPIRED_MESSAGE, error: {} });
      }
      if (method === "DELETE") return await remove(event, grantId, request, responseHeaders);
      return await read(event, grantId, request, responseHeaders);
    }
    return http404NotFoundResponse({ request, headers: responseHeaders, message: "Not found", error: {} });
  } catch (error) {
    logger.error({ message: "HMRC grant request failed", error: error.message, stack: error.stack });
    return http500ServerErrorResponse({ request, headers: responseHeaders, message: "Internal server error", error: {} });
  }
}
