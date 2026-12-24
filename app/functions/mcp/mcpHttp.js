// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-18 Serve the submission MCP over HTTP behind CloudFront
// - **Use when:** a chat client must reach the submission MCP at `/mcp` with OAuth, or the routes, stack, edge behaviours or rate rules behind that endpoint need tracing.
// - **Does:** mcpHttp.js answers `/mcp` through handleMcpRequest in mcp/lib/http.js, with sessions in the mcp-sessions DynamoDB table; a session item also keeps the id of the session's HMRC grant (MCP-21). A POST with no Authorization header gets an answer to `initialize`, `notifications/initialized`, `ping` and `tools/list` from the environment's hosted tool list and stores no session; every other request without a valid token gets 401 with the `WWW-Authenticate` challenge, and a signed-in request with no `Mcp-Session-Id` starts the session. The table also keeps one open-book item per user (`book:<hashedSub>`), and a tool call whose session holds no book reopens the cloud book that user opened last, so a client that does not send back the session id keeps its book. mcpOauth.js serves the OAuth metadata documents under `/.well-known/oauth-*` and the authorization facade under `/mcp/oauth/*` in front of Cognito. McpStack.java creates both Lambdas, the codes entry Lambda (MCP-20) and the HMRC grant Lambda (MCP-21); deploy.yml's deploy-mcp job deploys it before deploy-api. EdgeStack.java sends `/mcp`, `/mcp/*` and `/.well-known/oauth-*` to the API Gateway origin with caching off and every viewer header forwarded, and counts those paths in a WAF rate rule keyed on the Authorization header instead of the per-IP rule; a request to them with no Authorization header is counted per address (McpAnonymousRateLimitRule). The consent page carries a Reviewer sign-in form for one demo user: POST `/mcp/oauth/reviewer` compares the typed user name and password with the stored secret before it calls Cognito, signs the user in through app/lib/mcpReviewerSignIn.js (admin password flow, then the one-time code from app/lib/totp.js), parks the sealed tokens in the sessions table (app/data/dynamoDbReviewerCodeRepository.js) and answers a 200 page whose meta refresh and link carry the code to the application, which the token route redeems once. A token in the `mcp-reviewer` group gets prod's tool set in every environment (mcp/lib/hosted-tools.js). EdgeStack.java blocks more than 10 reviewer POSTs in 300 seconds per address. MCP-26 seeds the user.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/mcp/mcpHttp.js`; `app/functions/mcp/mcpOauth.js`; `infra/main/java/co/uk/diyaccounting/submit/stacks/McpStack.java`
// - **Files:** app/functions/mcp/mcpHttp.js, app/functions/mcp/mcpOauth.js, mcp/lib/http.js, app/data/dynamoDbMcpSessionRepository.js, app/data/dynamoDbReviewerCodeRepository.js, app/lib/mcpReviewerSignIn.js, app/lib/totp.js, mcp/lib/hosted-tools.js, infra/main/java/co/uk/diyaccounting/submit/stacks/McpStack.java, infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java, .github/workflows/deploy.yml
// - **Keywords:** hosted mcp, mcp http, streamable http, oauth facade, well-known, protected resource, mcp session, mcp rate limit, anonymous tools/list, lazy sign-in, McpStack, deploy-mcp, reviewer sign-in, mcp-reviewer group
// - **Related:** MCP-01, MCP-02, MCP-26
// @end-capability

// app/functions/mcp/mcpHttp.js
// The hosted MCP endpoint. Answers initialize, ping and tools/list without a token; verifies the
// Cognito access token on every other request, keeps the MCP session in DynamoDB because Lambda
// keeps no process state between containers, and hands each request to the stateless
// streamable-HTTP transport in mcp/lib/http.js.

import { JwtVerifier } from "aws-jwt-verify";
import { createLogger, context } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { ANONYMOUS_MCP_SOURCE } from "../../lib/requestSource.js";
import { extractRequest, getHeader, setActorContextFromClaims } from "../../lib/httpResponseHelper.js";
import { buildLambdaEventFromHttpRequest } from "../../lib/httpServerToLambdaAdaptor.js";
import {
  HOSTED_CLIENT_ADDRESS_HEADER,
  firstPublicIp,
  forwardedIpsOf,
  signHostedClientAddress,
  viewerPortOf,
} from "../../lib/hostedClientAddress.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import {
  countAnonymousMcpCall,
  createMcpSession,
  deleteMcpSession,
  getMcpSession,
  getMcpUserBook,
  putMcpUserBook,
  updateMcpSessionCloud,
  updateMcpSessionHmrcGrant,
} from "../../data/dynamoDbMcpSessionRepository.js";
import { lookUpCompanyDeadlines } from "../../services/companiesHousePublicDeadlines.js";
import { anonymousMcpLookupRefusal, lookupRefusal } from "../../services/companiesHouseLookupLimit.js";
import { getSourceConsent } from "../../data/dynamoDbSourceConsentRepository.js";
import { handleMcpRequest } from "../../../mcp/lib/http.js";
import { ANONYMOUS_TOOL_NAMES, OAUTH_SCOPES, hostedInstructions, hostedToolNames } from "../../../mcp/lib/hosted-tools.js";
import { clientKindOf, clientNameForLog } from "../../../mcp/lib/client-kind.js";
import { createSession, holdsNewerVersion, markNewerVersionRead, restoreCloudBook } from "../../../mcp/lib/book-tools.js";
import { MCP_VENDOR_VERSION } from "../../../mcp/lib/client-headers.js";

const logger = createLogger({ source: "app/functions/mcp/mcpHttp.js" });

const HOSTED_POLL_BUDGET_MS = 20000;
const RESTORED_BOOK_CACHE_LIMIT = 8;
const SESSION_HEADER = "Mcp-Session-Id";
const BEARER_SCOPE = OAUTH_SCOPES.join(" ");

// The methods a caller with no Authorization header may send: the handshake, a ping and the lists,
// and beside them a tools/call of a tool in ANONYMOUS_TOOL_NAMES. A catalogue reads the tools
// before any sign-in, and a client starts sign-in at the 401 of its first call of any other tool. The
// answers hold nothing of an account. A client of protocol 2026-07-28 sends server/discover first: the
// transport answers 400, and the client goes on with initialize. At a 401 it asks for a sign-in instead.
const ANONYMOUS_METHODS = new Set([
  "server/discover",
  "initialize",
  "notifications/initialized",
  "ping",
  "tools/list",
  "resources/list",
  "resources/templates/list",
  "prompts/list",
]);

// The tools an anonymous request may call read no account. These refuse anyway, so an account tool
// that ran on that path would fail before it called any API.
const NO_CREDENTIALS = {
  accessToken: async () => {
    throw new Error("No token: sign in first");
  },
  idToken: async () => null,
};
async function noClientHeaders() {
  throw new Error("No token: sign in first");
}

// company_filing_deadlines reads the register here, in the Lambda. A call to the public route would
// count against the web ACL's limit for one address, which every hosted caller would share.
async function readDeadlines(companyNumber, refusalOf) {
  try {
    return await lookUpCompanyDeadlines(companyNumber, refusalOf);
  } catch (error) {
    // The caller reads a tool's error text, and one from AWS can name an account, a role or a secret.
    logger.error({ message: "The company deadlines tool failed", errorName: error.name, error: error.message });
    throw new Error("Companies House did not answer. Try again in a few minutes.", { cause: error });
  }
}

function foundDeadlines(result) {
  if (result.outcome !== "found") throw new Error(result.message);
  return result.data;
}

let tokenVerifier = null;
const restoredBooks = new Map();

/**
 * The bearer verifier, created once per container. Exported so a system test can cacheJwks a
 * local key pair into it.
 */
export function getTokenVerifier() {
  if (!tokenVerifier) {
    const clientId = process.env.MCP_TOKEN_CLIENT_ID;
    tokenVerifier = JwtVerifier.create({
      issuer: process.env.MCP_TOKEN_ISSUER,
      jwksUri: process.env.MCP_TOKEN_JWKS_URI,
      audience: null,
      customJwtCheck: ({ payload }) => {
        if (payload.token_use !== "access") throw new Error("token_use is not access");
        if (payload.client_id !== clientId) throw new Error("token was issued to another client");
      },
    });
  }
  return tokenVerifier;
}

function listFromEnv(name) {
  return (process.env[name] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function jsonRpcError(statusCode, message, headers = {}, id = null) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id }),
  };
}

// The most bytes one request body may hold. The WAF lets a POST to /mcp past its 8KB body rule so
// that a tool call can carry a person's records, and this is the cap in its place: the size a
// stored DIYA-GL book may have.
function requestBodyLimit() {
  const limit = Number(process.env.DIYA_GL_MAX_BYTES);
  if (!Number.isInteger(limit) || limit <= 0) throw new Error("DIYA_GL_MAX_BYTES must be a whole number of bytes above 0");
  return limit;
}

// The id of a single JSON-RPC message, so a refusal answers the request it refuses; null for a
// batch or a body that does not parse.
function jsonRpcId(bodyText) {
  try {
    const message = JSON.parse(bodyText);
    if (Array.isArray(message) || message === null || typeof message !== "object") return null;
    return typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
  } catch {
    return null;
  }
}

function megabytes(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function bodyTooLarge(host, bodyBytes, limit, bodyText) {
  const message =
    `This request is ${megabytes(bodyBytes)} MB, more than the ${megabytes(limit)} MB one call can carry. ` +
    `Drop the file on the VAT return page (https://${host}/hmrc/vat/submitVat.html) or the accounts page ` +
    `(https://${host}/companies-house/fileMicroEntityAccounts.html) instead.`;
  return jsonRpcError(413, message, {}, jsonRpcId(bodyText));
}

const SIGN_IN_SENTENCE = "Sign in to DIY Accounting Submit to use this tool.";

// Claude starts sign-in at the 401 and its header. ChatGPT starts it at a tool result whose _meta carries
// the challenge with an error and a description, so the 401 to a tools/call has that result as its body.
function unauthorized(host, tokenWasPresent, bodyText) {
  const resource = `Bearer resource_metadata="https://${host}/.well-known/oauth-protected-resource/mcp", scope="${BEARER_SCOPE}"`;
  const headers = { "WWW-Authenticate": resource + (tokenWasPresent ? ', error="invalid_token"' : "") };
  if (jsonRpcMethod(bodyText) !== "tools/call") return jsonRpcError(401, "Unauthorized", headers);
  const result = {
    isError: true,
    content: [{ type: "text", text: SIGN_IN_SENTENCE }],
    _meta: { "mcp/www_authenticate": [`${resource}, error="invalid_token", error_description="${SIGN_IN_SENTENCE}"`] },
  };
  return {
    statusCode: 401,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: jsonRpcId(bodyText), result }),
  };
}

function method(event) {
  return (event.requestContext?.http?.method || event.httpMethod || "GET").toUpperCase();
}

function decodedBody(event) {
  if (event.body === undefined || event.body === null) return "";
  return event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : String(event.body);
}

// The JSON-RPC method of a single message. A batch or a body that does not parse has none, so it
// never counts as an anonymous method.
function jsonRpcMethod(bodyText) {
  try {
    const message = JSON.parse(bodyText);
    if (Array.isArray(message) || typeof message?.method !== "string") return null;
    return message.method;
  } catch {
    return null;
  }
}

// True for one JSON-RPC message that needs no sign-in: an anonymous method, or a call of a tool in
// ANONYMOUS_TOOL_NAMES.
function needsNoSignIn(rpcMethod, bodyText) {
  if (rpcMethod === "tools/call") return ANONYMOUS_TOOL_NAMES.includes(JSON.parse(bodyText).params?.name);
  return ANONYMOUS_METHODS.has(rpcMethod);
}

// The name an initialize request gives for its client (params.clientInfo.name), or null.
function initializeClientName(bodyText) {
  try {
    const name = JSON.parse(bodyText)?.params?.clientInfo?.name;
    return typeof name === "string" ? name : null;
  } catch {
    return null;
  }
}

function buildRequest(event, host, httpMethod, bodyText) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers || {})) {
    if (value !== undefined && value !== null && name.toLowerCase() !== "host") headers.set(name, String(value));
  }
  const hasBody = httpMethod !== "GET" && httpMethod !== "HEAD";
  return new Request(`https://${host}/mcp`, { method: httpMethod, headers, body: hasBody ? bodyText : undefined });
}

// What the caller at /mcp gives for HMRC's fraud prevention headers. An AI client sends no device
// data, so its public address is all there is to pass on.
function hostedClientHeaders(event, sub) {
  const address = signHostedClientAddress({
    sub,
    ip: firstPublicIp(forwardedIpsOf(getHeader(event.headers, "x-forwarded-for"))),
    port: viewerPortOf(getHeader(event.headers, "cloudfront-viewer-address")),
    collectedAt: new Date().toISOString(),
  });
  return { [HOSTED_CLIENT_ADDRESS_HEADER]: address, "Gov-Vendor-Version": MCP_VENDOR_VERSION };
}

function pointerKey(hashedSub, pointer) {
  return `${hashedSub}:${pointer.bookId}:${pointer.etag}`;
}

function samePointer(a, b) {
  if (!a || !b) return a === b;
  return (
    a.bookId === b.bookId &&
    (a.clientId ?? null) === (b.clientId ?? null) &&
    a.etag === b.etag &&
    Boolean(a.newerVersionRead) === Boolean(b.newerVersionRead)
  );
}

// What a session stores of its open book: which version it holds, and whether the person has still to be told
// that it is newer than the one they opened.
function pointerOf(session) {
  if (!session.cloud) return null;
  return holdsNewerVersion(session) ? { ...session.cloud, newerVersionRead: true } : session.cloud;
}

function rememberBook(key, session) {
  restoredBooks.delete(key);
  restoredBooks.set(key, {
    book: session.book,
    lines: session.lines,
    product: session.product,
    sourcePath: session.sourcePath,
    cloud: session.cloud,
  });
  while (restoredBooks.size > RESTORED_BOOK_CACHE_LIMIT) {
    restoredBooks.delete(restoredBooks.keys().next().value);
  }
}

async function loadStoredBook(session, hashedSub, pointer) {
  const key = pointerKey(hashedSub, pointer);
  const cached = restoredBooks.get(key);
  if (cached) {
    Object.assign(session, cached);
  } else {
    await restoreCloudBook(session, pointer);
    rememberBook(key, session);
  }
  // The account answers its latest version only, which is newer than the pointer's after a save elsewhere.
  if (pointer.newerVersionRead || session.cloud.etag !== pointer.etag) markNewerVersionRead(session);
}

// A client that does not send back the Mcp-Session-Id starts a new session on every call, so a
// tool call whose session holds no book takes the one this user opened last. The pointer is keyed
// by the caller's own hashedSub, so it never names another user's book. A book that cannot be
// reopened leaves the session without one, and open_book still works. Answers the stored pointer.
async function loadUserBook(session, hashedSub) {
  const pointer = await getMcpUserBook(hashedSub);
  if (!pointer) return null;
  try {
    await loadStoredBook(session, hashedSub, pointer);
    logger.info({ message: "MCP book restored from the user's last open book" });
  } catch (error) {
    logger.warn({ message: "MCP user's last open book could not be restored", reason: error.message });
  }
  return pointer;
}

async function mapResponse(response, extraHeaders) {
  const headers = { ...Object.fromEntries(response.headers), ...extraHeaders };
  return { statusCode: response.status, headers, body: await response.text() };
}

export async function ingestHandler(event) {
  // Each invocation starts a fresh request context, as the other routes' requests have, so the
  // calls it makes to HMRC, Companies House or Stripe record its request id, source and actor, and
  // none of a warm container's previous caller carries over.
  context.enterWith(new Map());
  extractRequest(event);
  const httpMethod = method(event);
  const host = (getHeader(event.headers, "host") || "").toLowerCase();
  const publicHosts = listFromEnv("MCP_PUBLIC_HOSTS").map((h) => h.toLowerCase());
  if (!publicHosts.includes(host)) return jsonRpcError(403, "Unknown host");

  const origin = getHeader(event.headers, "origin");
  if (origin && !listFromEnv("MCP_ALLOWED_ORIGINS").includes(origin)) return jsonRpcError(403, "Origin not allowed");

  if (httpMethod === "GET") return jsonRpcError(405, "Method not allowed", { Allow: "POST, DELETE" });
  if (httpMethod !== "POST" && httpMethod !== "DELETE") {
    return jsonRpcError(405, "Method not allowed", { Allow: "POST, DELETE" });
  }

  const bodyText = decodedBody(event);
  const limit = requestBodyLimit();
  const bodyBytes = Buffer.byteLength(bodyText, "utf8");
  if (bodyBytes > limit) {
    logger.warn({ message: "MCP request body over the limit", bodyBytes, limit });
    return bodyTooLarge(host, bodyBytes, limit, bodyText);
  }
  const rpcMethod = httpMethod === "POST" ? jsonRpcMethod(bodyText) : null;

  const authorization = getHeader(event.headers, "authorization");
  if (!authorization) {
    if (needsNoSignIn(rpcMethod, bodyText)) return answerAnonymously(event, host, bodyText, rpcMethod);
    return unauthorized(host, false, bodyText);
  }
  const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length).trim() : null;
  if (!token) return unauthorized(host, true, bodyText);

  let sub;
  let groups;
  try {
    const payload = await getTokenVerifier().verify(token);
    sub = payload.sub;
    groups = Array.isArray(payload["cognito:groups"]) ? payload["cognito:groups"] : [];
    setActorContextFromClaims(payload);
  } catch (error) {
    logger.warn({ message: "MCP bearer rejected", reason: error.message });
    return unauthorized(host, true, bodyText);
  }

  await initializeSalt();
  const hashedSub = hashSub(sub);

  const startsSession = rpcMethod === "initialize";

  // A client that listed the tools without a token holds no session, so its first signed-in
  // request after the 401 can come without one; that request starts the session.
  let stored = null;
  let sessionCreated = false;
  if (!startsSession) {
    const sessionId = getHeader(event.headers, SESSION_HEADER);
    if (sessionId) {
      stored = await getMcpSession(sessionId);
      if (!stored || stored.hashedSub !== hashedSub) return jsonRpcError(404, "Session not found");
    } else if (httpMethod === "DELETE") {
      return jsonRpcError(400, `${SESSION_HEADER} header is required`);
    }
  }

  if (httpMethod === "DELETE") {
    await deleteMcpSession(stored.sessionId);
    return { statusCode: 204, headers: {}, body: "" };
  }

  // Only initialize names its client; a session started by any other request has no name.
  const clientName = startsSession ? initializeClientName(bodyText) : null;
  const client = stored?.client ?? clientKindOf(clientName);
  const session = createSession({
    credentials: { accessToken: async () => token, idToken: async () => null },
    pollBudgetMs: HOSTED_POLL_BUDGET_MS,
    clientHeaders: async () => hostedClientHeaders(event, sub),
    client,
  });

  if (stored) session.hmrcGrant = stored.hmrcGrant ?? null;
  // A signed-in lookup is charged to the account's share and to the budget of all signed-in lookups.
  session.companyDeadlines = async (companyNumber) =>
    foundDeadlines(await readDeadlines(companyNumber, (calls) => lookupRefusal(sub, calls)));
  // connect_source and pull_source open the credential the caller connected on the settings page, and no other.
  session.sourceCredential = async (source) => (await getSourceConsent(hashedSub, source))?.credential ?? null;

  let extraHeaders = {};
  if (startsSession) {
    const created = await createMcpSession(hashedSub, client);
    // The raw name, once a session, so the fold in client-kind.js can be checked against what clients send.
    logger.info({ message: "MCP session client", clientName: clientNameForLog(clientName), client });
    extraHeaders = { [SESSION_HEADER]: created.sessionId };
  } else if (!stored) {
    stored = await createMcpSession(hashedSub, client);
    sessionCreated = true;
    extraHeaders = { [SESSION_HEADER]: stored.sessionId };
  } else if (stored.cloud && rpcMethod === "tools/call") {
    try {
      await loadStoredBook(session, hashedSub, stored.cloud);
    } catch (error) {
      logger.warn({ message: "MCP session book could not be restored", sessionId: stored.sessionId, reason: error.message });
      return jsonRpcError(500, "The session's book could not be reopened");
    }
  }

  const userBook = rpcMethod === "tools/call" && !session.cloud ? await loadUserBook(session, hashedSub) : null;
  const startingPointer = stored?.cloud ?? userBook;

  const response = await handleMcpRequest(buildRequest(event, host, httpMethod, bodyText), {
    session,
    toolNames: hostedToolNames(process.env.ENVIRONMENT_NAME, groups),
    instructions: hostedInstructions(process.env.ENVIRONMENT_NAME, groups),
  });
  const result = await mapResponse(response, extraHeaders);

  const pointer = pointerOf(session);
  if (stored && pointer && !samePointer(pointer, stored.cloud)) {
    rememberBook(pointerKey(hashedSub, pointer), session);
    await updateMcpSessionCloud(stored.sessionId, pointer);
  }
  if (pointer && !samePointer(pointer, startingPointer)) {
    await putMcpUserBook(hashedSub, pointer);
  }
  if (stored && (session.hmrcGrant?.grantId ?? null) !== (stored.hmrcGrant?.grantId ?? null)) {
    await updateMcpSessionHmrcGrant(stored.sessionId, session.hmrcGrant);
  }
  if (sessionCreated) logger.info({ message: "MCP session started by a signed-in request", method: rpcMethod, client });
  return result;
}

// Answers an anonymous method from the environment's hosted tool list, or a call of a tool that needs no
// sign-in. It reads no account and stores no session, so a caller without a token cannot fill the
// sessions table.
async function answerAnonymously(event, host, bodyText, rpcMethod) {
  const startedAt = Date.now();
  context.set("requestSource", ANONYMOUS_MCP_SOURCE);
  logger.info({ message: "MCP request without a token", method: rpcMethod });
  const session = createSession({
    credentials: NO_CREDENTIALS,
    pollBudgetMs: HOSTED_POLL_BUDGET_MS,
    clientHeaders: noClientHeaders,
    anonymous: true,
  });
  let lookup = null;
  session.companyDeadlines = async (companyNumber) => {
    lookup = { outcome: "failed" };
    lookup = await readDeadlines(companyNumber, anonymousMcpLookupRefusal);
    return foundDeadlines(lookup);
  };
  const response = await handleMcpRequest(buildRequest(event, host, "POST", bodyText), {
    session,
    toolNames: hostedToolNames(process.env.ENVIRONMENT_NAME),
    instructions: hostedInstructions(process.env.ENVIRONMENT_NAME),
  });
  const result = await mapResponse(response, {});
  const toolResult = rpcMethod === "tools/call" ? toolResultOf(result.body) : null;
  if (toolResult) {
    await recordAnonymousCall({
      tool: JSON.parse(bodyText).params.name,
      client: clientKindOf(getHeader(event.headers, "user-agent")),
      outcome: anonymousOutcome(toolResult, lookup),
      durationMs: Date.now() - startedAt,
    });
  }
  return result;
}

// The tool's result in an answer, or null for an answer that holds none: the empty body of a notification,
// and the JSON-RPC error of a request that the transport or the protocol refused before the tool ran.
function toolResultOf(answerText) {
  return answerText ? (JSON.parse(answerText).result ?? null) : null;
}

// How a tool call with no sign-in ended. A refusal with no lookup behind it is one of the call's arguments.
function anonymousOutcome(toolResult, lookup) {
  if (!toolResult.isError) return "answered";
  if (!lookup || lookup.outcome === "invalid") return "invalid";
  if (lookup.outcome === "not_found") return "not-found";
  return lookup.refusal?.reason === "budget_spent" ? "refused-budget" : "failed";
}

// The log line, the metric and the day's counter of one tool call with no sign-in. None holds an argument
// of the call, an address or a user. A counter that cannot be written leaves the answer as it is.
async function recordAnonymousCall({ tool, client, outcome, durationMs }) {
  logger.info({ message: "MCP anonymous tool call", tool, client, outcome, durationMs });
  emitMetric({
    namespace: "Submit/Business",
    metricName: "McpAnonymousToolCall",
    dimensions: { Tool: tool, Client: client, Outcome: outcome },
  });
  try {
    await countAnonymousMcpCall({ tool, client, outcome });
  } catch (error) {
    logger.warn({ message: "MCP anonymous tool call counter failed", error: error.message });
  }
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request. The
// body goes out verbatim: the shared response builder would JSON-parse it and turn a 202's empty
// body into {}.
/* v8 ignore start */
export function apiEndpoint(app) {
  const handle = async (httpRequest, httpResponse) => {
    const event = buildLambdaEventFromHttpRequest(httpRequest);
    event.httpMethod = httpRequest.method;
    event.body = httpRequest.body === undefined || httpRequest.method === "GET" ? "" : JSON.stringify(httpRequest.body);
    const result = await ingestHandler(event);
    if (result.headers) httpResponse.set(result.headers);
    return httpResponse.status(result.statusCode).send(result.body || "");
  };
  app.post("/mcp", handle);
  app.delete("/mcp", handle);
  app.get("/mcp", handle);
}
/* v8 ignore stop */
