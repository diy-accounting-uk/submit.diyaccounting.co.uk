// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeLessonParts.test.js
//
// The lesson parts of the course videos are uploaded from a list of their own. They stay unlisted,
// and the site never reads them.

import { describe, test, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import {
  parseArgs,
  assertUnlistedList,
  flipUploadedVideosPublic,
  loadPublishList,
  resolveDescription,
  uploadOrMakePublic,
} from "../../../scripts/youtube-upload.js";
import { makeTempDir } from "./youtubeUploadHelpers.js";

const PARTS_PATH = "videos/lessons/parts.json";
const AAT_SENTENCE = "The course is mapped to AAT's learning outcomes; AAT has not written or approved it.";
const parts = JSON.parse(fs.readFileSync(PARTS_PATH, "utf8"));
const sidecar = JSON.parse(fs.readFileSync("videos/fixtures/courses/bookkeeping.index.json", "utf8"));
const publish = JSON.parse(fs.readFileSync("videos/publish.json", "utf8"));

describe("the list of lesson parts", () => {
  test("holds one part for each lesson of the course pages, in the pages' order", () => {
    expect(parts.videos.map((entry) => entry.id)).toEqual(sidecar.sections.map((section) => section.anchor));
  });

  test("declares every part unlisted", () => {
    expect(() => assertUnlistedList(parts, PARTS_PATH)).not.toThrow();
  });

  test.each(parts.videos.map((entry) => [entry.id, entry]))("%s has a title, its lesson's address and the AAT sentence", (id, entry) => {
    const section = sidecar.sections.find((each) => each.anchor === id);
    expect(entry.title.length).toBeLessThan(70);
    expect(entry.description).toContain(section.url);
    expect(entry.description).toContain(AAT_SENTENCE);
    expect(entry.localizations).toBeUndefined();
    expect(resolveDescription(entry, parts)).toContain(`utm_campaign=${id}#${id}`);
  });

  test("shares no id with the videos of the site", () => {
    const published = new Set(publish.videos.map((entry) => entry.id));
    expect(parts.videos.filter((entry) => published.has(entry.id))).toEqual([]);
  });
});

describe("--list", () => {
  test("names another list by its full path", () => {
    expect(parseArgs(["--list", PARTS_PATH]).listPath).toBe(path.resolve(PARTS_PATH));
    expect(parseArgs(["--list", PARTS_PATH, "--limit", "19"]).limit).toBe(19);
  });

  test.each(["--public", "--sync-channel", "--sync-thumbnails"])("refuses %s on another list", (option) => {
    expect(() => parseArgs(["--list", PARTS_PATH, option])).toThrow(/videos\/publish\.json alone/);
  });

  test("refuses a limit that is not a whole number above 0", () => {
    for (const limit of ["0", "2.5", "all"]) expect(() => parseArgs(["--limit", limit])).toThrow(/whole number/);
  });

  test("refuses a list that does not say unlisted, or has an entry that says otherwise", () => {
    expect(() => assertUnlistedList({ status: {}, videos: [] }, "x")).toThrow(/unlisted/);
    const loose = { status: { privacyStatus: "unlisted" }, videos: [{ id: "a", status: { privacyStatus: "public" } }] };
    expect(() => assertUnlistedList(loose, "x")).toThrow(/unlisted/);
  });

  test("a part stays unlisted when the public switch reaches it", async () => {
    const setVideoStatusImpl = vi.fn(async ({ privacyStatus }) => ({ privacyStatus }));
    const list = { ...parts, videos: [{ ...parts.videos[0], videoId: "yt-part" }] };
    await flipUploadedVideosPublic({
      list,
      accessToken: "token",
      quotaProject: "p",
      setVideoStatusImpl,
      fetchVideoStatusesImpl: async () => ({ "yt-part": { privacyStatus: "unlisted" } }),
      log: () => {},
    });
    expect(setVideoStatusImpl.mock.calls.map(([call]) => call.privacyStatus)).toEqual(["unlisted"]);
  });
});

describe("uploading from another list", () => {
  const listOf = (videoIds) => ({
    status: { privacyStatus: "unlisted" },
    videos: videoIds.map((videoId, index) => ({ id: `part-${index}`, publish: true, sourceRun: 1, videoId })),
  });
  const run = async ({ listPath, list, limit }) => {
    const publishEntryImpl = vi.fn(async ({ entry, list: current }) => ({
      ...current,
      videos: current.videos.map((each) => (each.id === entry.id ? { ...each, videoId: `yt-${each.id}` } : each)),
    }));
    await uploadOrMakePublic({
      list,
      listPath,
      limit,
      publicVideo: false,
      publishEntryImpl,
      readPipelineVersionImpl: () => 11,
      requireFileImpl: () => {},
      log: () => {},
    });
    return publishEntryImpl.mock.calls.map(([call]) => call);
  };

  test("uploads only what is missing, up to the limit", async () => {
    const calls = await run({ listPath: PARTS_PATH, list: listOf(["done", null, null, null]), limit: 2 });
    expect(calls.map((call) => call.entry.id)).toEqual(["part-1", "part-2"]);
    expect(calls.every((call) => call.publicVideo === false)).toBe(true);
  });

  test("writes the ids back into that list and leaves the site's copy alone", async () => {
    const listPath = path.join(makeTempDir(), "parts.json");
    const [call] = await run({ listPath, list: listOf([null]) });
    call.savePublishListImpl(listOf(["yt-part"]));
    expect(loadPublishList(listPath).videos[0].videoId).toBe("yt-part");
    expect(call.copyVideosManifestImpl()).toBeUndefined();
  });
});
