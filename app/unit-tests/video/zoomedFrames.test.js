// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/zoomedFrames.test.js

import { describe, test, expect } from "vitest";
import { checkZoomedFrames, zoomGridFor, ZOOM_GRID } from "../../../scripts/lib/video/checks.js";

const landscape = { width: ZOOM_GRID.long, height: ZOOM_GRID.short };
const portrait = { width: ZOOM_GRID.short, height: ZOOM_GRID.long };

// A white page with rows of grey blocks, which seed moves, so two seeds are two pages.
function page(seed, { width, height }) {
  const pixels = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((Math.floor(y / 6) * 7 + seed) % 5 < 2 && (Math.floor(x / 9) + seed) % 3 !== 0) pixels[y * width + x] = 90;
    }
  }
  return pixels;
}

function enlarge(pixels, { width, height }, scale) {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) out[y * width + x] = pixels[Math.floor(y / scale) * width + Math.floor(x / scale)];
  return out;
}

const video = (...frames) => Uint8Array.from(frames.flatMap((frame) => [...frame]));
const times = (count, frame) => Array.from({ length: count }, () => frame);

describe("checkZoomedFrames", () => {
  test("reports the five frames that hold a page enlarged just after it opens", () => {
    const first = page(0, landscape);
    const second = page(1, landscape);
    const pixels = video(...times(10, first), ...times(5, enlarge(second, landscape, 2)), ...times(10, second));
    expect(checkZoomedFrames(pixels, landscape, { scale: 2, fps: 30 })).toEqual([
      { check: "zoomedFrames", step: "0.33s", expected: "the page at its own size", actual: "5 frames enlarged 2 times" },
    ]);
  });

  test("reports an enlarged frame of a portrait recording at its own scale", () => {
    const only = page(2, portrait);
    const pixels = video(...times(3, only), enlarge(only, portrait, 3), ...times(3, only));
    expect(checkZoomedFrames(pixels, portrait, { scale: 3, fps: 30 })).toHaveLength(1);
  });

  test("passes a page change, a blank page and a flat end card", () => {
    const blank = new Uint8Array(landscape.width * landscape.height).fill(255);
    const card = new Uint8Array(landscape.width * landscape.height).fill(12);
    const pixels = video(...times(8, page(0, landscape)), ...times(4, blank), ...times(8, page(1, landscape)), ...times(8, card));
    expect(checkZoomedFrames(pixels, landscape, { scale: 2, fps: 30 })).toEqual([]);
  });

  test("lays its grid out as the script's viewport lies", () => {
    expect(zoomGridFor({ viewport: { width: 1920, height: 1080 }, scenes: [] })).toEqual(landscape);
    expect(zoomGridFor({ viewport: { width: 360, height: 640 }, scenes: [] })).toEqual(portrait);
  });
});
