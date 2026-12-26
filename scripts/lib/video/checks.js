// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/checks.js
//
// The acceptance checks from the site-video-capture design, section 10.1. Pure functions (no fs,
// no process.exit) so check-video-timings.js can run them and app/unit-tests/video/ can import
// them directly.

import { residualAfterWait } from "./pacing.js";
import { effectiveScaleFactor } from "./scriptSchema.js";
import { largestViewport } from "./sceneFrame.js";
import { drawsTimer } from "./waitPhase.js";

// --- resolution: the frame the recorder writes ---

/**
 * The frame size the recording should have: the widest and tallest viewport any scene uses (the
 * recorder sizes its frame to that, and a narrower scene sits inside it), times the scale factor.
 */
export function expectedFrameSize(script) {
  const viewport = largestViewport(script);
  const scaleFactor = effectiveScaleFactor(script);
  return { width: viewport.width * scaleFactor, height: viewport.height * scaleFactor };
}

/** A failure when the probed frame differs from expectedFrameSize, else nothing. */
export function checkResolution(probe, script) {
  const expected = expectedFrameSize(script);
  if (probe.width === expected.width && probe.height === expected.height) return [];
  return [{ check: "resolution", expected: `${expected.width}x${expected.height}`, actual: `${probe.width}x${probe.height}` }];
}

// --- no zoomed page: every frame shows the page at its own size ---

// The grid a frame is reduced to for this check. Both device scale factors in use (2 and 3) divide it.
export const ZOOM_GRID = { long: 192, short: 108 };
const ZOOM_NEIGHBOURS = [1, -1, 6, -6, 12, -12];
// Mean grey-level differences (0 to 255).
const ZOOM_MIN_DIFFERENCE = 1.5;
const ZOOM_MATCH_RATIO = 0.4;

export function zoomGridFor(script) {
  const { width, height } = largestViewport(script);
  return width >= height ? { width: ZOOM_GRID.long, height: ZOOM_GRID.short } : { width: ZOOM_GRID.short, height: ZOOM_GRID.long };
}

// How much less a frame, shrunk by the scale factor, differs from the top-left part of its
// neighbour than from the whole of it. A flat top-left part matches any flat frame, so its own
// spread counts as the least a match is measured against.
function isNeighbourEnlarged(frame, neighbour, { width, height }, scale) {
  const partWidth = width / scale;
  const partHeight = height / scale;
  const count = partWidth * partHeight;
  let partSum = 0;
  for (let y = 0; y < partHeight; y++) for (let x = 0; x < partWidth; x++) partSum += neighbour[y * width + x];
  const partMean = partSum / count;
  let enlarged = 0;
  let spread = 0;
  for (let y = 0; y < partHeight; y++) {
    for (let x = 0; x < partWidth; x++) {
      let sum = 0;
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) sum += frame[(y * scale + dy) * width + x * scale + dx];
      const part = neighbour[y * width + x];
      enlarged += Math.abs(sum / (scale * scale) - part);
      spread += Math.abs(part - partMean);
    }
  }
  let whole = 0;
  for (let i = 0; i < width * height; i++) whole += Math.abs(frame[i] - neighbour[i]);
  const least = Math.min(spread / count, whole / (width * height));
  return least > ZOOM_MIN_DIFFERENCE && enlarged / count < ZOOM_MATCH_RATIO * least;
}

/**
 * A failure for each run of frames that show a neighbouring frame's top-left part enlarged by the
 * device scale factor.
 * @param {Uint8Array} pixels - every frame of the video in order, one grey byte a cell of the grid
 * @param {{width: number, height: number}} grid
 * @param {{scale: number, fps: number}} options
 */
export function checkZoomedFrames(pixels, grid, { scale, fps }) {
  const size = grid.width * grid.height;
  const frameCount = Math.floor(pixels.length / size);
  const frameAt = (index) => pixels.subarray(index * size, (index + 1) * size);
  const failures = [];
  let runStart = null;
  for (let index = 0; index <= frameCount; index++) {
    const zoomed =
      index < frameCount &&
      ZOOM_NEIGHBOURS.some(
        (offset) =>
          index + offset >= 0 && index + offset < frameCount && isNeighbourEnlarged(frameAt(index), frameAt(index + offset), grid, scale),
      );
    if (zoomed && runStart === null) runStart = index;
    if (!zoomed && runStart !== null) {
      failures.push({
        check: "zoomedFrames",
        step: `${(runStart / fps).toFixed(2)}s`,
        expected: "the page at its own size",
        actual: `${index - runStart} frames enlarged ${scale} times`,
      });
      runStart = null;
    }
  }
  return failures;
}

// --- 10.1: timings match the config ---

export function checkTimings(timelineSteps, script) {
  const failures = [];
  for (const step of timelineSteps) {
    // An off-camera scene runs at zero pacing by design (scriptSchema's "offCamera") — its
    // recorded residual is deliberately not the configured one, so the formula this check
    // enforces does not apply to it.
    if (step.offCamera) continue;
    if (step.group === 2 || step.group === 3) {
      // A fast-forwarded scene captures at zero pacing, so the minResidualMs floor never applied.
      const pacingForStep = step.fastForward ? { ...script.pacing, minResidualMs: 0 } : script.pacing;
      const expectedResidual = residualAfterWait(step.configuredMs, step.waitMs, pacingForStep);
      const diff = Math.abs(expectedResidual - step.residualMs);
      if (diff > 60) {
        failures.push({
          step: `${step.sceneId}#${step.stepIndex}`,
          check: "residualAfterWait",
          expected: expectedResidual,
          actual: step.residualMs,
          toleranceMs: 60,
        });
      }
    }
  }
  return failures;
}

function assertHasField(step, field) {
  if (!(field in step)) {
    throw new Error(
      `timeline step ${step.sceneId}#${step.stepIndex} has no "${field}" field — re-record with the current site-video-capture.js`,
    );
  }
}

// The recorder reads a step's wait from one clock and arms the pill on another that starts a moment
// later, so a wait this close to the threshold can end on either side of it.
const TIMER_EDGE_MS = 20;

function stepOfRecord(record, script) {
  const step = script.scenes.find((scene) => scene.id === record.sceneId)?.steps[record.stepIndex];
  if (!step) {
    throw new Error(`the script has no step ${record.sceneId}#${record.stepIndex}, which the timeline names: record the script again`);
  }
  return step;
}

// A step can only draw the timer overlay while its own document is still on screen, so the
// expected count is steps with a long wait that did NOT navigate; navigated is the ground truth
// for that, not the action name. A step with no words for the pill draws none, however long it
// waits. A timer that did appear must line up with its own long wait.
export function checkTimerMarkers(timelineSteps, overlayEvents, script) {
  for (const step of timelineSteps) {
    assertHasField(step, "navigated");
    assertHasField(step, "timerShown");
  }
  const failures = [];
  // An off-camera step never arms the timer overlay (it has no captured frame to arm it on), so
  // a long wait there is not a marker this check should expect.
  const { timerThresholdMs } = script.pacing;
  const expectedCount = timelineSteps.filter((s) => {
    if (s.offCamera || s.navigated !== false) return false;
    return s.timerShown || (s.waitMs > timerThresholdMs + TIMER_EDGE_MS && drawsTimer(stepOfRecord(s, script)));
  }).length;
  const actualCount = overlayEvents.filter((e) => e.type === "timerStart").length;
  if (actualCount < expectedCount) {
    failures.push({ check: "timerMarkers", expected: `>= ${expectedCount}`, actual: actualCount });
  }
  for (const step of timelineSteps) {
    if (step.offCamera) continue;
    if (step.timerShown && step.waitMs < timerThresholdMs - TIMER_EDGE_MS) {
      failures.push({
        check: "timerShownWithoutLongWait",
        step: `${step.sceneId}#${step.stepIndex}`,
        expected: `waitMs > ${timerThresholdMs}`,
        actual: step.waitMs,
      });
    }
  }
  return failures;
}

export function checkTypingCadence(overlayEvents, script) {
  const typeEvents = overlayEvents.filter((e) => e.type === "typeChar").map((e) => e.t);
  if (typeEvents.length < 2) return [];
  const intervals = [];
  for (let i = 1; i < typeEvents.length; i++) {
    const gap = typeEvents[i] - typeEvents[i - 1];
    if (gap > 0 && gap < script.pacing.perCharMs * 5) intervals.push(gap); // drop cross-step gaps
  }
  if (intervals.length === 0) return [];
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const diff = Math.abs(mean - script.pacing.perCharMs);
  if (diff > 25) {
    return [{ check: "typingCadence", expected: script.pacing.perCharMs, actual: Math.round(mean), toleranceMs: 25 }];
  }
  return [];
}
