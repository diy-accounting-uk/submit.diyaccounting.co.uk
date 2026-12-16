// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/mcpReviewerReturn.browser.test.js
// The reviewer sign-in on the consent page reaches an application whose return address redirects on to another origin.

import http from "node:http";
import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { ingestHandler, reviewerReturnPage } from "@app/functions/mcp/mcpOauth.js";

const SERVER_PORT = 4811;
const CLIENT_PORT = 4812;
const ARRIVAL_PORT = 4813;
const HOST = "submit.diyaccounting.co.uk";
const CHALLENGE = createHash("sha256").update("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").digest("base64url");
const REDIRECT_URI = `http://127.0.0.1:${CLIENT_PORT}/callback`;
const ENV = {
  MCP_PUBLIC_HOSTS: HOST,
  MCP_UPSTREAM_AUTHORIZE_URL: "https://prod-auth.diyaccounting.co.uk/oauth2/authorize",
  MCP_UPSTREAM_TOKEN_URL: "https://prod-auth.diyaccounting.co.uk/oauth2/token",
  MCP_UPSTREAM_REVOKE_URL: "https://prod-auth.diyaccounting.co.uk/oauth2/revoke",
  MCP_UPSTREAM_CLIENT_ID: "cognito-mcp-client",
  MCP_OAUTH_BLOB_KEY: "b".repeat(64),
  MCP_REVIEWER_USERNAME: "mcp-reviewer@test.diyaccounting.co.uk",
};

const listen = (port, handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler).listen(port, "127.0.0.1", () => resolve(server));
  });

const send = (res, answer) => {
  res.writeHead(answer.statusCode, answer.headers);
  res.end(answer.body);
};

async function consentPage() {
  return ingestHandler({
    rawPath: "/mcp/oauth/authorize",
    rawQueryString: new URLSearchParams({
      response_type: "code",
      client_id: "diya-submit-dcr",
      redirect_uri: REDIRECT_URI,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      resource: `https://${HOST}/mcp`,
      scope: "openid email profile",
      state: "client-state-123",
    }).toString(),
    headers: { host: HOST },
    requestContext: { requestId: "req-1", http: { method: "GET", path: "/mcp/oauth/authorize" } },
  });
}

test.describe("the reviewer sign-in return", () => {
  const saved = {};
  const servers = [];

  test.beforeAll(async () => {
    for (const [name, value] of Object.entries(ENV)) {
      saved[name] = process.env[name];
      process.env[name] = value;
    }
    const consent = await consentPage();
    expect(consent.statusCode).toBe(200);
    servers.push(
      await listen(SERVER_PORT, (req, res) => {
        if (req.method === "POST")
          return send(res, reviewerReturnPage(REDIRECT_URI, { code: "one-time-code", state: "client-state-123", iss: `https://${HOST}` }));
        return send(res, consent);
      }),
      await listen(CLIENT_PORT, (req, res) => {
        res.writeHead(302, { Location: `http://127.0.0.1:${ARRIVAL_PORT}/arrived${new URL(req.url, "http://x").search}` });
        res.end();
      }),
      await listen(ARRIVAL_PORT, (req, res) => {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<h1>Arrived at the second origin</h1>");
      }),
    );
  });

  test.afterAll(async () => {
    for (const server of servers) server.close();
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  test("Chromium follows the return address through a redirect to another origin", async ({ page }) => {
    await page.goto(`http://127.0.0.1:${SERVER_PORT}/`);
    await page.fill('input[name="username"]', "mcp-reviewer@test.diyaccounting.co.uk");
    await page.fill('input[name="password"]', "typed-password");
    await page.click("text=Sign in as the reviewer", { noWaitAfter: true });
    await page.waitForURL(`http://127.0.0.1:${ARRIVAL_PORT}/**`, { timeout: 10_000 });
    await expect(page.locator("h1")).toHaveText("Arrived at the second origin");
    const url = new URL(page.url());
    expect(url.searchParams.get("code")).toBe("one-time-code");
    expect(url.searchParams.get("state")).toBe("client-state-123");
  });
});
