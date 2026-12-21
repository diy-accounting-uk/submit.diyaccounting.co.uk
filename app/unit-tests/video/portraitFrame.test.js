// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/portraitFrame.test.js

import { describe, test, expect } from "vitest";
import { effectiveScaleFactor, isPortrait, PORTRAIT_FRAME, validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import { largestViewport } from "../../../scripts/lib/video/sceneFrame.js";
import { DEFAULT_HEADLINE_CONFIG, placeHeadline } from "../../../scripts/lib/video/headlinePlacement.js";
import { endCardContent, END_CARD_ZONES } from "../../../scripts/lib/video/engagement.js";

function script(overrides = {}) {
  return {
    name: "short-example",
    title: "Example",
    description: "Example",
    auth: "none",
    pages: ["web/public/index.html"],
    viewport: { width: 360, height: 640 },
    frame: "portrait",
    fps: 30,
    pacing: {
      perCharMs: 90,
      betweenActionsMs: 700,
      aroundMotionMs: 600,
      minResidualMs: 150,
      timerThresholdMs: 250,
      timerFullScaleMs: 5000,
      waitCompressionAfterMs: 6000,
      waitCompressionFactor: 8,
    },
    captions: {
      fontPx: 40,
      lineHeightPx: 56,
      maxLines: 2,
      maxCharsPerLine: 46,
      charsPerSecond: 15,
      minMs: 1500,
      fadeMs: 250,
      safeArea: { topPct: 5, bottomPct: 5, sidePct: 12.5 },
    },
    scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }] }],
    ...overrides,
  };
}

describe("a portrait script", () => {
  test("records 1080x1920 frames from a 360x640 phone layout", () => {
    const valid = validateScript(script());
    expect(isPortrait(valid)).toBe(true);
    const viewport = largestViewport(valid);
    const scale = effectiveScaleFactor(valid);
    expect([viewport.width * scale, viewport.height * scale]).toEqual([1080, 1920]);
    expect(PORTRAIT_FRAME.viewport).toEqual({ width: 360, height: 640 });
  });

  test("is refused with another viewport, another scale or a scene viewport", () => {
    expect(() => validateScript(script({ viewport: { width: 1920, height: 1080 } }))).toThrow(/lays out at 360x640/);
    expect(() => validateScript(script({ deviceScaleFactor: 2 }))).toThrow(/renders at 3x/);
    expect(() =>
      validateScript(
        script({ scenes: [{ id: "a", chapter: "A", viewport: { width: 360, height: 300 }, steps: [{ action: "goto", url: "/" }] }] }),
      ),
    ).toThrow(/keeps one viewport/);
    expect(() => validateScript(script({ frame: "square" }))).toThrow(/landscape, portrait/);
  });

  test("a landscape script keeps its own scale", () => {
    const landscape = script({ frame: "landscape", viewport: { width: 1920, height: 1080 } });
    expect(effectiveScaleFactor(validateScript(landscape))).toBe(2);
  });
});

describe("the headline in a portrait frame", () => {
  test.each([360, 390])("stays inside a %i px wide frame, with or without a target", (width) => {
    const viewport = { width, height: Math.round((width * 16) / 9) };
    const margin = DEFAULT_HEADLINE_CONFIG.marginPx;
    for (const rect of [null, { left: 20, top: 300, width: 200, height: 40 }, { left: 300, top: 500, width: 50, height: 30 }]) {
      const placement = placeHeadline(rect, viewport);
      expect(placement.maxWidth).toBeLessThanOrEqual(width - 2 * margin);
      expect(placement.centerX - placement.maxWidth / 2).toBeGreaterThanOrEqual(margin);
      expect(placement.centerX + placement.maxWidth / 2).toBeLessThanOrEqual(width - margin);
    }
  });

  test("keeps its full width in a landscape frame", () => {
    expect(placeHeadline(null, { width: 1920, height: 1080 }).maxWidth).toBe(DEFAULT_HEADLINE_CONFIG.maxWidth);
  });
});

describe("the end card of a Short", () => {
  const onPath = { playlist: { title: "Companies House filings" }, next: { title: "File small company accounts online" } };

  test("leaves no end screen zones, since a Short has no end screen", () => {
    expect(endCardContent(onPath, { portrait: true }).zones).toBe(null);
    expect(endCardContent(onPath).zones).toBe(END_CARD_ZONES);
    expect(endCardContent(onPath, { portrait: true }).labels).toEqual(endCardContent(onPath).labels);
  });
});
