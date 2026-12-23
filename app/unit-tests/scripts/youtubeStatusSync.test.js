// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeStatusSync.test.js

import { describe, test, expect, vi } from "vitest";
import {
  selectUploadedVideos,
  setVideoStatus,
  fetchVideoStatuses,
  planStatusSync,
  applyStatusSync,
  runStatusSync,
  flipUploadedVideosPublic,
  uploadOrMakePublic,
} from "../../../scripts/youtube-upload.js";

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
