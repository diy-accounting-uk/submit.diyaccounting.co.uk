#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-139 Build the walkthrough panel under each video
// - **Use when:** a video was published or re-recorded and its page needs the scene screenshots, text and share links.
// - **Does:** video-walkthrough.js reads each published video's capture artifact (downloading it with gh when missing), takes one frame per captioned scene from the recording with ffmpeg-static, writes a thumbnail and a full-size WebP under web/public/videos/<id>/, and writes the scene list (headline, caption, start second, image paths) into the entry's `walkthrough` array in publish.json and its web/public copy. video-walkthrough.js in web/public/widgets renders it under the embed as a twistie of thumbnails with a lights-down overlay, previous and next, and a share action that carries the scene text, a link to the scene and the YouTube link at that second.
// - **Run:** `npm run video:walkthrough`; `npm run video:walkthrough -- --id <video id>`
// - **Entry:** `scripts/video-walkthrough.js`; `web/public/widgets/video-walkthrough.js`
// - **Files:** scripts/video-walkthrough.js, app/unit-tests/scripts/videoWalkthrough.test.js, web/public/widgets/video-walkthrough.js, web/public/widgets/video-pages.js, web/public/submit.css, web/browser-tests/videos.browser.test.js, videos/publish.json
// - **Keywords:** walkthrough, screenshots, thumbnails, lights down, share link, scene frames, marketing assets, twistie, webp
// - **Related:** OPS-93, OPS-94, OPS-138
// @end-capability

//
// Build the walkthrough shown under each embedded video: one frame per scene taken from the
// recording, a thumbnail and a full-size WebP of it, and the scene's text and start time,
// written into the "walkthrough" array of the video's entry in videos/publish.json.
//
// Usage: node scripts/video-walkthrough.js [--id <video id>]... [--sizes | --text [--await-recording]]
//
// --text writes only the text of each existing entry (headline, caption, instruction) from the scene
// scripts. It downloads nothing, cuts no frames and needs no ffmpeg; a script whose frames differ from
// the entry's (another scene or step) fails with its id, because that needs a new recording. A script
// that records on prod can be recorded only from main, so its entry is instead marked
// awaitingRecording and holds the script's steps as text, with no frames; writing the frames of a
// recording clears the mark. --await-recording marks the named ids the same way on any other lane, for a
// script that lands before its recording is made.
//
// --sizes writes only the pixel size of each existing thumbnail and full image into the
// entries (thumbWidth, thumbHeight, fullWidth, fullHeight); it cuts no frames and needs no ffmpeg.
//
// For every entry with a videoId (or only the named ids) the capture artifact is downloaded to
// target/videos/<sourceArtifact>/ when it is missing, the scene script videos/<id>.json gives
// each scene's captions, the recording's timeline gives each scene's times, and ffmpeg (from
// ffmpeg-static) writes the images to web/public/videos/<id>/.
//
// Scenes shown: a scene with at least one captioned step, unless the scene is flagged
// fastForward (those compress a step every video repeats, such as sign-in, into seconds) or
// "walkthrough": false (a notice that plays at full pace and is no step of the task).
// A scene with more than three captioned steps gets one frame per captioned step, leaving out a step flagged fastForward.
//
// The frame is cut from the card-free still the recorder wrote for the step (stills/step-*.png,
// stepStill.js) when the recording has one. Otherwise it is cut from a moment of the recording
// with no headline card in it: the recording is sampled, each sample is tested for the card (frameCut.js), and the frame is the first card-free sample after
// the step ends. A step that opened a new page and is followed by an await with no caption is cut
// where the await ends, once the page has loaded. The cut then starts below a text line or control
// the scroll position cut at the top edge, and ends before an empty tail or a line the bottom edge
// cut, by reading the frame. A frame whose image is the same as the kept frame before it is left out.
//
// A step's "frame" in the scene script chooses another picture for its frame: the end of another step of
// its scene, a millisecond of one named recording, or some rows of the page. A scene with framePerCaption
// gets one frame per captioned step however few it has. A blank still is refused, and the frames already
// published stay as they are.
//
// A recording of the submit site is cropped to its content column (CONTENT_COLUMN_CSS_PX wide,
// centred) before scaling, because the app is 800 to 960px wide in a 1920px viewport and the
// frame outside it is blank. A frame with content outside that column (a diya-gl.co.uk page a step
// followed) is cropped to its own content instead. A script with a localApp records another tool's full-width page,
// and a script with fullWidthFrames records a site page wider than the column; both keep the
// whole width. A frame loses a cut top line and an empty tail, except in a fullWidthFrames script,
// whose panels would be cut mid-edge.

import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { resolveFfmpegBinary } from "./lib/video/encode.js";
import { captionTextForStep } from "./lib/video/captions.js";
import { findStepStill } from "./lib/video/stepStill.js";
import { imageSize } from "./lib/video/imageSize.js";
import { findCutRegion, frameHasCard, pickCardFreeMs } from "./lib/video/frameCut.js";
import { fillScriptFromCells } from "./lib/video/workbookCells.js";
import { loadPublishList, savePublishList } from "./youtube-upload.js";
import { copyVideosManifest } from "./copy-videos-manifest.js";

export const SETTLE_BACK_MS = 300;
export const THUMB_WIDTH = 480;
export const FULL_WIDTH = 1600;
export const CONTENT_COLUMN_CSS_PX = 1000;
export const COLUMN_FULL_WIDTH = 1000;
export const FULL_MAX_BYTES = 150 * 1024;
export const WEBP_QUALITIES = [90, 82, 74, 66, 58, 50, 42];
export const SAMPLE_FPS = 10;
export const SAMPLE_WIDTH = 125;
export const MAX_CAPTIONS_PER_SCENE = 2;
export const MAX_CAPTIONS_PER_SCENE_FRAME = 3;
// A pixel this far from the page's background is content. The faint grid behind a diya-gl.co.uk page is not.
export const INK_MIN_DIFFERENCE = 40;
// More rows than the chapter label or the wait timer, which a recorded frame can hold beside the column.
export const OUTSIDE_COLUMN_MIN_ROWS = 64;
export const CONTENT_MARGIN_CSS_PX = 24;
// A blank page can still hold the hairline of a header.
export const BLANK_MAX_INK_FRACTION = 0.0005;

export function parseArgs(argv) {
  const ids = [];
  let sizesOnly = false;
  let textOnly = false;
  let awaitRecording = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--sizes") {
      sizesOnly = true;
    } else if (argv[i] === "--text") {
      textOnly = true;
    } else if (argv[i] === "--await-recording") {
      awaitRecording = true;
    } else if (argv[i] === "--id") {
      const value = argv[++i];
      if (!value) throw new Error("--id needs a video id");
      ids.push(value);
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (sizesOnly && textOnly) throw new Error("--sizes and --text cannot be used together");
  if (awaitRecording && (!textOnly || ids.length === 0)) throw new Error("--await-recording needs --text and an --id");
  return { ids, sizesOnly, textOnly, awaitRecording };
}

function sentence(text) {
  const trimmed = String(text).trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * Plans the walkthrough of one recording from its scene script and timeline.
 *
 * @param {{scenes: Array}} script the scene script (videos/<id>.json)
 * @param {{steps: Array}} timeline the recording's timeline
 * @param {number} [videoDurationMs] the recording's length; frame times stay inside it
 * @returns {Array<{scene: string, headline: string, caption: string, instruction?: string, startSeconds: number, frameMs: number}>}
 */
export function planWalkthrough({ script, timeline, videoDurationMs = Infinity }) {
  const frameAt = (startMs, endMs) => {
    const latestFrameMs = Math.max(0, Math.min(endMs, videoDurationMs) - 1);
    return Math.min(latestFrameMs, Math.max(startMs, endMs - SETTLE_BACK_MS));
  };
  const plan = [];
  for (const scene of script.scenes) {
    if (scene.fastForward || scene.walkthrough === false) continue;
    // A fast-forward step shows the page mid-transition (a redirect, a spinner), so it gets no frame of its own.
    const captioned = scene.steps
      .map((step, index) => ({ step, index }))
      .filter(({ step }) => captionTextForStep(step) && step.fastForward !== true);
    if (captioned.length === 0) continue;
    const timed = timeline.steps.filter((step) => step.sceneId === scene.id);
    if (timed.length !== scene.steps.length) {
      throw new Error(`scene "${scene.id}" has ${scene.steps.length} steps in the script but ${timed.length} in the timeline`);
    }
    if (captioned.length > MAX_CAPTIONS_PER_SCENE_FRAME || scene.framePerCaption === true) {
      let previousCaption = null;
      for (const { step, index } of captioned) {
        const caption = sentence(captionTextForStep(step));
        if (caption === previousCaption) continue;
        previousCaption = caption;
        const timing = timed.find((t) => t.stepIndex === index);
        if (!timing) throw new Error(`scene "${scene.id}" has no timeline entry for step ${index}`);
        // A step that opened a new page ends before the page has loaded, so when an await with no caption follows, its frame is cut where the await ends.
        // An await with its own caption gets its own frame, and a step that changed the page in place keeps the frame of its own action, so neither shows the next step's result.
        const next = scene.steps[index + 1];
        const awaited =
          next?.action === "await" && !captionTextForStep(next) && timing.navigated === true
            ? timed.find((t) => t.stepIndex === index + 1)
            : null;
        const item = {
          scene: scene.id,
          step: index,
          headline: step.headline || scene.chapter || caption,
          caption,
          ...(step.instruction ? { instruction: step.instruction } : {}),
          startSeconds: Math.floor(timing.startMs / 1000),
          frameMs: frameAt(timing.startMs, (awaited ?? timing).endMs),
          ...(step.frame ? { frame: step.frame } : {}),
        };
        if (awaited) item.settleStep = index + 1;
        plan.push(item);
      }
      continue;
    }
    const startMs = Math.min(...timed.map((step) => step.startMs));
    const endMs = Math.max(...timed.map((step) => step.endMs));
    const lastCaptioned = captioned[captioned.length - 1].step;
    const headline = scene.chapter || lastCaptioned.headline || captionTextForStep(lastCaptioned);
    const caption = captioned
      .slice(-MAX_CAPTIONS_PER_SCENE)
      .map(({ step }) => sentence(captionTextForStep(step)))
      .join(" ");
    // One instruction stands for the captions the entry joins: the last one a joined step carries.
    const instruction = captioned
      .slice(-MAX_CAPTIONS_PER_SCENE)
      .map(({ step }) => step.instruction)
      .filter(Boolean)
      .pop();
    plan.push({
      scene: scene.id,
      headline,
      caption,
      ...(instruction ? { instruction } : {}),
      startSeconds: Math.floor(startMs / 1000),
      frameMs: frameAt(startMs, endMs),
      ...(lastCaptioned.frame ? { frame: lastCaptioned.frame } : {}),
    });
  }
  return plan;
}

/**
 * The frames to keep: each frame whose image differs from the kept frame before it. A step that leaves the page
 * as the step before it did (a caption read over the same page, a hold) cuts the same image, which would show the
 * reader one picture twice under two captions.
 *
 * @param {Array<T>} frames the written frames, in order
 * @param {(frame: T) => Buffer} imageOf the bytes of a frame's full image
 * @returns {{kept: Array<T>, dropped: Array<T>}}
 * @template T
 */
export function distinctFrames(frames, imageOf) {
  const kept = [];
  const dropped = [];
  let previous = null;
  for (const frame of frames) {
    const image = imageOf(frame);
    if (previous && image.equals(previous)) {
      dropped.push(frame);
      continue;
    }
    previous = image;
    kept.push(frame);
  }
  return { kept, dropped };
}

/** The key naming a plan item's images and anchor: the scene id, plus the step for a split scene. */
export function frameKey(item) {
  return item.step === undefined ? item.scene : `${item.scene}-${item.step}`;
}

/**
 * The manifest entry's walkthrough array for a plan, with the site paths of its two images. A plan item
 * whose frame key is in repeats has the same image as the item before it: its entry keeps its text, has no
 * thumbnail, and opens the full image of the last item that has one.
 */
export function buildWalkthroughEntries(videoId, plan, repeats = new Set()) {
  let lastFull = null;
  return plan.map((item) => {
    const entry = { scene: item.scene };
    if (item.step !== undefined) entry.step = item.step;
    const repeated = repeats.has(frameKey(item)) && lastFull !== null;
    if (!repeated) lastFull = `videos/${videoId}/${frameKey(item)}.webp`;
    return {
      ...entry,
      headline: item.headline,
      caption: item.caption,
      ...(item.instruction ? { instruction: item.instruction } : {}),
      startSeconds: item.startSeconds,
      ...(repeated ? {} : { thumb: `videos/${videoId}/${frameKey(item)}-thumb.webp` }),
      full: lastFull,
    };
  });
}

/**
 * The plan items an entry's walkthrough holds, in its order, or null unless it holds one entry for every
 * planned frame, in the plan's order. An entry with no thumbnail is a step whose image repeated the one before
 * it: it must open the full image of the last entry before it that has a thumbnail.
 */
export function plannedFramesHeld(plan, walkthrough) {
  if (walkthrough.length !== plan.length) return null;
  let lastFull = null;
  for (const [index, held] of walkthrough.entries()) {
    if (frameKey(plan[index]) !== frameKey(held)) return null;
    if (held.thumb) lastFull = held.full;
    else if (lastFull === null || held.full !== lastFull) return null;
  }
  return [...plan];
}

/** A timeline with every step at time zero, enough to plan the text of a walkthrough that needs no frames. */
export function untimedTimeline(script) {
  return {
    steps: script.scenes.flatMap((scene) => scene.steps.map((_, stepIndex) => ({ sceneId: scene.id, stepIndex, startMs: 0, endMs: 0 }))),
  };
}

/**
 * The entry's walkthrough with its text (headline, caption, instruction) taken from the scene script again.
 * Its times, images and sizes stay. A script that now plans other scenes or steps than the entry holds needs a new recording.
 */
export function walkthroughWithScriptText(entry, script) {
  const plan = planWalkthrough({ script, timeline: untimedTimeline(script) });
  const matched = plannedFramesHeld(plan, entry.walkthrough);
  if (!matched) {
    const planned = plan.map(frameKey);
    const held = entry.walkthrough.map((item) => frameKey(item));
    throw new Error(
      `${entry.id}: the scene script plans frames [${planned.join(", ")}] but the entry holds [${held.join(", ")}]; record it again`,
    );
  }
  return entry.walkthrough.map((item, index) => {
    const { instruction: _dropped, ...rest } = item;
    const { headline, caption, instruction } = matched[index];
    const updated = {};
    for (const [key, value] of Object.entries({ ...rest, headline, caption })) {
      updated[key] = value;
      if (key === "caption" && instruction) updated.instruction = instruction;
    }
    return updated;
  });
}

/** The lane a scene script records on: the first it lists, or prod for a script that lists none (it records from main). */
export function recordingLane(script) {
  return Array.isArray(script.environments) && script.environments.length > 0 ? script.environments[0] : "prod";
}

/** A walkthrough entry for a planned frame with its text alone: no image and no second of a recording. */
export function textOnlyEntry(item) {
  return {
    scene: item.scene,
    ...(item.step !== undefined ? { step: item.step } : {}),
    headline: item.headline,
    caption: item.caption,
    ...(item.instruction ? { instruction: item.instruction } : {}),
  };
}

/**
 * The --text result for an entry: its frames with the script's text, or, when the script now plans other
 * frames, the script's steps as text with the entry marked as waiting for its recording. An entry is marked when the
 * script records on prod or the caller awaits its recording, and a marked entry stays marked until frames are written.
 * @returns {{walkthrough: object[], awaitingRecording: boolean}}
 */
export function textWalkthrough(entry, script, { awaitRecording = false } = {}) {
  const plan = planWalkthrough({ script, timeline: untimedTimeline(script) });
  if (!entry.awaitingRecording && plannedFramesHeld(plan, entry.walkthrough)) {
    return { walkthrough: walkthroughWithScriptText(entry, script), awaitingRecording: false };
  }
  if (!entry.awaitingRecording && !awaitRecording && recordingLane(script) !== "prod") {
    return { walkthrough: walkthroughWithScriptText(entry, script), awaitingRecording: false };
  }
  return { walkthrough: plan.map(textOnlyEntry), awaitingRecording: true };
}

/** The walkthrough entries with the pixel size of each entry's two images, read from the files under siteRoot. */
export function withFrameSizes(walkthrough, siteRoot = path.resolve("web/public")) {
  return walkthrough.map((entry) => {
    const full = imageSize(path.join(siteRoot, entry.full));
    if (!entry.thumb) return { ...entry, fullWidth: full.width, fullHeight: full.height };
    const thumb = imageSize(path.join(siteRoot, entry.thumb));
    return { ...entry, thumbWidth: thumb.width, thumbHeight: thumb.height, fullWidth: full.width, fullHeight: full.height };
  });
}

function ffmpegProbeDurationMs(ffmpeg, mp4Path) {
  const report = spawnSync(ffmpeg, ["-i", mp4Path, "-hide_banner"], { encoding: "utf8" }).stderr || "";
  const match = report.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/);
  if (!match) throw new Error(`could not read the duration of ${mp4Path}`);
  return (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000;
}

/** True for a script whose frame is not cropped to the content column: another tool's page (localApp), a full-width page of the site (fullWidthFrames), or a viewport no wider than the column (a portrait Short). */
export function keepsFullFrame(script) {
  return Boolean(script.localApp) || script.fullWidthFrames === true || script.viewport.width <= CONTENT_COLUMN_CSS_PX;
}

/**
 * The ffmpeg crop filter that keeps the content column, centred, of a frame laid out at
 * viewportWidthCssPx; empty for a script that records a full-width page. A frame whose content is wider
 * than the column passes the columns that hold it (contentColumns).
 */
export function columnCropFilter(script, scene = null, columns = null) {
  if (keepsFullFrame(script)) return "";
  const viewportWidth = (scene?.viewport ?? script.viewport).width;
  if (columns) {
    const even = (cssPx) => `trunc(iw*${cssPx}/${viewportWidth}/2)*2`;
    return `crop=${even(columns.width)}:ih:${even(columns.left)}:0,`;
  }
  const keep = `trunc(iw*${CONTENT_COLUMN_CSS_PX}/${viewportWidth}/2)*2`;
  return `crop=${keep}:ih:(iw-${keep})/2:0,`;
}

/** The background of a decoded gray frame: its most common level. */
function backgroundLevel(gray) {
  const counts = new Uint32Array(256);
  for (const level of gray) counts[level]++;
  return counts.indexOf(Math.max(...counts));
}

/**
 * The columns that hold a page's content when it reaches outside the centred content column, or null when
 * the column holds it all. The frame is decoded at one pixel for each CSS pixel, so the result is in CSS pixels.
 *
 * @param {{gray: Uint8Array, width: number, height: number}} frame
 * @param {[number, number]} [rows] the rows the picture keeps; the others are not read
 * @returns {{left: number, width: number}|null}
 */
export function contentColumns({ gray, width, height }, rows = [0, height]) {
  const background = backgroundLevel(gray);
  const columnLeft = Math.floor((width - CONTENT_COLUMN_CSS_PX) / 2);
  const columnRight = columnLeft + CONTENT_COLUMN_CSS_PX;
  let rowsOutside = 0;
  let first = width;
  let last = -1;
  for (let y = rows[0]; y < Math.min(rows[1], height); y++) {
    let outside = false;
    for (let x = 0; x < width; x++) {
      if (Math.abs(gray[y * width + x] - background) <= INK_MIN_DIFFERENCE) continue;
      first = Math.min(first, x);
      last = Math.max(last, x);
      if (x < columnLeft || x >= columnRight) outside = true;
    }
    if (outside) rowsOutside++;
  }
  if (rowsOutside < OUTSIDE_COLUMN_MIN_ROWS) return null;
  const left = Math.max(0, first - CONTENT_MARGIN_CSS_PX);
  const right = Math.min(width, Math.max(last + 1 + CONTENT_MARGIN_CSS_PX, left + CONTENT_COLUMN_CSS_PX));
  return { left, width: right - left };
}

/** True for a decoded frame that shows nothing: a page photographed before it drew its content. */
export function isBlankFrame(gray) {
  const background = backgroundLevel(gray);
  let ink = 0;
  for (const level of gray) if (Math.abs(level - background) > INK_MIN_DIFFERENCE) ink++;
  return ink / gray.length < BLANK_MAX_INK_FRACTION;
}

/** The crop filter that keeps the rows a step's frame names, in CSS pixels of its viewport. */
export function rowsCropFilter([top, bottom], viewportHeight) {
  const even = (cssPx) => `trunc(ih*${cssPx}/${viewportHeight}/2)*2`;
  return `crop=iw:${even(bottom - top)}:0:${even(top)},`;
}

/** The step's frame choice for this recording: a millisecond counts in the recording it names, and in no other. */
export function frameChoiceFor(entry, item) {
  const { atMs, run, ...rest } = item.frame ?? {};
  if (atMs === undefined) return rest;
  if (String(run) !== String(entry.sourceRun)) {
    console.log(`${entry.id}: ${frameKey(item)} names a moment of run ${run}, which is not this recording; the step's own picture is used`);
    return {};
  }
  return { ...rest, atMs };
}

/** A decoded frame of a still or of a moment of a recording, in gray, at one pixel for each CSS pixel of width. */
function decodeGray(ffmpeg, inputPath, frameMs, width) {
  const result = spawnSync(
    ffmpeg,
    [
      "-v",
      "error",
      ...seekArgs(frameMs),
      "-i",
      inputPath,
      "-frames:v",
      "1",
      "-vf",
      `scale=${width}:-2:flags=area`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "pipe:1",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed reading ${inputPath}: ${result.stderr}`);
  return { gray: result.stdout, width, height: Math.floor(result.stdout.length / width) };
}

function ffmpegProbeSize(ffmpeg, mp4Path) {
  const report = spawnSync(ffmpeg, ["-i", mp4Path, "-hide_banner"], { encoding: "utf8" }).stderr || "";
  const match = report.match(/Video:.*?,\s(\d{2,5})x(\d{2,5})/);
  if (!match) throw new Error(`could not read the size of ${mp4Path}`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** Every SAMPLE_FPS-th of a second of the recording, cropped as the frames are, tested for the headline card. */
export function sampleRecording(ffmpeg, mp4Path, script) {
  const video = ffmpegProbeSize(ffmpeg, mp4Path);
  const keepWidth = keepsFullFrame(script)
    ? video.width
    : Math.trunc((video.width * CONTENT_COLUMN_CSS_PX) / script.viewport.width / 2) * 2;
  const height = Math.max(8, Math.round((SAMPLE_WIDTH * video.height) / keepWidth));
  const result = spawnSync(
    ffmpeg,
    [
      "-v",
      "error",
      "-i",
      mp4Path,
      "-vf",
      `fps=${SAMPLE_FPS},${columnCropFilter(script)}scale=${SAMPLE_WIDTH}:${height}:flags=area`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "pipe:1",
    ],
    { maxBuffer: 2 * 1024 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(`ffmpeg sampling failed for ${mp4Path}: ${result.stderr}`);
  const frameBytes = SAMPLE_WIDTH * height * 3;
  const samples = [];
  for (let i = 0; i * frameBytes + frameBytes <= result.stdout.length; i++) {
    const rgb = result.stdout.subarray(i * frameBytes, (i + 1) * frameBytes);
    samples.push({ ms: Math.round((i * 1000) / SAMPLE_FPS), card: frameHasCard({ rgb, width: SAMPLE_WIDTH, height }) });
  }
  return samples;
}

/** The seek arguments before an input: a position in a recording, nothing for a still image (frameMs null). */
export function seekArgs(frameMs) {
  return frameMs === null ? [] : ["-ss", (frameMs / 1000).toFixed(3)];
}

/** The crop filter that drops the cut top line and the empty tail of the frame at frameMs; empty when the frame needs neither. */
export function regionCropFilter(ffmpeg, inputPath, frameMs, cropFilter) {
  const result = spawnSync(
    ffmpeg,
    [
      "-v",
      "error",
      ...seekArgs(frameMs),
      "-i",
      inputPath,
      "-frames:v",
      "1",
      "-vf",
      `${cropFilter}scale=${COLUMN_FULL_WIDTH}:-2:flags=area`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "pipe:1",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed reading ${inputPath} at ${frameMs}ms: ${result.stderr}`);
  const gray = result.stdout;
  const height = Math.floor(gray.length / COLUMN_FULL_WIDTH);
  const { top, bottom } = findCutRegion({ gray, width: COLUMN_FULL_WIDTH, height });
  if (top === 0 && bottom === height) return "";
  const even = (rows) => `trunc(ih*${rows}/${height}/2)*2`;
  return `crop=iw:${even(bottom - top)}:0:${even(top)},`;
}

function writeWebp(ffmpeg, inputPath, frameMs, width, quality, outPath, cropFilter) {
  const result = spawnSync(
    ffmpeg,
    [
      "-y",
      "-v",
      "error",
      ...seekArgs(frameMs),
      "-i",
      inputPath,
      "-frames:v",
      "1",
      "-vf",
      `${cropFilter}scale=${width}:-2:flags=lanczos`,
      "-c:v",
      "libwebp",
      "-quality",
      String(quality),
      outPath,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`ffmpeg failed for ${outPath}: ${result.stderr}`);
  }
  return fs.statSync(outPath).size;
}

export function ensureArtifact(entry) {
  if (!entry.sourceRun || !entry.sourceArtifact) {
    const localDir = entry.videoFile ? path.resolve(path.dirname(entry.videoFile)) : null;
    if (
      localDir &&
      fs.existsSync(path.join(localDir, `${entry.id}.mp4`)) &&
      fs.existsSync(path.join(localDir, `${entry.id}.timeline.json`))
    ) {
      return localDir;
    }
    throw new Error(
      `${entry.id}: no sourceRun and sourceArtifact in publish.json, and no local recording with its timeline at ${entry.videoFile}`,
    );
  }
  const dir = path.resolve("target", "videos", entry.sourceArtifact);
  if (fs.existsSync(path.join(dir, `${entry.id}.mp4`))) return dir;
  const result = spawnSync("gh", ["run", "download", String(entry.sourceRun), "-n", entry.sourceArtifact, "-D", dir], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${entry.id}: gh run download ${entry.sourceRun} -n ${entry.sourceArtifact} failed: ${(result.stderr || "").trim()}`);
  }
  return dir;
}

/**
 * The second of the video at which each page section first shows: the start of the first step whose
 * target sits in that section, in seconds as startSeconds counts them.
 * @param {{steps: Array<{section?: string, startMs: number}>}} timeline
 * @returns {Record<string, number>}
 */
export function sectionTimes(timeline) {
  const times = {};
  for (const step of [...timeline.steps].sort((first, second) => first.startMs - second.startMs)) {
    if (step.section && !(step.section in times)) times[step.section] = Math.floor(step.startMs / 1000);
  }
  return times;
}

export function buildForEntry(entry, { ffmpeg = resolveFfmpegBinary(), outRoot = path.resolve("web/public/videos") } = {}) {
  const dir = ensureArtifact(entry);
  const mp4Path = path.join(dir, `${entry.id}.mp4`);
  const timeline = JSON.parse(fs.readFileSync(path.join(dir, `${entry.id}.timeline.json`), "utf8"));
  const script = fillScriptFromCells(JSON.parse(fs.readFileSync(path.resolve("videos", `${entry.id}.json`), "utf8")));
  const plan = planWalkthrough({ script, timeline, videoDurationMs: ffmpegProbeDurationMs(ffmpeg, mp4Path) });
  const trimsFrames = !script.fullWidthFrames || Boolean(script.localApp);
  const fullWidth = keepsFullFrame(script) ? FULL_WIDTH : COLUMN_FULL_WIDTH;
  const publishedDir = path.join(outRoot, entry.id);
  const outDir = `${publishedDir}.new`;
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  let bytes = 0;
  let samples = null;
  const sampleCards = () => (samples ??= sampleRecording(ffmpeg, mp4Path, script));
  const written = [];
  for (const item of plan) {
    // A settled step is framed from the still of its await, or else from the recording where the await ends:
    // the step's own still was written as its action ended, before the page it opened had loaded.
    // A frame choice of the step comes before both.
    const choice = frameChoiceFor(entry, item);
    const frameStep = choice.step ?? item.settleStep ?? item.step;
    const timing = timeline.steps.filter(
      (step) => step.sceneId === item.scene && (frameStep === undefined || step.stepIndex === frameStep),
    );
    const scene = script.scenes.find((candidate) => candidate.id === item.scene);
    const sceneSteps = scene.steps.length;
    const still = choice.atMs === undefined ? findStepStill(path.join(dir, "stills"), { ...item, step: frameStep }, sceneSteps) : null;
    const stillStep = still ? Number(path.basename(still, ".png").slice(`step-${item.scene}-`.length)) : null;
    const croppedStill = still && scene.steps[stillStep]?.crop ? still : null;
    let source = still;
    let frameMs = null;
    if (choice.atMs !== undefined) {
      source = mp4Path;
      frameMs = choice.atMs;
    } else if (!still) {
      const startMs = Math.min(...timing.map((step) => step.startMs));
      const endMs = Math.max(...timing.map((step) => step.endMs));
      // A chosen step is shown as it ends, never as the step after it begins.
      const samples = choice.step === undefined ? sampleCards() : sampleCards().filter(({ ms }) => ms < endMs);
      const fallbackMs = choice.step === undefined ? item.frameMs : Math.max(startMs, endMs - SETTLE_BACK_MS);
      const picked = pickCardFreeMs(samples, { startMs, endMs, fallbackMs });
      if (!picked.clean) console.warn(`${entry.id}: ${frameKey(item)} has the headline card in every sample; the frame keeps it`);
      source = mp4Path;
      frameMs = picked.ms;
    }
    const viewport = scene.viewport ?? script.viewport;
    const page = decodeGray(ffmpeg, source, frameMs, viewport.width);
    if (isBlankFrame(page.gray)) {
      fs.rmSync(outDir, { recursive: true, force: true });
      throw new Error(
        `${entry.id}: the picture for scene "${item.scene}" step ${stillStep ?? frameStep ?? "(whole scene)"} is blank; name another moment in the step's "frame", or record it again`,
      );
    }
    // A step that crops its still already holds just its target: no column, no trim, its own width.
    const columns = croppedStill || keepsFullFrame(script) ? null : contentColumns(page, choice.rows);
    const sceneCrop = columnCropFilter(script, scene, columns);
    let itemCrop = sceneCrop;
    if (croppedStill) itemCrop = "";
    else if (choice.rows) itemCrop = `${sceneCrop}${rowsCropFilter(choice.rows, viewport.height)}`;
    else if (trimsFrames) itemCrop = `${sceneCrop}${regionCropFilter(ffmpeg, source, frameMs, sceneCrop)}`;
    let itemFullWidth = fullWidth;
    if (croppedStill) itemFullWidth = Math.min(FULL_WIDTH, imageSize(croppedStill).width);
    else if (columns) itemFullWidth = FULL_WIDTH;
    writeWebp(ffmpeg, source, frameMs, THUMB_WIDTH, 70, path.join(outDir, `${frameKey(item)}-thumb.webp`), itemCrop);
    const fullPath = path.join(outDir, `${frameKey(item)}.webp`);
    let size = Infinity;
    for (const quality of WEBP_QUALITIES) {
      size = writeWebp(ffmpeg, source, frameMs, itemFullWidth, quality, fullPath, itemCrop);
      if (size <= FULL_MAX_BYTES) break;
    }
    written.push({ item, fullPath, thumbPath: path.join(outDir, `${frameKey(item)}-thumb.webp`) });
  }
  const { kept, dropped } = distinctFrames(written, ({ fullPath }) => fs.readFileSync(fullPath));
  for (const { item, fullPath, thumbPath } of dropped) {
    console.log(`${entry.id}: ${frameKey(item)} is the same image as the frame before it; its step keeps its text and no picture`);
    fs.rmSync(fullPath);
    fs.rmSync(thumbPath);
  }
  for (const { fullPath, thumbPath } of kept) bytes += fs.statSync(fullPath).size + fs.statSync(thumbPath).size;
  fs.rmSync(publishedDir, { recursive: true, force: true });
  fs.renameSync(outDir, publishedDir);
  const repeats = new Set(dropped.map(({ item }) => frameKey(item)));
  return {
    walkthrough: withFrameSizes(
      buildWalkthroughEntries(
        entry.id,
        written.map(({ item }) => item),
        repeats,
      ),
      path.dirname(outRoot),
    ),
    sections: sectionTimes(timeline),
    bytes,
  };
}

export function main(argv = process.argv.slice(2)) {
  const { ids, sizesOnly, textOnly, awaitRecording } = parseArgs(argv);
  const list = loadPublishList();
  const entries = list.videos.filter((entry) => entry.videoId && (ids.length === 0 || ids.includes(entry.id)));
  for (const id of ids) {
    if (!entries.some((entry) => entry.id === id)) throw new Error(`No published entry with id ${id}`);
  }
  const failures = [];
  for (const entry of entries) {
    try {
      let built;
      if (sizesOnly) {
        // An entry waiting for its recording has no images to measure.
        if (entry.awaitingRecording) continue;
        built = { walkthrough: withFrameSizes(entry.walkthrough), bytes: 0, awaitingRecording: false };
      } else if (textOnly) {
        const script = fillScriptFromCells(JSON.parse(fs.readFileSync(path.resolve("videos", `${entry.id}.json`), "utf8")));
        built = { ...textWalkthrough(entry, script, { awaitRecording }), bytes: 0 };
      } else {
        built = { ...buildForEntry(entry), awaitingRecording: false };
      }
      const { walkthrough, sections, bytes, awaitingRecording } = built;
      entry.walkthrough = walkthrough;
      if (awaitingRecording) entry.awaitingRecording = true;
      else delete entry.awaitingRecording;
      if (sections && Object.keys(sections).length > 0) entry.sections = sections;
      else if (sections) delete entry.sections;
      savePublishList(list);
      copyVideosManifest();
      const waiting = awaitingRecording ? ", waiting for its recording" : "";
      console.log(`${entry.id}: ${walkthrough.length} scenes, ${(bytes / 1024).toFixed(0)} KB${waiting}`);
    } catch (error) {
      failures.push(error.message);
      console.error(error.message);
    }
  }
  savePublishList(list);
  copyVideosManifest();
  if (failures.length > 0) {
    throw new Error(`${failures.length} video(s) not built:\n${failures.join("\n")}`);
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
