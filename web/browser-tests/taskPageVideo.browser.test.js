// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/taskPageVideo.browser.test.js
// The video embedded on each task page: under the page's first answer, nothing from YouTube until
// the reader presses play, then the youtube-nocookie player; a link to the steps in the guide; and
// no axe-core violation.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { TASK_PAGE_VIDEO_ACTIVITIES, loadManifest, taskPageVideo } from "../../scripts/build-filing-pages.mjs";
import { THUMBNAIL_PANEL_WIDTH, WIDTH as THUMBNAIL_WIDTH } from "../../scripts/build-video-thumbnails.mjs";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// Serves web/public from disk and answers every other host with an empty body, recording the
// requests to YouTube's hosts.
async function serveRealSite(page) {
  const youtubeRequests = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      if (/(^|\.)(youtube-nocookie\.com|youtube\.com|ytimg\.com)$/.test(url.hostname)) youtubeRequests.push(url.toString());
      const isFrame = route.request().resourceType() === "document";
      await route.fulfill({
        status: 200,
        contentType: isFrame ? "text/html" : "application/octet-stream",
        body: isFrame ? "<!doctype html><title>player</title>" : "",
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  return youtubeRequests;
}

async function axeViolations(page, selector) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(async ({ context, tags }) => window.axe.run(context, { runOnly: { type: "tag", values: tags } }), {
    context: selector,
    tags: WCAG_TAGS,
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

const manifest = loadManifest();

for (const file of Object.keys(TASK_PAGE_VIDEO_ACTIVITIES)) {
  const video = taskPageVideo(file, manifest);

  if (!video) {
    test(`${file} has no published video, so it embeds none`, async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator(".task-video")).toHaveCount(0);
      await expect(page.locator("script[src='widgets/task-page-video.js']")).toHaveCount(0);
    });
    continue;
  }

  test.describe(`${file} embeds ${video.id}`, () => {
    test("the embedded video sits under the first answer and loads nothing from YouTube before play", async ({ page }) => {
      const youtubeRequests = await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });

      const containers = page.locator("main > .form-container");
      await expect(containers.nth(1)).toHaveClass(/task-video/);
      await expect(page.locator(".task-video h2")).toHaveText("Watch the video");
      await expect(page.locator("main .page-toc a[href='#watch-the-video']")).toHaveCount(1);

      const facade = page.locator(".task-video .video-facade");
      await expect(facade).toBeVisible();
      await expect(facade).toHaveAttribute("data-video-id", video.videoId);
      await expect(page.locator(".task-video iframe")).toHaveCount(0);
      await expect(page.locator(".task-video a[href='guide.html#" + video.id + "']")).toHaveText("guide");
      await expect(page.locator(`.task-video a[href='https://www.youtube.com/watch?v=${video.videoId}']`)).toHaveCount(1);
      await expect(facade.locator("img")).toHaveAttribute("src", `videos/posters/${video.id}.jpg`);
      await facade.locator("img").scrollIntoViewIfNeeded();
      await expect.poll(() => facade.locator("img").evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
      expect(youtubeRequests).toEqual([]);
    });

    test("pressing play swaps the poster for the youtube-nocookie player", async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });

      await page.locator(".task-video .video-facade").click();

      const iframe = page.locator(".task-video iframe");
      await expect(iframe).toHaveCount(1);
      await expect(iframe).toHaveAttribute("src", `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?autoplay=1`);
      await expect(page.locator(".task-video .video-facade")).toHaveCount(0);
    });

    for (const width of [320, 390, 1440]) {
      test(`at ${width}px the play button is clear of the poster's words and each On this page link is a full press area`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveRealSite(page);
        await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });

        const facade = await page.locator(".task-video .video-facade").boundingBox();
        const play = await page.locator(".task-video .video-facade-play").boundingBox();
        const wordsRight = facade.x + (facade.width * THUMBNAIL_PANEL_WIDTH) / THUMBNAIL_WIDTH;
        expect(play.x).toBeGreaterThanOrEqual(wordsRight);
        expect(play.x + play.width).toBeLessThanOrEqual(facade.x + facade.width);

        const heights = await page
          .locator("main .page-toc a")
          .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
        expect(heights.length).toBeGreaterThan(0);
        if (width < 600) for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
      });
    }

    test("the embedded video has no axe-core violation", async ({ page }) => {
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${file}`, { waitUntil: "load" });
      expect(await axeViolations(page, ".task-video")).toEqual([]);
    });
  });
}
