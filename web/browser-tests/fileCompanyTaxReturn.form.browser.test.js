// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.form.browser.test.js
// The Company Tax Return form: its questions and notes, the figures that it works out, its folds, and the books, accounts
// documents, earlier returns and practice clients that fill it.

import { test, expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import { serveSiteStyles } from "./hmrcFieldTableAssets.js";
import { pageScrollsSideways, recordScreenshotPath } from "./submissionRecordAssets.js";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { stampV5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "@app/functions/companies-house/companiesHouseAccountsPost.js";
import { CT600_FORM_FIELDS } from "../public/lib/ct600-fields.js";
import {
  ACCOUNTS_TEXT_FIELDS,
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_FIELDS,
  accountAmountIds,
  noteId,
} from "../public/lib/company-accounts-fields.js";
import { registerCompany } from "@app/http-simulator/fixtures/register.js";
import {
  PAGE_URL,
  PUBLIC_ROOT,
  LOAN_BOOK_DIRECTORY,
  zippedPrecisionCodeBook,
  serveRealSite,
  openForm,
  dropBook,
  completeTheAnswersTheBookLeaves,
} from "./companyTaxReturnForm.js";
import { filledFormValues, reachReview, workedBoxPounds } from "./companyTaxReturnSteps.js";

const PRACTICE_NAME = registerCompany("00000009").name;

const OTHER_COMPANY_NUMBER = registerCompany("00000003").number;

const OPTIONAL_CREDITOR_LINES = ["BankLoansOverdrafts", "TaxationSocialSecurity", "BankLoansAfterOneYear"];

test.describe("File Company Tax Return page", () => {
  let pageHtml;

  test.beforeAll(() => {
    pageHtml = fs.readFileSync(path.join(process.cwd(), "web/public/companies-house/fileCompanyTaxReturn.html"), "utf-8");
  });

  async function loadReviewView(page) {
    const html = pageHtml.replace("<head>", '<head><base href="http://localhost:3000/companies-house/">');
    await page.route("**/fileCompanyTaxReturn.html*", (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
    await page.route("**/*.js", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
    await serveSiteStyles(page);
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      document.getElementById("companyView").style.display = "none";
      document.getElementById("previewView").style.display = "block";
      document.getElementById("previewIxbrl").textContent = `<html>${"<ix:nonFraction>1</ix:nonFraction>".repeat(400)}</html>`;
    });
  }

  test("hides the raw iXBRL source without developer mode", async ({ page }) => {
    await loadReviewView(page);
    await expect(page.locator("#previewIxbrl")).toBeHidden();
  });

  test("shows the raw iXBRL source inside the card with developer mode", async ({ page }) => {
    await loadReviewView(page);
    await page.evaluate(() => document.body.classList.add("developer-mode"));
    const source = page.locator("#previewIxbrl");
    await expect(source).toBeVisible();
    const fits = await page.evaluate(() => {
      const pre = document.getElementById("previewIxbrl");
      const card = document.getElementById("previewView");
      return pre.getBoundingClientRect().right <= card.getBoundingClientRect().right + 1;
    });
    expect(fits).toBe(true);
  });

  test("renders the password input as wide as the text input", async ({ page }) => {
    await loadReviewView(page);
    const widths = await page.evaluate(() => ({
      text: document.getElementById("gatewayUserId").getBoundingClientRect().width,
      password: document.getElementById("gatewayPassword").getBoundingClientRect().width,
    }));
    expect(widths.text).toBeGreaterThan(100);
    expect(widths.password).toBe(widths.text);
  });

  test("states which Company Tax Returns Submit files and does not file, outside the sign-in view, and links HMRC's software list", async ({
    page,
  }) => {
    await loadReviewView(page);
    const scope = page.locator("#ct600Scope");
    await expect(scope).toBeVisible();
    expect(await scope.evaluate((element) => element.closest("[data-requires-sign-in]"))).toBeNull();
    await scope.locator("> summary").click();
    await expect(scope).toHaveAttribute("open", "");
    await expect(scope.getByRole("heading", { name: "Submit files", exact: true })).toBeVisible();
    await expect(scope.getByRole("heading", { name: "Submit does not file", exact: true })).toBeVisible();
    await expect(
      scope.getByText("A supplementary page other than CT600A (CT600B to CT600P), or a claim, election or statement sent as a PDF."),
    ).toBeVisible();
    await expect(scope.getByRole("link", { name: "software from HMRC's list" })).toHaveAttribute(
      "href",
      "https://www.gov.uk/government/publications/corporation-tax-commercial-software-suppliers/corporation-tax-commercial-software-suppliers",
    );
  });

  test("links the Company Tax Return guide and the CT600 form in a new tab", async ({ page }) => {
    await loadReviewView(page);
    for (const id of ["companyTaxReturnGuideLink", "ct600FormLink"]) {
      const link = page.locator(`#${id}`);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener");
    }
  });
});

test.describe("File Company Tax Return entry form", () => {
  test("a standard wording choice replaces another standard wording and never the person's own text", async ({ page }) => {
    await openForm(page);
    const status = page.locator("#declarantStatus");
    const choices = page.locator('[data-standard-wording-for="declarantStatus"] button');
    await expect(choices).toHaveText(["Director", "Company secretary", "Authorised agent"]);
    await expect(status).toHaveValue("Director");
    await choices.nth(1).click();
    await expect(status).toHaveValue("Company secretary");
    await status.fill("Finance director");
    await choices.nth(0).click();
    await expect(status).toHaveValue("Finance director");
    await expect(page.locator('[data-standard-wording-for="declarantStatus"] .standard-wording-note')).toHaveText(
      "This box has your own text. Clear it to use standard wording.",
    );
  });

  test("a book that fills one field says so in the singular, in English and Welsh", async ({ page }) => {
    for (const [prefix, sentence] of [
      ["", "Filled 1 field from precision-code.diya-gl.zip for the period"],
      ["/cy", "Llenwyd 1 maes o precision-code.diya-gl.zip ar gyfer y cyfnod"],
    ]) {
      await serveRealSite(page, [], { requests: [], status: 409, body: {} });
      // The form's entries cut to the period start alone, so the fill counts one field.
      await page.route("**/lib/ct600-fields.js", async (route) => {
        const source = fs.readFileSync(path.join(process.cwd(), "web/public/lib/ct600-fields.js"), "utf-8");
        const body = source.replace(
          "export function formEntriesFromBook(",
          'export function formEntriesFromBook(figures) {\n  return [["periodStart", figures.periodStart]];\n}\nfunction allFormEntriesFromBook(',
        );
        await route.fulfill({ status: 200, contentType: "application/javascript", body });
      });
      if (prefix) await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
      await page.goto(PAGE_URL.replace("/companies-house/", `${prefix}/companies-house/`), { waitUntil: "domcontentloaded" });
      await page.locator("#companyNumber").fill("00000007");
      await page.locator("#companyLookupBtn").click();
      await expect(page.locator("#formView")).toBeVisible();
      await page.locator("#booksImportFile").setInputFiles({
        name: "precision-code.diya-gl.zip",
        mimeType: "application/zip",
        buffer: await zippedPrecisionCodeBook(),
      });
      await expect(page.locator("#booksImportStatus")).toContainText(sentence, { timeout: 60_000 });
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("the pasted book export, its file input and the accounts-in-the-book radio are gone", async ({ page }) => {
    await openForm(page);
    await expect(page.locator("#bookExport")).toHaveCount(0);
    await expect(page.locator("#bookExportFile")).toHaveCount(0);
    await expect(page.locator("#accountsSourceBook")).toHaveCount(0);
    await expect(page.locator("#booksImportDrop")).toBeVisible();
  });

  test("the loans question adds, shows and removes a row for each participator", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await expect(page.locator("#loansDetail")).toBeHidden();
    await page.locator("#loansMadeYes").check();
    await expect(page.locator("#loansDetail")).toBeVisible();
    await expect(page.locator("#loanName1")).toBeVisible();
    await page.locator("#addLoanBtn").click();
    await expect(page.locator("#loanName2")).toBeVisible();
    await page.locator("#loanName2").fill("David Brown");
    await page.locator("#repaidSinceYes").check();
    await expect(page.locator("#repaymentName1")).toBeVisible();
    await expect(page.locator("#repaymentName1 option")).toHaveText(["Choose a participator", "David Brown"]);
    await page.locator('[data-loan-row="2"] button[data-remove="loan"]').click();
    await expect(page.locator("#loanName2")).toHaveCount(0);
    await page.locator('[data-repayment-row="1"] button[data-remove="repayment"]').click();
    await expect(page.locator("#repaymentName1")).toHaveCount(0);
  });

  test("a box field's label ends with its box in brackets, its note links the guide, and its spreadsheet cell opens from a closed disclosure", async ({
    page,
  }) => {
    await openForm(page);
    await expect(page.locator('label[for="nonTradingLoanRelationshipCredits"]')).toHaveText(/ \(box 170\)$/);
    const link = page.locator("#nonTradingLoanRelationshipCredits-hint a");
    await expect(link).toHaveText("Company Tax Return guide");
    await expect(link).toHaveAttribute("href", /the-company-tax-return-guide#/);
    const disclosure = page.locator("#nonTradingLoanRelationshipCredits-source");
    await expect(disclosure.locator("summary")).toHaveText("In DIY Accounting's spreadsheets");
    await expect(disclosure).not.toHaveAttribute("open", "");
    await expect(disclosure.locator("dl")).toBeHidden();
    await disclosure.locator("summary").click();
    await expect(disclosure).toHaveAttribute("open", "");
    await expect(disclosure.locator("dl")).toContainText("Financialaccounts.xlsx");
    await expect(disclosure.locator("dl")).toContainText("CorporationTax");
    await expect(disclosure.locator("dl")).toContainText("K24");
    await expect(disclosure.locator("dl")).toContainText("Add gross bank interest received");
    const image = disclosure.locator("img");
    await expect(image).toHaveAttribute("src", "/images/ct600-sources/CorporationTax-K24.webp");
    await expect(image).toHaveAttribute("alt", "The CorporationTax sheet at cell K24");
    await expect(image).toHaveAttribute("loading", "lazy");
  });

  test("a field with no box carries its reference after the label and links the source of its term, or has neither", async ({ page }) => {
    await openForm(page);
    await expect(page.locator('label[for="tradeName"]')).toHaveText("Trade name");
    await expect(page.locator("#tradeName-hint a")).toHaveCount(0);
    await expect(page.locator("#tradeName-source")).toContainText("E8");
    await expect(page.locator('label[for="includeComparatives"]')).toHaveText("Include last year's figures (Schedule 1 paragraph 7)");
    await expect(page.locator("#includeComparatives-hint a")).toHaveAttribute(
      "href",
      "https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/7",
    );
    await expect(page.locator('label[for="includeFixedAssetNote"]')).toHaveText(
      "Include the tangible fixed assets note (Schedule 1 paragraph 48)",
    );
    await expect(page.locator("#includeFixedAssetNote-source")).toBeAttached();
  });

  test("the page's own questions carry their reference after the question and carry their note", async ({ page }) => {
    await openForm(page);
    await expect(page.locator("#sendTo")).toHaveText("Where are you sending these accounts?");
    await expect(page.locator("#sendTo-hint")).toBeVisible();
    await expect(page.locator("#sendTo-hint a")).toHaveCount(0);
    await expect(page.locator("#companiesHouseCopy")).toHaveText("Which copy goes to Companies House? (Companies Act section 444)");
    await expect(page.locator("#companiesHouseCopy-hint a")).toHaveAttribute(
      "href",
      "https://www.legislation.gov.uk/ukpga/2006/46/section/444",
    );
    await expect(page.locator("#companiesHouseCopy-source")).toBeAttached();
    await expect(page.locator("#accountsRegime")).toHaveText(
      "Which accounts does the company prepare? (Companies Act sections 381 and 384A)",
    );
    await expect(page.locator("#accountsRegime-hint a")).toHaveText([
      "Companies Act 2006, section 381",
      "Companies Act 2006, section 384A",
    ]);
    await expect(page.locator("#accountsRegime-source")).toContainText("The spreadsheets have no cell for this.");
    await expect(page.locator("#firstPeriodStart")).toHaveText(
      "Does the first accounting period start on the first day of the accounts? (box 30)",
    );
    await expect(page.locator("#firstPeriodStart-hint a")).toHaveText("Company Tax Return guide");
    await page.locator("#periodStart").fill("2025-01-01");
    await page.locator("#periodEnd").fill("2026-03-31");
    await page.locator("#periodEnd").dispatchEvent("change");
    await expect(page.locator("#firstPeriodStart")).toHaveText(/^Does the first accounting period start on 1 January 2025\? \(box 30\)$/);
  });

  test("each accounts line shows its format item, its note and both years' cells, and a sum names every cell", async ({ page }) => {
    await openForm(page);
    const turnover = page.locator("tr", { has: page.locator("#currentTurnover") });
    await expect(turnover.locator("th")).toHaveText("Turnover (Profit and loss item 1)");
    await expect(page.locator("#currentTurnover")).toHaveAttribute("aria-describedby", "currentTurnover-hint");
    await expect(page.locator("#priorTurnover")).toHaveAttribute("aria-describedby", "currentTurnover-hint");
    const description = await page
      .locator("#priorTurnover")
      .evaluate((input) => document.getElementById(input.getAttribute("aria-describedby")).textContent);
    expect(description).toContain("Sales of goods and services in the period");
    await expect(page.locator("#currentTurnover-hint a")).toHaveText("The accounts regulations, Schedule 1");
    const disclosure = page.locator("#currentTurnover-source");
    await expect(disclosure).not.toHaveAttribute("open", "");
    await disclosure.locator("summary").click();
    await expect(disclosure.locator("dl")).toContainText("This year");
    await expect(disclosure.locator("dl")).toContainText("F9");
    await expect(disclosure.locator("dl")).toContainText("Last year");
    await expect(disclosure.locator("dl")).toContainText("B9");
    await expect(disclosure.locator("img")).toHaveCount(2);
    await expect(disclosure.locator("img").first()).toHaveAttribute("src", "/images/ct600-sources/PubPandL-F9.webp");
    await expect(disclosure.locator("img").last()).toHaveAttribute("src", "/images/ct600-sources/PubPandL-B9.webp");

    const reserve = page.locator("#currentProfitAndLossAccount-source");
    await reserve.locator("summary").click();
    await expect(reserve.locator("dl")).toContainText("F37 + F38 (worked from these cells)");
    await expect(reserve.locator("img")).toHaveCount(4);
  });

  test("a loan row's fields carry their CT600A box after the label and carry the note and the disclosure", async ({ page }) => {
    await openForm(page);
    await page.locator("#loansMadeYes").check();
    await expect(page.locator('label[for="loanName1"]')).toHaveText("Name of participator or associate (CT600A A10)");
    await expect(page.locator("#loanName1-hint a")).toHaveText("CT600A guide");
    const disclosure = page.locator("#loanAmount1-source");
    await expect(disclosure).not.toHaveAttribute("open", "");
    await disclosure.locator("summary").click();
    await expect(disclosure.locator("dl")).toContainText("PubBalSht!E29 − OpenAccounts!E30 (worked from these cells)");
    await expect(disclosure.locator("img")).toHaveCount(2);
    await expect(page.locator("#loanRate1-source")).toContainText("The spreadsheets have no cell for this.");
  });

  test("a loan row's errors wait until its field is left or the return is previewed, not the Yes answer", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await page.locator("#loansMadeYes").check();
    await expect(page.locator("#loanName1")).toBeVisible();
    await expect(page.locator("#loansMade-error")).toHaveCount(0);
    await expect(page.locator("#loanName1-error")).toHaveCount(0);
    await expect(page.locator("#loanAmount1-error")).toHaveCount(0);

    await page.locator("#loanName1").focus();
    await page.locator("#loanAmount1").focus();
    await expect(page.locator("#loanName1-error")).toContainText("Enter the participator's name, 2 to 56 characters");
    await expect(page.locator("#loanAmount1-error")).toHaveCount(0);
    await expect(page.locator("#loansMade-error")).toHaveCount(0);

    await page.locator("#loanName1").fill("Carol Smith");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#loanName1-error")).toHaveCount(0);
    await expect(page.locator("#loanAmount1-error")).toContainText("Enter the amount still owed in whole pounds, above 0");
    await expect(page.locator("#loansMade-error")).toHaveCount(0);
  });

  test("the loan and repayment buttons are styled as the page's secondary buttons", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await page.locator("#loansMadeYes").check();
    await page.locator("#addLoanBtn").click();
    await page.locator("#repaidSinceYes").check();
    for (const button of [
      page.locator("#addLoanBtn"),
      page.locator('[data-loan-row="2"] button[data-remove="loan"]'),
      page.locator("#addRepaymentBtn"),
      page.locator('[data-repayment-row="1"] button[data-remove="repayment"]'),
    ]) {
      await expect(button).toHaveClass(/(^| )secondary-button( |$)/);
      await expect(button).toHaveCSS("border-top-style", "solid");
    }
    expect(await page.locator("#addLoanBtn").evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
      await page.locator("#backToFormBtn").evaluate((node) => parseFloat(getComputedStyle(node).minHeight)),
    );
  });

  test("a book with an overdrawn director's loan account opens the loans question at Yes with the amount and works the tax", async ({
    page,
  }) => {
    await openForm(page);
    await dropBook(page, { directory: LOAN_BOOK_DIRECTORY });
    await expect(page.locator("#loansMadeYes")).toBeChecked();
    await expect(page.locator("#loansBookNote")).toContainText("overdrawn by £12,000 at the end and £0 at the start");
    await expect(page.locator("#loanName1")).toHaveValue("Carol Smith");
    await expect(page.locator("#loanAmount1")).toHaveValue("12000");
    await expect(page.locator("#workedTax")).toContainText("Box 480");
    await expect(page.locator("#workedLoanTax")).toContainText("£4,050");
    await expect(page.locator("#workedTax")).toContainText("Section 455 rate for Carol Smith");
    await expect(page.locator("#workedTax")).toContainText("33.75%");
    await page.locator("#loanRate1").fill("35.75");
    await expect(page.locator("#workedLoanTax")).toContainText("£4,290");
    await expect(page.locator("#workedTax")).toContainText("the rate you entered");
  });

  test("a repayment dated after today shows its error under its own date field", async ({ page }) => {
    await openForm(page);
    await dropBook(page, { directory: LOAN_BOOK_DIRECTORY });
    await page.locator("#repaidSinceYes").check();
    await page.locator("#repaymentName1").selectOption("Carol Smith");
    await page.locator("#repaymentDate1").fill("2999-01-01");
    await page.locator("#repaymentDate1").blur();
    await expect(page.locator("#repaymentDate1-error")).toContainText("after today");
    await page.locator("#repaymentDate1").fill("2026-06-30");
    await page.locator("#repaymentRepaid1").fill("2000");
    await page.locator("#repaymentRepaid1").blur();
    await expect(page.locator("#repaymentDate1-error")).toHaveCount(0);
    await expect(page.locator("#workedLoanTax")).toContainText("£3,375");
  });

  test("a dropped precision-code-ltd zip fills every field the book supplies and works the tax", async ({ page }) => {
    await openForm(page);
    // The accounts lines and the employees count start at 0; blanked, a value after the drop is the book's.
    await page.evaluate(() => {
      for (const input of document.querySelectorAll("#formSections input")) if (input.defaultValue === "0") input.value = "";
      document.getElementById("associatedCompanies").value = "2";
    });
    await dropBook(page);

    const supplied = [
      "periodStart",
      "periodEnd",
      "tradeName",
      "principalActivity",
      "accountingPolicies",
      "directors",
      "averageEmployees",
      "directorName",
      "declarantName",
      "declarantStatus",
      ...CT600_FORM_FIELDS.filter((field) => ["whole-pounds", "pounds-and-pence"].includes(field.type) && !field.optional).map((f) => f.id),
      ...accountAmountIds().filter((id) => id.startsWith("current") && !OPTIONAL_CREDITOR_LINES.some((line) => id.endsWith(line))),
      ...FIXED_ASSET_CLASSES.flatMap(({ id: className }) => FIXED_ASSET_FIELDS.map(({ id: field }) => noteId(className, field))),
      ...ACCOUNTS_TEXT_FIELDS.map((field) => field.id).filter((id) => !id.startsWith("directorsAdvance") && id !== "directorDateApproved"),
    ];
    for (const id of new Set(supplied)) {
      await expect(page.locator(`#${id}`), id).not.toHaveValue("");
    }
    await expect(page.locator("#periodStart")).toHaveValue("2025-04-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#directorDateApproved"), "a book holds no approval date").toHaveValue("");
    await expect(page.locator("#associatedCompanies"), "the book leaves the number the person typed").toHaveValue("2");
    await expect(page.locator("#includeFixedAssetNote")).toBeChecked();
    await expect(page.locator("#fixedAssetNoteFields")).toBeVisible();
    await expect(page.locator("#workedTax")).toContainText("Box 440");
    await expect(page.locator("#workedTax")).toContainText("Box 155");
    await expect(page.locator("#workedTax")).toContainText("9198");
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);
  });

  test("a section a published video shows has a closed Watch this part that loads the player at its second", async ({ page }) => {
    await serveRealSite(page);
    const list = JSON.parse(fs.readFileSync(path.join(process.cwd(), "web/public/videos/publish.json"), "utf8"));
    for (const video of list.videos) delete video.sections;
    const typed = list.videos.find((video) => video.id === "file-company-tax-return-typed");
    typed.sections = { "section-allowances": 83 };
    await page.route("**/videos/publish.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(list) }),
    );
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();

    const panel = page.locator("#section-allowances > details.section-video");
    await expect(panel.locator("summary")).toHaveText("Watch this part");
    await expect(panel).not.toHaveAttribute("open", "");
    await expect(panel.locator("iframe")).toHaveCount(0);
    await expect(page.locator("#section-company > details.section-video")).toHaveCount(0);
    await panel.locator("summary").click();
    await expect(panel.locator("iframe")).toHaveAttribute("src", `https://www.youtube-nocookie.com/embed/${typed.videoId}?start=83`);
    await expect(panel.locator("a.section-video__link")).toHaveText("Watch from 1:23");
    await expect(panel.locator("a.section-video__link")).toHaveAttribute("href", `https://youtu.be/${typed.videoId}?t=83`);
  });

  test("a printed form leaves out the Watch this part panels", async ({ page }) => {
    await serveRealSite(page);
    const list = JSON.parse(fs.readFileSync(path.join(process.cwd(), "web/public/videos/publish.json"), "utf8"));
    list.videos.find((video) => video.id === "file-company-tax-return-typed").sections = { "section-allowances": 83 };
    await page.route("**/videos/publish.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(list) }),
    );
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    const panel = page.locator("#section-allowances > details.section-video");
    await expect(panel).toBeVisible();
    await panel.locator("summary").click();
    await page.emulateMedia({ media: "print" });
    await expect(panel).toBeHidden();
    await page.emulateMedia({ media: "screen" });
    await expect(panel).toBeVisible();
  });

  test("on a blank form the less used blocks are folded and say All 0, and income and reliefs opens with boxes 515 and 305", async ({
    page,
  }) => {
    await openForm(page);
    for (const id of ["foldAllowances", "foldAllowanceClass1", "foldTradingLosses", "foldOtherIncome", "foldOwnWorking"]) {
      await expect(page.locator(`#${id}`)).not.toHaveAttribute("open", "");
    }
    await expect(page.locator("#foldAllowances > summary")).toHaveText("Capital allowances, All 0");
    await expect(page.locator("#foldTradingLosses > summary")).toHaveText("Trading losses, All 0");
    await expect(page.locator("#annualInvestmentAllowance")).toBeHidden();
    await expect(page.locator("#incomeTaxDeducted")).toBeVisible();
    const order = await page.evaluate(() =>
      ["#incomeTaxDeducted", "#donationsPaidGroup", "#foldTradingLosses", "#foldOtherIncome"].map((selector) =>
        [...document.querySelectorAll("#section-reliefs *")].indexOf(document.querySelector(selector)),
      ),
    );
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((first, second) => first - second)).toEqual(order);
    await expect(page.locator("#taxAlreadyPaid")).toBeVisible();
  });

  test("a fold opens itself when a book fills a box inside it, and says how many it holds", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await expect(page.locator("#foldAllowances")).toHaveAttribute("open", "");
    await expect(page.locator("#foldAllowanceClass1")).toHaveAttribute("open", "");
    await expect(page.locator("#annualInvestmentAllowance")).toBeVisible();
    await expect(page.locator("#foldAllowances > summary .form-fold__count")).toHaveText(/^\d+ answered$/);
    await expect(page.locator("#foldOtherIncome")).not.toHaveAttribute("open", "");
  });

  test("a fold opens when a fill writes a box inside it, and a fold the reader closed stays closed across a later change", async ({
    page,
  }) => {
    await openForm(page);
    await expect(page.locator("#foldTradingLosses")).not.toHaveAttribute("open", "");
    // The book, iXBRL and receipt fills all write the form through applyFormEntries.
    await page.evaluate(async () => {
      const { applyFormEntries } = await import("/lib/ct600-fields.js");
      applyFormEntries([["lossesBroughtForward", "5000"]]);
    });
    await expect(page.locator("#foldTradingLosses")).toHaveAttribute("open", "");
    await expect(page.locator("#foldTradingLosses > summary")).toHaveText("Trading losses, 1 answered");
    await page.locator("#foldTradingLosses > summary").click();
    await expect(page.locator("#foldTradingLosses")).not.toHaveAttribute("open", "");
    await page.locator("#utr").fill("8596148860");
    await page.locator("#utr").blur();
    await expect(page.locator("#foldTradingLosses")).not.toHaveAttribute("open", "");
  });

  test("typing into a fold counts a figure written as 0 as no answer, and opens the fold on a real one", async ({ page }) => {
    await openForm(page);
    await openFoldsAround(page, "frankedInvestmentIncome");
    const summary = page.locator("#foldOtherIncome > summary");
    for (const zero of ["0.00", "£0", "0,000"]) {
      await page.locator("#frankedInvestmentIncome").fill(zero);
      await expect(summary).toHaveText("Other income, All 0");
    }
    await summary.click();
    await page.evaluate(() => {
      const box = document.getElementById("frankedInvestmentIncome");
      box.value = "1,000";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page.locator("#foldOtherIncome")).toHaveAttribute("open", "");
    await expect(summary).toHaveText("Other income, 1 answered");
  });

  test("a fold closed over a box that shows a problem opens again at the next change", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const own = (await workedBoxPounds(page, 440)) + 100;
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(own));
    await page.locator("#foldOwnWorking > summary").click();
    await expect(page.locator("#foldOwnWorking")).not.toHaveAttribute("open", "");
    await page.locator("#utr").fill("8596148861");
    await expect(page.locator("#ownCorporationTax-error")).toContainText("disagrees with your own working");
    await expect(page.locator("#foldOwnWorking")).toHaveAttribute("open", "");
  });

  test("keeps the scope closed as one plain fold line above the form, styled like the page's other disclosures", async ({ page }) => {
    await openForm(page);
    const scope = page.locator("#ct600Scope");
    await expect(scope).not.toHaveAttribute("open", "");
    await expect(scope.getByRole("heading", { name: "Submit files", exact: true })).toBeHidden();
    await page.screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/ct600-scope-closed.png") });
    const summaryStyle = (locator) =>
      locator.evaluate((summary) => {
        const style = getComputedStyle(summary);
        return { size: style.fontSize, weight: style.fontWeight, colour: style.color, padding: style.padding };
      });
    const video = page.locator("details.section-video > summary").first();
    await expect(video).toBeVisible();
    expect(await summaryStyle(scope.locator("> summary"))).toEqual(await summaryStyle(video));
    const box = await scope.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        height: element.getBoundingClientRect().height,
        summaryHeight: element.querySelector("summary").getBoundingClientRect().height,
        borders: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
        shadow: style.boxShadow,
        background: style.backgroundColor,
      };
    });
    expect(box.borders).toEqual(["0px", "0px", "0px", "0px"]);
    expect(box.shadow).toBe("none");
    expect(box.background).toBe("rgba(0, 0, 0, 0)");
    expect(box.height).toBe(box.summaryHeight);
    expect(box.height).toBeLessThan(40);
  });

  test("an allowance class's title is a heading inside its summary", async ({ page }) => {
    await openForm(page);
    await expect(page.locator("#foldAllowanceClass2 > summary h4")).toHaveText("Main pool");
  });

  test("a 12 month return shows when tax and the return fall due, in the worked tax and the review", async ({ page }) => {
    await reachReview(page);
    const due = page.locator("#singleReviewDue");
    await expect(due).toBeVisible();
    await expect(due).toHaveText("Tax is due on 1 January 2027. The return is due on 31 March 2027.");
    await due.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/ct600-review-due.png") });
    const dueStyle = await due.evaluate((element) => ({
      hint: element.classList.contains("hint"),
      weight: getComputedStyle(element).fontWeight,
    }));
    expect(dueStyle).toEqual({ hint: false, weight: "700" });
    const dueTop = await due.evaluate((element) => element.getBoundingClientRect().top);
    const answersTop = await page.locator("#reviewAnswers").evaluate((element) => element.getBoundingClientRect().top);
    expect(dueTop).toBeLessThan(answersTop);
    const taxDue = page.locator("#workedTaxRows .worked-tax__row", { hasText: "Tax due" });
    const returnDue = page.locator("#workedTaxRows .worked-tax__row", { hasText: "Return due" });
    await expect(taxDue.locator("dd").first()).toHaveText("1 January 2027");
    await expect(taxDue).toContainText("The day after nine months from the end of this accounting period");
    await expect(returnDue.locator("dd").first()).toHaveText("31 March 2027");
    await expect(returnDue).toContainText("12 months after the end of the accounting period");
  });

  test("a period ending on a day that is not a month end, and a short accounting period, show their own due dates", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    const taxDue = page.locator("#workedTaxRows .worked-tax__row", { hasText: "Tax due" }).locator("dd").first();
    const returnDue = page.locator("#workedTaxRows .worked-tax__row", { hasText: "Return due" }).locator("dd").first();

    await page.locator("#periodStart").fill("2024-07-01");
    await page.locator("#periodEnd").fill("2025-06-14");
    await expect(taxDue).toHaveText("15 March 2026");
    await expect(returnDue).toHaveText("14 June 2026");

    await page.locator("#periodStart").fill("2025-10-01");
    await page.locator("#periodEnd").fill("2026-02-28");
    await expect(taxDue).toHaveText("1 December 2026");
    await expect(returnDue).toHaveText("28 February 2027");
  });

  test("the worked tax shows boxes 155, 315, 440 and 600 and folds the other rows under How these are worked out", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    const boxes = await page.locator("#workedTaxRows .worked-tax__row dt").allTextContents();
    expect(boxes.map((text) => text.match(/^Box (\d+):/)?.[1]).filter(Boolean)).toEqual(["155", "315", "440", "600"]);
    const steps = page.locator("#workedTaxSteps details.worked-tax__steps");
    await expect(steps.locator("summary")).toHaveText("How these are worked out");
    await expect(steps).not.toHaveAttribute("open", "");
    await expect(steps.locator(".worked-tax__row", { hasText: "Box 345:" })).toBeHidden();
    await steps.locator("summary").click();
    await expect(steps.locator(".worked-tax__row", { hasText: "Box 345:" })).toBeVisible();
    await page.locator("#utr").fill("8596148860");
    await expect(page.locator("#workedTaxSteps details.worked-tax__steps")).toHaveAttribute("open", "");
  });

  test("the accounts lines of both years and the average number of employees start at 0", async ({ page }) => {
    await openForm(page);
    for (const id of ["currentTurnover", "priorTurnover", "currentFixedAssets", "currentCalledUpShareCapital", "averageEmployees"]) {
      await expect(page.locator(`#${id}`), id).toHaveValue("0");
    }
    await page.locator("#regimeMicro").check();
    await expect(page.locator("#microCurrentTurnover")).toHaveValue("0");
    await expect(page.locator("#directorsAdvanceMade")).toHaveValue("");
  });

  test("an advance fills the terms with a common arrangement until they are typed, and clears with every amount at 0", async ({ page }) => {
    await openForm(page);
    const terms = page.locator("#directorsAdvanceTerms");
    await openFoldsAround(page, "directorsAdvanceTerms");
    await expect(terms).toHaveValue("");
    await page.locator("#directorsAdvanceMade").fill("500");
    await expect(terms).toHaveValue("Interest free if repaid within 12 months of the year end; unsecured; repayable on demand.");
    await expect(page.locator("#directorsAdvanceTerms-hint").getByRole("link", { name: "Section 413" })).toHaveAttribute(
      "href",
      "https://www.legislation.gov.uk/ukpga/2006/46/section/413",
    );
    await page.locator("#directorsAdvanceMade").fill("0");
    await expect(terms).toHaveValue("");

    await page.locator("#directorsAdvanceMade").fill("500");
    await terms.fill("Interest at 2.25%; unsecured; repaid by 31 December");
    await page.locator("#directorsAdvanceMade").fill("0");
    await expect(terms).toHaveValue("Interest at 2.25%; unsecured; repaid by 31 December");
  });

  test("a worked box has no input and shows its rule", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    for (const box of [155, 315, 345, 430, 440, 525, 600]) {
      await expect(page.locator("#workedTax")).toContainText(`Box ${box}:`);
    }
    await expect(page.locator("#workedTax")).toContainText("Box 430 is box 345 plus box 395");
    await expect(page.locator("#box440")).toHaveCount(0);
    await expect(page.locator("#workedTax input")).toHaveCount(0);
  });

  async function fillALossPeriod(page) {
    await page.locator("#regimeSmall").check();
    const entries = {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentTurnover: "1000",
      currentCostOfSales: "100",
      currentAdministrativeExpenses: "51000",
      currentInterestReceivable: "0",
      currentTax: "0",
    };
    for (const [id, value] of Object.entries(entries)) {
      await page.locator(`#${id}`).fill(value);
      await page.locator(`#${id}`).blur();
    }
  }

  test("a trading loss is worked into box 780 and carried forward when no claim is made", async ({ page }) => {
    await openForm(page);
    await fillALossPeriod(page);
    await expect(page.locator("#workedTax")).toContainText("Box 780: Losses of trades carried on wholly or partly in the UK");
    await expect(page.locator("#workedTax")).toContainText("Box 780 is the computation's adjusted loss");
    await expect(page.locator("#workedCarriedForward")).toContainText("£50,100");
    await expect(page.locator("#workedCarryBack")).toHaveCount(0);
    await expect(page.locator("#workedTax")).not.toContainText("Box 155:");
  });

  test("a loss in a trade wholly outside the UK goes in box 790", async ({ page }) => {
    await openForm(page);
    await fillALossPeriod(page);
    await openFoldsAround(page, "lossOutsideUk");
    await page.locator("#lossOutsideUk").check();
    await expect(page.locator("#workedTax")).toContainText("Box 790:");
    await expect(page.locator("#workedTax")).not.toContainText("Box 780:");
  });

  for (const width of [1280, 390]) {
    test(`a carry-back claim shows the repayment and the loss left to carry forward at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openForm(page);
      await fillALossPeriod(page);
      await openFoldsAround(page, "lossCarriedBack");
      await page.locator("#lossCarriedBack").fill("30000");
      await openFoldsAround(page, "priorPeriodChargeableProfits");
      await page.locator("#priorPeriodChargeableProfits").fill("80000");
      await openFoldsAround(page, "priorPeriodChargeableProfits");
      await page.locator("#priorPeriodChargeableProfits").blur();
      await expect(page.locator("#workedCarryBack")).toContainText("Corporation Tax repayable on the carry-back claim");
      await expect(page.locator("#workedCarryBack")).toContainText("£7,950");
      await expect(page.locator("#workedCarryBack")).toContainText("2024-04-01 to 2025-03-31");
      await expect(page.locator("#workedCarriedForward")).toContainText("£20,100");
      expect(await pageScrollsSideways(page)).toBe(false);
      const cookieDecline = page.getByRole("button", { name: "Decline" });
      if (await cookieDecline.isVisible()) await cookieDecline.click();
      await page.locator("#workedTax").screenshot({ path: recordScreenshotPath("ct600-loss-carry-back", width) });
    });
  }

  test("a loss claim above the loss is refused beside its field", async ({ page }) => {
    await openForm(page);
    await fillALossPeriod(page);
    await page.locator("#utr").fill("8596148860");
    await page.locator("#declarantName").fill("Carol Smith");
    await openFoldsAround(page, "lossAgainstTotalProfits");
    await page.locator("#lossAgainstTotalProfits").fill("60000");
    await openFoldsAround(page, "lossAgainstTotalProfits");
    await page.locator("#lossAgainstTotalProfits").blur();
    await expect(page.locator("#lossAgainstTotalProfits-error")).toContainText("more than the trading loss of the period");
  });

  test("the donations field adds the donations back and claims them in box 305", async ({ page }) => {
    await openForm(page);
    await page.locator("#regimeSmall").check();
    const entries = {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentTurnover: "100000",
      currentCostOfSales: "10000",
      currentAdministrativeExpenses: "30000",
      currentInterestReceivable: "0",
      currentTax: "0",
      donations: "1000",
    };
    for (const [id, value] of Object.entries(entries)) {
      await page.locator(`#${id}`).fill(value);
      await page.locator(`#${id}`).blur();
    }
    await expect(page.locator("#workedTax")).toContainText("Box 305: Qualifying donations");
    await expect(page.locator("#workedTax")).toContainText("Box 155: Trading profits");
  });

  async function fillAProfitPeriod(page) {
    await page.locator("#regimeSmall").check();
    const entries = {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentTurnover: "100000",
      currentCostOfSales: "10000",
      currentAdministrativeExpenses: "30000",
      currentInterestReceivable: "0",
      currentTax: "0",
    };
    for (const [id, value] of Object.entries(entries)) {
      await page.locator(`#${id}`).fill(value);
      await page.locator(`#${id}`).blur();
    }
  }

  for (const width of [1280, 390]) {
    test(`full expensing is taken in its own boxes and comes off the trading profit, not the main pool figure at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openForm(page);
      await fillAProfitPeriod(page);
      await expect(page.locator("#workedTax")).toContainText("£60,000");
      await openFoldsAround(page, "fullExpensingAllowances");
      await page.locator("#fullExpensingAllowances").fill("20000");
      await openFoldsAround(page, "fullExpensingBalancingCharges");
      await page.locator("#fullExpensingBalancingCharges").fill("500");
      await openFoldsAround(page, "fullExpensingBalancingCharges");
      await page.locator("#fullExpensingBalancingCharges").blur();
      await expect(page.locator("#workedTax")).toContainText("Box 155: Trading profits");
      await expect(page.locator("#workedTax")).toContainText("£40,500");
      await expect(page.locator("#mainPoolAllowances")).toHaveValue("0");
      expect(await pageScrollsSideways(page)).toBe(false);
      const cookieDecline = page.getByRole("button", { name: "Decline" });
      if (await cookieDecline.isVisible()) await cookieDecline.click();
      await page.locator("#section-allowances").screenshot({ path: recordScreenshotPath("ct600-capital-allowance-classes", width) });
    });
  }

  test("the other capital allowance classes and the qualifying expenditure boxes are inputs, and the special rate allowance asks for box 773", async ({
    page,
  }) => {
    await openForm(page);
    await fillAProfitPeriod(page);
    await page.locator("#utr").fill("8596148860");
    await page.locator("#declarantName").fill("Carol Smith");
    for (const id of [
      "specialRateAllowances",
      "specialRateBalancingCharges",
      "specialRatePoolAllowances",
      "specialRatePoolAnnualInvestmentAllowance",
      "specialRatePoolBalancingCharges",
      "annualInvestmentAllowanceOutsideTrade",
      "firstYearAllowanceExpenditure",
      "otherMachineryAndPlantExpenditure",
    ]) {
      await openFoldsAround(page, id);
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
    await openFoldsAround(page, "specialRateAllowances");
    await page.locator("#specialRateAllowances").fill("3000");
    await openFoldsAround(page, "specialRateAllowanceExpenditure");
    await page.locator("#specialRateAllowanceExpenditure").focus();
    await openFoldsAround(page, "specialRateAllowanceExpenditure");
    await page.locator("#specialRateAllowanceExpenditure").blur();
    await expect(page.locator("#specialRateAllowanceExpenditure-error")).toContainText("box 773");
    await openFoldsAround(page, "specialRateAllowanceExpenditure");
    await page.locator("#specialRateAllowanceExpenditure").fill("6000");
    await openFoldsAround(page, "specialRateAllowanceExpenditure");
    await page.locator("#specialRateAllowanceExpenditure").blur();
    await expect(page.locator("#specialRateAllowanceExpenditure-error")).toHaveCount(0);
    await expect(page.locator("#workedTax")).toContainText("£57,000");
  });

  test("a micro-entity's book opens the micro accounts, and the preview sends the micro request", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    await page.locator("#booksImportFile").setInputFiles({
      name: "precision-code.diya-gl.zip",
      mimeType: "application/zip",
      buffer: await zippedPrecisionCodeBook(),
    });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
    await expect(page.locator("#regimeMicro")).toBeChecked();
    await expect(page.locator("#microCurrentTurnover")).toBeVisible();
    await expect(page.locator("#microCurrentTurnover")).toHaveValue("341700");
    await expect(page.locator("#microPriorFixedAssets")).toBeVisible();
    await expect(page.locator("#currentTurnover")).toBeHidden();
    await expect(page.locator("#principalActivity")).toBeHidden();
    await expect(page.locator("#statementSmallCompaniesRegime")).toBeHidden();
    await completeTheAnswersTheBookLeaves(page, { regime: "micro" });
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    expect(previewRequests).toHaveLength(1);
    const sent = previewRequests[0];
    expect(sent.smallCompany).toBeUndefined();
    expect(sent.statementsAccepted).toEqual({
      section477Exemption: true,
      membersNotRequiredAudit: true,
      directorsResponsibilities: true,
      microEntityProvisions: true,
    });
    expect(sent.balanceSheet.priorYear.fixedAssets).toBe(182902);
    expect(sent.profitAndLoss.currentYear).toMatchObject({ turnover: 341700, otherIncome: 275, tax: 31282 });
    await expect(page.locator("#review-row-accountsRegime")).toContainText("Micro-entity accounts (FRS 105)");
    await expect(page.locator("#review-row-microCurrentRawMaterials")).toContainText("Cost of raw materials and consumables, this year");
    await expect(page.locator("#review-row-statementMicroEntityProvisions")).toContainText("Yes");
  });

  test("micro-entity accounts ask for the note on advances to directors and the preview sends it", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    await dropBook(page, { regime: "micro" });
    for (const id of [
      "directorsAdvanceName",
      "directorsAdvanceTerms",
      "directorsAdvanceAtStart",
      "directorsAdvanceMade",
      "directorsAdvanceRepaid",
    ]) {
      await openFoldsAround(page, id);
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
    await expect(page.locator("#principalActivity")).toBeHidden();
    await expect(page.locator("#accountingPolicies")).toBeHidden();
    await completeTheAnswersTheBookLeaves(page, { regime: "micro" });
    const director = await page.locator("#directorName").inputValue();
    await page.locator("#directorsAdvanceName").fill(director);
    await page.locator("#directorsAdvanceTerms").fill("Interest free and repayable on demand");
    await page.locator("#directorsAdvanceAtStart").fill("0");
    await page.locator("#directorsAdvanceMade").fill("443");
    await page.locator("#directorsAdvanceRepaid").fill("0");
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    expect(previewRequests).toHaveLength(1);
    expect(previewRequests[0].directorsAdvances).toEqual([
      { name: director, terms: "Interest free and repayable on demand", balanceAtStart: 0, advanced: 443, repaid: 0, balanceAtEnd: 443 },
    ]);
    await expect(page.locator("#review-row-directorsAdvanceTerms")).toContainText("Interest free and repayable on demand");
  });

  function ixbrlAccountsFile(caseName, overrides = {}) {
    const cases = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/companies-house-test-service-cases.json"), "utf-8"),
    );
    const { name, type, govTestScenario, expectedOutcome, ...requestBody } = cases.find((testCase) => testCase.name === caseName);
    const errors = [];
    const accounts = extractAndValidateAccountsParameters(
      { body: JSON.stringify({ ...requestBody, companyNumber: "00000007", companyName: "Precision Code Ltd", ...overrides }) },
      errors,
    );
    expect(errors).toEqual([]);
    return { name: `${caseName}.xhtml`, mimeType: "application/xhtml+xml", buffer: Buffer.from(buildAccountsIxbrl(accounts)) };
  }

  test("a dropped small company iXBRL document fills the accounts section and the depreciation added back", async ({ page }) => {
    await openForm(page);
    await page.locator("#booksImportFile").setInputFiles(ixbrlAccountsFile("small-company-accounts-full"));
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
    await expect(page.locator("#regimeSmall")).toBeChecked();
    await expect(page.locator("#periodStart")).toHaveValue("2025-04-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(page.locator("#currentTurnover")).toHaveValue("8500");
    await expect(page.locator("#currentCashAtBank")).toHaveValue("5200");
    await expect(page.locator("#priorTurnover")).toHaveValue("7639");
    await expect(page.locator("#includeFixedAssetNote")).toBeChecked();
    await expect(page.locator("#depreciation")).toHaveValue("400");
    await expect(page.locator("#principalActivity")).toHaveValue("the retail of accounting software");
    await expect(page.locator("#directorName")).toHaveValue("Antony Christopher Cartwright");
  });

  test("a Company Tax Return filed for the company fills the accounts from its document and the return's answers from its boxes", async ({
    page,
  }) => {
    const ctName = "2026-10-24T11:30:00.000Z-ABCDEF0123456789.json";
    const submission = {
      requests: [],
      status: 200,
      body: {},
      receiptList: [
        {
          name: ctName,
          kind: "company-tax-return",
          companyNumber: "00000007",
          periodStart: "2025-04-01",
          periodEnd: "2026-03-31",
          timestamp: "2026-10-24T11:30:00.000Z",
        },
        {
          name: "2026-10-25T10:00:00.000Z-00001B.json",
          kind: "companies-house-accounts",
          companyNumber: "00000003",
          periodStart: "2025-04-01",
          periodEnd: "2026-03-31",
          timestamp: "2026-10-25T10:00:00.000Z",
        },
        { name: "2026-10-26T10:00:00.000Z-VAT1.json", kind: null, timestamp: "2026-10-26T10:00:00.000Z" },
      ],
      receiptsByName: {
        [ctName]: {
          kind: "company-tax-return",
          statusCode: "ACCEPT",
          correlationId: "ABCDEF0123456789",
          filed: {
            boxes: {
              2: "00000007",
              3: "8596148860",
              30: "2025-04-01",
              35: "2026-03-31",
              160: 1200,
              170: 350,
              975: "Antony Cartwright",
              440: 9198,
            },
            accountsIxbrl: ixbrlAccountsFile("small-company-accounts-full").buffer.toString("utf-8"),
          },
        },
      },
    };
    await openForm(page, [], submission);
    await expect(page.locator("#filedReceiptsSelect option")).toHaveText([
      "Company Tax Return, 1 April 2025 to 31 March 2026, filed 24 October 2026",
    ]);

    await page.locator("#filedReceiptsUse").click();

    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("your Company Tax Return for 1 April 2025 to 31 March 2026", { timeout: 60_000 });
    await expect(status).toContainText("The return's own answers as filed fill");
    await expect(page.locator("#periodStart")).toHaveValue("2025-04-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(page.locator("#currentTurnover")).toHaveValue("8500");
    await expect(page.locator("#currentCashAtBank")).toHaveValue("5200");
    await expect(page.locator("#utr")).toHaveValue("8596148860");
    await expect(page.locator("#lossesBroughtForward")).toHaveValue("1200");
    await expect(page.locator("#nonTradingLoanRelationshipCredits")).toHaveValue("350");
    await expect(page.locator("#declarantName")).toHaveValue("Antony Cartwright");
  });

  test("a company whose last return Submit filed starts this year's from it, with last year's accounts as the prior year", async ({
    page,
  }) => {
    // A loss pool larger than the profit leaves losses to carry forward and no tax to set income tax against.
    const values = { ...(await filledFormValues(page)), lossesBroughtForward: "1000000000", incomeTaxDeducted: "", taxAlreadyPaid: "0" };
    const ctName = "2026-10-24T11:30:00.000Z-ABCDEF0123456789.json";
    const submission = {
      requests: [],
      status: 200,
      body: {},
      receiptList: [
        {
          name: ctName,
          kind: "company-tax-return",
          companyNumber: "00000007",
          periodStart: "2025-04-01",
          periodEnd: "2026-03-31",
          timestamp: "2026-10-24T11:30:00.000Z",
        },
      ],
      receiptsByName: {
        [ctName]: {
          kind: "company-tax-return",
          statusCode: "ACCEPT",
          formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
          filed: {
            boxes: { 2: "00000007", 30: "2025-04-01", 35: "2026-03-31", 315: 41250, 326: 1, 975: values.declarantName, 985: "Director" },
            accountsIxbrl: ixbrlAccountsFile("small-company-accounts-full").buffer.toString("utf-8"),
          },
        },
      },
    };
    await openForm(page, [], submission);
    const panel = page.locator("#lastYearPanel");
    await expect(panel).toContainText("Submit filed this company's Company Tax Return for 1 April 2025 to 31 March 2026.");
    await page.waitForLoadState("networkidle");
    expect(submission.receiptListSearches).toEqual([
      "?receiptKind=company-tax-return,micro-entity-accounts,small-company-accounts,accounts",
    ]);

    await page.getByRole("button", { name: "Start from last year's return" }).click();

    await expect(page.locator("#lastYearStarted")).toContainText("Started from your Company Tax Return for 1 April 2025 to 31 March 2026", {
      timeout: 60_000,
    });
    await expect(page.locator("#lastYearStarted")).toContainText("Box 160 is the losses it carried forward.");
    await expect(page.locator("#lastYearStarted")).toContainText("Last year's accounts figures are those filed with that return.");
    await expect(page.locator("#periodStart")).toHaveValue("2026-04-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2027-03-31");
    await expect(page.locator("#priorPeriodChargeableProfits")).toHaveValue("41250");
    await expect(page.locator("#associatedCompanies")).toHaveValue("1");
    await expect(page.locator("#tradeName")).toHaveValue(values.tradeName);
    await expect(page.locator("#declarantName")).toHaveValue(values.declarantName);
    await expect(page.locator("#statementSection477Exemption")).toBeChecked();
    await expect(page.locator("#regimeSmall")).toBeChecked();
    await expect(page.locator("#priorTurnover")).toHaveValue("8500");
    await expect(page.locator("#priorCashAtBank")).toHaveValue("5200");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    const carried = Number(await page.locator("#lossesBroughtForward").inputValue());
    expect(carried).toBeGreaterThan(0);
    expect(carried).toBeLessThan(1000000000);
  });

  test("a return that kept no accounts takes last year's accounts from the register, and one that kept no answers leaves box 160", async ({
    page,
  }) => {
    const ctName = "2026-10-24T11:30:00.000Z-ABCDEF0123456789.json";
    const submission = {
      requests: [],
      status: 200,
      body: {},
      receiptList: [
        {
          name: ctName,
          kind: "company-tax-return",
          companyNumber: "00000007",
          periodStart: "2025-04-01",
          periodEnd: "2026-03-31",
          timestamp: "2026-10-24T11:30:00.000Z",
        },
      ],
      receiptsByName: {
        [ctName]: {
          kind: "company-tax-return",
          statusCode: "ACCEPT",
          filed: { boxes: { 2: "00000007", 30: "2025-04-01", 35: "2026-03-31", 326: 0 } },
        },
      },
    };
    await openForm(page, [], submission);
    await page.route("**/api/v1/companies-house/company/00000007/last-accounts", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          outcome: "mapped",
          set: { madeUpDate: "2026-03-31" },
          accounts: {
            regime: "micro",
            balanceSheet: { fixedAssets: 800, currentAssets: 6000, calledUpShareCapital: 100 },
            profitAndLoss: null,
          },
        }),
      }),
    );

    await page.getByRole("button", { name: "Start from last year's return" }).click();

    const started = page.locator("#lastYearStarted");
    await expect(started).toContainText("That return kept no answers to work its losses from, so box 160 is left for you.", {
      timeout: 60_000,
    });
    await expect(started).toContainText("Last year's accounts figures are the company's accounts on the Companies House register.");
    await expect(page.locator("#regimeMicro")).toBeChecked();
    await expect(page.locator("#microPriorFixedAssets")).toHaveValue("800");
    await expect(page.locator("#microPriorCurrentAssets")).toHaveValue("6000");
    await expect(page.locator("#periodEnd")).toHaveValue("2027-03-31");
  });

  test("a company with no return filed through Submit is offered no start from last year", async ({ page }) => {
    await openForm(page, [], { requests: [], status: 200, body: {}, receiptList: [] });
    await expect(page.locator("#lastYearPanel")).toBeHidden();
  });

  test("a dropped micro-entity iXBRL document opens the micro accounts with its balance sheets", async ({ page }) => {
    await openForm(page);
    await page.locator("#booksImportFile").setInputFiles(ixbrlAccountsFile("micro-entity-accounts"));
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
    await expect(page.locator("#regimeMicro")).toBeChecked();
    await expect(page.locator("#microCurrentFixedAssets")).toHaveValue("800");
    await expect(page.locator("#microPriorFixedAssets")).toHaveValue("0");
  });

  test("an iXBRL document for another company fills nothing", async ({ page }) => {
    await openForm(page);
    await page
      .locator("#booksImportFile")
      .setInputFiles(ixbrlAccountsFile("small-company-accounts-full", { companyNumber: OTHER_COMPANY_NUMBER }));
    await expect(page.locator("#booksImportStatus")).toContainText(OTHER_COMPANY_NUMBER, { timeout: 60_000 });
    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await expect(page.locator("#periodStart")).toHaveValue("");
  });

  test("an iXBRL document for another period than the form holds fills nothing", async ({ page }) => {
    await openForm(page);
    await page.locator("#periodStart").fill("2024-01-01");
    await page.locator("#periodEnd").fill("2024-12-31");
    await page.locator("#booksImportFile").setInputFiles(ixbrlAccountsFile("small-company-accounts-full"));
    await expect(page.locator("#booksImportStatus")).toContainText("end on 2026-03-31", { timeout: 60_000 });
    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await expect(page.locator("#periodEnd")).toHaveValue("2024-12-31");
  });

  test("the send-to question offers HMRC alone where the joint filing is not enabled", async ({ page }) => {
    await serveRealSite(page);
    const catalogue = fs
      .readFileSync(path.join(PUBLIC_ROOT, "submit.catalogue.toml"), "utf-8")
      .replace(/(id = "file-company-tax-return-with-accounts"[\s\S]*?environments = )\[[^\]]*\]/, '$1["prod"]');
    await page.route("**/submit.catalogue.toml", (route) => route.fulfill({ status: 200, contentType: "text/x-toml", body: catalogue }));
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#sendToHmrc")).toBeChecked();
    await expect(page.locator("#sendToBoth")).toBeHidden();
    await expect(page.locator("#sendToBoth")).toBeDisabled();
    await expect(page.locator("#sendTo-hint")).toHaveText("The accounts go to HMRC with the Company Tax Return.");
  });

  test("the send-to question offers both choices where the joint filing is enabled", async ({ page }) => {
    await openForm(page);
    await expect(page.locator("#sendToBoth")).toBeVisible();
    await expect(page.locator("#sendToBoth")).toBeEnabled();
    await expect(page.locator("#sendTo-hint")).toContainText("Companies House gets the accounts first");
  });

  test("the send-to question offers the full or filleted copy for a small company and the note for a micro-entity", async ({ page }) => {
    await openForm(page);
    await page.locator("#regimeSmall").check();
    await expect(page.locator("#sendToHmrc")).toBeChecked();
    await expect(page.locator("#companiesHouseCopyGroup")).toBeHidden();
    await expect(page.locator("#companiesHouseMicroNote")).toBeHidden();

    await page.locator("#sendToBoth").check();
    await expect(page.locator("#companiesHouseCopyGroup")).toBeVisible();
    await expect(page.locator("#copyFull")).toBeChecked();
    await page.locator("#copyFilleted").check();
    await expect(page.locator("#copyFilleted")).toBeChecked();
    await expect(page.locator("#copyFull")).not.toBeChecked();
    await expect(page.locator("#companiesHouseMicroNote")).toBeHidden();

    await page.locator("#regimeMicro").check();
    await expect(page.locator("#companiesHouseCopyGroup")).toBeHidden();
    await expect(page.locator("#companiesHouseMicroNote")).toBeVisible();
    await expect(page.locator("#companiesHouseMicroNote")).toContainText("The profit and loss account goes to HMRC only.");

    await page.locator("#sendToHmrc").check();
    await expect(page.locator("#companiesHouseMicroNote")).toBeHidden();
    await page.locator("#regimeSmall").check();
    await expect(page.locator("#companiesHouseCopyGroup")).toBeHidden();
  });

  test("switching the regime keeps each regime's figures", async ({ page }) => {
    await openForm(page);
    await page.locator("#regimeMicro").check();
    await page.locator("#microCurrentTurnover").fill("1000");
    await page.locator("#regimeSmall").check();
    await expect(page.locator("#currentTurnover")).toBeVisible();
    await expect(page.locator("#microCurrentTurnover")).toBeHidden();
    await page.locator("#regimeMicro").check();
    await expect(page.locator("#microCurrentTurnover")).toHaveValue("1000");
  });

  const CLIENT = {
    clientId: "client-1",
    displayName: "Precision Code Ltd",
    identifiers: { utr: "1234567890", companyNumber: "00000007" },
    archivedAt: null,
  };

  async function openPracticePage(page, { clients = [CLIENT], previewRequests = [], ...rest } = {}) {
    await serveRealSite(page, previewRequests, undefined, { clientsStatus: 200, clientsBody: { clients }, ...rest });
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
  }

  test("asks who the return is for only when the practice clients call answers 200", async ({ page }) => {
    await serveRealSite(page, [], undefined, { clientsStatus: 403, clientsBody: { message: "licence needed" } });
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#companyNumber")).toBeVisible();
    await expect(page.getByText("Who is this return for?")).toBeHidden();
  });

  test("lists my own company and each client that is not archived", async ({ page }) => {
    await openPracticePage(page, {
      clients: [CLIENT, { ...CLIENT, clientId: "client-2", displayName: "Archived Ltd", archivedAt: "2026-01-01" }],
    });
    await expect(page.getByText("Who is this return for?")).toBeVisible();
    await expect(page.locator("#clientChoiceOptions label")).toHaveText(["My own company", "Precision Code Ltd (00000007)"]);
  });

  test("a client fills the company number and the UTR and files as the agent", async ({ page }) => {
    const previewRequests = [];
    await openPracticePage(page, { previewRequests });
    await page.locator("#clientChoice-client-1").check();
    await expect(page.locator("#companyNumber")).toHaveValue("00000007");
    await expect(page.locator("#companyNumber")).toHaveJSProperty("readOnly", true);
    await expect(page.locator("#practiceNameGroup")).toBeVisible();
    await page.locator("#practiceName").fill(PRACTICE_NAME);
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#utr")).toHaveValue("1234567890");
    await expect(page.locator("#utr")).toHaveJSProperty("readOnly", true);
    await expect(page.locator("#declarantStatus")).toHaveValue("Agent");
    await expect(page.locator("#agentSection")).toBeVisible();
    await expect(page.locator("#sendToBoth")).toBeDisabled();
    await expect(page.locator("#gatewayWhose")).toContainText("practice's own agent");

    await dropBook(page);
    await page.locator("#directorDateApproved").fill("2026-09-15");
    for (const id of [
      "statementSection477Exemption",
      "statementMembersNotRequiredAudit",
      "statementDirectorsResponsibilities",
      "statementSmallCompaniesRegime",
      "goingConcernBasisYes",
      "declarationAccepted",
    ]) {
      await page.locator(`#${id}`).check();
    }
    await page.locator("#previewBtn").click();
    await expect(page.locator("#statusMessagesContainer")).toContainText(
      "that the practice keeps a copy of this return, and that the company's proper officer has confirmed in writing that the return is correct and complete",
    );
    expect(previewRequests).toHaveLength(0);
    await expect(page.locator('label[for="agentAuthorised"]')).toContainText(
      "The practice keeps a copy of this return, and the company's proper officer has confirmed in writing that the return is correct and complete.",
    );

    await page.locator("#agentAuthorised").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    expect(previewRequests).toHaveLength(1);
    expect(previewRequests[0]).toMatchObject({
      clientId: "client-1",
      agent: { practiceName: PRACTICE_NAME, authorisationConfirmed: true },
      declarant: { status: "Agent" },
    });
  });

  test("stops a client with no UTR and links to Practice clients", async ({ page }) => {
    await openPracticePage(page, { clients: [{ ...CLIENT, identifiers: { utr: null, companyNumber: "00000007" } }] });
    await page.locator("#clientChoice-client-1").check();
    await expect(page.locator("#clientStop")).toContainText("Add the company's UTR to Precision Code Ltd on Practice clients");
    await expect(page.locator("#clientStop a")).toHaveAttribute("href", "../practice.html");
    await expect(page.locator("#companyLookupBtn")).toBeDisabled();
  });

  test("a saved book of the client fills the form", async ({ page }) => {
    const requested = [];
    const zipBase64 = (await zippedPrecisionCodeBook()).toString("base64");
    await openPracticePage(page, {
      books: [{ bookId: "book-1", title: "Precision Code FY26", latestVersion: 2 }],
      zipBase64,
      requested,
    });
    await page.locator("#clientChoice-client-1").check();
    await page.locator("#practiceName").fill(PRACTICE_NAME);
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#savedBooksSelect option")).toHaveText(["Precision Code FY26 (version 2)"]);
    await page.locator("#savedBooksUse").click();
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
    expect(requested.some((entry) => entry.includes("clientId=client-1"))).toBe(true);
  });

  test("a saved sample DIYA-GL book of the client is refused outside synthetic mode and fills in it", async ({ browser }) => {
    const rateData = await loadTaxDataForBook(sampleBook("marlow-joinery", "2027-03-31").book);
    const { book, lines } = sampleBook("marlow-joinery", "2027-03-31", rateData);
    const zip = new JSZip();
    zip.file("book.toml", canonicalBookToml(stampV5(book)));
    zip.file("lines.jsonl", canonicalLinesJsonl(lines, stampV5(book)));
    const zipBase64 = (await zip.generateAsync({ type: "nodebuffer" })).toString("base64");
    for (const synthetic of [false, true]) {
      const page = await browser.newPage();
      await openPracticePage(page, {
        books: [{ bookId: "book-1", title: "Marlow Joinery sample", latestVersion: 1 }],
        zipBase64,
        synthetic,
      });
      await page.locator("#clientChoice-client-1").check();
      await page.locator("#practiceName").fill(PRACTICE_NAME);
      await page.locator("#companyLookupBtn").click();
      await expect(page.locator("#formView")).toBeVisible();
      await page.locator("#savedBooksUse").click();
      if (synthetic) {
        await page.locator("#bookCompanyYes").click({ timeout: 60_000 });
        await expect(page.locator("#booksImportStatus")).toContainText("from book-1.zip for the period 1 April 2026 to 31 March 2027.", {
          timeout: 60_000,
        });
      } else {
        await expect(page.locator("#booksImportStatus")).toHaveText(
          "The figures from book-1.zip come from a sample DIYA-GL book, so they are not filled: a sample book files only in a test " +
            "account's synthetic mode. Nothing filled.",
        );
        await expect(page.locator("#periodEnd")).toHaveValue("");
      }
      await page.close();
    }
  });
});
