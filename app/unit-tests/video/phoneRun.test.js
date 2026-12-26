// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/phoneRun.test.js

import fs from "fs";
import { describe, test, expect } from "vitest";
import { phoneScript } from "../../../scripts/lib/video/phoneRun.js";
import { effectiveScaleFactor, validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import { largestViewport } from "../../../scripts/lib/video/sceneFrame.js";

const desktop = () => validateScript(JSON.parse(fs.readFileSync("videos/vat-from-excel-self-employed.json", "utf8")));

describe("a phone run of a desktop script", () => {
  test("records 1170x2532 frames from a 390 CSS pixel layout", () => {
    const phone = phoneScript(desktop());
    const { width, height } = largestViewport(phone);
    const scale = effectiveScaleFactor(phone);
    expect(width).toBe(390);
    expect([width * scale, height * scale]).toEqual([1170, 2532]);
  });

  test("keeps the phone's width through a scene that names a viewport", () => {
    const script = desktop();
    script.scenes[0].viewport = { width: 1280, height: 720 };
    expect(largestViewport(phoneScript(script)).width).toBe(390);
  });

  test("fills the workbooks off camera, as the sign-in already is, and shows the site's other scenes", () => {
    const offCamera = phoneScript(desktop())
      .scenes.filter((scene) => scene.offCamera)
      .map((scene) => scene.id);
    expect(offCamera).toEqual(["sales-setup", "sales", "purchases-setup", "purchases", "bank-setup", "bank", "sign-in"]);
  });

  test("keeps every step, and leaves the desktop script as it was", () => {
    const script = desktop();
    expect(phoneScript(script).scenes.map((scene) => scene.steps)).toEqual(script.scenes.map((scene) => scene.steps));
    expect(script).toEqual(desktop());
  });
});
