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

const sessionStore = vi.hoisted(() => ({ calls: [], counted: [], counterFails: false }));
vi.mock("@app/data/dynamoDbMcpSessionRepository.js", () => {
  const record =
    (name) =>
    async (...args) => {
      sessionStore.calls.push(name);
      throw new Error(`${name} must not run for an anonymous caller`);
    };
  return {
    countAnonymousMcpCall: async (call) => {
      sessionStore.counted.push(call);
      if (sessionStore.counterFails) throw new Error("throttled");
    },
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

const callRecords = vi.hoisted(() => []);
vi.mock("@app/data/dynamoDbIntegrationCallRepository.js", () => ({
  putIntegrationCall: async (item) => {
    callRecords.push(item);
  },
}));

const { ingestHandler } = await import("@app/functions/mcp/mcpHttp.js");
const { context } = await import("@app/lib/logger.js");
const { callActorClass } = await import("@app/lib/integrationCalls.js");
const { callSourceOf } = await import("@app/lib/requestSource.js");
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
  sessionStore.counted.length = 0;
  sessionStore.counterFails = false;
  rateCounters.charged.length = 0;
  callRecords.length = 0;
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
    expect(initialized.instructions).toMatch(/after a link to file, say that nothing has been filed/);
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

  it("answers a client of a newer protocol with a plain 400, so it goes on with initialize and not with a sign-in", async () => {
    const discover = anonymousPost({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} });
    discover.headers["mcp-protocol-version"] = "2026-07-28";
    const result = await ingestHandler(discover);
    expect(result.statusCode).toBe(400);
    expect(Object.keys(result.headers).map((header) => header.toLowerCase())).not.toContain("www-authenticate");
    // These codes tell the client that the server speaks the newer protocol, and it then never sends initialize.
    expect([-32020, -32021, -32022]).not.toContain(JSON.parse(result.body).error.code);
  });

  it("lists the resources, and says that it has no prompts, to a client that connects with no token", async () => {
    const answer = async (method) => {
      const result = await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 4, method, params: {} }));
      expect(result.statusCode).toBe(200);
      return JSON.parse(result.body);
    };
    expect((await answer("resources/list")).result.resources.map(({ name }) => name)).toEqual(["vat-review-card"]);
    expect((await answer("resources/templates/list")).result.resourceTemplates).toEqual([]);
    expect((await answer("prompts/list")).error.code).toBe(-32601);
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

  it("tells a caller nothing of the service when a lookup fails with an error of its own", async () => {
    vi.stubEnv("COMPANIES_HOUSE_BASE_URI", "https://companies-house.test.example");
    vi.stubEnv("COMPANIES_HOUSE_API_KEY", "key");
    const refusal = "User: arn:aws:sts::111111111111:assumed-role/mcp is not authorized to perform: secretsmanager:GetSecretValue";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error(refusal)));

    const answer = await callTool("company_filing_deadlines", { companyNumber: "00000010" });

    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text: "Companies House did not answer. Try again in a few minutes." }],
    });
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

  describe("the record of a tool call with no sign-in", () => {
    const DEADLINES = "company_filing_deadlines";
    let output;

    function companiesHouseAnswers(status, body = {}) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: status < 400, status, headers: new Headers(), json: async () => body })),
      );
    }

    beforeEach(() => {
      vi.stubEnv("COMPANIES_HOUSE_BASE_URI", "https://companies-house.test.example");
      vi.stubEnv("COMPANIES_HOUSE_API_KEY", "test-key");
      vi.stubEnv("SECURITY_STATE_DYNAMODB_TABLE_NAME", "test-security-state");
      output = vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => output.mockRestore());

    it.each([
      ["answered", "mtd_start_date", { businessType: "partnership" }, () => {}],
      ["invalid", "mtd_start_date", { businessType: "charity" }, () => {}],
      ["invalid", "mtd_start_date", { businessType: "landlord" }, () => {}],
      ["answered", DEADLINES, { companyNumber: "00000021" }, () => companiesHouseAnswers(200, { company_number: "00000021" })],
      ["invalid", DEADLINES, { companyNumber: "not a number" }, () => {}],
      ["not-found", DEADLINES, { companyNumber: "00000022" }, () => companiesHouseAnswers(404)],
      ["failed", DEADLINES, { companyNumber: "00000023" }, () => companiesHouseAnswers(500)],
      ["refused-budget", DEADLINES, { companyNumber: "00000024" }, () => (rateCounters.value = 41)],
    ])("counts the outcome %s of %s with %j", async (outcome, tool, args, arrange) => {
      arrange();
      const event = anonymousPost({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: tool, arguments: args } });
      event.headers["user-agent"] = "Claude-User/1.0";
      await ingestHandler(event);
      expect(sessionStore.counted).toEqual([{ tool, client: "claude", outcome }]);
      const metrics = output.mock.calls.map(([line]) => JSON.parse(line)).filter((line) => line.McpAnonymousToolCall);
      expect(metrics).toEqual([expect.objectContaining({ Tool: tool, Client: "claude", Outcome: outcome, McpAnonymousToolCall: 1 })]);
      expect(metrics[0]._aws.CloudWatchMetrics[0]).toMatchObject({
        Namespace: "Submit/Business",
        Dimensions: [["Tool", "Client", "Outcome"]],
      });
    });

    it("records its Companies House call with a source of its own, whatever source the request's header names", async () => {
      const sources = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          sources.push(callSourceOf(context.get("requestSource"), callActorClass()));
          return { ok: true, status: 200, headers: new Headers(), json: async () => ({ company_number: "00000025" }) };
        }),
      );
      const event = anonymousPost({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: DEADLINES, arguments: { companyNumber: "00000025" } },
      });
      event.headers["x-diya-source"] = "github";
      await ingestHandler(event);
      expect(sources).toEqual(["mcp-anonymous"]);
      expect(callRecords.map(({ source }) => source)).toEqual(["mcp-anonymous"]);
    });

    it("puts no argument of the call in a log line, a metric or the counter", async () => {
      const written = [];
      const stdout = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => written.push(String(chunk)) > 0);
      try {
        await callTool("mtd_start_date", { businessType: "landlord", qualifyingIncome: 31987, taxYear: "2025-26" });
      } finally {
        stdout.mockRestore();
      }
      const everything = JSON.stringify([written, output.mock.calls, sessionStore.counted]);
      expect(everything).toContain("mtd_start_date");
      expect(everything).not.toMatch(/31987|landlord/);
    });

    const CALL = {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "mtd_start_date", arguments: { businessType: "partnership" } },
    };
    const withHeaders = (event, headers) => ({ ...event, headers: { ...event.headers, ...headers } });

    it.each([
      ["a notification, which has no id", anonymousPost({ ...CALL, id: undefined }), 202],
      ["an id that is not one JSON-RPC allows", anonymousPost({ ...CALL, id: null }), 400],
      ["arguments that are not an object", anonymousPost({ ...CALL, params: { name: "mtd_start_date", arguments: "x" } }), 200],
      ["an Accept header with no event stream", withHeaders(anonymousPost(CALL), { accept: "application/json" }), 406],
      ["a body that is not named JSON", withHeaders(anonymousPost(CALL), { "content-type": "text/plain" }), 415],
      ["a protocol version it does not know", withHeaders(anonymousPost(CALL), { "mcp-protocol-version": "1999-01-01" }), 400],
    ])("counts nothing for %s, whose answer holds no result", async (_case, event, statusCode) => {
      const answer = await ingestHandler(event);
      expect(answer.statusCode).toBe(statusCode);
      if (statusCode === 202) expect(answer.body).toBe("");
      else expect(JSON.parse(answer.body)).toHaveProperty("error");
      expect(sessionStore.counted).toEqual([]);
      expect(output.mock.calls.filter(([line]) => String(line).includes("McpAnonymousToolCall"))).toEqual([]);
    });

    it("counts nothing for the handshake or the tool list", async () => {
      await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 5, method: "tools/list", params: {} }));
      expect(sessionStore.counted).toEqual([]);
    });

    it("still answers when the counter cannot be written", async () => {
      sessionStore.counterFails = true;
      expect((await callTool("mtd_start_date", { businessType: "partnership" })).isError).toBeFalsy();
    });
  });

  it("never touches the sessions table or verifies a token", async () => {
    await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 5, method: "tools/list", params: {} }));
    await ingestHandler(anonymousPost({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "list_books", arguments: {} } }));
    expect(sessionStore.calls).toEqual([]);
    expect(mockVerify).not.toHaveBeenCalled();
  });
});
