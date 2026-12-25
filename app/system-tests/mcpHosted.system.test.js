// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/mcpHosted.system.test.js
//
// The hosted MCP endpoint through the Express server: an SDK client over streamable HTTP with a
// bearer signed by a key the test caches into the verifier, sessions in a dynalite table, and a
// cloud book served by a stubbed storage API.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPrivateKey, createPublicKey, createSign, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FIXTURE_BOOK = resolve(dirname(fileURLToPath(import.meta.url)), "../../mcp/test/fixtures/brickwork-pro-ltd-vat");
const STORAGE_BASE_URL = "https://storage.test/";
const SESSIONS_TABLE = "mcp-hosted-system-test-sessions";
const KEY_ID = "mcp-system-test-key";
const BOOK_ID = "book-1";
// What Submit's link route answers for the stored book.
const SEALED_LINK = {
  url: "https://ci.submit.diyaccounting.co.uk/api/v1/book-links/v1.a.b.c",
  openUrl: "https://ci.diya-gl.co.uk/ltd.html?book=https%3A%2F%2Fci.submit.diyaccounting.co.uk%2Fapi%2Fv1%2Fbook-links%2Fv1.a.b.c",
  expiresAt: "2026-12-24T10:15:00.000Z",
  version: 1,
  etag: "etag-1",
  product: "ltd",
};
const realFetch = globalThis.fetch;

let stopDynalite;
let httpServer;
let mcpUrl;
let privateKeyPem;

function base64Url(value) {
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
}

function signedAccessToken({ sub = "mcp-system-test-user", clientId = process.env.MCP_TOKEN_CLIENT_ID, ttlSeconds = 3600 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: KEY_ID };
  const payload = {
    iss: process.env.MCP_TOKEN_ISSUER,
    sub,
    token_use: "access",
    client_id: clientId,
    scope: "openid email profile",
    iat: now,
    exp: now + ttlSeconds,
  };
  const signingInput = `${base64Url(header)}.${base64Url(payload)}`;
  const signature = createSign("RSA-SHA256").update(signingInput).sign(createPrivateKey(privateKeyPem));
  return `${signingInput}.${signature.toString("base64url")}`;
}

async function connectClient(token) {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: realFetch,
  });
  const client = new Client({ name: "mcp-hosted-system-test", version: "1.0.0" });
  await client.connect(transport);
  return { client, transport };
}

function rawPost(body, headers = {}) {
  return realFetch(mcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json, text/event-stream", ...headers },
    body: JSON.stringify(body),
  });
}

function structured(result) {
  expect(result.isError).toBeFalsy();
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}

beforeAll(async () => {
  const { default: dynalite } = await import("dynalite");
  const server = dynalite({ createTableMs: 0 });
  const address = await new Promise((resolveListen, reject) => {
    server.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolveListen(server.address())));
  });
  stopDynalite = async () => {
    try {
      server.close();
    } catch {}
  };
  const dynamoEndpoint = `http://127.0.0.1:${address.port}`;
  process.env.AWS_REGION = "us-east-1";
  process.env.AWS_ACCESS_KEY_ID = "dummy";
  process.env.AWS_SECRET_ACCESS_KEY = "dummy";
  process.env.AWS_ENDPOINT_URL = dynamoEndpoint;
  process.env.AWS_ENDPOINT_URL_DYNAMODB = dynamoEndpoint;
  process.env.MCP_SESSIONS_DYNAMODB_TABLE_NAME = SESSIONS_TABLE;
  process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-mcp-hosted-system-tests"}}';
  process.env.DIYA_SUBMIT_BASE_URL = STORAGE_BASE_URL;

  const { ensureMcpSessionsTableExists } = await import("../bin/dynamodb.js");
  await ensureMcpSessionsTableExists(SESSIONS_TABLE, dynamoEndpoint);

  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const { getTokenVerifier } = await import("../functions/mcp/mcpHttp.js");
  getTokenVerifier().cacheJwks({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "RS256", use: "sig" }] });

  // Save the fixture book through the storage stub so tools/call can reopen it.
  let storedZipBase64;
  let savedVersions = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      if (!String(url).startsWith(STORAGE_BASE_URL)) return realFetch(url, init);
      if (init?.method === "PUT") {
        storedZipBase64 = JSON.parse(init.body).zipBase64;
        savedVersions += 1;
        return { ok: true, status: 200, json: async () => ({ metadata: { latestETag: `etag-${savedVersions}` } }) };
      }
      if (String(url).endsWith("/link"))
        return { ok: true, status: 200, json: async () => ({ ...SEALED_LINK, etag: `etag-${savedVersions}` }) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ zipBase64: storedZipBase64, metadata: { latestETag: `etag-${savedVersions}` } }),
      };
    }),
  );
  const { createSession, openBook, saveBook } = await import("../../mcp/lib/book-tools.js");
  const seed = createSession({ credentials: { accessToken: async () => "seed", idToken: async () => null } });
  await openBook(seed, { path: join(FIXTURE_BOOK) });
  await saveBook(seed, { cloud: true, bookId: BOOK_ID });

  const { app } = await import("../bin/server.js");
  httpServer = await new Promise((resolveListen) => {
    const listening = app.listen(0, "127.0.0.1", () => resolveListen(listening));
  });
  const host = `127.0.0.1:${httpServer.address().port}`;
  process.env.MCP_PUBLIC_HOSTS = host;
  mcpUrl = `http://${host}/mcp`;
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await new Promise((resolveClose) => (httpServer ? httpServer.close(resolveClose) : resolveClose()));
  await stopDynalite?.();
});

describe("System: hosted MCP endpoint through Express", () => {
  it("lists the hosted tool set after initialize", async () => {
    const { HOSTED_TOOL_NAMES } = await import("../../mcp/lib/hosted-tools.js");
    const { client } = await connectClient(signedAccessToken());
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...HOSTED_TOOL_NAMES].sort());
    await client.close();
  });

  it("lists prod's sixty-one tools on prod", async () => {
    const environmentName = process.env.ENVIRONMENT_NAME;
    process.env.ENVIRONMENT_NAME = "prod";
    try {
      const { client } = await connectClient(signedAccessToken());
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(
        [
          "list_books",
          "open_book",
          "derive_vat_return",
          "prepare_vat_return",
          "list_vat_receipts",
          "get_vat_receipt",
          "company_filing_deadlines",
          "derive_micro_entity_accounts",
          "derive_small_company_accounts",
          "derive_company_tax_return",
          "list_accounts_receipts",
          "report",
          "trial_balance",
          "checks",
          "lines",
          "chart",
          "book",
          "ledger",
          "directors_loan",
          "dividend_reserves",
          "month_end_status",
          "pack",
          "look_up_rule",
          "mtd_start_date",
          "prepare_micro_entity_accounts",
          "prepare_small_company_accounts",
          "prepare_company_tax_return",
          "add_sale_line",
          "add_purchase_line",
          "add_bank_line",
          "add_payroll_line",
          "add_journal_entry",
          "reverse_entry",
          "change_line",
          "remove_line",
          "change_payroll_line",
          "set_dividend",
          "set_members",
          "set_charges",
          "set_partners",
          "set_statement_balance",
          "new_book",
          "roll_forward",
          "undo_book_change",
          "import_statement",
          "upload_book_link",
          "download_book_link",
          "open_book_link",
          "new_book_from_register",
          "get_filed_accounts",
          "new_book_from_companies_house",
          "find_help",
          "book_format",
          "connect_source",
          "pull_source",
          "book_inbox_address",
          "attach_document",
          "add_bank_lines",
          "start_tutorial",
          "tutorial_step",
          "check_tutorial_step",
        ].sort(),
      );
      await client.close();
    } finally {
      if (environmentName === undefined) delete process.env.ENVIRONMENT_NAME;
      else process.env.ENVIRONMENT_NAME = environmentName;
    }
  });

  it("opens a cloud book, derives from it on a later call, and ends the session on close", async () => {
    const { client, transport } = await connectClient(signedAccessToken());
    const opened = structured(await client.callTool({ name: "open_book", arguments: { bookId: BOOK_ID } }));
    expect(opened).toBeDefined();
    const derived = await client.callTool({ name: "derive_vat_return", arguments: { periodEnd: "2025-06-30" } });
    expect(derived.isError).toBeFalsy();
    expect(derived.structuredContent).toBeDefined();

    const sessionId = transport.sessionId;
    expect(sessionId).toBeTruthy();
    await transport.terminateSession();
    const afterDelete = await rawPost(
      { jsonrpc: "2.0", id: 9, method: "tools/list" },
      { "Authorization": `Bearer ${signedAccessToken()}`, "Mcp-Session-Id": sessionId },
    );
    expect(afterDelete.status).toBe(404);
  });

  it("prepares a saved book's return as the sealed link, and attached records' return with the DIYA-GL book in _meta alone", async () => {
    const { client } = await connectClient(signedAccessToken());
    await client.callTool({ name: "open_book", arguments: { bookId: BOOK_ID } });
    const saved = await client.callTool({ name: "prepare_vat_return", arguments: { periodEnd: "2025-06-30" } });
    expect(saved.isError, JSON.stringify(saved.content)).toBeFalsy();
    expect(saved.structuredContent.expiresAt).toBe(SEALED_LINK.expiresAt);
    const savedLink = new URL(saved.structuredContent.link);
    expect(savedLink.searchParams.get("view")).toBe("file-vat");
    expect(savedLink.searchParams.get("book")).toBe(SEALED_LINK.url);

    const [bookToml, linesJsonl] = ["book.toml", "lines.jsonl"].map((name) => readFileSync(join(FIXTURE_BOOK, name), "utf8"));
    const attached = await client.callTool({ name: "prepare_vat_return", arguments: { periodEnd: "2025-06-30", bookToml, linesJsonl } });
    const cardLink = attached._meta["diyaccounting/filingLink"];
    expect(cardLink).toMatch(
      /\/ltd\.html\?view=file-vat&to=2025-06-30&.*#boxes=5610\.00,0\.00,5610\.00,3789\.00,1821\.00,28050\.00,18945\.00,0\.00,0\.00&book=[\w-]+$/,
    );
    const carried = cardLink.split("&book=")[1];
    for (const seen of [attached.content, attached.structuredContent]) {
      expect(JSON.stringify(seen)).not.toContain(carried.slice(0, 40));
      expect(JSON.stringify(seen)).not.toContain("diyaccounting/filingLink");
    }
    expect(new URL(attached.structuredContent.link).pathname).toBe("/hmrc/vat/submitVat.html");
  });

  it("lets a client with no token initialize and list the hosted tools, and stores no session for it", async () => {
    const { HOSTED_TOOL_NAMES } = await import("../../mcp/lib/hosted-tools.js");
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), { fetch: realFetch });
    const client = new Client({ name: "mcp-hosted-system-test-anonymous", version: "1.0.0" });
    await client.connect(transport);
    expect(transport.sessionId).toBeUndefined();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...HOSTED_TOOL_NAMES].sort());
    await client.close();
  });

  it("answers 401 with the resource metadata challenge to a tools/call with no token", async () => {
    const response = await rawPost({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_books", arguments: {} } });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      `resource_metadata="https://${new URL(mcpUrl).host}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("answers a tool that needs no sign-in to a client with no token, and stores no session for it", async () => {
    const response = await rawPost({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "mtd_start_date", arguments: { businessType: "sole-trader", qualifyingIncome: 60000, taxYear: "2024-25" } },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("mcp-session-id")).toBeNull();
    expect((await response.json()).result.structuredContent.startDate).toBe("2026-04-06");
  });

  it("starts the session on the signed-in tools/call that follows a 401, and keeps its book for the next call", async () => {
    const token = signedAccessToken({ sub: "lazy-sign-in-user" });
    const opened = await rawPost(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "open_book", arguments: { bookId: BOOK_ID } } },
      { Authorization: `Bearer ${token}` },
    );
    expect(opened.status).toBe(200);
    const sessionId = opened.headers.get("mcp-session-id");
    expect(sessionId).toBeTruthy();
    expect((await opened.json()).result.isError).toBeFalsy();

    const derived = await rawPost(
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "derive_vat_return", arguments: { periodEnd: "2025-06-30" } } },
      { "Authorization": `Bearer ${token}`, "Mcp-Session-Id": sessionId },
    );
    expect(derived.status).toBe(200);
    const { result } = await derived.json();
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toBeDefined();
  });

  it("derives from the book the user opened on a tools/call that carries no Mcp-Session-Id, and never from another user's", async () => {
    const token = signedAccessToken({ sub: "no-session-id-user" });
    const opened = await rawPost(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "open_book", arguments: { bookId: BOOK_ID } } },
      { Authorization: `Bearer ${token}` },
    );
    expect((await opened.json()).result.isError).toBeFalsy();

    const derive = {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "derive_vat_return", arguments: { periodEnd: "2025-06-30" } },
    };
    const derived = await rawPost(derive, { Authorization: `Bearer ${token}` });
    expect(derived.status).toBe(200);
    const { result } = await derived.json();
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toBeDefined();

    const other = await rawPost(derive, { Authorization: `Bearer ${signedAccessToken({ sub: "another-no-session-id-user" })}` });
    const otherResult = (await other.json()).result;
    expect(otherResult.isError).toBe(true);
    expect(otherResult.content[0].text).toContain("No book is loaded");
  });

  describe("a book saved elsewhere between two server instances", () => {
    const CHANGED = "The DIYA-GL book changed in your account since it was opened. These figures are from the version saved now.";
    const DERIVE = { name: "derive_vat_return", arguments: { periodEnd: "2025-06-30" } };

    // A handler with the empty caches of an instance that has just started.
    async function newInstance() {
      vi.resetModules();
      const { ingestHandler, getTokenVerifier } = await import("../functions/mcp/mcpHttp.js");
      const publicKey = createPublicKey(createPrivateKey(privateKeyPem));
      getTokenVerifier().cacheJwks({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "RS256", use: "sig" }] });
      return async (token, sessionId, params) => {
        const result = await ingestHandler({
          requestContext: { http: { method: "POST", path: "/mcp" } },
          headers: {
            "host": process.env.MCP_PUBLIC_HOSTS,
            "authorization": `Bearer ${token}`,
            "content-type": "application/json",
            "accept": "application/json, text/event-stream",
            ...(sessionId ? { "mcp-session-id": sessionId } : {}),
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }),
        });
        expect(result.statusCode, result.body).toBe(200);
        const answer = JSON.parse(result.body).result;
        expect(answer.isError, JSON.stringify(answer.content)).toBeFalsy();
        return answer.structuredContent;
      };
    }

    async function saveElsewhere() {
      const { createSession, openBook, saveBook } = await import("../../mcp/lib/book-tools.js");
      const other = createSession({ credentials: { accessToken: async () => "elsewhere", idToken: async () => null } });
      await openBook(other, { path: FIXTURE_BOOK });
      other.lines = other.lines.map((line) => (line.sourceJournalID === "sales" ? { ...line, amount: line.amount * 2 } : line));
      await saveBook(other, { cloud: true, bookId: BOOK_ID });
    }

    it("is named in the next answer that works out figures, once, whichever instance answers", async () => {
      const token = signedAccessToken({ sub: "two-instances" });
      const { client, transport } = await connectClient(token);
      await client.callTool({ name: "open_book", arguments: { bookId: BOOK_ID } });
      const before = structured(await client.callTool(DERIVE));
      expect(before).not.toHaveProperty("bookChanged");
      await saveElsewhere();

      const second = await newInstance();
      expect(await second(token, transport.sessionId, { name: "book", arguments: {} })).not.toHaveProperty("bookChanged");
      const third = await newInstance();
      const attached = Object.fromEntries(
        [
          ["bookToml", "book.toml"],
          ["linesJsonl", "lines.jsonl"],
        ].map(([field, file]) => [field, readFileSync(join(FIXTURE_BOOK, file), "utf8")]),
      );
      const ofTheCall = await third(token, transport.sessionId, { ...DERIVE, arguments: { ...DERIVE.arguments, ...attached } });
      expect(ofTheCall).not.toHaveProperty("bookChanged");

      const told = await third(token, transport.sessionId, DERIVE);
      expect(told.bookChanged).toBe(CHANGED);
      expect(told.boxes.box1).toBe(before.boxes.box1 * 2);
      expect(await third(token, transport.sessionId, DERIVE)).not.toHaveProperty("bookChanged");
      const fourth = await newInstance();
      expect(await fourth(token, transport.sessionId, DERIVE)).not.toHaveProperty("bookChanged");
    });

    it("is named by prepare_vat_return in the instruction it asks the assistant to say, and for a client that sends no session", async () => {
      const token = signedAccessToken({ sub: "no-session-id" });
      const { client } = await connectClient(token);
      await client.callTool({ name: "open_book", arguments: { bookId: BOOK_ID } });
      await saveElsewhere();

      const second = await newInstance();
      const prepare = { name: "prepare_vat_return", arguments: { periodEnd: "2025-06-30" } };
      const told = await second(token, null, prepare);
      expect(told.instruction.startsWith(`${CHANGED} Open this link`)).toBe(true);
      expect(told).not.toHaveProperty("bookChanged");
      expect((await second(token, null, prepare)).instruction).toMatch(/^Open this link/);
    });

    it("is not named after the person opens the book again", async () => {
      const token = signedAccessToken({ sub: "opens-again" });
      const { client, transport } = await connectClient(token);
      await client.callTool({ name: "open_book", arguments: { bookId: BOOK_ID } });
      await saveElsewhere();

      const second = await newInstance();
      await second(token, transport.sessionId, { name: "open_book", arguments: { bookId: BOOK_ID } });
      expect(await second(token, transport.sessionId, DERIVE)).not.toHaveProperty("bookChanged");
    });
  });

  it("answers 401 for a token issued to another client", async () => {
    const response = await rawPost(
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { Authorization: `Bearer ${signedAccessToken({ clientId: "another-client" })}` },
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("answers 405 to GET", async () => {
    const response = await realFetch(mcpUrl, { headers: { Authorization: `Bearer ${signedAccessToken()}` } });
    expect(response.status).toBe(405);
  });

  it("refuses another user's session id with 404", async () => {
    const { transport, client } = await connectClient(signedAccessToken({ sub: "first-user" }));
    const response = await rawPost(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { "Authorization": `Bearer ${signedAccessToken({ sub: "second-user" })}`, "Mcp-Session-Id": transport.sessionId },
    );
    expect(response.status).toBe(404);
    await client.close();
  });
});
