// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeUpload.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { isGoLink } from "../../../scripts/lib/video/engagement.js";

import {
  CLIENT_SECRET_NAME,
  REFRESH_TOKEN_SECRET_NAME,
  DEFAULT_QUOTA_PROJECT,
  CHANNEL_HANDLE,
  parseConfig,
  parseArgs,
  USAGE,
  buildThumbnailRequest,
  selectThumbnails,
  runThumbnailSync,
  loadPublishList,
  savePublishList,
  selectPendingUploads,
  recordVideoId,
  buildVideoResource,
  hasVideoLink,
  resolveDescription,
  resolveDeclaredStatus,
  resolvePrivacyStatus,
  resolveQuotaProject,
  resolveClientCredentials,
  storeClientCredentials,
  obtainAccessToken,
  fetchOwnChannel,
  assertChannelHandleMatches,
  normalizeChannelHandle,
  channelHandlesMatch,
  uploadVideo,
  uploadCaption,
  runCaptionOnly,
  publishEntry,
  CAPTION_RETRY_DELAYS_MS,
  selectUploadedVideos,
  setVideoStatus,
  fetchVideoStatuses,
  planStatusSync,
  applyStatusSync,
  runStatusSync,
  planMetadataSync,
  buildSnippetUpdate,
  setVideoSnippet,
  runMetadataSync,
  OAUTH_SCOPES,
  PLAYLISTS,
  CHANNEL_DESCRIPTION,
  playlistMembers,
  planChannelSync,
  applyChannelSync,
  runChannelSync,
  youtubeApi,
  flipUploadedVideosPublic,
  uploadOrMakePublic,
} from "../../../scripts/youtube-upload.js";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "youtube-upload-test-"));
}

function notFound() {
  return Object.assign(new Error("not found"), { name: "ResourceNotFoundException" });
}

function fakeSmClient() {
  return { send: vi.fn() };
}

describe("parseArgs", () => {
  test("defaults to unlisted, no check, no sync, no client file or store", () => {
    expect(parseArgs([])).toEqual({
      publicVideo: false,
      check: false,
      syncStatus: false,
      syncMetadata: false,
      syncChannel: false,
      syncThumbnails: false,
      apply: false,
      help: false,
      clientFile: undefined,
      storeClient: undefined,
      captionOnly: undefined,
    });
  });
  test("reads --public", () => {
    expect(parseArgs(["--public"]).publicVideo).toBe(true);
  });
  test("reads --check", () => {
    expect(parseArgs(["--check"]).check).toBe(true);
  });
  test("reads --sync-status", () => {
    expect(parseArgs(["--sync-status"]).syncStatus).toBe(true);
  });
  test("reads --sync-metadata", () => {
    expect(parseArgs(["--sync-metadata"]).syncMetadata).toBe(true);
  });
  test("reads --apply", () => {
    expect(parseArgs(["--sync-status", "--apply"]).apply).toBe(true);
  });
  test("reads --client-file with its path", () => {
    expect(parseArgs(["--client-file", "/tmp/client.json"]).clientFile).toBe("/tmp/client.json");
  });
  test("reads --caption-only as a list of ids", () => {
    expect(parseArgs(["--caption-only", "a,b"]).captionOnly).toEqual(["a", "b"]);
  });
  test("reads --store-client with its path", () => {
    expect(parseArgs(["--store-client", "/tmp/client.json"]).storeClient).toBe("/tmp/client.json");
  });
  test("fails when --client-file has no path argument", () => {
    expect(() => parseArgs(["--client-file"])).toThrow(/--client-file requires a path argument/);
  });
  test("fails when --store-client has no path argument", () => {
    expect(() => parseArgs(["--store-client"])).toThrow(/--store-client requires a path argument/);
  });
  test("reads --sync-channel", () => {
    expect(parseArgs(["--sync-channel"]).syncChannel).toBe(true);
  });
  test("reads --help", () => {
    expect(parseArgs(["--help"]).help).toBe(true);
  });
  test("reads several options with their values together", () => {
    expect(parseArgs(["--check", "--client-file", "/tmp/client.json", "--public"])).toMatchObject({
      check: true,
      publicVideo: true,
      clientFile: "/tmp/client.json",
    });
  });
  test("refuses an option it does not know, naming it, with the usage", () => {
    expect(() => parseArgs(["--publik"])).toThrow(/^Unknown option: --publik\n/);
    expect(() => parseArgs(["--publik"])).toThrow(USAGE);
  });
  test("refuses an argument that is not an option", () => {
    expect(() => parseArgs(["upload"])).toThrow(/^Unknown option: upload\n/);
  });
  test("fails when --caption-only has no ids", () => {
    expect(() => parseArgs(["--caption-only"])).toThrow(/--caption-only requires a list of ids/);
  });
  test("fails when an option stands where a value is due", () => {
    expect(() => parseArgs(["--client-file", "--check"])).toThrow(/--client-file requires a path argument/);
  });
  test("the usage names every option the parser reads", () => {
    for (const option of [
      "--check",
      "--public",
      "--client-file",
      "--store-client",
      "--sync-status",
      "--sync-metadata",
      "--sync-channel",
      "--sync-thumbnails",
      "--apply",
      "--caption-only",
      "--help",
    ]) {
      expect(USAGE).toContain(option);
    }
  });
});

describe("loadPublishList", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("throws when the file is missing", () => {
    expect(() => loadPublishList(path.join(dir, "missing.json"))).toThrow(/not found/);
  });

  test("throws when the file has no videos array", () => {
    const filePath = path.join(dir, "publish.json");
    fs.writeFileSync(filePath, JSON.stringify({ videos: "nope" }));
    expect(() => loadPublishList(filePath)).toThrow(/"videos" array/);
  });

  test("parses a well-formed publish list", () => {
    const filePath = path.join(dir, "publish.json");
    const list = { videos: [{ id: "a", publish: true }] };
    fs.writeFileSync(filePath, JSON.stringify(list));
    expect(loadPublishList(filePath)).toEqual(list);
  });
});

describe("savePublishList", () => {
  test("round-trips through loadPublishList", () => {
    const dir = makeTempDir();
    try {
      const filePath = path.join(dir, "publish.json");
      const list = { videos: [{ id: "a", publish: true, videoId: null }] };
      savePublishList(list, filePath);
      expect(loadPublishList(filePath)).toEqual(list);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("selectPendingUploads (the idempotency guard)", () => {
  test("selects only publish:true entries with no videoId yet", () => {
    const list = {
      videos: [
        { id: "already-uploaded", publish: true, videoId: "abc123" },
        { id: "not-for-publishing", publish: false, videoId: null },
        { id: "ready", publish: true, videoId: null, sourceRun: 101 },
        { id: "also-ready", publish: true, sourceRun: 102 },
      ],
    };
    expect(selectPendingUploads(list, () => {}).map((entry) => entry.id)).toEqual(["ready", "also-ready"]);
  });

  test("skips an entry with no sourceRun and names it in one line", () => {
    const lines = [];
    const list = {
      videos: [
        { id: "recorded", publish: true, videoId: null, sourceRun: 101 },
        { id: "not-recorded-yet", publish: true, videoId: null, sourceRun: null },
      ],
    };
    expect(selectPendingUploads(list, (line) => lines.push(line)).map((entry) => entry.id)).toEqual(["recorded"]);
    expect(lines).toEqual(["Skipped not-recorded-yet: it has no sourceRun, so there is no recording to upload yet."]);
  });

  test("selects nothing once every publish:true entry has a videoId", () => {
    const list = {
      videos: [
        { id: "a", publish: true, videoId: "abc" },
        { id: "b", publish: false },
      ],
    };
    expect(selectPendingUploads(list)).toEqual([]);
  });
});

describe("recordVideoId", () => {
  test("sets the videoId on the matching entry only, without mutating the input", () => {
    const list = {
      videos: [
        { id: "a", publish: true, videoId: null },
        { id: "b", publish: true, videoId: null },
      ],
    };
    const next = recordVideoId(list, "a", "xyz789", 8);
    expect(next.videos).toEqual([
      { id: "a", publish: true, videoId: "xyz789", pipelineVersion: 8 },
      { id: "b", publish: true, videoId: null },
    ]);
    expect(list.videos[0].videoId).toBeNull();
  });
});

describe("resolveDeclaredStatus", () => {
  test("returns the list-level default when the entry declares nothing of its own", () => {
    const list = { status: { embeddable: true, license: "youtube" } };
    expect(resolveDeclaredStatus(list, {})).toEqual({ embeddable: true, license: "youtube" });
  });

  test("lets an entry override one field of the list-level default", () => {
    const list = { status: { embeddable: true, publicStatsViewable: true } };
    const entry = { status: { publicStatsViewable: false } };
    expect(resolveDeclaredStatus(list, entry)).toEqual({ embeddable: true, publicStatsViewable: false });
  });

  test("returns an empty status when neither the list nor the entry declares one", () => {
    expect(resolveDeclaredStatus({}, {})).toEqual({});
  });
});

describe("resolvePrivacyStatus", () => {
  test("falls back to the caller's default when the entry declares no privacyStatus", () => {
    expect(resolvePrivacyStatus({ embeddable: true }, "unlisted")).toBe("unlisted");
  });

  test("uses the entry's own declared privacyStatus over the caller's default", () => {
    expect(resolvePrivacyStatus({ embeddable: true, privacyStatus: "unlisted" }, "public")).toBe("unlisted");
  });
});

describe("buildVideoResource", () => {
  const entry = { title: "A title", description: "A description", tags: ["a", "b"], categoryId: "27" };
  const declaredStatus = { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" };

  test("defaults to unlisted", () => {
    expect(buildVideoResource(entry, { publicVideo: false, declaredStatus }).status.privacyStatus).toBe("unlisted");
  });

  test("uses public when asked", () => {
    expect(buildVideoResource(entry, { publicVideo: true, declaredStatus }).status.privacyStatus).toBe("public");
  });

  test("carries the title, description, tags and category into the snippet", () => {
    const resource = buildVideoResource(entry, { publicVideo: false, declaredStatus });
    expect(resource.snippet).toEqual({ title: "A title", description: "A description", tags: ["a", "b"], categoryId: "27" });
  });

  test("carries every declared status field, not just privacy", () => {
    const resource = buildVideoResource(entry, { publicVideo: false, declaredStatus });
    expect(resource.status).toEqual({
      privacyStatus: "unlisted",
      embeddable: true,
      publicStatsViewable: true,
      selfDeclaredMadeForKids: false,
      license: "youtube",
    });
  });

  test("uses the entry's own declared privacyStatus over the publicVideo branch", () => {
    const pinnedStatus = { ...declaredStatus, privacyStatus: "unlisted" };
    expect(buildVideoResource(entry, { publicVideo: true, declaredStatus: pinnedStatus }).status.privacyStatus).toBe("unlisted");
  });
});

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

describe("uploadVideo", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const declaredStatus = { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" };

  test("starts a resumable upload then PUTs the file bytes, returning the video id", async () => {
    const videoFile = path.join(dir, "clip.mp4");
    fs.writeFileSync(videoFile, "fake video bytes");
    const entry = { id: "clip", videoFile, title: "t", description: "d", tags: [], categoryId: "27" };

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, headers: new Headers({ location: "https://upload.example/session-1" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "yt-video-id" }) });

    const videoId = await uploadVideo({
      entry,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      publicVideo: false,
      declaredStatus,
      fetchImpl,
    });

    expect(videoId).toBe("yt-video-id");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toBe("https://upload.example/session-1");
    expect(fetchImpl.mock.calls[0][1].headers["x-goog-user-project"]).toBe("diyaccounting-ga4");
  });

  test("carries the full declared status in the upload resource, not just privacy", async () => {
    const videoFile = path.join(dir, "clip.mp4");
    fs.writeFileSync(videoFile, "fake video bytes");
    const entry = { id: "clip", videoFile, title: "t", description: "d", tags: [], categoryId: "27" };

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, headers: new Headers({ location: "https://upload.example/session-1" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "yt-video-id" }) });

    await uploadVideo({
      entry,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      publicVideo: false,
      declaredStatus,
      fetchImpl,
    });

    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.status).toEqual({
      privacyStatus: "unlisted",
      embeddable: true,
      publicStatsViewable: true,
      selfDeclaredMadeForKids: false,
      license: "youtube",
    });
  });

  test("fails loudly when the resumable session has no Location header", async () => {
    const videoFile = path.join(dir, "clip.mp4");
    fs.writeFileSync(videoFile, "fake video bytes");
    const entry = { id: "clip", videoFile, title: "t", description: "d", tags: [], categoryId: "27" };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, headers: new Headers() });

    await expect(
      uploadVideo({ entry, accessToken: "token", quotaProject: "diyaccounting-ga4", publicVideo: false, fetchImpl }),
    ).rejects.toThrow(/Location header/);
  });
});

describe("uploadCaption", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("posts a multipart/related body carrying the caption file", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.000\nHello.\n");
    const entry = { id: "clip", captionFile };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "caption-id" }) });

    const result = await uploadCaption({
      entry,
      videoId: "yt-video-id",
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      fetchImpl,
    });

    expect(result).toEqual({ id: "caption-id" });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("/captions?uploadType=multipart");
    expect(options.headers["Content-Type"]).toMatch(/^multipart\/related; boundary=/);
    expect(options.headers["x-goog-user-project"]).toBe("diyaccounting-ga4");
    expect(options.body.toString()).toContain("yt-video-id");
    expect(options.body.toString()).toContain("WEBVTT");
  });

  test("retries a 404 (video not indexed yet) with the backoff and succeeds", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n");
    const entry = { id: "clip", captionFile };
    const notIndexed = { ok: false, status: 404, text: async () => '{"error":{"errors":[{"reason":"videoNotFound"}]}}' };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(notIndexed)
      .mockResolvedValueOnce(notIndexed)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "caption-id" }) });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    const result = await uploadCaption({
      entry,
      videoId: "yt-video-id",
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      fetchImpl,
      sleep,
    });

    expect(result).toEqual({ id: "caption-id" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual(CAPTION_RETRY_DELAYS_MS);
    expect(CAPTION_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)).toBe(30_000);
    log.mockRestore();
  });

  test("gives up after three 404s naming the status", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n");
    const entry = { id: "clip", captionFile };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => "videoNotFound" });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(
      uploadCaption({ entry, videoId: "yt-video-id", accessToken: "token", quotaProject: "diyaccounting-ga4", fetchImpl, sleep }),
    ).rejects.toThrow(/Failed to upload caption for clip: 404 videoNotFound/);

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  test("does not retry a non-404 failure", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n");
    const entry = { id: "clip", captionFile };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => "quota" });
    const sleep = vi.fn().mockResolvedValue(undefined);

    await expect(
      uploadCaption({ entry, videoId: "yt-video-id", accessToken: "token", quotaProject: "diyaccounting-ga4", fetchImpl, sleep }),
    ).rejects.toThrow(/403 quota/);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("publishEntry", () => {
  const list = { videos: [{ id: "clip", publish: true, videoId: null }] };
  const entry = list.videos[0];

  test("passes the entry's declared status, including any privacyStatus override, to the upload", async () => {
    const pinnedList = {
      status: { embeddable: true },
      videos: [{ id: "clip", publish: true, videoId: null, status: { privacyStatus: "unlisted" } }],
    };
    const pinnedEntry = pinnedList.videos[0];
    const uploadVideoImpl = vi.fn().mockResolvedValue("yt-new");

    await publishEntry({
      entry: pinnedEntry,
      list: pinnedList,
      accessToken: "token",
      quotaProject: "p",
      publicVideo: true,
      pipelineVersion: 8,
      uploadVideoImpl,
      uploadCaptionImpl: vi.fn(),
      savePublishListImpl: vi.fn(),
      copyVideosManifestImpl: vi.fn(),
      log: () => {},
    });

    expect(uploadVideoImpl).toHaveBeenCalledWith({
      entry: pinnedEntry,
      accessToken: "token",
      quotaProject: "p",
      publicVideo: true,
      declaredStatus: { embeddable: true, privacyStatus: "unlisted" },
    });
  });

  test("records the video id on disk, copies the manifest into web/public, then uploads the caption", async () => {
    const order = [];
    const uploadVideoImpl = vi.fn().mockResolvedValue("yt-new");
    const savePublishListImpl = vi.fn((saved) => order.push(["save", saved.videos[0].videoId]));
    const copyVideosManifestImpl = vi.fn(() => order.push(["copy"]));
    const uploadCaptionImpl = vi.fn(async () => order.push(["caption"]));

    const result = await publishEntry({
      entry,
      list,
      accessToken: "token",
      quotaProject: "p",
      publicVideo: false,
      pipelineVersion: 8,
      uploadVideoImpl,
      uploadCaptionImpl,
      savePublishListImpl,
      copyVideosManifestImpl,
      log: () => {},
    });

    expect(order).toEqual([["save", "yt-new"], ["copy"], ["caption"]]);
    expect(result.videos[0].videoId).toBe("yt-new");
    expect(result.videos[0].pipelineVersion).toBe(8);
    expect(uploadCaptionImpl).toHaveBeenCalledWith({ entry, videoId: "yt-new", accessToken: "token", quotaProject: "p" });
  });

  test("a caption failure leaves the video id recorded so a re-run skips the upload", async () => {
    const uploadVideoImpl = vi.fn().mockResolvedValue("yt-new");
    const savePublishListImpl = vi.fn();
    const copyVideosManifestImpl = vi.fn();
    const uploadCaptionImpl = vi.fn().mockRejectedValue(new Error("Failed to upload caption for clip: 404 videoNotFound"));

    await expect(
      publishEntry({
        entry,
        list,
        accessToken: "token",
        quotaProject: "p",
        publicVideo: false,
        pipelineVersion: 8,
        uploadVideoImpl,
        uploadCaptionImpl,
        savePublishListImpl,
        copyVideosManifestImpl,
        log: () => {},
      }),
    ).rejects.toThrow(/404/);

    expect(savePublishListImpl).toHaveBeenCalledTimes(1);
    expect(copyVideosManifestImpl).toHaveBeenCalledTimes(1);
    const saved = savePublishListImpl.mock.calls[0][0];
    expect(saved.videos[0].videoId).toBe("yt-new");
    expect(selectPendingUploads(saved)).toEqual([]);
  });
});

describe("selectUploadedVideos", () => {
  test("keeps only the publishable entries that already have a video id", () => {
    const list = {
      videos: [
        { id: "a", publish: true, videoId: "yt-a" },
        { id: "b", publish: true, videoId: null },
        { id: "c", publish: false, videoId: "yt-c" },
      ],
    };
    expect(selectUploadedVideos(list).map((entry) => entry.id)).toEqual(["a"]);
  });
});

describe("setVideoStatus", () => {
  const declaredStatus = { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" };

  test("puts the new privacy status on the video and returns what YouTube recorded", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: { privacyStatus: "public" } }) });

    const status = await setVideoStatus({
      videoId: "yt-a",
      privacyStatus: "public",
      declaredStatus,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      fetchImpl,
    });

    expect(status).toEqual({ privacyStatus: "public" });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("/videos?part=status");
    expect(options.method).toBe("PUT");
    expect(options.headers["x-goog-user-project"]).toBe("diyaccounting-ga4");
  });

  test("carries every declared field in the update body, not just privacy", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: {} }) });

    await setVideoStatus({
      videoId: "yt-a",
      privacyStatus: "public",
      declaredStatus,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      fetchImpl,
    });

    const [, options] = fetchImpl.mock.calls[0];
    expect(JSON.parse(options.body)).toEqual({
      id: "yt-a",
      status: {
        embeddable: true,
        publicStatsViewable: true,
        selfDeclaredMadeForKids: false,
        license: "youtube",
        privacyStatus: "public",
      },
    });
  });

  test("throws with YouTube's answer when the update is refused", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => "forbidden" });

    await expect(
      setVideoStatus({
        videoId: "yt-a",
        privacyStatus: "public",
        declaredStatus,
        accessToken: "token",
        quotaProject: "diyaccounting-ga4",
        fetchImpl,
      }),
    ).rejects.toThrow("403 forbidden");
  });
});

describe("fetchVideoStatuses", () => {
  test("looks up the status of every given video id in one call", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          { id: "a", status: { embeddable: true } },
          { id: "b", status: { embeddable: false } },
        ],
      }),
    });

    const statuses = await fetchVideoStatuses({ videoIds: ["a", "b"], accessToken: "token", quotaProject: "p", fetchImpl });

    expect(statuses).toEqual({ a: { embeddable: true }, b: { embeddable: false } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toContain("id=a,b");
  });

  test("batches more than 50 ids into separate calls", async () => {
    const videoIds = Array.from({ length: 51 }, (_, i) => `v${i}`);
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [] }) });

    await fetchVideoStatuses({ videoIds, accessToken: "token", quotaProject: "p", fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toContain(videoIds.slice(0, 50).join(","));
    expect(fetchImpl.mock.calls[1][0]).toContain("v50");
  });

  test("fails loudly naming the batch when the lookup is refused", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => "forbidden" });

    await expect(fetchVideoStatuses({ videoIds: ["a"], accessToken: "token", quotaProject: "p", fetchImpl })).rejects.toThrow(
      "403 forbidden",
    );
  });
});

describe("planStatusSync", () => {
  const list = {
    status: { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" },
    videos: [
      { id: "in-sync", videoId: "yt-in-sync", publish: true },
      { id: "drifted", videoId: "yt-drifted", publish: true },
      { id: "not-uploaded", videoId: null, publish: true },
    ],
  };

  test("plans a difference for a field the live video doesn't match", () => {
    const liveStatusesById = {
      "yt-in-sync": { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" },
      "yt-drifted": { embeddable: false, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" },
    };

    expect(planStatusSync({ list, liveStatusesById })).toEqual([
      { id: "drifted", videoId: "yt-drifted", field: "embeddable", live: false, declared: true },
    ]);
  });

  test("leaves an in-sync video alone", () => {
    const liveStatusesById = {
      "yt-in-sync": { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" },
      "yt-drifted": { embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, license: "youtube" },
    };

    expect(planStatusSync({ list, liveStatusesById })).toEqual([]);
  });

  test("skips entries with no videoId", () => {
    expect(planStatusSync({ list, liveStatusesById: {} }).some((change) => change.id === "not-uploaded")).toBe(false);
  });
});

describe("applyStatusSync", () => {
  const list = {
    status: { embeddable: true, license: "youtube" },
    videos: [{ id: "drifted", videoId: "yt-drifted", publish: true }],
  };

  test("writes the declared status, preserving the live privacy status", async () => {
    const liveStatusesById = { "yt-drifted": { embeddable: false, license: "youtube", privacyStatus: "public" } };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({});

    await applyStatusSync({ list, liveStatusesById, accessToken: "token", quotaProject: "p", setVideoStatusImpl, log: () => {} });

    expect(setVideoStatusImpl).toHaveBeenCalledTimes(1);
    expect(setVideoStatusImpl).toHaveBeenCalledWith({
      videoId: "yt-drifted",
      privacyStatus: "public",
      declaredStatus: { embeddable: true, license: "youtube" },
      accessToken: "token",
      quotaProject: "p",
    });
  });

  test("uses the entry's own declared privacy when it has one", async () => {
    const entryList = {
      status: { embeddable: true, license: "youtube" },
      videos: [{ id: "drifted", videoId: "yt-drifted", publish: true, status: { privacyStatus: "unlisted" } }],
    };
    const liveStatusesById = { "yt-drifted": { embeddable: false, license: "youtube", privacyStatus: "public" } };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({});

    await applyStatusSync({
      list: entryList,
      liveStatusesById,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      log: () => {},
    });

    expect(setVideoStatusImpl.mock.calls[0][0].privacyStatus).toBe("unlisted");
  });
});

describe("uploadOrMakePublic", () => {
  const list = {
    videos: [
      { id: "on-the-channel", publish: true, videoId: "abc123", sourceRun: 100 },
      { id: "waiting", publish: true, videoId: null, sourceRun: 101, videoFile: "missing.mp4", captionFile: "missing.vtt" },
      { id: "not-recorded-yet", publish: true, videoId: null, sourceRun: null, videoFile: "missing.mp4" },
    ],
  };

  test("--public makes the uploaded videos public and reads no waiting entry or its files", async () => {
    const flipUploadedVideosPublicImpl = vi.fn(async () => []);
    const publishEntryImpl = vi.fn();
    const requireFileImpl = vi.fn();
    const readPipelineVersionImpl = vi.fn();
    const lines = [];
    await uploadOrMakePublic({
      list,
      publicVideo: true,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      flipUploadedVideosPublicImpl,
      publishEntryImpl,
      requireFileImpl,
      readPipelineVersionImpl,
      log: (line) => lines.push(line),
    });
    expect(flipUploadedVideosPublicImpl).toHaveBeenCalledTimes(1);
    expect(flipUploadedVideosPublicImpl.mock.calls[0][0].list).toBe(list);
    expect(publishEntryImpl).not.toHaveBeenCalled();
    expect(requireFileImpl).not.toHaveBeenCalled();
    expect(readPipelineVersionImpl).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  test("an upload run skips the entry with no sourceRun and uploads the recorded one unlisted", async () => {
    const flipUploadedVideosPublicImpl = vi.fn();
    const publishEntryImpl = vi.fn(async ({ list: current }) => current);
    const requireFileImpl = vi.fn();
    const lines = [];
    await uploadOrMakePublic({
      list,
      publicVideo: false,
      accessToken: "token",
      quotaProject: "diyaccounting-ga4",
      flipUploadedVideosPublicImpl,
      publishEntryImpl,
      requireFileImpl,
      readPipelineVersionImpl: () => 3,
      log: (line) => lines.push(line),
    });
    expect(flipUploadedVideosPublicImpl).not.toHaveBeenCalled();
    expect(requireFileImpl.mock.calls.map(([filePath]) => filePath)).toEqual(["missing.mp4", "missing.vtt"]);
    expect(publishEntryImpl).toHaveBeenCalledTimes(1);
    expect(publishEntryImpl.mock.calls[0][0]).toMatchObject({ entry: { id: "waiting" }, publicVideo: false, pipelineVersion: 3 });
    expect(lines).toEqual(["Skipped not-recorded-yet: it has no sourceRun, so there is no recording to upload yet."]);
  });
});

describe("flipUploadedVideosPublic", () => {
  test("flips an entry with no declared privacy to public when it is unlisted", async () => {
    const list = { videos: [{ id: "a", publish: true, videoId: "yt-a" }] };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({ privacyStatus: "public" });
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-a": { privacyStatus: "unlisted" } });

    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl,
      log: () => {},
    });

    expect(setVideoStatusImpl).toHaveBeenCalledWith({
      videoId: "yt-a",
      privacyStatus: "public",
      declaredStatus: {},
      accessToken: "token",
      quotaProject: "p",
    });
  });

  test("keeps an entry's own declared privacy instead of forcing it public", async () => {
    const list = {
      status: { embeddable: true },
      videos: [{ id: "a", publish: true, videoId: "yt-a", status: { privacyStatus: "unlisted" } }],
    };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({ privacyStatus: "unlisted" });
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-a": { privacyStatus: "unlisted" } });

    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl,
      log: () => {},
    });

    expect(setVideoStatusImpl).toHaveBeenCalledWith({
      videoId: "yt-a",
      privacyStatus: "unlisted",
      declaredStatus: { embeddable: true, privacyStatus: "unlisted" },
      accessToken: "token",
      quotaProject: "p",
    });
  });

  test("only flips entries that are marked for publishing and already uploaded", async () => {
    const list = {
      videos: [
        { id: "not-published", publish: false, videoId: "yt-a" },
        { id: "not-uploaded", publish: true, videoId: null },
        { id: "ready", publish: true, videoId: "yt-ready" },
      ],
    };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({ privacyStatus: "public" });
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-ready": { privacyStatus: "unlisted" } });

    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl,
      log: () => {},
    });

    expect(fetchVideoStatusesImpl).toHaveBeenCalledWith({ videoIds: ["yt-ready"], accessToken: "token", quotaProject: "p" });
    expect(setVideoStatusImpl).toHaveBeenCalledTimes(1);
    expect(setVideoStatusImpl.mock.calls[0][0].videoId).toBe("yt-ready");
  });

  test("sets only the uploaded entries that are not yet public, and logs the ones it leaves alone", async () => {
    const list = {
      status: { embeddable: true },
      videos: [
        { id: "first", publish: true, videoId: "yt-first" },
        { id: "second", publish: true, videoId: "yt-second" },
        { id: "third", publish: true, videoId: "yt-third" },
      ],
    };
    const setVideoStatusImpl = vi.fn().mockImplementation(async ({ privacyStatus }) => ({ privacyStatus }));
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({
      "yt-first": { privacyStatus: "public" },
      "yt-second": { privacyStatus: "unlisted" },
      "yt-third": { privacyStatus: "private" },
    });
    const log = vi.fn();

    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl,
      log,
    });

    expect(setVideoStatusImpl).toHaveBeenCalledTimes(2);
    expect(setVideoStatusImpl).toHaveBeenNthCalledWith(1, {
      videoId: "yt-second",
      privacyStatus: "public",
      declaredStatus: { embeddable: true },
      accessToken: "token",
      quotaProject: "p",
    });
    expect(setVideoStatusImpl).toHaveBeenNthCalledWith(2, {
      videoId: "yt-third",
      privacyStatus: "public",
      declaredStatus: { embeddable: true },
      accessToken: "token",
      quotaProject: "p",
    });
    const logged = log.mock.calls.map((call) => call[0]);
    expect(logged).toContain("first https://youtu.be/yt-first left alone: already public");
    expect(logged).toContain("2 of 3 uploaded videos updated");
  });

  test("applies an entry's pinned privacyStatus as before, whatever its live status", async () => {
    const list = {
      videos: [{ id: "pinned", publish: true, videoId: "yt-pinned", status: { privacyStatus: "unlisted" } }],
    };
    const setVideoStatusImpl = vi.fn().mockResolvedValue({ privacyStatus: "unlisted" });
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-pinned": { privacyStatus: "public" } });

    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl,
      log: () => {},
    });

    expect(setVideoStatusImpl).toHaveBeenCalledWith({
      videoId: "yt-pinned",
      privacyStatus: "unlisted",
      declaredStatus: { privacyStatus: "unlisted" },
      accessToken: "token",
      quotaProject: "p",
    });
  });

  test("fails when YouTube returns no status for an uploaded video", async () => {
    const list = { videos: [{ id: "gone", publish: true, videoId: "yt-gone" }] };
    const setVideoStatusImpl = vi.fn();
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({});

    await expect(
      flipUploadedVideosPublic({
        list,
        accessToken: "token",
        quotaProject: "p",
        setVideoStatusImpl,
        fetchVideoStatusesImpl,
        log: () => {},
      }),
    ).rejects.toThrow("gone: YouTube returned no status for yt-gone");
    expect(setVideoStatusImpl).not.toHaveBeenCalled();
  });
});

describe("runStatusSync", () => {
  const list = {
    status: { embeddable: true },
    videos: [{ id: "drifted", videoId: "yt-drifted", publish: true }],
  };

  test("plans only, and does not apply, when --apply is not given", async () => {
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-drifted": { embeddable: false } });
    const applyStatusSyncImpl = vi.fn();

    const plan = await runStatusSync({
      list,
      accessToken: "token",
      quotaProject: "p",
      apply: false,
      fetchVideoStatusesImpl,
      applyStatusSyncImpl,
      log: () => {},
      printPlan: () => {},
    });

    expect(plan).toEqual([{ id: "drifted", videoId: "yt-drifted", field: "embeddable", live: false, declared: true }]);
    expect(applyStatusSyncImpl).not.toHaveBeenCalled();
  });

  test("applies the plan when --apply is given", async () => {
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-drifted": { embeddable: false } });
    const applyStatusSyncImpl = vi.fn().mockResolvedValue(["yt-drifted"]);

    await runStatusSync({
      list,
      accessToken: "token",
      quotaProject: "p",
      apply: true,
      fetchVideoStatusesImpl,
      applyStatusSyncImpl,
      log: () => {},
      printPlan: () => {},
    });

    expect(applyStatusSyncImpl).toHaveBeenCalledTimes(1);
  });

  test("leaves an in-sync video alone: no plan, no apply", async () => {
    const fetchVideoStatusesImpl = vi.fn().mockResolvedValue({ "yt-drifted": { embeddable: true } });
    const applyStatusSyncImpl = vi.fn();

    const plan = await runStatusSync({
      list,
      accessToken: "token",
      quotaProject: "p",
      apply: true,
      fetchVideoStatusesImpl,
      applyStatusSyncImpl,
      log: () => {},
      printPlan: () => {},
    });

    expect(plan).toEqual([]);
    expect(applyStatusSyncImpl).not.toHaveBeenCalled();
  });
});

describe("metadata sync", () => {
  const list = {
    videos: [
      { id: "relabelled", videoId: "yt-1", title: "New title", description: "Same description", categoryId: "27", tags: ["a"] },
      { id: "in-sync", videoId: "yt-2", title: "Title", description: "Description" },
      { id: "not-uploaded", videoId: null, title: "Draft", description: "Draft" },
    ],
  };
  const liveSnippetsById = {
    "yt-1": { title: "Old title", description: "Same description", categoryId: "27", tags: ["a"], defaultLanguage: "en-GB" },
    "yt-2": { title: "Title", description: "Description", categoryId: "27", defaultLanguage: "en-GB" },
  };

  test("plans a difference per changed field and skips in-sync and unuploaded entries", () => {
    expect(planMetadataSync({ list, liveSnippetsById })).toEqual([
      { id: "relabelled", videoId: "yt-1", field: "title", live: "Old title", declared: "New title" },
    ]);
  });

  test("plans nothing when the live snippets match", () => {
    const matching = { "yt-1": { ...liveSnippetsById["yt-1"], title: "New title" }, "yt-2": liveSnippetsById["yt-2"] };
    expect(planMetadataSync({ list, liveSnippetsById: matching })).toEqual([]);
  });

  test("plans nothing when the declared description differs only by trailing whitespace", () => {
    const trailing = { videos: [{ ...list.videos[0], title: "New title", description: "Same description\n\n" }] };
    const live = { [list.videos[0].videoId]: { ...liveSnippetsById["yt-1"], title: "New title" } };
    expect(planMetadataSync({ list: trailing, liveSnippetsById: live })).toEqual([]);
  });

  test("live tags in another order plan no change, and a missing or an extra tag plans one", () => {
    const entry = { id: "tagged", videoId: "yt-4", title: "T", description: "D", tags: ["VAT return", "MTD", "sole trader"] };
    const planFor = (liveTags) =>
      planMetadataSync({
        list: { videos: [entry] },
        liveSnippetsById: { "yt-4": { title: "T", description: "D", tags: liveTags, defaultLanguage: "en-GB" } },
      });
    expect(planFor(["sole trader", "VAT return", "MTD"])).toEqual([]);
    expect(planFor(["sole trader", "VAT return"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(["sole trader", "VAT return", "MTD", "extra"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(["sole trader", "VAT return", "other"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(undefined).map((change) => change.field)).toEqual(["tags"]);
  });

  test("plans the declared tags, the en-GB default language and the translations", () => {
    const entry = {
      id: "translated",
      videoId: "yt-3",
      title: "T",
      description: "D",
      tags: ["VAT return"],
      localizations: { fr: { title: "T fr", description: "D fr https://submit.diyaccounting.co.uk/" } },
    };
    const plan = planMetadataSync({
      list: { videos: [entry] },
      liveSnippetsById: { "yt-3": { title: "T", description: "D", tags: ["old"] } },
    });
    expect(plan.map((change) => change.field)).toEqual(["tags", "defaultLanguage", "localizations"]);
    expect(plan[2].declared.fr.description).toBe(
      "D fr https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=translated",
    );
  });

  describe("translations against YouTube's own form of them", () => {
    const fr = { title: "T fr", description: "D fr" };
    const nl = { title: "T nl", description: "D nl" };
    const planFor = ({ live, declared = { fr, nl } }) =>
      planMetadataSync({
        list: { videos: [{ id: "translated", videoId: "yt-5", title: "T", description: "D", localizations: declared }] },
        liveSnippetsById: { "yt-5": { title: "T", description: "D", defaultLanguage: "en-GB", localizations: live } },
      }).map((change) => change.field);

    test("the entry YouTube adds for the default language plans no change", () => {
      expect(planFor({ live: { "en-GB": { title: "T", description: "D" }, fr, nl } })).toEqual([]);
    });

    test("languages, and the fields of one, in another order plan no change", () => {
      expect(planFor({ live: { nl: { description: "D nl", title: "T nl" }, fr } })).toEqual([]);
    });

    test("whitespace at the end of a declared text plans no change", () => {
      expect(planFor({ live: { fr, nl }, declared: { fr: { title: "T fr ", description: "D fr\n\n" }, nl } })).toEqual([]);
    });

    test("a changed title or description in one language plans a change", () => {
      expect(planFor({ live: { fr, nl: { ...nl, title: "Old" } } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, nl: { ...nl, description: "Old" } } })).toEqual(["localizations"]);
    });

    test("a missing, an extra or a swapped language plans a change", () => {
      expect(planFor({ live: { "en-GB": { title: "T", description: "D" }, fr } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, nl, es: fr } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, es: nl } })).toEqual(["localizations"]);
      expect(planFor({ live: undefined })).toEqual(["localizations"]);
    });
  });

  test("with every video as YouTube returns it, the plan lists only the one whose text changed", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const uploaded = real.videos.filter((video) => video.videoId);
    const asYouTubeReturns = (entry) => {
      const { snippet, localizations } = buildSnippetUpdate({
        entry: { ...entry, description: resolveDescription(entry, real) },
        liveSnippet: { categoryId: "27" },
        list: real,
      }).resource;
      const stored = ({ title, description }) => ({ description: description.trimEnd(), title: title.trimEnd() });
      const translations = Object.entries(localizations ?? {}).map(([language, text]) => [language, stored(text)]);
      return {
        ...snippet,
        ...stored(snippet),
        localizations: Object.fromEntries([["en-GB", stored(snippet)], ...translations.reverse()]),
      };
    };
    const live = Object.fromEntries(uploaded.map((entry) => [entry.videoId, asYouTubeReturns(entry)]));
    expect(planMetadataSync({ list: real, liveSnippetsById: live })).toEqual([]);

    const changed = uploaded.find((entry) => entry.localizations);
    const [language] = Object.keys(changed.localizations);
    live[changed.videoId].localizations[language].description = "Earlier text";
    expect(planMetadataSync({ list: real, liveSnippetsById: live }).map(({ id, field }) => [id, field])).toEqual([
      [changed.id, "localizations"],
    ]);
  });

  test("a snippet update carries the declared text and tags, the live categoryId and the en-GB language", () => {
    expect(buildSnippetUpdate({ entry: list.videos[0], liveSnippet: { ...liveSnippetsById["yt-1"], tags: ["live"] } })).toEqual({
      parts: "snippet",
      resource: {
        id: "yt-1",
        snippet: { title: "New title", description: "Same description", categoryId: "27", tags: ["a"], defaultLanguage: "en-GB" },
      },
    });
  });

  test("a snippet update keeps the live tags for an entry that declares none", () => {
    const { resource } = buildSnippetUpdate({ entry: list.videos[1], liveSnippet: { categoryId: "27", tags: ["live"] } });
    expect(resource.snippet.tags).toEqual(["live"]);
  });

  test("a snippet update with translations sends the localizations part", () => {
    const entry = { ...list.videos[0], localizations: { de: { title: "Titel", description: "Beschreibung" } } };
    const { parts, resource } = buildSnippetUpdate({ entry, liveSnippet: liveSnippetsById["yt-1"], list });
    expect(parts).toBe("snippet,localizations");
    expect(resource.localizations).toEqual({ de: { title: "Titel", description: "Beschreibung" } });
    expect(resource.snippet.defaultLanguage).toBe("en-GB");
  });

  test("a translation links to other videos and keeps its own chapter lines", () => {
    const target = { id: "hmrc-authorise", videoId: "AAAAAAAAAAA" };
    const entry = {
      id: "translated",
      videoId: "yt-3",
      title: "T",
      description: "D",
      chapters: [{ startSeconds: 0, label: "Home" }],
      localizations: { nl: { title: "T nl", description: "Zie {{video:hmrc-authorise}}.\n\n00:00 Start" } },
    };
    const { resource } = buildSnippetUpdate({ entry, liveSnippet: { categoryId: "27" }, list: { videos: [entry, target] } });
    expect(resource.localizations.nl.description).toBe("Zie https://youtu.be/AAAAAAAAAAA.\n\n00:00 Start");
  });

  test("setVideoSnippet puts the parts it is given", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ snippet: {} }) });
    await setVideoSnippet({ parts: "snippet,localizations", resource: { id: "yt-1" }, accessToken: "t", quotaProject: "p", fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations");
    expect(fetchImpl.mock.calls[0][1].method).toBe("PUT");
  });

  test("writes nothing without --apply", async () => {
    const setVideoSnippetImpl = vi.fn();
    const plan = await runMetadataSync({
      list,
      accessToken: "t",
      quotaProject: "p",
      apply: false,
      fetchVideoSnippetsImpl: vi.fn().mockResolvedValue(liveSnippetsById),
      setVideoSnippetImpl,
      log: () => {},
      printPlan: () => {},
    });
    expect(plan).toHaveLength(1);
    expect(setVideoSnippetImpl).not.toHaveBeenCalled();
  });

  test("with --apply writes one update per changed video", async () => {
    const setVideoSnippetImpl = vi.fn().mockResolvedValue({});
    await runMetadataSync({
      list,
      accessToken: "t",
      quotaProject: "p",
      apply: true,
      fetchVideoSnippetsImpl: vi.fn().mockResolvedValue(liveSnippetsById),
      setVideoSnippetImpl,
      log: () => {},
      printPlan: () => {},
    });
    expect(setVideoSnippetImpl).toHaveBeenCalledTimes(1);
    expect(setVideoSnippetImpl.mock.calls[0][0].resource.id).toBe("yt-1");
    expect(setVideoSnippetImpl.mock.calls[0][0].parts).toBe("snippet");
  });
});

describe("video links in a description", () => {
  const list = {
    videos: [
      { id: "hmrc-authorise", videoId: "AAAAAAAAAAA", description: "The full walkthrough." },
      { id: "view-payments", description: "Payments. See {{video:hmrc-authorise}} for access." },
      { id: "pending-target", description: "Nothing yet." },
    ],
  };
  const linking = list.videos[1];

  test("fills the link from the target entry's videoId", () => {
    expect(resolveDescription(linking, list)).toBe("Payments. See https://youtu.be/AAAAAAAAAAA for access.");
  });

  test("leaves a description without a link unchanged", () => {
    expect(resolveDescription(list.videos[0], list)).toBe("The full walkthrough.");
  });

  test("follows the videoId the list holds now, not a fixed one", () => {
    const changed = { videos: [{ ...list.videos[0], videoId: "BBBBBBBBBBB" }, linking] };
    expect(resolveDescription(linking, changed)).toContain("https://youtu.be/BBBBBBBBBBB");
  });

  test("throws when the target has no videoId yet", () => {
    const notUploaded = { videos: [{ id: "hmrc-authorise", description: "x" }, linking] };
    expect(() => resolveDescription(linking, notUploaded)).toThrow(/hmrc-authorise.*no videoId/);
  });

  test("throws when the target is not in the list", () => {
    expect(() => resolveDescription(linking, { videos: [linking] })).toThrow(/not in videos\/publish.json/);
  });

  test("hasVideoLink tells a linking description from a plain one", () => {
    expect(hasVideoLink(linking)).toBe(true);
    expect(hasVideoLink(list.videos[0])).toBe(false);
  });

  test("the sync plan compares the live description with the filled link", () => {
    const uploaded = { videos: [list.videos[0], { ...linking, videoId: "CCCCCCCCCCC", title: "T" }] };
    const live = {
      AAAAAAAAAAA: { title: undefined, description: "The full walkthrough.", defaultLanguage: "en-GB" },
      CCCCCCCCCCC: { title: "T", description: "Payments. See https://youtu.be/AAAAAAAAAAA for access.", defaultLanguage: "en-GB" },
    };
    expect(planMetadataSync({ list: uploaded, liveSnippetsById: live }).filter((change) => change.id === "view-payments")).toEqual([]);
  });

  test("every description link in publish.json names an entry of the list", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const withIds = { videos: real.videos.map((video) => ({ ...video, videoId: video.videoId ?? "ZZZZZZZZZZZ" })) };
    for (const video of real.videos) expect(() => resolveDescription(video, withIds)).not.toThrow();
    expect(real.videos.filter(hasVideoLink).length).toBeGreaterThan(0);
  });
});

describe("runCaptionOnly", () => {
  let dir;
  beforeEach(() => (dir = makeTempDir()));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("uploads the caption to the recorded id through fetch and logs one line", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n");
    const list = { videos: [{ id: "clip", videoId: "yt-1", captionFile }] };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "cap-1" }) });
    const uploadCaptionImpl = (args) => uploadCaption({ ...args, fetchImpl });
    const log = vi.fn();
    const results = await runCaptionOnly({ list, ids: ["clip"], accessToken: "t", quotaProject: "p", uploadCaptionImpl, log });
    expect(results).toEqual([{ id: "clip", videoId: "yt-1", captionId: "cap-1" }]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1].body.toString()).toContain("yt-1");
    expect(log).toHaveBeenCalledWith("clip https://youtu.be/yt-1 caption cap-1");
  });

  test("refuses an entry with no recorded video id before uploading anything", async () => {
    const captionFile = path.join(dir, "clip.vtt");
    fs.writeFileSync(captionFile, "WEBVTT\n");
    const list = {
      videos: [
        { id: "ok", videoId: "yt-1", captionFile },
        { id: "bare", captionFile },
      ],
    };
    const uploadCaptionImpl = vi.fn();
    await expect(runCaptionOnly({ list, ids: ["ok", "bare"], accessToken: "t", quotaProject: "p", uploadCaptionImpl })).rejects.toThrow(
      /bare has no recorded YouTube video id/,
    );
    expect(uploadCaptionImpl).not.toHaveBeenCalled();
  });

  test("refuses an entry whose caption file is missing", async () => {
    const list = { videos: [{ id: "clip", videoId: "yt-1", captionFile: path.join(dir, "missing.vtt") }] };
    await expect(runCaptionOnly({ list, ids: ["clip"], accessToken: "t", quotaProject: "p", uploadCaptionImpl: vi.fn() })).rejects.toThrow(
      /no caption file/,
    );
  });

  test("refuses an unknown entry", async () => {
    await expect(runCaptionOnly({ list: { videos: [] }, ids: ["nope"], accessToken: "t", quotaProject: "p" })).rejects.toThrow(
      /No entry nope/,
    );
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

describe("the description YouTube gets", () => {
  const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
  const withIds = { videos: real.videos.map((video) => ({ ...video, videoId: video.videoId ?? "ZZZZZZZZZZZ" })) };
  const ownSiteLinks = (text) =>
    text.match(/https?:\/\/(?:submit\.diyaccounting\.co\.uk|spreadsheets\.diyaccounting\.co\.uk|diya-gl\.co\.uk)[^\s)]*/g) ?? [];

  test("tags every link to our sites with the entry's id as the campaign, and leaves a description with none alone", () => {
    for (const video of real.videos) {
      const links = ownSiteLinks(resolveDescription(video, withIds))
        .filter((link) => !isGoLink(link))
        .map((link) => new URL(link.replace(/[.,;:!?]+$/, "")));
      if (video.id === "chatgpt-plugin-review-test-cases") {
        expect(links).toEqual([]);
        continue;
      }
      expect(links.length, video.id).toBeGreaterThan(0);
      for (const link of links) {
        expect(link.searchParams.get("utm_source"), video.id).toBe("youtube");
        expect(link.searchParams.get("utm_medium"), video.id).toBe("video");
        expect(link.searchParams.getAll("utm_campaign"), video.id).toEqual([video.id]);
      }
    }
  });

  test("sends the first Submit link to the entry's landing page and keeps the sentence's full stop", () => {
    const entry = {
      id: "file-confirmation-statement",
      landingPath: "/confirmation-statement.html",
      description: "Try it at https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video.",
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe(
      "Try it at https://submit.diyaccounting.co.uk/confirmation-statement.html?utm_source=youtube&utm_medium=video&utm_campaign=file-confirmation-statement.",
    );
  });

  test("rebuilds the chapter lines from stored chapters in place of the typed ones", () => {
    const entry = {
      id: "chaptered",
      description: "A filing.\n\n00:00 Home\n00:01 Sign in",
      chapters: [
        { startSeconds: 0, label: "Sign in" },
        { startSeconds: 17, label: "Which company?" },
        { startSeconds: 41, label: "The register" },
      ],
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe("A filing.\n\n00:00 Sign in\n00:17 Which company?\n00:41 The register");
  });

  test("each Companies House and VAT video lands on a page under web/public", () => {
    const familyVideos = real.videos.filter((video) => ["companies-house", "vat"].includes(video.group));
    expect(familyVideos.length).toBeGreaterThan(20);
    for (const video of familyVideos) {
      expect(video.landingPath, video.id).toMatch(/^\/[a-z0-9/._-]+\.html$/i);
      expect(fs.existsSync(path.join(process.cwd(), "web", "public", video.landingPath)), `${video.id} ${video.landingPath}`).toBe(true);
    }
  });

  test("every landing path on Submit names a page under web/public", () => {
    for (const video of real.videos.filter((candidate) => candidate.landingPath?.startsWith("/"))) {
      // The DIYA-GL site serves its book pages under /accounting/.
      if (/^\/accounting\/(?:bst|ltd|se|taxi)\.html$/.test(video.landingPath)) continue;
      const file = video.landingPath === "/" ? "/index.html" : video.landingPath;
      expect(fs.existsSync(path.join(process.cwd(), "web", "public", file)), `${video.id} ${video.landingPath}`).toBe(true);
    }
  });

  test("a landing page on another site leaves the description's Submit links where they point", () => {
    const entry = {
      id: "short-spreadsheets",
      landingPath: "https://spreadsheets.diyaccounting.co.uk/",
      description: "Do this now: https://submit.diyaccounting.co.uk/go/short-spreadsheets\n\nFile at https://submit.diyaccounting.co.uk/.",
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe(
      "Do this now: https://submit.diyaccounting.co.uk/go/short-spreadsheets\n\nFile at https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=short-spreadsheets.",
    );
  });

  test("every title fits YouTube's 100 characters and every entry declares tags", () => {
    for (const video of real.videos) {
      expect(video.title.length, video.id).toBeLessThanOrEqual(100);
      expect(video.tags.length, video.id).toBeGreaterThan(1);
    }
  });

  test("no title or description calls a person's records their books", () => {
    for (const video of real.videos) {
      expect(`${video.title} ${resolveDescription(video, withIds)}`, video.id).not.toMatch(/\byour books\b/i);
    }
  });
});

describe("channel sync", () => {
  const list = {
    videos: [
      { id: "cs", group: "companies-house", publish: true, videoId: "CS" },
      { id: "acc", group: "companies-house", publish: true, videoId: "ACC" },
      { id: "draft", group: "companies-house", publish: true, videoId: null },
      { id: "vat", group: "vat", publish: true, videoId: "VAT" },
      { id: "mcp-hosted", group: "account", publish: true, videoId: "MCP" },
    ],
  };
  const playlists = [
    {
      key: "companies-house",
      title: "Companies House",
      description: "Filings: https://submit.diyaccounting.co.uk/",
      path: ["acc", "cs", "draft"],
    },
    { key: "mcp", title: "MCP", description: "", path: ["mcp-hosted", "vat"] },
  ];
  const taggedChannelLink = "https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=channel";
  const liveChannel = { id: "UC1", brandingSettings: { channel: { title: "DIY Accounting Submit", description: "" }, image: {} } };

  test("a playlist holds the published videos of its path, in the order of the path", () => {
    expect(playlistMembers({ list, playlists })).toEqual({ "companies-house": ["ACC", "CS"], "mcp": ["MCP", "VAT"] });
  });

  test("plans the tagged channel description, new playlists and their items", () => {
    const plan = planChannelSync({
      list,
      channelDescription: "Files with HMRC: https://submit.diyaccounting.co.uk/\n",
      playlists,
      liveChannel,
      livePlaylists: [],
      liveItemsByPlaylistId: {},
    });
    expect(plan).toEqual([
      { kind: "channel-description", live: "", declared: `Files with HMRC: ${taggedChannelLink}` },
      { kind: "insert-playlist", key: "companies-house", title: "Companies House", description: `Filings: ${taggedChannelLink}` },
      { kind: "insert-item", key: "companies-house", videoId: "ACC" },
      { kind: "insert-item", key: "companies-house", videoId: "CS" },
      { kind: "insert-playlist", key: "mcp", title: "MCP", description: "" },
      { kind: "insert-item", key: "mcp", videoId: "MCP" },
      { kind: "insert-item", key: "mcp", videoId: "VAT" },
    ]);
  });

  test("plans only the differences against live playlists: a description, an extra item, a missing item and an item out of order", () => {
    const plan = planChannelSync({
      list,
      channelDescription: null,
      playlists,
      liveChannel,
      livePlaylists: [
        { id: "PL1", snippet: { title: "Companies House", description: "old" } },
        { id: "PL2", snippet: { title: "MCP", description: "" } },
      ],
      liveItemsByPlaylistId: {
        PL1: [
          { id: "I1", snippet: { resourceId: { videoId: "CS" } } },
          { id: "I2", snippet: { resourceId: { videoId: "GONE" } } },
        ],
        PL2: [
          { id: "I3", snippet: { resourceId: { videoId: "VAT" } } },
          { id: "I4", snippet: { resourceId: { videoId: "MCP" } } },
        ],
      },
    });
    expect(plan).toEqual([
      {
        kind: "update-playlist",
        key: "companies-house",
        playlistId: "PL1",
        title: "Companies House",
        description: `Filings: ${taggedChannelLink}`,
      },
      { kind: "delete-item", key: "companies-house", playlistItemId: "I2", videoId: "GONE" },
      { kind: "insert-item", key: "companies-house", playlistId: "PL1", videoId: "ACC", position: 0 },
      { kind: "position-item", key: "mcp", playlistId: "PL2", playlistItemId: "I4", videoId: "MCP", position: 0 },
    ]);
  });

  test("plans nothing for a live playlist already in the order of its path", () => {
    const plan = planChannelSync({
      list,
      channelDescription: null,
      playlists: [playlists[1]],
      liveChannel,
      livePlaylists: [{ id: "PL2", snippet: { title: "MCP", description: "" } }],
      liveItemsByPlaylistId: {
        PL2: [
          { id: "I3", snippet: { position: 1, resourceId: { videoId: "VAT" } } },
          { id: "I4", snippet: { position: 0, resourceId: { videoId: "MCP" } } },
        ],
      },
    });
    expect(plan).toEqual([]);
  });

  test("with --apply moves an item to its position on the path", async () => {
    const api = fakeApi();
    await applyChannelSync({
      plan: [{ kind: "position-item", key: "mcp", playlistId: "PL2", playlistItemId: "I4", videoId: "MCP", position: 0 }],
      liveChannel,
      api,
      log: () => {},
    });
    expect(api.updatePlaylistItem).toHaveBeenCalledWith({
      id: "I4",
      snippet: { playlistId: "PL2", resourceId: { kind: "youtube#video", videoId: "MCP" }, position: 0 },
    });
  });

  function fakeApi(livePlaylists = []) {
    return {
      fetchChannel: vi.fn().mockResolvedValue(liveChannel),
      updateChannel: vi.fn().mockResolvedValue({}),
      listPlaylists: vi.fn().mockResolvedValue(livePlaylists),
      insertPlaylist: vi.fn().mockResolvedValue({ id: "NEWPL" }),
      updatePlaylist: vi.fn().mockResolvedValue({}),
      listPlaylistItems: vi.fn().mockResolvedValue([]),
      insertPlaylistItem: vi.fn().mockResolvedValue({}),
      updatePlaylistItem: vi.fn().mockResolvedValue({}),
      deletePlaylistItem: vi.fn().mockResolvedValue(null),
    };
  }
  const quiet = { log: () => {}, printPlan: () => {} };

  test("writes nothing without --apply", async () => {
    const api = fakeApi();
    const plan = await runChannelSync({ list, channelDescription: "Hello", playlists, api, apply: false, ...quiet });
    expect(plan.length).toBeGreaterThan(0);
    for (const write of [
      "updateChannel",
      "insertPlaylist",
      "updatePlaylist",
      "insertPlaylistItem",
      "updatePlaylistItem",
      "deletePlaylistItem",
    ]) {
      expect(api[write]).not.toHaveBeenCalled();
    }
  });

  test("with --apply keeps the live branding settings, creates each playlist and adds its items to the new id", async () => {
    const api = fakeApi();
    await runChannelSync({ list, channelDescription: "Hello", playlists: [playlists[0]], api, apply: true, ...quiet });
    expect(api.updateChannel).toHaveBeenCalledWith({
      id: "UC1",
      brandingSettings: { channel: { title: "DIY Accounting Submit", description: "Hello" }, image: {} },
    });
    expect(api.insertPlaylist).toHaveBeenCalledWith({
      snippet: { title: "Companies House", description: `Filings: ${taggedChannelLink}`, defaultLanguage: "en-GB" },
      status: { privacyStatus: "public" },
    });
    expect(api.insertPlaylistItem.mock.calls.map(([item]) => item.snippet)).toEqual([
      { playlistId: "NEWPL", resourceId: { kind: "youtube#video", videoId: "ACC" } },
      { playlistId: "NEWPL", resourceId: { kind: "youtube#video", videoId: "CS" } },
    ]);
  });

  test("reads the items of declared playlists only", async () => {
    const api = fakeApi([
      { id: "PL1", snippet: { title: "Companies House", description: "" } },
      { id: "OTHER", snippet: { title: "Someone else's list", description: "" } },
    ]);
    await runChannelSync({ list, channelDescription: null, playlists, api, apply: false, ...quiet });
    expect(api.listPlaylistItems.mock.calls).toEqual([["PL1"]]);
  });

  test("applies a delete and an update with the playlist ids the plan names", async () => {
    const api = fakeApi();
    await applyChannelSync({
      plan: [
        { kind: "update-playlist", key: "k", playlistId: "PL1", title: "T", description: "D" },
        { kind: "delete-item", key: "k", playlistItemId: "I2", videoId: "GONE" },
      ],
      liveChannel,
      api,
      log: () => {},
    });
    expect(api.updatePlaylist).toHaveBeenCalledWith({ id: "PL1", snippet: { title: "T", description: "D", defaultLanguage: "en-GB" } });
    expect(api.deletePlaylistItem).toHaveBeenCalledWith("I2");
  });

  test("the API client pages through a list and sends each write to its endpoint", async () => {
    const calls = [];
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push(`${init.method} ${url}`);
      if (url.includes("playlists?") && !url.includes("pageToken")) {
        return { ok: true, status: 200, json: async () => ({ items: [{ id: "A" }], nextPageToken: "N" }) };
      }
      if (url.includes("pageToken=N")) return { ok: true, status: 200, json: async () => ({ items: [{ id: "B" }] }) };
      if (init.method === "DELETE") return { ok: true, status: 204 };
      return { ok: true, status: 200, json: async () => ({ id: "X" }) };
    });
    const api = youtubeApi({ accessToken: "t", quotaProject: "p", fetchImpl });
    expect((await api.listPlaylists()).map((item) => item.id)).toEqual(["A", "B"]);
    await api.insertPlaylistItem({ snippet: {} });
    await api.deletePlaylistItem("I9");
    expect(calls).toEqual([
      "GET https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50",
      "GET https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50&pageToken=N",
      "POST https://www.googleapis.com/youtube/v3/playlistItems?part=snippet",
      "DELETE https://www.googleapis.com/youtube/v3/playlistItems?id=I9",
    ]);
    expect(fetchImpl.mock.calls[2][1].headers["x-goog-user-project"]).toBe("p");
  });

  test("youtube.toml declares the channel description and one playlist per family, each with videos", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    expect(CHANNEL_DESCRIPTION).toContain("https://submit.diyaccounting.co.uk/");
    expect(PLAYLISTS.map((playlist) => playlist.key)).toEqual(["companies-house", "vat", "accounting", "itsa", "mcp", "getting-started"]);
    const members = playlistMembers({ list: real, playlists: PLAYLISTS });
    for (const playlist of PLAYLISTS) expect(members[playlist.key].length, playlist.key).toBeGreaterThan(0);
  });

  test("every video of publish.json is on a path, and every path names only videos of publish.json", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const ids = real.videos.map((video) => video.id);
    const onPaths = PLAYLISTS.flatMap((playlist) => playlist.path);
    expect(ids.filter((id) => !onPaths.includes(id))).toEqual([]);
    expect(onPaths.filter((id) => !ids.includes(id))).toEqual([]);
  });
});

describe("thumbnails.set", () => {
  const image = { path: "web/marketing/images/thumbnails/submit-return.jpg", bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) };

  test("sends the image's bytes as the whole body to thumbnails.set for the video", () => {
    const { url, init } = buildThumbnailRequest({ videoId: "abc123", image, accessToken: "token", quotaProject: "quota-project" });
    expect(url).toBe("https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=abc123&uploadType=media");
    expect(init).toEqual({
      method: "POST",
      headers: {
        "Authorization": "Bearer token",
        "x-goog-user-project": "quota-project",
        "Content-Type": "image/jpeg",
        "Content-Length": "4",
      },
      body: image.bytes,
    });
  });

  test("names a PNG as image/png and refuses any other file", () => {
    const png = { path: "a.png", bytes: Buffer.from([1]) };
    expect(buildThumbnailRequest({ videoId: "v", image: png, accessToken: "t", quotaProject: "q" }).init.headers["Content-Type"]).toBe(
      "image/png",
    );
    expect(() =>
      buildThumbnailRequest({ videoId: "v", image: { path: "a.webp", bytes: Buffer.from([1]) }, accessToken: "t", quotaProject: "q" }),
    ).toThrow(/not a JPG or PNG/);
  });

  const list = {
    videos: [{ id: "submit-return", videoId: "abc123" }, { id: "not-uploaded" }, { id: "no-thumbnail", videoId: "def456" }],
  };
  const map = {
    thumbnails: {
      "submit-return": { words: "Submit your VAT return", image: image.path },
      "not-uploaded": { words: "Not uploaded", image: "web/marketing/images/thumbnails/not-uploaded.jpg" },
    },
  };

  test("sets a thumbnail only for an uploaded video that the map gives an image", () => {
    expect(selectThumbnails(list, map)).toEqual([{ id: "submit-return", videoId: "abc123", imagePath: image.path }]);
  });

  test("without --apply it lists the thumbnails and sends nothing", async () => {
    const fetchImpl = vi.fn();
    const lines = [];
    await runThumbnailSync({
      list,
      map,
      accessToken: "t",
      quotaProject: "q",
      apply: false,
      fetchImpl,
      readFile: () => image.bytes,
      log: (line) => lines.push(line),
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(lines).toEqual([
      `submit-return (abc123): would set ${image.path} (0 KB)`,
      "1 thumbnail(s) to set. Run again with --apply to send them.",
    ]);
  });

  test("with --apply it sends each thumbnail and fails on a refusal", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    await runThumbnailSync({
      list,
      map,
      accessToken: "t",
      quotaProject: "q",
      apply: true,
      fetchImpl,
      readFile: () => image.bytes,
      log: () => {},
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=abc123&uploadType=media",
      expect.objectContaining({ method: "POST", body: image.bytes }),
    );
    const refusing = vi.fn(async () => ({ ok: false, status: 403, text: async () => "forbidden" }));
    await expect(
      runThumbnailSync({
        list,
        map,
        accessToken: "t",
        quotaProject: "q",
        apply: true,
        fetchImpl: refusing,
        readFile: () => image.bytes,
        log: () => {},
      }),
    ).rejects.toThrow("Failed to set the thumbnail of submit-return: 403 forbidden");
  });
});
