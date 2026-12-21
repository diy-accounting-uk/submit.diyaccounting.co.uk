// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/buildVideoThumbnails.test.js

import fs from "node:fs";
import { describe, expect, test } from "vitest";
import {
  MAX_BYTES,
  POSTER_MAX_BYTES,
  posterFileOf,
  MAX_WORDS,
  brandOf,
  contactSheetHtml,
  frameOf,
  parseArgs,
  thumbnailFor,
  thumbnailHtml,
  videosToBuild,
  wordsFromTitle,
} from "../../../scripts/build-video-thumbnails.mjs";

const manifest = JSON.parse(fs.readFileSync("web/public/videos/publish.json", "utf8"));
const map = JSON.parse(fs.readFileSync("web/marketing/thumbnails.json", "utf8"));
const published = manifest.videos.filter((video) => video.videoId);

describe("the thumbnail words", () => {
  test("a video with no words in the map takes its title's first clause, at most five words", () => {
    expect(wordsFromTitle("View your VAT obligations online, Making Tax Digital for VAT | DIY Accounting Submit")).toBe(
      "View your VAT obligations online",
    );
    expect(wordsFromTitle("Send an MTD Income Tax quarterly update to HMRC, 2026-27 (sandbox)")).toBe("Send an MTD Income Tax");
    expect(wordsFromTitle("Bookkeeping spreadsheet in Excel: sales, purchases and profit | DIY Accounting")).toBe(
      "Bookkeeping spreadsheet in Excel",
    );
  });

  test("the words in the map win over the title, and the image goes under the thumbnails folder", () => {
    const video = { id: "new-video", title: "A long title for a video that has no words yet | DIY Accounting Submit" };
    expect(thumbnailFor(video, { thumbnails: {} })).toEqual({
      words: "A long title for a",
      image: "web/marketing/images/thumbnails/new-video.jpg",
    });
    expect(thumbnailFor(video, { thumbnails: { "new-video": { words: "Short words", image: "x.jpg" } } })).toEqual({
      words: "Short words",
      image: "x.jpg",
    });
  });

  test("words longer than five are refused", () => {
    expect(() => thumbnailFor({ id: "v", title: "t" }, { thumbnails: { v: { words: "one two three four five six" } } })).toThrow(
      /more than 5 words/,
    );
  });

  test("the line under the words names the product from the end of the title", () => {
    expect(brandOf("Payroll spreadsheet in Excel: employees, payslips and PAYE | DIY Accounting")).toBe("DIY Accounting");
    expect(brandOf("Send an MTD Income Tax quarterly update to HMRC, 2026-27 (sandbox)")).toBe("DIY Accounting Submit");
  });
});

describe("the site's posters", () => {
  test("every published video has a 640x360 poster under web/public/videos/posters, small enough to load before play", () => {
    for (const video of published) {
      const file = posterFileOf(video);
      expect(file, video.id).toMatch(new RegExp(`web/public/videos/posters/${video.id}\\.jpg$`));
      const bytes = fs.readFileSync(file);
      expect(bytes.length, video.id).toBeLessThan(POSTER_MAX_BYTES);
      const sof = bytes.indexOf(Buffer.from([0xff, 0xc0]));
      expect(sof, video.id).toBeGreaterThan(0);
      expect([bytes.readUInt16BE(sof + 7), bytes.readUInt16BE(sof + 5)], video.id).toEqual([640, 360]);
    }
  });
});

describe("the thumbnail map", () => {
  test("every published video has words of at most five and a 1280x720 image under 2 MB", () => {
    for (const video of published) {
      const entry = map.thumbnails[video.id];
      expect(entry, video.id).toBeDefined();
      expect(entry.words.split(/\s+/).length, video.id).toBeLessThanOrEqual(MAX_WORDS);
      expect(entry.image, video.id).toBe(`web/marketing/images/thumbnails/${video.id}.jpg`);
      const bytes = fs.readFileSync(entry.image);
      expect(bytes.length, video.id).toBeLessThan(MAX_BYTES);
      // A baseline JPEG's SOF0 marker carries the height then the width.
      const sof = bytes.indexOf(Buffer.from([0xff, 0xc0]));
      expect(sof, video.id).toBeGreaterThan(0);
      expect([bytes.readUInt16BE(sof + 7), bytes.readUInt16BE(sof + 5)], video.id).toEqual([1280, 720]);
    }
  });

  test("the words say records, never books", () => {
    for (const { words } of Object.values(map.thumbnails)) expect(words).not.toMatch(/\bbooks\b/i);
  });
});

describe("the thumbnail page", () => {
  test("the frame is the last walkthrough image, where the task ends", () => {
    expect(frameOf({ walkthrough: [{ full: "a.webp" }, { headline: "no image" }, { full: "b.webp" }, { headline: "text" }] })).toBe(
      "b.webp",
    );
    expect(frameOf({ walkthrough: [] })).toBeNull();
    expect(frameOf({})).toBeNull();
  });

  test("the page sets the words beside the frame, or across the whole width with no frame, and escapes them", () => {
    const withFrame = thumbnailHtml({
      words: "Sales & profit",
      brand: "DIY Accounting",
      frameUrl: "file:///f.webp",
      fontUrl: "file:///font.woff2",
    });
    expect(withFrame).toContain('<p class="words">Sales &amp; profit</p>');
    expect(withFrame).toContain('<img src="file:///f.webp" alt="" />');
    expect(withFrame).toContain("width: 600px");
    const withoutFrame = thumbnailHtml({
      words: "Submit in ChatGPT",
      brand: "DIY Accounting Submit",
      frameUrl: null,
      fontUrl: "file:///font.woff2",
    });
    expect(withoutFrame).not.toContain("<img");
    expect(withoutFrame).toContain("width: 1280px");
  });

  test("a frame sits top centre unless its map entry places it left top, and no other place is taken", () => {
    const html = (framePosition) =>
      thumbnailHtml({ words: "W", brand: "B", frameUrl: "file:///f.webp", fontUrl: "file:///font.woff2", framePosition });
    expect(html(undefined)).toContain("object-position: top center;");
    expect(html("left top")).toContain("object-position: left top;");
    const video = { id: "v", title: "A video" };
    expect(thumbnailFor(video, { thumbnails: { v: { words: "W", image: "x.jpg", framePosition: "left top" } } })).toEqual({
      words: "W",
      image: "x.jpg",
      framePosition: "left top",
    });
    expect(() => thumbnailFor(video, { thumbnails: { v: { words: "W", framePosition: "right; color: red" } } })).toThrow(/framePosition/);
  });

  test("the contact sheet shows each thumbnail at 320 pixels wide", () => {
    const html = contactSheetHtml(["file:///a.jpg", "file:///b.jpg"]);
    expect(html.match(/<img [^>]*width="320" height="180"/g)).toHaveLength(2);
  });
});

describe("the videos to build", () => {
  test("every published video, or only the ones named, and a named video must be published", () => {
    expect(videosToBuild(manifest, [])).toHaveLength(published.length);
    expect(videosToBuild(manifest, ["submit-return"]).map((video) => video.id)).toEqual(["submit-return"]);
    expect(() => videosToBuild(manifest, ["no-such-video"])).toThrow(/not a published video/);
  });

  test("reads --id more than once and --contact-sheet", () => {
    expect(parseArgs(["--id", "a", "--id", "b", "--contact-sheet", "out.jpg"])).toEqual({
      ids: ["a", "b"],
      contactSheet: "out.jpg",
      postersOnly: false,
    });
    expect(parseArgs(["--posters"])).toEqual({ ids: [], contactSheet: undefined, postersOnly: true });
    expect(() => parseArgs(["--id"])).toThrow(/needs a value/);
    expect(() => parseArgs(["--size"])).toThrow(/Unknown option/);
  });
});
