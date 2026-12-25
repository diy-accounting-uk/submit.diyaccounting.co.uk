// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaHmrcAccount.readingPages.browser.test.js
// The HMRC account of the Income Tax pages that read from HMRC, with and without an HMRC grant.

import { test, expect } from "@playwright/test";
import { LIVE_HOST, openItsaPage, startSignIn, READING_PAGES } from "./itsaHmrcAccountPages.js";

// The pages whose requests go through the shared HMRC service functions while an HMRC grant is held,
// so nothing on the page names the account before the request is sent.
const GRANT_REQUEST_PAGES = READING_PAGES.filter(
  ({ page }) => !["dashboard.html", "finalDeclaration.html", "taxCalculation.html"].includes(page),
);

test.describe("The other Income Tax pages use the HMRC account the bundles chose", () => {
  for (const { page: pageName, form, request } of READING_PAGES) {
    test(`a synthetic account opening ${pageName} in a new tab sees the synthetic indicator`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true, storedAccount: null });
      await expect(page.locator("#syntheticIndicator")).toBeVisible();
    });

    test(`a live account whose tab holds a synthetic account signs in to live HMRC from ${pageName}`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic" });
      await startSignIn(page, form, undefined, request);
      await expect.poll(() => seen.signIns, { timeout: 10_000 }).toEqual([LIVE_HOST]);
      await expect(page.locator("#syntheticIndicator")).toBeHidden();
    });

    test(`${pageName} says the account is not decided and signs in nowhere when the bundle read never answers`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic", bundleAnswerMs: null });
      await startSignIn(page, form, undefined, request);
      const banner = page.locator("p.hint[data-feature-status]").first();
      await expect(banner).toContainText("Status: checking your account.", { timeout: 20_000 });
      await page.waitForTimeout(1000);
      expect(seen.signIns).toEqual([]);
    });
  }
});

test.describe("An Income Tax page holding an HMRC grant names the account the bundles chose on its request", () => {
  for (const { page: pageName, form, request } of GRANT_REQUEST_PAGES) {
    test(`a live account whose tab holds a synthetic account names no synthetic account on a request from ${pageName}`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        sessionStorage.setItem("hmrcGrantId", "test-grant");
        sessionStorage.setItem("hmrcTokenScope", "read:self-assessment write:self-assessment");
      });
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic", bundleAnswerMs: 3000 });
      await startSignIn(page, form, undefined, request);
      await expect.poll(() => seen.hmrcCalls.length, { timeout: 10_000 }).toBeGreaterThan(0);
      expect(seen.hmrcCalls).not.toContain("synthetic");
      expect(seen.signIns).toEqual([]);
    });
  }
});
