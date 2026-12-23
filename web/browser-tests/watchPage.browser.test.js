// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/watchPage.browser.test.js
// The /watch/<video id> page: it opens the video's current recording on YouTube, from the second that t names. An id it
// does not list leads to the videos page, and a reader without the script gets the links.

import fs from "fs";
import { test, expect } from "@playwright/test";
import { PHONE_AND_DESKTOP_WIDTHS, expectLinksByFamily, serveShortLinkSite } from "./shortLinkSite.js";

const video = JSON.parse(fs.readFileSync("web/public/videos/publish.json", "utf8")).videos.find(({ id }) => id === "submit-return");
const RECORDING = `https://www.youtube.com/watch?v=${video.videoId}`;

for (const [address, recording] of [
  ["/watch/submit-return", RECORDING],
  ["/watch/submit-return/", RECORDING],
  ["/watch/submit-return?t=95", `${RECORDING}&t=95`],
  ["/watch/submit-return?t=95%26list%3Dx", RECORDING],
]) {
  test(`${address} opens the current recording`, async ({ page }) => {
    await serveShortLinkSite(page);
    await page.goto(`http://localhost:3000${address}`);
    await page.waitForURL(/youtube\.com/);
    expect(page.url()).toBe(recording);
  });
}

test("an id that the page does not list leads to the videos page", async ({ page }) => {
  await serveShortLinkSite(page);
  await page.goto("http://localhost:3000/watch/no-such-video?t=5");
  await page.waitForURL("http://localhost:3000/videos.html");
});

test("without the script, the page links each recording", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await serveShortLinkSite(page);
  await page.goto("http://localhost:3000/watch/submit-return");
  await page.locator('a[data-watch-id="submit-return"]').click();
  await page.waitForURL(/youtube\.com/);
  expect(page.url()).toBe(RECORDING);
  await context.close();
});

for (const width of PHONE_AND_DESKTOP_WIDTHS) {
  test(`the list with no id shows the site's header and the links by family, without sideways scroll, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serveShortLinkSite(page);
    await page.goto("http://localhost:3000/watch/", { waitUntil: "load" });
    await expect(page.locator("#watchStatus")).toHaveText("Choose a video to open it on YouTube.");
    await expectLinksByFamily(page, "watch", "Watch a video");
    await page.screenshot({ path: `target/screenshots/watch-page/watch-page-${width}.png` });
  });
}
