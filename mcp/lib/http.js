// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// http.js -- the hosted MCP endpoint's streamable-HTTP transport. Each request
// gets its own server and a stateless web-standard transport that answers in
// JSON; the caller owns the session and the authentication.

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { HOSTED_TOOL_NAMES, hostedOverrides, securitySchemesOf } from "./hosted-tools.js";
import { createServer } from "./server.js";

// The SDK's tools/list answers only the descriptor fields it knows, and securitySchemes is not one, so
// each tool's schemes are copied from its _meta to the place that the clients which read them look first.
async function withSecuritySchemes(response) {
  if (!response.headers.get("content-type")?.includes("application/json")) return response;
  const answer = await response.json();
  for (const { result } of [answer].flat()) {
    for (const tool of result?.tools ?? []) tool.securitySchemes = tool._meta.securitySchemes;
  }
  return new Response(JSON.stringify(answer), { status: response.status, headers: response.headers });
}

/**
 * Answers one MCP request.
 * @param {Request} request
 * @param {{session: Object, toolNames?: string[], overrides?: Object, instructions?: string}} options
 * @returns {Promise<Response>}
 */
export async function handleMcpRequest(
  request,
  { session, toolNames = HOSTED_TOOL_NAMES, overrides = hostedOverrides(toolNames), instructions },
) {
  const server = createServer(session, { toolNames, overrides, instructions, securitySchemesOf });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return withSecuritySchemes(await transport.handleRequest(request));
}
