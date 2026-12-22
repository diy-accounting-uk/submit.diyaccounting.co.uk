// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/formFieldStandards.browser.test.js
// The form field standards demo page fits the screen, and a table wider than the screen scrolls in its own box.

import { test, expect } from "@playwright/test";
import path from "path";
import { pathToFileURL } from "url";

const PAGE_URL = pathToFileURL(path.join(process.cwd(), "web/public/docs/hmrc-form-field-standards/index.html")).href;

for (const width of [1440, 390, 320]) {
  test(`the page does not scroll sideways at ${width} px, and each reference table can be read to its last column`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PAGE_URL, { waitUntil: "load" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const boxes = page.locator(".table-scroll");
    await expect(boxes).toHaveCount(2);
    for (const box of await boxes.all()) {
      const { headingRight, boxRight } = await box.evaluate((node) => {
        node.scrollTo({ left: node.scrollWidth });
        const lastHeading = [...node.querySelectorAll("th")].at(-1);
        return { headingRight: lastHeading.getBoundingClientRect().right, boxRight: node.getBoundingClientRect().right };
      });
      expect(boxRight).toBeLessThanOrEqual(width);
      expect(headingRight).toBeLessThanOrEqual(boxRight + 1);
    }
  });
}
