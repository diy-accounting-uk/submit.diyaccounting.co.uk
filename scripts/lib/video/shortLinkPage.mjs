// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/shortLinkPage.mjs
//
// The page that every /go/<video id> and every /watch/<video id> is served: one link for each video, by family. The two
// builders give the words, the links and the script; the script sends the reader on.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";
import { escapeHtml } from "../../page-markers.mjs";
import { GROUP_LABELS } from "../../../web/public/widgets/video-pages.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const PUBLISH_LIST_PATH = join(ROOT, "web", "public", "videos", "publish.json");

export function loadPublishList(path = PUBLISH_LIST_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Where the one page of a kind ("go" or "watch") is committed. */
export function shortLinkPagePath(kind) {
  return join(ROOT, "web", "public", kind, "index.html");
}

/** The videos of the publish list; two videos with one id stop the build. */
export function uniqueVideos(publishList) {
  const seen = new Set();
  for (const { id } of publishList.videos) {
    if (seen.has(id)) throw new Error(`videos/publish.json lists "${id}" twice`);
    seen.add(id);
  }
  return publishList.videos;
}

// The order the page lists the families in, as the site's menus do.
const GROUP_ORDER = ["vat", "companies-house", "itsa", "accounting", "account"];

/** A title as the list shows it: without the site's name, which every title ends with. */
export function shortLinkTitle(title) {
  return title.replace(/ \| DIY Accounting(?: Submit)?$/, "");
}

/** The links of the page, one section per family of videos. */
export function shortLinkSections(links) {
  const groups = [...new Set([...GROUP_ORDER, ...links.map((link) => link.group)])];
  return groups
    .map((group) => ({ group, heading: GROUP_LABELS[group] ?? "Other videos", links: links.filter((link) => link.group === group) }))
    .filter((section) => section.links.length > 0);
}

/**
 * @param {object} page
 * @param {"go"|"watch"} page.kind - the first part of the page's path, of its script's name and of its element ids
 * @param {string} page.heading
 * @param {string} page.subtitle
 * @param {{id: string, group: string, title: string, target: string}[]} page.links
 */
export async function renderShortLinkPage({ kind, heading, subtitle, links }) {
  const items = shortLinkSections(links)
    .map(
      (section) => `<section class="form-container go-links-group">
<h2>${escapeHtml(section.heading)}</h2>
<ul>
${section.links
  .map(
    (link) =>
      `<li><a data-${kind}-id="${escapeHtml(link.id)}" href="${escapeHtml(link.target)}">${escapeHtml(shortLinkTitle(link.title))}</a></li>`,
  )
  .join("\n")}
</ul>
</section>`,
    )
    .join("\n");
  const html = `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by scripts/build-${kind}-links.mjs from web/public/videos/publish.json: run npm run build:${kind}-links. -->
<html lang="en-GB">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(heading)} - DIY Accounting Submit</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, follow" />
<link rel="canonical" href="https://submit.diyaccounting.co.uk/videos.html" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/submit.css" />
<script type="module" src="/lib/${kind}-link.js"></script>
</head>
<body>
<a href="#mainContent" class="skip-link">Skip to main content</a>
<header>
<p class="chrome-fallback"><a href="/">DIY Accounting Submit</a></p>
<h1>${escapeHtml(heading)}</h1>
<p class="subtitle" id="${kind}Status">${escapeHtml(subtitle)}</p>
</header>
<main id="mainContent">
<div id="${kind}Links">
${items}
</div>
<p><a href="/videos.html">All the walkthrough videos</a></p>
</main>
<footer></footer>
<script src="/widgets/page-chrome.js"></script>
</body>
</html>
`;
  const path = shortLinkPagePath(kind);
  return prettier.format(html, { ...((await prettier.resolveConfig(path)) ?? {}), filepath: path });
}

export function writeShortLinkPage(kind, html) {
  const path = shortLinkPagePath(kind);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html);
  console.log(`Wrote ${path}`);
}
