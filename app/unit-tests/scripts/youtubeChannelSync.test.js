// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeChannelSync.test.js

import { describe, test, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import {
  PLAYLISTS,
  CHANNEL_DESCRIPTION,
  playlistMembers,
  planChannelSync,
  applyChannelSync,
  runChannelSync,
  youtubeApi,
} from "../../../scripts/youtube-upload.js";

describe("channel sync", () => {
  const list = {
    videos: [
      { id: "cs", group: "companies-house", publish: true, videoId: "CS" },
      { id: "acc", group: "companies-house", publish: true, videoId: "ACC" },
      { id: "draft", group: "companies-house", publish: true, videoId: null },
      { id: "vat", group: "vat", publish: true, videoId: "VAT" },
      { id: "mcp-hosted", group: "account", publish: true, videoId: "MCP" },
    ],
  };
  const playlists = [
    {
      key: "companies-house",
      title: "Companies House",
      description: "Filings: https://submit.diyaccounting.co.uk/",
      path: ["acc", "cs", "draft"],
    },
    { key: "mcp", title: "MCP", description: "", path: ["mcp-hosted", "vat"] },
  ];
  const taggedChannelLink = "https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=channel";
  const liveChannel = { id: "UC1", brandingSettings: { channel: { title: "DIY Accounting Submit", description: "" }, image: {} } };

  test("a playlist holds the published videos of its path, in the order of the path", () => {
    expect(playlistMembers({ list, playlists })).toEqual({ "companies-house": ["ACC", "CS"], "mcp": ["MCP", "VAT"] });
  });

  test("plans the tagged channel description, new playlists and their items", () => {
    const plan = planChannelSync({
      list,
      channelDescription: "Files with HMRC: https://submit.diyaccounting.co.uk/\n",
      playlists,
      liveChannel,
      livePlaylists: [],
      liveItemsByPlaylistId: {},
    });
    expect(plan).toEqual([
      { kind: "channel-description", live: "", declared: `Files with HMRC: ${taggedChannelLink}` },
      { kind: "insert-playlist", key: "companies-house", title: "Companies House", description: `Filings: ${taggedChannelLink}` },
      { kind: "insert-item", key: "companies-house", videoId: "ACC" },
      { kind: "insert-item", key: "companies-house", videoId: "CS" },
      { kind: "insert-playlist", key: "mcp", title: "MCP", description: "" },
      { kind: "insert-item", key: "mcp", videoId: "MCP" },
      { kind: "insert-item", key: "mcp", videoId: "VAT" },
    ]);
  });

  test("plans only the differences against live playlists: a description, an extra item, a missing item and an item out of order", () => {
    const plan = planChannelSync({
      list,
      channelDescription: null,
      playlists,
      liveChannel,
      livePlaylists: [
        { id: "PL1", snippet: { title: "Companies House", description: "old" } },
        { id: "PL2", snippet: { title: "MCP", description: "" } },
      ],
      liveItemsByPlaylistId: {
        PL1: [
          { id: "I1", snippet: { resourceId: { videoId: "CS" } } },
          { id: "I2", snippet: { resourceId: { videoId: "GONE" } } },
        ],
        PL2: [
          { id: "I3", snippet: { resourceId: { videoId: "VAT" } } },
          { id: "I4", snippet: { resourceId: { videoId: "MCP" } } },
        ],
      },
    });
    expect(plan).toEqual([
      {
        kind: "update-playlist",
        key: "companies-house",
        playlistId: "PL1",
        title: "Companies House",
        description: `Filings: ${taggedChannelLink}`,
      },
      { kind: "delete-item", key: "companies-house", playlistItemId: "I2", videoId: "GONE" },
      { kind: "insert-item", key: "companies-house", playlistId: "PL1", videoId: "ACC", position: 0 },
      { kind: "position-item", key: "mcp", playlistId: "PL2", playlistItemId: "I4", videoId: "MCP", position: 0 },
    ]);
  });

  test("plans nothing for a live playlist already in the order of its path", () => {
    const plan = planChannelSync({
      list,
      channelDescription: null,
      playlists: [playlists[1]],
      liveChannel,
      livePlaylists: [{ id: "PL2", snippet: { title: "MCP", description: "" } }],
      liveItemsByPlaylistId: {
        PL2: [
          { id: "I3", snippet: { position: 1, resourceId: { videoId: "VAT" } } },
          { id: "I4", snippet: { position: 0, resourceId: { videoId: "MCP" } } },
        ],
      },
    });
    expect(plan).toEqual([]);
  });

  test("with --apply moves an item to its position on the path", async () => {
    const api = fakeApi();
    await applyChannelSync({
      plan: [{ kind: "position-item", key: "mcp", playlistId: "PL2", playlistItemId: "I4", videoId: "MCP", position: 0 }],
      liveChannel,
      api,
      log: () => {},
    });
    expect(api.updatePlaylistItem).toHaveBeenCalledWith({
      id: "I4",
      snippet: { playlistId: "PL2", resourceId: { kind: "youtube#video", videoId: "MCP" }, position: 0 },
    });
  });

  function fakeApi(livePlaylists = []) {
    return {
      fetchChannel: vi.fn().mockResolvedValue(liveChannel),
      updateChannel: vi.fn().mockResolvedValue({}),
      listPlaylists: vi.fn().mockResolvedValue(livePlaylists),
      insertPlaylist: vi.fn().mockResolvedValue({ id: "NEWPL" }),
      updatePlaylist: vi.fn().mockResolvedValue({}),
      listPlaylistItems: vi.fn().mockResolvedValue([]),
      insertPlaylistItem: vi.fn().mockResolvedValue({}),
      updatePlaylistItem: vi.fn().mockResolvedValue({}),
      deletePlaylistItem: vi.fn().mockResolvedValue(null),
    };
  }
  const quiet = { log: () => {}, printPlan: () => {} };

  test("writes nothing without --apply", async () => {
    const api = fakeApi();
    const plan = await runChannelSync({ list, channelDescription: "Hello", playlists, api, apply: false, ...quiet });
    expect(plan.length).toBeGreaterThan(0);
    for (const write of [
      "updateChannel",
      "insertPlaylist",
      "updatePlaylist",
      "insertPlaylistItem",
      "updatePlaylistItem",
      "deletePlaylistItem",
    ]) {
      expect(api[write]).not.toHaveBeenCalled();
    }
  });

  test("with --apply keeps the live branding settings, creates each playlist and adds its items to the new id", async () => {
    const api = fakeApi();
    await runChannelSync({ list, channelDescription: "Hello", playlists: [playlists[0]], api, apply: true, ...quiet });
    expect(api.updateChannel).toHaveBeenCalledWith({
      id: "UC1",
      brandingSettings: { channel: { title: "DIY Accounting Submit", description: "Hello" }, image: {} },
    });
    expect(api.insertPlaylist).toHaveBeenCalledWith({
      snippet: { title: "Companies House", description: `Filings: ${taggedChannelLink}`, defaultLanguage: "en-GB" },
      status: { privacyStatus: "public" },
    });
    expect(api.insertPlaylistItem.mock.calls.map(([item]) => item.snippet)).toEqual([
      { playlistId: "NEWPL", resourceId: { kind: "youtube#video", videoId: "ACC" } },
      { playlistId: "NEWPL", resourceId: { kind: "youtube#video", videoId: "CS" } },
    ]);
  });

  test("reads the items of declared playlists only", async () => {
    const api = fakeApi([
      { id: "PL1", snippet: { title: "Companies House", description: "" } },
      { id: "OTHER", snippet: { title: "Someone else's list", description: "" } },
    ]);
    await runChannelSync({ list, channelDescription: null, playlists, api, apply: false, ...quiet });
    expect(api.listPlaylistItems.mock.calls).toEqual([["PL1"]]);
  });

  test("applies a delete and an update with the playlist ids the plan names", async () => {
    const api = fakeApi();
    await applyChannelSync({
      plan: [
        { kind: "update-playlist", key: "k", playlistId: "PL1", title: "T", description: "D" },
        { kind: "delete-item", key: "k", playlistItemId: "I2", videoId: "GONE" },
      ],
      liveChannel,
      api,
      log: () => {},
    });
    expect(api.updatePlaylist).toHaveBeenCalledWith({ id: "PL1", snippet: { title: "T", description: "D", defaultLanguage: "en-GB" } });
    expect(api.deletePlaylistItem).toHaveBeenCalledWith("I2");
  });

  test("the API client pages through a list and sends each write to its endpoint", async () => {
    const calls = [];
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push(`${init.method} ${url}`);
      if (url.includes("playlists?") && !url.includes("pageToken")) {
        return { ok: true, status: 200, json: async () => ({ items: [{ id: "A" }], nextPageToken: "N" }) };
      }
      if (url.includes("pageToken=N")) return { ok: true, status: 200, json: async () => ({ items: [{ id: "B" }] }) };
      if (init.method === "DELETE") return { ok: true, status: 204 };
      return { ok: true, status: 200, json: async () => ({ id: "X" }) };
    });
    const api = youtubeApi({ accessToken: "t", quotaProject: "p", fetchImpl });
    expect((await api.listPlaylists()).map((item) => item.id)).toEqual(["A", "B"]);
    await api.insertPlaylistItem({ snippet: {} });
    await api.deletePlaylistItem("I9");
    expect(calls).toEqual([
      "GET https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50",
      "GET https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50&pageToken=N",
      "POST https://www.googleapis.com/youtube/v3/playlistItems?part=snippet",
      "DELETE https://www.googleapis.com/youtube/v3/playlistItems?id=I9",
    ]);
    expect(fetchImpl.mock.calls[2][1].headers["x-goog-user-project"]).toBe("p");
  });

  test("youtube.toml declares the channel description and one playlist per family, each with videos", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    expect(CHANNEL_DESCRIPTION).toContain("https://submit.diyaccounting.co.uk/");
    expect(PLAYLISTS.map((playlist) => playlist.key)).toEqual([
      "companies-house",
      "vat",
      "accounting",
      "bookkeeping-course",
      "itsa",
      "mcp",
      "getting-started",
    ]);
    const members = playlistMembers({ list: real, playlists: PLAYLISTS });
    for (const playlist of PLAYLISTS) expect(members[playlist.key].length, playlist.key).toBeGreaterThan(0);
  });

  test("every video of publish.json is on a path, and every path names only videos of publish.json", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const ids = real.videos.map((video) => video.id);
    const onPaths = PLAYLISTS.flatMap((playlist) => playlist.path);
    expect(ids.filter((id) => !onPaths.includes(id))).toEqual([]);
    expect(onPaths.filter((id) => !ids.includes(id))).toEqual([]);
  });
});
