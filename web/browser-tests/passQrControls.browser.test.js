// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/passQrControls.browser.test.js
// The pass cards of the bundles page and of the operator's campaign pass page share one set of QR
// controls: the QR image behind a toggle, Download named after the pass code, Share that sends the
// PNG where the browser can share files, Copy link, Post, and the full pass URL as a link.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const pass = {
  code: "tiger-happy-mountain-silver",
  bundleId: "week-guest",
  createdAt: "2026-09-14T09:00:00.000Z",
  validFrom: "2026-09-14T09:00:00.000Z",
  validUntil: "2026-12-31T00:00:00.000Z",
  passTypeId: "digital-pass",
  maxUses: 50,
  useCount: 0,
  figures: { uses: 0, newAccounts: null, filed: null, subscribers: null, paidCharges: null, fewerThanThree: true, lastUsed: null },
};

const campaignPass = {
  ...pass,
  code: "river-calm-stone-amber",
  passTypeId: "custom-campaign",
  usesPerAccount: 1,
  grants: [{ bundleId: "invited-guest", duration: "P3M" }],
};

// navigator.share and navigator.canShare, stubbed: each share call's title, url and files are kept
// on window.shared, so the test can read what the page sent.
async function stubShare(page, { canShare }) {
  await page.addInitScript((allow) => {
    window.shared = [];
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => allow });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files, title, url }) => {
        window.shared.push({ title, url, files: files.map((file) => ({ name: file.name, type: file.type, size: file.size })) });
      },
    });
  }, canShare);
}

async function openBundles(page) {
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/pass/my-passes") return { passes: [pass], count: 1 };
      if (url.pathname === "/api/v1/bundle") return { bundles: [], tokensRemaining: 0 };
      return undefined;
    },
  });
  await page.goto(`${SITE_ORIGIN}/bundles.html`, { waitUntil: "domcontentloaded" });
  const card = page.locator(`#myGeneratedPasses [data-pass-code="${pass.code}"]`);
  await expect(card).toBeVisible();
  return card;
}

async function openCampaignPasses(page) {
  await serveRealSite(page, {
    origin: SITE_ORIGIN,
    signedIn: true,
    apiHandler: (url) => (url.pathname === "/api/v1/pass/campaign" ? { passes: [campaignPass], count: 1 } : undefined),
  });
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.goto(`${SITE_ORIGIN}/operator/campaign-passes.html`, { waitUntil: "domcontentloaded" });
  const card = page.locator(`#cpList [data-pass-code="${campaignPass.code}"]`);
  await expect(card).toBeVisible();
  return card;
}

const pages = [
  { name: "the bundles page", open: openBundles, code: pass.code },
  { name: "the campaign pass page", open: openCampaignPasses, code: campaignPass.code },
];

for (const { name, open, code } of pages) {
  test.describe(`the QR controls of a pass card on ${name}`, () => {
    test("show the QR image on the toggle, and the full pass URL as a link", async ({ page }) => {
      const card = await open(page);
      const url = `${SITE_ORIGIN}/pass.html?pass=${code}`;

      await expect(card.locator("a.pass-url-link")).toHaveText(url);
      await expect(card.locator("a.pass-url-link")).toHaveAttribute("href", url);
      await expect(card.locator(".pass-qr-image")).toBeHidden();
      await card.locator(".pass-qr-toggle").click();
      const image = card.locator(".pass-qr-image");
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
      expect(await image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
      await expect(card.locator(".pass-qr-toggle")).toHaveText("Hide QR code");
      await expect(card.locator(".pass-copy-link")).toHaveAttribute("data-pass-url", url);
      await expect(card.locator(".pass-post")).toHaveAttribute("href", /marketing\.diyaccounting\.co\.uk\/\?pass=/);
    });

    test("download the QR code as a PNG named after the pass code", async ({ page }) => {
      const card = await open(page);
      const download = card.locator(".pass-qr-download");

      await expect(download).toHaveAttribute("download", `${code}.png`);
      await expect(download).toHaveAttribute("href", /^data:image\/png;base64,/);
      const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
      expect(file.suggestedFilename()).toBe(`${code}.png`);
    });

    test("share the QR code as a PNG file when the browser can share files", async ({ page }) => {
      await stubShare(page, { canShare: true });
      const card = await open(page);
      const share = card.locator(".pass-qr-share");

      await expect(share).toBeEnabled();
      await share.click();
      await expect.poll(() => page.evaluate(() => window.shared.length)).toBe(1);
      const [shared] = await page.evaluate(() => window.shared);
      expect(shared.url).toBe(`${SITE_ORIGIN}/pass.html?pass=${code}`);
      expect(shared.files).toHaveLength(1);
      expect(shared.files[0]).toEqual(expect.objectContaining({ name: `${code}.png`, type: "image/png" }));
      expect(shared.files[0].size).toBeGreaterThan(0);
    });

    test("offer no Share button when the browser can neither share files nor copy an image", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
        Object.defineProperty(window, "ClipboardItem", { configurable: true, value: undefined });
      });
      const card = await open(page);

      await expect(card.locator(".pass-qr-download")).toBeVisible();
      await expect(card.locator(".pass-qr-share")).toHaveCount(0);
    });
  });
}
