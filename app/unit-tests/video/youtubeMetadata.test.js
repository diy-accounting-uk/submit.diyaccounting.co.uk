// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  taggedLink,
  tagOwnSiteLinks,
  withLandingPath,
  withoutChapterLines,
  parseVttCues,
  chaptersFromVtt,
  storedChapters,
  chapterLinesOf,
} from "../../../scripts/lib/video/youtubeMetadata.js";
import { withStoredChapters } from "../../../scripts/youtube-chapters.mjs";

const fixture = (name) => readFileSync(new URL(`../fixtures/youtube/${name}`, import.meta.url), "utf8");
const VTT = fixture("confirmation-statement.vtt");
const { scenes } = JSON.parse(fixture("confirmation-statement.scenes.json"));

describe("campaign tags on links to our sites", () => {
  test("sets the YouTube source, medium and campaign, and drops every other utm parameter", () => {
    expect(taggedLink("https://submit.diyaccounting.co.uk/?utm_source=x&utm_term=y&lang=cy#top", "file-confirmation-statement")).toBe(
      "https://submit.diyaccounting.co.uk/?lang=cy&utm_source=youtube&utm_medium=video&utm_campaign=file-confirmation-statement#top",
    );
  });

  test("tags links to the three sites, keeps the sentence's punctuation and leaves other sites alone", () => {
    const text =
      "Try https://submit.diyaccounting.co.uk/. Spreadsheets at https://spreadsheets.diyaccounting.co.uk/zips/, " +
      "a book (https://diya-gl.co.uk/bst.html) and https://www.gov.uk/vat-returns.";
    expect(tagOwnSiteLinks(text, "v")).toBe(
      "Try https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=v. " +
        "Spreadsheets at https://spreadsheets.diyaccounting.co.uk/zips/?utm_source=youtube&utm_medium=video&utm_campaign=v, " +
        "a book (https://diya-gl.co.uk/bst.html?utm_source=youtube&utm_medium=video&utm_campaign=v) and https://www.gov.uk/vat-returns.",
    );
  });

  test("sends the first Submit link to the landing path and leaves the rest", () => {
    const text =
      "Go to https://spreadsheets.diyaccounting.co.uk/ or https://submit.diyaccounting.co.uk/?a=1, then https://submit.diyaccounting.co.uk/.";
    expect(withLandingPath(text, "/confirmation-statement.html")).toBe(
      "Go to https://spreadsheets.diyaccounting.co.uk/ or https://submit.diyaccounting.co.uk/confirmation-statement.html?a=1, then https://submit.diyaccounting.co.uk/.",
    );
  });

  test("removes typed chapter lines and the blank lines they leave", () => {
    expect(withoutChapterLines("About.\n\n00:00 Home\n01:02 Sign in\n1:02:03 Later\n")).toBe("About.");
  });
});

describe("chapters from a caption file", () => {
  test("reads each cue's times and joins its lines", () => {
    const cues = parseVttCues(VTT);
    expect(cues).toHaveLength(7);
    expect(cues[1]).toEqual({ startMs: 1200, endMs: 4000, text: "Sign in with the account you already use." });
    expect(cues[6]).toEqual({ startMs: 124000, endMs: 129000, text: "Companies House accepts the statement." });
  });

  test("gives each on-camera scene its first cue's time, merges chapters under ten seconds apart and starts at 00:00", () => {
    expect(chaptersFromVtt(VTT, scenes)).toEqual([
      { startMs: 0, label: "Resident Ltd" },
      { startMs: 17500, label: "Which company?" },
      { startMs: 41000, label: "The register" },
      { startMs: 82000, label: "Review the statement" },
    ]);
  });

  test("every chapter lasts ten seconds or more, the last one to the end of the captions", () => {
    const chapters = chaptersFromVtt(VTT, scenes);
    const ends = [...chapters.slice(1).map((chapter) => chapter.startMs), 129000];
    chapters.forEach((chapter, index) => expect(ends[index] - chapter.startMs).toBeGreaterThanOrEqual(10000));
  });

  test("makes the scenes of one lesson of a course video one chapter", () => {
    const scene = (id, chapter, lesson) => ({ id, chapter, ...(lesson ? { lesson } : {}), steps: [{ action: "caption", text: id }] });
    const lessonScenes = [
      scene("unit", "The unit"),
      scene("bank", "Lesson 1", "unit-1"),
      scene("cash", "Lesson 1", "unit-1"),
      scene("ledger", "Lesson 2", "unit-2"),
    ];
    const vtt = `WEBVTT\n\n${["unit", "bank", "cash", "ledger"]
      .map((text, i) => `${i + 1}\n00:0${i}:00.000 --> 00:0${i}:30.000\n${text}\n`)
      .join("\n")}`;
    expect(chaptersFromVtt(vtt, lessonScenes)).toEqual([
      { startMs: 0, label: "The unit" },
      { startMs: 60000, label: "Lesson 1" },
      { startMs: 180000, label: "Lesson 2" },
    ]);
  });

  test("gives no chapters when fewer than three remain", () => {
    expect(chaptersFromVtt(VTT, scenes.slice(0, 4))).toEqual([]);
  });

  test("stores seconds and writes the description lines", () => {
    const stored = storedChapters(chaptersFromVtt(VTT, scenes));
    expect(stored[1]).toEqual({ startSeconds: 17, label: "Which company?" });
    expect(chapterLinesOf(stored)).toBe("00:00 Resident Ltd\n00:17 Which company?\n00:41 The register\n01:22 Review the statement");
  });
});

describe("storing chapters in the publish list", () => {
  const list = {
    videos: [
      { id: "file-confirmation-statement", captionFile: "target/cs.vtt", title: "t" },
      { id: "no-recording", captionFile: "target/absent.vtt", title: "t" },
      { id: "no-script", captionFile: "target/cs.vtt", title: "t" },
    ],
  };
  const readCaptionFile = (file) => (file === "target/cs.vtt" ? VTT : null);
  const readSceneScript = (id) => (id === "file-confirmation-statement" ? { scenes } : null);

  test("stores chapters where the caption file and the scene script are present, and keeps the rest", () => {
    const result = withStoredChapters({ list, readCaptionFile, readSceneScript });
    expect(result.changed).toEqual(["file-confirmation-statement"]);
    expect(result.list.videos[0].chapters).toHaveLength(4);
    expect(result.list.videos[1]).toBe(list.videos[1]);
    expect(result.list.videos[2]).toBe(list.videos[2]);
    expect(result.skipped.map((skip) => skip.id)).toEqual(["no-recording", "no-script"]);
  });

  test("changes nothing when the stored chapters already match", () => {
    const once = withStoredChapters({ list, readCaptionFile, readSceneScript }).list;
    expect(withStoredChapters({ list: once, readCaptionFile, readSceneScript }).changed).toEqual([]);
  });
});
