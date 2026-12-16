// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/filingResultPanelFocus.browser.test.js
// The filing result panel with the site's stylesheet: the heading the panel focuses draws no focus ring,
// and the receipt link draws the site's ring when the keyboard reaches it.

import { test, expect } from "@playwright/test";
import { serveFilingResultPanel, serveSiteStyles } from "./hmrcFieldTableAssets.js";

const PAGE_URL = "http://localhost:3000/hmrc/itsa/panel.html";
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="../../submit.css"></head>
<body><main id="mainContent"><div id="result" class="results-container"></div></main></body></html>`;

const RESULT = {
  heading: "Quarterly update filed",
  period: { start: "2025-04-06", end: "2025-07-05" },
  references: [{ by: "HMRC", value: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42" }],
  receiptHref: "../receipt/receipts.html?receipt=r.json",
};

async function drawPanel(page) {
  await serveSiteStyles(page);
  await serveFilingResultPanel(page);
  await page.route(PAGE_URL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: PAGE }));
  await page.goto(PAGE_URL, { waitUntil: "load" });
  await page.evaluate(async (result) => {
    const { renderFilingResult } = await import("../../lib/filing-result-panel.js");
    renderFilingResult(document.getElementById("result"), result);
  }, RESULT);
}

function ring(locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle === "none" ? "none" : style.outlineWidth, shadow: style.boxShadow };
  });
}

test("the heading holds the focus and draws no ring", async ({ page }) => {
  await drawPanel(page);
  const heading = page.locator(".filing-result h3");
  await expect(heading).toBeFocused();
  expect(await ring(heading)).toEqual({ outline: "none", shadow: "none" });
});

test("the receipt link draws a ring when the keyboard reaches it", async ({ page }) => {
  await drawPanel(page);
  await page.keyboard.press("Tab");
  const link = page.locator(".filing-result-receipt");
  await expect(link).toBeFocused();
  const linkRing = await ring(link);
  expect(linkRing.outline).not.toBe("none");
  expect(linkRing.shadow).not.toBe("none");
});
