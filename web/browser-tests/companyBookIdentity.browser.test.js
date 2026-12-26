// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyBookIdentity.browser.test.js
// Whose DIYA-GL book fills a company form, and whether it holds anything: a book of another company, one with no company
// number, an empty one, and the dormant box that an empty one ticks.

import { test, expect } from "@playwright/test";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { accountsSent, bookFile, cardLine, choose, cost, fill, open, sale } from "./companyBook.js";

const trading = [sale("2025-05-01", 10000), cost("2025-05-02", "legal-and-professional", 1000)];
const noNumber = (name = "Other Ltd") => bookFile(trading, { number: null, name });
const FIRST_FIGURE = { micro: "#currentCurrentAssets", small: "#currentTurnover", tax: "#currentTurnover" };
const question = (page) => page.locator("#booksImportStatus .book-company-names");
const amountIn = async (page, form) => Number((await page.locator(FIRST_FIGURE[form]).inputValue()).replaceAll(",", ""));

for (const form of ["micro", "small", "tax"]) {
  test(`the book of a company with another number fills nothing on the ${form} form`, async ({ page }) => {
    await open(page, form);
    await choose(page, bookFile(trading, { number: "00000008", name: "Other Ltd" }));
    expect(await cardLine(page)).toMatch(/is for company 00000008; this form is for company 00000007\. Nothing filled/);
    expect(await amountIn(page, form)).toBe(0);
  });

  test(`a book with no company number fills the ${form} form after the person says yes`, async ({ page }) => {
    await open(page, form);
    await choose(page, noNumber());
    await expect(question(page)).toBeVisible({ timeout: 30_000 });
    const [inBook, onForm] = await Promise.all([0, 1].map((index) => question(page).locator("dd").nth(index).boundingBox()));
    expect(onForm.y).toBe(inBook.y);
    await expect(question(page).locator("dt")).toHaveText(["In the DIYA-GL book", "On this form"]);
    await expect(question(page)).toContainText("Other Ltd");
    await expect(question(page)).toContainText("Precision Code Ltd (00000007)");
    expect(await amountIn(page, form)).toBe(0);
    await page.locator("#bookCompanyYes").click();
    await expect(page.locator("#booksImportStatus")).toContainText("Filled");
    expect(await amountIn(page, form)).toBe(10000);
    // The corrected book of the same name goes in with no second question.
    expect(await fill(page, noNumber(), "corrected.json")).toContain("corrected.json");
  });

  test(`a book with no company number fills nothing on the ${form} form after the person says no`, async ({ page }) => {
    await open(page, form);
    await choose(page, noNumber());
    await page.locator("#bookCompanyNo").click();
    await expect(page.locator("#booksImportStatus")).toHaveText("precision.json is not for the company on this form. Nothing filled.");
    expect(await amountIn(page, form)).toBe(0);
  });
}

for (const form of ["micro", "small", "tax"]) {
  test(`a package zip with no company number is named as a package zip on the ${form} form`, async ({ page }) => {
    const { book, lines } = await readBookSource(noNumber(), "precision.json");
    const { zip, filename } = await savePackageZip(book, lines, {});
    await open(page, form);
    await choose(page, Buffer.from(zip), filename);
    await expect(question(page).locator("dt")).toHaveText(["In the package zip", "On this form"], { timeout: 120_000 });
    await page.locator("#bookCompanyYes").click();
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
  });
}

for (const [fileKind, heading] of [
  ["workbook", "In the spreadsheet"],
  ["package-zip", "In the package zip"],
  ["package-set", "In the package zip"],
  ["diya-gl-zip", "In the DIYA-GL book"],
  ["json", "In the DIYA-GL book"],
]) {
  test(`the question names a file of the kind ${fileKind} with the words "${heading}"`, async ({ page }) => {
    await open(page, "tax");
    await page.evaluate(async (kind) => {
      const { bookIsFormCompanys } = await import("/lib/book-company-question.js");
      const names = {
        fileName: "a file",
        fileKind: kind,
        bookCompany: "Other Ltd",
        formCompany: "Precision Code Ltd",
        formNumber: "00000007",
      };
      bookIsFormCompanys(document.getElementById("booksImportStatus"), names);
    }, fileKind);
    await expect(question(page).locator("dt")).toHaveText([heading, "On this form"]);
  });
}

for (const form of ["small", "tax"]) {
  test(`a book with no entries fills nothing on the ${form} form`, async ({ page }) => {
    await open(page, form);
    await choose(page, bookFile([]));
    expect(await cardLine(page)).toBe("precision.json has no entries for the period 1 April 2025 to 31 March 2026. Nothing filled.");
    await expect(page.locator("#periodStart")).toHaveValue("");
  });
}

test("a trading book takes away the dormant tick that an empty book set", async ({ page }) => {
  await open(page, "micro");
  expect(await fill(page, bookFile([]))).toContain("so the dormant box is ticked");
  await expect(page.locator("#dormant")).toBeChecked();
  expect(await fill(page, bookFile(trading), "trading.json")).not.toContain("dormant");
  await expect(page.locator("#dormant")).not.toBeChecked();
  expect((await accountsSent(page)).dormant ?? false).toBe(false);
});

test("a dormant tick that the person set stays, and the card asks about it", async ({ page }) => {
  await open(page, "micro");
  await page.locator("#dormant").check();
  expect(await fill(page, bookFile(trading))).toContain(
    "The dormant box is ticked, and the book shows entries in the year. Was the company dormant? If not, untick the box.",
  );
  await expect(page.locator("#dormant")).toBeChecked();
});
