// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Actions whose handler resolves a real target and moves the pointer to it (actions.js's
// pointAndReturnRect) — the only ones that can hand a headline its target's actual box through
// ctx.onTargetRect.
export const TARGET_RECT_ACTIONS = new Set([
  "click",
  "point",
  "type",
  "fill",
  "select",
  "dropFile",
  "highlight",
  "picture",
  "sheetCell",
  "sheetType",
  "sheetPoint",
]);

// When a step's headline goes up:
// - "target": once the action's target box is known (TARGET_RECT_ACTIONS);
// - "after": once the action is done, against no target. A scroll moves the page under the tag,
//   so a tag placed before it lands on whatever the scroll brings up;
// - "navigation": a goto's headline waits for the new document;
// - "before": every other action, against no target.
export function headlineMoment(action) {
  if (TARGET_RECT_ACTIONS.has(action)) return "target";
  if (action === "scroll") return "after";
  if (action === "goto") return "navigation";
  return "before";
}
