// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/filingResultPanelLayout.browser.test.js
// The filing result panel with the site's stylesheet: every value sits at the right edge at every width,
// and an identifier one line can hold is never broken across lines.

import { test, expect } from "@playwright/test";
import { serveFilingResultPanel, serveSiteStyles } from "./hmrcFieldTableAssets.js";

const PAGE_URL = "http://localhost:3000/hmrc/itsa/panel.html";
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="../../submit.css"></head>
<body><main id="mainContent"><div id="result" class="results-container"></div></main></body></html>`;

const RESULT = {
  heading: "Quarterly update filed",
  filed: "Self-employment quarterly update",
  period: { start: "2025-04-06", end: "2025-07-05" },
  taxYear: "2025-26",
  business: [
    { label: "National Insurance number", value: "AA123456A" },
    { label: "Business ID", value: "XAIS12345678901" },
  ],
  figures: [
    { label: "Turnover", amount: 28050 },
    { label: "Disallowable expenses", amount: 120.5 },
  ],
  references: [
    { by: "HMRC", label: "HMRC period ID", value: "2025-04-06_2025-07-05" },
    { by: "HMRC", value: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42" },
  ],
  receiptHref: "../receipt/receipts.html?receipt=r.json",
};

async function drawPanel(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await serveSiteStyles(page);
  await serveFilingResultPanel(page);
  await page.route(PAGE_URL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: PAGE }));
  await page.goto(PAGE_URL, { waitUntil: "load" });
  await page.evaluate(async (result) => {
    const { renderFilingResult } = await import("../../lib/filing-result-panel.js");
    renderFilingResult(document.getElementById("result"), result);
  }, RESULT);
}

// For each row: whether its value ends at the row's right edge and is right-aligned, and on how many lines
// the value lies.
function rowLayout(page) {
  return page.locator(".filing-result .receipt-item").evaluateAll((items) =>
    items.map((item) => {
      const value = item.lastElementChild;
      const range = document.createRange();
      range.selectNodeContents(value);
      const lineTops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
      return {
        text: value.textContent,
        atRightEdge: Math.abs(item.getBoundingClientRect().right - value.getBoundingClientRect().right) <= 1,
        alignedRight: getComputedStyle(value).textAlign === "right",
        lines: lineTops.size,
      };
    }),
  );
}

for (const width of [1440, 390, 320]) {
  test(`at ${width} every value sits at the right edge and the period ID stays on one line`, async ({ page }) => {
    await drawPanel(page, width);
    const rows = await rowLayout(page);
    expect(rows.length).toBe(9);
    for (const row of rows) {
      expect(row.atRightEdge, row.text).toBe(true);
      expect(row.alignedRight, row.text).toBe(true);
    }
    expect(rows.find((row) => row.text === "2025-04-06_2025-07-05").lines).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
