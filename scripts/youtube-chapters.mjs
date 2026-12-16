#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/youtube-chapters.mjs
//
// Store each video's YouTube chapters in videos/publish.json, read from the entry's caption file
// (captionFile, WebVTT) and the scene chapter labels of videos/<id>.json. An entry whose caption
// file or scene script is absent keeps what it has. scripts/youtube-upload.js --sync-metadata then
// writes the chapter lines into the descriptions.
//
// Usage: node scripts/youtube-chapters.mjs [--check]
//        node scripts/youtube-chapters.mjs --help
//   --check prints what would change and writes nothing.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadPublishList, savePublishList, PUBLISH_LIST_PATH } from "./youtube-upload.js";
import { chaptersFromVtt, storedChapters } from "./lib/video/youtubeMetadata.js";

/**
 * The publish list with chapters stored for every entry whose caption file and scene script can be
 * read. Pure apart from the two readers it is given.
 *
 * @returns {{list: object, changed: string[], skipped: Array<{id: string, reason: string}>}}
 */
export function withStoredChapters({ list, readCaptionFile, readSceneScript }) {
  const changed = [];
  const skipped = [];
  const videos = list.videos.map((entry) => {
    const vttText = entry.captionFile ? readCaptionFile(entry.captionFile) : null;
    if (vttText === null) {
      skipped.push({ id: entry.id, reason: `no caption file at ${entry.captionFile}` });
      return entry;
    }
    const script = readSceneScript(entry.id);
    if (script === null) {
      skipped.push({ id: entry.id, reason: `no scene script videos/${entry.id}.json` });
      return entry;
    }
    const chapters = storedChapters(chaptersFromVtt(vttText, script.scenes ?? []));
    if (chapters.length === 0) {
      skipped.push({ id: entry.id, reason: "fewer than three chapters of ten seconds or more" });
      return entry;
    }
    if (JSON.stringify(entry.chapters) === JSON.stringify(chapters)) return entry;
    changed.push(entry.id);
    return { ...entry, chapters };
  });
  return { list: { ...list, videos }, changed, skipped };
}

function readIfPresent(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
}

export const CHAPTERS_USAGE = `Usage: node scripts/youtube-chapters.mjs [--check]
       node scripts/youtube-chapters.mjs --help`;

/**
 * The options of a run, read from its arguments. An argument that names no option throws with the usage.
 */
export function parseChaptersArgs(argv) {
  const options = { check: false, help: false };
  for (const arg of argv) {
    if (arg === "--check") options.check = true;
    else if (arg === "--help") options.help = true;
    else throw new Error(`Unknown option: ${arg}\n${CHAPTERS_USAGE}`);
  }
  return options;
}

export function main(argv = process.argv.slice(2)) {
  const { check, help } = parseChaptersArgs(argv);
  if (help) {
    console.log(CHAPTERS_USAGE);
    return;
  }
  const { list, changed, skipped } = withStoredChapters({
    list: loadPublishList(),
    readCaptionFile: (captionFile) => readIfPresent(captionFile),
    readSceneScript: (id) => {
      const text = readIfPresent(path.join("videos", `${id}.json`));
      return text === null ? null : JSON.parse(text);
    },
  });
  for (const { id, reason } of skipped) console.log(`${id}: kept, ${reason}`);
  console.log(`${changed.length} entries with new chapters${changed.length ? `: ${changed.join(", ")}` : ""}`);
  if (!check && changed.length) {
    savePublishList(list);
    console.log(`Wrote ${PUBLISH_LIST_PATH}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
