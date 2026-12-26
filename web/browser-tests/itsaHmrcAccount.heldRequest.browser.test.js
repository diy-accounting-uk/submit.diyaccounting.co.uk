// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaHmrcAccount.heldRequest.browser.test.js
// The HMRC account of an Income Tax page that holds a request while the reader signs in to HMRC.

import { test, expect } from "@playwright/test";
import { fileFromCheckPage } from "./ukPropertyBooks.js";
import { LIVE_HOST, REQUEST_PAGES, PENDING_REQUEST, openItsaPage, startSignIn, bundleReadSettled } from "./itsaHmrcAccountPages.js";

// These forms open a check page, and the button there sends the request.
const FILED_FROM_A_CHECK_PAGE = [
  "itsaSelfEmploymentPeriodForm",
  "itsaSelfEmploymentPeriodAmendForm",
  "itsaUkPropertyPeriodForm",
  "itsaUkPropertyPeriodAmendForm",
];

test.describe("An Income Tax page holding a request uses the HMRC account the bundles chose", () => {
  for (const { page: pageName, form, pendingKey } of REQUEST_PAGES) {
    test(`a synthetic account opening ${pageName} in a new tab sees the synthetic indicator`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true, storedAccount: null });
      await expect(page.locator("#syntheticIndicator")).toBeVisible();
    });

    test(`a live account whose tab holds a synthetic account signs in to live HMRC from ${pageName}`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic" });
      await startSignIn(page, form);
      if (FILED_FROM_A_CHECK_PAGE.includes(form)) await fileFromCheckPage(page);
      await expect.poll(() => seen.signIns, { timeout: 10_000 }).toEqual([LIVE_HOST]);
      await expect(page.locator("#syntheticIndicator")).toBeHidden();
    });

    test(`cancelling a request on ${pageName} keeps the HMRC account the bundles chose`, async ({ page }) => {
      await openItsaPage(page, pageName, { synthetic: true });
      expect(await bundleReadSettled(page)).toBe("synthetic");
      await page.evaluate(() => cancelRequest());
      expect(await page.evaluate(() => sessionStorage.getItem("hmrcAccount"))).toBe("synthetic");
    });

    test(`a failed request on ${pageName} names the synthetic account and keeps it`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, {
        synthetic: true,
        storedAccount: null,
        pending: { key: pendingKey, request: PENDING_REQUEST },
      });
      await expect.poll(() => seen.hmrcCalls, { timeout: 10_000 }).toEqual(["synthetic"]);
      await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), pendingKey), { timeout: 10_000 }).toBeNull();
      expect(await page.evaluate(() => sessionStorage.getItem("hmrcAccount"))).toBe("synthetic");
    });

    test(`${pageName} says the account is not decided and signs in nowhere when the bundle read never answers`, async ({ page }) => {
      const seen = await openItsaPage(page, pageName, { synthetic: false, storedAccount: "synthetic", bundleAnswerMs: null });
      await startSignIn(page, form);
      const banner = page.locator("p.hint[data-feature-status]").first();
      await expect(banner).toContainText("Status: checking your account.", { timeout: 20_000 });
      await page.waitForTimeout(1000);
      expect(seen.signIns).toEqual([]);
    });
  }
});
