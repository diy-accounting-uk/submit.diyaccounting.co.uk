// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/narration.js
//
// Per-caption narration audio from Amazon Polly (design: VID5), through @aws-sdk/client-polly's
// PollyClient. audioDurationMs reads the clip back with ffmpeg's own probe (this repo already
// depends on ffmpeg-static; adding ffprobe-static just to read a duration would be a second
// binary for one number).
//
// synthesizeSpeech and audioDurationMs are the only two functions here that leave the process —
// a real Polly SynthesizeSpeech call and a real ffmpeg probe. Everything the capture does with
// their results (deciding how long to hold a caption, laying clips onto the timeline) is pure
// arithmetic, tested without either.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { isFastForward } from "./fastForward.js";

// Neural British English voices Amazon Polly offers today (aws polly describe-voices
// --language-code en-GB): Emma and Amy (female, neural), Brian and Arthur (male, neural), Brian
// and Amy also carry the newer generative engine. Amy is the default: a neural voice, not the
// older standard engine, per the row's own requirement, and a common, natural-sounding choice.
export const DEFAULT_VOICE_ID = "Amy";
export const DEFAULT_ENGINE = "neural";

const POLLY_CHILD_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "pollySynthesizeChild.mjs");
const NARRATION_RETRY_ATTEMPTS = 8;

// A caption's speech, in a child process of its own — see pollySynthesizeChild.mjs for why: the
// same in-process PollyClient call fails reliably alongside this capture script's other
// concurrent work (a local server, dynalite, a screencast-recording browser), and a fresh process
// carries none of whatever that concurrent work leaves broken. Retries (each a new process) cover
// an ordinary transient failure — throttling, a dropped connection — on top of that.
function synthesizeSpeechInChildProcess({ text, outputPath, voiceId, engine, sceneId }) {
  const region = process.env.AWS_REGION || "eu-west-2";
  let lastError;
  for (let attempt = 1; attempt <= NARRATION_RETRY_ATTEMPTS; attempt += 1) {
    const result = spawnSync(process.execPath, [POLLY_CHILD_SCRIPT], {
      env: {
        ...process.env,
        POLLY_TEXT: text,
        POLLY_OUTPUT_PATH: outputPath,
        POLLY_VOICE_ID: voiceId,
        POLLY_ENGINE: engine,
        POLLY_REGION: region,
      },
      encoding: "utf8",
      // Backstop for the child's own 20s watchdog: if that never fires (its event loop wedged
      // rather than merely waiting on the network), this still bounds the wait.
      timeout: 30000,
      killSignal: "SIGKILL",
    });
    if (result.status === 0) return;
    lastError = new Error((result.stderr || result.error?.message || `pollySynthesizeChild exited ${result.status}`).trim());
  }
  throw new Error(`narration failed for scene "${sceneId ?? "unknown"}" (Polly SynthesizeSpeech): ${lastError.message}`, {
    cause: lastError,
  });
}

// Synthesises one caption's speech and writes it to outputPath, one Polly call per caption.
// Credentials and region come from the ambient AWS environment — env vars, or the role
// video-capture.yml's OIDC steps assume — resolved by the SDK's own default provider chain, the
// same chain the CLI it replaces used. sceneId names the scene in the thrown error when Polly
// rejects the call (missing credentials, throttling, a bad voice id) — nothing else here says
// which caption failed.
//
// A caller-supplied client (only ever a test double here) calls Polly in this process directly;
// with none given, the real path runs in a child process instead (see above).
export async function synthesizeSpeech({ text, outputPath, voiceId = DEFAULT_VOICE_ID, engine = DEFAULT_ENGINE, sceneId, client }) {
  if (!client) {
    synthesizeSpeechInChildProcess({ text, outputPath, voiceId, engine, sceneId });
    return;
  }
  let response;
  try {
    response = await client.send(
      new SynthesizeSpeechCommand({
        Text: text,
        VoiceId: voiceId,
        Engine: engine,
        OutputFormat: "mp3",
      }),
    );
  } catch (error) {
    throw new Error(`narration failed for scene "${sceneId ?? "unknown"}" (Polly SynthesizeSpeech): ${error.message}`, { cause: error });
  }
  const audio = await response.AudioStream.transformToByteArray();
  fs.writeFileSync(outputPath, audio);
}

// The file of one caption's clip, named from the words, the voice and the engine that make its
// sound. An output folder keeps the clips of its earlier takes, and a name from the caption's
// position would give a changed script the words of another caption.
export function narrationClipPath({ narrationDir, text, voiceId = DEFAULT_VOICE_ID, engine = DEFAULT_ENGINE }) {
  const digest = crypto
    .createHash("sha256")
    .update(JSON.stringify([voiceId, engine, text]))
    .digest("hex");
  return path.join(narrationDir, `caption-${digest.slice(0, 16)}.mp3`);
}

// The path of a caption's clip, synthesised only when the folder does not hold it: each Polly call
// costs money, and the same words in the same voice sound the same.
export async function ensureNarrationClip({ narrationDir, text, sceneId, voiceId = DEFAULT_VOICE_ID, engine = DEFAULT_ENGINE, client }) {
  const outputPath = narrationClipPath({ narrationDir, text, voiceId, engine });
  if (!fs.existsSync(outputPath)) await synthesizeSpeech({ text, outputPath, voiceId, engine, sceneId, client });
  return outputPath;
}

// Every line a run speaks, in order: the captions and caption steps that are neither off camera
// nor fast-forwarded, which the capture's scene loop holds for.
export function narrationRequestsFor(script, selectedSceneIds) {
  const requests = [];
  for (const scene of script.scenes) {
    if (scene.offCamera === true) continue;
    for (const step of scene.steps) {
      if (isFastForward(scene, step, selectedSceneIds)) continue;
      if (step.action === "caption") requests.push({ text: step.text, sceneId: scene.id });
      else if (step.caption) requests.push({ text: step.caption, sceneId: scene.id });
    }
  }
  return requests;
}

// Puts every clip a run needs in the folder, one at a time, before the run starts its browser and
// local server: see the call site for why.
export async function prefetchNarration(script, selectedSceneIds, narrationDir, { client } = {}) {
  for (const { text, sceneId } of narrationRequestsFor(script, selectedSceneIds)) {
    await ensureNarrationClip({ narrationDir, text, sceneId, client });
  }
}

// Parses ffmpeg's own stderr probe line ("Duration: 00:00:03.45, ...") rather than shelling out
// to a separate ffprobe binary this repo does not otherwise depend on — ffmpeg prints it for
// any input, with or without an output, and exits non-zero for want of one, so the duration is
// read from stderr regardless of that exit code.
const DURATION_PATTERN = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/;

export function audioDurationMs(ffmpegBin, filePath) {
  const result = spawnSync(ffmpegBin, ["-i", filePath], { encoding: "utf8" });
  const match = DURATION_PATTERN.exec(result.stderr || "");
  if (!match) throw new Error(`audioDurationMs: could not read a duration from ffmpeg's probe of ${filePath}`);
  const [, hours, minutes, seconds] = match;
  return Math.round((Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000);
}
