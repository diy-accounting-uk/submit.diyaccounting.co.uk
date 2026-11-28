// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-30 Run a hosted MCP tool from the chat harness on a deployed environment
// - **Use when:** the operator plays an MCP chat harness script on ci or prod against the tools prod's hosted connector serves.
// - **Does:** mcpHarnessCallPost.js is the POST /api/v1/operator/mcp-harness/call Lambda. Its ingestHandler enforces the operator bundle, takes {tool, arguments, openBook}, refuses a tool prod's connector does not serve, opens the DIYA-GL book the page names again, and runs the tool over an in-memory MCP client with the hosted tool set, signed in as the caller. It answers {ok, result, openBook}; the page sends openBook back on its next call, so the Lambda keeps no state between calls.
// - **Run:** `POST /api/v1/operator/mcp-harness/call`
// - **Entry:** `app/functions/mcp/mcpHarnessCallPost.js:ingestHandler`
// - **Files:** app/functions/mcp/mcpHarnessCallPost.js, app/unit-tests/functions/mcpHarnessCallPost.test.js, web/public/mcp-harness.page.js
// - **Keywords:** mcp harness, operator, hosted tools, chat harness on prod, tool call route
// - **Related:** MCP-24, DATA-19
// @end-capability

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  getHeader,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http500ServerErrorResponse,
  parseRequestBody,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles, BundleAuthorizationError, BundleEntitlementError } from "../../services/bundleManagement.js";
import { initializeSalt } from "../../services/subHasher.js";
import { createSession } from "../../../mcp/lib/book-tools.js";
import { callHarnessTool } from "../../../mcp/lib/harness.js";
import { HOSTED_OVERRIDES, hostedToolNames } from "../../../mcp/lib/hosted-tools.js";

const logger = createLogger({ source: "app/functions/mcp/mcpHarnessCallPost.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/operator/mcp-harness/call", ingestHandler);
}
/* v8 ignore stop */

function refusedByBundleEnforcement(error, request) {
  if (error instanceof BundleAuthorizationError) {
    return http401UnauthorizedResponse({ request, message: error.message, error: { code: error.details?.code || "UNAUTHORIZED" } });
  }
  if (!(error instanceof BundleEntitlementError)) {
    logger.error({ message: "Unexpected error during bundle enforcement", error: error.message });
    return http500ServerErrorResponse({ request, message: "Authorization failure while checking entitlements" });
  }
  return http403ForbiddenResponse({
    request,
    message: "Only the operator plays the MCP chat harness here.",
    error: { code: error.details?.code || "BUNDLE_ENTITLEMENT_REQUIRED" },
  });
}

// The DIYA-GL book the page says is open, as the session's open_book left it.
function openBookOf(value) {
  if (!value || typeof value !== "object" || typeof value.bookId !== "string" || !value.bookId) return null;
  return { bookId: value.bookId, clientId: typeof value.clientId === "string" && value.clientId ? value.clientId : undefined };
}

export async function ingestHandler(event) {
  // enforceBundles reads the caller's bundles by hashed sub, which needs the salt loaded first.
  await initializeSalt();
  const { request } = extractRequest(event);
  try {
    await enforceBundles(event);
  } catch (error) {
    return refusedByBundleEnforcement(error, request);
  }

  const body = parseRequestBody(event) || {};
  const tools = hostedToolNames(process.env.ENVIRONMENT_NAME);
  const prodTools = hostedToolNames("prod");
  if (typeof body.tool !== "string" || !prodTools.includes(body.tool) || !tools.includes(body.tool)) {
    return http400BadRequestResponse({
      request,
      message: `tool must be one of the tools prod's hosted connector serves: ${prodTools.join(", ")}`,
    });
  }
  const authorization = getHeader(event.headers, "authorization") || "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length).trim() : "";
  const session = createSession({ credentials: { accessToken: async () => bearer, idToken: async () => bearer } });
  const serverOptions = { toolNames: prodTools, overrides: HOSTED_OVERRIDES };

  try {
    const opened = openBookOf(body.openBook);
    if (opened && body.tool !== "open_book") {
      const reopened = await callHarnessTool(session, "open_book", opened, serverOptions);
      if (!reopened.ok) return http200OkResponse({ request, data: { ok: false, result: reopened.result, openBook: null } });
    }
    const answer = await callHarnessTool(session, body.tool, body.arguments ?? {}, serverOptions);
    const openBook = session.cloud ? { bookId: session.cloud.bookId, clientId: session.cloud.clientId ?? null } : null;
    return http200OkResponse({ request, data: { ...answer, openBook } });
  } catch (error) {
    logger.error({ message: "The harness tool call failed", tool: body.tool, error: error.message });
    return http500ServerErrorResponse({ request, message: "The tool call failed", error: error.message });
  }
}
