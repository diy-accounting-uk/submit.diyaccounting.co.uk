// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/mcp/mcpOauth.js
// The MCP OAuth facade: protected resource and authorization server metadata, DCR, a consent
// step, and a code and refresh relay to Cognito. State travels in signed blobs; nothing is stored.
// One registered confidential client (Microsoft 365 Copilot) authenticates at the token step with
// its secret; every other client is public.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createLogger, context } from "../../lib/logger.js";
import {
  http200OkResponse,
  http201CreatedResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
  getHeader,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { fetchWithTimeout } from "../../lib/httpFetch.js";
import { buildLambdaEventFromHttpRequest } from "../../lib/httpServerToLambdaAdaptor.js";
import { signBlob, verifyBlob } from "../../lib/mcpOauthBlob.js";
import { loadBlobKeys, blobKeyRegistriesEqual } from "../../lib/mcpBlobKey.js";
import { readSecret } from "../../lib/cachedSecret.js";
import { sealFor, openFor } from "../../lib/codesSeal.js";
import { firstPublicIp, forwardedIpsOf } from "../../lib/hostedClientAddress.js";
import { signInReviewer } from "../../lib/mcpReviewerSignIn.js";
import { putReviewerCode, takeReviewerCode, reviewerCodeKey } from "../../data/dynamoDbReviewerCodeRepository.js";
import {
  DCR_CLIENT_ID,
  acceptClient,
  buildRegistrationResponse,
  isCimdClientId,
  isMicrosoftClientId,
  isLoopbackRedirectUri,
  isGeminiRedirectUri,
  redirectHostsOf,
  redirectsOf,
  GEMINI_CLIENT_NAME,
} from "../../lib/mcpOauthClients.js";

const logger = createLogger({ source: "app/functions/mcp/mcpOauth.js" });

export const SCOPES = ["openid", "email", "profile"];
const CONSENT_TTL_SECONDS = 600;
const UPSTREAM_TTL_SECONDS = 600;
const CODE_TTL_SECONDS = 300;
const UPSTREAM_TIMEOUT_MS = 6000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_PARAM_LENGTH = 2048;
const PKCE_VALUE = /^[A-Za-z0-9\-._~]{43,128}$/;
const OAUTH_ERROR_CODE = /^[a-z_]{1,64}$/;
const CONSENT_COOKIE = "__Host-mcp_consent";
const REVIEWER_PATH = "/mcp/oauth/reviewer";
const REVIEWER_CODE_PURPOSE = "mcp-reviewer-code";
const REVIEWER_REFUSED = "The user name or password is not right.";
const METADATA_CACHE_CONTROL = "max-age=300";
const NO_STORE = { "Cache-Control": "no-store", "Pragma": "no-cache" };
// Chrome applies form-action to every redirect that follows a form POST, not only the first. The
// Continue form's answer is a redirect to the upstream authorize endpoint, which redirects on to the
// callback when the person already has an upstream session, and that redirects to the application's
// return address. So the upstream origin and the application's origin are both listed.
function pageHeaders(extraFormOrigin) {
  const upstreamOrigin = new URL(process.env.MCP_UPSTREAM_AUTHORIZE_URL).origin;
  const formOrigins = [upstreamOrigin, extraFormOrigin].filter(Boolean).join(" ");
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; form-action 'self' ${formOrigins}; frame-ancestors 'none'`,
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  };
}

// ---------------------------------------------------------------------------------------------
// Request parsing
// ---------------------------------------------------------------------------------------------

function publicHosts() {
  return (process.env.MCP_PUBLIC_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function requestPath(event) {
  return event.rawPath || event.path || event.requestContext?.http?.path || "";
}

function requestMethod(event) {
  return (event.requestContext?.http?.method || event.httpMethod || "GET").toUpperCase();
}

function decodedBody(event) {
  if (event.body === undefined || event.body === null) return "";
  const body = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : String(event.body);
  return body;
}

/**
 * Parse a query string or form body into single-valued parameters. A repeated parameter is refused,
 * as RFC 6749 section 3.1 requires.
 *
 * @returns {{ok: true, params: Record<string,string>} | {ok: false, description: string}}
 */
function parseSingleValued(raw) {
  const params = {};
  for (const [name, value] of new URLSearchParams(raw)) {
    if (Object.hasOwn(params, name)) return { ok: false, description: `Parameter ${name} is repeated` };
    if (value.length > MAX_PARAM_LENGTH) return { ok: false, description: `Parameter ${name} is too long` };
    params[name] = value;
  }
  return { ok: true, params };
}

function queryParams(event) {
  if (typeof event.rawQueryString === "string") return parseSingleValued(event.rawQueryString);
  return parseSingleValued(new URLSearchParams(event.queryStringParameters || {}).toString());
}

function formParams(event) {
  const contentType = getHeader(event.headers, "content-type") || "";
  if (!contentType.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return { ok: false, description: "Body must be application/x-www-form-urlencoded" };
  }
  const body = decodedBody(event);
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return { ok: false, description: "Body too large" };
  return parseSingleValued(body);
}

function readCookie(event, name) {
  const pairs = Array.isArray(event.cookies) ? [...event.cookies] : [];
  const header = getHeader(event.headers, "cookie");
  if (header) pairs.push(...header.split(";"));
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    if (index > 0 && pair.slice(0, index).trim() === name) return pair.slice(index + 1).trim();
  }
  return null;
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * `resource` matches when its scheme and host, lower-cased, and its path, without a trailing
 * slash, equal the deployment's `/mcp` URL.
 */
export function resourceMatches(resource, host) {
  if (typeof resource !== "string" || !resource) return false;
  let url;
  try {
    url = new URL(resource);
  } catch {
    return false;
  }
  if (url.search || url.hash || url.username || url.password) return false;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
  return `${url.protocol}//${url.host}${path}` === `https://${host}/mcp`;
}

export function cutScope(scope) {
  const requested = new Set(typeof scope === "string" ? scope.split(" ").filter(Boolean) : []);
  const kept = SCOPES.filter((s) => requested.has(s));
  return (kept.length ? kept : SCOPES).join(" ");
}

function redirectHost(redirectUri) {
  try {
    return new URL(redirectUri).host;
  } catch {
    return undefined;
  }
}

function logOutcome(fields) {
  logger.info({ message: "MCP OAuth facade outcome", ...fields });
}

// ---------------------------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------------------------

function oauthError(request, error, description, headers = {}) {
  return http400BadRequestResponse({
    request,
    headers: { ...NO_STORE, ...headers },
    message: description,
    error: { error, error_description: description },
  });
}

function methodNotAllowed(allow) {
  return {
    statusCode: 405,
    headers: { "Content-Type": "application/json", "Allow": allow },
    body: JSON.stringify({ error: "invalid_request", error_description: "Method not allowed" }),
  };
}

function redirect(location, headers = {}) {
  return { statusCode: 302, headers: { "Location": location, "Cache-Control": "no-store", ...headers }, body: "" };
}

function clientReturnUrl(redirectUri, params) {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(name, value);
  }
  return url.toString();
}

function redirectToClient(redirectUri, params) {
  return redirect(clientReturnUrl(redirectUri, params));
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const PAGE_STYLE =
  "body{font-family:Arial,Arimo,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#1a1a1a}" +
  "button{font-size:1rem;padding:.6rem 1.4rem;border:0;border-radius:.3rem;background:#1a5fb4;color:#fff;cursor:pointer}";

function htmlPage(statusCode, title, bodyHtml, headers = {}, { extraFormOrigin } = {}) {
  return {
    statusCode,
    headers: { ...pageHeaders(extraFormOrigin), ...headers },
    body:
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>${escapeHtml(title)}</title><style>${PAGE_STYLE}</style></head><body>${bodyHtml}</body></html>`,
  };
}

function errorPage(description) {
  return htmlPage(
    400,
    "Sign-in request refused",
    `<h1>Sign-in request refused</h1><p>${escapeHtml(description)}</p><p>Close this window and try again from the application.</p>`,
  );
}

function reviewerSignInEnabled() {
  return Boolean(process.env.MCP_REVIEWER_USERNAME);
}

function reviewerSection(consentBlob, refusal) {
  return (
    `<hr><h2>Reviewer sign-in</h2>` +
    `<p>For a directory reviewer with the demo account.</p>` +
    (refusal ? `<p role="alert"><strong>${escapeHtml(refusal)}</strong></p>` : "") +
    `<form method="post" action="${REVIEWER_PATH}">` +
    `<input type="hidden" name="consent" value="${escapeHtml(consentBlob)}">` +
    `<p><label>User name<br><input type="text" name="username" autocomplete="username" required style="width:100%;box-sizing:border-box"></label></p>` +
    `<p><label>Password<br><input type="password" name="password" autocomplete="current-password" required style="width:100%;box-sizing:border-box"></label></p>` +
    `<button type="submit">Sign in as the reviewer</button></form>`
  );
}

function consentPage({ redirectUri, clientName, consentBlob, cookieNonce, statusCode = 200, refusal }) {
  const host = redirectHost(redirectUri);
  const shownName = clientName ?? (isGeminiRedirectUri(redirectUri) ? GEMINI_CLIENT_NAME : undefined);
  const asker = shownName
    ? `${escapeHtml(shownName)} (<strong>${escapeHtml(host)}</strong>)`
    : `An application at <strong>${escapeHtml(host)}</strong>`;
  const loopbackLine = isLoopbackRedirectUri(redirectUri) ? "<p>The answer goes to a program on this computer.</p>" : "";
  const reviewerEnabled = reviewerSignInEnabled();
  return htmlPage(
    statusCode,
    "Allow access to DIY Accounting Submit",
    `<h1>Allow access</h1>` +
      `<p>${asker} is asking to use DIY Accounting Submit as you.</p>` +
      loopbackLine +
      `<form method="post" action="/mcp/oauth/authorize">` +
      `<input type="hidden" name="consent" value="${escapeHtml(consentBlob)}">` +
      `<button type="submit">Continue</button></form>` +
      (reviewerEnabled ? reviewerSection(consentBlob, refusal) : ""),
    { "Set-Cookie": `${CONSENT_COOKIE}=${cookieNonce}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${CONSENT_TTL_SECONDS}` },
    reviewerEnabled ? { extraFormOrigin: new URL(redirectUri).origin } : {},
  );
}

// ---------------------------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------------------------

export function protectedResourceMetadata(host, resourcePath) {
  return {
    resource: `https://${host}${resourcePath}`,
    authorization_servers: [`https://${host}`],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "DIY Accounting Submit",
  };
}

export function authorizationServerMetadata(host) {
  const base = `https://${host}`;
  return {
    issuer: base,
    protected_resources: [base, `${base}/mcp`],
    authorization_endpoint: `${base}/mcp/oauth/authorize`,
    token_endpoint: `${base}/mcp/oauth/token`,
    registration_endpoint: `${base}/mcp/oauth/register`,
    revocation_endpoint: `${base}/mcp/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: SCOPES,
  };
}

function handleRegister({ event, request }) {
  const body = decodedBody(event);
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return oauthError(request, "invalid_client_metadata", "Body too large");
  let metadata;
  try {
    metadata = JSON.parse(body || "null");
  } catch {
    return oauthError(request, "invalid_client_metadata", "Body must be JSON");
  }
  const result = buildRegistrationResponse(metadata);
  if (!result.ok) {
    logOutcome({
      endpoint: "register",
      outcome: result.error,
      redirectHosts: redirectHostsOf(metadata),
      refusedRedirects: redirectsOf(metadata),
    });
    return oauthError(request, result.error, result.description);
  }
  logOutcome({ endpoint: "register", outcome: "registered", redirectHosts: result.body.redirect_uris.map(redirectHost) });
  return http201CreatedResponse({ request, headers: { ...NO_STORE }, data: result.body });
}

async function handleAuthorizeGet({ event, host }) {
  const parsed = queryParams(event);
  if (!parsed.ok) return errorPage(parsed.description);
  const p = parsed.params;
  const clientId = p.client_id;
  const redirectUri = p.redirect_uri;

  const accepted = await acceptClient({ clientId, redirectUri });
  if (!accepted.ok) {
    logOutcome({ endpoint: "authorize", clientId, redirectHost: redirectHost(redirectUri), outcome: accepted.reason });
    return errorPage("This application or its return address is not recognised.");
  }

  const state = p.state;
  const refuse = (error, description) => {
    logOutcome({ endpoint: "authorize", clientId, redirectHost: redirectHost(redirectUri), outcome: error });
    return redirectToClient(redirectUri, { error, error_description: description, state, iss: `https://${host}` });
  };
  if (p.response_type !== "code") return refuse("unsupported_response_type", "response_type must be code");
  if (!p.code_challenge || !PKCE_VALUE.test(p.code_challenge)) return refuse("invalid_request", "code_challenge is required");
  if (p.code_challenge_method !== "S256") return refuse("invalid_request", "code_challenge_method must be S256");
  // The registered client's token store sends no resource, so for it an absent resource means /mcp.
  const resourceDefaulted = accepted.kind === "microsoft" && p.resource === undefined;
  if (!resourceDefaulted && !resourceMatches(p.resource, host))
    return refuse("invalid_target", "resource must name this server's /mcp URL");

  const keys = await loadBlobKeys();
  const cookieNonce = randomBytes(24).toString("base64url");
  const consentBlob = signBlob(
    {
      clientId,
      redirectUri,
      state: state ?? null,
      codeChallenge: p.code_challenge,
      scope: cutScope(p.scope),
      resource: `https://${host}/mcp`,
      nonce: cookieNonce,
    },
    keys,
    { typ: "consent", ttlSeconds: CONSENT_TTL_SECONDS },
  );
  logOutcome({ endpoint: "authorize", clientId, redirectHost: redirectHost(redirectUri), outcome: "consent_shown", kind: accepted.kind });
  return consentPage({ redirectUri, clientName: accepted.clientName, consentBlob, cookieNonce });
}

// A blob that fails its MAC may have been signed under a key version this container has not read
// yet. One forced read of the keys settles it, and the check runs again only when the keys changed.
async function verifyWithKeyRefresh(blob, expectedTyp) {
  const keys = await loadBlobKeys();
  const verified = verifyBlob(blob, keys, expectedTyp);
  if (verified.ok || verified.reason !== "bad_mac") return { verified, keys };
  const refreshedKeys = await loadBlobKeys({ forceRefresh: true });
  if (blobKeyRegistriesEqual(refreshedKeys, keys)) return { verified, keys };
  return { verified: verifyBlob(blob, refreshedKeys, expectedTyp), keys: refreshedKeys };
}

// The consent blob and the cookie that the consent page set must both hold, for either form.
async function checkConsentPost({ event, endpoint, logFields = {} }) {
  const parsed = formParams(event);
  if (!parsed.ok) return { refusal: errorPage(parsed.description) };
  const { verified, keys } = await verifyWithKeyRefresh(parsed.params.consent, "consent");
  if (!verified.ok) {
    logOutcome({ endpoint, ...logFields, outcome: `consent_${verified.reason}` });
    return { refusal: errorPage("This sign-in request has expired or is not valid.") };
  }
  const { nonce, ...fields } = verified.fields;
  if (!constantTimeEqual(readCookie(event, CONSENT_COOKIE), nonce)) {
    logOutcome({ endpoint, ...logFields, clientId: fields.clientId, outcome: "consent_cookie_mismatch" });
    return { refusal: errorPage("This sign-in request was not started in this browser.") };
  }
  return { params: parsed.params, fields, nonce, keys };
}

async function handleAuthorizePost({ event, host }) {
  const checked = await checkConsentPost({ event, endpoint: "authorize_consent" });
  if (checked.refusal) return checked.refusal;
  const { fields, keys } = checked;
  const upstreamBlob = signBlob(fields, keys, { typ: "upstream", ttlSeconds: UPSTREAM_TTL_SECONDS });
  const url = new URL(process.env.MCP_UPSTREAM_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", process.env.MCP_UPSTREAM_CLIENT_ID);
  url.searchParams.set("redirect_uri", `https://${host}/mcp/oauth/callback`);
  url.searchParams.set("code_challenge", fields.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("scope", fields.scope);
  url.searchParams.set("state", upstreamBlob);
  logOutcome({
    endpoint: "authorize_consent",
    clientId: fields.clientId,
    redirectHost: redirectHost(fields.redirectUri),
    outcome: "to_upstream",
  });
  return redirect(url.toString(), {
    "Set-Cookie": `${CONSENT_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`,
  });
}

function pkceChallengeOf(verifier) {
  return createHash("sha256").update(verifier).digest("base64url");
}

function reviewerViewer(event, host) {
  return {
    ipAddress: firstPublicIp(forwardedIpsOf(getHeader(event.headers, "x-forwarded-for"))),
    serverName: host,
    serverPath: REVIEWER_PATH,
    userAgent: getHeader(event.headers, "user-agent"),
  };
}

// The typed user name and password are compared here, in constant time, before Cognito is called,
// so a wrong guess never reaches the demo user's sign-in and cannot lock it. Both comparisons run
// whatever the first answers.
async function handleReviewerPost({ event, request, host }) {
  const endpoint = "reviewer";
  if (!reviewerSignInEnabled()) return http404NotFoundResponse({ request, headers: {}, message: "Not found" });
  validateEnv(["MCP_USER_POOL_ID", "MCP_REVIEWER_USERNAME", "MCP_REVIEWER_PASSWORD_SECRET_NAME", "MCP_REVIEWER_TOTP_SECRET_NAME"]);
  const checked = await checkConsentPost({ event, endpoint });
  if (checked.refusal) return checked.refusal;
  const { params, fields, nonce, keys } = checked;
  const base = { endpoint, clientId: fields.clientId, redirectHost: redirectHost(fields.redirectUri) };

  const storedPassword = await readSecret(process.env.MCP_REVIEWER_PASSWORD_SECRET_NAME);
  const usernameMatched = constantTimeEqual(params.username, process.env.MCP_REVIEWER_USERNAME);
  const passwordMatched = constantTimeEqual(params.password, storedPassword);
  if (!usernameMatched || !passwordMatched) {
    logOutcome({ ...base, outcome: "credentials_refused", usernameMatched });
    const accepted = await acceptClient({ clientId: fields.clientId, redirectUri: fields.redirectUri });
    if (!accepted.ok) return errorPage("This application or its return address is not recognised.");
    return consentPage({
      redirectUri: fields.redirectUri,
      clientName: accepted.clientName,
      consentBlob: params.consent,
      cookieNonce: nonce,
      statusCode: 401,
      refusal: REVIEWER_REFUSED,
    });
  }

  const trace = {};
  let tokens;
  try {
    tokens = await signInReviewer({ viewer: reviewerViewer(event, host), password: storedPassword, trace });
  } catch (error) {
    logOutcome({ ...base, outcome: "cognito_refused", usernameMatched, cognitoErrorName: error?.name, ...trace });
    return errorPage("The demo sign-in could not be completed. Try again in a minute.");
  }

  const reviewerCodeId = randomUUID();
  const sealed = await sealFor(
    REVIEWER_CODE_PURPOSE,
    { access_token: tokens.AccessToken, refresh_token: tokens.RefreshToken, expires_in: tokens.ExpiresIn },
    reviewerCodeKey(reviewerCodeId),
  );
  await putReviewerCode(reviewerCodeId, sealed);
  const codeBlob = signBlob(
    {
      reviewerCodeId,
      clientId: fields.clientId,
      redirectUri: fields.redirectUri,
      scope: fields.scope,
      codeChallenge: fields.codeChallenge,
    },
    keys,
    { typ: "code", ttlSeconds: CODE_TTL_SECONDS },
  );
  logOutcome({ ...base, outcome: "code_issued", usernameMatched, ...trace });
  return reviewerReturnPage(fields.redirectUri, { code: codeBlob, state: fields.state ?? undefined, iss: `https://${host}` });
}

// A 200 page with a refresh, not a 302: Chrome applies the consent page's form-action to every
// redirect after the form POST, so a return address that redirects on to another origin is blocked.
export function reviewerReturnPage(redirectUri, params) {
  const returnUrl = escapeHtml(clientReturnUrl(redirectUri, params));
  return htmlPage(
    200,
    "Signed in",
    `<h1>Signed in</h1><p>Returning to the application.</p><p><a href="${returnUrl}">Continue to the application</a></p>` +
      `<meta http-equiv="refresh" content="0;url=${returnUrl}">`,
    { "Set-Cookie": `${CONSENT_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0` },
  );
}

async function handleCallback({ event, host }) {
  const parsed = queryParams(event);
  if (!parsed.ok) return errorPage(parsed.description);
  const p = parsed.params;
  const { verified, keys } = await verifyWithKeyRefresh(p.state, "upstream");
  if (!verified.ok) {
    logOutcome({ endpoint: "callback", outcome: `upstream_${verified.reason}` });
    return errorPage("This sign-in request has expired or is not valid.");
  }
  const { clientId, redirectUri, state, scope } = verified.fields;
  const iss = `https://${host}`;
  if (p.error) {
    const error = OAUTH_ERROR_CODE.test(p.error) ? p.error : "server_error";
    logOutcome({ endpoint: "callback", clientId, redirectHost: redirectHost(redirectUri), outcome: `upstream_error_${error}` });
    return redirectToClient(redirectUri, { error, state, iss });
  }
  if (!p.code) {
    logOutcome({ endpoint: "callback", clientId, redirectHost: redirectHost(redirectUri), outcome: "upstream_no_code" });
    return redirectToClient(redirectUri, { error: "server_error", state, iss });
  }
  const codeBlob = signBlob({ code: p.code, clientId, redirectUri, scope }, keys, { typ: "code", ttlSeconds: CODE_TTL_SECONDS });
  logOutcome({ endpoint: "callback", clientId, redirectHost: redirectHost(redirectUri), outcome: "code_relayed" });
  return redirectToClient(redirectUri, { code: codeBlob, state, iss });
}

async function postUpstream(url, form) {
  const { response } = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
      body: new URLSearchParams(form).toString(),
    },
    UPSTREAM_TIMEOUT_MS,
  );
  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, ok: response.ok, body };
}

function tokenSuccess(request, upstreamBody, scope) {
  const data = {
    access_token: upstreamBody.access_token,
    token_type: "Bearer",
    expires_in: upstreamBody.expires_in,
  };
  if (upstreamBody.refresh_token) data.refresh_token = upstreamBody.refresh_token;
  if (scope) data.scope = scope;
  return http200OkResponse({ request, headers: { ...NO_STORE }, data });
}

async function exchangeUpstream({ request, form, scope, logFields }) {
  let upstream;
  try {
    upstream = await postUpstream(process.env.MCP_UPSTREAM_TOKEN_URL, form);
  } catch (error) {
    logOutcome({ ...logFields, outcome: "upstream_unreachable", errorName: error?.name });
    return oauthError(request, "invalid_grant", "The grant could not be exchanged");
  }
  if (!upstream.ok || typeof upstream.body?.access_token !== "string") {
    const upstreamError =
      typeof upstream.body?.error === "string" && OAUTH_ERROR_CODE.test(upstream.body.error) ? upstream.body.error : "unknown";
    logOutcome({ ...logFields, outcome: "upstream_refused", upstreamStatus: upstream.status, upstreamError });
    return oauthError(request, "invalid_grant", "The grant is invalid, expired or revoked");
  }
  logOutcome({ ...logFields, outcome: "tokens_issued" });
  return tokenSuccess(request, upstream.body, scope);
}

// A reviewer code names a stored item that holds the sealed tokens. The verifier is checked before
// the item is taken, so a wrong verifier does not use the code up.
async function redeemReviewerCode({ request, p, reviewerCodeId, codeChallenge, scope, clientId, redirectUri }) {
  const logFields = { endpoint: "token", grantType: "authorization_code", clientId, redirectHost: redirectHost(redirectUri) };
  if (!constantTimeEqual(pkceChallengeOf(p.code_verifier), codeChallenge)) {
    logOutcome({ ...logFields, outcome: "pkce_mismatch" });
    return oauthError(request, "invalid_grant", "The code verifier does not match");
  }
  const sealed = await takeReviewerCode(reviewerCodeId);
  if (!sealed) {
    logOutcome({ ...logFields, outcome: "reviewer_code_missing" });
    return oauthError(request, "invalid_grant", "The code is invalid or expired");
  }
  let tokens;
  try {
    tokens = await openFor(REVIEWER_CODE_PURPOSE, sealed, reviewerCodeKey(reviewerCodeId));
  } catch {
    logOutcome({ ...logFields, outcome: "reviewer_code_unsealable" });
    return oauthError(request, "invalid_grant", "The code is invalid or expired");
  }
  logOutcome({ ...logFields, outcome: "tokens_issued" });
  return tokenSuccess(request, tokens, scope);
}

function formDecode(value) {
  return decodeURIComponent(value.replaceAll("+", " "));
}

/**
 * HTTP Basic client credentials (RFC 6749 section 2.3.1: the id and the secret each form-encoded,
 * joined by a colon, then base64), or null when the header is absent or not Basic credentials.
 */
export function basicCredentialsOf(authorizationHeader) {
  if (typeof authorizationHeader !== "string" || !/^basic\s+/i.test(authorizationHeader)) return null;
  const decoded = Buffer.from(authorizationHeader.replace(/^basic\s+/i, "").trim(), "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon <= 0) return null;
  try {
    return { clientId: formDecode(decoded.slice(0, colon)), secret: formDecode(decoded.slice(colon + 1)) };
  } catch {
    return null;
  }
}

// Digests of equal length, so the comparison takes the same time whatever the presented length.
function secretsEqual(presented, expected) {
  const left = createHash("sha256").update(presented, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

function invalidClient(request, clientId, outcome) {
  logOutcome({ endpoint: "token", clientId, outcome });
  return http401UnauthorizedResponse({
    request,
    headers: { ...NO_STORE, "WWW-Authenticate": 'Basic realm="DIY Accounting Submit"' },
    message: "Client authentication failed",
    error: { error: "invalid_client", error_description: "Client authentication failed" },
  });
}

/**
 * The registered client's authentication at the token step: one method, client_secret_basic or
 * client_secret_post, carrying the secret held under MCP_MICROSOFT_CLIENT_SECRET_NAME.
 * @returns {Promise<{ok: true, clientId: string} | {ok: false, response: object}>}
 */
async function authenticateMicrosoftClient({ event, request, p }) {
  const basic = basicCredentialsOf(getHeader(event.headers, "authorization"));
  if (basic && p.client_secret !== undefined) {
    logOutcome({ endpoint: "token", clientId: basic.clientId, outcome: "two_client_auth_methods" });
    return { ok: false, response: oauthError(request, "invalid_request", "Use one client authentication method") };
  }
  if (basic && p.client_id !== undefined && p.client_id !== basic.clientId) {
    return { ok: false, response: invalidClient(request, p.client_id, "client_id_mismatch") };
  }
  const clientId = basic ? basic.clientId : p.client_id;
  if (!isMicrosoftClientId(clientId)) return { ok: false, response: invalidClient(request, clientId, "client_id_unknown") };
  const presented = basic ? basic.secret : p.client_secret;
  if (typeof presented !== "string" || !presented)
    return { ok: false, response: invalidClient(request, clientId, "client_secret_missing") };
  validateEnv(["MCP_MICROSOFT_CLIENT_SECRET_NAME"]);
  const expected = await readSecret(process.env.MCP_MICROSOFT_CLIENT_SECRET_NAME);
  if (!secretsEqual(presented, expected)) return { ok: false, response: invalidClient(request, clientId, "client_secret_wrong") };
  return { ok: true, clientId };
}

async function handleToken({ event, request, host }) {
  const parsed = formParams(event);
  if (!parsed.ok) return oauthError(request, "invalid_request", parsed.description);
  const p = { ...parsed.params };
  const basicClientId = basicCredentialsOf(getHeader(event.headers, "authorization"))?.clientId;
  const registeredClient = isMicrosoftClientId(basicClientId) || isMicrosoftClientId(p.client_id);
  if (registeredClient) {
    const authenticated = await authenticateMicrosoftClient({ event, request, p });
    if (!authenticated.ok) return authenticated.response;
    p.client_id = authenticated.clientId;
  }
  if (p.resource !== undefined && !resourceMatches(p.resource, host)) {
    logOutcome({ endpoint: "token", clientId: p.client_id, outcome: "invalid_target" });
    return oauthError(request, "invalid_target", "resource must name this server's /mcp URL");
  }

  if (p.grant_type === "authorization_code") {
    if (!p.code || !p.client_id || !p.redirect_uri)
      return oauthError(request, "invalid_request", "code, client_id and redirect_uri are required");
    if (!p.code_verifier || !PKCE_VALUE.test(p.code_verifier)) return oauthError(request, "invalid_request", "code_verifier is required");
    const { verified } = await verifyWithKeyRefresh(p.code, "code");
    if (!verified.ok) {
      logOutcome({ endpoint: "token", clientId: p.client_id, outcome: `code_${verified.reason}` });
      return oauthError(request, "invalid_grant", "The code is invalid or expired");
    }
    const { code, clientId, redirectUri, scope, reviewerCodeId, codeChallenge } = verified.fields;
    if (!constantTimeEqual(clientId, p.client_id) || !constantTimeEqual(redirectUri, p.redirect_uri)) {
      logOutcome({ endpoint: "token", clientId: p.client_id, outcome: "code_client_mismatch" });
      return oauthError(request, "invalid_grant", "The code was not issued to this client and redirect URI");
    }
    if (reviewerCodeId) return redeemReviewerCode({ request, p, reviewerCodeId, codeChallenge, scope, clientId, redirectUri });
    return exchangeUpstream({
      request,
      scope,
      form: {
        grant_type: "authorization_code",
        client_id: process.env.MCP_UPSTREAM_CLIENT_ID,
        code,
        redirect_uri: `https://${host}/mcp/oauth/callback`,
        code_verifier: p.code_verifier,
      },
      logFields: { endpoint: "token", grantType: "authorization_code", clientId, redirectHost: redirectHost(redirectUri) },
    });
  }

  if (p.grant_type === "refresh_token") {
    if (!p.refresh_token) return oauthError(request, "invalid_request", "refresh_token is required");
    if (!p.client_id || (p.client_id !== DCR_CLIENT_ID && !isCimdClientId(p.client_id) && !registeredClient)) {
      logOutcome({ endpoint: "token", outcome: "invalid_client" });
      return oauthError(request, "invalid_client", "client_id is not recognised");
    }
    return exchangeUpstream({
      request,
      scope: undefined,
      form: { grant_type: "refresh_token", client_id: process.env.MCP_UPSTREAM_CLIENT_ID, refresh_token: p.refresh_token },
      logFields: { endpoint: "token", grantType: "refresh_token", clientId: p.client_id },
    });
  }

  logOutcome({ endpoint: "token", clientId: p.client_id, outcome: "unsupported_grant_type" });
  return oauthError(request, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
}

async function handleRevoke({ event, request }) {
  const parsed = formParams(event);
  if (!parsed.ok) return oauthError(request, "invalid_request", parsed.description);
  if (!parsed.params.token) return oauthError(request, "invalid_request", "token is required");
  try {
    const upstream = await postUpstream(process.env.MCP_UPSTREAM_REVOKE_URL, {
      token: parsed.params.token,
      client_id: process.env.MCP_UPSTREAM_CLIENT_ID,
    });
    logOutcome({ endpoint: "revoke", clientId: parsed.params.client_id, outcome: "forwarded", upstreamStatus: upstream.status });
  } catch (error) {
    logOutcome({ endpoint: "revoke", clientId: parsed.params.client_id, outcome: "upstream_unreachable", errorName: error?.name });
  }
  return http200OkResponse({ request, headers: { ...NO_STORE }, data: {} });
}

const ROUTES = {
  "/.well-known/oauth-protected-resource": { GET: ({ request, host }) => metadataResponse(request, protectedResourceMetadata(host, "")) },
  "/.well-known/oauth-protected-resource/mcp": {
    GET: ({ request, host }) => metadataResponse(request, protectedResourceMetadata(host, "/mcp")),
  },
  "/.well-known/oauth-authorization-server": { GET: ({ request, host }) => metadataResponse(request, authorizationServerMetadata(host)) },
  "/mcp/oauth/register": { POST: handleRegister },
  "/mcp/oauth/authorize": { GET: handleAuthorizeGet, POST: handleAuthorizePost },
  [REVIEWER_PATH]: { POST: handleReviewerPost },
  "/mcp/oauth/callback": { GET: handleCallback },
  "/mcp/oauth/token": { POST: handleToken },
  "/mcp/oauth/revoke": { POST: handleRevoke },
};

function withJsonContentType(result) {
  if (!result.body) return result;
  if (Object.keys(result.headers || {}).some((name) => name.toLowerCase() === "content-type")) return result;
  return { ...result, headers: { ...result.headers, "Content-Type": "application/json" } };
}

function metadataResponse(request, data) {
  return http200OkResponse({ request, headers: { "Cache-Control": METADATA_CACHE_CONTROL }, data });
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  context.enterWith(new Map([["requestId", event?.requestContext?.requestId || randomBytes(8).toString("hex")]]));
  validateEnv([
    "MCP_PUBLIC_HOSTS",
    "MCP_UPSTREAM_AUTHORIZE_URL",
    "MCP_UPSTREAM_TOKEN_URL",
    "MCP_UPSTREAM_REVOKE_URL",
    "MCP_UPSTREAM_CLIENT_ID",
  ]);

  const path = requestPath(event).replace(/(.)\/$/, "$1");
  const method = requestMethod(event);
  const host = (getHeader(event.headers, "host") || "").toLowerCase();
  const request = new URL(`https://${publicHosts().includes(host) ? host : "unknown-host"}${path}`);

  if (!publicHosts().includes(host)) {
    logOutcome({ endpoint: path, outcome: "unknown_host" });
    return withJsonContentType(oauthError(request, "invalid_request", "Unknown host"));
  }

  const route = ROUTES[path];
  if (!route) return withJsonContentType(http404NotFoundResponse({ request, headers: {}, message: "Not found" }));
  const handler = route[method];
  if (!handler) return methodNotAllowed(Object.keys(route).join(", "));

  try {
    return withJsonContentType(await handler({ event, request, host }));
  } catch (error) {
    logger.error({ message: "MCP OAuth facade failed", endpoint: path, errorName: error?.name, errorMessage: error?.message });
    return withJsonContentType(http500ServerErrorResponse({ request, headers: { ...NO_STORE }, message: "server_error" }));
  }
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request
/* v8 ignore start */
export function apiEndpoint(app) {
  const handle = async (httpRequest, httpResponse) => {
    const event = buildLambdaEventFromHttpRequest(httpRequest);
    event.rawPath = httpRequest.path;
    event.rawQueryString = httpRequest.originalUrl?.split("?")[1] || "";
    const contentType = (httpRequest.get("content-type") || "").toLowerCase();
    if (contentType.startsWith("application/x-www-form-urlencoded") && httpRequest.body && typeof httpRequest.body === "object") {
      event.body = new URLSearchParams(httpRequest.body).toString();
    }
    const result = await ingestHandler(event);
    if (result.headers) httpResponse.set(result.headers);
    return httpResponse.status(result.statusCode).send(result.body || "");
  };
  app.get("/.well-known/oauth-protected-resource", handle);
  app.get("/.well-known/oauth-protected-resource/mcp", handle);
  app.get("/.well-known/oauth-authorization-server", handle);
  app.all("/mcp/oauth/:action", handle);
}
/* v8 ignore stop */
