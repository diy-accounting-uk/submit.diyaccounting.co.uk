// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormReload.browser.test.js
// A second DIYA-GL book over the first, on the three company forms: nothing of the first stays, what the person gave and
// no book holds stays with its name on the card, and every field that a form draws has a kind in company-form-fields.js.

import { test, expect } from "@playwright/test";
import { accountsSent, bank, bookFile, cost, fill, journal, open, opening, returnSent, sale } from "./companyBook.js";

const trading = [sale("2025-05-01", 10000), cost("2025-05-02", "legal-and-professional", 1000)];
const lentToDirector = [sale("2025-05-01", 10000), bank("2025-06-01", "DR", "D", 10000), bank("2025-07-01", "DL", "C", 3000)];

async function answerLoanQuestions(page) {
  await page.locator("#releasedBeforeEndNo").check();
  await page.locator("#repaidSinceNo").check();
}

// Opens the closed parts of the form that a field stands in, then types in it.
async function type(page, id, text) {
  await page.locator(`#${id}`).evaluate((node) => {
    for (let fold = node.closest("details"); fold; fold = fold.parentElement?.closest("details")) fold.open = true;
  });
  await page.locator(`#${id}`).fill(text);
}

test("a book that does not describe the business leaves the principal activity empty, and the form asks for it", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(trading));
  await page.locator("#regimeSmall").check();
  await expect(page.locator("#principalActivity")).toHaveValue("");
  await page.locator("#previewBtn").click();
  await expect(page.locator("#principalActivity")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".error-summary")).toContainText("Enter the principal activity");
  expect(previews).toHaveLength(0);
});

test("a loan to the director goes in the return with its section 455 tax", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(lentToDirector));
  await answerLoanQuestions(page);
  const { boxes } = await returnSent(page, previews, { regime: "small" });
  // £3,000 at 33.75% on top of the £1,900 on the profit.
  expect([boxes[95], boxes[480], boxes[525]]).toEqual(["yes", 1012.5, 2912.5]);
});

for (const regime of ["micro", "small"]) {
  test(`a second book with no loan leaves no loan of the first in the return with ${regime} accounts`, async ({ page }) => {
    const previews = await open(page, "tax");
    await fill(page, bookFile(lentToDirector));
    await answerLoanQuestions(page);
    const line = await fill(page, bookFile(trading), "second.json");
    expect(line).not.toContain("participators");
    const { boxes, request, problems } = await returnSent(page, previews, { regime });
    expect(problems).toBeUndefined();
    expect([boxes[95], boxes[480], boxes[525]]).toEqual([undefined, undefined, 1710]);
    expect((request.smallCompany ?? request).directorsAdvances).toBeUndefined();
  });
}

test("the same loan in a corrected book keeps the repayments that the person gave", async ({ page }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(lentToDirector));
  await page.locator("#releasedBeforeEndNo").check();
  await page.locator("#repaidSinceYes").check();
  await page.locator("#repaymentName1").selectOption("Alice Hartley");
  await page.locator("#repaymentDate1").fill("2026-06-30");
  await page.locator("#repaymentRepaid1").fill("1000");
  await fill(page, bookFile([...lentToDirector, cost("2025-05-02", "legal-and-professional", 500)]), "corrected.json");
  const { ct600a, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect([ct600a.partTwo.repaid, ct600a.taxPayable]).toEqual([1000, 675]);
});

test("losses, relief and policies that the person typed stay when a book is loaded again, and the card names the figures", async ({
  page,
}) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(trading));
  await type(page, "lossesBroughtForward", "4000");
  await type(page, "taxAlreadyPaid", "100");
  await page.locator("#regimeSmall").check();
  await page.locator("#accountingPolicies").fill("Turnover is recognised when the work is done.");
  const line = await fill(page, bookFile([...trading, cost("2025-05-03", "legal-and-professional", 500)]), "corrected.json");
  expect(line).toMatch(/The DIYA-GL book does not give these, so they stay as they were: .*losses brought forward.*already paid/i);
  await expect(page.locator("#accountingPolicies")).toHaveValue("Turnover is recognised when the work is done.");
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  // £8,500 of profit less £4,000 of losses, at 19%.
  expect([boxes[160], boxes[525], boxes[595]]).toEqual([4000, 855, 100]);
});

test("a number of associated companies stays when the person gave it, and goes when the first book did", async ({ page }) => {
  const set = (book) => {
    book.tax = { corporationTax: { associatedCompanies: 2 } };
  };
  await open(page, "tax");
  await fill(page, bookFile(trading, { set }));
  await expect(page.locator("#associatedCompanies")).toHaveValue("2");
  await fill(page, bookFile(trading), "second.json");
  await expect(page.locator("#associatedCompanies")).toHaveValue("0");
  await page.locator("#associatedCompanies").fill("3");
  expect(await fill(page, bookFile(trading), "third.json")).toContain("Number of associated companies");
  await expect(page.locator("#associatedCompanies")).toHaveValue("3");
});

// Equipment, an accrual, a charge on the overdraft, a dividend, and balances from last year.
const full = [
  ...opening("2025-04-01", { "current-account": 600, "share-capital": -100, "retained-earnings": -500 }),
  ...trading,
  cost("2025-06-01", "fixed-asset-purchases", 2000),
  bank("2025-06-02", "CR", "C", 3000),
  journal("2026-03-31", "legal-and-professional", "D", 250, { documentReference: "J-1" }),
  journal("2026-03-31", "accruals-and-deferred-income", "C", 250, { documentReference: "J-1" }),
];
const setRegisters = (book) => {
  book.charges = [{ description: "the company's assets", holder: "Example Bank", valuation: 5000 }];
  book.dividends = [{ boardMeetingDate: "2026-01-31", amount: 100 }];
};

for (const form of ["micro", "small"]) {
  test(`a smaller second book leaves the ${form} accounts as it alone fills them`, async ({ page, context }) => {
    await open(page, form);
    await fill(page, bookFile(full, { set: setRegisters }));
    await fill(page, bookFile(trading), "second.json");
    const other = await context.newPage();
    await open(other, form);
    await fill(other, bookFile(trading), "second.json");
    expect(await accountsSent(page)).toEqual(await accountsSent(other));
  });
}

test("a smaller second book leaves the return as it alone fills it", async ({ page, context }) => {
  const previews = await open(page, "tax");
  await fill(page, bookFile(full, { set: setRegisters }));
  await fill(page, bookFile(trading), "second.json");
  const { request } = await returnSent(page, previews, { regime: "small" });
  const other = await context.newPage();
  const otherPreviews = await open(other, "tax");
  await fill(other, bookFile(trading), "second.json");
  expect(request).toEqual((await returnSent(other, otherPreviews, { regime: "small" })).request);
});

test("a note that the person typed on the accounts stays, and the card names its amount", async ({ page }) => {
  await open(page, "small");
  await fill(page, bookFile(trading));
  await type(page, "creditorsAfterFiveYears", "750");
  await type(page, "relatedPartyTransactions", "Rent paid to a director.");
  const line = await fill(page, bookFile(trading), "again.json");
  expect(line).toContain("The DIYA-GL book does not give these, so they stay as they were");
  await expect(page.locator("#creditorsAfterFiveYears")).toHaveValue("750");
  await expect(page.locator("#relatedPartyTransactions")).toHaveValue("Rent paid to a director.");
});

const FORM_KINDS = { tax: "ct600", micro: "micro-entity-accounts", small: "small-company-accounts" };
for (const [form, kind] of Object.entries(FORM_KINDS)) {
  test(`every field of the ${form} form has a kind`, async ({ page }) => {
    await open(page, form);
    await expect(page.locator("#booksImportFile")).toBeAttached();
    if (form === "tax") await page.locator("#loansMadeYes").check();
    // The card's own controls and how long the browser keeps the answers are no part of the filing.
    const unlisted = await page.evaluate(async (formKind) => {
      const { kindOfField } = await import("/lib/company-form-fields.js");
      const own = "#booksImport, #draftKeep, #draftPanel";
      return Array.from(document.querySelectorAll("#formView input[id], #formView select[id], #formView textarea[id]"))
        .filter((field) => !field.closest(own) && kindOfField(formKind, field.id) === undefined)
        .map(({ id }) => id);
    }, kind);
    expect(unlisted).toEqual([]);
  });
}
