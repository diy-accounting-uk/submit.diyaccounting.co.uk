// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/watchLinks.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import { renderWatchPage, watchLinks } from "../../../scripts/build-watch-links.mjs";
import { loadPublishList, shortLinkPagePath } from "../../../scripts/lib/video/shortLinkPage.mjs";
import { VIDEOS_PAGE, watchTargetOf, youTubeWatchUrl } from "../../../web/public/lib/watch-link.js";

const publishList = loadPublishList();
const committed = fs.readFileSync(shortLinkPagePath("watch"), "utf8");
const RECORDING = "https://www.youtube.com/watch?v=abcdefghijk";

function pageWith(links) {
  const anchors = Object.entries(links).map(([id, href]) => ({ dataset: { watchId: id }, href }));
  return { querySelectorAll: (selector) => (selector === "a[data-watch-id]" ? anchors : []) };
}

describe("the /watch/ page", () => {
  test("the committed page equals what the build script renders", async () => {
    expect(committed).toBe(await renderWatchPage());
  }, 30000);

  test("links each published video to its current recording", () => {
    const published = publishList.videos.filter((video) => video.publish && video.videoId);
    expect(published.length).toBeGreaterThan(50);
    const linked = [...committed.matchAll(/data-watch-id="([^"]+)"\s+href="https:\/\/www\.youtube\.com\/watch\?v=([^"]+)"/g)];
    expect(Object.fromEntries(linked.map(([, id, videoId]) => [id, videoId]))).toEqual(
      Object.fromEntries(published.map(({ id, videoId }) => [id, videoId])),
    );
  });

  test("leaves out a video that is not published or has no recording yet", () => {
    const video = { group: "vat", title: "A video" };
    expect(
      watchLinks({
        videos: [
          { ...video, id: "live", publish: true, videoId: "abcdefghijk" },
          { ...video, id: "held-back", publish: false, videoId: "bcdefghijkl" },
          { ...video, id: "no-recording", publish: true },
        ],
      }).map(({ id }) => id),
    ).toEqual(["live"]);
  });

  test("a recording's id that YouTube would not give, or a video listed twice, stops the build", () => {
    const video = { id: "tour", group: "account", title: "Tour", publish: true, videoId: "abcdefghijk" };
    expect(() => watchLinks({ videos: [{ ...video, videoId: "x&list=other" }] })).toThrow(/not a YouTube video id/);
    expect(() => watchLinks({ videos: [video, video] })).toThrow(/twice/);
  });

  test("is kept out of search results", () => {
    expect(committed).toContain('<meta name="robots" content="noindex, follow" />');
  });
});

describe("where a permanent address leads", () => {
  const doc = pageWith({ tour: RECORDING });

  test("to the video's recording, from the second that t names", () => {
    expect(watchTargetOf(doc, "/watch/tour", "")).toBe(RECORDING);
    expect(watchTargetOf(doc, "/watch/tour/", "?t=90")).toBe(`${RECORDING}&t=90`);
    expect(watchTargetOf(doc, "/watch/tour", "?utm_source=x&t=0")).toBe(`${RECORDING}&t=0`);
  });

  test.each(["?t=", "?t=-5", "?t=1m", "?t=90%26v%3Dother", "?t=1234567"])(
    "without a start for %s, which is no number of seconds",
    (search) => {
      expect(watchTargetOf(doc, "/watch/tour", search)).toBe(RECORDING);
    },
  );

  test("to the videos page for an id that the page does not list", () => {
    for (const path of ["/watch/unknown", "/watch/https-example-com", "/watch/abcdefghijk"]) {
      expect(watchTargetOf(doc, path, "?t=5"), path).toBe(VIDEOS_PAGE);
    }
  });

  test("nowhere when the address names no id", () => {
    for (const path of ["/watch/", "/watch/index.html", "/watch/Tour", "/watch//example.com", "/go/tour"]) {
      expect(watchTargetOf(doc, path, ""), path).toBe(null);
    }
  });

  test("never to another site, whatever a link holds", () => {
    for (const href of [
      "https://example.com/watch?v=abcdefghijk",
      "http://www.youtube.com/watch?v=abcdefghijk",
      "https://www.youtube.com.example.com/watch?v=abcdefghijk",
      "https://www.youtube.com/redirect?v=abcdefghijk",
      "javascript:alert(1)",
    ]) {
      expect(watchTargetOf(pageWith({ tour: href }), "/watch/tour", ""), href).toBe(VIDEOS_PAGE);
    }
    expect(youTubeWatchUrl("abcdefghijk")).toBe(RECORDING);
  });
});
