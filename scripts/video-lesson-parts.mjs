#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-223 Cut a course video into one video for each lesson
// - **Use when:** a course video (videos/course-*.json) has been recorded, and the course page needs each lesson as a video of its own.
// - **Does:** video-lesson-parts.mjs reads a recording's timeline and its scene script, finds where each scene group with the same `lesson` starts and ends, and cuts the mp4 there. Each part has its own .vtt, timed from the part's start, transcript and capture manifest, named by the lesson's anchor on the course page. parts.json lists the parts with each one's start in the full video. The recording itself is not changed.
// - **Run:** `npm run video:record -- course-h-618-3583 simulator`, then `node scripts/video-lesson-parts.mjs target/videos/course-h-618-3583`
// - **Entry:** `scripts/video-lesson-parts.mjs`
// - **Files:** scripts/video-lesson-parts.mjs, scripts/lib/video/chapters.js, scripts/lib/video/encode.js, scripts/lib/video/captions.js, scripts/lib/video/workbookCells.js, videos/course-h-618-3583.json, app/unit-tests/video/courseScripts.test.js, app/unit-tests/video/lessonParts.test.js
// - **Keywords:** course video, lesson, chapter, cut, split, part video, bookkeeping course, ladder workbook
// - **Related:** OPS-88, OPS-140
// @end-capability

import fs from "node:fs";
import path from "node:path";
import { lessonParts } from "./lib/video/chapters.js";
import { transcriptOfChapter, vttBetween } from "./lib/video/captions.js";
import { encodePart, resolveFfmpegBinary } from "./lib/video/encode.js";
import { buildCaptureManifest, readPipelineVersion, writeCaptureManifest } from "./lib/video/pipelineVersion.js";

function main() {
  const [recordingDir] = process.argv.slice(2);
  if (!recordingDir) throw new Error("usage: node scripts/video-lesson-parts.mjs target/videos/<script name>");
  const name = path.basename(path.resolve(recordingDir));
  const recorded = (extension) => path.join(recordingDir, `${name}.${extension}`);
  const script = JSON.parse(fs.readFileSync(path.join("videos", `${name}.json`), "utf8"));
  const { steps } = JSON.parse(fs.readFileSync(recorded("timeline.json"), "utf8"));
  const parts = lessonParts(steps, script.scenes);
  if (parts.length === 0) throw new Error(`videos/${name}.json has no scene with a lesson`);

  const partsDir = path.join(recordingDir, "parts");
  fs.rmSync(partsDir, { recursive: true, force: true });
  fs.mkdirSync(partsDir, { recursive: true });
  const ffmpegBin = resolveFfmpegBinary();
  const vtt = fs.readFileSync(recorded("vtt"), "utf8");
  const transcript = fs.readFileSync(recorded("transcript.md"), "utf8");
  const pipelineVersion = readPipelineVersion(recorded("mp4"));
  for (const { lesson, label, startMs, endMs } of parts) {
    const part = (extension) => path.join(partsDir, `${lesson}.${extension}`);
    encodePart({ ffmpegBin, videoPath: recorded("mp4"), outputPath: part("mp4"), startMs, endMs, fps: script.fps });
    fs.writeFileSync(part("vtt"), vttBetween(vtt, startMs, endMs));
    fs.writeFileSync(part("transcript.md"), transcriptOfChapter(transcript, label));
    writeCaptureManifest(part("manifest.json"), buildCaptureManifest({ scriptName: name, pipelineVersion }));
    console.log(`${part("mp4")}: ${label}`);
  }
  fs.writeFileSync(path.join(partsDir, "parts.json"), `${JSON.stringify({ video: name, parts }, null, 2)}\n`);
}

main();
