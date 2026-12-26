// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaHmrcAccount.statusLine.browser.test.js
// The HMRC account of the foreign property period pages, and the status line and synthetic indicator that follow the account.

import { test, expect } from "@playwright/test";
import {
  LIVE_HOST,
  SANDBOX_HOST,
  REQUEST_PAGES,
  PENDING_REQUEST,
  openItsaPage,
  startSignIn,
  bundleReadSettled,
  READING_PAGES,
} from "./itsaHmrcAccountPages.js";

// The foreign property period pages, by the form that sends their request (or the button that loads
// one), the sessionStorage key that holds it while the reader signs in to HMRC, and the request held.
const FOREIGN_PROPERTY_PAGES = [
  {
    page: "foreignPropertyPeriod.html",
    form: "itsaForeignPropertyPeriodForm",
    button: "loadCurrentTotalBtn",
    pendingKey: "pendingForeignPropertyPeriodRequest",
    request: { action: "loadTotal", criteria: PENDING_REQUEST },
  },
  {
    page: "foreignPropertyPeriodAmend.html",
    form: "itsaForeignPropertyPeriodAmendForm",
    button: "loadBtn",
    pendingKey: "pendingForeignPropertyPeriodAmendRequest",
    request: { action: "load", criteria: PENDING_REQUEST },
  },
  {
    page: "foreignPropertyPeriodView.html",
    form: "itsaForeignPropertyPeriodViewForm",
    pendingKey: "pendingForeignPropertyPeriodViewRequest",
    request: PENDING_REQUEST,
  },
  {
    page: "foreignPropertyPeriods.html",
    form: "itsaForeignPropertyPeriodsForm",
    pendingKey: "pendingForeignPropertyPeriodsRequest",
    request: PENDING_REQUEST,
  },
];

const ALL_PAGES = [...REQUEST_PAGES, ...FOREIGN_PROPERTY_PAGES, ...READING_PAGES].map(({ page }) => page);

test.describe("A foreign property period page uses the HMRC account the bundles chose", () => {
  for (const { page: pageName, form, button, pendingKey, request } of FOREIGN_PROPERTY_PAGES) {
    test(`a synthetic account opening ${pageName} in a new tab sees the synthetic indicator`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true, storedAccount: null });
      await expect(page.locator("#syntheticIndicator")).toBeVisible();
    });

    test(`a live account whose tab holds a synthetic account signs in to live HMRC from ${pageName}`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic" });
      await startSignIn(page, form, button);
      await expect.poll(() => seen.signIns, { timeout: 10_000 }).toEqual([LIVE_HOST]);
      await expect(page.locator("#syntheticIndicator")).toBeHidden();
    });

    test(`the Cancel button on ${pageName} keeps the HMRC account the bundles chose`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true });
      expect(await bundleReadSettled(page)).toBe("synthetic");
      await page.evaluate(() => document.getElementById("cancelRequestBtn").click());
      expect(await page.evaluate(() => sessionStorage.getItem("hmrcAccount"))).toBe("synthetic");
    });

    test(`a failed request on ${pageName} names the synthetic account and keeps it`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, {
        synthetic: true,
        storedAccount: null,
        bundleAnswerMs: 4000,
        pending: { key: pendingKey, request },
      });
      await expect.poll(() => seen.hmrcCalls.length, { timeout: 10_000 }).toBeGreaterThan(0);
      expect(seen.hmrcCalls).toEqual(["synthetic"]);
      expect(await page.evaluate(() => sessionStorage.getItem("hmrcAccount"))).toBe("synthetic");
    });

    test(`${pageName} says the account is not decided and signs in nowhere when the bundle read never answers`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic", bundleAnswerMs: null });
      await startSignIn(page, form, button);
      const banner = page.locator("p.hint[data-feature-status]").first();
      await expect(banner).toContainText("Status: checking your account.", { timeout: 20_000 });
      await page.waitForTimeout(1000);
      expect(seen.signIns).toEqual([]);
    });
  }
});

test.describe("The Cancel button on a foreign property period page cancels the request held for the HMRC sign-in", () => {
  for (const { page: pageName, pendingKey } of FOREIGN_PROPERTY_PAGES) {
    test(`the Cancel button on ${pageName} keeps the reader signed in and removes the held request`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: false });
      await page.waitForFunction(() => window.clearSession);
      await page.evaluate((key) => {
        sessionStorage.setItem(key, JSON.stringify({ nino: "AA123456A" }));
        document.getElementById("cancelRequestBtn").click();
      }, pendingKey);
      expect(await page.evaluate(() => localStorage.getItem("cognitoIdToken"))).toBe("test-id-token");
      expect(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey)).toBeNull();
    });
  }
});

test.describe("An Income Tax page's status line follows the HMRC service its calls go to", () => {
  for (const pageName of ALL_PAGES) {
    test(`${pageName} shows only the sandbox status to a synthetic account opening it in a new tab`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true, storedAccount: null });
      const banner = page.locator("p.hint[data-feature-status]").first();
      await expect(banner).toBeVisible();
      await expect(banner).toHaveAttribute("data-feature-status", "sandbox");
      await expect(banner).toHaveAttribute("role", "status");
      await expect(banner).toContainText("Status: sandbox.");
      await expect(banner).toContainText("Nothing you send reaches your real HMRC record.");
      expect(await page.evaluate(() => [...window.__shownStatuses])).toEqual(["sandbox"]);
    });

    test(`${pageName} shows the sandbox status to a live account when HMRC's test API is the service`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic", hmrcHost: SANDBOX_HOST });
      const banner = page.locator("p.hint[data-feature-status]").first();
      await expect(banner).toBeVisible();
      await expect(banner).toHaveAttribute("data-feature-status", "sandbox");
      await expect(banner).toHaveAttribute("role", "status");
      expect(await page.evaluate(() => [...window.__shownStatuses])).toEqual(["sandbox"]);
    });
  }

  test("the obligations page says the account is not decided when the bundle read never answers", async ({ page }) => {
    await openItsaPage(page, "obligations.html", { synthetic: false, storedAccount: "synthetic", bundleAnswerMs: null });
    const banner = page.locator("p.hint[data-feature-status]").first();
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(banner).toHaveAttribute("data-feature-status", "undecided");
    await expect(banner).toContainText("Status: checking your account.");
    await expect(page.locator("#syntheticIndicator")).toBeHidden();
  });

  test("the Welsh obligations page reads the Welsh sandbox status for a synthetic account", async ({ page }) => {
    await openItsaPage(page, "obligations.html", { synthetic: true, storedAccount: null, welsh: true });
    const banner = page.locator("p.hint[data-feature-status]").first();
    await expect(banner).toHaveAttribute("data-feature-status", "sandbox");
    await expect(banner).toHaveAttribute("role", "status");
    await expect(banner).toContainText("Statws: amgylchedd prawf (sandbox).");
    await expect(banner).toContainText("Nid yw dim byd a anfonwch yn cyrraedd eich cofnod CThEF go iawn.");
  });
});

test.describe("The synthetic indicator follows a second decision of the HMRC account", () => {
  for (const pageName of ["obligations.html", "foreignPropertyPeriods.html", "taxCalculation.html"]) {
    test(`${pageName} shows and hides the synthetic indicator as the bundles change`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: false, bundleAnswerMs: 0 });
      expect(await bundleReadSettled(page)).toBeNull();
      const indicator = page.locator("#syntheticIndicator");
      await expect(indicator).toBeHidden();
      await page.evaluate(() => window.setSyntheticBundle(true));
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("bundle-changed")));
      await expect(indicator).toBeVisible();
      await page.evaluate(() => window.setSyntheticBundle(false));
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("bundle-changed")));
      await expect(indicator).toBeHidden();
    });
  }
});
