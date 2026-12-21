#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/build-video-thumbnails.mjs
//
// Builds the YouTube thumbnail of each published video: a 1280x720 JPG with the video's words in
// large type on the site's brand blue beside a frame of its walkthrough. The words come from
// web/marketing/thumbnails.json; a video that has none there takes them from its title, and the
// map records the words and the image path it gets. scripts/youtube-upload.js --sync-thumbnails
// sends the images. Each thumbnail also gives the site's poster of the video: a small copy under
// web/public/videos/posters/ that a page's video facade shows, so the page asks nothing of YouTube
// before the reader presses play. --posters writes the posters from the committed thumbnails alone.
//
// Usage: node scripts/build-video-thumbnails.mjs [--id <video id>]... [--contact-sheet <path>] [--posters]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { videoPosterSrc, VIDEO_POSTER_WIDTH, VIDEO_POSTER_HEIGHT } from "../web/public/widgets/video-walkthrough.js";

export const THUMBNAIL_MAP_PATH = path.resolve("web/marketing/thumbnails.json");
export const THUMBNAIL_DIR = "web/marketing/images/thumbnails";
export const MANIFEST_PATH = path.resolve("web/public/videos/publish.json");
export const SITE_ROOT = path.resolve("web/public");
export const WIDTH = 1280;
export const HEIGHT = 720;
export const MAX_WORDS = 5;
// The width of the panel that holds the words, when the thumbnail also shows a frame of the page.
export const THUMBNAIL_PANEL_WIDTH = 600;
export const MAX_BYTES = 2 * 1024 * 1024;
export const CONTACT_SHEET_COUNT = 12;
export const POSTER_MAX_BYTES = 64 * 1024;
const POSTER_QUALITY = 72;

// The site's own tokens (web/public/css/tokens.css), so a thumbnail looks like the pages it leads to.
const BRAND = "#2c5aa0";
const BRAND_TINT = "#e8f0fa";
const CANVAS = "#f6f7f9";
const ON_BRAND = "#ffffff";

export function parseArgs(argv) {
  const options = { ids: [], contactSheet: undefined, postersOnly: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    if (arg === "--posters") {
      options.postersOnly = true;
    } else if (arg === "--id" || arg === "--contact-sheet") {
      if (!value || value.startsWith("--")) throw new Error(`${arg} needs a value`);
      if (arg === "--id") options.ids.push(value);
      else options.contactSheet = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

/** The words of a video that has none in the map: its title's first clause, at most MAX_WORDS words. */
export function wordsFromTitle(title) {
  const firstClause = title.split(" | ")[0].split(/[,:]/)[0];
  const words = firstClause
    .replace(/\s*\((sandbox|preview|test service)\)\s*$/i, "")
    .trim()
    .split(/\s+/);
  return words.slice(0, MAX_WORDS).join(" ");
}

/** The product the video shows, from the end of its title, for the line under the words. */
export function brandOf(title) {
  const parts = title.split(" | ");
  return parts.length > 1 ? parts[parts.length - 1].trim() : "DIY Accounting Submit";
}

// Where the frame sits in its panel. A frame wider than the panel is cut at both sides by default; a
// page whose text starts at its left edge is placed "left top", so its words are cut on the right.
export const FRAME_POSITIONS = ["top center", "left top"];

/** The map entry of a video: the words given for it, or its title's, its image path and, when given, its frame's position. */
export function thumbnailFor(video, map) {
  const given = map.thumbnails[video.id];
  const words = given?.words ?? wordsFromTitle(video.title);
  if (words.split(/\s+/).length > MAX_WORDS) throw new Error(`${video.id}: "${words}" has more than ${MAX_WORDS} words`);
  if (given?.framePosition !== undefined && !FRAME_POSITIONS.includes(given.framePosition)) {
    throw new Error(`${video.id}: framePosition "${given.framePosition}" is not one of ${FRAME_POSITIONS.join(", ")}`);
  }
  const entry = { words, image: given?.image ?? `${THUMBNAIL_DIR}/${video.id}.jpg` };
  return given?.framePosition ? { ...entry, framePosition: given.framePosition } : entry;
}

/** The walkthrough frame a thumbnail shows: the last one with an image, which is where the task ends. */
export function frameOf(video) {
  const framed = (video.walkthrough ?? []).filter((scene) => scene.full);
  return framed.length > 0 ? framed[framed.length - 1].full : null;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
}

/** The page a thumbnail is drawn from. A video with no frame gets the words across the whole width. */
export function thumbnailHtml({ words, brand, frameUrl, fontUrl, framePosition = FRAME_POSITIONS[0] }) {
  const panelWidth = frameUrl ? THUMBNAIL_PANEL_WIDTH : WIDTH;
  const frame = frameUrl ? `<div class="frame"><img src="${escapeHtml(frameUrl)}" alt="" /></div>` : "";
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8" />
<style>
@font-face { font-family: "Atkinson Hyperlegible"; font-weight: 700; src: url("${escapeHtml(fontUrl)}") format("woff2"); }
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: ${CANVAS}; }
.panel { position: absolute; inset: 0 auto 0 0; width: ${panelWidth}px; box-sizing: border-box; padding: 56px 52px;
  background: ${BRAND}; color: ${ON_BRAND}; display: flex; flex-direction: column; justify-content: center;
  font-family: "Atkinson Hyperlegible", Arial, sans-serif; }
.words { margin: 0; font-weight: 700; font-size: 104px; line-height: 1.05; overflow-wrap: normal; }
.brand { position: absolute; left: 52px; bottom: 44px; margin: 0; font-size: 34px; font-weight: 700; color: ${BRAND_TINT}; }
.frame { position: absolute; inset: 0 0 0 ${panelWidth}px; overflow: hidden; border-left: 10px solid ${BRAND_TINT}; }
.frame img { width: 100%; height: 100%; object-fit: cover; object-position: ${framePosition}; }
</style></head>
<body><div class="panel"><p class="words">${escapeHtml(words)}</p><p class="brand">${escapeHtml(brand)}</p></div>${frame}</body></html>`;
}

// The largest type at which the words fit the panel without breaking a word, from 104px down.
async function fitWords(page) {
  await page.evaluate(() => {
    const words = document.querySelector(".words");
    const panel = document.querySelector(".panel");
    const room = panel.clientHeight - 2 * 56 - 80;
    for (let size = 104; size >= 56; size -= 4) {
      words.style.fontSize = `${size}px`;
      if (words.scrollWidth <= words.clientWidth && words.scrollHeight <= room) return;
    }
  });
}

/** The site's poster of a video, under web/public. */
export function posterFileOf(video) {
  return path.join(SITE_ROOT, videoPosterSrc(video.id));
}

/** The page a poster is drawn from: the thumbnail at the poster's size. */
export function posterHtml(thumbnailUrl) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8" /><style>
html, body { margin: 0; width: ${VIDEO_POSTER_WIDTH}px; height: ${VIDEO_POSTER_HEIGHT}px; overflow: hidden; }
img { display: block; width: 100%; height: 100%; }
</style></head><body><img src="${escapeHtml(thumbnailUrl)}" alt="" /></body></html>`;
}

async function renderPoster(browser, video, thumbnailFile) {
  const outFile = posterFileOf(video);
  await renderPage(browser, posterHtml(pathToFileURL(thumbnailFile).href), outFile, {
    width: VIDEO_POSTER_WIDTH,
    height: VIDEO_POSTER_HEIGHT,
    quality: POSTER_QUALITY,
  });
  const bytes = fs.statSync(outFile).size;
  if (bytes > POSTER_MAX_BYTES) throw new Error(`${video.id}: ${outFile} is ${bytes} bytes, over ${POSTER_MAX_BYTES}`);
  return bytes;
}

async function renderPage(browser, html, outFile, { width = WIDTH, height = HEIGHT, quality = 88 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const htmlFile = path.resolve("target/thumbnails", `${path.basename(outFile)}.html`);
  fs.mkdirSync(path.dirname(htmlFile), { recursive: true });
  fs.writeFileSync(htmlFile, html);
  await page.goto(pathToFileURL(htmlFile).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  if (await page.locator(".words").count()) await fitWords(page);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await page.screenshot({ path: outFile, type: "jpeg", quality });
  await page.close();
}

export function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function writeMap(map, file = THUMBNAIL_MAP_PATH) {
  const sorted = { thumbnails: map.thumbnails };
  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** The videos to build: every one with a YouTube id, or the ones named. A named id must be one of them. */
export function videosToBuild(manifest, ids) {
  const published = manifest.videos.filter((video) => video.videoId);
  for (const id of ids) {
    if (!published.some((video) => video.id === id)) throw new Error(`${id} is not a published video in ${MANIFEST_PATH}`);
  }
  return ids.length > 0 ? published.filter((video) => ids.includes(video.id)) : published;
}

/** The contact sheet's page: CONTACT_SHEET_COUNT thumbnails at 320 pixels wide, the size they must read at. */
export function contactSheetHtml(imageUrls) {
  const cells = imageUrls.map((url) => `<img src="${escapeHtml(url)}" width="320" height="180" alt="" />`).join("");
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8" /><style>
html, body { margin: 0; background: #ffffff; }
body { display: grid; grid-template-columns: repeat(4, 320px); gap: 16px; padding: 16px; width: ${4 * 320 + 5 * 16}px; }
img { display: block; }
</style></head><body>${cells}</body></html>`;
}

export async function main(argv = process.argv.slice(2)) {
  const { ids, contactSheet, postersOnly } = parseArgs(argv);
  const manifest = loadJson(MANIFEST_PATH);
  const map = fs.existsSync(THUMBNAIL_MAP_PATH) ? loadJson(THUMBNAIL_MAP_PATH) : { thumbnails: {} };
  const videos = videosToBuild(manifest, ids);
  const fontUrl = pathToFileURL(path.join(SITE_ROOT, "fonts/atkinson-hyperlegible-latin-700-normal.woff2")).href;
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const built = [];
  try {
    if (postersOnly) {
      for (const video of videos) {
        const thumbnailFile = path.resolve(thumbnailFor(video, map).image);
        if (!fs.existsSync(thumbnailFile)) throw new Error(`${video.id}: no thumbnail at ${thumbnailFile}; run npm run video:thumbnails`);
        const bytes = await renderPoster(browser, video, thumbnailFile);
        console.log(`${video.id}: ${path.relative(process.cwd(), posterFileOf(video))} (${Math.round(bytes / 1024)} KB)`);
      }
      return;
    }
    for (const video of videos) {
      const thumbnail = thumbnailFor(video, map);
      const frame = frameOf(video);
      const frameUrl = frame ? pathToFileURL(path.join(SITE_ROOT, frame)).href : null;
      const outFile = path.resolve(thumbnail.image);
      await renderPage(
        browser,
        thumbnailHtml({ words: thumbnail.words, brand: brandOf(video.title), frameUrl, fontUrl, framePosition: thumbnail.framePosition }),
        outFile,
      );
      const bytes = fs.statSync(outFile).size;
      if (bytes > MAX_BYTES) throw new Error(`${video.id}: ${thumbnail.image} is ${bytes} bytes, over ${MAX_BYTES}`);
      map.thumbnails[video.id] = thumbnail;
      built.push({ id: video.id, file: outFile });
      const posterBytes = await renderPoster(browser, video, outFile);
      console.log(
        `${video.id}: ${thumbnail.image} (${Math.round(bytes / 1024)} KB), poster ${Math.round(posterBytes / 1024)} KB${frame ? "" : ", no walkthrough frame"}`,
      );
    }
    writeMap(map);
    if (contactSheet) {
      const urls = built.slice(0, CONTACT_SHEET_COUNT).map(({ file }) => pathToFileURL(file).href);
      const rows = Math.ceil(urls.length / 4);
      await renderPage(browser, contactSheetHtml(urls), path.resolve(contactSheet), {
        width: 4 * 320 + 5 * 16,
        height: rows * 180 + (rows + 1) * 16,
      });
      console.log(`contact sheet: ${contactSheet}`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
