// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/mcpHttpAnonymous.test.js
// The hosted endpoint with its real MCP transport, called with no Authorization header.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockVerify = vi.fn();
vi.mock("aws-jwt-verify", () => ({
  JwtVerifier: { create: () => ({ verify: (...args) => mockVerify(...args) }) },
}));

const sessionStore = vi.hoisted(() => ({ calls: [] }));
vi.mock("@app/data/dynamoDbMcpSessionRepository.js", () => {
  const record =
    (name) =>
    async (...args) => {
      sessionStore.calls.push(name);
      throw new Error(`${name} must not run for an anonymous caller`);
    };
  return {
    createMcpSession: record("createMcpSession"),
    getMcpSession: record("getMcpSession"),
    updateMcpSessionCloud: record("updateMcpSessionCloud"),
    updateMcpSessionHmrcGrant: record("updateMcpSessionHmrcGrant"),
    deleteMcpSession: record("deleteMcpSession"),
    getMcpUserBook: record("getMcpUserBook"),
    putMcpUserBook: record("putMcpUserBook"),
  };
});

const rateCounters = vi.hoisted(() => ({ charged: [], value: 1 }));
vi.mock("@app/data/dynamoDbSecurityStateRepository.js", () => ({
  incrementRateCounter: async ({ identifier }) => {
    rateCounters.charged.push(identifier);
    return rateCounters.value;
  },
  getCachedValue: async () => null,
  putCachedValue: async () => {},
}));

const { ingestHandler } = await import("@app/functions/mcp/mcpHttp.js");
const { hostedToolNames } = await import("../../../mcp/lib/hosted-tools.js");

const HOST = "submit.test.example";
const WWW_AUTHENTICATE_NO_TOKEN = `Bearer resource_metadata="https://${HOST}/.well-known/oauth-protected-resource/mcp", scope="openid email profile"`;

function anonymousPost(body) {
  return {
    requestContext: { http: { method: "POST", path: "/mcp" } },
    headers: { "host": HOST, "content-type": "application/json", "accept": "application/json, text/event-stream" },
    body: JSON.stringify(body),
  };
}

async function callTool(name, args) {
  const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } }));
  expect(result.statusCode).toBe(200);
  expect(Object.keys(result.headers).map((header) => header.toLowerCase())).not.toContain("mcp-session-id");
  return JSON.parse(result.body).result;
}

let savedEnvironmentName;

beforeEach(() => {
  sessionStore.calls.length = 0;
  rateCounters.charged.length = 0;
  rateCounters.value = 1;
  mockVerify.mockReset();
  savedEnvironmentName = process.env.ENVIRONMENT_NAME;
  process.env.ENVIRONMENT_NAME = "prod";
  process.env.MCP_PUBLIC_HOSTS = HOST;
  process.env.MCP_ALLOWED_ORIGINS = `https://claude.ai,https://${HOST}`;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (savedEnvironmentName === undefined) delete process.env.ENVIRONMENT_NAME;
  else process.env.ENVIRONMENT_NAME = savedEnvironmentName;
});

describe("the hosted MCP endpoint without a token", () => {
  it("answers initialize with the server's name and capabilities and no session id", async () => {
    const result = await ingestHandler(
      anonymousPost({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "catalogue", version: "1" } },
      }),
    );
    expect(result.statusCode).toBe(200);
    expect(Object.keys(result.headers).map((name) => name.toLowerCase())).not.toContain("mcp-session-id");
    const { result: initialized } = JSON.parse(result.body);
    expect(initialized.serverInfo.name).toBe("diya-submit");
    expect(initialized.capabilities.tools).toBeDefined();
  });

  it("answers initialize on prod with the instructions that no tool files or pays", async () => {
    const result = await ingestHandler(
      anonymousPost({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "catalogue", version: "1" } },
      }),
    );
    const { result: initialized } = JSON.parse(result.body);
    expect(initialized.instructions).toMatch(/No tool files a return or accounts, or pays HMRC or anyone else/);
    expect(initialized.instructions).toMatch(/after a form link, say that nothing has been filed/);
  });

  it("lists prod's sixty-one hosted tools by name, title and input schema", async () => {
    const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }));
    expect(result.statusCode).toBe(200);
    const { tools } = JSON.parse(result.body).result;
    expect(tools.map((tool) => tool.name)).toEqual(hostedToolNames("prod"));
    expect(tools).toHaveLength(61);
    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema.type).toBe("object");
    }
  });

  it("answers ping", async () => {
    const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 3, method: "ping" }));
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ jsonrpc: "2.0", id: 3, result: {} });
  });

  it("refuses a tools/call with 401 and the challenge that starts sign-in, for every other hosted tool in every environment", async () => {
    const needSignIn = hostedToolNames("ci")
      .concat(hostedToolNames("prod"))
      .filter((name) => !["company_filing_deadlines", "mtd_start_date"].includes(name));
    expect(needSignIn.length).toBeGreaterThan(100);
    for (const name of needSignIn) {
      const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name, arguments: {} } }));
      expect(result.statusCode, name).toBe(401);
      expect(result.headers["WWW-Authenticate"]).toBe(WWW_AUTHENTICATE_NO_TOKEN);
    }
  });

  it("answers mtd_start_date with the date and the calendar's link", async () => {
    const answer = await callTool("mtd_start_date", { businessType: "landlord", qualifyingIncome: 31000, taxYear: "2025-26" });
    expect(answer.isError).toBeFalsy();
    expect(answer.structuredContent).toMatchObject({
      startDate: "2027-04-06",
      next: { url: "https://submit.diyaccounting.co.uk/mtd-calendar.html" },
    });
    expect(sessionStore.calls).toEqual([]);
  });

  it("answers company_filing_deadlines from Companies House, on the budget of calls with no sign-in", async () => {
    vi.stubEnv("COMPANIES_HOUSE_BASE_URI", "https://companies-house.test.example");
    vi.stubEnv("COMPANIES_HOUSE_API_KEY", "test-key");
    vi.stubEnv("SECURITY_STATE_DYNAMODB_TABLE_NAME", "test-security-state");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ company_number: "00000008", company_name: "EXAMPLE LIMITED" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const answer = await callTool("company_filing_deadlines", { companyNumber: "00000008" });

    expect(answer.structuredContent).toEqual({
      companyNumber: "00000008",
      companyName: "EXAMPLE LIMITED",
      next: {
        text: "To prepare and file these accounts from your records, sign in to DIY Accounting Submit.",
        url: "https://submit.diyaccounting.co.uk/mcp.html#what-you-need",
      },
    });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["https://companies-house.test.example/company/00000008"]);
    expect(rateCounters.charged).toEqual(["anonymous-mcp-lookups", "all-public-lookups"]);

    rateCounters.value = 41;
    const refused = await callTool("company_filing_deadlines", { companyNumber: "00000009" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toBe("Companies House lookups are busy. Try again in a few minutes.");
    expect(sessionStore.calls).toEqual([]);
  });

  it("says on every tool how it may be called, on the descriptor and in its _meta", async () => {
    const signedIn = { type: "oauth2", scopes: ["openid", "email", "profile"] };
    for (const environmentName of ["prod", "ci"]) {
      process.env.ENVIRONMENT_NAME = environmentName;
      const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }));
      const { tools } = JSON.parse(result.body).result;
      const open = tools.filter((tool) => tool.securitySchemes.some(({ type }) => type === "noauth"));
      expect(open.map(({ name }) => name).sort(), environmentName).toEqual(["company_filing_deadlines", "mtd_start_date"]);
      for (const tool of tools) {
        expect(tool.securitySchemes, tool.name).toEqual(open.includes(tool) ? [{ type: "noauth" }, signedIn] : [signedIn]);
        expect(tool._meta.securitySchemes, tool.name).toEqual(tool.securitySchemes);
      }
    }
  });

  it("never touches the sessions table or verifies a token", async () => {
    await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 5, method: "tools/list", params: {} }));
    await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "list_books", arguments: {} } }));
    expect(sessionStore.calls).toEqual([]);
    expect(mockVerify).not.toHaveBeenCalled();
  });
});
