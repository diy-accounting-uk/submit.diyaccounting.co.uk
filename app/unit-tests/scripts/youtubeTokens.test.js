// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeTokens.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import {
  CLIENT_SECRET_NAME,
  REFRESH_TOKEN_SECRET_NAME,
  DEFAULT_QUOTA_PROJECT,
  CHANNEL_HANDLE,
  parseConfig,
  resolveQuotaProject,
  resolveClientCredentials,
  storeClientCredentials,
  obtainAccessToken,
  fetchOwnChannel,
  assertChannelHandleMatches,
  normalizeChannelHandle,
  channelHandlesMatch,
  OAUTH_SCOPES,
} from "../../../scripts/youtube-upload.js";
import { makeTempDir } from "./youtubeUploadHelpers.js";

function notFound() {
  return Object.assign(new Error("not found"), { name: "ResourceNotFoundException" });
}

function fakeSmClient() {
  return { send: vi.fn() };
}

describe("resolveQuotaProject", () => {
  test("defaults to diyaccounting-ga4", () => {
    expect(resolveQuotaProject({})).toBe(DEFAULT_QUOTA_PROJECT);
  });
  test("honours GOOGLE_CLOUD_QUOTA_PROJECT", () => {
    expect(resolveQuotaProject({ GOOGLE_CLOUD_QUOTA_PROJECT: "other-project" })).toBe("other-project");
  });
});

const CLIENT_JSON = JSON.stringify({
  installed: { client_id: "client-123", client_secret: "shh", auth_uri: "https://accounts.google.com/o/oauth2/auth" },
});

describe("resolveClientCredentials", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("reads client id and secret from --client-file", async () => {
    const filePath = path.join(dir, "client.json");
    fs.writeFileSync(filePath, CLIENT_JSON);

    const credentials = await resolveClientCredentials({ clientFile: filePath });

    expect(credentials).toEqual({ client_id: "client-123", client_secret: "shh" });
  });

  test("fails naming the expected shape when the file doesn't have an installed client", async () => {
    const filePath = path.join(dir, "client.json");
    fs.writeFileSync(filePath, JSON.stringify({ web: {} }));

    await expect(resolveClientCredentials({ clientFile: filePath })).rejects.toThrow(/"installed"/);
  });

  test("reads client id and secret from Secrets Manager when no file is given", async () => {
    const smClient = fakeSmClient();
    smClient.send.mockResolvedValueOnce({ SecretString: CLIENT_JSON });

    const credentials = await resolveClientCredentials({ smClient });

    expect(credentials).toEqual({ client_id: "client-123", client_secret: "shh" });
    expect(smClient.send.mock.calls[0][0].input).toEqual({ SecretId: CLIENT_SECRET_NAME });
  });

  test("fails naming --store-client when the secret does not exist", async () => {
    const smClient = fakeSmClient();
    smClient.send.mockRejectedValueOnce(notFound());

    await expect(resolveClientCredentials({ smClient })).rejects.toThrow(/--store-client/);
  });
});

describe("storeClientCredentials", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("fails naming the expected shape when the downloaded file isn't a Desktop client", async () => {
    const filePath = path.join(dir, "client.json");
    fs.writeFileSync(filePath, JSON.stringify({ web: {} }));
    const smClient = fakeSmClient();

    await expect(storeClientCredentials({ clientFile: filePath, smClient })).rejects.toThrow(/Desktop OAuth client/);
    expect(smClient.send).not.toHaveBeenCalled();
  });

  test("updates the secret when it already exists", async () => {
    const filePath = path.join(dir, "client.json");
    fs.writeFileSync(filePath, CLIENT_JSON);
    const smClient = fakeSmClient();
    smClient.send.mockResolvedValueOnce({});

    await storeClientCredentials({ clientFile: filePath, smClient });

    expect(smClient.send).toHaveBeenCalledTimes(1);
    expect(smClient.send.mock.calls[0][0].input).toEqual({ SecretId: CLIENT_SECRET_NAME, SecretString: CLIENT_JSON });
  });

  test("creates the secret when it doesn't exist yet", async () => {
    const filePath = path.join(dir, "client.json");
    fs.writeFileSync(filePath, CLIENT_JSON);
    const smClient = fakeSmClient();
    smClient.send.mockRejectedValueOnce(notFound()).mockResolvedValueOnce({});

    await storeClientCredentials({ clientFile: filePath, smClient });

    expect(smClient.send).toHaveBeenCalledTimes(2);
    expect(smClient.send.mock.calls[1][0].input).toEqual({
      Name: CLIENT_SECRET_NAME,
      SecretString: CLIENT_JSON,
      Description: "YouTube Data API OAuth Desktop client for the video upload script",
    });
  });
});

function fakeOAuth2ClientImpl(getAccessTokenResult) {
  const instances = [];
  const OAuth2ClientImpl = vi.fn(function FakeOAuth2Client(options) {
    instances.push(this);
    this.options = options;
    this.setCredentials = vi.fn();
    this.getAccessToken = vi.fn().mockResolvedValue(getAccessTokenResult);
  });
  OAuth2ClientImpl.instances = instances;
  return OAuth2ClientImpl;
}

describe("obtainAccessToken", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("uses a stored refresh token without running the consent flow", async () => {
    const smClient = fakeSmClient();
    smClient.send
      .mockResolvedValueOnce({ SecretString: CLIENT_JSON }) // client credentials
      .mockResolvedValueOnce({ SecretString: JSON.stringify({ refresh_token: "stored-refresh-token" }) }); // refresh token
    const OAuth2ClientImpl = fakeOAuth2ClientImpl({ token: "fresh-access-token" });
    const runConsentFlow = vi.fn();

    const token = await obtainAccessToken({ smClient, OAuth2ClientImpl, runConsentFlow });

    expect(token).toBe("fresh-access-token");
    expect(runConsentFlow).not.toHaveBeenCalled();
    expect(OAuth2ClientImpl.instances[0].setCredentials).toHaveBeenCalledWith({ refresh_token: "stored-refresh-token" });
  });

  test("runs the consent flow and stores the refresh token when none is stored yet", async () => {
    const smClient = fakeSmClient();
    smClient.send
      .mockResolvedValueOnce({ SecretString: CLIENT_JSON }) // client credentials
      .mockRejectedValueOnce(notFound()) // no stored refresh token
      .mockResolvedValueOnce({}); // writeSecret (update succeeds)
    const OAuth2ClientImpl = fakeOAuth2ClientImpl({ token: "fresh-access-token" });
    const runConsentFlow = vi.fn().mockResolvedValue("new-refresh-token");

    const token = await obtainAccessToken({ smClient, OAuth2ClientImpl, runConsentFlow });

    expect(token).toBe("fresh-access-token");
    expect(runConsentFlow).toHaveBeenCalledWith({ clientCredentials: { client_id: "client-123", client_secret: "shh" }, OAuth2ClientImpl });
    expect(smClient.send.mock.calls[2][0].input).toEqual({
      SecretId: REFRESH_TOKEN_SECRET_NAME,
      SecretString: JSON.stringify({ refresh_token: "new-refresh-token" }),
    });
    expect(OAuth2ClientImpl.instances[0].setCredentials).toHaveBeenCalledWith({ refresh_token: "new-refresh-token" });
  });

  test("fails loudly when Google returns no access token for the stored refresh token", async () => {
    const smClient = fakeSmClient();
    smClient.send
      .mockResolvedValueOnce({ SecretString: CLIENT_JSON })
      .mockResolvedValueOnce({ SecretString: JSON.stringify({ refresh_token: "stored-refresh-token" }) });
    const OAuth2ClientImpl = fakeOAuth2ClientImpl({ token: null });

    await expect(obtainAccessToken({ smClient, OAuth2ClientImpl, runConsentFlow: vi.fn() })).rejects.toThrow(REFRESH_TOKEN_SECRET_NAME);
  });
});

describe("fetchOwnChannel", () => {
  test("returns the signed-in channel's title and handle", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ snippet: { title: "DIY Accounting Submit", customUrl: "@DIYAccountingSubmit" } }] }),
    });

    const channel = await fetchOwnChannel({ accessToken: "token", quotaProject: "diyaccounting-ga4", fetchImpl });

    expect(channel).toEqual({ title: "DIY Accounting Submit", handle: "@DIYAccountingSubmit" });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("/youtube/v3/channels?part=snippet&mine=true");
    expect(options.headers["x-goog-user-project"]).toBe("diyaccounting-ga4");
    expect(options.headers.Authorization).toBe("Bearer token");
  });

  test("fails loudly when no channel is linked to the account", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [] }) });

    await expect(fetchOwnChannel({ accessToken: "token", quotaProject: "diyaccounting-ga4", fetchImpl })).rejects.toThrow(
      /no YouTube channel/,
    );
  });
});

describe("normalizeChannelHandle", () => {
  test("lowercases a handle", () => {
    expect(normalizeChannelHandle("@DIYAccountingSubmit")).toBe("@diyaccountingsubmit");
  });

  test("returns null when given null", () => {
    expect(normalizeChannelHandle(null)).toBeNull();
  });

  test("preserves the @ character when lowercasing", () => {
    expect(normalizeChannelHandle("@MiXeD")).toBe("@mixed");
  });
});

describe("channelHandlesMatch", () => {
  test("matches handles case-insensitively", () => {
    expect(channelHandlesMatch("@DIYAccountingSubmit", "@diyaccountingsubmit")).toBe(true);
  });

  test("matches identical handles", () => {
    expect(channelHandlesMatch("@DIYAccountingSubmit", "@DIYAccountingSubmit")).toBe(true);
  });

  test("rejects different handles", () => {
    expect(channelHandlesMatch("@DIYAccountingSubmit", "@SomeoneElse")).toBe(false);
  });

  test("handles null properly when both are null", () => {
    expect(channelHandlesMatch(null, null)).toBe(true);
  });

  test("handles null when one side is null", () => {
    expect(channelHandlesMatch("@DIYAccountingSubmit", null)).toBe(false);
    expect(channelHandlesMatch(null, "@DIYAccountingSubmit")).toBe(false);
  });
});

describe("assertChannelHandleMatches", () => {
  test("passes silently when the handle matches", () => {
    expect(() => assertChannelHandleMatches({ handle: "@DIYAccountingSubmit" }, "@DIYAccountingSubmit")).not.toThrow();
  });

  test("passes silently when the handles match case-insensitively", () => {
    expect(() => assertChannelHandleMatches({ handle: "@diyaccountingsubmit" }, "@DIYAccountingSubmit")).not.toThrow();
  });

  test("throws naming both handles when they differ", () => {
    expect(() => assertChannelHandleMatches({ handle: "@SomeoneElse" }, "@DIYAccountingSubmit")).toThrow(
      /"@SomeoneElse".*"@DIYAccountingSubmit"/s,
    );
  });

  test("throws when the signed-in account has no handle at all", () => {
    expect(() => assertChannelHandleMatches({ handle: null }, "@DIYAccountingSubmit")).toThrow(/\(none\)/);
  });
});

describe("parseConfig", () => {
  test("reads the channel handle, quota project and secret names", () => {
    const toml = `[channel]\nhandle = "@DIYAccountingSubmit"\nquota_project = "diyaccounting-ga4"\n\n[secrets]\noauth_client = "prod/submit/youtube/oauth_client"\nrefresh_token = "prod/submit/youtube/refresh_token"\n`;
    expect(parseConfig(toml)).toEqual({
      channelHandle: "@DIYAccountingSubmit",
      quotaProject: "diyaccounting-ga4",
      clientSecretName: "prod/submit/youtube/oauth_client",
      refreshTokenSecretName: "prod/submit/youtube/refresh_token",
      channelDescription: null,
      playlists: [],
    });
  });

  test("throws when a required field is missing", () => {
    expect(() => parseConfig('[channel]\nhandle = "@x"\n')).toThrow(/youtube\.toml/);
  });

  test("throws when a playlist has no path, or lists a video twice", () => {
    const base = `[channel]\nhandle = "@x"\nquota_project = "q"\n\n[secrets]\noauth_client = "a"\nrefresh_token = "b"\n\n[[playlists]]\nkey = "vat"\ntitle = "VAT"\n`;
    expect(() => parseConfig(base)).toThrow(/needs a path/);
    expect(() => parseConfig(`${base}path = ["a", "a"]\n`)).toThrow(/twice/);
    expect(parseConfig(`${base}path = ["b", "a"]\n`).playlists).toEqual([{ key: "vat", title: "VAT", description: "", path: ["b", "a"] }]);
  });

  test("the module's exported constants match the real repo config", () => {
    expect(CHANNEL_HANDLE).toBe("@DIYAccountingSubmit");
    expect(CLIENT_SECRET_NAME).toBe("prod/submit/youtube/oauth_client");
    expect(REFRESH_TOKEN_SECRET_NAME).toBe("prod/submit/youtube/refresh_token");
    expect(DEFAULT_QUOTA_PROJECT).toBe("diyaccounting-ga4");
  });
});

describe("the YouTube token's scopes", () => {
  test("hold the Analytics read scope beside the upload and force-ssl scopes", () => {
    expect(OAUTH_SCOPES).toEqual([
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.force-ssl",
      "https://www.googleapis.com/auth/yt-analytics.readonly",
    ]);
  });
});
