// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyBook.js
// A small company's book, and the steps that fill each of the three company forms from it and read what the form sends.
// Nothing leaves the machine: the pages come from disk, and the tax return's preview comes from the route's own code.

import { expect } from "@playwright/test";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import {
  ESTABLISHED_PROFILE,
  FIRST_ACCOUNTS_PROFILE,
  completeTheAnswersTheBookLeaves,
  openForm,
  previewAnswer,
} from "./companyTaxReturnForm.js";

export { ESTABLISHED_PROFILE, FIRST_ACCOUNTS_PROFILE };
const BASE = "http://localhost:3000/companies-house";
const PAGES = {
  micro: `${BASE}/fileMicroEntityAccounts.html`,
  small: `${BASE}/fileSmallCompanyAccounts.html`,
  tax: `${BASE}/fileCompanyTaxReturn.html`,
};

let entry = 0;
const line = (sourceJournalID, postingDate, account, amount, more) => ({
  entryNumber: `E-${++entry}`,
  sourceJournalID,
  postingDate,
  accountMainID: account,
  amount,
  documentType: "invoice",
  documentReference: `R-${entry}`,
  detailComment: "Example",
  taxCode: "OS",
  taxRate: 0,
  ...more,
});
export const sale = (day, amount, more = {}) => line("sales", day, "sales-product-a", amount, more);
export const sold = (day, account, amount, more = {}) => line("sales", day, account, amount, more);
export const cost = (day, account, amount, more = {}) => line("purchases", day, account, amount, more);
export const journal = (day, account, side, amount, more = {}) =>
  line("journal", day, account, amount, { debitCreditCode: side, documentType: "journal", ...more });
export const bank = (day, code, side, amount, account = "current-account") =>
  line("bank", day, account, amount, {
    "debitCreditCode": side,
    "documentType": "bank-statement",
    "diya-gl:bankCode": code,
    "diya-gl:bankAccountID": account,
  });

/** The opening balances as one journal: { account: amount }, a debit above nil and a credit below it. */
export const opening = (day, balances) =>
  Object.entries(balances).map(([account, amount]) =>
    journal(day, account, amount > 0 ? "D" : "C", Math.abs(amount), { documentReference: "OB-001", detailComment: "Opening balances" }),
  );

export function bookFile(
  lines,
  { yearEnd = "2026-03-31", name = "Precision Code Ltd", number = "00000007", set = () => {}, ...options } = {},
) {
  const book = buildNewBook({ product: "ltd", businessName: name, yearEnd, ...options });
  const balance = (name, accountClass) => ({ "accountMainDescription": name, "diya-gl:accountClass": accountClass });
  book.accounts.liabilities = {
    "trade-creditors": balance("Trade creditors", "liability"),
    "corporation-tax-liability": balance("Corporation Tax", "liability"),
    "accruals-and-deferred-income": balance("Accruals", "liability"),
    "directors-loan-account": balance("Directors loan account", "liability"),
  };
  book.accounts.capital = {
    "share-capital": balance("Share capital", "equity"),
    "retained-earnings": balance("Retained earnings", "equity"),
  };
  book.directors = [{ name: "Alice Hartley", role: "Director" }];
  if (number) book.entityInformation["diya-gl:companyNumber"] = number;
  set(book);
  return Buffer.from(writeBookJson(book, lines), "utf8");
}

/** Opens a form for the company 00000007 and answers the preview requests it makes. */
export async function open(page, form, profile = ESTABLISHED_PROFILE) {
  const previews = [];
  await openForm(page, previews, { requests: [], status: 409, body: {}, profile }, { pageUrl: PAGES[form] });
  return previews;
}

export async function choose(page, buffer, name = "precision.json") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType: "application/json", buffer });
}

export async function cardLine(page) {
  const status = page.locator("#booksImportStatus");
  await expect(status).not.toHaveText(/^\s*(Reading .*)?$/, { timeout: 30_000 });
  return (await status.textContent()).replace(/\s+/g, " ").trim();
}

export async function fill(page, buffer, name = "precision.json") {
  await choose(page, buffer, name);
  await expect(page.locator("#booksImportStatus")).toContainText(name, { timeout: 30_000 });
  const line = await cardLine(page);
  expect(line, "the book fills the form").toMatch(/^Filled/);
  return line;
}

/** What an accounts form sends to be filed at Companies House. */
export async function accountsSent(page) {
  return page.evaluate(() => globalThis.buildAccountsPayload());
}

/** The answer to the tax return's preview (the boxes, the computation) and the request, or the page's own problems. */
export async function returnSent(page, previews, { regime, profile = ESTABLISHED_PROFILE } = {}) {
  if (regime) await page.locator(regime === "micro" ? "#regimeMicro" : "#regimeSmall").check();
  const chosen = (await page.locator("#regimeMicro").isChecked()) ? "micro" : "small";
  await completeTheAnswersTheBookLeaves(page, { regime: chosen });
  const before = previews.length;
  await page.locator("#previewBtn").click();
  await expect
    .poll(() => previews.length, { timeout: 8_000 })
    .toBe(before + 1)
    .catch(() => {});
  if (previews.length === before) {
    return { problems: (await page.locator(".error-summary, .form-errors, [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ") };
  }
  const { status, body } = await previewAnswer(previews[before], profile);
  if (status !== 200) return { request: previews[before], problems: `the server refuses it: ${body.message}` };
  return { request: previews[before], ...body };
}
