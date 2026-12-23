// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-90 Encode captured video frames and captions
// - **Use when:** a recorded scene's raw frames need encoding to video and its captions need generating to match.
// - **Does:** encode.js builds the ffmpeg concat-demuxer manifest from the frame ledger capture.js writes, and shells out to ffmpeg, via ffmpeg-static, to produce constant-fps H.264 output. captions.js generates the WebVTT and transcript from the same step record, so the SC 1.2.1 text alternative always matches the built video. playwright-video-reporter.js copies a Playwright test's recorded video to a stable path for downstream tooling.
// - **Run:** no command; see Does and Entry
// - **Entry:** `scripts/lib/video/encode.js`; `scripts/lib/video/captions.js`; `scripts/playwright-video-reporter.js`
// - **Files:** scripts/lib/video/encode.js, scripts/lib/video/captions.js, app/unit-tests/video/encode.test.js, app/unit-tests/video/captions.test.js, scripts/playwright-video-reporter.js
// - **Keywords:** ffmpeg, video encode, webvtt, transcript, captions, sc 1.2.1, concat demuxer
// - **Related:** OPS-88, OPS-91
// @end-capability

// scripts/lib/video/encode.js
//
// The concat manifest and the ffmpeg encode from design section 6. buildManifest is pure (no
// I/O) so it is unit-tested directly; everything else here shells out to the ffmpeg binary
// resolved from ffmpeg-static, falling back to `ffmpeg` on PATH — see design section 11 choice 4.

import { spawnSync } from "child_process";
import fs from "fs";
import { createRequire } from "module";

// ffmpeg-static is an optional dependency: a failed binary download leaves the package absent or
// exporting null. It is a CommonJS module exporting the binary path as module.exports.
const requireModule = createRequire(import.meta.url);
function loadFfmpegStaticPath() {
  try {
    return requireModule("ffmpeg-static");
  } catch {
    return null;
  }
}

export function frameFileName(index) {
  return `${String(index).padStart(6, "0")}.jpg`;
}

// frames: [{ index, tMs }] in capture order, tMs measured from the first frame. Each entry's
// duration is the gap to the next frame; the last entry's duration is finalHoldMs. The concat
// demuxer needs the last file repeated once more with no duration line, or its duration is
// ignored (https://svn.ffmpeg.org/ffmpeg-formats.html).
export function buildManifest(frames, finalHoldMs, framesDir = "frames") {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error("buildManifest: at least one frame is required");
  }
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const fileName = `${framesDir}/${frameFileName(frame.index)}`;
    const durationMs = i < frames.length - 1 ? frames[i + 1].tMs - frame.tMs : finalHoldMs;
    if (durationMs < 0) {
      throw new Error(`buildManifest: frame ${frame.index} has a negative duration (${durationMs}ms) — timestamps are out of order`);
    }
    lines.push(`file '${fileName}'`);
    lines.push(`duration ${(durationMs / 1000).toFixed(6)}`);
  }
  const last = frames[frames.length - 1];
  lines.push(`file '${framesDir}/${frameFileName(last.index)}'`);
  return lines.join("\n") + "\n";
}

export function writeManifest(manifestPath, frames, finalHoldMs, framesDir) {
  fs.writeFileSync(manifestPath, buildManifest(frames, finalHoldMs, framesDir));
}

// Picks the ffmpeg-static binary when it exists, else `ffmpeg` on PATH, else throws a message that
// names the fix. staticPathExists and pathHasFfmpeg are passed in so the choice is testable.
export function chooseFfmpegBinary({ staticPath, staticPathExists, pathHasFfmpeg }) {
  if (staticPath && staticPathExists) return staticPath;
  if (pathHasFfmpeg) return "ffmpeg";
  throw new Error(
    "No ffmpeg binary: the optional ffmpeg-static package is missing or has no binary (its download failed or was skipped) and ffmpeg is not on PATH. Run npm ci again with GitHub releases reachable, or install ffmpeg.",
  );
}

export function resolveFfmpegBinary() {
  const staticPath = loadFfmpegStaticPath();
  return chooseFfmpegBinary({
    staticPath,
    staticPathExists: Boolean(staticPath) && fs.existsSync(staticPath),
    pathHasFfmpeg: spawnSync("ffmpeg", ["-version"], { encoding: "utf8" }).status === 0,
  });
}

function runOrThrow(bin, args, opts = {}) {
  const result = spawnSync(bin, args, { encoding: "utf8", ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${bin} ${args.join(" ")} exited ${result.status}\n${result.stderr || result.stdout}`);
  }
  return result;
}

// The encode command from design section 6.2: constant frame rate, H.264 High, a closed GOP at
// half the frame rate, two B-frames, CABAC, BT.709 tags, faststart. No overlay is drawn by
// ffmpeg — everything visible was already drawn in the page, so it survives into the stills too.
//
// crf 22, preset medium, -tune animation is the measured default for this content. On the first 30
// seconds of a 3840x2160, 30fps simulator capture of videos/view-liabilities.json (470 captured
// frames, JPEG screencast source), against a crf 12 / preset slow encode:
//
//   crf 12 slow    14.4 MB   SSIM 1.0000 (reference)   184 s to encode (machine loaded)
//   crf 18 slow     9.7 MB   SSIM 0.99955              101 s
//   crf 22 slow     7.2 MB   SSIM 0.99915               29 s
//   crf 22 medium   7.4 MB   SSIM 0.99914               18 s
//   crf 26 medium   5.4 MB   SSIM 0.99847               16 s
//
// crf 22 medium halves the file and encodes ten times faster at an SSIM still above 0.999. The
// size target is 2 Mbps of video for screen content (about 30 MB per two minutes), against the
// 35 to 45 Mbps YouTube suggests for 4K camera footage; YouTube re-encodes every upload to VP9
// regardless, so a cleaner-than-needed source only costs upload time. The resolution stays at
// the frames' own captured size (the CSS viewport times deviceScaleFactor) so YouTube's 4K tier
// keeps a 4K source. A scene laid out at a narrower viewport than the frame sits centred in it at
// its own proportions. The rest follows YouTube's recommended upload settings: H.264 High, CABAC,
// closed GOP of half the frame rate, BT.709, yuv420p, faststart.
function x264Args({ fps, crf, preset, tune }) {
  const gop = String(Math.round(fps / 2));
  return [
    ...["-c:v", "libx264", "-profile:v", "high", "-preset", preset, "-tune", tune, "-crf", String(crf)],
    ...["-g", gop, "-keyint_min", gop, "-sc_threshold", "0", "-bf", "2", "-coder", "1"],
    ...["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"],
  ];
}

export function buildEncodeArgs({ manifestPath, outputPath, fps, width, height, crf = 22, preset = "medium", tune = "animation" }) {
  return [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    manifestPath,
    "-vsync",
    "cfr",
    "-r",
    String(fps),
    "-vf",
    `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p`,
    ...x264Args({ fps, crf, preset, tune }),
    "-movflags",
    "+faststart",
    outputPath,
  ];
}

export function encodeVideo({ ffmpegBin, ...options }) {
  return runOrThrow(ffmpegBin, buildEncodeArgs(options));
}

// One stretch of an encoded video as a video of its own. The frames are encoded again, because a
// copied stream can start only at a key frame, up to half a second from the chapter mark. A silent
// recording has no audio stream, so the audio map is optional.
export function buildPartArgs({ videoPath, outputPath, startMs, endMs, fps, crf = 22, preset = "medium", tune = "animation" }) {
  return [
    ...["-y", "-ss", (startMs / 1000).toFixed(3)],
    ...(endMs === null ? [] : ["-t", ((endMs - startMs) / 1000).toFixed(3)]),
    ...["-i", videoPath, "-map", "0:v:0", "-map", "0:a:0?"],
    ...x264Args({ fps, crf, preset, tune }),
    ...["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outputPath],
  ];
}

export function encodePart({ ffmpegBin, ...options }) {
  return runOrThrow(ffmpegBin, buildPartArgs(options));
}

// A 3-across montage of the per-scene stills, so the operator reviews one image instead of nine.
// The tile filter reads consecutive frames of a single stream, so the stills are concatenated
// into one stream first; feeding tile several inputs directly draws only the first of them. Each
// still is fitted into one cell first, because a scene with its own viewport writes a still of
// another size and concat needs one size.
export function buildContactSheetArgs({ stillPaths, outputPath, cellWidth, cellHeight, columns = 3 }) {
  if (stillPaths.length === 0) throw new Error("buildContactSheet: no stills to tile");
  const rows = Math.ceil(stillPaths.length / columns);
  const cells = stillPaths.map(
    (_, index) =>
      `[${index}:v]scale=${cellWidth}:${cellHeight}:force_original_aspect_ratio=decrease,pad=${cellWidth}:${cellHeight}:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1[c${index}]`,
  );
  const joined = stillPaths.map((_, index) => `[c${index}]`).join("");
  return [
    "-y",
    ...stillPaths.flatMap((p) => ["-i", p]),
    "-filter_complex",
    `${cells.join(";")};${joined}concat=n=${stillPaths.length}:v=1:a=0,tile=${columns}x${rows}`,
    "-frames:v",
    "1",
    outputPath,
  ];
}

export function buildContactSheet({ ffmpegBin, ...options }) {
  return runOrThrow(ffmpegBin, buildContactSheetArgs(options));
}

// design: VID5 narration. clips: [{ path, startMs }] in any order, one mp3 per captioned step.
// adelay pads the start of each clip with silence up to its own startMs; amix sums the delayed
// tracks, so every gap where nothing is speaking is silence rather than a clip sliding forward
// to fill it. normalize=0 because amix otherwise divides each clip by the number of tracks still
// running, which makes the first clip the quietest and the last one full level. Pure argument-building (no fs, no spawn) so the filter graph is unit-tested
// without ffmpeg; muxNarrationArgs and the two ffmpeg calls below are what actually run it.
export function buildNarrationMixArgs({ clips, outputPath }) {
  if (!Array.isArray(clips) || clips.length === 0) {
    throw new Error("buildNarrationMixArgs: at least one narration clip is required");
  }
  const inputs = clips.flatMap((clip) => ["-i", clip.path]);
  const delayed = clips.map((clip, index) => `[${index}:a]adelay=${Math.max(0, Math.round(clip.startMs))}:all=1[a${index}]`);
  const mixInputs = clips.map((_, index) => `[a${index}]`).join("");
  const filter = `${delayed.join(";")};${mixInputs}amix=inputs=${clips.length}:duration=longest:dropout_transition=0:normalize=0[aout]`;
  return ["-y", ...inputs, "-filter_complex", filter, "-map", "[aout]", outputPath];
}

export function mixNarrationTrack({ ffmpegBin, clips, outputPath }) {
  return runOrThrow(ffmpegBin, buildNarrationMixArgs({ clips, outputPath }));
}

// design: VID5 narration. Adds the mixed narration track to the silent video as its AAC audio
// stream, re-encoding no video frame -- -c:v copy keeps the H.264 stream buildManifest and
// encodeVideo already produced untouched. The video sets the duration: a fast-forwarded scene has
// no narration, so the mix can end early and -shortest would cut real frames. This remux writes
// the shipped file, so it repeats +faststart.
export function muxNarrationArgs({ videoPath, narrationTrackPath, outputPath }) {
  return [
    "-y",
    "-i",
    videoPath,
    "-i",
    narrationTrackPath,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    outputPath,
  ];
}

export function muxNarration({ ffmpegBin, videoPath, narrationTrackPath, outputPath }) {
  return runOrThrow(ffmpegBin, muxNarrationArgs({ videoPath, narrationTrackPath, outputPath }));
}
