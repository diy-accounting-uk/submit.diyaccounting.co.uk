// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The /watch/<video id> page: a permanent address for each video, which opens the video's current recording on YouTube.
// An id that the page does not list leads to the videos page. Without the script the page shows the links to choose from.

import { shortLinkHrefOf, shortLinkIdOf } from "./video-short-link.js";

export const VIDEOS_PAGE = "/videos.html";
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const START_SECONDS = /^\d{1,6}$/;

/** The address of a recording on YouTube. */
export function youTubeWatchUrl(videoId) {
  if (!YOUTUBE_ID.test(videoId ?? "")) throw new Error(`"${videoId}" is not a YouTube video id`);
  return `https://www.youtube.com/watch?v=${videoId}`;
}

function isYouTubeWatchUrl(href) {
  const url = URL.canParse(href) ? new URL(href) : null;
  return url !== null && YOUTUBE_ID.test(url.searchParams.get("v") ?? "") && href === youTubeWatchUrl(url.searchParams.get("v"));
}

/**
 * Where the page sends the reader: the video's recording, from the second that the address's t names; the videos page
 * for an id that it does not list; null when the address names no id.
 */
export function watchTargetOf(doc, pathname, search) {
  if (!shortLinkIdOf("watch", pathname)) return null;
  const href = shortLinkHrefOf("watch", doc, pathname);
  if (!href || !isYouTubeWatchUrl(href)) return VIDEOS_PAGE;
  const start = new URLSearchParams(search).get("t") ?? "";
  return START_SECONDS.test(start) ? `${href}&t=${start}` : href;
}

if (typeof document !== "undefined" && typeof window !== "undefined" && document.getElementById("watchLinks")) {
  const target = watchTargetOf(document, window.location.pathname, window.location.search);
  if (target) window.location.replace(target);
}
