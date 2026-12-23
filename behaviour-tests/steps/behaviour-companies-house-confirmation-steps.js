// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-companies-house-confirmation-steps.js
// Steps for the confirmation statement filing journey: which company, company authentication
// code, review and change, preview, submit and poll to a terminal state. No Companies House
// OAuth token: the filing goes through the XML Gateway with the operator's presenter
// credentials, matching the micro-entity accounts journey.

import { expect, test } from "@playwright/test";
import { loggedClick, loggedFill, timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { isCompaniesHouseSimulatorLane } from "./behaviour-companies-house-filing-steps.js";
import { hashSub, initializeSalt } from "@app/services/subHasher.js";
import { buildChargeKey, deleteActivityCharge } from "@app/data/dynamoDbActivityChargeRepository.js";
import { verifyFilingAccepted as verifyGatewayFilingOutcome } from "./behaviour-companies-house-accounts-steps.js";
import { registerCompanies, COMPANY_AUTHENTICATION_CODE } from "@app/http-simulator/fixtures/register.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-companies-house-confirmation-steps";

// The http-simulator's confirmation statement company: the register's company whose statement is due
// now (app/http-simulator/fixtures/register.js), which its public register lookup and its XML Gateway
// company data answer under the same number.
const SIMULATOR_COMPANY = registerCompanies().find((company) => company.confirmationStatement === "due");
const SIMULATOR_COMPANY_NUMBER = SIMULATOR_COMPANY.number;
const SIMULATOR_COMPANY_NAME = SIMULATOR_COMPANY.name;
const SIMULATOR_COMPANY_AUTH_CODE = COMPANY_AUTHENTICATION_CODE;

/** An 11-character personal code in the letters-and-digits format the review form checks for. */
export const TEST_DIRECTOR_PERSONAL_CODE = "CWMPS832223";

/** The other forenames value the review form requires per director row before it will preview. */
export const TEST_DIRECTOR_OTHER_FORENAMES = "ANNE";

/**
 * The company the confirmation statement journey looks up. The simulator answers for its register's
 * company whose statement is due now; every other lane reads the live public data API, where
 * the record looked up is DIY Accounting Limited's own.
 */
export function confirmationStatementCompanyFixture(envFilePath) {
  if (isCompaniesHouseSimulatorLane(envFilePath)) {
    return { companyNumber: SIMULATOR_COMPANY_NUMBER, companyName: SIMULATOR_COMPANY_NAME };
  }
  return { companyNumber: "06846849", companyName: "DIY ACCOUNTING LIMITED" };
}

/**
 * The company authentication code the suite submits with. Real credentials in the environment
 * always win. Outside the simulator lane, with no real code set, this throws rather than trying
 * the canned simulator code against a real gateway, where it cannot work.
 */
export function resolveConfirmationStatementCompanyAuthCode(envFilePath) {
  const companyAuthCode = process.env.TEST_COMPANIES_HOUSE_CONFIRMATION_STATEMENT_AUTH_CODE;
  if (companyAuthCode) {
    return companyAuthCode;
  }
  if (isCompaniesHouseSimulatorLane(envFilePath)) {
    return SIMULATOR_COMPANY_AUTH_CODE;
  }
  throw new Error(
    "TEST_COMPANIES_HOUSE_CONFIRMATION_STATEMENT_AUTH_CODE must be set to file a confirmation statement outside the simulator lane.",
  );
}

export async function goToFileConfirmationStatement(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "File Confirmation Statement (Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company lookup form`, async () => {
    await page.waitForTimeout(500);
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting File Confirmation Statement", {
      screenshotPath,
      timeout: 60000,
    });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#companyForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-form.png`, readerView: true });
  });
}

export async function enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user enters company number ${companyNumber} and looks it up`, async () => {
    await loggedFill(page, "#companyNumber", companyNumber, "Company number", { screenshotPath });
    await loggedClick(page, "#companyLookupBtn", "Looking up the company", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#authView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-looked-up.png`, readerView: true });
  });
}

export async function verifyCompanyLookedUp(page, expectedName, expectedNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees ${expectedName} (${expectedNumber}) as the company being filed for, with its current directors`, async () => {
    await expect(page.locator("#authCompanyName")).toContainText(expectedName);
    await expect(page.locator("#authCompanyNumber")).toContainText(expectedNumber);
    await expect(page.locator("#publicOfficersBody")).not.toBeEmpty({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-company-confirmed.png`, readerView: true });
  });
}

export async function enterCompanyAuthCodeAndReadRegister(page, companyAuthCode, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters the company authentication code and reads the register data", async () => {
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await loggedClick(page, "#authSubmitBtn", "Reading register data", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#reviewView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-register-data-read.png`, readerView: true });
  });
}

export async function enterCompanyAuthCodeAndOwnPresenterAndReadRegister(
  page,
  { companyAuthCode, presenterId, presenterCode },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user files under their own presenter, enters the codes and reads the register data", async () => {
    await page.check("#useOwnPresenter");
    await expect(page.locator("#ownPresenterFields")).toBeVisible();
    await loggedFill(page, "#ownPresenterId", presenterId, "Own presenter id", { screenshotPath });
    await loggedFill(page, "#ownPresenterCode", presenterCode, "Own presenter authentication code", { screenshotPath });
    await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-own-presenter-entered.png`, readerView: true });
    await loggedClick(page, "#authSubmitBtn", "Reading register data", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#reviewView")).toBeVisible({ timeout: 15000 });
  });
}

export async function verifyReviewFormPopulated(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the review date and current directors pre-filled from the register", async () => {
    await expect(page.locator("#reviewDate")).not.toHaveValue("");
    await expect(page.locator("[data-director-row]").first()).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-review-form-populated.png`, readerView: true });
  });
}

/**
 * Leaves every director's personal code blank, accepts the lawful purpose statement and tries to
 * preview. The review form must block this rather than let an unverified director through.
 */
export async function tryPreviewWithBlankPersonalCodes(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user accepts the lawful purpose statement but leaves the director personal codes blank, and tries to preview", async () => {
    await page.check("#lawfulPurposeStatement");
    await page.check("#stateConfirmation");
    await loggedClick(page, "#previewBtn", "Trying to preview with no personal codes entered", { screenshotPath });
    await expect(page.locator("#statusMessagesContainer")).toContainText("personal code", { timeout: 15000 });
    await expect(page.locator("#previewView")).toBeHidden();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-blank-personal-code-blocked.png`, readerView: true });
  });
}

export async function fillInDirectorPersonalCodes(
  page,
  personalCode = TEST_DIRECTOR_PERSONAL_CODE,
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user enters each current director's other forenames and Companies House personal code", async () => {
    const directorRows = await page.locator("[data-director-row]").all();
    for (let index = 0; index < directorRows.length; index++) {
      await loggedFill(page, `#directorOtherForenames-${index}`, TEST_DIRECTOR_OTHER_FORENAMES, `Director ${index + 1} other forenames`, {
        screenshotPath,
      });
      await loggedFill(page, `#directorPersonalCode-${index}`, personalCode, `Director ${index + 1} personal code`, { screenshotPath });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-personal-codes-entered.png`, readerView: true });
  });
}

export async function acceptLawfulPurposeStatement(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user confirms the intended future activities of the company are lawful", async () => {
    await page.check("#lawfulPurposeStatement");
    await page.check("#stateConfirmation");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-lawful-purpose-accepted.png`, readerView: true });
  });
}

export async function renderConfirmationStatement(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user previews the confirmation statement", async () => {
    await loggedClick(page, "#previewBtn", "Previewing the confirmation statement", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 15000 });
    const preview = await page.locator("#previewXml").textContent();
    expect(preview).toContain("ConfirmationAndVerificationStatement");
    await expect(page.locator("#previewSummary")).toContainText("Confirmation statement date");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-preview.png`, readerView: true });
  });
}

/**
 * The simulator answers one fixture company at one fixed review date (see
 * confirmation-statement.js's FIXTURE_COMPANY), so every test in this file that pays the fee
 * shares the same activity charge key. A charge moves paid -> used on a successful submission
 * (activityCharges.js), so the next test's own payment step must clear that record first or it
 * finds an already-used charge and the fee gate never opens for it.
 */
async function resetConfirmationStatementCharge(page, companyNumber, reviewDate) {
  const userSub = await page.evaluate(() => {
    const token = localStorage.getItem("cognitoIdToken");
    if (!token) return null;
    try {
      return JSON.parse(atob(token.split(".")[1])).sub;
    } catch {
      return null;
    }
  });
  if (!userSub) return;
  await initializeSalt();
  const hashedSub = hashSub(userSub);
  const chargeKey = buildChargeKey("file-confirmation-statement", `${companyNumber}:${reviewDate}`);
  await deleteActivityCharge(hashedSub, chargeKey);
}

/**
 * Pays the per-filing fee directly through the activity-checkout API and its local auto-complete
 * route (CS-10b/CS-10c), without driving the "Pay and submit" UI journey. Lets a test that is
 * really exercising something else (the accepted-filing happy path, a submission reject reason)
 * get past the fee gate without needing its own Gov-Test-Scenario to also mean "period paid" -
 * the dedicated payment behaviour test drives the real UI checkout journey instead.
 */
export async function payConfirmationStatementFeeDirectly(page, { companyNumber, reviewDate }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The confirmation statement fee for ${companyNumber}/${reviewDate} is paid directly`, async () => {
    await resetConfirmationStatementCharge(page, companyNumber, reviewDate);
    const result = await page.evaluate(
      async ({ companyNumber, reviewDate }) => {
        const idToken = localStorage.getItem("cognitoIdToken");
        const subjectKey = `${companyNumber}:${reviewDate}`;
        const checkoutResponse = await fetch("/api/v1/billing/activity-checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
          body: JSON.stringify({ activityId: "file-confirmation-statement", subjectKey }),
        });
        const checkoutBody = await checkoutResponse.json().catch(() => ({}));
        if (!checkoutResponse.ok || !checkoutBody.checkoutUrl) {
          return { ok: false, checkoutBody };
        }
        await fetch(checkoutBody.checkoutUrl);
        return { ok: true, checkoutUrl: checkoutBody.checkoutUrl };
      },
      { companyNumber, reviewDate },
    );
    if (!result.ok) {
      throw new Error(`Failed to pay the confirmation statement fee directly: ${JSON.stringify(result.checkoutBody)}`);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-fee-paid-directly.png`, readerView: true });
  });
}

/**
 * Drives the "Pay and submit" checkout journey through the simulator's auto-completing checkout
 * route: clicks the preview's submit button, follows the redirect to the simulator checkout and
 * back, then re-enters the company authentication code the return trip does not carry (see
 * fileConfirmationStatement.html's own note on why the code and the personal codes are never
 * stored across that round trip).
 */
export async function payAndSubmitViaSimulatorCheckout(
  page,
  { companyAuthCode, companyNumber, reviewDate },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user pays the confirmation statement fee via the simulator checkout and resumes the filing", async () => {
    await resetConfirmationStatementCharge(page, companyNumber, reviewDate);
    // The page takes checkout=success out of its address as it resumes, so the wait starts before the click.
    await Promise.all([
      page.waitForURL(/checkout=success/, { timeout: 30000 }),
      loggedClick(page, "#submitFilingBtn", "Starting the checkout for the confirmation statement fee", { screenshotPath }),
    ]);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-checkout-returned.png`, readerView: true });

    await expect(page.locator("#authView")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#statusMessagesContainer")).toContainText("Payment received", { timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-resumed-after-payment.png`, readerView: true });

    await enterCompanyAuthCodeAndReadRegister(page, companyAuthCode, screenshotPath);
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

export async function submitConfirmationStatementFiling(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the confirmation statement to Companies House", async () => {
    await loggedClick(page, "#submitFilingBtn", "Submitting the confirmation statement filing", { screenshotPath });
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submitted.png`, readerView: true });
  });
}

// The confirmation statement page shows its outcome as the accounts pages do, so the same step reads it.
export async function verifyFilingAccepted(page, screenshotPath = defaultScreenshotPath) {
  await verifyGatewayFilingOutcome(page, screenshotPath);
}

export async function verifyFilingRejected(page, expectedRejectCode, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees the filing rejected with reject code ${expectedRejectCode} after polling to a terminal state`, async () => {
    await expect(page.locator("#filingResult")).toContainText(/\bwas rejected\b/, { timeout: 30000 });
    await expect(page.locator("#rejections")).toContainText(expectedRejectCode);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-rejected.png`, readerView: true });
  });
}
