// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/homeActivities.browser.test.js
//
// The home page's activity buttons for a Resident account, over the real catalogue: every
// button opens a page, and an activity with no page has no button.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = process.env.HOME_SCREENSHOT_DIR;

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

const RESIDENT_BUNDLES = {
  bundles: [{ bundleId: "resident-pro", allocated: true, subscriptionStatus: "active", tokensGranted: 100 }],
  tokensRemaining: 100,
};

async function serveHomeForResident(page, environmentName = "proxy", bundleAnswer = { status: 200, body: RESIDENT_BUNDLES }) {
  await page.addInitScript(() => {
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("userInfo", JSON.stringify({ email: "resident@test.diyaccounting.co.uk" }));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname === "/api/v1/bundle") {
      return route.fulfill({ status: bundleAnswer.status, contentType: "application/json", body: JSON.stringify(bundleAnswer.body) });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    if (url.pathname === "/submit.environment-name.txt")
      return route.fulfill({ status: 200, contentType: "text/plain", body: environmentName });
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
}

test.describe("Home page activities for a Resident account", () => {
  test("every activity button opens a page, and an activity with no page has no button", async ({ page }) => {
    await serveHomeForResident(page);
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const buttons = page.locator("#dynamicActivities .activity-group button.btn:not([disabled])");
    await expect(buttons.first()).toBeVisible();
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
    await expect(page.locator("#dynamicActivities")).not.toContainText("PSC Verification Statement");
    await expect(page.locator("#dynamicActivities")).not.toContainText(/Save diya-gl books/i);

    if (SCREENSHOT_DIR) {
      const size = page.viewportSize().width;
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `home-resident-${size}.png`), fullPage: true });
    }

    for (let index = 0; index < count; index += 1) {
      await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
      await expect(buttons.nth(index)).toBeVisible();
      await buttons.nth(index).click();
      await page.waitForURL((url) => url.pathname !== "/" || url.hash !== "");
      expect(new URL(page.url()).pathname).toMatch(/\.html$/);
    }
  });

  test("the Company Tax Return and the joint filing have their own Corporation Tax section, between Income Tax and Companies House", async ({
    page,
  }) => {
    await serveHomeForResident(page);
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const activities = page.locator("#dynamicActivities");
    const corporationTax = activities.locator("section.activity-group", { has: page.locator("h2", { hasText: "Corporation Tax" }) });
    await expect(corporationTax).toBeVisible();
    await expect(corporationTax).toContainText("Company Tax Return");
    await expect(
      activities.locator("section.activity-group", { has: page.locator("h2", { hasText: "Companies House" }) }),
    ).not.toContainText("Company Tax Return");
    const headings = await activities.locator("section.activity-group > h2").allTextContents();
    expect(headings.indexOf("Corporation Tax")).toBeGreaterThan(headings.indexOf("Income Tax"));
    expect(headings.indexOf("Corporation Tax")).toBeLessThan(headings.indexOf("Companies House"));
  });

  test("a catalogue with a paths array written over several lines still gives the activity buttons", async ({ page }) => {
    const catalogue = fs.readFileSync(path.join(PUBLIC_ROOT, "submit.catalogue.toml"), "utf-8");
    const oneLine = catalogue.split("\n").find((line) => line.startsWith('paths = ["companies-house/recordsLocation.html"'));
    const overLines = oneLine.replace("[", "[\n  ").replaceAll('", "', '",\n  "').replace(/\]$/, ",\n]");
    await serveHomeForResident(page);
    await page.route("**/submit.catalogue.toml", (route) =>
      route.fulfill({ status: 200, contentType: "text/x-toml", body: catalogue.replace(oneLine, overLines) }),
    );
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const buttons = page.locator("#dynamicActivities .activity-group button.btn:not([disabled])");
    await expect(buttons.first()).toBeVisible();
    await expect(page.locator("#dynamicActivities")).toContainText("Tell Companies House where the company keeps its records");
  });

  test("prod shows no status box, and the introduction lists only what the catalogue lists for prod", async ({ page }) => {
    await serveHomeForResident(page, "prod");
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    await expect(page.locator("#homeIntro")).toContainText("VAT returns");
    await expect(page.locator("#homeIntro")).not.toContainText("Income Tax");
    await expect(page.locator("#dynamicActivities .activity-group").first()).toBeVisible();
    await expect(page.locator('[data-feature-status="summary"]')).toBeHidden();
    await expect(page.locator('#featureStatusList .status-tag[data-status="production"]')).toHaveCount(1);
  });

  test("the status box lists sandbox and preview features where the catalogue lists them", async ({ page }) => {
    await serveHomeForResident(page, "simulator");
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const box = page.locator("#featureStatusList");
    await expect(box.locator('.status-tag[data-status="sandbox"]')).toBeVisible();
    await expect(box.locator("li", { hasText: "Preview" })).toContainText("HMRC Assist for VAT");
    await expect(box.locator("li", { hasText: "Sandbox" })).toContainText("HMRC Income Tax (MTD)");
    await expect(box.locator("li", { hasText: "Preview" })).toContainText("you can try the screens, and nothing is sent");
    await expect(page.locator('[data-feature-status="summary"]')).toBeVisible();
  });

  test("the status box on ci names the sandbox features and no HMRC Assist check", async ({ page }) => {
    await serveHomeForResident(page, "ci");
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const box = page.locator("#featureStatusList");
    await expect(box.locator("li", { hasText: "Sandbox" })).toContainText("HMRC Income Tax (MTD)");
    await expect(box).not.toContainText("HMRC Assist");
  });

  test("a signed-out visitor sees the Companies House filings, and each button names the page that sign-in returns to", async ({
    page,
  }) => {
    await serveHomeForResident(page, "prod");
    await page.addInitScript(() => localStorage.removeItem("cognitoIdToken"));
    await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });

    const activities = page.locator("#dynamicActivities");
    await expect(activities.locator("h2", { hasText: "Companies House" })).toBeVisible();
    await expect(activities).toContainText("File Micro-entity Accounts (Companies House)");
    await expect(activities).not.toContainText("Company Tax Return");
    await activities.locator("button", { hasText: "Submit VAT" }).click();
    await page.waitForURL("**/auth/login.html?next=*");
    expect(new URL(page.url()).searchParams.get("next")).toBe("/hmrc/vat/submitVat.html");
  });

  test("the Welsh home page lists the activities and the status in Welsh", async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem("cognitoIdToken"));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      if (url.pathname === "/submit.environment-name.txt") return route.fulfill({ status: 200, contentType: "text/plain", body: "prod" });
      const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        return route.fulfill({
          status: 200,
          contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
          body: fs.readFileSync(filePath),
        });
      }
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    });
    await page.goto("http://localhost:3000/cy/index.html", { waitUntil: "domcontentloaded" });

    const activities = page.locator("#dynamicActivities");
    await expect(activities).toContainText("Mae angen cyfrif a Bundle ar gyfer y gweithgareddau hyn.");
    await expect(activities.locator("h2").first()).toHaveText("TAW");
    await expect(activities).toContainText("Cyflwyno TAW (CThEF)");
    await expect(activities).not.toContainText(/These activities|Submit VAT|Obligations/);
    const status = page.locator("#featureStatusList");
    await expect(status).toContainText("at ddefnydd go iawn: TAW CThEF");
    await expect(status).not.toContainText(/for real use|Production/);
  });
});

test.describe("Home page when the account's bundles cannot be read", () => {
  test("says the list may leave out activities the account holds, and shows no token balance", async ({ page }) => {
    await serveHomeForResident(page, "proxy", { status: 500, body: { message: "The bundles could not be read" } });
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(page.locator("#dynamicActivities .activity-message--error")).toHaveText(
      "Your bundles could not be read, so this list may leave out activities you hold. Reload the page to try again.",
    );
    await expect(page.locator("#dynamicActivities .activity-group").first()).toBeVisible();
    await expect(page.getByText("0 tokens")).toHaveCount(0);
  });

  test("says nothing of the kind when the bundles are read", async ({ page }) => {
    await serveHomeForResident(page);
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(page.locator("#dynamicActivities .activity-group").first()).toBeVisible();
    await expect(page.locator("#dynamicActivities .activity-message--error")).toHaveCount(0);
  });

  test("says so in Welsh on the Welsh home page", async ({ page }) => {
    await serveHomeForResident(page, "proxy", { status: 503, body: { message: "Unavailable" } });
    await page.goto("http://localhost:3000/cy/index.html", { waitUntil: "networkidle" });
    await expect(page.locator("#dynamicActivities .activity-message--error")).toContainText("Nid oedd modd darllen eich bwndeli");
  });
});

test.describe("The fee on the confirmation statement's button", () => {
  const LTD_BUNDLES = {
    bundles: [{ bundleId: "resident-ltd", allocated: true, subscriptionStatus: "active", tokensGranted: 100 }],
    tokensRemaining: 100,
  };
  const STATES = [
    { state: "a person who can file", bundles: LTD_BUNDLES, note: {} },
    {
      state: "a signed-in person without the bundle",
      bundles: { bundles: [], tokensRemaining: 0 },
      note: { en: "Requires: Resident Ltd or Resident Pro", cy: "Angen: Resident Ltd neu Resident Pro" },
    },
    { state: "a signed-out visitor", signedOut: true, note: {} },
  ];
  const LANGUAGES = [
    { language: "en", address: "/", label: "File Confirmation Statement (Companies House) (up to £61.35)" },
    { language: "cy", address: "/cy/index.html", label: "Ffeilio datganiad cadarnhau (Tŷ'r Cwmnïau) (hyd at £61.35)" },
  ];

  for (const { state, bundles, signedOut, note } of STATES) {
    for (const { language, address, label } of LANGUAGES) {
      for (const width of [1440, 390, 320]) {
        test(`${state} reads the fee at ${width} wide, in ${language === "cy" ? "Welsh" : "English"}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await serveHomeForResident(page, "prod", { status: 200, body: bundles });
          if (signedOut) await page.addInitScript(() => localStorage.removeItem("cognitoIdToken"));
          await page.goto(`http://localhost:3000${address}`, { waitUntil: "networkidle" });

          const item = page.locator("#dynamicActivities .activity-item", { has: page.getByRole("button", { name: label, exact: true }) });
          const button = item.getByRole("button");
          await expect(button).toBeVisible();
          await expect(button).toBeEnabled();
          await expect(item.locator(".activity-note")).toHaveText(note[language] ? [note[language]] : []);
          const box = await button.evaluate((element) => ({
            isWhole: element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
            pageWidth: document.documentElement.scrollWidth,
          }));
          expect(box).toEqual({ isWhole: true, pageWidth: width });
          if (SCREENSHOT_DIR) {
            const name = `fee-${language}-${width}-${state.replaceAll(" ", "-")}.png`;
            await item.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
          }
        });
      }
    }
  }
});

test.describe("The Company Tax Return's button", () => {
  const LANGUAGES = [
    {
      language: "en",
      address: "/",
      label: "File Company Tax Return and Accounts (HMRC+Companies House)",
      cost: " (1 token, or 2 with the accounts to Companies House)",
    },
    {
      language: "cy",
      address: "/cy/index.html",
      label: "Ffeilio Ffurflen Dreth Cwmni a chyfrifon (CThEF+Tŷ'r Cwmnïau)",
      cost: " (credyd: 1, neu 2 gyda'r cyfrifon i Dŷ'r Cwmnïau)",
    },
  ];
  const account = (tokensRemaining) => ({
    bundles: [{ bundleId: "resident-ltd", allocated: true, subscriptionStatus: "active", tokensGranted: 100 }],
    tokensRemaining,
  });

  for (const { language, address, label, cost } of LANGUAGES) {
    for (const width of [1440, 390, 320]) {
      test(`names both filings and both costs at ${width} wide, in ${language === "cy" ? "Welsh" : "English"}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveHomeForResident(page, "prod", { status: 200, body: account(1) });
        await page.goto(`http://localhost:3000${address}`, { waitUntil: "networkidle" });

        const button = page.locator("#dynamicActivities").getByRole("button", { name: `${label}${cost}`, exact: true });
        await expect(button).toBeEnabled();
        const box = await button.evaluate((element) => ({
          isWhole: element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
          pageWidth: document.documentElement.scrollWidth,
        }));
        expect(box).toEqual({ isWhole: true, pageWidth: width });
        if (SCREENSHOT_DIR) await button.screenshot({ path: path.join(SCREENSHOT_DIR, `tax-return-${language}-${width}.png`) });
      });
    }

    test(`is disabled only when no token is left, in ${language === "cy" ? "Welsh" : "English"}`, async ({ page }) => {
      await serveHomeForResident(page, "prod", { status: 200, body: account(0) });
      await page.goto(`http://localhost:3000${address}`, { waitUntil: "networkidle" });

      const button = page.locator("#dynamicActivities").getByRole("button", { name: label });
      await expect(button).toBeDisabled();
      await expect(button).not.toContainText(cost);
    });
  }
});

test.describe("The bundles an activity's note names", () => {
  const noteUnder = (page, name) =>
    page.locator("#dynamicActivities .activity-item", { has: page.getByRole("button", { name, exact: true }) }).locator(".activity-note");
  const LTD_HOLDER = { bundles: [{ bundleId: "resident-ltd", allocated: true, tokensGranted: 100 }], tokensRemaining: 100 };

  test("are the ones on offer, so a Resident Ltd holder reads which other bundle files VAT", async ({ page }) => {
    await serveHomeForResident(page, "prod", { status: 200, body: LTD_HOLDER });
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(noteUnder(page, "Submit VAT (HMRC)")).toHaveText("Requires: Day pass, Resident VAT or Resident Pro");
  });

  test("read in Welsh on the Welsh page", async ({ page }) => {
    await serveHomeForResident(page, "prod", { status: 200, body: LTD_HOLDER });
    await page.goto("http://localhost:3000/cy/index.html", { waitUntil: "networkidle" });
    await expect(noteUnder(page, "Cyflwyno TAW (CThEF)")).toHaveText("Angen: Tocyn diwrnod, Resident VAT neu Resident Pro");
  });

  test("include the practice bundle where the catalogue lists it", async ({ page }) => {
    await serveHomeForResident(page, "ci", { status: 200, body: { bundles: [], tokensRemaining: 0 } });
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(noteUnder(page, "File Micro-entity Accounts (Companies House)")).toHaveText(
      "Requires: Resident Ltd, Resident Pro or Resident Tax Agent",
    );
  });
});

test.describe("With no token left", () => {
  const NOTES = [
    { address: "/", short: "Insufficient tokens", note: "See your tokens and how to get more on the Bundles page", href: "/bundles.html" },
    {
      address: "/cy/index.html",
      short: "Dim digon o gredyd",
      note: "Gweld eich credydau (tokens) a sut i gael rhagor ar y dudalen Bundles",
      href: "/cy/bundles.html",
    },
  ];
  for (const { address, short, note, href } of NOTES) {
    test(`the button says so once, and a link goes to ${href}`, async ({ page }) => {
      await serveHomeForResident(page, "prod", { status: 200, body: holderOf("resident-vat") });
      await page.goto(`http://localhost:3000${address}`, { waitUntil: "networkidle" });
      const item = page
        .locator("#dynamicActivities .activity-item")
        .filter({ has: page.locator("button:disabled") })
        .first();
      expect((await item.innerText()).split(short)).toHaveLength(2);
      const link = item.getByRole("link", { name: note, exact: true });
      expect(await link.evaluate((element) => element.pathname)).toBe(href);
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(24);
    });
  }

  const holderOf = (bundleId) => ({ bundles: [{ bundleId, allocated: true, tokensGranted: 100 }], tokensRemaining: 0 });
  const buttonNamed = (page, name) => page.locator("#dynamicActivities").getByRole("button", { name, exact: true });

  test("a confirmation statement, which costs a fee and no token, still opens and shows its fee", async ({ page }) => {
    await serveHomeForResident(page, "prod", { status: 200, body: holderOf("resident-ltd") });
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(page.locator("#dynamicActivities").getByRole("button", { name: /File Micro-entity Accounts/ })).toBeDisabled();
    const button = buttonNamed(page, "File Confirmation Statement (Companies House) (up to £61.35)");
    await expect(button).toBeEnabled();
    await button.click();
    await page.waitForURL(/fileConfirmationStatement\.html/);
  });

  test("the VAT reads, which cost no token, stay open while the VAT return does not", async ({ page }) => {
    await serveHomeForResident(page, "prod", { status: 200, body: holderOf("resident-vat") });
    await page.goto("http://localhost:3000/", { waitUntil: "networkidle" });
    await expect(page.locator("#dynamicActivities").getByRole("button", { name: /Submit VAT/ })).toBeDisabled();
    for (const name of ["VAT Obligations (HMRC)", "VAT Liabilities (HMRC)", "VAT Payments (HMRC)", "View VAT Return (HMRC)"]) {
      await expect(buttonNamed(page, name)).toBeEnabled();
    }
  });
});
