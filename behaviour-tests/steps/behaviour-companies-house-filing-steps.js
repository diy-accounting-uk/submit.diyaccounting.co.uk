// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-companies-house-filing-steps.js
// Steps for the two Companies House filing journeys: change registered office address and
// change registered email address. Both share the same OAuth sign-in (GOV.UK One Login on the
// sandbox, one form on the simulator) and the same review/result view ids.

import { expect, test } from "@playwright/test";
import { TOTP, Secret } from "otpauth";
import { loggedClick, loggedFill, timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { askCompaniesHouseAgainWhilePending } from "../helpers/companiesHouseAskAgain.js";
import { createTestCompany, deleteTestCompany } from "../../scripts/companies-house-test-company.js";
import { registerCompany, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-companies-house-filing-steps";

// The canned user only the simulator's OAuth stand-in accepts (see
// app/http-simulator/routes/companies-house-oauth.js).
const simulatorSignInCredentials = {
  userId: "synthetic-companies-house-user@test.diyaccounting.co.uk",
  password: "test-password",
};

/**
 * True when this run talks to the simulator's own Companies House OAuth stand-in rather than a
 * real identity service. The http-simulator only starts when TEST_HTTP_SIMULATOR=run, which only
 * .env.simulator sets; DIY_SUBMIT_ENV_FILEPATH naming .env.simulator is the same signal read a
 * second way, for a run that inherited the variable from a parent process.
 */
export function isCompaniesHouseSimulatorLane(envFilePath) {
  return process.env.TEST_HTTP_SIMULATOR === "run" || (envFilePath ?? "").includes(".env.simulator");
}

/**
 * The company the read-only lookup journeys look up. The simulator serves its register's first
 * company, found by its street (app/http-simulator/fixtures/register.js). Every other lane reads the live public data API,
 * where the record looked up is DIY Accounting Limited's own.
 */
export function companiesHouseLookupFixture(envFilePath) {
  if (isCompaniesHouseSimulatorLane(envFilePath)) {
    const company = registerCompany(REGISTER_COMPANY_NUMBERS[0]);
    return { searchTerm: company.address.street, companyName: company.name, companyNumber: company.number };
  }
  return { searchTerm: "DIY Accounting", companyName: "DIY ACCOUNTING LIMITED", companyNumber: "06846849" };
}

// The companies the accounts journeys file for outside the simulator lane: those that
// scripts/fixtures/companies-house-test-service-cases*.json send to the Companies House test service.
// The test service checks no company data and keeps nothing. The names are the live register's. DIY
// Accounting Limited, the lookup fixture's company, is the sixth.
// The form fills the prior year from the company's filed accounts, so a journey whose source leaves a
// prior-year line blank needs a company whose filed accounts leave it blank too: streatham has filed
// prepayments and accrued income.
export const TEST_SERVICE_COMPANIES = {
  morganTechnical: { companyName: "MORGAN TECHNICAL LIMITED", companyNumber: "04549236" },
  cxoInsight: { companyName: "CXO INSIGHT LIMITED", companyNumber: "12491160" },
  newsquestMedia: { companyName: "NEWSQUEST MEDIA (SOUTHERN) LIMITED", companyNumber: "00001350" },
  millenniumStadium: { companyName: "MILLENNIUM STADIUM PLC", companyNumber: "03176906" },
  streatham: { companyName: "19 STREATHAM LIMITED", companyNumber: "09991482" },
};

/**
 * The company an accounts journey files for. The test service leaves accounts under review, and a
 * filing under review holds the lock of its company and period end, so no two journeys that file
 * for one period end may name the same company. The simulator decides each filing at once, and only
 * its own register's company is on its register.
 */
export function companiesHouseFilingCompany(envFilePath, testServiceCompany) {
  if (!isCompaniesHouseSimulatorLane(envFilePath)) return testServiceCompany;
  const { companyName, companyNumber } = companiesHouseLookupFixture(envFilePath);
  return { companyName, companyNumber };
}

/**
 * The Companies House sign-in the suite uses. Real credentials in the environment always win.
 * Outside the simulator lane, with no real credentials set, this throws rather than trying the
 * canned simulator user against a real identity service, where it cannot work.
 */
export function resolveCompaniesHouseSignInCredentials(companyAuthCode, envFilePath) {
  const userId = process.env.TEST_COMPANIES_HOUSE_USER_ID;
  const password = process.env.TEST_COMPANIES_HOUSE_PASSWORD;
  if (userId && password) {
    return { userId, password, companyAuthCode, totpSecret: process.env.TEST_COMPANIES_HOUSE_TOTP_SECRET };
  }
  if (userId || password) {
    throw new Error("Set both TEST_COMPANIES_HOUSE_USER_ID and TEST_COMPANIES_HOUSE_PASSWORD, or neither.");
  }
  if (isCompaniesHouseSimulatorLane(envFilePath)) {
    return { ...simulatorSignInCredentials, companyAuthCode: companyAuthCode ?? "test-auth-code", totpSecret: undefined };
  }
  throw new Error(
    "TEST_COMPANIES_HOUSE_USER_ID and TEST_COMPANIES_HOUSE_PASSWORD must be set to sign in to Companies House " +
      "outside the simulator lane. The canned simulator user only works against the simulator's OAuth stand-in.",
  );
}

/**
 * Creates a fresh sandbox test company for a run outside the simulator lane, using Companies
 * House's test data generator. On the simulator the suite keeps its canned fixture company, so
 * this returns nulls and provisions nothing.
 */
export async function provisionCompaniesHouseTestCompany(envFilePath) {
  if (isCompaniesHouseSimulatorLane(envFilePath)) {
    return { companyNumber: null, authCode: null, apiKey: null };
  }
  const apiKey = process.env.COMPANIES_HOUSE_SANDBOX_API_KEY;
  if (!apiKey) {
    throw new Error(
      "COMPANIES_HOUSE_SANDBOX_API_KEY must be set to create a Companies House sandbox test company outside the simulator lane.",
    );
  }
  const { companyNumber, authCode } = await createTestCompany(apiKey);
  return { companyNumber, authCode, apiKey };
}

/** Deletes the company `provisionCompaniesHouseTestCompany` created, a no-op on the simulator. */
export async function releaseCompaniesHouseTestCompany({ companyNumber, authCode, apiKey }) {
  if (!companyNumber) {
    return;
  }
  await deleteTestCompany(apiKey, companyNumber, authCode);
}

export async function goToChangeRegisteredOffice(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "Change Registered Office Address (Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company number form`, async () => {
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-go-to-change-office.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting Change Registered Office Address", {
      screenshotPath,
      timeout: 60000,
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-go-to-change-office.png`, readerView: true });
    await expect(page.locator("#companyForm")).toBeVisible();
  });
}

export async function goToChangeRegisteredEmail(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "Change Registered Email Address (Companies House)";
  await test.step(`The user navigates to ${activityButtonText} and sees the company number form`, async () => {
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-go-to-change-email.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting Change Registered Email Address", {
      screenshotPath,
      timeout: 60000,
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-go-to-change-email.png`, readerView: true });
    await expect(page.locator("#companyForm")).toBeVisible();
  });
}

export async function enterCompanyNumber(page, companyNumber, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user enters company number ${companyNumber}`, async () => {
    await loggedFill(page, "#companyNumber", companyNumber, "Company number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-enter-company-number.png`, readerView: true });
    await loggedClick(page, "#companyLookupBtn", "Look up / check eligibility", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-enter-company-number.png`, readerView: true });
  });
}

export async function verifyCurrentAddressShown(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the current registered office address and the new address form", async () => {
    await expect(page.locator("#formView")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#currentAddressList")).not.toBeEmpty({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-current-address-shown.png`, readerView: true });
  });
}

export async function fillInNewAddress(page, address, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the new registered office address", async () => {
    await loggedFill(page, "#premises", address.premises, "Premises", { screenshotPath });
    await loggedFill(page, "#addressLine1", address.addressLine1, "Address line 1", { screenshotPath });
    if (address.addressLine2) {
      await loggedFill(page, "#addressLine2", address.addressLine2, "Address line 2", { screenshotPath });
    }
    await loggedFill(page, "#locality", address.locality, "Town or city", { screenshotPath });
    if (address.region) {
      await loggedFill(page, "#region", address.region, "County", { screenshotPath });
    }
    await loggedFill(page, "#postalCode", address.postalCode, "Postcode", { screenshotPath });
    if (address.country) {
      await page.selectOption("#country", address.country);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-fill-in-new-address.png`, readerView: true });
  });
}

export async function acceptOfficeAddressStatement(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user accepts the appropriate address statement and continues to review", async () => {
    await loggedClick(page, "#acceptOfficeStatement", "Accept the section 86(2) appropriate address statement", { screenshotPath });
    await loggedClick(page, "#continueBtn", "Continue", { screenshotPath });
    await expect(page.locator("#reviewView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accept-office-statement.png`, readerView: true });
  });
}

export async function fillInNewRegisteredEmail(page, email, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user fills in the new registered email address ${email}`, async () => {
    await loggedFill(page, "#registeredEmailAddress", email, "New registered email address", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-fill-in-new-email.png`, readerView: true });
  });
}

export async function acceptEmailAddressStatement(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user accepts the appropriate email address statement and continues to review", async () => {
    await loggedClick(page, "#acceptEmailStatement", "Accept the section 88A(2) appropriate email address statement", { screenshotPath });
    await loggedClick(page, "#continueBtn", "Continue", { screenshotPath });
    await expect(page.locator("#reviewView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-accept-email-statement.png`, readerView: true });
  });
}

export async function verifyEligibilityAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the company is eligible and is offered the new email address form", async () => {
    await expect(page.locator("#formView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-eligibility-accepted.png`, readerView: true });
  });
}

export async function verifyEligibilityRejected(page, expectedMessageFragment, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees the eligibility stop naming "${expectedMessageFragment}"`, async () => {
    await expect(page.locator("#statusMessagesContainer")).toContainText(expectedMessageFragment, { timeout: 15000 });
    await expect(page.locator("#companyView")).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-eligibility-rejected.png`, readerView: true });
  });
}

const oneLoginLinkSelector = 'a:has-text("Go to GOV.UK One Login")';

async function clickContinue(page, description, screenshotPath) {
  await loggedClick(page, 'button:has-text("Continue")', description, { screenshotPath });
}

/** Types the six-digit authenticator code on GOV.UK One Login's enter-authenticator-app-code page. */
export async function handleCompaniesHouseAuthenticatorChallenge(page, totpSecret, screenshotPath = defaultScreenshotPath) {
  if (!totpSecret) {
    throw new Error("TEST_COMPANIES_HOUSE_TOTP_SECRET must be set: the Companies House sandbox sign-in asks for an authenticator code.");
  }

  await test.step("The user enters the GOV.UK One Login authenticator app code", async () => {
    await page.waitForSelector("#code", { state: "visible", timeout: 30000 });
    const totp = new TOTP({ secret: Secret.fromBase32(totpSecret), algorithm: "SHA1", digits: 6, period: 30 });
    await loggedFill(page, "#code", totp.generate(), "GOV.UK One Login authenticator code", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-authenticator-code-entered.png`, readerView: true });
    await clickContinue(page, "Continue after the authenticator code", screenshotPath);
    // The redirect to Companies House happens but the click's own navigation wait can time out,
    // so wait on the address leaving the code page instead of on a load state.
    await page.waitForURL((url) => !url.pathname.endsWith("/enter-authenticator-app-code"), { timeout: 30000, waitUntil: "commit" });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-authenticator-challenge-completed.png`, readerView: true });
  });
}

async function signInWithGovUkOneLogin(page, { userId, password, totpSecret }, screenshotPath) {
  await loggedClick(page, oneLoginLinkSelector, "Go to GOV.UK One Login", { screenshotPath });
  await loggedClick(page, "#sign-in-button", "Sign in to GOV.UK One Login", { screenshotPath });
  await loggedFill(page, "#email", userId, "GOV.UK One Login email address", { screenshotPath });
  await clickContinue(page, "Continue after the email address", screenshotPath);
  await loggedFill(page, "#password", password, "GOV.UK One Login password", { screenshotPath });
  await clickContinue(page, "Continue after the password", screenshotPath);
  await handleCompaniesHouseAuthenticatorChallenge(page, totpSecret, screenshotPath);
}

const passkeySkipSelector = 'button[name="createPasskeyOption"]:has-text("Skip for now")';
const companyAuthCodeSelector = "#auth_code";
const permissionSelector = "#is_auth_confirmed";

// GOV.UK One Login offers a passkey after the authenticator code. The page is skipped, not set up.
async function skipPasskeyOffer(page, screenshotPath) {
  await loggedClick(page, passkeySkipSelector, "Skip setting up a passkey", { screenshotPath });
}

// A scope that names a company adds this page between One Login and the permission page.
async function enterCompanyAuthCode(page, companyAuthCode, screenshotPath) {
  if (!companyAuthCode) {
    throw new Error("Companies House asked for the company authentication code and none was supplied.");
  }
  await loggedFill(page, companyAuthCodeSelector, companyAuthCode, "Company authentication code", { screenshotPath });
  await loggedClick(page, "#submit", "Continue after the company authentication code", { screenshotPath });
}

const companiesHousePages = [
  { name: "oneLoginLink", selector: oneLoginLinkSelector },
  { name: "passkeyOffer", selector: passkeySkipSelector },
  { name: "companyAuthCode", selector: companyAuthCodeSelector },
  { name: "permission", selector: permissionSelector },
];

// Waits for the next page the real sandbox shows and names it. A repeat sign-in can find the One Login
// link, the company code page or the permission page, or return straight to the callback. Companies
// House's own error page is named at once and any other page times out.
async function waitForCompaniesHousePage(page, timeout = 30000) {
  const waits = [
    ...companiesHousePages.map(({ name, selector }) =>
      page
        .locator(selector)
        .first()
        .waitFor({ state: "visible", timeout })
        .then(() => name),
    ),
    page
      .waitForURL((url) => url.pathname.endsWith("/companies-house/filingCallback.html"), { timeout, waitUntil: "commit" })
      .then(() => "callback"),
    page.waitForURL((url) => url.pathname.endsWith("/there-is-a-problem"), { timeout, waitUntil: "commit" }).then(() => "problem"),
  ];
  try {
    return await Promise.any(waits);
  } catch (error) {
    throw error.errors?.[0] ?? error;
  }
}

// Names the page a timeout stopped on: the path and main heading only, because the query string carries codes.
async function describeCurrentPage(page) {
  const { origin, pathname } = new URL(page.url());
  const heading = await page
    .locator("h1")
    .first()
    .innerText({ timeout: 2000 })
    .catch(() => "(no heading)");
  return `${origin}${pathname} heading "${heading.replace(/\s+/g, " ").trim().slice(0, 120)}"`;
}

const maxCompaniesHousePages = 8;

async function authoriseOnRealSandbox(page, credentials, screenshotPath) {
  try {
    for (let pageNumber = 0; pageNumber < maxCompaniesHousePages; pageNumber += 1) {
      const landed = await waitForCompaniesHousePage(page);
      if (landed === "callback") {
        return;
      }
      if (landed === "problem") {
        throw new Error("Companies House showed its technical difficulties page instead of the next sign-in page.");
      }
      if (landed === "oneLoginLink") {
        await signInWithGovUkOneLogin(page, credentials, screenshotPath);
      } else if (landed === "passkeyOffer") {
        await skipPasskeyOffer(page, screenshotPath);
      } else if (landed === "companyAuthCode") {
        await enterCompanyAuthCode(page, credentials.companyAuthCode, screenshotPath);
      } else {
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-authorise-application.png`, readerView: true });
        await loggedClick(page, permissionSelector, "Allow access", { screenshotPath });
        return;
      }
    }
    throw new Error(`Companies House sign-in did not reach the permission page within ${maxCompaniesHousePages} pages.`);
  } catch (error) {
    console.error(`Companies House sign-in stopped on ${await describeCurrentPage(page)}: ${error.message.split("\n")[0]}`);
    throw error;
  }
}

async function authoriseOnSimulator(page, { userId, password, companyAuthCode }, screenshotPath) {
  await loggedFill(page, "#userId", userId, "Companies House email address", { screenshotPath });
  await loggedFill(page, "#password", password, "Companies House password", { screenshotPath });
  await loggedFill(page, "#companyAuthCode", companyAuthCode, "Company authentication code", { screenshotPath });
  await loggedClick(page, "#givePermission", "Give permission", { screenshotPath });
}

export async function authoriseWithCompaniesHouse(page, credentials, screenshotPath = defaultScreenshotPath) {
  await test.step("The user signs in to Companies House and grants permission", async () => {
    await page.waitForLoadState("networkidle");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-authorise-with-companies-house.png`, readerView: true });
    await page
      .locator(`${oneLoginLinkSelector}, #userId, ${companyAuthCodeSelector}, ${permissionSelector}`)
      .first()
      .waitFor({ state: "visible", timeout: 15000 });
    const startUrl = page.url();
    if (await page.locator("#userId").count()) {
      await authoriseOnSimulator(page, credentials, screenshotPath);
    } else {
      await authoriseOnRealSandbox(page, credentials, screenshotPath);
    }
    await page.waitForURL((url) => url.href !== startUrl && !/\/oauth2\/|signin\.account\.gov\.uk/.test(url.href), {
      timeout: 30000,
      waitUntil: "commit",
    });
    await page.waitForLoadState("networkidle");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-authorise-with-companies-house.png`, readerView: true });
  });
}

export async function submitFiling(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user reviews and files the change with Companies House", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submit-filing.png`, readerView: true });
    await loggedClick(page, "#submitFilingBtn", "File with Companies House", { screenshotPath });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-submit-filing.png`, readerView: true });
  });
}

export async function verifyFilingAccepted(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the filing accepted", async () => {
    await expect(page.locator("#resultView")).toBeVisible({ timeout: 20000 });
    await askCompaniesHouseAgainWhilePending(page, page.locator("#filingResult", { hasText: "accepted" }), "#checkAgainBtn", 20000);
    await expect(page.locator("#filingResult")).toContainText("accepted", { timeout: 20000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-filing-accepted.png`, readerView: true });
  });
}

export async function verifyValidationErrorShown(page, expectedFragment, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees a validation error naming "${expectedFragment}"`, async () => {
    await expect(page.locator("#validationErrors")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("#validationErrors")).toContainText(expectedFragment, { timeout: 20000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-validation-error-shown.png`, readerView: true });
  });
}
