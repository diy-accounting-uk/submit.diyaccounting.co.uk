// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountActivity.browser.test.js
// The account activity page lists the signed-in customer's sign-ins and account actions, newest
// first, pages on with "Show older activity", and reads in Welsh on its Welsh copy.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN, screenshotAll } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const firstPage = {
  activity: [
    {
      occurredAt: "2026-12-01T09:30:00.000Z",
      kind: "sign-in",
      event: "site-sign-in",
      appClient: "submit",
      provider: "Google",
      country: "GB",
    },
    { occurredAt: "2026-11-30T15:05:00.000Z", kind: "filing", event: "vat-return-submitted", appClient: "submit" },
    { occurredAt: "2026-11-29T11:00:00.000Z", kind: "book", event: "book-saved", appClient: "books", product: "ltd" },
  ],
  next: "2026-11-29T11:00:00.000Z#4f1c2b9e-0d7a-4a51-9a3e-2b6d8c1e5f70",
};
const secondPage = {
  activity: [
    {
      occurredAt: "2026-11-03T08:00:00.000Z",
      kind: "companies-house-grant",
      event: "companies-house-token-exchanged",
      appClient: "submit",
    },
    { occurredAt: "2026-11-02T08:00:00.000Z", kind: "hmrc-grant", event: "hmrc-access-removed", appClient: "submit" },
    { occurredAt: "2026-11-01T08:00:00.000Z", kind: "hmrc-grant", event: "hmrc-token-exchanged", appClient: "submit" },
  ],
  next: null,
};

async function openActivity(page, path = "account-activity.html") {
  const requests = [];
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/account/activity") {
        requests.push(url.searchParams.get("before"));
        return url.searchParams.get("before") ? secondPage : firstPage;
      }
      if (url.pathname === "/api/v1/bundle") return { bundles: [], tokensRemaining: 0 };
      return undefined;
    },
  });
  await page.goto(`${SITE_ORIGIN}/${path}`, { waitUntil: "domcontentloaded" });
  return requests;
}

test.describe("account activity page", () => {
  test("lists the customer's sign-ins and account actions and pages on to older ones", async ({ page }) => {
    const requests = await openActivity(page);
    const rows = page.locator("#activityTable tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Signed in with Google");
    await expect(rows.nth(0)).toContainText("1 December 2026");
    await expect(rows.nth(0)).toContainText("This website, United Kingdom");
    await expect(rows.nth(1)).toContainText("VAT return sent to HMRC");
    await expect(rows.nth(2)).toContainText("DIYA-GL book saved");
    await expect(rows.nth(2)).toContainText("DIYA-GL");

    const older = page.getByRole("button", { name: "Show older activity" });
    await expect(older).toBeVisible();
    await older.click();
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(3)).toContainText("Companies House access granted");
    await expect(rows.nth(4)).toContainText("HMRC access removed");
    await expect(rows.nth(5)).toContainText("HMRC access granted");
    await expect(older).toBeHidden();
    expect(requests).toEqual([null, firstPage.next]);
    await expect(page.locator("#hmrcAccessLifetime")).toContainText(
      "Access you give an assistant ends by itself after 24 hours and that is not listed.",
    );
    await screenshotAll(page, "account-activity", "account-activity");
  });

  test("an account with no activity shows the sentence and no table", async ({ page }) => {
    await serveRealSite(page, {
      signedIn: true,
      apiHandler: (url) => {
        if (url.pathname === "/api/v1/account/activity") return { activity: [], next: null };
        if (url.pathname === "/api/v1/bundle") return { bundles: [], tokensRemaining: 0 };
        return undefined;
      },
    });
    await page.goto(`${SITE_ORIGIN}/account-activity.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#activityEmpty")).toHaveText("No account activity yet.");
    await expect(page.locator("#activityTable")).toBeHidden();
    await expect(page.getByRole("columnheader", { name: "When" })).toHaveCount(0);
  });

  test("the Welsh copy names each entry in Welsh", async ({ page }) => {
    await openActivity(page, "cy/account-activity.html");
    const rows = page.locator("#activityTable tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Wedi mewngofnodi gyda Google");
    await expect(rows.nth(0)).toContainText("1 Rhagfyr 2026 am 09:30");
    await expect(page.locator("h1")).toHaveText("Gweithgarwch eich cyfrif");
  });

  test("the bundles page links to the account activity", async ({ page }) => {
    await openActivity(page, "bundles.html");
    await expect(page.getByRole("link", { name: "Your account activity" })).toHaveAttribute("href", "account-activity.html");
  });
});
