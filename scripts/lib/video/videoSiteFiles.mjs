// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/videoSiteFiles.mjs
//
// The closed list of the files that a change of videos reaches on the site, as paths under the web root.
// scripts/publish-videos.mjs uploads these files and no other.

import { extname, posix } from "node:path";

export const VIDEO_LIST_FILE = "videos/publish.json";
// A release gives the list the same life (PublishStack.java).
export const VIDEO_LIST_CACHE_CONTROL = "max-age=300";

export const VIDEO_PAGES = [
  "videos.html",
  "videos-account.html",
  "videos-accounting.html",
  "videos-ch.html",
  "videos-hmrc-itsa.html",
  "videos-hmrc-vat.html",
];
export const SHORT_LINK_PAGES = ["go/index.html", "watch/index.html"];
export const VIDEO_FILES_DIRECTORY = "videos/";

/** Every page of the list: the videos pages with their Welsh pages, and the pages that lead from a video's address. */
export const VIDEO_SITE_PAGES = [...VIDEO_PAGES, ...VIDEO_PAGES.map((page) => `cy/${page}`), ...SHORT_LINK_PAGES];

const CONTENT_TYPES = {
  ".html": "text/html",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".webp": "image/webp",
};

/** Whether a path under the web root is on the closed list. */
export function isVideoSiteFile(path) {
  if (posix.normalize(path) !== path || path.startsWith("/") || path.startsWith("..")) return false;
  if (VIDEO_SITE_PAGES.includes(path)) return true;
  return path.startsWith(VIDEO_FILES_DIRECTORY) && extname(path) !== ".html" && extname(path) in CONTENT_TYPES;
}

const WEB_ROOT = "web/public/";

/** Whether a path from the repository's root is a file of the videos: one of the closed list, or a video's own source. */
export function isVideoSourceFile(path) {
  return path.startsWith("videos/") || (path.startsWith(WEB_ROOT) && isVideoSiteFile(path.slice(WEB_ROOT.length)));
}

/** The content type of a file on the list; any other file is refused. */
export function contentTypeOf(path) {
  if (!isVideoSiteFile(path)) throw new Error(`${path} is not on the list of video files (scripts/lib/video/videoSiteFiles.mjs)`);
  return CONTENT_TYPES[extname(path)];
}
