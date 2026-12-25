// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyHmrcBodies.js
// A landlord's book on the library's own property accounts, and the steps that fill a page from it and
// read the body that HMRC would get, through the server's own body builders.

import { expect } from "@playwright/test";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { fileFromCheckPage, openSignedInPage } from "./ukPropertyBooks.js";
import {
  buildUkPropertyCumulativeRequestBody,
  buildUkPropertyPeriodRequestBody,
} from "../../app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js";
import { buildAmendUkPropertyPeriodRequestBody } from "../../app/functions/hmrc/hmrcItsaUkPropertyPeriodPut.js";
import { buildUkPropertyAnnualRequestBody } from "../../app/functions/hmrc/hmrcItsaUkPropertyAnnualPut.js";
import { buildBsasUkPropertyAdjustRequestBody } from "../../app/functions/hmrc/hmrcItsaBsasUkPropertyAdjustPost.js";

export const PERIOD_API = "/api/v1/hmrc/itsa/uk-property/period";
export const ANNUAL_API = "/api/v1/hmrc/itsa/uk-property/annual";
export const BSAS_API = "/api/v1/hmrc/itsa/bsas";

let entry = 0;
const base = (journal, day, account, amount, more) => ({
  entryNumber: `E-${++entry}`,
  sourceJournalID: journal,
  postingDate: day,
  accountMainID: account,
  amount,
  documentType: journal === "journal" ? "journal" : "invoice",
  documentReference: `R-${entry}`,
  detailComment: "Example",
  ...more,
});
export const rent = (day, amount, more = {}) =>
  base("sales", day, more.account ?? "uk-property-total-rent", amount, { taxCode: "OS", taxRate: 0, ...without(more) });
export const cost = (day, account, amount, more = {}) => base("purchases", day, account, amount, { taxCode: "OS", taxRate: 0, ...more });
export const journal = (day, account, side, amount, more = {}) => base("journal", day, account, amount, { debitCreditCode: side, ...more });
function without({ account: _account, ...rest }) {
  return rest;
}

/** Makes a book's business VAT registered, so that its figures count net of their VAT. */
export const vatRegistered = (book) => {
  book.entityInformation["diya-gl:vatRegistered"] = true;
};

/** A book as one JSON file. set changes the book before it is written. */
export function bookFile(lines, { yearEnd = "2026-04-05", name = "Marlow Lettings", set = () => {}, property = ["uk"] } = {}) {
  const book = buildNewBook({ product: "bst", businessName: name, yearEnd, ...(property ? { property } : {}) });
  set(book);
  return Buffer.from(writeBookJson(book, lines), "utf8");
}

export const openPeriod = (page, held = {}) => openSignedInPage(page, "ukPropertyPeriod.html", { answers: { [PERIOD_API]: held } });
export const openAmend = (page, held = {}) => openSignedInPage(page, "ukPropertyPeriodAmend.html", { answers: { [PERIOD_API]: held } });

export async function identify(page, taxYear, fromDate, toDate, more = {}) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption(taxYear);
  if (fromDate) await page.locator("#fromDate").fill(fromDate);
  if (toDate) await page.locator("#toDate").fill(toDate);
  for (const [id, value] of Object.entries(more)) await page.locator(`#${id}`).fill(value);
}

export async function choose(page, buffer, name = "marlow.json") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType: "application/json", buffer });
}

/** The card's line once it has settled: it says neither that it reads nor nothing at all. */
export async function cardLine(page) {
  const line = page.locator("#booksImportStatus");
  await expect(line).not.toHaveText(/^(Reading .*)?$/, { timeout: 20_000 });
  return (await line.textContent()).replace(/\s+/g, " ").trim();
}

export async function fill(page, buffer, name = "marlow.json") {
  await choose(page, buffer, name);
  await expect(page.locator("#recordsSourceLine")).toContainText(name, { timeout: 20_000 });
  return cardLine(page);
}

/** What HMRC gets for a write of the period or amend page. */
export function hmrcBody({ method, body }) {
  if (Number(body.taxYear.slice(0, 4)) >= 2025) return buildUkPropertyCumulativeRequestBody(body);
  return method === "POST" ? buildUkPropertyPeriodRequestBody(body) : buildAmendUkPropertyPeriodRequestBody(body);
}

/**
 * Presses the button, files from the check page when one opens, and answers the write, or null when the
 * page sends nothing.
 */
export async function press(page, sent, button = "#submitBtn") {
  const before = sent.length;
  const settled = page.locator("#itsaCheckHeading, .error-summary, .filing-result").first();
  await page.locator(button).click();
  await settled.waitFor({ timeout: 5_000 }).catch(() => {});
  if (await page.locator("#itsaCheckConfirmation").isVisible()) await fileFromCheckPage(page);
  await expect
    .poll(() => sent.length, { timeout: 5_000 })
    .toBe(before + 1)
    .catch(() => {});
  return sent[before] ?? null;
}

export const annualBody = ({ body }) => buildUkPropertyAnnualRequestBody(body);
export const adjustBody = ({ body }) => buildBsasUkPropertyAdjustRequestBody(body.taxYear, body);
