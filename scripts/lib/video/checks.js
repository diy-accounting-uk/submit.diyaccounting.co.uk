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

// A step can only draw the timer overlay while its own document is still on screen, so the
// expected count is steps with a long wait that did NOT navigate; navigated is the ground truth
// for that, not the action name. A timer that did appear must line up with its own long wait.
export function checkTimerMarkers(timelineSteps, overlayEvents, script) {
  for (const step of timelineSteps) {
    assertHasField(step, "navigated");
    assertHasField(step, "timerShown");
  }
  const failures = [];
  // An off-camera step never arms the timer overlay (it has no captured frame to arm it on), so
  // a long wait there is not a marker this check should expect.
  const expectedCount = timelineSteps.filter(
    (s) => s.waitMs > script.pacing.timerThresholdMs && s.navigated === false && !s.offCamera,
  ).length;
  const actualCount = overlayEvents.filter((e) => e.type === "timerStart").length;
  if (actualCount < expectedCount) {
    failures.push({ check: "timerMarkers", expected: `>= ${expectedCount}`, actual: actualCount });
  }
  for (const step of timelineSteps) {
    if (step.offCamera) continue;
    if (step.timerShown && !(step.waitMs > script.pacing.timerThresholdMs)) {
      failures.push({
        check: "timerShownWithoutLongWait",
        step: `${step.sceneId}#${step.stepIndex}`,
        expected: `waitMs > ${script.pacing.timerThresholdMs}`,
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
