#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Writes web/public/go/index.html from web/public/videos/publish.json: one link per video, from its
// id to its landingPath (the home page when it has none; a page of the spreadsheets site or
// diya-gl.co.uk when the task starts there) tagged utm_source=youtube,
// utm_medium=video and utm_campaign=<the video's id>. The edge's page router and the local server
// answer every /go/<id> with that page, and web/public/lib/go-link.js sends the reader on to the
// link of the id. app/unit-tests/video/goLinks.test.js fails when the committed page differs from
// the render.

// Usage: node scripts/build-go-links.mjs   (npm run build:go-links)

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";
import { escapeHtml } from "./page-markers.mjs";
import { taggedLink, SUBMIT_ORIGIN } from "./lib/video/youtubeMetadata.js";
import { goPath } from "./lib/video/engagement.js";
import { GO_LINK_OTHER_HOSTS } from "../web/public/lib/go-link.js";
import { GROUP_LABELS } from "../web/public/widgets/video-pages.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PUBLISH_LIST_PATH = join(ROOT, "web", "public", "videos", "publish.json");
export const GO_PAGE_PATH = join(ROOT, "web", "public", "go", "index.html");

export function loadPublishList(path = PUBLISH_LIST_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/**
 * True when the landing path is an https address on one of the other sites a short link may lead to.
 *
 * @param {string} landingPath
 * @returns {boolean}
 */
export function isOtherSiteLanding(landingPath) {
  if (!landingPath.startsWith("https://")) return false;
  const url = new URL(landingPath);
  return GO_LINK_OTHER_HOSTS.includes(url.hostname) && url.port === "" && url.username === "" && url.password === "";
}

/**
 * Where a video's short link leads: its task page, with the video's campaign tag. A page on this
 * site is a relative link, so a ci deployment sends the reader to its own page; a page on another
 * site is the absolute address.
 *
 * @param {{id: string, landingPath?: string}} video
 * @returns {string}
 */
export function goTarget(video) {
  if (video.landingPath && isOtherSiteLanding(video.landingPath)) return taggedLink(video.landingPath, video.id);
  const tagged = new URL(taggedLink(`${SUBMIT_ORIGIN}${video.landingPath ?? "/"}`, video.id));
  return `${tagged.pathname}${tagged.search}`;
}

/** The short links, one per video, in the order of the publish list. */
export function goLinks(publishList) {
  const seen = new Set();
  return publishList.videos.map((video) => {
    if (seen.has(video.id)) throw new Error(`videos/publish.json lists "${video.id}" twice`);
    seen.add(video.id);
    if (video.landingPath !== undefined && !/^\/(?!\/)[^?#\s\\]*$/.test(video.landingPath) && !isOtherSiteLanding(video.landingPath)) {
      throw new Error(
        `${video.id}: landingPath "${video.landingPath}" is not a path on this site or an https page of ${GO_LINK_OTHER_HOSTS.join(" or ")}`,
      );
    }
    return { id: video.id, group: video.group, path: goPath(video.id), title: video.title, target: goTarget(video) };
  });
}

async function formatPage(html, path) {
  const config = (await prettier.resolveConfig(path)) ?? {};
  return prettier.format(html, { ...config, filepath: path });
}

// The order the page lists the families in, as the site's menus do.
const GROUP_ORDER = ["vat", "companies-house", "itsa", "accounting", "account"];

/** A title as the list shows it: without the site's name, which every title ends with. */
export function goLinkTitle(title) {
  return title.replace(/ \| DIY Accounting(?: Submit)?$/, "");
}

/** The links of the page, one section per family of videos. */
export function goLinkSections(links) {
  const groups = [...new Set([...GROUP_ORDER, ...links.map((link) => link.group)])];
  return groups
    .map((group) => ({ group, heading: GROUP_LABELS[group] ?? "Other videos", links: links.filter((link) => link.group === group) }))
    .filter((section) => section.links.length > 0);
}

export async function renderGoPage(publishList = loadPublishList()) {
  const items = goLinkSections(goLinks(publishList))
    .map(
      (section) => `<section class="form-container go-links-group">
<h2>${escapeHtml(section.heading)}</h2>
<ul>
${section.links
  .map(
    (link) =>
      `<li><a data-go-id="${escapeHtml(link.id)}" href="${escapeHtml(link.target)}">${escapeHtml(goLinkTitle(link.title))}</a></li>`,
  )
  .join("\n")}
</ul>
</section>`,
    )
    .join("\n");
  const html = `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by scripts/build-go-links.mjs from web/public/videos/publish.json: run npm run build:go-links. -->
<html lang="en-GB">
<head>
<meta charset="UTF-8" />
<title>The page for this video - DIY Accounting Submit</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, follow" />
<link rel="canonical" href="https://submit.diyaccounting.co.uk/videos.html" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/submit.css" />
<script type="module" src="/lib/go-link.js"></script>
</head>
<body>
<a href="#mainContent" class="skip-link">Skip to main content</a>
<header>
<p class="chrome-fallback"><a href="/">DIY Accounting Submit</a></p>
<h1>The page for this video</h1>
<p class="subtitle" id="goStatus">Choose the video you watched to open the page where you do the task.</p>
</header>
<main id="mainContent">
<div id="goLinks">
${items}
</div>
<p><a href="/videos.html">All the walkthrough videos</a></p>
</main>
<footer></footer>
<script src="/widgets/page-chrome.js"></script>
</body>
</html>
`;
  return formatPage(html, GO_PAGE_PATH);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(dirname(GO_PAGE_PATH), { recursive: true });
  writeFileSync(GO_PAGE_PATH, await renderGoPage());
  console.log(`Wrote ${GO_PAGE_PATH}`);
}
