// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/waitPhase.js
//
// Brackets exactly a step's real wait — a network round trip, an identity provider redirect —
// with the timer pill and the wait-compression clock. Arming at the step's own start instead
// would catch the pointer animation and click ripple that precede a click, or the on-screen
// typing and clicking a journey action does before its own round trip, and show the pill for
// those instead of for an actual wait. An action with no real wait to report never calls run(),
// so the pill never arms for it.

import { timerStart, timerSetCompressing, timerStop } from "./overlay.js";

// The actions whose handler wraps a real wait in ctx.waitPhase. createWaitPhase arms the timer
// pill only for these, so a handler that calls ctx.waitPhase and is missing here never shows it.
export const WAIT_CAPABLE_ACTIONS = new Set([
  "goto",
  "click",
  "await",
  "companiesHouseAskAgain",
  "login",
  "hostedUiLogin",
  "consent",
  "ensureBundle",
  "createPass",
  "hmrcAuthorise",
  "companiesHouseAuthorise",
  "sheetSave",
]);

// What an action always waits for, whatever its step says.
const WAITS_FOR = { sheetSave: "Saving the workbook" };

// The words on the timer pill: the step's own label, else its caption, else what its action always
// waits for. A step with none of them shows no pill, since an action name such as "click" means
// nothing to a viewer.
export function timerLabelFor(step) {
  return step.label || step.caption || WAITS_FOR[step.action] || null;
}

// Whether a wait of this step past the threshold draws the timer pill. The recorder and the acceptance
// check both ask here, so the check expects a marker only where the recorder draws one.
export function drawsTimer(step) {
  return WAIT_CAPABLE_ACTIONS.has(step.action) && timerLabelFor(step) !== null;
}

export function createWaitPhase(page, step, unscaledPacing, capture, supportsTimer) {
  let shown = false;
  const label = drawsTimer(step) ? timerLabelFor(step) : null;

  async function run(fn) {
    if (!supportsTimer) return fn();
    let compressing = false;
    // A wait phase that spans a same-URL reload (ensureBundle's pass-granting round trip does
    // one) can have the threshold land in the narrow window where the old document is gone and
    // the new one hasn't parsed yet — the timerStart call silently drops on a destroyed
    // execution context. The pill state (shown/compressing) already survives that in this
    // closure; re-asserting it against the page once the reload's own load event fires puts the
    // same state back in front of a document that is definitely ready, so the overlay's event
    // log always ends up with the marker the acceptance check counts.
    const reassertOnLoad = () => {
      if (shown) timerStart(page, label, unscaledPacing.timerFullScaleMs).catch(() => {});
      if (shown && compressing) timerSetCompressing(page, true).catch(() => {});
    };
    page.on("load", reassertOnLoad);
    const showTimer = label
      ? setTimeout(() => {
          shown = true;
          timerStart(page, label, unscaledPacing.timerFullScaleMs).catch(() => {});
        }, unscaledPacing.timerThresholdMs)
      : null;
    const compressTimer = setTimeout(() => {
      compressing = true;
      capture?.setCompression(true, unscaledPacing.waitCompressionFactor);
      if (shown) timerSetCompressing(page, true).catch(() => {});
    }, unscaledPacing.waitCompressionAfterMs);
    try {
      return await fn();
    } finally {
      page.off("load", reassertOnLoad);
      clearTimeout(showTimer);
      clearTimeout(compressTimer);
      if (compressing) {
        capture?.setCompression(false);
        if (shown) await timerSetCompressing(page, false).catch(() => {});
      }
      if (shown) await timerStop(page).catch(() => {});
    }
  }

  return {
    run,
    get shown() {
      return shown;
    },
  };
}
