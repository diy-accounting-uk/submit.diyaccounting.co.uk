// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/sceneFrame.test.js

import { afterEach, describe, test, expect, vi } from "vitest";
import { Window } from "happy-dom";
import {
  viewportForScene,
  largestViewport,
  clipWithin,
  unionBox,
  cellRangeCorners,
  visibleBox,
  stillClip,
} from "../../../scripts/lib/video/sceneFrame.js";

const script = (scenes) => ({ viewport: { width: 1280, height: 720 }, scenes });

describe("scene viewports", () => {
  test("a scene that names no viewport keeps the one in force", () => {
    expect(viewportForScene({ id: "a" }, { width: 1280, height: 720 })).toEqual({ width: 1280, height: 720 });
  });

  test("a scene that names a viewport lays out at it", () => {
    expect(viewportForScene({ id: "a", viewport: { width: 480, height: 860 } }, { width: 1280, height: 720 })).toEqual({
      width: 480,
      height: 860,
    });
  });

  test("the frame is the script's viewport when no scene names one", () => {
    expect(largestViewport(script([{ id: "a" }, { id: "b" }]))).toEqual({ width: 1280, height: 720 });
  });

  test("the frame is wide and tall enough for every scene", () => {
    expect(largestViewport(script([{ id: "a" }, { id: "b", viewport: { width: 480, height: 860 } }]))).toEqual({
      width: 1280,
      height: 860,
    });
  });
});

describe("still crops", () => {
  const viewport = { width: 480, height: 860 };

  test("grows the box by the margin on every side", () => {
    expect(clipWithin({ left: 40, top: 100, width: 300, height: 200 }, viewport, 12)).toEqual({ x: 28, y: 88, width: 324, height: 224 });
  });

  test("keeps the clip inside the viewport", () => {
    expect(clipWithin({ left: 2, top: 700, width: 470.4, height: 400 }, viewport, 12)).toEqual({ x: 0, y: 688, width: 480, height: 172 });
  });

  test("refuses a box that lies outside the viewport", () => {
    expect(() => clipWithin({ left: 600, top: 10, width: 50, height: 50 }, viewport, 0)).toThrow(/outside/);
  });

  test("joins two cell boxes into the range's box", () => {
    expect(unionBox({ left: 50, top: 80, width: 60, height: 20 }, { left: 300, top: 400, width: 40, height: 20 })).toEqual({
      left: 50,
      top: 80,
      width: 290,
      height: 340,
    });
  });

  test("reads a sheet's cell range as its two corners", () => {
    expect(cellRangeCorners("Profit & Loss Acc!A1:F28")).toEqual({ from: "Profit & Loss Acc!A1", to: "Profit & Loss Acc!F28" });
    expect(cellRangeCorners("SalesApr!$A$1:$F$6")).toEqual({ from: "SalesApr!A1", to: "SalesApr!F6" });
  });

  test("refuses a range with no sheet", () => {
    expect(() => cellRangeCorners("A1:F28")).toThrow(/cell range/);
  });
});

describe("the visible part of a crop target", () => {
  const viewport = { left: 0, top: 0, width: 1280, height: 720 };
  const table = { left: 20, top: -300, width: 386, height: 900 };

  test("leaves a box in full view as it is", () => {
    expect(visibleBox({ left: 20, top: 200, width: 386, height: 300 }, [viewport], [])).toEqual({
      left: 20,
      top: 200,
      width: 386,
      height: 300,
    });
  });

  test("cuts the box to the panel it scrolls in and to the viewport", () => {
    const panel = { left: 10, top: 150, width: 800, height: 400 };
    expect(visibleBox(table, [viewport, panel], [])).toEqual({ left: 20, top: 150, width: 386, height: 400 });
  });

  test("starts below the sticky rows chained from its top edge", () => {
    const panel = { left: 10, top: 150, width: 800, height: 500 };
    const bars = [
      { left: 10, top: 150, width: 790, height: 30 },
      { left: 10, top: 180, width: 790, height: 40 },
      { left: 0, top: 400, width: 1280, height: 20 },
    ];
    expect(visibleBox(table, [viewport, panel], bars)).toEqual({ left: 20, top: 220, width: 386, height: 380 });
  });

  test("ignores a bar beside the box", () => {
    expect(visibleBox({ left: 20, top: 0, width: 386, height: 300 }, [viewport], [{ left: 900, top: 0, width: 300, height: 400 }])).toEqual(
      {
        left: 20,
        top: 0,
        width: 386,
        height: 300,
      },
    );
  });
});

describe("a still cropped to part of a page", () => {
  const viewport = { width: 1920, height: 1080 };

  afterEach(() => vi.unstubAllGlobals());

  // A page whose elements stand at the boxes their data-box names (left, top, width, height).
  function pageWith(body) {
    const window = new Window({ width: viewport.width, height: viewport.height });
    window.document.body.innerHTML = body;
    for (const element of window.document.querySelectorAll("[data-box]")) {
      const [left, top, width, height] = element.dataset.box.split(",").map(Number);
      element.getBoundingClientRect = () => ({ left, top, width, height });
    }
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", window.document);
    vi.stubGlobal("getComputedStyle", (element) => window.getComputedStyle(element));
    return { evaluate: async (read, argument) => read(argument) };
  }

  test("a dialog box inside a fixed full-screen layer is in view", async () => {
    const page = pageWith(
      `<div style="position: fixed; top: 0px" data-box="0,0,1920,1080"><div id="dialog" data-box="752,409,416,262"></div></div>`,
    );
    expect(await stillClip(page, "#dialog", viewport)).toEqual({ x: 740, y: 397, width: 440, height: 286 });
  });

  test("a sticky bar outside the target still cuts its top", async () => {
    const page = pageWith(
      `<header style="position: sticky; top: 0px" data-box="0,0,1920,52"></header><main id="view" data-box="580,20,760,600"></main>`,
    );
    expect(await stillClip(page, "#view", viewport)).toEqual({ x: 568, y: 52, width: 784, height: 580 });
  });
});
