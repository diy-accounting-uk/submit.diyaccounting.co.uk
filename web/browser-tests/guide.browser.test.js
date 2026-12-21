// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/guide.browser.test.js
// guide.html: every journey is a twisty that opens to its numbered steps, every screenshot loads
// and carries alt text, and a screenshot opens in the lightbox.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { CT600_FILES, CT600_NOT_FILED } from "@app/services/ct600Scope.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function serveRealSite(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      const isFrame = route.request().resourceType() === "document";
      await route.fulfill({
        status: 200,
        contentType: isFrame ? "text/html" : "application/javascript",
        body: isFrame ? "<!doctype html><title>embed</title>" : "",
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
}

test.describe("guide.html", () => {
  test("every journey opens to numbered steps and every screenshot loads with alt text", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    await expect(page.locator("details.guide-journey").first()).toBeVisible();

    const journeys = page.locator("details.guide-journey");
    const journeyCount = await journeys.count();
    expect(journeyCount).toBeGreaterThan(30);

    for (let i = 0; i < journeyCount; i++) {
      const journey = journeys.nth(i);
      await journey.locator("summary").click();
      await expect(journey).toHaveAttribute("open", "");
      await expect(journey.locator("ol.guide-steps-list > li").first()).toBeVisible();
    }

    const result = await page.evaluate(async () => {
      const images = [...document.querySelectorAll(".guide-step img")];
      images.forEach((img) => {
        img.loading = "eager";
      });
      await Promise.all(
        images.map((img) =>
          img.complete
            ? undefined
            : new Promise((resolve) => (img.addEventListener("load", resolve), img.addEventListener("error", resolve))),
        ),
      );
      return {
        total: images.length,
        notLoaded: images.filter((img) => !(img.naturalWidth > 0)).map((img) => img.src),
        noAlt: images.filter((img) => !(img.alt && img.alt.trim())).map((img) => img.src),
        altIsCaption: images
          .filter((img) => img.alt === img.closest(".guide-step").querySelector(".guide-caption").textContent)
          .map((img) => img.src),
      };
    });
    expect(result.total).toBeGreaterThan(100);
    expect(result.notLoaded).toEqual([]);
    expect(result.noAlt).toEqual([]);
    expect(result.altIsCaption).toEqual([]);
  });

  test("a screenshot opens full size in the lightbox and Escape closes it", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#view-return");
    await journey.locator("summary").click();
    await journey.locator(".guide-thumb").first().click();
    const lightbox = page.locator("#lightbox");
    await expect(lightbox).toHaveClass(/active/);
    await expect(page.locator("#lightbox-image")).toHaveAttribute("src", /videos\/view-return\/.*\.webp$/);
    await page.keyboard.press("Escape");
    await expect(lightbox).not.toHaveClass(/active/);
  });

  test("a journey named in the link hash opens", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html#view-penalties", { waitUntil: "load" });
    await expect(page.locator("details#view-penalties")).toHaveAttribute("open", "");
  });

  test("the lightbox is a labelled dialog that takes focus, keeps it, and returns it on close", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#view-return");
    await journey.locator("summary").click();
    const thumb = journey.locator(".guide-thumb").first();
    await thumb.focus();
    await page.keyboard.press("Enter");
    const lightbox = page.locator("#lightbox");
    await expect(lightbox).toHaveClass(/active/);
    await expect(lightbox).toHaveAttribute("role", "dialog");
    await expect(lightbox).toHaveAttribute("aria-modal", "true");
    const close = lightbox.locator(".lightbox-close");
    await expect(close).toBeFocused();
    expect(await close.evaluate((node) => node.tagName)).toBe("BUTTON");
    for (let press = 0; press < 6; press++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement.closest("#lightbox") !== null)).toBe(true);
    }
    await close.focus();
    await page.keyboard.press("Enter");
    await expect(lightbox).not.toHaveClass(/active/);
    await expect(thumb).toBeFocused();
  });

  test("the lightbox stacks above the fixed consent banner", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const lightboxZ = await page.locator("#lightbox").evaluate((node) => Number(getComputedStyle(node).zIndex));
    expect(lightboxZ).toBeGreaterThan(10000);
  });

  test("a thumbnail carries its pixel size so the page does not shift as it loads, and the page does not scroll sideways at phone width", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journeys = page.locator("details.guide-journey");
    const count = await journeys.count();
    for (let i = 0; i < count; i++) await journeys.nth(i).locator("summary").click();
    const result = await page.evaluate(() => ({
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      unsized: [...document.querySelectorAll(".guide-thumb img")].filter(
        (img) => !(Number(img.getAttribute("width")) > 0 && Number(img.getAttribute("height")) > 0),
      ).length,
    }));
    expect(result.sideways).toBe(false);
    expect(result.unsized).toBe(0);
  });

  test("on arrival the page requests under 20 pictures, and a journey's pictures load when it opens", async ({ page }) => {
    const pictureRequests = [];
    page.on("request", (request) => {
      if (/\.webp(\?|$)/.test(request.url())) pictureRequests.push(request.url());
    });
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "networkidle" });
    await expect(page.locator("details.guide-journey").first()).toBeVisible();
    expect(pictureRequests.length).toBeLessThan(20);

    const journey = page.locator("details.guide-journey#view-return");
    await expect(journey.locator(".guide-thumb img[src]")).toHaveCount(0);
    await journey.locator("summary").click();
    const first = journey.locator(".guide-thumb img").first();
    await expect.poll(() => first.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
    expect(await first.evaluate((image) => image.currentSrc)).toContain("-thumb.webp");
  });

  test("changing the link hash to a journey opens it", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    await expect(page.locator("details.guide-journey").first()).toBeVisible();
    await page.evaluate(() => {
      window.location.hash = "#view-payments";
    });
    await expect(page.locator("details#view-payments")).toHaveAttribute("open", "");
  });

  test("the lightbox moves through a journey's frames with buttons and arrow keys and closes with its button", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#view-return");
    await journey.locator("summary").click();
    const frameCount = await journey.locator(".guide-thumb").count();
    expect(frameCount).toBeGreaterThan(2);
    await journey.locator(".guide-thumb").first().click();
    const lightbox = page.locator("#lightbox");
    const image = page.locator("#lightbox-image");
    const first = await image.getAttribute("src");
    await expect(lightbox.locator(".lightbox-previous")).toBeDisabled();
    await expect(lightbox.locator(".lightbox-position")).toHaveText(`1 of ${frameCount}`);

    await page.keyboard.press("ArrowRight");
    await expect(lightbox.locator(".lightbox-position")).toHaveText(`2 of ${frameCount}`);
    const second = await image.getAttribute("src");
    expect(second).not.toBe(first);
    expect(second).toBe(await journey.locator(".guide-thumb").nth(1).getAttribute("data-full"));

    await lightbox.locator(".lightbox-next").click();
    await expect(lightbox).toHaveClass(/active/);
    await expect(lightbox.locator(".lightbox-position")).toHaveText(`3 of ${frameCount}`);
    await lightbox.locator(".lightbox-previous").click();
    await page.keyboard.press("ArrowLeft");
    await expect(image).toHaveAttribute("src", first);

    await lightbox.locator(".lightbox-close").click();
    await expect(lightbox).not.toHaveClass(/active/);
    await expect(journey.locator(".guide-thumb").first()).toBeFocused();
  });

  test("each group has a jump list that opens its journey, and each step has an id and a copy-link control", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const rendered = page.locator('#guideJourneys[data-rendered="true"]');
    await expect(rendered).toBeAttached();
    await expect(rendered.locator("details.guide-journey").first()).toBeVisible();
    const groups = await rendered.locator("section.guide-group:not(#company-tax-return-scope)").count();
    expect(await rendered.locator("nav.guide-jump-nav").count()).toBe(groups);

    const jump = page.locator('nav.guide-jump-nav a[href="#view-penalties"]');
    await jump.click();
    await expect(page.locator("details#view-penalties")).toHaveAttribute("open", "");

    const step = page.locator("details#view-penalties li.guide-step").nth(1);
    expect(await step.getAttribute("id")).toBe("view-penalties-step-2");
    await expect(step.locator(".guide-step-link")).toBeVisible();

    await page.goto("http://localhost:3000/guide.html#view-return-step-3", { waitUntil: "load" });
    await expect(page.locator("details#view-return")).toHaveAttribute("open", "");
    await expect(page.locator("#view-return-step-3")).toBeInViewport();
  });

  test("the Company Tax Return scope section stays after the journeys render, and its link lands on both lists", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html#company-tax-return-scope", { waitUntil: "load" });
    await expect(page.locator('#guideJourneys[data-rendered="true"]')).toBeAttached();
    const scope = page.locator("#guideJourneys > section#company-tax-return-scope");
    await expect(scope).toBeVisible();
    await expect(scope.locator("h2")).toBeInViewport();
    await expect(scope.locator("h2")).toHaveText("Which Company Tax Returns Submit files");
    const lists = scope.locator("ul");
    await expect(lists).toHaveCount(2);
    await expect(lists.nth(0).locator("li")).toHaveCount(CT600_FILES.length);
    await expect(lists.nth(1).locator("li")).toHaveCount(CT600_NOT_FILED.length);
    await expect(lists.nth(1).locator("li").first()).toHaveText(CT600_NOT_FILED[0].text);
    await expect(page.locator("#guideJourneys > section.guide-group").last()).toHaveId("company-tax-return-scope");
    await expect(page.locator("details.guide-journey").first()).toBeAttached();
  });

  test("each group heading names one group, and the revised accounts journey sits in the Companies House group with the other accounts", async ({
    page,
  }) => {
    await serveRealSite(page);
    for (const environmentName of ["ci", "prod"]) {
      await page.unroute("**/submit.environment-name.txt");
      await page.route("**/submit.environment-name.txt", (route) =>
        route.fulfill({ status: 200, contentType: "text/plain", body: environmentName }),
      );
      await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
      const headings = (await page.locator("section.guide-group > h2").allTextContents()).map((text) => text.trim());
      expect(headings.length, environmentName).toBeGreaterThan(1);
      expect(new Set(headings).size, `${environmentName}: ${headings.join(" | ")}`).toBe(headings.length);
      const amendGroup = page.locator("section.guide-group", { has: page.locator("details#amend-company-accounts") });
      await expect(amendGroup.locator("> h2")).toHaveText("Companies House");
      await expect(amendGroup.locator("details#file-micro-entity-accounts")).toHaveCount(1);
    }
  });

  test("the company DIYA-GL book journey follows the company lookup, on prod too", async ({ page }) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_ROOT, "videos/publish.json"), "utf8"));
    const books = manifest.videos.find((video) => video.id === "start-company-books");
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#start-company-books");
    await expect(journey).toBeAttached();
    expect(await page.locator("details#company-lookup + details").getAttribute("id")).toBe("start-company-books");
    await expect(journey.locator("summary")).toContainText("Start a limited company's DIYA-GL book from Companies House");
    await journey.locator("summary").click();
    await expect(journey.locator("li.guide-step")).toHaveCount(books.walkthrough.length);
    await expect(journey.locator(".guide-caption").first()).toHaveText(books.walkthrough[0].instruction);

    await page.route("**/submit.environment-name.txt", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "prod" }));
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    await expect(page.locator("details#company-lookup")).toBeAttached();
    await expect(page.locator("details#start-company-books")).toBeAttached();
  });

  test("a step whose picture repeated the step before it shows its instruction with no picture, between its neighbours", async ({
    page,
  }) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_ROOT, "videos/publish.json"), "utf8"));
    const video = manifest.videos.find((candidate) => candidate.id === "view-penalties");
    const walkthrough = video.walkthrough.map((scene, index) => {
      if (index !== 1) return scene;
      const { thumb: _thumb, thumbWidth: _width, thumbHeight: _height, ...rest } = scene;
      return {
        ...rest,
        full: video.walkthrough[0].full,
        fullWidth: video.walkthrough[0].fullWidth,
        fullHeight: video.walkthrough[0].fullHeight,
      };
    });
    const served = {
      ...manifest,
      videos: manifest.videos.map((candidate) => (candidate === video ? { ...video, walkthrough } : candidate)),
    };
    await serveRealSite(page);
    await page.route("**/videos/publish.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(served) }),
    );
    await page.goto("http://localhost:3000/guide.html#view-penalties", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#view-penalties");
    await expect(journey).toHaveAttribute("open", "");
    const steps = journey.locator("li.guide-step");
    await expect(steps).toHaveCount(walkthrough.length);
    await expect(journey.locator(".guide-step-title")).toHaveText(walkthrough.map((scene) => scene.headline));
    const textOnly = steps.nth(1);
    await expect(textOnly.locator(".guide-caption")).toHaveText(walkthrough[1].instruction ?? walkthrough[1].caption);
    await expect(textOnly.locator("img")).toHaveCount(0);
    await expect(textOnly.locator(".guide-thumb")).toHaveCount(0);
    await expect(steps.nth(0).locator("img")).toHaveCount(1);
    await expect(steps.nth(2).locator("img")).toHaveCount(1);
  });

  test("a journey whose video waits for its recording shows its scene script's steps as text, with no picture and no test-periods note", async ({
    page,
  }) => {
    // No entry waits for its recording now, so submit-return is made to wait, holding its steps as text.
    const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_ROOT, "videos/publish.json"), "utf8"));
    const recorded = manifest.videos.find((candidate) => candidate.id === "submit-return");
    const video = {
      ...recorded,
      awaitingRecording: true,
      walkthrough: recorded.walkthrough.map(({ scene, step, headline, caption, instruction }) => ({
        scene,
        step,
        headline,
        caption,
        instruction,
      })),
    };
    manifest.videos = manifest.videos.map((candidate) => (candidate.id === "submit-return" ? video : candidate));
    await serveRealSite(page);
    await page.route("**/videos/publish.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(manifest) }),
    );
    await page.goto("http://localhost:3000/guide.html#submit-return", { waitUntil: "load" });
    await expect(page.locator("#guideJourneys")).toHaveAttribute("data-rendered", "true");
    const journey = page.locator("details.guide-journey#submit-return");
    await expect(journey).toHaveAttribute("open", "");
    const steps = journey.locator("li.guide-step");
    await expect(steps).toHaveCount(video.walkthrough.length);
    await expect(journey.locator(".guide-step-title")).toHaveText(video.walkthrough.map((scene) => scene.headline));
    await expect(journey.locator(".guide-caption")).toHaveText(video.walkthrough.map((scene) => scene.instruction ?? scene.caption));
    await expect(journey.locator("img")).toHaveCount(0);
    await expect(journey.locator(".guide-thumb")).toHaveCount(0);
    await expect(journey.locator(".guide-test-note")).toHaveCount(0);
    await expect(steps.filter({ hasText: "File with DIY Accounting Submit" }).first()).toBeVisible();
  });

  test("the revised accounts journey shows where revised accounts are offered, prod included", async ({ page }) => {
    await serveRealSite(page);
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    const journey = page.locator("details.guide-journey#amend-company-accounts");
    await journey.locator("summary").click();
    await expect(journey.locator("ol.guide-steps-list > li").first()).toBeVisible();
    await expect(journey.locator(".guide-caption").first()).toHaveText("Choose the receipt of the accounts filing you want to revise.");

    await page.route("**/submit.environment-name.txt", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "prod" }));
    await page.goto("http://localhost:3000/guide.html", { waitUntil: "load" });
    await expect(page.locator("details#file-small-company-accounts")).toBeAttached();
    await expect(page.locator("details#amend-company-accounts")).toHaveCount(1);
  });
});
