// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/paths.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import { loadNextOnPath, loadPlaylists, nextOnPath, playlistsOf, screenTitle } from "../../../scripts/lib/video/paths.js";

const publishList = JSON.parse(fs.readFileSync("videos/publish.json", "utf8"));

describe("the paths of youtube.toml", () => {
  const playlists = loadPlaylists();

  test("list every video of publish.json, and only those", () => {
    const ids = publishList.videos.map((video) => video.id);
    const onPaths = playlists.flatMap((playlist) => playlist.path);
    expect(ids.filter((id) => !onPaths.includes(id))).toEqual([]);
    expect(onPaths.filter((id) => !ids.includes(id))).toEqual([]);
  });

  test("put a Short before the full video of the same filing, so the Short's next video is the full one", () => {
    expect(loadNextOnPath("short-file-micro-entity-accounts").next.id).toBe("file-micro-entity-accounts");
    expect(loadNextOnPath("short-file-small-company-accounts").next.id).toBe("file-small-company-accounts");
    expect(loadNextOnPath("short-submit-return").next.id).toBe("submit-return");
  });

  test("start the VAT path with the HMRC authorisation that every VAT filing needs first", () => {
    expect(playlists.find((playlist) => playlist.key === "vat").path[0]).toBe("hmrc-authorise");
  });
});

describe("playlistsOf", () => {
  test("refuses a playlist with no path, an empty path or a video listed twice", () => {
    expect(() => playlistsOf({ playlists: [{ key: "a", title: "A" }] })).toThrow(/needs a path/);
    expect(() => playlistsOf({ playlists: [{ key: "a", title: "A", path: [] }] })).toThrow(/needs a path/);
    expect(() => playlistsOf({ playlists: [{ key: "a", title: "A", path: ["x", "x"] }] })).toThrow(/twice/);
    expect(() => playlistsOf({ playlists: [{ title: "A", path: ["x"] }] })).toThrow(/key and a title/);
  });
});

describe("nextOnPath", () => {
  const playlists = [
    { key: "one", title: "One", path: ["a", "b", "c"] },
    { key: "two", title: "Two", path: ["c", "d"] },
  ];
  const list = {
    videos: [
      { id: "a", title: "Do A | DIY Accounting Submit" },
      { id: "b", title: "Do B, 2026-27 | DIY Accounting Submit" },
      { id: "c", title: "Do C (sandbox) | DIY Accounting Submit" },
      { id: "d", title: "Do D" },
    ],
  };

  test("names the video after this one on its first path, by its title on screen", () => {
    expect(nextOnPath(playlists, list, "a")).toEqual({ playlist: { key: "one", title: "One" }, next: { id: "b", title: "Do B" } });
    expect(nextOnPath(playlists, list, "c").playlist.key).toBe("one");
  });

  test("leads the last video of a path back to the first", () => {
    expect(nextOnPath(playlists, list, "c").next).toEqual({ id: "a", title: "Do A" });
  });

  test("answers null for a video on no path, and refuses a path that names a video publish.json lacks", () => {
    expect(nextOnPath(playlists, list, "z")).toBe(null);
    expect(() => nextOnPath([{ key: "x", title: "X", path: ["a", "gone"] }], list, "a")).toThrow(/not in videos\/publish.json/);
  });
});

describe("screenTitle", () => {
  test("keeps the part before the site name, without a closing note or tax year", () => {
    expect(screenTitle("File micro-entity accounts online, Companies House, 2026-27 | DIY Accounting Submit")).toBe(
      "File micro-entity accounts online, Companies House",
    );
    expect(screenTitle("Claim a sole trade loss, carried sideways and back, MTD Income Tax (sandbox) | DIY Accounting Submit")).toBe(
      "Claim a sole trade loss, carried sideways and back, MTD Income Tax",
    );
    expect(screenTitle("A tour of the site")).toBe("A tour of the site");
  });
});

describe("the real paths", () => {
  test("the plugin's review recording is on the assistant path, so the last VAT video names a VAT video next", () => {
    const playlists = loadPlaylists();
    expect(playlists.find((playlist) => playlist.key === "vat").path).not.toContain("chatgpt-plugin-review-test-cases");
    expect(playlists.find((playlist) => playlist.key === "mcp").path).toContain("chatgpt-plugin-review-test-cases");
    const next = loadNextOnPath("view-penalties");
    expect(next.playlist.key).toBe("vat");
    expect(playlists.find((playlist) => playlist.key === "vat").path).toContain(next.next.id);
  });
});
