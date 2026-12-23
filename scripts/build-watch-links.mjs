#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Writes web/public/watch/index.html from web/public/videos/publish.json: one link per published video, from its id to
// its current recording on YouTube. YouTube gives each upload a new id, so a link to /watch/<id> stays right when a
// video is recorded again. The edge's page router and the local server answer every /watch/<id> with that page, and
// web/public/lib/watch-link.js sends the reader on. app/unit-tests/video/watchLinks.test.js fails when the committed
// page differs from the render.

// Usage: node scripts/build-watch-links.mjs   (npm run build:watch-links)

import { fileURLToPath } from "node:url";
import { loadPublishList, renderShortLinkPage, uniqueVideos, writeShortLinkPage } from "./lib/video/shortLinkPage.mjs";
import { youTubeWatchUrl } from "../web/public/lib/watch-link.js";

/** The permanent links, one per published video, in the order of the publish list. */
export function watchLinks(publishList) {
  return uniqueVideos(publishList)
    .filter((video) => video.publish && video.videoId)
    .map((video) => ({ id: video.id, group: video.group, title: video.title, target: youTubeWatchUrl(video.videoId) }));
}

export function renderWatchPage(publishList = loadPublishList()) {
  return renderShortLinkPage({
    kind: "watch",
    heading: "Watch a video",
    subtitle: "Choose a video to open it on YouTube.",
    links: watchLinks(publishList),
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeShortLinkPage("watch", await renderWatchPage());
