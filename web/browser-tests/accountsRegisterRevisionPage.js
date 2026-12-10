// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountsRegisterRevisionPage.js
// Opens an accounts form from the real site on disk, signed in, with the company and the register's
// filed accounts answered here, for the tests of revising a set chosen from the register.

import fs from "fs";
import path from "path";
import { expect } from "@playwright/test";

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
};

/**
 * @param {import("@playwright/test").Page} page
 * @param {object} options
 * @param {string} options.pagePath - the form, under web/public
 * @param {string} options.companyNumber
 * @param {object[]} options.sets - the register's filed accounts, as the list route answers them
 * @param {Record<string, string>} options.documents - the iXBRL document of each set, by transaction id
 * @param {{companyName: string, registeredOffice: object}} options.profile - the company's register profile
 * @param {boolean} [options.truncated] - the list stops short of the company's oldest set
 * @returns {Promise<{requests: string[]}>} every API request the page makes, as "METHOD /path"
 */
export async function openRegisterRevision(page, { pagePath, companyNumber, sets, documents, profile, truncated = false, width = 1280 }) {
  const requests = [];
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "register-revision@test.diyaccounting.co.uk" }));
  });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const listPath = `/api/v1/companies-house/company/${companyNumber}/filed-accounts`;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/")) requests.push(`${route.request().method()} ${pathname}`);
    if (pathname === `/api/v1/companies-house/company/${companyNumber}`) {
      return json(route, {
        companyNumber,
        companyName: profile.companyName,
        jurisdiction: "england-wales",
        registeredOffice: profile.registeredOffice,
      });
    }
    if (pathname === listPath) return json(route, { companyNumber, filedAccounts: sets, truncated });
    if (pathname.startsWith(`${listPath}/`) && pathname.endsWith("/document")) {
      const transactionId = pathname.slice(listPath.length + 1, -"/document".length);
      const set = sets.find((candidate) => candidate.transactionId === transactionId);
      if (!documents[transactionId]) return json(route, { code: "NO_IXBRL_DOCUMENT" }, 404);
      return json(route, { ...set, contentType: "application/xhtml+xml", document: documents[transactionId] });
    }
    if (pathname === "/api/v1/bundle") return json(route, { bundles: [], tokensRemaining: 0 });
    if (pathname === "/api/v1/hmrc/receipt") return json(route, { receipts: [], filingsInProgress: [] });
    if (pathname.startsWith("/api/")) return json(route, {});
    const filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
  await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "domcontentloaded" });
  return { requests };
}

/** Tick the choice to replace accounts already filed and look the company up. */
export async function lookUpToRevise(page, companyNumber) {
  await expect(page.locator("#replacesFiledGroup")).toBeVisible({ timeout: 15000 });
  await page.fill("#companyNumber", companyNumber);
  await page.check("#replacesFiledAccounts");
  await page.click("#companyLookupBtn");
}
