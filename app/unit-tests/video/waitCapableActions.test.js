// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/waitCapableActions.test.js
//
// The capture arms the timer pill for a step only when its action is in WAIT_CAPABLE_ACTIONS.
// A handler that wraps its wait in ctx.waitPhase but is missing from the set waits on camera
// with no timer, and check-video-timings.js then fails the recording.

import { describe, test, expect, vi } from "vitest";
import fs from "node:fs";
import { EventEmitter } from "node:events";

vi.mock("../../../scripts/lib/video/overlay.js", () => ({
  timerStart: vi.fn().mockResolvedValue(undefined),
  timerSetCompressing: vi.fn().mockResolvedValue(undefined),
  timerStop: vi.fn().mockResolvedValue(undefined),
}));

const overlay = await import("../../../scripts/lib/video/overlay.js");
const { createWaitPhase, WAIT_CAPABLE_ACTIONS } = await import("../../../scripts/lib/video/waitPhase.js");
const { executeAction } = await import("../../../scripts/lib/video/actions.js");

const pacing = { timerThresholdMs: 20, timerFullScaleMs: 5000, waitCompressionAfterMs: 1000, waitCompressionFactor: 8 };

// The handler names that call ctx.waitPhase themselves, read from actions.js, mapped to the
// action names HANDLERS gives them.
function actionsThatCallWaitPhase() {
  const source = fs.readFileSync("scripts/lib/video/actions.js", "utf8");
  const callers = new Set();
  let current = null;
  for (const line of source.split("\n")) {
    const declared = /^(?:async )?function (\w+)\(/.exec(line);
    if (declared) current = declared[1];
    if (current && line.includes("ctx.waitPhase(")) callers.add(current);
  }
  const handlers = /const HANDLERS = \{([\s\S]*?)\n\};/.exec(source)[1];
  return [...handlers.matchAll(/^\s+(\w+): (\w+),$/gm)].filter(([, , fn]) => callers.has(fn)).map(([, action]) => action);
}

describe("WAIT_CAPABLE_ACTIONS", () => {
  test("holds every action whose handler wraps its wait in ctx.waitPhase", () => {
    const actions = actionsThatCallWaitPhase();
    expect(actions).toContain("sheetSave");
    expect(actions.filter((action) => !WAIT_CAPABLE_ACTIONS.has(action))).toEqual([]);
  });

  test.each([
    ["its caption", { caption: "Save the workbook." }, "Save the workbook."],
    ["words of its own when it has no caption", {}, "Saving the workbook"],
  ])("a sheetSave that waits past the threshold shows the timer with %s", async (_words, fields, label) => {
    vi.clearAllMocks();
    const page = new EventEmitter();
    page.evaluate = () => new Promise((resolve) => setTimeout(resolve, pacing.timerThresholdMs * 3));
    const step = { action: "sheetSave", ...fields };
    const waitPhase = createWaitPhase(page, step, pacing, null, WAIT_CAPABLE_ACTIONS.has(step.action));
    const result = await executeAction(page, step, { sceneId: "save", stepIndex: 0, waitPhase: waitPhase.run });
    expect(result.waitMs).toBeGreaterThan(pacing.timerThresholdMs);
    expect(waitPhase.shown).toBe(true);
    expect(overlay.timerStart).toHaveBeenCalledExactlyOnceWith(page, label, pacing.timerFullScaleMs);
    expect(overlay.timerStop).toHaveBeenCalledTimes(1);
  });
});
