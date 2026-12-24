// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-hmrc-company-tax-return-steps.js
// Steps for the Company Tax Return journey. The company lookup steps are shared with the
// Companies House accounts journeys in behaviour-companies-house-accounts-steps.js.

import { expect, test } from "@playwright/test";
import { loggedClick, loggedFill, timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { askCompaniesHouseAgainWhilePending } from "../helpers/companiesHouseAskAgain.js";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { FIXTURE_BOOK_DIRECTORY } from "@app/test-helpers/ctReturnFixture.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-hmrc-company-tax-return-steps";

export const APPROVAL_BRIEF_DIRECTORY = "target/approval-brief";

// A whole-page picture of one stage of a filing, or of one element, named for the approval brief.
export async function takeApprovalBriefScreenshot(page, name, { locator, scrollTo } = {}) {
  fs.mkdirSync(APPROVAL_BRIEF_DIRECTORY, { recursive: true });
  const options = { path: `${APPROVAL_BRIEF_DIRECTORY}/${name}.png` };
  if (locator) {
    await page.locator(locator).scrollIntoViewIfNeeded();
    await page.locator(locator).screenshot(options);
  } else if (scrollTo) {
    await page.locator(scrollTo).scrollIntoViewIfNeeded();
    await page.screenshot(options);
  } else {
    await page.screenshot({ ...options, fullPage: true });
  }
}

export async function goToFileCompanyTaxReturn(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "File Company Tax Return and Accounts (HMRC+Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company lookup form`, async () => {
    await page.waitForTimeout(500);
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting File Company Tax Return", {
      screenshotPath,
      timeout: 60000,
    });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#companyForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-form.png`, readerView: true });
  });
}

// The fixture book with the number of the company the form is for in place of its own, as the form takes no other company's.
async function zippedFixtureBook(bookDirectory, companyNumber) {
  const zip = new JSZip();
  const bookToml = fs.readFileSync(path.join(bookDirectory, "book.toml"), "utf8");
  zip.file("book.toml", bookToml.replace(/("diya-gl:companyNumber" = ")\d+(")/, `$1${companyNumber}$2`));
  zip.file("lines.jsonl", fs.readFileSync(path.join(bookDirectory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

// The fixture book is a micro-entity by size, so the card opens the form on the micro-entity
// accounts; regime "small" files the small company accounts the same book also gives.
export async function fillInCompanyTaxReturnForm(
  page,
  { utr, declarantName, regime = "small", utrIsSecret = false, bookDirectory = FIXTURE_BOOK_DIRECTORY, directorsAdvanceTerms },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step(`The user enters the UTR, drops the company's book, keeps the ${regime} accounts, and enters the approval date, the declarant, the statements and the declaration`, async () => {
    if (utrIsSecret) await page.locator("#utr").fill(utr);
    else await loggedFill(page, "#utr", utr, "UTR");
    await expect(page.locator("#booksImportFile")).toBeAttached();
    await page.locator("#booksImportFile").setInputFiles({
      name: "precision-code.diya-gl.zip",
      mimeType: "application/zip",
      buffer: await zippedFixtureBook(bookDirectory, await page.locator("#formCompanyNumber").innerText()),
    });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60000 });
    await expect(page.locator("#regimeMicro")).toBeChecked();
    await page.check(regime === "micro" ? "#regimeMicro" : "#regimeSmall");
    // A book holds no approval date, so the customer gives it.
    await loggedFill(page, "#directorDateApproved", "2026-09-15", "Date the directors approved the accounts");
    if (directorsAdvanceTerms) await loggedFill(page, "#directorsAdvanceTerms", directorsAdvanceTerms, "Terms of the director's advance");
    await loggedFill(page, "#declarantName", declarantName, "Declarant name");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#goingConcernBasisYes");
    await page.check(regime === "micro" ? "#statementMicroEntityProvisions" : "#statementSmallCompaniesRegime");
    await page.check("#declarationAccepted");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-return-form-filled-${regime}.png`, readerView: true });
  });
}

const MICRO_PROFIT_AND_LOSS_ANSWERS = {
  microCurrentTurnover: "20000",
  microCurrentOtherIncome: "0",
  microCurrentRawMaterials: "5000",
  microCurrentStaffCosts: "0",
  microCurrentDepreciation: "0",
  microCurrentOtherCharges: "12000",
  microCurrentTax: "600",
};

// A micro-entity's iXBRL accounts tag no profit and loss account, so the customer types the micro profit and loss lines
// the document leaves blank beside the balance sheets it fills.
export async function fillInCompanyTaxReturnFormFromIxbrl(
  page,
  { ixbrlFile, expectedStatus, utr, declarantName },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user enters the UTR, drops the company's iXBRL accounts, types the profit and loss the document leaves blank, and enters the statements and the declaration", async () => {
    await loggedFill(page, "#utr", utr, "UTR");
    await expect(page.locator("#booksImportFile")).toBeAttached();
    await page.locator("#booksImportFile").setInputFiles(ixbrlFile);
    await expect(page.locator("#booksImportStatus")).toContainText(expectedStatus, { timeout: 60000 });
    await expect(page.locator("#regimeMicro")).toBeChecked();
    await expect(page.locator("#microCurrentFixedAssets")).toHaveValue("800");
    await expect(page.locator("#declarantName")).toHaveValue(declarantName);
    for (const [id, value] of Object.entries(MICRO_PROFIT_AND_LOSS_ANSWERS)) {
      await loggedFill(page, `#${id}`, value, id);
    }
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#goingConcernBasisYes");
    await page.check("#statementMicroEntityProvisions");
    await page.check("#declarationAccepted");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-return-form-filled-ixbrl.png`, readerView: true });
  });
}

const TYPED_ANSWERS = {
  utr: "8596148860",
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  currentTurnover: "100000",
  currentCostOfSales: "40000",
  currentAdministrativeExpenses: "30000",
  currentInterestReceivable: "0",
  currentTax: "0",
  currentCashAtBank: "30100",
  currentCalledUpShareCapital: "100",
  currentProfitAndLossAccount: "30000",
  principalActivity: "Software consultancy",
  accountingPolicies: "The accounts are prepared under FRS 102 section 1A.",
  directors: "Carol Smith",
  averageEmployees: "2",
  directorName: "Carol Smith",
  directorDateApproved: "2026-06-01",
  declarantName: "Carol Smith",
};

// The year before, which the accounts of a company past its first accounts show beside this year's:
// a profit of 10,000 that cleared the losses of earlier years, so last year closed with no profit and loss
// reserve and this year's reserve is this year's profit.
const LAST_YEAR_ANSWERS = {
  priorTurnover: "60000",
  priorCostOfSales: "30000",
  priorAdministrativeExpenses: "20000",
  priorInterestReceivable: "0",
  priorTax: "0",
  priorCashAtBank: "100",
  priorCalledUpShareCapital: "100",
  priorProfitAndLossAccount: "0",
};

async function typeInLastYear(page) {
  await page.check("#includeComparatives");
  for (const [id, value] of Object.entries(LAST_YEAR_ANSWERS)) {
    await loggedFill(page, `#${id}`, value, id);
  }
}

export async function typeInCompanyTaxReturnForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user types every figure of both years, the statements and the declaration into the form", async () => {
    for (const [id, value] of Object.entries(TYPED_ANSWERS)) {
      await loggedFill(page, `#${id}`, value, id);
    }
    await typeInLastYear(page);
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#goingConcernBasisYes");
    await page.check("#statementSmallCompaniesRegime");
    await page.check("#declarationAccepted");
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-return-form-typed.png`, readerView: true });
  });
}

export async function changeAnAnswerFromTheReview(page, { fieldId, value }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user changes ${fieldId} from the review and returns to the review with that answer focused`, async () => {
    await expect(page.locator("#previewView")).toContainText("The return you are about to file");
    await page
      .locator(`#review-row-${fieldId}`)
      .getByRole("link", { name: /Change/ })
      .click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator(`#${fieldId}`)).toBeFocused();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-change-answer.png`, readerView: true });
    await loggedFill(page, `#${fieldId}`, value, fieldId);
    await loggedClick(page, "#previewBtn", "Returning to the review", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(`#review-row-${fieldId}`)).toBeFocused();
    await expect(page.locator(`#review-row-${fieldId}`)).toContainText(value);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-review-changed.png`, readerView: true });
  });
}

export async function verifyMicroEntityReview(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the micro-entity accounts and statement in the review", async () => {
    await expect(page.locator("#review-row-accountsRegime")).toContainText("Micro-entity accounts (FRS 105)");
    await expect(page.locator("#review-row-microCurrentOtherCharges")).toBeVisible();
    await expect(page.locator("#review-row-statementMicroEntityProvisions")).toContainText("Yes");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-review-micro.png`, readerView: true });
  });
}

export async function verifyLargeCompanyReviewWithLoans(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the loan to a participator, supplementary page CT600A and the main rate in the review", async () => {
    await expect(page.locator("#review-row-loansMade")).toContainText("Yes");
    await expect(page.locator("#ct600Table")).toContainText("Tax payable on loans and arrangements to participators");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-review-large-company.png`, readerView: true });
  });
}

// Breaks three answers a customer can get wrong (the UTR, the cash at bank so the balance sheet no longer balances,
// the declaration), asks for the review, and sees the summary list each one with its message beside the field.
export async function previewWithAnswersMissingAndUnreconciled(page, { pictureNamePrefix }, screenshotPath = defaultScreenshotPath) {
  const kept = {};
  await test.step("The user asks for the review with a short UTR, a balance sheet that does not balance and no declaration, and sees what to fix", async () => {
    kept.utr = await page.locator("#utr").inputValue();
    kept.cash = await page.locator("#currentCashAtBank").inputValue();
    await page.locator("#utr").fill("123");
    await page.locator("#currentCashAtBank").fill("1");
    await page.locator("#declarationAccepted").uncheck();
    await loggedClick(page, "#previewBtn", "Asking for the review with answers to fix", { screenshotPath });
    const summary = page.locator("#ct600-error-summary");
    await expect(summary).toBeFocused();
    for (const text of ["10 digits", "does not balance", "declaration"]) {
      await expect(summary).toContainText(text);
    }
    await expect(page.locator("#utr-error")).toContainText("10 digits");
    await expect(page.locator("#currentProfitAndLossAccount-error")).toContainText("does not balance");
    await expect(page.locator("#previewView")).toBeHidden();
    await takeApprovalBriefScreenshot(page, `${pictureNamePrefix}-summary`, { locator: "#ct600-error-summary" });
    await takeApprovalBriefScreenshot(page, `${pictureNamePrefix}-utr-field`, { locator: ".form-group:has(#utr)" });
    await takeApprovalBriefScreenshot(page, `${pictureNamePrefix}-balance-field`, {
      locator: "xpath=//*[@id='currentProfitAndLossAccount-error']/..",
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-errors-shown.png`, readerView: true });
  });
  return kept;
}

export async function fixTheAnswersAndPreview(page, kept, screenshotPath = defaultScreenshotPath) {
  await test.step("The user corrects the answers and the review opens", async () => {
    await page.locator("#utr").fill(kept.utr);
    await page.locator("#currentCashAtBank").fill(kept.cash);
    await page.check("#declarationAccepted");
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);
    await loggedClick(page, "#previewBtn", "Asking for the review with the answers fixed", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#ct600Table tbody tr").first()).toBeVisible();
  });
}

// The product works the tax before anything is sent and refuses an answer that contradicts it.
export async function previewWithAnOwnWorkingTheTaxDoesNotMatch(page, { pictureNamePrefix }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters a Corporation Tax of their own that differs from the worked tax and sees the product refuse the review", async () => {
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill("1");
    await page.locator("#ownCorporationTax").blur();
    await expect(page.locator("#ownCorporationTax-error")).toContainText("disagrees with your own working");
    await loggedClick(page, "#previewBtn", "Asking for the review with a Corporation Tax the product refuses", { screenshotPath });
    const summary = page.locator("#ct600-error-summary");
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("disagrees with your own working");
    await expect(page.locator("#previewView")).toBeHidden();
    await expect(page.locator("#submitReturnBtn")).toBeHidden();
    await takeApprovalBriefScreenshot(page, `${pictureNamePrefix}-summary`, { locator: "#ct600-error-summary" });
    await takeApprovalBriefScreenshot(page, `${pictureNamePrefix}-field`, { locator: ".form-group:has(#ownCorporationTax)" });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-refused.png`, readerView: true });
  });
}

export async function previewCompanyTaxReturn(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user previews the return and sees the CT600 and computations tables", async () => {
    await loggedClick(page, "#previewBtn", "Previewing the return", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    // A period of account over 12 months shows one pair of tables for each return.
    await expect(page.locator("#ct600Table tbody tr, #ct600Table1 tbody tr").first()).toBeVisible();
    await expect(page.locator("#computationsTable tbody tr, #computationsTable1 tbody tr").first()).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-preview.png`, readerView: true });
  });
}

export async function setCtGovTestScenario(page, scenario, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sets the Gov-Test-Scenario header to ${scenario}`, async () => {
    await page.evaluate(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      window.dispatchEvent(new Event("developer-mode-changed"));
    });
    await loggedFill(page, "#govTestScenario", scenario, "Gov-Test-Scenario", { screenshotPath });
  });
}

export async function enterGatewayCredentialsAndSubmit(
  page,
  { userId, password },
  screenshotPath = defaultScreenshotPath,
  { sendStepPictureName } = {},
) {
  await test.step("The user enters the Government Gateway credentials and submits the return", async () => {
    await loggedFill(page, "#gatewayUserId", userId, "Government Gateway user ID", { screenshotPath });
    await loggedFill(page, "#gatewayPassword", password, "Government Gateway password", { screenshotPath });
    await expect(page.locator("#submissionCost")).toContainText(
      /This return costs 1 token\.|The two returns cost 1 token between them\.|The accounts and (the return|the two returns) cost 2 tokens\./,
    );
    if (sendStepPictureName) await takeApprovalBriefScreenshot(page, sendStepPictureName, { locator: ".send-step" });
    await loggedClick(page, "#submitReturnBtn", "Submitting the Company Tax Return", { screenshotPath });
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 30000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-submitted.png`, readerView: true });
  });
}

export async function verifyReturnStillWaiting(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees that the return waits for HMRC", async () => {
    await expect(page.locator("#returnResult")).toContainText("waiting to be checked", { timeout: 30000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-waiting.png`, readerView: true });
  });
}

export async function verifyReturnAccepted(page, screenshotPath = defaultScreenshotPath, { resultPictureName } = {}) {
  await test.step("The user sees the return accepted with its IRmark", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted", { timeout: 60000 });
    await expect(page.locator("#returnIrmark")).toContainText(/IRmark: [A-Z2-7]{32}/);
    if (resultPictureName) await takeApprovalBriefScreenshot(page, resultPictureName);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-accepted.png`, readerView: true });
  });
}

// The ETS credentials are real secrets: filled without loggedFill, which writes the value into the
// step title and the console. A step title appears in the Playwright report.
export async function enterEtsCredentialsAndSubmit(page, { userId, password }) {
  await test.step("The user enters the External Test Service Government Gateway credentials and submits the return", async () => {
    await page.locator("#gatewayUserId").fill(userId);
    await page.locator("#gatewayPassword").fill(password);
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 30000 });
  });
}

// The only files the ETS workflow uploads. Each is a screenshot of one receipt element, never of a view
// that holds a credential field.
export const ETS_EVIDENCE_DIRECTORY = "target/ets-evidence";

// Every other screenshot of the ETS journey hides the credential fields and any text that holds the UTR.
// The artifact of a public repository can be downloaded by any GitHub user.
export function hideEtsCredentialsInScreenshots(page, { utr }) {
  const takeScreenshot = page.screenshot.bind(page);
  page.screenshot = (options = {}) =>
    takeScreenshot({
      ...options,
      mask: [...(options.mask ?? []), page.locator("#utr, #gatewayUserId, #gatewayPassword"), page.getByText(utr)],
    });
}

const ETS_OUTCOME_TIMEOUT_MS = 600_000;

// Each ETS journey names its evidence files, so the journeys of one run keep their own.
function etsEvidencePath(evidenceName, file) {
  return `${ETS_EVIDENCE_DIRECTORY}/${evidenceName ? `${evidenceName}-` : ""}${file}`;
}

export async function verifyReturnAcceptedByEtsWithItsReceipt(page, { utr, evidenceName = "" }) {
  return test.step("The user waits for the External Test Service to settle, then sees the IRmark and the receipt as proof of submission", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted", { timeout: ETS_OUTCOME_TIMEOUT_MS });
    await expect(page.locator("#returnIrmark")).toContainText(/IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#irmarkMismatchWarning")).toHaveCount(0);
    await expect(page.locator("#receiptProof")).toContainText("proof that it filed this return");
    await expect(page.locator("#returnRecord")).toContainText("IRmark receipt");
    await expect(page.locator("#returnRecord")).toContainText("proof that it filed the return");
    const irmark = (await page.locator("#returnIrmark code").first().textContent()).trim();
    fs.mkdirSync(ETS_EVIDENCE_DIRECTORY, { recursive: true });
    await page.locator("#receiptProof").screenshot({ path: etsEvidencePath(evidenceName, "01-receipt-proof.png") });
    await page
      .locator("#returnRecord")
      .screenshot({ path: etsEvidencePath(evidenceName, "02-receipt-record.png"), mask: [page.getByText(utr)] });
    return irmark;
  });
}

export async function verifyBothReturnsAcceptedByEts(page, { utr, evidenceName }) {
  return test.step("The user waits for the External Test Service to settle both returns of the period of account, then sees each IRmark and receipt", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2", {
      timeout: ETS_OUTCOME_TIMEOUT_MS,
    });
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 2 of 2", {
      timeout: ETS_OUTCOME_TIMEOUT_MS,
    });
    await expect(page.locator("#returnIrmark")).toContainText(/Return 1 of 2 IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#returnIrmark")).toContainText(/Return 2 of 2 IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#irmarkMismatchWarning")).toHaveCount(0);
    await expect(page.locator("#returnRecord .customer-copy")).toHaveCount(2);
    const irmarks = (await page.locator("#returnIrmark code").allTextContents()).map((text) => text.trim());
    fs.mkdirSync(ETS_EVIDENCE_DIRECTORY, { recursive: true });
    await page
      .locator("#returnRecord")
      .screenshot({ path: etsEvidencePath(evidenceName, "02-receipt-record.png"), mask: [page.getByText(utr)] });
    return irmarks;
  });
}

// The durable test user keeps the receipts of earlier runs, so the receipt is found by its IRmark.
export async function readStoredReturnReceipt(page, irmark) {
  const receipts = await readReceiptsOfTheFilings(page);
  return receipts.find((entry) => entry.kind === "company-tax-return" && entry.receipt.irmark === irmark)?.receipt;
}

export async function verifyReturnRejectedAndRetryable(
  page,
  expectedErrorNumber,
  screenshotPath = defaultScreenshotPath,
  { rejectedPictureName, tryAgainPictureName } = {},
) {
  await test.step(`The user sees the return rejected with error ${expectedErrorNumber} and can try again`, async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC rejected", { timeout: 60000 });
    await expect(page.locator("#returnErrors")).toContainText(expectedErrorNumber);
    await expect(page.locator("#tryAgainBtn")).toBeVisible();
    if (rejectedPictureName) await takeApprovalBriefScreenshot(page, rejectedPictureName, { locator: "#resultView" });
    await loggedClick(page, "#tryAgainBtn", "Returning to the review to try again", { screenshotPath });
    await expect(page.locator("#submitReturnBtn")).toBeVisible();
    if (tryAgainPictureName) await takeApprovalBriefScreenshot(page, tryAgainPictureName, { locator: ".send-step" });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-rejected.png`, readerView: true });
  });
}

export async function openTheRefusedReturnFromTheReceipts(page, expectedErrorNumber, baseUrl, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the refused return from the receipts and reads HMRC's reasons again", async () => {
    await page.goto(`${baseUrl}hmrc/receipt/receipts.html`);
    const row = page.locator('#receiptsTable tbody tr[data-status="rejected"]', { hasText: "Company Tax Return" }).first();
    await expect(row).toContainText("Rejected by HMRC", { timeout: 30000 });
    await expect(row.locator("li", { hasText: `Error ${expectedErrorNumber}` })).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-refused-receipts.png`, readerView: true });
    await row.getByRole("link", { name: /correlation ID/ }).click();
    await expect(page.locator("#filingStatusAnswer")).toContainText("HMRC rejected the return", { timeout: 30000 });
    await expect(page.locator("#filingStatusReasons")).toContainText(`Error ${expectedErrorNumber}`);
    await expect(page.locator("#filingStatusHow")).toContainText("HMRC's reasons stay on this page");
    await expect(page.getByRole("button", { name: "Check now" })).toBeHidden();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-refused-return.png`, readerView: true });
  });
}

// --- Filing the accounts and the Company Tax Return together ------------------------------------

export async function chooseToSendToCompaniesHouseAndHmrc(page, { copy = "full" } = {}, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user chooses to send the accounts to Companies House and HMRC, with the ${copy} copy for Companies House`, async () => {
    await page.check("#sendToBoth");
    await expect(page.locator("#companiesHouseCopyGroup")).toBeVisible();
    await page.check(copy === "filleted" ? "#copyFilleted" : "#copyFull");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-send-to-both-${copy}.png`, readerView: true });
  });
}

export async function verifyJointReview(page, { receives }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees what Companies House and HMRC each receive, and the company authentication code field", async () => {
    await expect(page.locator("#review-row-sendTo")).toContainText("Companies House first, then HMRC");
    await expect(page.locator("#review-row-companiesHouseCopy")).toContainText(receives);
    await expect(page.locator("#review-row-hmrcAccounts")).toContainText("The full accounts");
    await expect(page.locator("#sendStepHeading")).toHaveText("Send to Companies House and HMRC");
    await expect(page.locator("#companyAuthCodeGroup")).toBeVisible();
    await expect(page.locator("#submitReturnBtn")).toHaveText("Send to Companies House, then HMRC");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-review-joint.png`, readerView: true });
  });
}

export async function enterJointCredentialsAndSubmit(page, { userId, password, companyAuthCode }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters the company authentication code and the Government Gateway credentials and sends both filings", async () => {
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await enterGatewayCredentialsAndSubmit(page, { userId, password }, screenshotPath);
  });
}

export async function verifyCompaniesHouseAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Companies House accept the accounts", async () => {
    const accepted = page.locator("#companiesHouseOutcome", { hasText: "Companies House accepted the accounts" });
    await askCompaniesHouseAgainWhilePending(page, accepted, "#waitForCompaniesHouseBtn", 60000);
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House accepted the accounts", { timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-companies-house-accepted.png`, readerView: true });
  });
}

export async function verifyBothAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees both filings accepted under one entry", async () => {
    await verifyCompaniesHouseAccepted(page, screenshotPath);
    await verifyReturnAccepted(page, screenshotPath);
    await expect(page.locator("#jointAccepted")).toContainText("Both filings are accepted");
  });
}

export async function submitJointExpectingGatewayError(
  page,
  { userId, password, companyAuthCode },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user sends both filings and Companies House answers with a gateway error", async () => {
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await loggedFill(page, "#gatewayUserId", userId, "Government Gateway user ID", { screenshotPath });
    await loggedFill(page, "#gatewayPassword", password, "Government Gateway password", { screenshotPath });
    await expect(page.locator("#submissionCost")).toContainText(/The accounts and (the return|the two returns) cost 2 tokens\./);
    await loggedClick(page, "#submitReturnBtn", "Sending both filings", { screenshotPath });
  });
}

export async function verifyAccountsLocked(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the accounts locked and the tax answers open in the form", async () => {
    await expect(page.locator("#accountsLockNote")).toBeAttached();
    await page.evaluate(() => document.getElementById("tryAgainBtn").click());
    await page.evaluate(() => document.getElementById("backToFormBtn").click());
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#accountsLockNote")).toContainText("Filed at Companies House on");
    await expect(page.locator("#currentTurnover")).toBeDisabled();
    await expect(page.locator("#periodEnd")).toBeDisabled();
    await expect(page.locator("#sendToBoth")).toBeDisabled();
    await expect(page.locator("#declarantName")).toBeEnabled();
    await expect(page.locator("#utr")).toBeEnabled();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-accounts-locked.png`, readerView: true });
  });
}

export async function verifyCompaniesHouseRejected(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Companies House reject the accounts with its codes, and nothing sent to HMRC", async () => {
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House rejected the accounts", { timeout: 60000 });
    await expect(page.locator("#companiesHouseErrors")).toContainText("1: Random Test mode rejection");
    await expect(page.locator("#returnResult")).toBeEmpty();
    await expect(page.locator("#tryAgainBtn")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-companies-house-rejected.png`, readerView: true });
  });
}

export async function verifyNothingFiledAtCompaniesHouse(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Companies House gateway error in plain words and the review still open", async () => {
    await expect(page.locator("#statusMessagesContainer")).toContainText("Nothing was filed", { timeout: 30000 });
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#companyAuthCodeGroup")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-gateway-error.png`, readerView: true });
  });
}

export async function clearGovTestScenario(page) {
  await test.step("The user clears the Gov-Test-Scenario header", async () => {
    await page.evaluate(() => {
      document.getElementById("govTestScenario").value = "";
    });
  });
}

export async function returnToReviewToSendAgain(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user returns to the review to send again", async () => {
    await loggedClick(page, "#tryAgainBtn", "Returning to the review to send again", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible();
  });
}

export async function verifyOnlyTheTaxReturnIsLeftToSend(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees only the Company Tax Return left to send", async () => {
    await expect(page.locator("#sendStepHeading")).toHaveText("Send to HMRC");
    await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
    await expect(page.locator("#submitReturnBtn")).toHaveText("Submit to HMRC");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-tax-return-left.png`, readerView: true });
  });
}

export async function resendTheTaxReturn(page, { password }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user types the Government Gateway password again and sends the Company Tax Return alone", async () => {
    await loggedFill(page, "#gatewayPassword", password, "Government Gateway password", { screenshotPath });
    await loggedClick(page, "#submitReturnBtn", "Submitting the Company Tax Return alone", { screenshotPath });
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 30000 });
  });
}

export async function verifyCompaniesHouseStillPending(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Companies House still pending and the choice to send the Company Tax Return now", async () => {
    await expect(page.locator("#companiesHouseOutcome")).toContainText("has not settled the accounts yet", { timeout: 60000 });
    await expect(page.locator("#sendCtNowBtn")).toBeVisible();
    await expect(page.locator("#waitForCompaniesHouseBtn")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-companies-house-pending.png`, readerView: true });
  });
}

export async function reloadWhileCompaniesHouseIsPending(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user reloads the page and sees the filing resume with Companies House pending and no codes or password kept", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#companiesHouseOutcome")).toContainText("has not settled the accounts yet", { timeout: 60000 });
    await expect(page.locator("#sendCtNowBtn")).toBeVisible();
    await expect(page.locator("#waitForCompaniesHouseBtn")).toBeVisible();
    await expect(page.locator("#companyAuthCode")).toHaveValue("");
    await expect(page.locator("#gatewayPassword")).toHaveValue("");
    await expect(page.locator("#sendToBoth")).toBeChecked();
    await expect(page.locator("#declarantName")).not.toHaveValue("");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-resumed-pending.png`, readerView: true });
  });
}

export async function sendTheTaxReturnAfterCompaniesHouseAccepts(page, { userId, password }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user waits for Companies House, sees the accounts locked, and types the credentials again to send the Company Tax Return alone", async () => {
    await waitForCompaniesHouse(page, screenshotPath);
    await askCompaniesHouseAgainWhilePending(page, page.locator("#previewView"), "#waitForCompaniesHouseBtn", 60000);
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 60000 });
    await expect(page.locator("#sendStepHeading")).toHaveText("Send to HMRC");
    await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
    await expect(page.locator("#gatewayPassword")).toHaveValue("");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await loggedClick(page, "#backToFormBtn", "Going back to the form to make the declaration again", { screenshotPath });
    await page.check("#declarationAccepted");
    await loggedClick(page, "#previewBtn", "Returning to the review", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    await enterGatewayCredentialsAndSubmit(page, { userId, password }, screenshotPath);
  });
}

export async function sendTheTaxReturnNow(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sends the Company Tax Return while Companies House is pending", async () => {
    await loggedClick(page, "#sendCtNowBtn", "Sending the Company Tax Return now", { screenshotPath });
    await verifyReturnAccepted(page, screenshotPath);
    await expect(page.locator("#companiesHouseOutcome")).toContainText("has not settled the accounts yet");
    await expect(page.locator("#sendCtNowBtn")).toBeHidden();
  });
}

export async function waitForCompaniesHouse(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user waits for Companies House", async () => {
    await loggedClick(page, "#waitForCompaniesHouseBtn", "Waiting for Companies House", { screenshotPath });
  });
}

export async function countRequestsTo(page, pathSuffix, method) {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (request.method() === method && new URL(request.url()).pathname === pathSuffix) counter.count += 1;
  });
  return counter;
}

export async function readReceiptsOfTheFilings(page) {
  return page.evaluate(async () => {
    const list = await window.fetchWithIdToken("/api/v1/hmrc/receipt", {});
    const { receipts } = await list.json();
    return Promise.all(
      receipts.map(async (entry) => {
        const detail = await window.fetchWithIdToken(`/api/v1/hmrc/receipt/${encodeURIComponent(entry.name)}`, {});
        return { kind: entry.kind, listedJointFilingId: entry.jointFilingId, listedAmended: entry.amended, receipt: await detail.json() };
      }),
    );
  });
}

// --- Amending an accepted filing -----------------------------------------------------------------

export async function captureRequestBodies(page, pathSuffix, method) {
  const captured = { bodies: [] };
  page.on("request", (request) => {
    if (request.method() === method && new URL(request.url()).pathname === pathSuffix) {
      captured.bodies.push(JSON.parse(request.postData() ?? "{}"));
    }
  });
  return captured;
}

export async function startAmendingTheFiling(page, { accounts }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user chooses to amend ${accounts ? "the accounts and the return" : "the return"} from the accepted filing`, async () => {
    await expect(page.locator("#amendPanel")).toBeVisible();
    if (accounts) await expect(page.locator("#amendAccountsBtn")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-amend-panel.png`, readerView: true });
    await loggedClick(page, accounts ? "#amendAccountsBtn" : "#amendReturnBtn", "Amending the filing", { screenshotPath });
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#amendingNotice")).toContainText("You are amending the Company Tax Return accepted on");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await page.check("#declarationAccepted");
  });
}

export async function correctTheAttachedAccounts(page, { averageEmployees }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user chooses to amend the accounts attached to the return, and changes a figure", async () => {
    await expect(page.locator("#amendPanel")).toBeVisible();
    await expect(page.locator("#amendAccountsBtn")).toBeHidden();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-amend-panel-hmrc-alone.png`, readerView: true });
    await loggedClick(page, "#amendAttachedAccountsBtn", "Amending the accounts attached to the return", { screenshotPath });
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#accountsLockNote")).toContainText("You are correcting the accounts attached to the return");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await page.check("#declarationAccepted");
    await loggedFill(page, "#averageEmployees", averageEmployees, "Average number of employees");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-attached-accounts-open.png`, readerView: true });
  });
}

export async function reviseTheAccounts(page, { approvedOn, averageEmployees }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the accounts open for revision and changes the approval date and a figure", async () => {
    await expect(page.locator("#accountsLockNote")).toContainText("You are revising the accounts filed at Companies House");
    await expect(page.locator("#currentTurnover")).toBeEnabled();
    await expect(page.locator("#directorDateApproved")).toBeEnabled();
    await loggedFill(page, "#directorDateApproved", approvedOn, "Date the directors approve the revised accounts");
    await loggedFill(page, "#averageEmployees", averageEmployees, "Average number of employees");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-accounts-open-for-revision.png`, readerView: true });
  });
}

export async function changeTheTaxAnswerAndReview(page, { fieldId, value }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user changes ${fieldId} and goes to the review`, async () => {
    await loggedFill(page, `#${fieldId}`, value, fieldId);
    await loggedClick(page, "#previewBtn", "Going to the review", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
  });
}

export async function verifyAmendedSendStep(page, { accounts }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees the send step for ${accounts ? "the revised accounts and the amended return" : "the amended return"}`, async () => {
    await expect(page.locator("#sendStepHeading")).toHaveText(
      accounts ? "Send the revised accounts to Companies House and the amended return to HMRC" : "Send the amended return to HMRC",
    );
    await expect(page.locator("#submitReturnBtn")).toHaveText(
      accounts ? "Send the revised accounts, then the amended return" : "Submit the amended return to HMRC",
    );
    if (accounts) {
      await expect(page.locator("#revisionGroup")).toBeVisible();
      await expect(page.locator("#companyAuthCodeGroup")).toBeVisible();
    } else {
      await expect(page.locator("#revisionGroup")).toBeHidden();
      await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-amended-send-step.png`, readerView: true });
  });
}

export async function describeTheRevisionAndSend(
  page,
  { nonCompliance, amendments, userId, password, companyAuthCode },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user says what was wrong with the original accounts and what the revised accounts change, then sends them with the codes", async () => {
    await loggedFill(page, "#revisionNonCompliance", nonCompliance, "What was wrong with the original accounts", { screenshotPath });
    await loggedFill(page, "#revisionAmendments", amendments, "What the revised accounts change", { screenshotPath });
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await loggedFill(page, "#gatewayUserId", userId, "Government Gateway user ID", { screenshotPath });
    await loggedFill(page, "#gatewayPassword", password, "Government Gateway password", { screenshotPath });
    await loggedClick(page, "#submitReturnBtn", "Sending the revised accounts", { screenshotPath });
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 30000 });
  });
}

export async function verifyRevisedAccountsAndAmendedReturnAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Companies House accept the revised accounts and HMRC accept the amended return", async () => {
    const accepted = page.locator("#companiesHouseOutcome", { hasText: "Companies House accepted the revised accounts" });
    await askCompaniesHouseAgainWhilePending(page, accepted, "#waitForCompaniesHouseBtn", 60000);
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House accepted the revised accounts", { timeout: 60000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the amended Company Tax Return", { timeout: 60000 });
    await expect(page.locator("#returnIrmark")).toContainText(/IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#jointAccepted")).toContainText("Both amended filings are accepted");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-amended-both-accepted.png`, readerView: true });
  });
}

export async function verifyAmendedReturnAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees HMRC accept the amended return", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the amended Company Tax Return", { timeout: 60000 });
    await expect(page.locator("#returnIrmark")).toContainText(/IRmark: [A-Z2-7]{32}/);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-amended-return-accepted.png`, readerView: true });
  });
}

export async function verifyRevisedAccountsRejected(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Companies House reject the revised accounts and nothing sent to HMRC", async () => {
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House rejected the revised accounts", { timeout: 60000 });
    await expect(page.locator("#returnResult")).toBeEmpty();
    await expect(page.locator("#tryAgainBtn")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-revised-accounts-rejected.png`, readerView: true });
  });
}

// --- A period of account longer than 12 months, filed as two returns -------------------------------

// The 15 month example: 1 January 2025 to 31 March 2026, with a loan to a director in the second accounting period.
const LONG_PERIOD_ANSWERS = {
  utr: "8596148860",
  periodStart: "2025-01-01",
  periodEnd: "2026-03-31",
  currentTurnover: "250000",
  currentCostOfSales: "50000",
  currentAdministrativeExpenses: "81000",
  currentInterestReceivable: "1000",
  currentTax: "24962",
  currentDebtors: "10000",
  currentCashAtBank: "116100",
  currentTradeCreditors: "5000",
  currentCorporationTax: "24962",
  currentTaxationSocialSecurity: "1000",
  currentCalledUpShareCapital: "100",
  currentProfitAndLossAccount: "95038",
  principalActivity: "Software consultancy",
  accountingPolicies: "The accounts are prepared under FRS 102 section 1A.",
  directors: "Alex Example",
  averageEmployees: "2",
  directorName: "Alex Example",
  directorDateApproved: "2026-06-30",
  declarantName: "Alex Example",
  nonTradingLoanRelationshipCredits: "1000",
  depreciation: "6000",
  donations: "2000",
  donationsPaid: "2000",
  donationsPaidAp2: "0",
  annualInvestmentAllowance: "12000",
  mainPoolAllowances: "1800",
  mainPoolAllowancesAp2: "363",
};

// The form folds the blocks most returns leave at 0; a person opens a fold, outermost first, before
// typing into a box inside it.
async function openFoldsAround(page, id) {
  const closed = await page.locator(`#${id}`).evaluate((box) => {
    const folds = [];
    for (let fold = box.closest("details.form-fold"); fold; fold = fold.parentElement?.closest("details.form-fold")) {
      if (!fold.open) folds.unshift(fold.id);
    }
    return folds;
  });
  for (const foldId of closed) await page.locator(`#${foldId} > summary`).click();
}

export async function typeInLongPeriodCompanyTaxReturnForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user types a 15 month period of account, both accounting periods' figures and a loan in the second period", async () => {
    for (const [id, value] of Object.entries(LONG_PERIOD_ANSWERS)) {
      await openFoldsAround(page, id);
      await loggedFill(page, `#${id}`, value, id);
    }
    await typeInLastYear(page);
    await expect(page.locator("#longPeriodPanel")).toContainText("This period of account files as two returns");
    await expect(page.locator("#longPeriodPanel")).toContainText("Return 2 of 2: 1 January 2026 to 31 March 2026 (90 days)");
    await page.check("#loansMadeAp2Yes");
    await loggedFill(page, "#loanName1Ap2", "Alex Example", "Return 2 participator");
    await loggedFill(page, "#loanAmount1Ap2", "15000", "Return 2 loan amount");
    await page.check("#statementSection477Exemption");
    await page.check("#statementMembersNotRequiredAudit");
    await page.check("#statementDirectorsResponsibilities");
    await page.check("#goingConcernBasisYes");
    await page.check("#statementSmallCompaniesRegime");
    await page.check("#declarationAccepted");
    await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-long-period-form-typed.png`, readerView: true });
  });
}

export async function verifyTwoReviews(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees return 1 of 2 and return 2 of 2 in the review, each with its own boxes, due dates and the send order", async () => {
    await expect(page.locator("#reviewReturn1Heading")).toHaveText("Return 1 of 2: 1 January 2025 to 31 December 2025");
    await expect(page.locator("#reviewReturn2Heading")).toHaveText("Return 2 of 2: 1 January 2026 to 31 March 2026");
    await expect(page.locator("#review-box-440")).toContainText("19,273.46");
    await expect(page.locator("#review-box-440Ap2")).toContainText("5,688.68");
    await expect(page.locator("#review-box-480Ap2")).toContainText("5,062.5");
    await expect(page.locator("#review-return-1")).toContainText("Tax is due on 1 October 2026");
    await expect(page.locator("#review-return-2")).toContainText("Tax is due on 1 January 2027");
    await expect(page.locator("#sendStepHeading")).toHaveText("Send two returns to HMRC");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-long-period-reviews.png`, readerView: true });
  });
}

export async function verifyBothReturnsAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees HMRC accept return 1 of 2 and return 2 of 2, each with its IRmark and customer copy", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2", { timeout: 90000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 2 of 2", { timeout: 90000 });
    await expect(page.locator("#returnIrmark")).toContainText(/Return 1 of 2 IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#returnIrmark")).toContainText(/Return 2 of 2 IRmark: [A-Z2-7]{32}/);
    await expect(page.locator("#returnRecord .customer-copy")).toHaveCount(2);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-long-period-accepted.png`, readerView: true });
  });
}

export async function verifyReturnOneAcceptedAndReturnTwoRejected(page, { errorNumber }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees return 1 of 2 accepted and return 2 of 2 rejected with error ${errorNumber}`, async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2", { timeout: 90000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC rejected the Company Tax Return 2 of 2", { timeout: 90000 });
    await expect(page.locator("#returnErrors")).toContainText(`Error ${errorNumber}`);
    await expect(page.locator("#returnRecord .customer-copy")).toHaveCount(1);
    await expect(page.locator("#tryAgainBtn")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-long-period-second-rejected.png`, readerView: true });
  });
}

export async function fixASecondColumnFieldAndPreview(page, { fieldId, value }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user returns to the form, sees return 1's answers locked, fixes ${fieldId} and goes to the review`, async () => {
    await page.evaluate(() => document.getElementById("tryAgainBtn").click());
    await page.evaluate(() => document.getElementById("backToFormBtn").click());
    await expect(page.locator("#firstReturnLockNote")).toContainText("Return 1 is filed with HMRC. Send return 2 first");
    await expect(page.locator("#currentTurnover")).toBeDisabled();
    await expect(page.locator("#annualInvestmentAllowance")).toBeDisabled();
    await expect(page.locator(`#${fieldId}`)).toBeEnabled();
    await openFoldsAround(page, fieldId);
    await loggedFill(page, `#${fieldId}`, value, fieldId);
    await loggedClick(page, "#previewBtn", "Going to the review", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC");
    await expect(page.locator("#submissionCost")).toContainText("Return 2 of 2 costs no token. Return 1 used the token for both.");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-long-period-fixed.png`, readerView: true });
  });
}

export async function openReturnTwoFromItsRefusal(page, baseUrl, screenshotPath = defaultScreenshotPath) {
  await test.step("The user has left the form, opens the refused return 2 from the receipts, and the form opens for return 2 alone", async () => {
    await page.goto(`${baseUrl}hmrc/receipt/receipts.html`);
    const row = page.locator('#receiptsTable tbody tr[data-status="rejected"]', { hasText: "Company Tax Return" }).first();
    await expect(row).toBeVisible({ timeout: 30000 });
    await row.getByRole("link", { name: /correlation ID/ }).click();
    await expect(page.locator("#filingStatusNext")).toContainText("HMRC accepted return 1 of 2 of this filing", { timeout: 30000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-second-return-refused.png`, readerView: true });
    await loggedClick(page, "#filingStatusSecondLink", "Correcting return 2 of 2", { screenshotPath });
    await expect(page.locator("#firstReturnPanel")).toContainText("HMRC accepted return 1 of 2", { timeout: 60000 });
    await expect(page.locator("#firstReturnPanel")).toContainText("£19,273.46");
    await expect(page.locator("#currentTurnover")).toBeDisabled();
    await expect(page.locator("#mainPoolAllowancesAp2")).toHaveValue("363");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-second-return-form.png`, readerView: true });
  });
}

export async function correctReturnTwoAndReview(page, { fieldId, value }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user corrects ${fieldId}, makes the declaration again and reviews return 2 of 2`, async () => {
    await openFoldsAround(page, fieldId);
    await loggedFill(page, `#${fieldId}`, value, fieldId);
    await page.check("#declarationAccepted");
    await loggedClick(page, "#previewBtn", "Going to the review", { screenshotPath });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC");
    await expect(page.locator("#submissionCost")).toContainText("Return 2 of 2 costs no token.");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-second-return-review.png`, readerView: true });
  });
}

export async function verifyReturnTwoAcceptedAlone(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees HMRC accept return 2 of 2, with the copy of return 2 alone", async () => {
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 2 of 2", { timeout: 90000 });
    await expect(page.locator("#returnRecord .customer-copy-title")).toHaveText([/^Your copy of the Company Tax Return .*2 of 2$/]);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-second-return-accepted.png`, readerView: true });
  });
}

export async function verifyBothReceiptsOnTheReceiptsPage(page, baseUrl, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the receipts page and sees both returns' receipts under one filing", async () => {
    await page.goto(`${baseUrl}hmrc/receipt/receipts.html`);
    const entry = page.locator("#receiptsTable tbody tr", { hasText: "Company Tax Return 1 of 2" }).first();
    await expect(entry).toBeVisible({ timeout: 30000 });
    await expect(entry).toContainText("Company Tax Return 1 of 2 (1 January 2025 to 31 December 2025)");
    await expect(entry).toContainText("Company Tax Return 2 of 2 (1 January 2026 to 31 March 2026)");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-long-period-receipts.png`, readerView: true });
  });
}
