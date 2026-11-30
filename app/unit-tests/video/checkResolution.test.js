// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/checkResolution.test.js

import { describe, test, expect } from "vitest";
import { checkResolution, expectedFrameSize } from "../../../scripts/lib/video/checks.js";

const plain = { viewport: { width: 1280, height: 720 }, scenes: [{ id: "a" }, { id: "b" }] };
const withPhoneScene = {
  viewport: { width: 1280, height: 720 },
  scenes: [{ id: "a" }, { id: "b", viewport: { width: 480, height: 860 } }],
};

describe("the resolution check", () => {
  test("expects the script viewport times the default scale factor when no scene names a viewport", () => {
    expect(expectedFrameSize(plain)).toEqual({ width: 2560, height: 1440 });
    expect(checkResolution({ width: 2560, height: 1440 }, plain)).toEqual([]);
  });

  test("expects the taller frame when a scene's viewport is taller than the script's", () => {
    expect(expectedFrameSize(withPhoneScene)).toEqual({ width: 2560, height: 1720 });
    expect(checkResolution({ width: 2560, height: 1720 }, withPhoneScene)).toEqual([]);
    expect(checkResolution({ width: 2560, height: 1440 }, withPhoneScene)).toEqual([
      { check: "resolution", expected: "2560x1720", actual: "2560x1440" },
    ]);
  });

  test("uses the script's own scale factor", () => {
    expect(expectedFrameSize({ ...withPhoneScene, deviceScaleFactor: 1 })).toEqual({ width: 1280, height: 860 });
  });

  test("expects the real profit script's frame from its largest scene viewport", async () => {
    const { readFileSync } = await import("node:fs");
    const script = JSON.parse(readFileSync(new URL("../../../videos/accounting-diya-gl-profit.json", import.meta.url), "utf8"));
    const tallest = Math.max(script.viewport.height, ...script.scenes.map((scene) => scene.viewport?.height ?? 0));
    expect(expectedFrameSize(script).height).toBe(tallest * (script.deviceScaleFactor || 2));
  });
});
