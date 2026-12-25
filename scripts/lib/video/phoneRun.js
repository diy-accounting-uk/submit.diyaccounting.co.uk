// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/phoneRun.js
//
// A run with --phone plays a desktop scene script at a phone's layout: 390x844 CSS pixels, touch,
// and 3 device pixels to each CSS pixel, so its frames are 1170x2532.

export const PHONE_FRAME = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 };

/** The options that make a browser context a phone: the page's own viewport tag applies, and it answers to touch. */
export const PHONE_CONTEXT = { ...PHONE_FRAME, isMobile: true, hasTouch: true };

/** Whether the scene fills or reads a workbook in the spreadsheet editor. */
export function drivesWorkbook(scene) {
  return scene.steps.some((step) => step.action.startsWith("sheet"));
}

/**
 * The script as a phone run plays it: every scene at the phone's viewport. A scene that fills a
 * workbook still runs, because a later scene can drop the saved package on a page, but off camera:
 * the spreadsheet editor has no phone layout of the sheet to show.
 */
export function phoneScript(script) {
  return {
    ...script,
    ...PHONE_FRAME,
    frame: "portrait",
    scenes: script.scenes.map(({ viewport: _desktopViewport, ...scene }) =>
      drivesWorkbook(scene) ? { ...scene, offCamera: true } : scene,
    ),
  };
}
