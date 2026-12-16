// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/videoStepStillTimer.browser.test.js
// The recorder's step still on a page with the video overlay drawn: a still taken while the wait timer
// is on screen shows none of it, and the timer shows again once the still is written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";
import { installOverlay, timerStart } from "../../scripts/lib/video/overlay.js";
import { writeCardFreeStill, stepStillName, WAIT_TIMER_ATTRIBUTE } from "../../scripts/lib/video/stepStill.js";

const PAGE_URL = "http://localhost:3000/video-still.html";
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>html,body{margin:0;background:#ffffff;}</style></head>
<body><main id="mainContent"></main></body></html>`;

function darkPixelCount(pngBuffer) {
  const png = PNG.sync.read(pngBuffer);
  let count = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (png.data[i] < 200 || png.data[i + 1] < 200 || png.data[i + 2] < 200) count += 1;
  }
  return count;
}

test("a still taken while the wait timer shows has no timer in it, and the timer shows again after", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await installOverlay(page);
  await page.route(PAGE_URL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: PAGE }));
  await page.goto(PAGE_URL, { waitUntil: "load" });

  await timerStart(page, "Waiting for HMRC", 5000);
  const timer = page.locator(`[${WAIT_TIMER_ATTRIBUTE}]`);
  await expect(timer).toHaveCSS("opacity", "1");
  const box = await timer.boundingBox();
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) };

  const stillsDir = fs.mkdtempSync(path.join(os.tmpdir(), "step-still-timer-"));
  await writeCardFreeStill(page, stillsDir, "submit", 0, clip);
  const still = fs.readFileSync(path.join(stillsDir, stepStillName("submit", 0)));
  expect(darkPixelCount(still)).toBe(0);

  await expect(timer).toHaveCSS("visibility", "visible");
  const after = await page.screenshot({ clip });
  expect(darkPixelCount(after)).toBeGreaterThan(0);
});
