// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeUploads.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import {
  parseArgs,
  USAGE,
  loadPublishList,
  savePublishList,
  selectPendingUploads,
  recordVideoId,
  buildVideoResource,
  resolveDeclaredStatus,
  resolvePrivacyStatus,
  uploadVideo,
  publishEntry,
  PUBLISH_LIST_PATH,
} from "../../../scripts/youtube-upload.js";
import { makeTempDir } from "./youtubeUploadHelpers.js";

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
      listPath: PUBLISH_LIST_PATH,
      limit: undefined,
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
