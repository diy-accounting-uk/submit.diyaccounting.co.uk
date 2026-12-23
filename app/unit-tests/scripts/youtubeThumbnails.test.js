// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeThumbnails.test.js

import { describe, test, expect, vi } from "vitest";
import { buildThumbnailRequest, selectThumbnails, runThumbnailSync } from "../../../scripts/youtube-upload.js";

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
