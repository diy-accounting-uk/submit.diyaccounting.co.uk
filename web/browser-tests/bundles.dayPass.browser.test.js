// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/bundles.dayPass.browser.test.js
// bundles.html lists the free Day pass after the paid plans, labels its button "Request Day pass (free)"
// and keeps that label after a status refresh.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN, screenshotAll } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

test.describe("Day pass on the bundles page", () => {
  test("the Day pass card is last and its button reads Request Day pass (free)", async ({ page }) => {
    await serveRealSite(page, {
      signedIn: true,
      apiHandler: (url) => {
        if (url.pathname === "/api/v1/bundle") return { bundles: [], tokensRemaining: 0 };
        if (url.pathname === "/api/v1/pass/my-passes") return { passes: [] };
        return undefined;
      },
    });
    await page.goto(`${SITE_ORIGIN}/bundles.html`, { waitUntil: "domcontentloaded" });

    const dayPassButton = page.locator('#catalogBundles button[data-bundle-id="day-guest"]');
    await expect(dayPassButton).toHaveText("Request Day pass (free)", { timeout: 15000 });

    const names = await page
      .locator("#catalogBundles button[data-bundle-name]")
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-bundle-name")));
    expect(names.indexOf("Resident Tax Agent")).toBeGreaterThanOrEqual(0);
    expect(names.indexOf("Day pass")).toBeGreaterThan(names.lastIndexOf("Resident Tax Agent"));
    expect(names[names.length - 1]).toBe("Day pass");

    await expect(page.locator("#catalogBundles")).toContainText("One day, no card. To keep filing after today, choose a plan above.");
    await screenshotAll(page, "daypass", "bundles-day-pass-last");
  });

  test.describe("in a browser set to another time zone", () => {
    test.use({ timezoneId: "America/New_York" });

    test("a held day pass shows the time it expires in UK time, in words", async ({ page }) => {
      const expiry = new Date(Date.now() + 5 * 3_600_000);
      await serveRealSite(page, {
        signedIn: true,
        apiHandler: (url) => {
          if (url.pathname === "/api/v1/bundle") {
            return {
              bundles: [
                {
                  bundleId: "day-guest",
                  expiry: expiry.toISOString(),
                  allocated: true,
                  tokensGranted: 3,
                  tokensRemaining: 3,
                },
              ],
              tokensRemaining: 3,
            };
          }
          if (url.pathname === "/api/v1/pass/my-passes") return { passes: [] };
          return undefined;
        },
      });
      await page.goto(`${SITE_ORIGIN}/bundles.html`, { waitUntil: "domcontentloaded" });
      const london = (options) => expiry.toLocaleString("en-GB", { timeZone: "Europe/London", ...options });
      const expected = `expires ${london({ day: "numeric", month: "long", year: "numeric" })} at ${london({ hour: "2-digit", minute: "2-digit" })} UK time`;
      const held = page.locator("#currentBundles");
      await expect(held).toContainText(expected, { timeout: 15000 });
      await expect(held).not.toContainText("GMT");
      await held.screenshot({ path: "target/browser-test-results/look/bundles-day-pass-expiry.png" });
    });
  });
});
