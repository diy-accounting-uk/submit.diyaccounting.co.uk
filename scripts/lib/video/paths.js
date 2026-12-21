// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/paths.js
//
// The paths through the videos: each playlist of infra/google/gcp/youtube.toml lists its videos in
// the order a person does the tasks. This is the one source of that order. The channel sync orders
// the live playlists by it, and the recorder reads it for the "Next:" line and the end card.
// Pure apart from loadPlaylists and loadNextOnPath, which read the files.

import fs from "fs";
import TOML from "@iarna/toml";

export const YOUTUBE_CONFIG_PATH = "infra/google/gcp/youtube.toml";
export const PUBLISH_LIST_PATH = "videos/publish.json";

/**
 * The playlists of youtube.toml's parsed content, each with its path of publish.json ids.
 *
 * @param {object} parsed - the parsed TOML
 * @returns {Array<{key: string, title: string, description: string, path: string[]}>}
 */
export function playlistsOf(parsed) {
  return (parsed.playlists ?? []).map((playlist) => {
    if (!playlist.key || !playlist.title) throw new Error("youtube.toml: each [[playlists]] needs a key and a title");
    const { path } = playlist;
    if (!Array.isArray(path) || path.length === 0 || !path.every((id) => typeof id === "string" && id.length > 0)) {
      throw new Error(`youtube.toml: playlist "${playlist.key}" needs a path, the ids of its videos in the order a person does the tasks`);
    }
    if (new Set(path).size !== path.length) throw new Error(`youtube.toml: playlist "${playlist.key}" lists a video twice`);
    return { key: playlist.key, title: playlist.title, description: playlist.description ?? "", path };
  });
}

export function loadPlaylists(filePath = YOUTUBE_CONFIG_PATH) {
  return playlistsOf(TOML.parse(fs.readFileSync(filePath, "utf8")));
}

/**
 * A title as a line on screen: the part before " | ", without a closing "(sandbox)"-style note
 * or a tax year, which the video itself shows.
 */
export function screenTitle(title) {
  return title
    .split(" | ")[0]
    .replace(/\s*\((?:sandbox|preview|test service)\)$/, "")
    .replace(/,\s*\d{4}-\d{2}$/, "")
    .trim();
}

/**
 * Where a video's path goes next: its first playlist that lists it, and the video after it there.
 * The last video of a path leads back to the path's first, so every video names a next one.
 *
 * @param {Array<{key: string, title: string, path: string[]}>} playlists
 * @param {{videos: Array<{id: string, title: string}>}} publishList
 * @param {string} videoId
 * @returns {{playlist: {key: string, title: string}, next: {id: string, title: string}} | null}
 *   null when no path lists the video
 */
export function nextOnPath(playlists, publishList, videoId) {
  const playlist = playlists.find((candidate) => candidate.path.includes(videoId));
  if (!playlist) return null;
  const at = playlist.path.indexOf(videoId);
  const nextId = playlist.path[(at + 1) % playlist.path.length];
  const entry = publishList.videos.find((video) => video.id === nextId);
  if (!entry) throw new Error(`youtube.toml: playlist "${playlist.key}" names "${nextId}", which is not in videos/publish.json`);
  return { playlist: { key: playlist.key, title: playlist.title }, next: { id: nextId, title: screenTitle(entry.title) } };
}

/** The video's place on its path, read from youtube.toml and videos/publish.json. */
export function loadNextOnPath(videoId, { configPath = YOUTUBE_CONFIG_PATH, publishListPath = PUBLISH_LIST_PATH } = {}) {
  return nextOnPath(loadPlaylists(configPath), JSON.parse(fs.readFileSync(publishListPath, "utf8")), videoId);
}
