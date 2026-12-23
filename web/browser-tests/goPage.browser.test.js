// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/goPage.browser.test.js
// The /go/<video id> page: it sends the reader on to the video's task page, and for an id it does
// not list it shows the site's header and the links by family, readable at a phone's width.

import { test, expect } from "@playwright/test";
import { PHONE_AND_DESKTOP_WIDTHS, expectLinksByFamily, serveShortLinkSite } from "./shortLinkSite.js";

test("a known id sends the reader to its task page with the video's campaign", async ({ page }) => {
  await serveShortLinkSite(page);
  await page.goto("http://localhost:3000/go/file-micro-entity-accounts");
  await page.waitForURL(/\/micro-entity-accounts\.html\?/);
  const landed = new URL(page.url());
  expect(landed.searchParams.get("utm_campaign")).toBe("file-micro-entity-accounts");
  await expect(page.locator("h1")).toContainText("micro-entity accounts");
});

for (const width of PHONE_AND_DESKTOP_WIDTHS) {
  test(`an unknown id shows the site's header and the links by family, without sideways scroll, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serveShortLinkSite(page);
    await page.goto("http://localhost:3000/go/no-such-video", { waitUntil: "load" });

    await expect(page.locator("#goStatus")).toHaveText(
      "This link names no video we know. Choose the video you watched to open the page where you do the task.",
    );
    await expectLinksByFamily(page, "go", "The page for this video");
  });
}
