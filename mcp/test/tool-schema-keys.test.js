// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mcp/test/tool-schema-keys.test.js
// The Anthropic API refuses a tool whose input property key does not match ^[a-zA-Z0-9_.-]{1,64}$,
// and a Claude client then drops the tool. Every tool's input schema, local and hosted, as tools/list
// answers it, keeps to that pattern at every depth.

import { describe, expect, it } from "vitest";
import { createSession } from "../lib/book-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES } from "../lib/hosted-tools.js";
import { handleMcpRequest } from "../lib/http.js";
import { createServer } from "../lib/server.js";

const PROPERTY_KEY = /^[a-zA-Z0-9_.-]{1,64}$/;

async function listedTools(toolNames, overrides) {
  const response = await handleMcpRequest(
    new Request("https://submit.diyaccounting.co.uk/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
    { session: createSession(), toolNames, overrides },
  );
  return (await response.json()).result.tools;
}

// Each property key of a JSON schema, with the path to it, at every depth.
function propertyKeys(schema, path) {
  if (!schema || typeof schema !== "object") return [];
  const keys = [];
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    keys.push(`${path}.${key}`, ...propertyKeys(child, `${path}.${key}`));
  }
  for (const nested of [
    schema.items,
    schema.additionalProperties,
    ...(schema.anyOf ?? []),
    ...(schema.oneOf ?? []),
    ...(schema.allOf ?? []),
  ]) {
    keys.push(...propertyKeys(nested, path));
  }
  return keys;
}

function badKeys(tools, kind) {
  return tools
    .flatMap((tool) => propertyKeys(tool.inputSchema, `${kind}:${tool.name}`))
    .filter((entry) => !PROPERTY_KEY.test(entry.slice(entry.lastIndexOf(".") + 1)));
}

describe("every tool's input property keys", () => {
  it("match the pattern the Anthropic API accepts, for each local tool", async () => {
    const localNames = Object.keys(createServer(createSession())._registeredTools);
    const tools = await listedTools(localNames, {});
    expect(tools).toHaveLength(localNames.length);
    expect(badKeys(tools, "local")).toEqual([]);
  });

  it("match the pattern the Anthropic API accepts, for each hosted tool", async () => {
    const tools = await listedTools(HOSTED_TOOL_NAMES, HOSTED_OVERRIDES);
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["add_sale_line", "add_purchase_line", "add_bank_line", "add_payroll_line"]),
    );
    expect(badKeys(tools, "hosted")).toEqual([]);
  });
});
