// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/dueListEntry.browser.test.js
//
// The ways in to the due list (the company deadlines page, the get-started page, the home page
// and the guide) over the real pages and catalogue. Each shows where the catalogue
// lists the due-list activity, and none shows on an environment that does not list it.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/due-list-entry");
const BASE = "http://localhost:3000";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

// The company the deadlines page's lookup answers with.
const LOOKUP_COMPANY = {
  companyNumber: "00000001",
  companyName: "Harbour Lane Joinery Ltd",
  companyStatus: "active",
  accountsNextDue: "2027-06-30",
  accountsNextPeriodEnd: "2026-09-30",
  lastAccountsType: "micro-entity",
  confirmationStatementNextDue: "2027-02-14",
};

async function lookUpCompany(page) {
  await page.fill("#companyQuery", LOOKUP_COMPANY.companyNumber);
  await page.locator("#companyLookupForm").getByRole("button", { name: "Look up" }).click();
  await expect(page.locator("#companyResult")).toBeVisible();
}

async function serveSite(page, { environmentName, signedIn = false }) {
  if (signedIn) {
    await page.addInitScript(() => {
      localStorage.setItem("cognitoIdToken", "id-token");
      localStorage.setItem("userInfo", JSON.stringify({ email: "resident@test.diyaccounting.co.uk" }));
    });
  }
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname === "/api/v1/bundle") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bundles: [{ bundleId: "default", allocated: true }], tokensRemaining: 0 }),
      });
    }
    if (url.pathname === "/api/v1/public/company-deadlines") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(LOOKUP_COMPANY) });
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

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${page.viewportSize().width}.png`), fullPage: true });
}

test.describe("The ways in to the due list where the catalogue lists it", () => {
  for (const width of [1280, 390]) {
    test(`the company deadlines page offers the due list once a company's result shows, not before, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page, { environmentName: "ci" });
      await page.goto(`${BASE}/company-filing-deadlines.html`, { waitUntil: "networkidle" });
      const entry = page.locator("#dueListEntry");
      await expect(page.locator("#companyLookup")).toBeVisible();
      await expect(entry).toBeHidden();

      await lookUpCompany(page);
      await expect(page.locator("#companyResult")).toContainText(LOOKUP_COMPANY.companyName);
      await expect(entry).toBeVisible();
      const [resultBox, entryBox] = await Promise.all([page.locator("#companyResult").boundingBox(), entry.boundingBox()]);
      expect(entryBox.y).toBeGreaterThanOrEqual(resultBox.y + resultBox.height - 1);
      await expect(entry.getByRole("link", { name: "See everything that is due" })).toHaveAttribute("href", "due.html");
      await shoot(page, "company-filing-deadlines");
    });

    test(`the get-started page says where to see what is due at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page, { environmentName: "ci" });
      await page.goto(`${BASE}/get-started.html`, { waitUntil: "networkidle" });
      const section = page.locator('section[aria-labelledby="getStartedDue"]');
      await expect(section).toBeVisible();
      await expect(section).toContainText("Enter a company number or sign in to HMRC to see what is due");
      await expect(section.getByRole("link", { name: "due list" })).toHaveAttribute("href", "due.html");
      await shoot(page, "get-started");
    });
  }

  test("the Welsh get-started page says it in Welsh", async ({ page }) => {
    await serveSite(page, { environmentName: "ci" });
    await page.goto(`${BASE}/cy/get-started.html`, { waitUntil: "networkidle" });
    const section = page.locator('section[aria-labelledby="getStartedDue"]');
    await expect(section).toBeVisible();
    await expect(section.locator("h2")).toHaveText("Gweld beth sy’n ddyledus");
    await shoot(page, "cy-get-started");
  });

  test("the home page links to the due page", async ({ page }) => {
    await serveSite(page, { environmentName: "ci", signedIn: true });
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const link = page.locator("#mainContent").getByRole("link", { name: "See everything that is due" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "due.html");
  });

  test("the Welsh home page links to the due page in Welsh", async ({ page }) => {
    await serveSite(page, { environmentName: "ci" });
    await page.goto(`${BASE}/cy/index.html`, { waitUntil: "networkidle" });
    const entry = page.locator('#mainContent p[data-listed-activity="due-list"]');
    await expect(entry).toBeVisible();
    await expect(entry.locator("a")).toHaveText("Gweld popeth sy’n ddyledus");
  });

  test("the guide has a journey for the due list", async ({ page }) => {
    await serveSite(page, { environmentName: "ci" });
    await page.goto(`${BASE}/guide.html`, { waitUntil: "networkidle" });
    await expect(page.locator('#guideJourneys[data-rendered="true"]')).toBeAttached({ timeout: 15000 });
    await expect(page.locator("details#due-list")).toHaveCount(1);
    await expect(page.locator('nav.guide-jump-nav a[href="#due-list"]')).toHaveText("See everything that is due");
  });
});

test.describe("No way in to the due list where the catalogue does not list it", () => {
  test("prod shows the due list link on the company deadlines page, the get-started page, the home page and the guide", async ({
    page,
  }) => {
    await serveSite(page, { environmentName: "prod", signedIn: true });
    await page.goto(`${BASE}/company-filing-deadlines.html`, { waitUntil: "networkidle" });
    await lookUpCompany(page);
    await expect(page.locator("#dueListEntry")).toBeVisible();
    await page.goto(`${BASE}/get-started.html`, { waitUntil: "networkidle" });
    await expect(page.locator('section[aria-labelledby="getStartedDue"]')).toBeVisible();
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await expect(page.locator('#mainContent p[data-listed-activity="due-list"]')).toBeVisible();
    await page.goto(`${BASE}/guide.html`, { waitUntil: "networkidle" });
    await expect(page.locator('#guideJourneys[data-rendered="true"]')).toBeAttached({ timeout: 15000 });
    await expect(page.locator("details#due-list")).toHaveCount(1);
  });

  test("an environment the catalogue does not list shows no due list link on the company deadlines page, the get-started page, the home page or the guide", async ({
    page,
  }) => {
    await serveSite(page, { environmentName: "unlisted", signedIn: true });
    await page.goto(`${BASE}/company-filing-deadlines.html`, { waitUntil: "networkidle" });
    await expect(page.locator("#dueListEntry")).toBeHidden();
    await lookUpCompany(page);
    await expect(page.locator("#dueListEntry")).toBeHidden();
    await page.goto(`${BASE}/get-started.html`, { waitUntil: "networkidle" });
    await expect(page.locator('section[aria-labelledby="getStartedDue"]')).toBeHidden();
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await expect(page.locator('#mainContent p[data-listed-activity="due-list"]')).toBeHidden();
    await page.goto(`${BASE}/guide.html`, { waitUntil: "networkidle" });
    await expect(page.locator('#guideJourneys[data-rendered="true"]')).toBeAttached({ timeout: 15000 });
    await expect(page.locator("details#due-list")).toHaveCount(0);
  });
});
