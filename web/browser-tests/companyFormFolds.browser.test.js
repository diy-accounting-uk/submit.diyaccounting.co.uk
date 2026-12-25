// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormFolds.browser.test.js
// What a plain company reads on the three company forms: the notes that it has nothing to say in stay closed, the review
// keeps the answers of £0 under one line, and the card's sentences follow each other. The filed copy is whole on a small phone.

import { test, expect } from "@playwright/test";
import { bookFile, choose, cost, fill, open, sale } from "./companyBook.js";
import { completeTheAnswersTheBookLeaves, serveRealSite } from "./companyTaxReturnForm.js";
import { openFoldsAround } from "./ct600Folds.js";

const trading = [
  sale("2025-05-01", 10000),
  cost("2025-05-02", "legal-and-professional", 1000),
  cost("2025-05-03", "fixed-asset-purchases", 2000),
];
const fold = (page, id) => page.locator(`#${id}`);

for (const form of ["micro", "small"]) {
  test(`the notes that the ${form} accounts leave empty stay closed, and an answer opens its note`, async ({ page }) => {
    await open(page, form);
    await fill(page, bookFile(trading));
    for (const id of ["foldDirectorsAdvances", "foldCommitments", ...(form === "small" ? ["foldMoreNotes"] : [])]) {
      await expect(fold(page, id)).not.toHaveAttribute("open", "");
      await expect(fold(page, id).locator(":scope > summary")).toContainText("Nothing given");
    }
    await openFoldsAround(page, "commitmentsFinancialDescription");
    await page.locator("#commitmentsFinancialDescription").fill("The lease of the office to 2028");
    await expect(fold(page, "foldCommitments").locator(":scope > summary")).toContainText("1 answered");
  });
}

test("the classes of asset that a company has none of are closed, and close again when the book's figures go", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile(trading));
  await expect(page.locator("#fixedAssetNoteFields details[open] > summary")).toHaveCount(1);
  await expect(page.locator("#fixedAssetNoteFields details[open] > summary")).toContainText("2 answered");
  await choose(page, bookFile(trading, { number: "00000008", name: "Other Ltd" }), "other.json");
  await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled. The figures from precision.json are gone too");
  await expect(page.locator("#fixedAssetNoteFields details[open]")).toHaveCount(0);
});

test("the card names what stayed before the prior-year figures to type, so their list follows its own sentence", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile(trading));
  await page.locator("#averageEmployees").fill("2");
  await fill(page, bookFile(trading), "again.json");
  const beforeTheList = await page.locator("#booksImportStatus").evaluate((status) => status.firstChild.textContent);
  expect(beforeTheList).toContain("so they stay as they were: Average number of employees");
  expect(beforeTheList).toMatch(/so type them:$/);
});

test("the return says nothing of a director's loan that is nil, and its review folds the answers of £0", async ({ page }) => {
  await open(page, "tax");
  await fill(page, bookFile(trading));
  await expect(page.locator("#loansBookNote")).toBeHidden();
  await completeTheAnswersTheBookLeaves(page, { regime: "micro" });
  await page.locator("#previewBtn").click();
  const nil = page.locator("#review-allowances details");
  await expect(nil.locator("summary")).toHaveText(/^\d+ answers of £0 or not given$/);
  await expect(page.locator("#review-row-mainPoolBalancingCharges")).toBeHidden();
  await nil.locator("summary").click();
  await page.locator("#review-row-mainPoolBalancingCharges").getByRole("link").click();
  await expect(page.locator("#mainPoolBalancingCharges")).toBeFocused();
});

for (const language of ["en", "cy"]) {
  test(`the filed copy of a return shows every figure whole at 320 px, ${language}`, async ({ page }) => {
    const receipt = {
      kind: "company-tax-return",
      statusCode: "ACCEPT",
      correlationId: "ABCDEF0123456789",
      utr: "8596148860",
      filed: { boxes: { 1: "Precision Code Ltd", 2: "00000007", 145: 1342725, 170: 164, 326: 0, 440: 125943.96, 525: 125943.96 } },
    };
    await page.setViewportSize({ width: 320, height: 900 });
    await serveRealSite(page);
    await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
    await page.route("**/api/v1/hmrc/receipt/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(receipt) }),
    );
    const site = `http://localhost:3000/${language === "cy" ? "cy/" : ""}`;
    await page.goto(`${site}companies-house/filings.html?receipt=2026-10-24T11%3A30%3A00.000Z-ABCDEF0123456789.json`);
    const sheet = page.locator(".customer-copy-sheet").first();
    await expect(sheet).toContainText("125,943.96");
    expect(await sheet.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  });
}
