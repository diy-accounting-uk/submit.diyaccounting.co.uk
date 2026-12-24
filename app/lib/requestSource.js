// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Where an inbound request came from, so the outbound calls it makes can be counted by source.

// The header the GitHub workflows, the operator's local scripts and Submit's MCP server set on
// their requests.
export const REQUEST_SOURCE_HEADER = "x-diya-source";

// A tool call that the hosted MCP endpoint answers with no sign-in. The endpoint sets it; no header does.
export const ANONYMOUS_MCP_SOURCE = "mcp-anonymous";

const HEADER_SOURCES = new Set(["github", "workstation", "submit"]);

// A browser call carries the page's host in Origin or Referer.
const HOST_SOURCES = [
  ["spreadsheets", (host) => host === "spreadsheets.diyaccounting.co.uk" || host.endsWith(".spreadsheets.diyaccounting.co.uk")],
  ["diya-gl", (host) => /(^|\.)diya-gl\.(co\.uk|com)$/.test(host)],
  ["submit", (host) => host === "submit.diyaccounting.co.uk" || host.endsWith(".submit.diyaccounting.co.uk")],
];

function headerOf(headers, name) {
  if (!headers) return null;
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry ? entry[1] : null;
}

function hostOfUrl(value) {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The source of an inbound request: github, workstation or submit from the source header; spreadsheets,
 * diya-gl or submit from the Origin or Referer host; submit for the hosted MCP endpoint; otherwise
 * other.
 * @param {Record<string, string>|undefined} headers
 * @param {string|undefined} path - the request path
 * @returns {"github"|"workstation"|"submit"|"spreadsheets"|"diya-gl"|"other"}
 */
export function requestSourceOf(headers, path) {
  const given = String(headerOf(headers, REQUEST_SOURCE_HEADER) || "").toLowerCase();
  if (HEADER_SOURCES.has(given)) return given;
  const host = hostOfUrl(headerOf(headers, "origin")) || hostOfUrl(headerOf(headers, "referer"));
  const byHost = host && HOST_SOURCES.find(([, matches]) => matches(host));
  if (byHost) return byHost[0];
  if (typeof path === "string" && (path === "/mcp" || path.startsWith("/mcp/"))) return "submit";
  return "other";
}

/**
 * The source an outbound call is recorded with. A call made with no inbound request is scheduled.
 * A call for a test user or a probe that no header placed is a pipeline's.
 * @param {string|undefined} requestSource - the inbound request's source, when there is one
 * @param {string|undefined} actor - the actor class of the caller
 * @returns {string}
 */
export function callSourceOf(requestSource, actor) {
  if (!requestSource) return "scheduled";
  const placedByHeader = requestSource === "github" || requestSource === "workstation";
  if (!placedByHeader && (actor === "test-user" || actor === "probe")) return "github";
  return requestSource;
}
