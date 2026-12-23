// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/videoIds.test.js

import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { isVideoSourceFile } from "../../scripts/lib/video/videoSiteFiles.mjs";
import { AVAILABILITY, publishedVideo } from "../../scripts/build-mtd-calendar.mjs";

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const publish = JSON.parse(readFileSync(path.join(PUBLIC_DIR, "videos/publish.json"), "utf-8"));
const publishedIds = new Set(publish.videos.filter((video) => video.publish && video.videoId).map((video) => video.videoId));

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : filesUnder(full);
    return /\.(html|js|json|md)$/.test(entry.name) && !/\.bundle\.js$/.test(entry.name) ? [full] : [];
  });
}

describe("the videos the site links", () => {
  test("no file that a release alone publishes holds a video's YouTube id", () => {
    const files = [...filesUnder(PUBLIC_DIR), ...filesUnder("web/marketing"), ...filesUnder("plugins"), "i18n/cy.toml"];
    const holding = files
      .map((file) => path.relative(process.cwd(), path.resolve(file)))
      .filter((file) => !isVideoSourceFile(file))
      .filter((file) => {
        const text = readFileSync(file, "utf-8");
        return [...publishedIds].some((id) => text.includes(id));
      });
    expect(holding).toEqual([]);
  });

  test("every video that a page, the Welsh text, the marketing data or a plugin names by its address is published", () => {
    const published = new Set(publish.videos.filter((video) => video.publish && video.videoId).map((video) => video.id));
    const files = [...filesUnder(PUBLIC_DIR), ...filesUnder("web/marketing"), ...filesUnder("plugins"), "i18n/cy.toml"];
    const named = files.flatMap((file) =>
      [...readFileSync(file, "utf-8").matchAll(/(?:href="(?:\.\.\/)?|submit\.diyaccounting\.co\.uk\/)watch\/([a-z0-9-]+)/g)].map(
        ([, id]) => id,
      ),
    );
    expect(named.length).toBeGreaterThan(30);
    expect(named.filter((id) => !published.has(id))).toEqual([]);
  });

  test("each calendar row with a video names a published entry of publish.json", () => {
    for (const row of AVAILABILITY.filter((each) => each.videoEntry)) {
      expect(publishedIds.has(publishedVideo(row.videoEntry).videoId), row.filing).toBe(true);
    }
  });

  test("an entry that is not published, or has no YouTube id, stops the build", () => {
    const videos = [
      { id: "draft", publish: false, videoId: "abcdefghijk" },
      { id: "not-uploaded", publish: true, videoId: null },
    ];
    expect(() => publishedVideo("draft", { videos })).toThrow(/no published video draft/);
    expect(() => publishedVideo("not-uploaded", { videos })).toThrow(/no published video not-uploaded/);
    expect(() => publishedVideo("absent", { videos })).toThrow(/no published video absent/);
  });
});
