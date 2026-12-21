// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/stepStill.js
//
// The card-free still of a captioned step. The recorder writes one beside the recording at the
// moment the step's action ends, with the card and the drawn pointer hidden by a style that applies
// to the screenshot only, so the page is exactly as the action left it and shows no later step's
// result. The walkthrough cutter reads these stills in preference to sampling the recording, which
// has no card-free moment when the next step's card follows at once.

import fs from "fs";
import path from "path";

export const HEADLINE_CARD_ATTRIBUTE = "data-svc-headline";
export const CHAPTER_LABEL_ATTRIBUTE = "data-svc-chapter";
export const POINTER_ATTRIBUTE = "data-svc-pointer";
export const WAIT_TIMER_ATTRIBUTE = "data-svc-timer";
export const HEARTBEAT_ATTRIBUTE = "data-svc-heartbeat";
export const BANNER_ATTRIBUTE = "data-svc-banner";
export const END_CARD_ATTRIBUTE = "data-svc-endcard";
// The chapter label sits at the left of the viewport and a long chapter name runs into the content column.
// The drawn pointer, its ring and its trail sit on the field a step names, and would cover the figure a caption reads.
// The wait timer fades out over the next step's start, so a still taken then catches it part-way.
// The heartbeat pixel sits in the top-left corner, which a step still does not crop.
// The banner and the end card speak to a viewer of the video, and the guide's reader has the link already.
const OVERLAY_SELECTOR = [
  HEADLINE_CARD_ATTRIBUTE,
  CHAPTER_LABEL_ATTRIBUTE,
  POINTER_ATTRIBUTE,
  WAIT_TIMER_ATTRIBUTE,
  HEARTBEAT_ATTRIBUTE,
  BANNER_ATTRIBUTE,
  END_CARD_ATTRIBUTE,
]
  .map((attribute) => `[${attribute}]`)
  .join(", ");
const HIDE_OVERLAY_TEXT = `${OVERLAY_SELECTOR} { visibility: hidden !important; }`;

/**
 * Makes a run's stills directory empty, so the walkthrough cutter can only find the stills this run
 * writes: a still left by an earlier recording of the scene would otherwise stand in for a step this
 * run did not photograph. Failure stills (FAILED-<scene>-<step>.png) are written after this, so a
 * failing step of this run keeps its still.
 * @param {string} stillsDir - the run's stills directory
 */
export function prepareStillsDir(stillsDir) {
  fs.rmSync(stillsDir, { recursive: true, force: true });
  fs.mkdirSync(stillsDir, { recursive: true });
}

/** The file name of a step's card-free still, inside the recording's stills directory. */
export function stepStillName(sceneId, stepIndex) {
  return `step-${sceneId}-${stepIndex}.png`;
}

/**
 * Writes the page as it stands now, with the headline card, the chapter label, the drawn pointer, the wait timer and the heartbeat pixel hidden, as the step's still,
 * or only the clip's part of it when the step crops its still.
 * The cards are hidden by inline style on the elements, then restored, so a page whose content security
 * policy refuses an injected style sheet (the Collabora editor) still gives a card-free still.
 */
export async function writeCardFreeStill(page, stillsDir, sceneId, stepIndex, clip = null) {
  fs.mkdirSync(stillsDir, { recursive: true });
  const selector = OVERLAY_SELECTOR;
  await page.evaluate((cardSelector) => {
    for (const element of document.querySelectorAll(cardSelector)) {
      element.dataset.svcPriorVisibility = element.style.visibility;
      element.style.setProperty("visibility", "hidden", "important");
    }
  }, selector);
  try {
    await page.screenshot({
      path: path.join(stillsDir, stepStillName(sceneId, stepIndex)),
      style: HIDE_OVERLAY_TEXT,
      ...(clip ? { clip } : {}),
    });
  } finally {
    await page.evaluate((cardSelector) => {
      for (const element of document.querySelectorAll(cardSelector)) {
        element.style.visibility = element.dataset.svcPriorVisibility || "";
        delete element.dataset.svcPriorVisibility;
      }
    }, selector);
  }
}

/**
 * The still to cut a walkthrough frame from, or null when the recording has none for it.
 * A frame of one step uses that step's still. A frame of a whole scene uses the still of the
 * last step of the scene that has one, because the frame shows the page as the scene left it.
 *
 * @param {string} stillsDir the recording's stills directory
 * @param {{scene: string, step?: number}} item a walkthrough plan item
 * @param {number} sceneStepCount how many steps the scene has
 * @param {(file: string) => boolean} [exists]
 */
export function findStepStill(stillsDir, item, sceneStepCount, exists = fs.existsSync) {
  const indexes = item.step === undefined ? Array.from({ length: sceneStepCount }, (_, i) => sceneStepCount - 1 - i) : [item.step];
  for (const index of indexes) {
    const candidate = path.join(stillsDir, stepStillName(item.scene, index));
    if (exists(candidate)) return candidate;
  }
  return null;
}
