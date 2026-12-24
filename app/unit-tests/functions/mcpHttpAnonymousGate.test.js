// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/mcpHttpAnonymousGate.test.js
// The list of tools that need no sign-in, made wrong on purpose: here it names every hosted tool. An
// account tool then runs with no token, and must fail before it calls an API or reads a session.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

vi.mock("../../../mcp/lib/hosted-tools.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, ANONYMOUS_TOOL_NAMES: actual.HOSTED_TOOL_NAMES };
});

const sessionStore = vi.hoisted(() => ({ calls: [] }));
vi.mock("@app/data/dynamoDbMcpSessionRepository.js", () => {
  const record = (name) => async () => {
    sessionStore.calls.push(name);
  };
  return {
    countAnonymousMcpCall: async () => {},
    createMcpSession: record("createMcpSession"),
    getMcpSession: record("getMcpSession"),
    updateMcpSessionCloud: record("updateMcpSessionCloud"),
    updateMcpSessionHmrcGrant: record("updateMcpSessionHmrcGrant"),
    deleteMcpSession: record("deleteMcpSession"),
    getMcpUserBook: record("getMcpUserBook"),
    putMcpUserBook: record("putMcpUserBook"),
  };
});

const { ingestHandler } = await import("@app/functions/mcp/mcpHttp.js");

const HOST = "submit.test.example";
const ACCOUNT_CALLS = [
  ["list_books", {}],
  ["open_book", { bookId: "book-1" }],
  ["new_book", { product: "ltd", businessName: "Example Ltd", yearEnd: "2026-12-31" }],
  ["list_vat_receipts", {}],
  ["get_vat_receipt", { name: "2026-08-07T10:15:00.000Z-123456789012.json" }],
  ["list_accounts_receipts", {}],
  ["get_filed_accounts", { companyNumber: "00000008" }],
  ["new_book_from_companies_house", { companyNumber: "00000008" }],
  ["request_hmrc_authorisation", { services: ["vat"] }],
  ["list_clients", {}],
];

describe("an account tool that the list wrongly opened", () => {
  let fetchMock;

  beforeEach(() => {
    sessionStore.calls.length = 0;
    vi.stubEnv("ENVIRONMENT_NAME", "ci");
    vi.stubEnv("MCP_PUBLIC_HOSTS", HOST);
    vi.stubEnv("DIYA_SUBMIT_BASE_URL", `https://${HOST}`);
    fetchMock = vi.fn(async () => {
      throw new Error("no API may be called");
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(ACCOUNT_CALLS)("%s fails and calls no API", async (name, args) => {
    const result = await ingestHandler({
      requestContext: { http: { method: "POST", path: "/mcp" } },
      headers: { "host": HOST, "content-type": "application/json", "accept": "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const answer = JSON.parse(result.body).result;
    expect(answer.isError, JSON.stringify(answer)).toBe(true);
    expect(answer.content[0].text).toContain("sign in");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sessionStore.calls).toEqual([]);
  });
});
