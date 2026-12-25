// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyAssociatedCompanies.browser.test.js
// The number of associated companies that a DIYA-GL book states, in the Company Tax Return: box 326, the tax that it
// makes, the number that the person sees and the one that they type over it.

import { test, expect } from "@playwright/test";
import { accountsSent, bookFile, cost, fill, open, returnSent, sale } from "./companyBook.js";

const stating = (associatedCompanies) => (book) => {
  book.tax = { corporationTax: { associatedCompanies } };
};
// £40,000 of profit. With one associated company the limits are £25,000 and £125,000, so the tax is 25% of the profit less
// 3/200 of £85,000, which is £8,725. With none it is 19%, which is £7,600.
const profit = [sale("2025-05-01", 40000)];

test("the book's associated company reaches box 326 and the charge, and the accounts hold the same tax", async ({ page, context }) => {
  const book = bookFile(profit, { set: stating(1) });
  const previews = await open(page, "tax");
  const line = await fill(page, book);
  expect(line).toContain("Number of associated companies: 1, from the DIYA-GL book.");
  await expect(page.locator("#associatedCompanies")).toBeVisible();
  await expect(page.locator("#associatedCompanies")).toHaveValue("1");
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([boxes[326], boxes[525]]).toEqual([1, 8725]);

  const accountsPage = await context.newPage();
  await open(accountsPage, "small");
  await fill(accountsPage, book);
  expect((await accountsSent(accountsPage)).smallCompany.profitAndLoss.currentYear.tax).toBe(8725);
});

test("a number typed over the book's is the one filed", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(profit, { set: stating(1) }));
  await page.locator("#associatedCompanies").fill("0");
  const { boxes } = await returnSent(page, previews, { regime: "small" });
  expect([boxes[326], boxes[525]]).toEqual([0, 7600]);
});

test("a book that says nothing of associated companies says nothing on the card", async ({ page }) => {
  await open(page, "tax");
  expect(await fill(page, bookFile([...profit, cost("2025-05-02", "legal-and-professional", 100)]))).not.toContain("associated");
  await expect(page.locator("#associatedCompanies")).toHaveValue("0");
});

test("a period over 12 months takes the book's number in both accounting periods", async ({ page }) => {
  await open(page, "tax");
  const set = (book) => {
    stating(1)(book);
    book.documentInfo.periodCoveredStart = "2025-01-01";
  };
  await fill(page, bookFile(profit, { set }));
  await expect(page.locator("#associatedCompanies")).toHaveValue("1");
  await expect(page.locator("#associatedCompaniesAp2")).toHaveValue("1");
});
