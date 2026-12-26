// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/booksImportPage.js
// The pages, the files and the DIYA-GL books that the tests of the "Fill from your records" card share.

import { expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { stampV5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";
import { PEOPLE, registerCompany, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";

export const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

// The company of the example company books.
export const PRECISION = registerCompany(REGISTER_COMPANY_NUMBERS[6]);

export const BOOKS_DIR = path.join(process.cwd(), "mcp/test/fixtures");

export const SAMPLE_MARKER = "diya-gl:sample";

export const SAMPLE = { scenario: "marlow-joinery", asOf: "2026-06-30" };

export const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// A test account's bundles carry the synthetic qualifier, which puts the pages in synthetic mode.
export const SYNTHETIC_BUNDLES = [{ bundleId: "test", qualifiers: { synthetic: true } }];

export async function serveRealSite(page, { synthetic = false } = {}) {
  await page.addInitScript((email) => {
    try {
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
    } catch {}
  }, PEOPLE.owenPrys.email);

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/api/v1/bundle") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bundles: synthetic ? SYNTHETIC_BUNDLES : [], tokensRemaining: 0 }),
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

export async function openPage(page, url, { synthetic = false } = {}) {
  await serveRealSite(page, { synthetic });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
}

// A sample DIYA-GL book as the engine makes it, as on asOf: book.toml carries the "diya-gl:sample" table.
export async function zippedSampleBook(scenario, asOf) {
  const rateData = await loadTaxDataForBook(sampleBook(scenario, asOf).book);
  const { book, lines } = sampleBook(scenario, asOf, rateData);
  const zip = new JSZip();
  zip.file("book.toml", canonicalBookToml(stampV5(book)));
  zip.file("lines.jsonl", canonicalLinesJsonl(lines, stampV5(book)));
  return zip.generateAsync({ type: "nodebuffer" });
}

export const sampleRefusalFor = (file) =>
  `The figures from ${file} come from a sample DIYA-GL book, so they are not filled: a sample book files only in a test ` +
  "account's synthetic mode. Nothing filled.";

export async function chooseFile(page, name, buffer, mimeType = "application/zip") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType, buffer });
}

export function toFragment(handoff) {
  return "#books=" + Buffer.from(typeof handoff === "string" ? handoff : JSON.stringify(handoff), "utf8").toString("base64url");
}

export const MICRO_URL = "http://localhost:3000/companies-house/fileMicroEntityAccounts.html";
export const SMALL_URL = "http://localhost:3000/companies-house/fileSmallCompanyAccounts.html";
export const CT600_URL = "http://localhost:3000/companies-house/fileCompanyTaxReturn.html";

export async function zippedFixtureBook(directory) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl", directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl", directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

// The name the company lookup answers: the register's name for a register company, and the book's
// company name for a number the register does not hold, such as one a fixture book or document carries.
export function profileName(companyNumber) {
  return (registerCompany(companyNumber) ?? PRECISION).name;
}

export async function openAccountsPage(page, url, companyNumber, profile = {}, { synthetic = false } = {}) {
  await openPage(page, url, { synthetic });
  await page.route(`**/api/v1/companies-house/company/${companyNumber}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ companyNumber, companyName: profileName(companyNumber), ...profile }),
    }),
  );
  await page.locator("#companyNumber").fill(companyNumber);
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator("#formView")).toBeVisible();
}
