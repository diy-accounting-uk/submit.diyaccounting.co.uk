// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-books-import-steps.js

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";
import { loadDiyaGlData, parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { takeScreenshot, timestamp } from "../helpers/behaviour-helpers.js";

const fixturesDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../mcp/test/fixtures");

/**
 * Write a fixture book (a directory of book.toml and lines.jsonl) as the single JSON file the
 * "Fill from your records" control reads, and return the file's path. vatNumber is the number of the test business that
 * files from it.
 */
export function writeFixtureBookFile(fixtureName, outputDirectory, { vatNumber } = {}) {
  const { book, lines } = loadDiyaGlData(path.join(fixturesDirectory, fixtureName));
  if (vatNumber) book.entityInformation["diya-gl:vatNumber"] = vatNumber;
  fs.mkdirSync(outputDirectory, { recursive: true });
  const bookFile = path.join(outputDirectory, `${fixtureName}.json`);
  fs.writeFileSync(bookFile, writeBookJson(book, lines), "utf8");
  return bookFile;
}

/**
 * Write the sole trader's fixture book for a tax year such as "2024-25": the same sales and purchases on the same days
 * of that year. Returns the file's path.
 */
export function writeSelfEmploymentBookFile(taxYear, outputDirectory) {
  const fixture = path.join(fixturesDirectory, "brickwork-pro-se-vat");
  const [start, fixtureStart] = [Number(taxYear.slice(0, 4)), 2025];
  const inYear = (name) =>
    fs
      .readFileSync(path.join(fixture, name), "utf8")
      .replace(/\b(20\d\d)(-\d\d-\d\d)/g, (_, year, day) => `${Number(year) + start - fixtureStart}${day}`);
  const { book, lines } = parseDiyaGlData(inYear("book.toml"), inYear("lines.jsonl"));
  fs.mkdirSync(outputDirectory, { recursive: true });
  const bookFile = path.join(outputDirectory, `brickwork-pro-se-${taxYear}.json`);
  fs.writeFileSync(bookFile, writeBookJson(book, lines), "utf8");
  return bookFile;
}

/**
 * Write the landlord fixture as a book of the tax year that starts in startYear, and return the
 * file's path. The fixture's own year starts in 2025; every date moves by whole years.
 */
export function writeLandlordBookFile(startYear, outputDirectory) {
  const { book, lines } = loadDiyaGlData(path.join(fixturesDirectory, "landlord-uk-property"));
  const inYear = (isoDate) => `${Number(isoDate.slice(0, 4)) - 2025 + startYear}${isoDate.slice(4)}`;
  const documentInfo = {
    ...book.documentInfo,
    periodCoveredStart: `${startYear}-04-06`,
    periodCoveredEnd: `${startYear + 1}-04-05`,
  };
  fs.mkdirSync(outputDirectory, { recursive: true });
  const bookFile = path.join(outputDirectory, `landlord-uk-property-${startYear}.json`);
  const moved = lines.map((line) => ({ ...line, postingDate: inYear(line.postingDate) }));
  fs.writeFileSync(bookFile, writeBookJson({ ...book, documentInfo }, moved), "utf8");
  return bookFile;
}

/**
 * Hand a book file to the form's "Fill from your records" control, as a dropped file does, and
 * wait for the control to report the fill.
 */
export async function dropBookOnForm(page, bookFile, expectedStatus, screenshotPath) {
  await test.step("The user drops a DIYA-GL book on Fill from your records and the form fills", async () => {
    await expect(page.locator("#booksImportDrop")).toBeVisible();
    await page.locator("#booksImportFile").setInputFiles(bookFile);
    await expect(page.locator("#booksImportStatus")).toContainText(expectedStatus, { timeout: 30_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-books-import-filled.png`, readerView: true });
  });
}

/**
 * Let a sandbox filing for a period outside the sandbox's own obligations go through, so a
 * book's real periods can be filed on the synthetic account.
 */
export async function allowSyntheticObligationsOnForm(page) {
  await test.step("The user allows filing against the sandbox's obligations", async () => {
    await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10_000 });
    await page.evaluate(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      document.body.classList.add("developer-mode");
      window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
    });
    await expect(page.locator("#developerSection")).toBeVisible({ timeout: 5000 });
    await page.locator("#allowSyntheticObligations").check();
  });
}
