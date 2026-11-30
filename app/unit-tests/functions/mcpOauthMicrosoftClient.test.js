// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The MCP OAuth facade's one registered confidential client: Microsoft's return address for that
// client only, the resource defaulting to /mcp for it, PKCE still required, and its secret checked
// at the token step by client_secret_basic or client_secret_post.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const loggedLines = [];
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const actual = await importOriginal();
  const capture =
    (level) =>
    (...args) =>
      loggedLines.push({ level, args });
  const fakeLogger = {
    trace: capture("trace"),
    debug: capture("debug"),
    info: capture("info"),
    warn: capture("warn"),
    error: capture("error"),
    fatal: capture("fatal"),
  };
  return { ...actual, createLogger: () => fakeLogger };
});

const mockSecretsSend = vi.fn();
vi.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: class {
    send(...args) {
      return mockSecretsSend(...args);
    }
  },
  GetSecretValueCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

const { ingestHandler, basicCredentialsOf } = await import("@app/functions/mcp/mcpOauth.js");
const { resetSecretCache } = await import("@app/lib/cachedSecret.js");
const { signBlob, verifyBlob } = await import("@app/lib/mcpOauthBlob.js");
const { acceptClient, buildRegistrationResponse, clearClientMetadataCache, microsoftClientId } =
  await import("@app/lib/mcpOauthClients.js");

const HOST = "submit.diyaccounting.co.uk";
const BLOB_KEY = "b".repeat(64);
const BLOB_KEYS = { current: "v1", versions: { v1: BLOB_KEY } };
const UPSTREAM = "https://prod-auth.diyaccounting.co.uk/oauth2";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const RESOURCE = `https://${HOST}/mcp`;
const MICROSOFT_ID = "diya-submit-microsoft";
const MICROSOFT_REDIRECT = "https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect";
const SECRET_NAME = "ci/submit/mcp/microsoft-client-secret";
const SECRET = "s3cret-value_with:colon+plus";
const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CIMD_ID = "https://claude.ai/oauth/mcp-oauth-client-metadata";

const ENV = {
  MCP_PUBLIC_HOSTS: HOST,
  MCP_UPSTREAM_AUTHORIZE_URL: `${UPSTREAM}/authorize`,
  MCP_UPSTREAM_TOKEN_URL: `${UPSTREAM}/token`,
  MCP_UPSTREAM_REVOKE_URL: `${UPSTREAM}/revoke`,
  MCP_UPSTREAM_CLIENT_ID: "cognito-mcp-client",
  MCP_OAUTH_BLOB_KEY: BLOB_KEY,
  MCP_MICROSOFT_CLIENT_ID: MICROSOFT_ID,
  MCP_MICROSOFT_CLIENT_SECRET_NAME: SECRET_NAME,
};
const savedEnv = {};

function event({ method = "GET", path, query, body, headers = {}, cookies } = {}) {
  return {
    rawPath: path,
    rawQueryString: query === undefined ? "" : new URLSearchParams(query).toString(),
    headers: { host: HOST, ...headers },
    requestContext: { requestId: "req-1", http: { method, path } },
    ...(cookies ? { cookies } : {}),
    ...(body !== undefined ? { body } : {}),
  };
}

function formEvent(path, fields, headers = {}) {
  return event({
    method: "POST",
    path,
    body: new URLSearchParams(fields).toString(),
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
  });
}

function basic(id, secret) {
  const encode = (value) => encodeURIComponent(value).replaceAll("%20", "+");
  return `Basic ${Buffer.from(`${encode(id)}:${encode(secret)}`).toString("base64")}`;
}

function authorizeQuery(overrides = {}) {
  const query = {
    response_type: "code",
    client_id: MICROSOFT_ID,
    redirect_uri: MICROSOFT_REDIRECT,
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    scope: "openid email profile",
    state: "ms-state",
    ...overrides,
  };
  for (const [key, value] of Object.entries(query)) if (value === undefined) delete query[key];
  return query;
}

function codeBlob(fields = {}) {
  return signBlob(
    { code: "cognito-code-1", clientId: MICROSOFT_ID, redirectUri: MICROSOFT_REDIRECT, scope: "openid email profile", ...fields },
    BLOB_KEYS,
    { typ: "code", ttlSeconds: 300 },
  );
}

function tokenForm(overrides = {}) {
  const form = {
    grant_type: "authorization_code",
    code: codeBlob(),
    redirect_uri: MICROSOFT_REDIRECT,
    code_verifier: VERIFIER,
    ...overrides,
  };
  for (const [key, value] of Object.entries(form)) if (value === undefined) delete form[key];
  return form;
}

const json = (result) => JSON.parse(result.body);
const COGNITO_TOKENS = {
  access_token: "cognito-access-token",
  refresh_token: "cognito-refresh-token",
  expires_in: 3600,
  token_type: "Bearer",
};

let fetchMock;
beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) {
    savedEnv[key] = process.env[key];
    process.env[key] = value;
  }
  resetSecretCache();
  clearClientMetadataCache();
  mockSecretsSend.mockReset();
  mockSecretsSend.mockImplementation(async (command) => {
    if (command.input.SecretId === SECRET_NAME) return { SecretString: SECRET };
    throw new Error(`unexpected secret ${command.input.SecretId}`);
  });
  loggedLines.length = 0;
  fetchMock = vi.fn(
    async () => new Response(JSON.stringify(COGNITO_TOKENS), { status: 200, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  for (const key of Object.keys(ENV)) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  vi.unstubAllGlobals();
});

describe("the registered Microsoft client's id", () => {
  it("is read from MCP_MICROSOFT_CLIENT_ID and refused when it is the DCR id, a URL or too short", () => {
    expect(microsoftClientId(MICROSOFT_ID)).toBe(MICROSOFT_ID);
    for (const configured of [null, "", "diya-submit-dcr", "https://claude.ai/oauth/x", "short"]) {
      expect(microsoftClientId(configured), String(configured)).toBeNull();
    }
  });
});

describe("the registered Microsoft client at authorize", () => {
  it("takes Microsoft's return address and shows its name on the consent page", async () => {
    const result = await ingestHandler(event({ path: "/mcp/oauth/authorize", query: authorizeQuery({ resource: RESOURCE }) }));
    expect(result.statusCode).toBe(200);
    expect(result.body).toContain("Microsoft 365 Copilot (<strong>teams.microsoft.com</strong>)");
  });

  it("treats an absent resource as the server's /mcp and binds it in the consent", async () => {
    const result = await ingestHandler(event({ path: "/mcp/oauth/authorize", query: authorizeQuery() }));
    expect(result.statusCode).toBe(200);
    const consent = /name="consent" value="([^"]+)"/.exec(result.body)[1];
    expect(verifyBlob(consent, BLOB_KEYS, "consent").fields).toMatchObject({ clientId: MICROSOFT_ID, resource: RESOURCE });
  });

  it("still refuses a resource that names another server", async () => {
    const result = await ingestHandler(
      event({ path: "/mcp/oauth/authorize", query: authorizeQuery({ resource: "https://evil.example/mcp" }) }),
    );
    expect(result.statusCode).toBe(302);
    expect(new URL(result.headers.Location).searchParams.get("error")).toBe("invalid_target");
  });

  it("still requires an S256 code challenge", async () => {
    for (const overrides of [{ code_challenge: undefined }, { code_challenge_method: "plain" }]) {
      const result = await ingestHandler(event({ path: "/mcp/oauth/authorize", query: authorizeQuery(overrides) }));
      expect(new URL(result.headers.Location).searchParams.get("error")).toBe("invalid_request");
    }
  });

  it("refuses any other return address for the Microsoft client", async () => {
    expect(await acceptClient({ clientId: MICROSOFT_ID, redirectUri: CLAUDE_REDIRECT })).toEqual({
      ok: false,
      reason: "redirect_uri_not_allowed",
    });
    const result = await ingestHandler(event({ path: "/mcp/oauth/authorize", query: authorizeQuery({ redirect_uri: CLAUDE_REDIRECT }) }));
    expect(result.statusCode).toBe(400);
  });

  it("refuses Microsoft's return address for every other client, at authorize and at registration", async () => {
    expect(await acceptClient({ clientId: "diya-submit-dcr", redirectUri: MICROSOFT_REDIRECT })).toEqual({
      ok: false,
      reason: "redirect_uri_not_allowed",
    });
    expect(await acceptClient({ clientId: CIMD_ID, redirectUri: MICROSOFT_REDIRECT })).toEqual({
      ok: false,
      reason: "redirect_uri_not_allowed",
    });
    expect(buildRegistrationResponse({ redirect_uris: [MICROSOFT_REDIRECT] })).toMatchObject({ ok: false, error: "invalid_redirect_uri" });
    const result = await ingestHandler(
      event({ path: "/mcp/oauth/authorize", query: authorizeQuery({ client_id: "diya-submit-dcr", resource: RESOURCE }) }),
    );
    expect(result.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is no client at all when MCP_MICROSOFT_CLIENT_ID is unset", async () => {
    delete process.env.MCP_MICROSOFT_CLIENT_ID;
    expect(await acceptClient({ clientId: MICROSOFT_ID, redirectUri: MICROSOFT_REDIRECT })).toEqual({
      ok: false,
      reason: "redirect_uri_not_allowed",
    });
  });
});

describe("the registered Microsoft client at the token step", () => {
  it("exchanges the code with client_secret_basic, forwarding the verifier and no secret to Cognito", async () => {
    const result = await ingestHandler(formEvent("/mcp/oauth/token", tokenForm(), { authorization: basic(MICROSOFT_ID, SECRET) }));
    expect(result.statusCode).toBe(200);
    expect(json(result).access_token).toBe("cognito-access-token");
    expect(mockSecretsSend.mock.calls[0][0].input).toEqual({ SecretId: SECRET_NAME });
    expect(Object.fromEntries(new URLSearchParams(fetchMock.mock.calls[0][1].body))).toEqual({
      grant_type: "authorization_code",
      client_id: "cognito-mcp-client",
      code: "cognito-code-1",
      redirect_uri: `https://${HOST}/mcp/oauth/callback`,
      code_verifier: VERIFIER,
    });
  });

  it("exchanges the code with client_secret_post", async () => {
    const result = await ingestHandler(formEvent("/mcp/oauth/token", tokenForm({ client_id: MICROSOFT_ID, client_secret: SECRET })));
    expect(result.statusCode).toBe(200);
  });

  it.each([
    ["a wrong secret by Basic", tokenForm(), { authorization: basic(MICROSOFT_ID, "wrong") }],
    ["a wrong secret in the body", tokenForm({ client_id: MICROSOFT_ID, client_secret: "wrong" }), {}],
    ["a secret one character short", tokenForm({ client_id: MICROSOFT_ID, client_secret: SECRET.slice(0, -1) }), {}],
    ["no secret", tokenForm({ client_id: MICROSOFT_ID }), {}],
    ["an empty secret", tokenForm({ client_id: MICROSOFT_ID, client_secret: "" }), {}],
    [
      "a body client_id that differs from the Basic id",
      tokenForm({ client_id: "diya-submit-dcr" }),
      { authorization: basic(MICROSOFT_ID, SECRET) },
    ],
  ])("refuses %s with 401 invalid_client and calls Cognito with nothing", async (_label, form, headers) => {
    const result = await ingestHandler(formEvent("/mcp/oauth/token", form, headers));
    expect(result.statusCode).toBe(401);
    expect(json(result).error).toBe("invalid_client");
    expect(result.headers["WWW-Authenticate"]).toBe('Basic realm="DIY Accounting Submit"');
    expect(result.headers["Cache-Control"]).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses two client authentication methods at once", async () => {
    const result = await ingestHandler(
      formEvent("/mcp/oauth/token", tokenForm({ client_secret: SECRET }), { authorization: basic(MICROSOFT_ID, SECRET) }),
    );
    expect(result.statusCode).toBe(400);
    expect(json(result).error).toBe("invalid_request");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still requires the code verifier after the secret is right", async () => {
    const result = await ingestHandler(
      formEvent("/mcp/oauth/token", tokenForm({ code_verifier: undefined }), { authorization: basic(MICROSOFT_ID, SECRET) }),
    );
    expect(result.statusCode).toBe(400);
    expect(json(result).error).toBe("invalid_request");
  });

  it("refuses a code issued to another client, presented with the Microsoft client's secret", async () => {
    const result = await ingestHandler(
      formEvent(
        "/mcp/oauth/token",
        tokenForm({ code: codeBlob({ clientId: "diya-submit-dcr", redirectUri: CLAUDE_REDIRECT }), redirect_uri: CLAUDE_REDIRECT }),
        {
          authorization: basic(MICROSOFT_ID, SECRET),
        },
      ),
    );
    expect(json(result).error).toBe("invalid_grant");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses the Microsoft client's code presented as a public client", async () => {
    const result = await ingestHandler(formEvent("/mcp/oauth/token", tokenForm({ client_id: "diya-submit-dcr" })));
    expect(json(result).error).toBe("invalid_grant");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes with the secret and refuses a refresh without it", async () => {
    const refresh = { grant_type: "refresh_token", refresh_token: "old-refresh" };
    expect((await ingestHandler(formEvent("/mcp/oauth/token", refresh, { authorization: basic(MICROSOFT_ID, SECRET) }))).statusCode).toBe(
      200,
    );
    const refused = await ingestHandler(formEvent("/mcp/oauth/token", { ...refresh, client_id: MICROSOFT_ID }));
    expect(refused.statusCode).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves a public client's request alone when it carries a Basic header for another id", async () => {
    const result = await ingestHandler(
      formEvent(
        "/mcp/oauth/token",
        tokenForm({
          code: codeBlob({ clientId: "diya-submit-dcr", redirectUri: CLAUDE_REDIRECT }),
          client_id: "diya-submit-dcr",
          redirect_uri: CLAUDE_REDIRECT,
        }),
        { authorization: basic("someone-else", "x") },
      ),
    );
    expect(result.statusCode).toBe(200);
    expect(mockSecretsSend).not.toHaveBeenCalled();
  });

  it("never logs the secret", async () => {
    await ingestHandler(formEvent("/mcp/oauth/token", tokenForm(), { authorization: basic(MICROSOFT_ID, SECRET) }));
    await ingestHandler(formEvent("/mcp/oauth/token", tokenForm({ client_id: MICROSOFT_ID, client_secret: "wrong-guess" })));
    const logged = JSON.stringify(loggedLines);
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain("wrong-guess");
    expect(logged).toContain("client_secret_wrong");
  });
});

describe("basicCredentialsOf", () => {
  it("decodes the id and secret, each form-encoded, and ignores what is not Basic credentials", () => {
    expect(basicCredentialsOf(basic("a b", "c:d+e"))).toEqual({ clientId: "a b", secret: "c:d+e" });
    for (const header of [
      undefined,
      "Bearer x",
      "Basic",
      `Basic ${Buffer.from("nocolon").toString("base64")}`,
      `Basic ${Buffer.from(":secret").toString("base64")}`,
    ]) {
      expect(basicCredentialsOf(header), String(header)).toBeNull();
    }
    expect(basicCredentialsOf(`Basic ${Buffer.from("%E0%A4%A:x").toString("base64")}`)).toBeNull();
  });
});
