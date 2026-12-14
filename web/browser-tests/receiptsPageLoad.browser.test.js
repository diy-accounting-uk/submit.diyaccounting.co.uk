// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/receiptsPageLoad.browser.test.js
// The receipts list call logs a receipts-viewed event, so one load of the receipts page lists the
// receipts once. The page's prefetch HEAD only warms the route, and the window taking focus again
// lists nothing.

import { test, expect } from "@playwright/test";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

const RECEIPTS = {
  receipts: [{ name: "receipt-1.json", receiptKind: "vat-return", timestamp: "2026-11-01T10:00:00Z", periodKey: "26A1" }],
  filingsInProgress: [],
  companyTaxReturnsInProgress: [],
};

test("one load of the receipts page lists the receipts once, and a window focus lists them no more", async ({ page }) => {
  const listCalls = { GET: 0, HEAD: 0 };
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/hmrc/receipt") listCalls[request.method()] = (listCalls[request.method()] || 0) + 1;
  });
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => (url.pathname === "/api/v1/hmrc/receipt" ? RECEIPTS : undefined),
  });

  await page.goto(`${SITE_ORIGIN}/hmrc/receipt/receipts.html`, { waitUntil: "networkidle" });
  await expect(page.locator("#receiptsTable")).toBeVisible();

  for (let focus = 0; focus < 5; focus++) await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForLoadState("networkidle");

  expect(listCalls.GET).toBe(1);
  expect(listCalls.HEAD).toBeLessThanOrEqual(1);
});
