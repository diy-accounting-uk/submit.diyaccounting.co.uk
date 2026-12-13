// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/settings.browser.test.js
//
// The settings page behind the header cog: the preview features switch (this account and this
// browser), the operator features switch (this session), the pass generation switch (this account), and
// the due date reminders switch (this account, where the due list is offered).

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = process.env.SETTINGS_SCREENSHOT_DIR;

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

// Serves the real site from disk with a signed-in user. The bundles route answers from `account`,
// which the account settings route changes, so a setting kept on the server survives a navigation.
async function serveSite(
  page,
  { environmentName = "prod", operator = false, signedIn = true, bundleStatus = 200, stored = {}, bundleIds = ["resident-vat"] } = {},
) {
  const account = { passGeneration: true, ...stored };
  const settingsWrites = [];
  await page.addInitScript((withSignIn) => {
    if (!withSignIn) return;
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("userInfo", JSON.stringify({ email: "person@test.diyaccounting.co.uk", sub: "person-sub" }));
  }, signedIn);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname === "/api/v1/bundle") {
      if (bundleStatus !== 200) {
        return route.fulfill({ status: bundleStatus, contentType: "application/json", body: JSON.stringify({ message: "Unavailable" }) });
      }
      const bundles = bundleIds.map((bundleId) => ({ bundleId, allocated: true }));
      if (operator) bundles.push({ bundleId: "operator", allocated: true });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bundles, tokensRemaining: 5, settings: account }),
      });
    }
    if (url.pathname === "/api/v1/account/settings" && route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      settingsWrites.push(body);
      Object.assign(account, body);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ settings: account }) });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    if (url.pathname === "/submit.environment-name.txt") {
      return route.fulfill({ status: 200, contentType: "text/plain", body: environmentName });
    }
    const pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
  return { account, settingsWrites };
}

async function shoot(page, name) {
  if (!SCREENSHOT_DIR) return;
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${page.viewportSize().width}.png`), fullPage: true });
}

test.describe("Settings page", () => {
  test("a signed-in person whose bundles cannot be read is told the account settings could not be read", async ({ page }) => {
    await serveSite(page, { bundleStatus: 500 });
    await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
    await expect(page.locator("#statusMessagesContainer")).toContainText("Your account settings could not be read");
    await expect(page.locator("#passGenerationSwitch")).toBeDisabled();
  });

  test("a visitor who is not signed in is not told the account settings could not be read", async ({ page }) => {
    await serveSite(page, { signedIn: false });
    await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
    await expect(page.locator("#previewFeaturesSwitch")).toBeAttached();
    await expect(page.locator("#statusMessagesContainer")).not.toContainText("could not be read");
  });

  test("the cog sits between the token refresh button and Sign out and opens the settings page", async ({ page }) => {
    await serveSite(page);
    await page.goto("http://localhost:3000/bundles.html", { waitUntil: "networkidle" });
    const order = await page.evaluate(() => {
      const section = document.querySelector(".login-link").parentNode;
      const names = [...section.children].map((element) => (element.matches(".token-balance") ? "tokens" : element.className));
      return names.filter((name) => ["tokens", "settings-cog", "login-link"].includes(name));
    });
    expect(order).toEqual(["tokens", "settings-cog", "login-link"]);
    await expect(page.locator(".token-balance .token-refresh-btn")).toHaveCount(1);
    await page.locator(".settings-cog").click();
    await expect(page).toHaveURL(/\/settings\.html$/);
    await expect(page.locator("h1")).toHaveText("Settings");
    await shoot(page, "settings");
  });

  test("the Connected sources buttons carry the site's button classes", async ({ page }) => {
    await serveSite(page);
    await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
    const connectStripe = page.locator("#stripeSourceForm button[type='submit']");
    await expect(connectStripe).toBeVisible();
    await expect(connectStripe).toHaveClass("btn");
    await expect(connectStripe).toHaveCSS("display", "inline-flex");
    await expect(page.locator("#paypalSourceForm button[type='submit']")).toHaveClass("btn");
    await expect(page.locator("#stripeSourceRemove")).toHaveClass("btn btn-secondary");
    await expect(page.locator("#stripeSourceRemove")).toBeHidden();
    await expect(page.locator("#paypalSourceRemove")).toHaveClass("btn btn-secondary");
    await expect(page.locator("#paypalSourceRemove")).toBeHidden();
  });

  test.describe("Preview features", () => {
    test("is off by default and prod hides the Practice nav link, the practice page and the Income Tax guide journey", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#previewFeaturesSwitch")).not.toBeChecked();
      await expect(page.locator('.main-nav a[data-activity="practice"]')).toBeHidden();
      await page.goto("http://localhost:3000/practice.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toBeVisible();
      await page.goto("http://localhost:3000/guide.html", { waitUntil: "networkidle" });
      await expect(page.locator("details#itsa-quarterly-update")).toHaveCount(0);
    });

    test("on, shows the nav link, opens the practice page with a sandbox banner and shows the hidden guide content", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").check();
      await shoot(page, "settings-preview-on");

      await page.goto("http://localhost:3000/bundles.html", { waitUntil: "networkidle" });
      await expect(page.locator('.main-nav a[data-activity="practice"]')).toBeVisible();

      await page.goto("http://localhost:3000/practice.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toHaveCount(0);
      const banner = page.locator("[data-preview-sandbox]");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText("Sandbox");

      await page.goto("http://localhost:3000/guide.html", { waitUntil: "networkidle" });
      await expect(page.locator("details#itsa-quarterly-update")).toHaveCount(1);
      await page.goto("http://localhost:3000/help.html", { waitUntil: "networkidle" });
      await page.locator("#faq-search").fill("Self Assessment");
      await expect(page.locator('.faq-item[data-id="self-assessment-itsa"]')).toBeVisible();
    });

    test("on, sends the preview header and the synthetic HMRC account from a page it opened, and off again hides it", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").check();
      await page.goto("http://localhost:3000/practice.html", { waitUntil: "networkidle" });
      await expect(page.locator("[data-preview-sandbox]")).toBeVisible();

      const request = page.waitForRequest((candidate) => candidate.url().endsWith("/api/v1/practice/clients"));
      await page.evaluate(() => fetch("/api/v1/practice/clients"));
      const headers = (await request).headers();
      expect(headers["x-preview-features"]).toBe("on");
      expect(headers["hmrcaccount"]).toBe("synthetic");

      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").uncheck();
      await page.goto("http://localhost:3000/practice.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toBeVisible();
    });

    test("signed in, is saved to the account and kept in this browser", async ({ page }) => {
      const { settingsWrites } = await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").check();
      await expect.poll(() => settingsWrites).toEqual([{ previewFeatures: true }]);
      await expect(page.locator("#previewFeaturesSwitch")).toBeChecked();
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBe("on");
    });

    test("a save the server refuses sets the switch back, leaves this browser following the account, and says the setting was not saved", async ({
      page,
    }) => {
      await serveSite(page);
      await page.route("**/api/v1/account/settings", (route) =>
        route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Unavailable" }) }),
      );
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").click();
      await expect(page.locator("#previewFeaturesSwitch")).not.toBeChecked();
      await expect(page.locator(".status-message")).toContainText("The setting was not saved");
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBeNull();
    });

    test("a save the server refuses puts back the choice this browser held before", async ({ page }) => {
      await page.addInitScript(() => {
        if (!sessionStorage.getItem("choiceSeeded")) {
          localStorage.setItem("previewFeatures", "off");
          sessionStorage.setItem("choiceSeeded", "yes");
        }
      });
      await serveSite(page, { stored: { previewFeatures: false } });
      await page.route("**/api/v1/account/settings", (route) =>
        route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Unavailable" }) }),
      );
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").click();
      await expect(page.locator(".status-message")).toContainText("The setting was not saved");
      await expect(page.locator("#previewFeaturesSwitch")).not.toBeChecked();
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBe("off");
    });

    test("for an operator whose browser holds off and whose account holds on, shows on and lists the Company Tax Return", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        if (!sessionStorage.getItem("choiceSeeded")) {
          localStorage.setItem("previewFeatures", "off");
          sessionStorage.setItem("choiceSeeded", "yes");
        }
      });
      await serveSite(page, { operator: true, stored: { previewFeatures: true }, bundleIds: ["resident-ltd"] });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#previewFeaturesSwitch")).toBeChecked();
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBe("on");
      await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
      await expect(page.locator("#dynamicActivities")).toContainText("File Company Tax Return");
    });

    test("for an operator whose browser holds off and whose account holds on, the home page lists the Company Tax Return", async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.setItem("previewFeatures", "off"));
      await serveSite(page, { operator: true, stored: { previewFeatures: true }, bundleIds: ["resident-ltd"] });
      await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
      await expect(page.locator("#dynamicActivities")).toContainText("File Company Tax Return");
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBe("on");
    });

    test("with no choice made in this browser, follows the account's setting without storing a choice", async ({ page }) => {
      await serveSite(page, { stored: { previewFeatures: true } });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#previewFeaturesSwitch")).toBeChecked();
      expect(await page.evaluate(() => localStorage.getItem("previewFeatures"))).toBeNull();
      await page.goto("http://localhost:3000/practice.html", { waitUntil: "networkidle" });
      await expect(page.locator("[data-preview-sandbox]")).toBeVisible();
    });

    test("says which of the two preview settings does what", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#previewFeaturesTwoSettings")).toHaveText(
        "This switch sets two things: in this browser, it lists the activities this site does not offer yet; with your account, it opens the Company Tax Return to an operator.",
      );
    });

    test("turned on, lists the same activities on a second page of this browser", async ({ page, context }) => {
      await serveSite(page);
      const activities = async (tab) => {
        await tab.goto("http://localhost:3000/", { waitUntil: "networkidle" });
        await expect(tab.locator("#dynamicActivities .activity-group button.btn").first()).toBeVisible();
        return tab.locator("#dynamicActivities .activity-group button.btn").allTextContents();
      };
      const listedWithPreviewOff = await activities(page);

      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").check();
      await expect(page.locator("#previewFeaturesSwitch")).toBeChecked();
      const listedWithPreviewOn = await activities(page);
      expect(listedWithPreviewOn.length).toBeGreaterThan(listedWithPreviewOff.length);

      const secondPage = await context.newPage();
      await serveSite(secondPage);
      expect(await activities(secondPage)).toEqual(listedWithPreviewOn);
    });

    test("on, does not send the preview header from a page the catalogue lists", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#previewFeaturesSwitch").check();
      await page.goto("http://localhost:3000/bundles.html", { waitUntil: "networkidle" });
      const request = page.waitForRequest((candidate) => candidate.url().endsWith("/api/v1/hmrc/vat/obligation"));
      await page.evaluate(() => fetch("/api/v1/hmrc/vat/obligation"));
      const headers = (await request).headers();
      expect(headers["x-preview-features"]).toBe("on");
      expect(headers["hmrcaccount"]).toBeUndefined();
    });
  });

  test.describe("Operator features", () => {
    test("the switch is not shown to a person who is not an operator", async ({ page }) => {
      await serveSite(page, { operator: false });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#previewFeaturesSwitch")).toBeVisible();
      await expect(page.locator("#operatorFeaturesRow")).toBeHidden();
    });

    test("is on by default for an operator, who sees the operator dashboard page", async ({ page }) => {
      await serveSite(page, { operator: true });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#operatorFeaturesSwitch")).toBeVisible();
      await expect(page.locator("#operatorFeaturesSwitch")).toBeChecked();
      await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toHaveCount(0);
    });

    test("off, hides the operator dashboard page and the operator bundle for the session, and on shows them again", async ({ page }) => {
      await serveSite(page, { operator: true });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#operatorFeaturesSwitch").uncheck();
      await shoot(page, "settings-operator-off");

      await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "networkidle" });
      const panel = page.locator("#activityUnavailablePanel");
      await expect(panel).toBeVisible();
      await expect(panel).toContainText("Switched off in your settings");

      await page.goto("http://localhost:3000/bundles.html", { waitUntil: "networkidle" });
      await expect(page.locator('[data-bundle-id="operator"]')).toHaveCount(0);

      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await page.locator("#operatorFeaturesSwitch").check();
      await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toHaveCount(0);
    });
  });

  test.describe("Pass generation", () => {
    test("is on by default and the pass page shows its form", async ({ page }) => {
      await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#passGenerationSwitch")).toBeChecked();
      await page.goto("http://localhost:3000/passes/generate-digital.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toHaveCount(0);
    });

    test("off, is saved to the account and hides both pass pages, the pass videos and the guide Passes journeys", async ({ page }) => {
      const { account, settingsWrites } = await serveSite(page);
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      const saved = page.waitForRequest(
        (candidate) => candidate.url().endsWith("/api/v1/account/settings") && candidate.method() === "PUT",
      );
      await page.locator("#passGenerationSwitch").uncheck();
      await saved;
      await expect(page.locator("#passGenerationSwitch")).not.toBeChecked();
      expect(settingsWrites).toEqual([{ passGeneration: false }]);
      expect(account.passGeneration).toBe(false);

      for (const pagePath of ["passes/generate-digital.html", "passes/generate-physical.html"]) {
        await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "networkidle" });
        await expect(page.locator("#activityUnavailablePanel")).toContainText("Switched off in your settings");
      }

      await page.goto("http://localhost:3000/guide.html", { waitUntil: "networkidle" });
      await expect(page.locator("details#generate-pass-digital")).toHaveCount(0);
      await expect(page.locator("details#generate-pass-physical")).toHaveCount(0);
      await expect(page.locator("details#my-receipts")).toHaveCount(1);

      await page.goto("http://localhost:3000/videos-account.html", { waitUntil: "networkidle" });
      await expect(page.locator("section.video-section#generate-pass-digital")).toHaveCount(0);
      await expect(page.locator("section.video-section#sign-in")).toHaveCount(1);
    });

    test("is read from the account on a new page and on again shows the pass pages", async ({ page }) => {
      const { account } = await serveSite(page);
      account.passGeneration = false;
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });
      await expect(page.locator("#passGenerationSwitch")).not.toBeChecked();
      await page.locator("#passGenerationSwitch").check();
      await expect.poll(() => account.passGeneration).toBe(true);
      await page.goto("http://localhost:3000/passes/generate-physical.html", { waitUntil: "networkidle" });
      await expect(page.locator("#activityUnavailablePanel")).toHaveCount(0);
    });
  });

  test.describe("month-end alerts", () => {
    test("for a signed-in account, the switch is off by default and saves to the account", async ({ page }) => {
      const { account, settingsWrites } = await serveSite(page, { environmentName: "unlisted" });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      const row = page.locator("#monthEndAlertsRow");
      await expect(row).toBeVisible();
      await expect(row).toContainText("Month-end alerts");
      await expect(page.locator("#monthEndAlertsSwitch")).not.toBeChecked();
      await page.locator("#monthEndAlertsSwitch").check();
      await expect.poll(() => account.monthEndAlerts).toBe(true);
      expect(settingsWrites).toEqual([{ monthEndAlerts: true }]);

      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator("#monthEndAlertsSwitch")).toBeChecked();
      await shoot(page, "month-end-alerts-on");
    });
  });

  test.describe("due date reminders", () => {
    test("where the due list is offered, the switch is off by default and saves to the account", async ({ page }) => {
      const { account, settingsWrites } = await serveSite(page, { environmentName: "ci" });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      const row = page.locator("#dueRemindersRow");
      await expect(row).toBeVisible();
      await expect(row).toContainText("Due date reminders");
      await expect(page.locator("#dueRemindersSwitch")).not.toBeChecked();
      await page.locator("#dueRemindersSwitch").check();
      await expect.poll(() => account.dueReminders).toBe(true);
      expect(settingsWrites).toEqual([{ dueReminders: true }]);
      await expect(page.locator("#dueRemindersSwitch")).toBeChecked();

      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator("#dueRemindersSwitch")).toBeChecked();
      await shoot(page, "due-reminders-on");
    });

    test("where the due list is not offered, the switch is not shown", async ({ page }) => {
      await serveSite(page, { environmentName: "unlisted" });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await expect(page.locator("#passGenerationSwitch")).toBeEnabled();
      await expect(page.locator("#dueRemindersRow")).toBeHidden();
      await expect(page.locator("#watchAlertsRow")).toBeHidden();
    });

    test("where the due list is offered, the watch alerts switch is off by default and saves to the account", async ({ page }) => {
      const { account, settingsWrites } = await serveSite(page, { environmentName: "ci" });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await expect(page.locator("#watchAlertsRow")).toBeVisible();
      await expect(page.locator("#watchAlertsSwitch")).not.toBeChecked();
      await page.locator("#watchAlertsSwitch").check();
      await expect.poll(() => account.watchAlerts).toBe(true);
      expect(settingsWrites).toEqual([{ watchAlerts: true }]);
      await expect(page.locator("#watchAlertsSwitch")).toBeChecked();
      await shoot(page, "watch-alerts-on");
    });

    test("a save that fails turns the switch back and says the setting was not saved", async ({ page }) => {
      await serveSite(page, { environmentName: "ci" });
      await page.route("**/api/v1/account/settings", (route) =>
        route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Unavailable" }) }),
      );
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await page.locator("#dueRemindersSwitch").click();
      await expect(page.locator("#dueRemindersSwitch")).not.toBeChecked();
      await expect(page.locator("#statusMessagesContainer")).toContainText("The setting was not saved. Try again.");
    });

    test("watch alerts saved while the watch list did not reach the due list stay on and say no alert comes yet", async ({ page }) => {
      const { account } = await serveSite(page, { environmentName: "ci" });
      await page.route("**/api/v1/account/settings", async (route) => {
        Object.assign(account, route.request().postDataJSON());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ settings: account, watchListMirror: "failed" }),
        });
      });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await page.locator("#watchAlertsSwitch").check();
      await expect(page.locator("#watchAlertsSwitch")).toBeChecked();
      await expect(page.locator("#statusMessagesContainer")).toContainText("your watch list was not added to your due list");
      await shoot(page, "watch-alerts-not-mirrored");
    });
  });

  test.describe("the language the account keeps for its emails", () => {
    test("the settings page keeps the language the person chose on the account when it differs", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
      const { account, settingsWrites } = await serveSite(page, { environmentName: "ci" });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await expect.poll(() => account.language).toBe("cy");
      expect(settingsWrites).toEqual([{ language: "cy" }]);
    });

    test("the settings page writes nothing when the account already keeps the chosen language", async ({ page }) => {
      const { settingsWrites } = await serveSite(page, { environmentName: "ci", stored: { language: "en" } });
      await page.goto("http://localhost:3000/settings.html", { waitUntil: "networkidle" });

      await expect(page.locator("#passGenerationSwitch")).toBeEnabled();
      expect(settingsWrites).toEqual([]);
    });

    test("the site's language switch on any page keeps the new language on a signed-in account", async ({ page }) => {
      const { settingsWrites } = await serveSite(page, { environmentName: "ci", stored: { language: "en" } });
      await page.goto("http://localhost:3000/index.html", { waitUntil: "networkidle" });

      await page.locator(".language-switch a").first().click();
      await expect.poll(() => settingsWrites).toContainEqual({ language: "cy" });
    });
  });
});
