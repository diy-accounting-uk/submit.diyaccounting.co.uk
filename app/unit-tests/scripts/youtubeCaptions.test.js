// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeCaptions.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { uploadCaption, runCaptionOnly, CAPTION_RETRY_DELAYS_MS } from "../../../scripts/youtube-upload.js";
import { makeTempDir } from "./youtubeUploadHelpers.js";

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
