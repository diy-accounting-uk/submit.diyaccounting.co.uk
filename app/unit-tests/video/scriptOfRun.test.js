// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/scriptOfRun.test.js

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { scriptOfRun } from "../../../scripts/check-video-timings.js";
import { checkResolution, zoomGridFor } from "../../../scripts/lib/video/checks.js";
import { buildCaptureManifest, writeCaptureManifest } from "../../../scripts/lib/video/pipelineVersion.js";

const desktop = {
  name: "tour",
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
  scenes: [{ id: "home", steps: [{ action: "goto", url: "/" }] }],
};

describe("scriptOfRun", () => {
  let dir;
  const run = (phone) => {
    writeCaptureManifest(path.join(dir, "tour.manifest.json"), buildCaptureManifest({ scriptName: "tour", phone }));
    return scriptOfRun(desktop, dir);
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "script-of-run-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("a phone run is checked against a phone's frame", () => {
    const script = run(true);
    expect(checkResolution({ width: 1170, height: 2532 }, script)).toEqual([]);
    expect(checkResolution({ width: 3840, height: 2160 }, script)).toHaveLength(1);
    expect(zoomGridFor(script)).toEqual({ width: 108, height: 192 });
  });

  test("a desktop run is checked against the script's own frame", () => {
    const script = run(false);
    expect(checkResolution({ width: 3840, height: 2160 }, script)).toEqual([]);
    expect(checkResolution({ width: 1170, height: 2532 }, script)).toHaveLength(1);
  });

  test("a run with no manifest fails, because its size is not known", () => {
    expect(() => scriptOfRun(desktop, dir)).toThrow(/tour\.manifest\.json/);
  });
});
