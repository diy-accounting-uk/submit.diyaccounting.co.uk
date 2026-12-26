// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-companies-house-accounts-steps.js
// Steps for the micro-entity and small company accounts filing journeys. No Companies House OAuth token round trip:
// the filing goes through the XML Gateway with the operator's presenter credentials, so this
// steps file only needs the Cognito sign-in already covered by behaviour-login-steps.js.

import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { expect, test } from "@playwright/test";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "@app/functions/companies-house/companiesHouseAccountsPost.js";
import { loggedClick, loggedFill, timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { askCompaniesHouseAgainWhilePending } from "../helpers/companiesHouseAskAgain.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-companies-house-accounts-steps";

export async function goToFileMicroEntityAccounts(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "File Micro-entity Accounts (Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company lookup form`, async () => {
    await page.waitForTimeout(500);
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting File Micro-entity Accounts", {
      screenshotPath,
      timeout: 60000,
    });
    await expect(page.locator("#companyForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-form.png`, readerView: true });
  });
}

export async function enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user enters company number ${companyNumber} and looks it up`, async () => {
    await loggedFill(page, "#companyNumber", companyNumber, "Company number", { screenshotPath });
    await loggedClick(page, "#companyLookupBtn", "Looking up the company", { screenshotPath });
    await expect(page.locator("#formView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-looked-up.png`, readerView: true });
  });
}

export async function verifyCompanyLookedUp(page, expectedName, expectedNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees ${expectedName} (${expectedNumber}) as the company being filed for`, async () => {
    await expect(page.locator("#formCompanyName")).toContainText(expectedName);
    await expect(page.locator("#formCompanyNumber")).toContainText(expectedNumber);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-confirmed.png`, readerView: true });
  });
}

async function fillYear(page, prefix, year) {
  await loggedFill(page, `#${prefix}FixedAssets`, String(year.fixedAssets), `${prefix} fixed assets`);
  await loggedFill(page, `#${prefix}CurrentAssets`, String(year.currentAssets), `${prefix} current assets`);
  await loggedFill(page, `#${prefix}CreditorsWithinOneYear`, String(year.creditorsWithinOneYear), `${prefix} creditors within one year`);
  await loggedFill(page, `#${prefix}CreditorsAfterOneYear`, String(year.creditorsAfterOneYear), `${prefix} creditors after one year`);
  if (year.provisionsForLiabilities !== undefined) {
    await loggedFill(
      page,
      `#${prefix}ProvisionsForLiabilities`,
      String(year.provisionsForLiabilities),
      `${prefix} provisions for liabilities`,
    );
  }
  await loggedFill(page, `#${prefix}CalledUpShareCapital`, String(year.calledUpShareCapital), `${prefix} called up share capital`);
  await loggedFill(page, `#${prefix}ProfitAndLossAccount`, String(year.profitAndLossAccount), `${prefix} profit and loss account`);
  await loggedFill(page, `#${prefix}CapitalAndReserves`, String(year.capitalAndReserves), `${prefix} capital and reserves`);
}

export async function fillInAccountsForm(page, accounts, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the period, balance sheet, employees and director", async () => {
    await loggedFill(page, "#periodStart", accounts.periodStart, "Period start");
    await loggedFill(page, "#periodEnd", accounts.periodEnd, "Period end");
    await fillYear(page, "current", accounts.balanceSheet.currentYear);
    await fillYear(page, "prior", accounts.balanceSheet.priorYear);
    await loggedFill(page, "#averageEmployees", String(accounts.averageEmployees), "Average employees");
    await loggedFill(page, "#directorName", accounts.director.name, "Director name");
    await loggedFill(page, "#directorDateApproved", accounts.director.dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementMicroEntityProvisions");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accounts-form-filled.png`, readerView: true });
  });
}

export async function previewAccounts(page, screenshotPath = defaultScreenshotPath, { lines = [] } = {}) {
  await test.step("The user previews the accounts", async () => {
    await loggedClick(page, "#previewBtn", "Previewing the accounts", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 15000 });
    const preview = await page.locator("#previewIxbrl").textContent();
    expect(preview).toContain("<?xml");
    const rendered = page.frameLocator("#previewRendered");
    await expect(rendered.locator("h2", { hasText: "Balance sheet" })).toBeVisible({ timeout: 15000 });
    const renderedText = await rendered.locator("body").innerText();
    expect(renderedText).toContain("Shareholders' funds");
    for (const line of lines) expect(renderedText).toContain(line);
    expect(renderedText).not.toMatch(/xbrli|iso4217|\b(core|bus|direp):|\d{4}-\d{2}-\d{2}/);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-preview.png`, readerView: true });
  });
}

export async function setGovTestScenario(page, scenario, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sets the Gov-Test-Scenario header to ${scenario}`, async () => {
    await page.evaluate(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      window.dispatchEvent(new Event("developer-mode-changed"));
    });
    await loggedFill(page, "#govTestScenario", scenario, "Gov-Test-Scenario", { screenshotPath });
  });
}

export async function enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters the company authentication code and submits the filing", async () => {
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await expect(page.locator("#submissionCost")).toContainText("This submission costs 1 token.", { timeout: 15000 });
    await expect(page.locator("#submitFilingBtn")).toBeEnabled();
    await loggedClick(page, "#submitFilingBtn", "Submitting the accounts filing", { screenshotPath });
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submitted.png`, readerView: true });
  });
}

// Companies House's own XML gateway, in test mode or live, answers a new filing PENDING for as long
// as it takes to check it; the simulator accepts at once.
export function filesThroughRealCompaniesHouseGateway() {
  return /companieshouse\.gov\.uk/.test(process.env.COMPANIES_HOUSE_XMLGW_URI || "");
}

// The page polls the gateway's PollInterval at most eight times before it says the filing is still
// being checked, so a real gateway gets the time those polls take.
const REAL_GATEWAY_OUTCOME_TIMEOUT_MS = 300_000;
const FILING_ACCEPTED = /\b(?:Status:|was) accepted\b|\bCompanies House accepted the (?:accounts|confirmation statement)\b/;

export async function verifyFilingAccepted(page, screenshotPath = defaultScreenshotPath) {
  if (!filesThroughRealCompaniesHouseGateway()) {
    await test.step("The user sees the filing accepted", async () => {
      const accepted = page.locator("#filingResult", { hasText: FILING_ACCEPTED });
      await askCompaniesHouseAgainWhilePending(page, accepted, "#checkAgainBtn", 30000);
      await expect(page.locator("#filingResult")).toContainText(FILING_ACCEPTED, {
        timeout: 30000,
      });
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accepted.png`, readerView: true });
    });
    return;
  }
  await test.step("The user sees the filing accepted, or still being checked under its submission number", async () => {
    // A regular expression, because hasText with a string ignores case and the pending note's own
    // words ("Once Companies House accepts the filing") would match a looser text.
    const accepted = page.locator("#filingResult", { hasText: FILING_ACCEPTED });
    const pending = page.locator("#checkAgainBtn");
    await expect(accepted.or(pending).first()).toBeVisible({ timeout: REAL_GATEWAY_OUTCOME_TIMEOUT_MS });
    // allocateSubmissionNumber writes a base-36 counter, zero-padded to six digits and capital
    // letters (00006W). The outcome line names it, or the header of the copy that follows an accepted
    // confirmation statement. Its zero padding gives it a digit, which keeps the capitalised words of
    // the outcome from matching.
    const submissionNumber = /\b(?=[A-Z]*\d)[0-9A-Z]{6}\b/;
    await expect(
      page.locator("#filingResult, #filingRecord .customer-copy-submission").filter({ hasText: submissionNumber }).first(),
    ).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-outcome.png`, readerView: true });
  });
}

export async function openFilingCustomerCopy(page, screenshotPath = defaultScreenshotPath) {
  // A filing Companies House is still checking has no receipt yet: the page offers Check again in
  // place of the copy link.
  if (filesThroughRealCompaniesHouseGateway() && (await page.locator("#checkAgainBtn").isVisible())) {
    await test.step("The user sees no copy yet for a filing Companies House is still checking", async () => {
      await expect(page.locator("#filingCopyLink")).toBeHidden();
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-still-checking.png`, readerView: true });
    });
    return;
  }
  await test.step("The user opens the customer copy of the filing and sees the accounts as filed with the receipt", async () => {
    await loggedClick(page, "#filingCopyLink", "Opening the customer copy of the filing", { screenshotPath });
    const copy = page.locator(".customer-copy");
    await expect(copy).toBeVisible({ timeout: 30000 });
    await expect(copy.locator(".customer-copy-status")).toHaveText("Accepted by Companies House");
    await expect(page.frameLocator("iframe.filed-document").locator("body")).toContainText("Balance sheet", { timeout: 30000 });
    await expect(copy.locator(".customer-copy-links a")).toHaveCount(3);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-customer-copy.png`, fullPage: true, readerView: true });
  });
}

export async function verifyFilingRejected(page, expectedRejectCode, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees the filing rejected with reject code ${expectedRejectCode}`, async () => {
    await expect(page.locator("#filingResult")).toContainText(/\b(?:Status:|was) rejected\b/, { timeout: 30000 });
    await expect(page.locator("#rejections")).toContainText(expectedRejectCode);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-rejected.png`, readerView: true });
  });
}

export async function goToFileSmallCompanyAccounts(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "File Small Company Accounts (Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company lookup form`, async () => {
    await page.waitForTimeout(500);
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting File Small Company Accounts", {
      screenshotPath,
      timeout: 60000,
    });
    await expect(page.locator("#companyForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-company-form.png`, readerView: true });
  });
}

const SMALL_COMPANY_INPUT_FIELDS = {
  profitAndLoss: {
    1: ["turnover", "costOfSales", "administrativeExpenses", "interestReceivable", "tax"],
    2: [
      "turnover",
      "changeInStocks",
      "ownWorkCapitalised",
      "otherOperatingIncome",
      "rawMaterialsConsumables",
      "otherExternalCharges",
      "staffCosts",
      "depreciation",
      "otherOperatingExpenses",
      "interestReceivable",
      "interestPayable",
      "tax",
    ],
  },
  balanceSheet: [
    "fixedAssets",
    "stocks",
    "debtors",
    "cashAtBank",
    "tradeCreditors",
    "corporationTax",
    "otherCreditors",
    "creditorsAfterOneYear",
    "calledUpShareCapital",
    "profitAndLossAccount",
  ],
};

function upperFirst(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function fillSmallCompanyYear(page, prefix, year, profitAndLossFormat) {
  for (const field of SMALL_COMPANY_INPUT_FIELDS.profitAndLoss[profitAndLossFormat]) {
    await loggedFill(page, `#${prefix}${upperFirst(field)}`, String(year.profitAndLoss[field]), `${prefix} ${field}`);
  }
  for (const field of SMALL_COMPANY_INPUT_FIELDS.balanceSheet) {
    await loggedFill(page, `#${prefix}${upperFirst(field)}`, String(year.balanceSheet[field]), `${prefix} ${field}`);
  }
}

export async function fillInSmallCompanyAccountsForm(
  page,
  accounts,
  { filleted = false, profitAndLossFormat = 1 } = {},
  screenshotPath = defaultScreenshotPath,
) {
  await test.step(`The user fills in the small company accounts (${filleted ? "filleted" : "full"} copy, profit and loss Format ${profitAndLossFormat})`, async () => {
    await loggedFill(page, "#periodStart", accounts.periodStart, "Period start");
    await loggedFill(page, "#periodEnd", accounts.periodEnd, "Period end");
    if (filleted) await page.check("#copyFilleted");
    if (profitAndLossFormat === 2) await page.check("#profitAndLossFormat2");
    await fillSmallCompanyYear(page, "current", accounts.currentYear, profitAndLossFormat);
    if (accounts.priorYear) {
      await page.check("#includeComparatives");
      await fillSmallCompanyYear(page, "prior", accounts.priorYear, profitAndLossFormat);
    }
    await loggedFill(page, "#principalActivity", accounts.principalActivity, "Principal activity");
    await loggedFill(page, "#accountingPolicies", accounts.accountingPolicies, "Accounting policies");
    await loggedFill(page, "#averageEmployees", String(accounts.averageEmployees), "Average employees");
    await loggedFill(page, "#directors", accounts.directors.join("\n"), "Directors");
    await loggedFill(page, "#directorName", accounts.directors[0], "Director name");
    await loggedFill(page, "#directorDateApproved", accounts.dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementSmallCompaniesRegime");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-accounts-form-filled.png`, readerView: true });
  });
}

export async function showPreviewPage(page, heading, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user scrolls the preview to the ${heading} page`, async () => {
    const title = page.frameLocator("#previewRendered").locator("h2", { hasText: heading });
    await title.scrollIntoViewIfNeeded();
    await expect(title).toBeVisible();
    await takeScreenshot(page, {
      path: `${screenshotPath}/${timestamp()}-02-preview-${heading.toLowerCase().replaceAll(" ", "-")}.png`,
      readerView: true,
    });
  });
}

export async function verifyPreviewContains(
  page,
  { source = [], rendered = [], notRendered = [], notInSource = [] },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user sees the preview carry the expected accounts content", async () => {
    const preview = await page.locator("#previewIxbrl").textContent();
    for (const text of source) expect(preview).toContain(text);
    for (const text of notInSource) expect(preview).not.toContain(text);
    const renderedText = await page.frameLocator("#previewRendered").locator("body").innerText();
    for (const text of rendered) expect(renderedText).toContain(text);
    for (const text of notRendered) expect(renderedText).not.toContain(text);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-preview-checked.png`, readerView: true });
  });
}

const bookFixturesDirectory = path.resolve(process.cwd(), "fixtures/diya-gl");

/**
 * Zip a fixture book (book.toml and lines.jsonl) for the "Fill from your records" card, with the
 * company number the sandbox looks up in place of the fixture's own, and return the file's path.
 * peopleNamed maps a name the fixture gives a director or member to the name the zipped book gives
 * them instead.
 */
function fixtureBookToml(fixtureName, companyNumber, peopleNamed) {
  let bookToml = fs
    .readFileSync(path.join(bookFixturesDirectory, fixtureName, "book.toml"), "utf8")
    .replace(/("diya-gl:companyNumber" = ")\d+(")/, `$1${companyNumber}$2`);
  for (const [fixturePerson, name] of Object.entries(peopleNamed)) bookToml = bookToml.replaceAll(`"${fixturePerson}"`, `"${name}"`);
  return bookToml;
}

async function writeBookZip(bookToml, linesJsonl, outputDirectory, fileName) {
  const zip = new JSZip();
  zip.file("book.toml", bookToml);
  zip.file("lines.jsonl", linesJsonl);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const zipFile = path.join(outputDirectory, fileName);
  fs.writeFileSync(zipFile, await zip.generateAsync({ type: "nodebuffer" }));
  return zipFile;
}

export async function writeFixtureBookZip(fixtureName, companyNumber, outputDirectory, peopleNamed = {}) {
  const linesJsonl = fs.readFileSync(path.join(bookFixturesDirectory, fixtureName, "lines.jsonl"));
  return writeBookZip(fixtureBookToml(fixtureName, companyNumber, peopleNamed), linesJsonl, outputDirectory, `${fixtureName}.diya-gl.zip`);
}

/**
 * Roll one of the fixture books forward a year with the engine's roll_forward, as the DIYA-GL app and
 * the hosted connector do, and write the next year's book as a zip for the accounts form.
 */
export async function writeRolledFixtureBookZip(fixtureName, companyNumber, outputDirectory, peopleNamed = {}) {
  const linesRaw = fs.readFileSync(path.join(bookFixturesDirectory, fixtureName, "lines.jsonl"), "utf8");
  const lastYear = parseDiyaGlData(fixtureBookToml(fixtureName, companyNumber, peopleNamed), linesRaw);
  const rolled = await DIYA_GL_TOOLS.roll_forward.handler({ book: null, lines: null }, lastYear);
  const failed = rolled.rollChecks.filter((check) => check.result !== "pass");
  if (failed.length > 0) throw new Error(`Rolling ${fixtureName} forward failed its checks: ${JSON.stringify(failed)}`);
  return writeBookZip(
    canonicalBookToml(rolled.book),
    canonicalLinesJsonl(rolled.lines, rolled.book),
    outputDirectory,
    `${fixtureName}-rolled.diya-gl.zip`,
  );
}

/**
 * Build an iXBRL accounts document from one of the Companies House test service accounts cases, for the
 * company the sandbox looks up in place of the case's own, and return the file's path.
 */
export function writeBuiltIxbrlFile(caseName, company, outputDirectory) {
  const casesFile = path.join(process.cwd(), "scripts", "fixtures", "companies-house-test-service-cases.json");
  const { name, type, govTestScenario, expectedOutcome, ...requestBody } = JSON.parse(fs.readFileSync(casesFile, "utf8")).find(
    (testCase) => testCase.name === caseName,
  );
  const errors = [];
  const accounts = extractAndValidateAccountsParameters(
    { body: JSON.stringify({ ...requestBody, companyNumber: company.companyNumber, companyName: company.companyName }) },
    errors,
  );
  if (errors.length > 0) throw new Error(`The ${caseName} case is not a valid accounts request: ${errors.join("; ")}`);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const file = path.join(outputDirectory, `${caseName}.xhtml`);
  fs.writeFileSync(file, buildAccountsIxbrl(accounts));
  return file;
}

/**
 * Drop a book on the accounts form's "Fill from your records" card and check the fields it fills.
 * expectedFields maps an input id to the value the book supplies.
 */
export async function fillAccountsFormFromBook(page, bookZipFile, expectedStatus, expectedFields, screenshotPath = defaultScreenshotPath) {
  await test.step("The user drops a DIYA-GL book on Fill from your records and the accounts form fills", async () => {
    await expect(page.locator("#booksImportDrop")).toBeVisible();
    await page.locator("#booksImportFile").setInputFiles(bookZipFile);
    await expect(page.locator("#booksImportStatus")).toContainText(expectedStatus, { timeout: 60_000 });
    for (const [id, value] of Object.entries(expectedFields)) {
      await expect(page.locator(`#${id}`)).toHaveValue(value);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accounts-form-filled-from-book.png`, readerView: true });
  });
}

/**
 * The answers a book leaves to the user on the micro-entity form: the date the director approved
 * the accounts and the four statements.
 */
export async function completeMicroEntityAnswersTheBookLeaves(page, dateApproved, screenshotPath = defaultScreenshotPath) {
  await test.step("The user adds the approval date and the statements the book does not hold", async () => {
    await loggedFill(page, "#directorDateApproved", dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementMicroEntityProvisions");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accounts-form-completed.png`, readerView: true });
  });
}

/**
 * The answers a book leaves to the user on the small company form: the principal activity, the
 * accounting policies, the date approved and the statements.
 */
export async function completeSmallCompanyAnswersTheBookLeaves(page, answers, screenshotPath = defaultScreenshotPath) {
  await test.step("The user adds the activity, the policies, the approval date and the statements the book does not hold", async () => {
    await loggedFill(page, "#principalActivity", answers.principalActivity, "Principal activity");
    await loggedFill(page, "#accountingPolicies", answers.accountingPolicies, "Accounting policies");
    await loggedFill(page, "#directorDateApproved", answers.dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementSmallCompaniesRegime");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-accounts-form-completed.png`, readerView: true });
  });
}

export async function fillInDormantAnswers(page, { tradingStatus, shareClass, nominalValue }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user says the company was dormant and gives its trading history and shares", async () => {
    await page.check("#dormant");
    await expect(page.locator("#dormantFields")).toBeVisible();
    await page.selectOption("#dormantTradingStatus", tradingStatus);
    await page.selectOption("#shareClass", shareClass);
    await loggedFill(page, "#nominalValue", nominalValue, "Nominal value");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-dormant-answers.png`, readerView: true });
  });
}

// Opens the amend form from the customer copy of an accepted filing; answers the amend address so a
// journey can open it again.
export async function amendFiledAccountsFromCopy(page, screenshotPath = defaultScreenshotPath) {
  return test.step("The user chooses Amend on the customer copy and sees the form filled from the accounts filed", async () => {
    const amendLink = page.locator("#amendFilingLink");
    await expect(amendLink).toBeVisible({ timeout: 30000 });
    const amendHref = new URL(await amendLink.getAttribute("href"), page.url()).href;
    await loggedClick(page, "#amendFilingLink", "Amending the accounts", { screenshotPath });
    await expect(page.locator("#revisionBanner")).toContainText("You are revising the accounts filed at Companies House", {
      timeout: 30000,
    });
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).not.toHaveValue("");
    await expect(page.locator("#periodEnd")).not.toHaveValue("");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-amend-form.png`, readerView: true });
    return amendHref;
  });
}

// The customer has no receipt for the accounts they revise: they tick the choice to replace accounts
// already filed, look the company up, and choose the latest set Companies House holds.
export async function reviseAccountsChosenFromTheRegister(page, companyNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user chooses to replace accounts already filed for ${companyNumber} and picks the latest set on the register`, async () => {
    await expect(page.locator("#replacesFiledGroup")).toBeVisible({ timeout: 15000 });
    await loggedFill(page, "#companyNumber", companyNumber, "Company number", { screenshotPath });
    await page.check("#replacesFiledAccounts");
    await loggedClick(page, "#companyLookupBtn", "Looking up the company and its accounts on the register", { screenshotPath });
    await expect(page.locator("#registerView")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#registerSets tbody tr").first()).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-register-sets.png`, readerView: true });
    await loggedClick(page, "#chooseRegisterSet0", "Revising the latest accounts on the register", { screenshotPath });
    await expect(page.locator("#revisionBanner")).toContainText("You are revising the accounts filed at Companies House", {
      timeout: 30000,
    });
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).not.toHaveValue("");
    await expect(page.locator("#periodEnd")).not.toHaveValue("");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-register-revision-form.png`, readerView: true });
  });
}

export async function openAmendFormAgain(page, amendHref, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the amend form for the same accounts again, with no test scenario", async () => {
    await page.evaluate(() => sessionStorage.removeItem("showDeveloperOptions"));
    await page.goto(amendHref);
    await expect(page.locator("#revisionSection")).toBeVisible({ timeout: 30000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-amend-form-again.png`, readerView: true });
  });
}

export async function describeTheRevision(
  page,
  { averageEmployees, nonCompliance, amendments, dateApproved },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user corrects the figure, states what was wrong and what the revision changes, and approves it", async () => {
    await loggedFill(page, "#averageEmployees", String(averageEmployees), "Average employees");
    await loggedFill(page, "#revisionNonCompliance", nonCompliance, "What was wrong with the original accounts");
    await loggedFill(page, "#revisionAmendments", amendments, "What the revised accounts change");
    await loggedFill(page, "#directorDateApproved", dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementMicroEntityProvisions");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revision-described.png`, readerView: true });
  });
}

export async function verifyRevisionPreview(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user previews the revised accounts and sees the revision statement", async () => {
    await loggedClick(page, "#previewBtn", "Previewing the revised accounts", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 15000 });
    await expect(page.frameLocator("#previewRendered").locator("body")).toContainText("These are revised accounts", { timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revision-preview.png`, readerView: true });
  });
}

export async function verifyRevisionAccepted(page, screenshotPath = defaultScreenshotPath) {
  if (filesThroughRealCompaniesHouseGateway()) {
    await verifyFilingAccepted(page, screenshotPath);
    return;
  }
  await test.step("The user sees the revised accounts accepted", async () => {
    const accepted = page.locator("#filingResult", { hasText: "Companies House accepted the revised accounts." });
    await askCompaniesHouseAgainWhilePending(page, accepted, "#checkAgainBtn", 30000);
    await expect(page.locator("#filingResult")).toContainText("Companies House accepted the revised accounts.", { timeout: 30000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revision-accepted.png`, readerView: true });
  });
}

export async function verifyRevisionRejected(page, expectedRejectCode, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees the revised accounts rejected with reject code ${expectedRejectCode}`, async () => {
    await expect(page.locator("#filingResult")).toContainText("Companies House rejected the revised accounts.", { timeout: 30000 });
    await expect(page.locator("#rejections")).toContainText(expectedRejectCode);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revision-rejected.png`, readerView: true });
  });
}

// The copy of the revised accounts holds the revision statement, and the receipts list names the
// filing as revised accounts. A real gateway that is still checking the filing has no receipt yet.
export async function verifyRevisedAccountsOnRecord(page, screenshotPath = defaultScreenshotPath) {
  if (filesThroughRealCompaniesHouseGateway() && (await page.locator("#checkAgainBtn").isVisible())) {
    await test.step("The user sees no copy yet for revised accounts Companies House is still checking", async () => {
      await expect(page.locator("#filingCopyLink")).toBeHidden();
    });
    return;
  }
  await test.step("The user opens the copy of the revised accounts and finds them listed as revised accounts", async () => {
    await loggedClick(page, "#filingCopyLink", "Opening the copy of the revised accounts", { screenshotPath });
    const copy = page.locator(".customer-copy");
    await expect(copy.locator(".customer-copy-title")).toHaveText("Your copy of the revised accounts filed at Companies House", {
      timeout: 30000,
    });
    await expect(page.frameLocator("iframe.filed-document").locator("body")).toContainText("These are revised accounts", {
      timeout: 30000,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revised-copy.png`, fullPage: true, readerView: true });
    await page.goto(new URL("../hmrc/receipt/receipts.html", page.url()).href);
    await expect(page.locator(".receipt-kind", { hasText: "Revised accounts" }).first()).toBeVisible({ timeout: 30000 });
    const accountsRows = page.locator("tr:not(.filing-in-progress)", { has: page.locator(".receipt-kind", { hasText: /accounts/i }) });
    for (const periodCell of await accountsRows.locator("td.period-column").all()) {
      await expect(periodCell).toHaveText(/\d{4}/);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-receipts-revised.png`, fullPage: true, readerView: true });
  });
}

// The small company revision: the texts and the approval date, the answers the filed document does
// not hold (the accounting policies, and for a filleted copy the profit and loss account), and the statements.
export async function describeTheSmallCompanyRevision(
  page,
  { revision, accounts, filleted = false },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step(`The user corrects the ${filleted ? "filleted" : "full"} small company accounts and states the revision`, async () => {
    await expect(page.locator(filleted ? "#revisionCopyFilleted" : "#revisionCopyFull")).toBeVisible();
    if (filleted) {
      for (const field of SMALL_COMPANY_INPUT_FIELDS.profitAndLoss[1]) {
        await loggedFill(page, `#current${upperFirst(field)}`, String(accounts.currentYear.profitAndLoss[field]), `current ${field}`);
      }
    }
    await loggedFill(page, "#averageEmployees", String(revision.averageEmployees), "Average employees");
    await loggedFill(page, "#accountingPolicies", accounts.accountingPolicies, "Accounting policies");
    await loggedFill(page, "#revisionNonCompliance", revision.nonCompliance, "What was wrong with the original accounts");
    await loggedFill(page, "#revisionAmendments", revision.amendments, "What the revised accounts change");
    await loggedFill(page, "#directorDateApproved", revision.dateApproved, "Date approved");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#statementSmallCompaniesRegime");
    await page.check("#goingConcernBasisYes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-small-revision-described.png`, readerView: true });
  });
}

// A corrected book dropped on the amend form replaces the figures and leaves the revision in place.
export async function downloadTheBookAndChangeOneLine(page, directory, screenshotPath = defaultScreenshotPath) {
  return test.step("The user downloads the accounts being amended as a DIYA-GL book and raises the year's sales by 500", async () => {
    await expect(page.locator("#revisionDownloadBook")).toBeVisible({ timeout: 60_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-revision-downloads.png`, readerView: true });
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#revisionDownloadBook")]);
    const book = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    const sales = book.lines.find((line) => line.accountMainID === "sales-product-a");
    expect(sales, "the book holds a line for the year's sales").toBeDefined();
    sales.amount = Math.round((sales.amount + 500) * 100) / 100;
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, download.suggestedFilename());
    fs.writeFileSync(file, `${JSON.stringify(book, null, 2)}\n`);
    return file;
  });
}

export async function dropCorrectedBookOnTheRevision(page, bookZipFile, expectedStatus, screenshotPath = defaultScreenshotPath) {
  await test.step("The user drops the corrected book and the figures change while the revision stays", async () => {
    const originalDate = await page.locator("#revisionOriginalDate").inputValue();
    await page.locator("#booksImportFile").setInputFiles(bookZipFile);
    await expect(page.locator("#booksImportStatus")).toContainText(expectedStatus, { timeout: 60_000 });
    await expect(page.locator("#revisionBanner")).toBeVisible();
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).toHaveValue(originalDate);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-corrected-book-dropped.png`, readerView: true });
  });
}
