// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/pictureAction.test.js
//
// The picture action shows a still picture in the frame, in place of a page that the recorder cannot open: whole on a dark
// background, then with the camera on the step's zoom rectangle.

import path from "node:path";
import { describe, test, expect, vi } from "vitest";
import { executeAction } from "../../../scripts/lib/video/actions.js";
import { PICTURE_TOP_STRIP_PX, placePicture } from "../../../scripts/lib/video/picturePlacement.js";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import handoffScript from "../../../videos/assistant-vat-handoff.json" with { type: "json" };

const FILE = "videos/assets/assistant-vat/claude-1.png";
const SIZE = { width: 1568, height: 701 };
const FRAME = { width: 1920, height: 1080 };

function fakePage() {
  return { viewportSize: () => FRAME, evaluate: vi.fn().mockResolvedValue(undefined) };
}
const context = (more = {}) => ({
  sceneId: "chat",
  stepIndex: 2,
  stillsDir: "target/videos/test-stills",
  pacing: { betweenActionsMs: 500 },
  ...more,
});
const pictureCall = (page) => page.evaluate.mock.calls.map(([, args]) => args).find(([method]) => method === "picture")[1];

describe("the picture action", () => {
  test("shows the file whole, in its own proportions, and gives its box to the headline", async () => {
    const page = fakePage();
    const onTargetRect = vi.fn();
    const result = await executeAction(page, { action: "picture", file: FILE }, context({ onTargetRect }));
    const [src, { whole, target }] = pictureCall(page);
    expect(src).toMatch(/^data:image\/png;base64,/);
    expect(target).toEqual(whole);
    expect(whole.width).toBe(FRAME.width);
    expect(whole.width / whole.height).toBeCloseTo(SIZE.width / SIZE.height, 6);
    expect(onTargetRect).toHaveBeenCalledExactlyOnceWith(whole);
    expect(result).toEqual({ waitMs: 0, rect: whole });
  });

  test("moves at once in a scene that is sped through", async () => {
    const page = fakePage();
    await executeAction(page, { action: "picture", file: FILE }, context({ pacing: { betweenActionsMs: 0 } }));
    expect(pictureCall(page)[2]).toBe(0);
  });

  test("fails on a file that is not there, and names its path", async () => {
    const file = "videos/assets/assistant-vat/not-there.png";
    const page = fakePage();
    await expect(executeAction(page, { action: "picture", file }, context())).rejects.toThrow(
      `scene "chat" step 2 (picture): no picture at ${path.resolve(file)}`,
    );
    expect(page.evaluate).not.toHaveBeenCalled();
  });

  test("fails on a zoom rectangle past the picture's edge", async () => {
    const zoom = { x: 1000, y: 0, width: 600, height: 100 };
    await expect(executeAction(fakePage(), { action: "picture", file: FILE, zoom }, context())).rejects.toThrow(
      /claude-1\.png.*past the edge of the picture, which is 1568x701/,
    );
  });
});

describe("the place of a picture", () => {
  test("puts the zoom rectangle whole in the frame, below the strip of the chapter label and the headline", () => {
    const zoom = { x: 434, y: 380, width: 700, height: 200 };
    const { target, shown } = placePicture(SIZE, FRAME, zoom);
    const scale = target.width / SIZE.width;
    expect(target.height / SIZE.height).toBeCloseTo(scale, 6);
    expect(target.left + zoom.x * scale).toBeCloseTo(shown.left, 6);
    expect(target.top + zoom.y * scale).toBeCloseTo(shown.top, 6);
    expect(shown.top).toBeGreaterThanOrEqual(PICTURE_TOP_STRIP_PX);
    expect(shown.left).toBeGreaterThan(0);
    expect(shown.left + shown.width).toBeLessThan(FRAME.width);
    expect(shown.top + shown.height).toBeLessThan(FRAME.height);
  });

  test("keeps a tall picture below that strip", () => {
    const { whole } = placePicture({ width: 800, height: 1200 }, FRAME);
    expect(whole.top).toBe(PICTURE_TOP_STRIP_PX);
    expect(whole.top + whole.height).toBe(FRAME.height);
    expect(whole.width / whole.height).toBeCloseTo(800 / 1200, 6);
  });
});

describe("a picture step in a scene script", () => {
  const goto = { action: "goto", url: "/" };
  const picture = { action: "picture", file: FILE, headline: "Ask Claude", keyWord: "Claude", caption: "This is Claude." };
  const check = (...steps) => validateScript({ ...handoffScript, scenes: [{ id: "chat", chapter: "The chat", steps }] });

  test("is valid over a page, with or without a zoom rectangle", () => {
    expect(() => check(goto, picture, { ...picture, zoom: { x: 0, y: 0, width: 10, height: 10 } })).not.toThrow();
  });

  test("needs a PNG or WebP file, and a rectangle with a size", () => {
    expect(() => check(goto, { action: "picture" })).toThrow(/file/);
    expect(() => check(goto, { ...picture, file: "a.txt" })).toThrow(/steps\[1\]\.file/);
    expect(() => check(goto, { ...picture, zoom: { x: 0, y: 0, width: 0, height: 10 } })).toThrow(/steps\[1\]\.zoom/);
    expect(() => check(goto, { ...picture, zoom: null })).toThrow(/steps\[1\]\.zoom/);
  });

  test("needs a goto before it, and one before the next step that acts on a page", () => {
    expect(() => check(picture, goto)).toThrow(/steps\[0\]: a picture step needs a goto step before it/);
    expect(() => check(goto, picture, { action: "click", target: "#go" })).toThrow(/a "click" step after a picture step needs a goto/);
    expect(() => check(goto, picture, { action: "hold", ms: 100 }, goto, { action: "click", target: "#go" })).not.toThrow();
  });
});
