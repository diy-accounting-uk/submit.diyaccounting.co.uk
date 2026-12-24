// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/youtubeMetadata.js
//
// The parts of a YouTube description that scripts/youtube-upload.js builds from videos/publish.json
// and a recording: the campaign tag on each link to our own sites, the landing page of the first
// Submit link, and the chapter lines read from a caption file. Pure (no fs, no network).

import { captionTextForStep } from "./captions.js";
import { formatChapterLines } from "./chapters.js";
import { isGoLink } from "./engagement.js";

export const SUBMIT_ORIGIN = "https://submit.diyaccounting.co.uk";
export const TAGGED_HOSTS = ["submit.diyaccounting.co.uk", "spreadsheets.diyaccounting.co.uk", "diya-gl.co.uk"];
export const YOUTUBE_UTM_SOURCE = "youtube";
export const YOUTUBE_UTM_MEDIUM = "video";

// YouTube needs at least three chapters, the first at 00:00, each at least ten seconds long.
export const MIN_CHAPTERS = 3;
export const MIN_CHAPTER_MS = 10_000;

// A link to one of our sites, up to the first space or closing bracket. A full stop or comma that
// ends the sentence is not part of the link.
const OWN_SITE_LINK_PATTERN = new RegExp(
  `https?://(?:${TAGGED_HOSTS.map((host) => host.replace(/\./g, "\\.")).join("|")})[^\\s)\\]]*`,
  "g",
);
const SENTENCE_END = /[.,;:!?]+$/;

/**
 * The link with this video's campaign tag: utm_source, utm_medium and utm_campaign set, and any
 * other utm_* parameter removed. Other query parameters and the fragment stay.
 *
 * @param {string} url
 * @param {string} campaign - the publish.json entry's id, or "channel" for the channel description
 * @returns {string}
 */
export function taggedLink(url, campaign) {
  const parsed = new URL(url);
  for (const name of [...parsed.searchParams.keys()]) {
    if (name.startsWith("utm_")) parsed.searchParams.delete(name);
  }
  parsed.searchParams.set("utm_source", YOUTUBE_UTM_SOURCE);
  parsed.searchParams.set("utm_medium", YOUTUBE_UTM_MEDIUM);
  parsed.searchParams.set("utm_campaign", campaign);
  return parsed.toString();
}

/**
 * Every link in the text to submit.diyaccounting.co.uk, spreadsheets.diyaccounting.co.uk or
 * diya-gl.co.uk, tagged with the campaign. A /go/ short link stays as written: it reads the same as
 * the banner in the video, and its own page adds the tag.
 *
 * @param {string} text
 * @param {string} campaign
 * @returns {string}
 */
export function tagOwnSiteLinks(text, campaign) {
  return text.replace(OWN_SITE_LINK_PATTERN, (match) => {
    const ending = match.match(SENTENCE_END)?.[0] ?? "";
    const link = ending ? match.slice(0, -ending.length) : match;
    if (isGoLink(link)) return match;
    return `${taggedLink(link, campaign)}${ending}`;
  });
}

/**
 * The text with its first Submit link sent to the landing path, keeping that link's query. A /go/
 * short link is passed over: it already leads to the landing path.
 *
 * @param {string} text
 * @param {string} landingPath - a path under web/public, such as "/confirmation-statement.html"
 * @returns {string}
 */
export function withLandingPath(text, landingPath) {
  let replaced = false;
  return text.replace(OWN_SITE_LINK_PATTERN, (match) => {
    if (replaced || !match.startsWith(SUBMIT_ORIGIN) || isGoLink(match)) return match;
    replaced = true;
    const ending = match.match(SENTENCE_END)?.[0] ?? "";
    const parsed = new URL(ending ? match.slice(0, -ending.length) : match);
    parsed.pathname = landingPath;
    return `${parsed.toString()}${ending}`;
  });
}

const CHAPTER_LINE = /^\d{1,2}:\d{2}(?::\d{2})? \S.*$/;

/**
 * The description without its chapter lines ("00:00 Home") and without the blank lines they leave
 * at the end.
 *
 * @param {string} text
 * @returns {string}
 */
export function withoutChapterLines(text) {
  return text
    .split("\n")
    .filter((line) => !CHAPTER_LINE.test(line))
    .join("\n")
    .trimEnd();
}

function vttTimestampMs(stamp) {
  const parts = stamp.trim().split(":");
  const [seconds, millis = "0"] = parts.pop().split(".");
  const [hours = 0, minutes = 0] = parts.length === 2 ? parts.map(Number) : [0, Number(parts[0] ?? 0)];
  return ((hours * 60 + minutes) * 60 + Number(seconds)) * 1000 + Number(millis.padEnd(3, "0").slice(0, 3));
}

/**
 * The cues of a WebVTT text, each with its start and end and its lines joined by a space.
 *
 * @param {string} vttText
 * @returns {Array<{startMs: number, endMs: number, text: string}>}
 */
export function parseVttCues(vttText) {
  const cues = [];
  for (const block of vttText.replace(/\r\n/g, "\n").split(/\n\n+/)) {
    const lines = block.split("\n");
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex === -1) continue;
    const [start, end] = lines[timingIndex].split("-->");
    const text = lines
      .slice(timingIndex + 1)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    cues.push({ startMs: vttTimestampMs(start), endMs: vttTimestampMs(end.trim().split(/\s/)[0]), text });
  }
  return cues;
}

const normalisedText = (text) => text.replace(/\s+/g, " ").trim();

/**
 * The chapters of a recording, from its caption file and its scene script: each on-camera scene's
 * chapter label at the start of the first cue that shows one of its captions. The scenes of one
 * lesson of a course video are one chapter. Chapters closer than
 * ten seconds merge into the earlier start under the later label, and a last chapter shorter than
 * ten seconds joins the one before it. The first chapter starts at 00:00.
 *
 * @param {string} vttText
 * @param {Array<{id: string, chapter?: string, offCamera?: boolean, steps: object[]}>} scenes
 * @returns {Array<{startMs: number, label: string}>} empty when fewer than three chapters remain
 */
export function chaptersFromVtt(vttText, scenes) {
  const captions = [];
  for (const scene of scenes) {
    if (scene.offCamera || !scene.chapter) continue;
    for (const step of scene.steps ?? []) {
      const text = captionTextForStep(step);
      if (text) captions.push({ chapterKey: scene.lesson ?? scene.id, label: scene.chapter, text: normalisedText(text) });
    }
  }
  const cues = parseVttCues(vttText);
  const firstStartByKey = new Map();
  let nextCaption = 0;
  for (const cue of cues) {
    const found = captions.findIndex((caption, index) => index >= nextCaption && caption.text === cue.text);
    if (found === -1) continue;
    nextCaption = found + 1;
    const { chapterKey, label } = captions[found];
    if (!firstStartByKey.has(chapterKey)) firstStartByKey.set(chapterKey, { startMs: cue.startMs, label });
  }
  const endMs = cues.length ? Math.max(...cues.map((cue) => cue.endMs)) : 0;
  const chapters = [];
  for (const { startMs, label } of [...firstStartByKey.values()].sort((a, b) => a.startMs - b.startMs)) {
    const start = chapters.length === 0 ? 0 : startMs;
    const previous = chapters.at(-1);
    if (previous && start - previous.startMs < MIN_CHAPTER_MS) {
      previous.label = label;
    } else {
      chapters.push({ startMs: start, label });
    }
  }
  while (chapters.length > 1 && endMs - chapters.at(-1).startMs < MIN_CHAPTER_MS) {
    chapters.pop();
  }
  return chapters.length >= MIN_CHAPTERS ? chapters : [];
}

/**
 * The chapters as stored in publish.json: seconds and label.
 *
 * @param {Array<{startMs: number, label: string}>} chapters
 * @returns {Array<{startSeconds: number, label: string}>}
 */
export function storedChapters(chapters) {
  return chapters.map(({ startMs, label }) => ({ startSeconds: Math.floor(startMs / 1000), label }));
}

/**
 * The description lines of stored chapters.
 *
 * @param {Array<{startSeconds: number, label: string}>} chapters
 * @returns {string}
 */
export function chapterLinesOf(chapters) {
  return formatChapterLines(chapters.map(({ startSeconds, label }) => ({ startMs: startSeconds * 1000, label })));
}
