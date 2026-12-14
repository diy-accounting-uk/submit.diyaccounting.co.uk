// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheetsDownload.browser.test.js
//
// The download-spreadsheets page over the real page and script, with the downloads API and the
// spreadsheets site answered from fixtures: the list writes each stored name as text, Download
// records the package's zip, and Delete takes a download off the list.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BASE = "http://localhost:3000";
const SPREADSHEETS_ORIGIN = "https://ci-spreadsheets.diyaccounting.co.uk";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const CATALOGUE = `[[products]]
id = "Company"
name = "Company"
description = "Accounting spreadsheet for limited companies."

  [[products.periods]]
  date = "2026-03-31"
  label = "March 2026"
  short = "Mar26"
  format = "Excel 2007"
  filename = "GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip"
`;

// The spreadsheets site's scripts, reduced to the globals the page calls and the page-relative
// addresses they declare. Each one records its own path in window.loadedSpreadsheetsScripts as it runs.
const SPREADSHEETS_SCRIPTS = {
  "/lib/company-register.js": "",
  "/lib/company-lookup.js": "function initCompanyLookup() {}",
  "/lib/linked-package-note.js": `
var LINKED_PACKAGE_ARTICLE = "articles/linked-workbooks-show-blank-or-wrong-figures.html";
var LINKED_PACKAGE_IMAGE = "images/workbook-links-panel.png";
function linkedPackageNote() { return document.createElement("p"); }
`,
  "/lib/generate-package.js": `
var GENERATE_ENGINE_URL = "/generate/engine/diya-gl-engine.js";
function generatePackageFromRegister() { return Promise.resolve({ kind: "no-package", message: "" }); }
function initGeneratePackage() { return { choose: function () {} }; }
`,
};

function spreadsheetsScript(pathname) {
  return `(window.loadedSpreadsheetsScripts = window.loadedSpreadsheetsScripts || []).push(${JSON.stringify(pathname)});\n${SPREADSHEETS_SCRIPTS[pathname]}`;
}

const HOSTILE_NAME = "<img src=x onerror=alert(1)>";

function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

// The site from web/public, the spreadsheets site's catalogue and scripts, and a downloads API over
// account.downloads (newest first), which records each request in account.requests. With
// account.entitled false the downloads API refuses every request with 403, as for an account without
// Resident Pro.
async function serveSite(page, account) {
  account.requests = [];
  await page.addInitScript(() => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("cognitoAccessToken", "access-token");
    localStorage.setItem("userInfo", JSON.stringify({ email: "pro@test.diyaccounting.co.uk", given_name: "Alex" }));
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === SPREADSHEETS_ORIGIN) {
      if (url.pathname === "/catalogue.toml") return route.fulfill({ status: 200, contentType: "text/plain", body: CATALOGUE });
      if (url.pathname === account.missingScript) return route.fulfill({ status: 404, body: "" });
      if (url.pathname in SPREADSHEETS_SCRIPTS) {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: spreadsheetsScript(url.pathname),
        });
      }
      return route.fulfill({ status: 404, body: "" });
    }
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/v1/spreadsheets/downloads") && account.entitled === false) {
      account.requests.push({ method: request.method(), body: request.postData() });
      return json(route, 403, { message: "Forbidden - missing or insufficient bundle entitlement", code: "BUNDLE_ENTITLEMENT_REQUIRED" });
    }
    if (pathname === "/api/v1/spreadsheets/downloads") {
      account.requests.push({ method: request.method(), body: request.postData() });
      if (request.method() === "POST") {
        const body = JSON.parse(request.postData());
        const download = { id: "0123456789abcdef", ...body, downloadedAt: "2026-12-01T09:00:00.000Z" };
        account.downloads = [download, ...account.downloads];
        return json(route, 200, { status: "added", download, downloads: account.downloads });
      }
      return json(route, 200, { downloads: account.downloads });
    }
    const one = pathname.match(/^\/api\/v1\/spreadsheets\/downloads\/([^/]+)$/);
    if (one && request.method() === "DELETE") {
      account.requests.push({ method: "DELETE", id: one[1] });
      account.downloads = account.downloads.filter((download) => download.id !== one[1]);
      return json(route, 200, { status: "removed", downloads: account.downloads });
    }
    if (pathname === "/api/v1/bundle") return json(route, 200, { bundles: [{ bundleId: "resident-pro" }], settings: {} });
    if (pathname.startsWith("/api/")) return json(route, 200, {});
    if (pathname === "/submit.environment-name.txt") return route.fulfill({ status: 200, contentType: "text/plain", body: "ci" });
    const filePath = path.join(PUBLIC_ROOT, pathname === "/" ? "index.html" : pathname);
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

test.describe("Download spreadsheets", () => {
  test("a stored name that holds markup is written as text, and runs nothing", async ({ page }) => {
    const dialogs = [];
    page.on("dialog", async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
    await serveSite(page, {
      downloads: [
        {
          id: "fedcba9876543210",
          kind: "package",
          url: `${SPREADSHEETS_ORIGIN}/zips/hostile.zip`,
          name: HOSTILE_NAME,
          downloadedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    });
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });

    const item = page.locator("#downloadsList li");
    await expect(item).toHaveCount(1, { timeout: 15000 });
    await expect(item.locator(".downloads-list-name")).toHaveText(HOSTILE_NAME);
    await expect(page.locator("#downloadsList img")).toHaveCount(0);
    await expect(item.locator(".downloads-list-delete")).toHaveAttribute("aria-label", `Delete ${HOSTILE_NAME} from the list`);
    expect(dialogs).toEqual([]);
  });

  test("Download links to the package's zip on the spreadsheets site and records it on the list", async ({ page }) => {
    const account = { downloads: [] };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });
    await expect(page.locator("#downloadsListEmpty")).toBeVisible({ timeout: 15000 });

    const zipUrl = `${SPREADSHEETS_ORIGIN}/zips/${encodeURIComponent("GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip")}`;
    const button = page.locator("#downloadPackageBtn");
    await expect(button).toHaveAttribute("href", zipUrl);
    await page.evaluate(() => {
      const link = document.getElementById("downloadPackageBtn");
      link.addEventListener("click", (event) => event.preventDefault(), { once: true });
      link.click();
    });

    await expect(page.locator("#downloadsList li")).toHaveCount(1);
    const posted = account.requests.find((request) => request.method === "POST");
    expect(JSON.parse(posted.body)).toEqual({ kind: "package", url: zipUrl, name: "Company March 2026 (Excel 2007)" });
    await expect(page.locator("#downloadsList li .downloads-list-link")).toHaveAttribute("href", zipUrl);
  });

  test("loads the spreadsheets scripts in order and points the linked package note at the spreadsheets site", async ({ page }) => {
    const account = { downloads: [] };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });
    await expect(page.locator("#downloadsListEmpty")).toBeVisible({ timeout: 15000 });
    await page.waitForFunction(() => typeof window.initGeneratePackage === "function" && window.LINKED_PACKAGE_IMAGE?.startsWith("https:"));

    const loaded = await page.evaluate(() => ({
      scripts: window.loadedSpreadsheetsScripts,
      article: window.LINKED_PACKAGE_ARTICLE,
      image: window.LINKED_PACKAGE_IMAGE,
      note: typeof window.linkedPackageNote,
    }));

    expect(loaded.scripts).toEqual([
      "/lib/company-register.js",
      "/lib/company-lookup.js",
      "/lib/linked-package-note.js",
      "/lib/generate-package.js",
    ]);
    expect(loaded.article).toBe(`${SPREADSHEETS_ORIGIN}/articles/linked-workbooks-show-blank-or-wrong-figures.html`);
    expect(loaded.image).toBe(`${SPREADSHEETS_ORIGIN}/images/workbook-links-panel.png`);
    expect(loaded.note).toBe("function");
    await expect(page.locator("#company-search-btn")).toBeEnabled();
  });

  test("Find company stays disabled when the company lookup cannot be loaded", async ({ page }) => {
    const account = { downloads: [], missingScript: "/lib/company-lookup.js" };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });
    await page.locator("#product-select").selectOption("Company");

    await expect(page.locator("#company-status")).toHaveText(
      "The company lookup could not be loaded. You can still choose a year end from the list.",
      { timeout: 15000 },
    );
    await expect(page.locator("#company-search-btn")).toBeDisabled();
  });

  test("Delete takes a download off the list", async ({ page }) => {
    const account = {
      downloads: [
        {
          id: "0123456789abcdef",
          kind: "generated",
          companyNumber: "SC123456",
          yearEnd: "2026-03-31",
          downloadedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });
    const item = page.locator("#downloadsList li");
    await expect(item).toContainText("SC123456", { timeout: 15000 });
    await expect(item.locator(".downloads-list-generate")).toBeVisible();

    await item.locator(".downloads-list-delete").click();

    await expect(page.locator("#downloadsList li")).toHaveCount(0);
    await expect(page.locator("#downloadsListEmpty")).toBeVisible();
    expect(account.requests.filter((request) => request.method === "DELETE")).toEqual([{ method: "DELETE", id: "0123456789abcdef" }]);
  });

  test("an account without Resident Pro sees one message that names it, and no form or downloads list", async ({ page }) => {
    const account = { entitled: false, downloads: [] };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });

    const alerts = page.locator("#statusMessagesContainer [role='alert']");
    await expect(alerts).toHaveCount(1, { timeout: 15000 });
    await expect(alerts).toContainText("Resident Pro");
    await expect(alerts.locator("a[href='/bundles.html']")).toHaveCount(1);
    await expect(page.locator("#statusMessagesContainer .status-message")).toHaveCount(1);
    await expect(page.locator("#downloadView")).toBeHidden();
    await expect(page.locator("#downloadPackageBtn")).toBeHidden();
    await expect(page.locator("#downloadsListView")).toBeHidden();
  });

  test("an account with Resident Pro sees the form and its downloads list, with no message", async ({ page }) => {
    const account = { downloads: [] };
    await serveSite(page, account);
    await page.goto(`${BASE}/spreadsheets/download.html`, { waitUntil: "networkidle" });

    await expect(page.locator("#downloadsListEmpty")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#downloadView")).toBeVisible();
    await expect(page.locator("#downloadPackageBtn")).toBeVisible();
    await expect(page.locator("#downloadsListView")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer [role='alert']")).toHaveCount(0);
  });
});
