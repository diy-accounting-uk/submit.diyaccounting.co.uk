// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/lessonParts.test.js
//
// The chapters of a course video and the parts cut from it come from the same scenes, so a part
// starts where the full video's chapter starts.

import { describe, test, expect } from "vitest";
import { buildChapters, lessonParts } from "../../../scripts/lib/video/chapters.js";
import { buildTranscript, buildVtt, transcriptOfChapter, vttBetween } from "../../../scripts/lib/video/captions.js";
import { buildPartArgs } from "../../../scripts/lib/video/encode.js";

const scenes = [
  { id: "unit", chapter: "The unit" },
  { id: "bank-setup", chapter: "Lesson 1: Bank", lesson: "unit-1" },
  { id: "bank", chapter: "Lesson 1: Bank", lesson: "unit-1" },
  { id: "cash-setup", chapter: "Lesson 1: Bank", lesson: "unit-1" },
  { id: "cash", chapter: "Lesson 1: Bank", lesson: "unit-1" },
  { id: "ledger", chapter: "Lesson 2: Ledger", lesson: "unit-2" },
  { id: "end", chapter: "Practise" },
];
const step = (sceneId, startMs, offCamera = false) => ({ sceneId, startMs, offCamera });
const timeline = [
  step("unit", 5),
  step("bank-setup", 9000, true),
  step("bank", 9000),
  step("cash-setup", 20000, true),
  step("cash", 20000),
  step("ledger", 31000),
  step("end", 50000),
];

describe("the parts of a course video", () => {
  test("a lesson of several scenes is one chapter and one part, with the same start", () => {
    expect(buildChapters(timeline, scenes)).toEqual([
      { startMs: 0, label: "The unit" },
      { startMs: 9000, label: "Lesson 1: Bank" },
      { startMs: 31000, label: "Lesson 2: Ledger" },
      { startMs: 50000, label: "Practise" },
    ]);
    expect(lessonParts(timeline, scenes)).toEqual([
      { lesson: "unit-1", label: "Lesson 1: Bank", startMs: 9000, endMs: 31000 },
      { lesson: "unit-2", label: "Lesson 2: Ledger", startMs: 31000, endMs: 50000 },
    ]);
  });

  test("a lesson at the end of the video has no end mark", () => {
    expect(lessonParts(timeline.slice(0, -1), scenes).at(-1).endMs).toBeNull();
  });

  test("a lesson split by another scene is refused", () => {
    expect(() => lessonParts([step("bank", 0), step("ledger", 10), step("cash", 20)], scenes)).toThrow(/two places/);
  });

  test("a part's captions are timed from its own start, and its transcript is its own chapter", () => {
    const caption = (startMs, endMs, text) => ({ startMs, endMs, text, maxCharsPerLine: 12, maxLines: 2 });
    const vtt = buildVtt([
      caption(5, 2000, "Before"),
      caption(9500, 12000, "Money comes in"),
      caption(30000, 31400, "Last"),
      caption(31000, 33000, "After"),
    ]);
    expect(vttBetween(vtt, 9000, 31000)).toBe(
      "WEBVTT\n\n1\n00:00:00.500 --> 00:00:03.000\nMoney comes\nin\n\n2\n00:00:21.000 --> 00:00:22.000\nLast\n",
    );
    expect(vttBetween(vtt, 31000, null)).toBe("WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.000\nAfter\n");

    const section = (chapter, text) => ({ chapter, entries: [{ caption: text }] });
    const transcript = buildTranscript({
      title: "Unit",
      description: "A unit.",
      sceneRecords: [
        section("The unit", "Before"),
        section("Lesson 1: Bank", "Bank"),
        section("Lesson 1: Bank", "Cash"),
        section("Practise", "After"),
      ],
    });
    expect(transcriptOfChapter(transcript, "Lesson 1: Bank")).toBe("# Lesson 1: Bank\n\n- Caption: Bank\n- Caption: Cash\n");
    expect(() => transcriptOfChapter(transcript, "Lesson 9")).toThrow(/no section/);
  });

  test("a part is cut at its marks and keeps the narration when there is some", () => {
    const args = buildPartArgs({ videoPath: "in.mp4", outputPath: "out.mp4", startMs: 9000, endMs: 31000, fps: 30 }).join(" ");
    expect(args).toMatch(/^-y -ss 9\.000 -t 22\.000 -i in\.mp4 -map 0:v:0 -map 0:a:0\? /);
    expect(buildPartArgs({ videoPath: "in.mp4", outputPath: "out.mp4", startMs: 9000, endMs: null, fps: 30 })).not.toContain("-t");
  });
});
