// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/legalInlineLinks.browser.test.js
//
// On the legal pages a link inside a sentence sits on the sentence's line, and a link in a table
// cell sits level with the other cells of its row. The contents list keeps its padded links.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { serveSiteStyles } from "./hmrcFieldTableAssets.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const SHOTS_DIR = path.join(process.cwd(), "target/browser-test-results/look");
const PAGES = ["security.html", "privacy.html", "terms.html", "accessibility.html"];

async function openPage(page, pagePath, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/*.js", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await serveSiteStyles(page);
  // On a phone a table stacks, and this script gathers a cell's text and links into one value.
  await page.route("**/lib/stacked-table.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/stacked-table.js"), "utf-8"),
    }),
  );
  const url = `http://localhost:3000/${pagePath}`;
  const html = fs.readFileSync(path.join(PUBLIC_DIR, pagePath), "utf-8");
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "load" });
}

// For each link in a list item or table cell outside the contents list: how far the top of its words
// sits off the line grid of the item or cell, whose first line starts at the top of its first words.
// In a table row laid out side by side, the cell's first line is also measured against another cell's.
function linkOffsets() {
  const textTop = (node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, (text) =>
      text.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    );
    const range = document.createRange();
    range.selectNodeContents(walker.nextNode());
    return range.getClientRects()[0]?.top;
  };
  const offGrid = (distance, lineHeight) => {
    const rest = ((distance % lineHeight) + lineHeight) % lineHeight;
    return Math.round(Math.min(rest, lineHeight - rest));
  };
  return [...document.querySelectorAll(".legal li a, .legal td a")]
    .filter((link) => !link.closest(".legal-contents"))
    .map((link) => {
      const holder = link.closest("td, li");
      const lineHeight = parseFloat(getComputedStyle(holder).lineHeight);
      let offset = offGrid(textTop(link) - textTop(holder), lineHeight);
      if (holder.tagName === "TD") {
        const sideBySide = (each) => Math.abs(each.getBoundingClientRect().top - holder.getBoundingClientRect().top) < 1;
        const other = [...holder.parentElement.cells].find((each) => each !== holder && each.textContent.trim() && sideBySide(each));
        if (other) offset = Math.max(offset, Math.round(Math.abs(textTop(holder) - textTop(other))));
      }
      return { link: link.textContent.trim(), offset };
    });
}

test.describe("Legal pages - links inside text and table rows", () => {
  for (const [pagePath, width] of PAGES.flatMap((each) => [
    [each, 1280],
    [each, 390],
  ])) {
    test(`keeps each link in a sentence or table row on its line, ${pagePath} at ${width}px`, async ({ page }) => {
      await openPage(page, pagePath, width);
      if (pagePath === "security.html" && width === 1280) {
        const row = page.locator("td", { hasText: "OWASP ZAP" }).locator("xpath=..");
        await row.scrollIntoViewIfNeeded();
        await page
          .locator("#main-content, main")
          .first()
          .screenshot({ path: path.join(SHOTS_DIR, "security-inline-links.png") });
      }
      const offsets = await page.evaluate(linkOffsets);
      expect(offsets.length).toBeGreaterThan(0);
      for (const { link, offset } of offsets) expect(offset, link).toBeLessThanOrEqual(1);
    });
  }

  test("wraps a long link in a sentence with the text, from the line its sentence is on", async ({ page }) => {
    await openPage(page, "security.html", 390);
    const fragments = await page.evaluate(() => {
      const item = document.querySelector(".legal li");
      item.replaceChildren(
        document.createTextNode("Read the "),
        Object.assign(document.createElement("a"), {
          href: "privacy.html",
          textContent: "privacy notice section on processors, recipients and international transfers of your data",
        }),
        document.createTextNode(" before you start."),
      );
      item.scrollIntoView();
      const link = item.querySelector("a");
      const before = document.createRange();
      before.setStart(item.firstChild, 7);
      before.setEnd(item.firstChild, 8);
      return {
        beforeTop: before.getClientRects()[0].top,
        rects: [...link.getClientRects()].map(({ top, height }) => ({ top, height })),
      };
    });
    await page
      .locator(".legal li")
      .first()
      .screenshot({ path: path.join(SHOTS_DIR, "security-long-link-390.png") });
    expect(fragments.rects.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(fragments.rects[0].top + 4 - fragments.beforeTop)).toBeLessThanOrEqual(2);
    for (const { height } of fragments.rects) expect(height).toBeGreaterThanOrEqual(24);
  });

  test("keeps the contents list's links padded to a 32 px target", async ({ page }) => {
    await openPage(page, "privacy.html");
    const heights = await page
      .locator(".legal-contents li > a")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(32);
  });
});
