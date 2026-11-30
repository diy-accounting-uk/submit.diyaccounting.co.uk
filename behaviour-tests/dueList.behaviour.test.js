// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/dueList.behaviour.test.js

import { expect } from "@playwright/test";
import { test } from "./helpers/playwrightTestWithout.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  createHmrcTestUser,
  getEnvVarAndLog,
  isSyntheticMode,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import {
  acceptCookiesHmrc,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn } from "./steps/behaviour-steps.js";
import { clickLogIn, loginWithCognitoOrMockAuth, verifyLoggedInStatus } from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, ensureBundleViaPassApi, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import { REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env" }); // Not checked in, real credentials for the ci/prod lanes

const screenshotPath = "target/behaviour-test-results/screenshots/due-list-behaviour-test";

const originalEnv = { ...process.env };

const envFilePath = getEnvVarAndLog("envFilePath", "DIY_SUBMIT_ENV_FILEPATH", null);
const httpServerPort = getEnvVarAndLog("serverPort", "TEST_SERVER_HTTP_PORT", 3000);
const runTestServer = getEnvVarAndLog("runTestServer", "TEST_SERVER_HTTP", null);
const runMockOAuth2 = getEnvVarAndLog("runMockOAuth2", "TEST_MOCK_OAUTH2", null);
const testAuthProvider = getEnvVarAndLog("testAuthProvider", "TEST_AUTH_PROVIDER", null);
const testAuthUsername = getEnvVarAndLog("testAuthUsername", "TEST_AUTH_USERNAME", null);
const testAuthPassword = getEnvVarAndLog("testAuthPassword", "TEST_AUTH_PASSWORD", null);
const baseUrl = getEnvVarAndLog("baseUrl", "DIY_SUBMIT_BASE_URL", null);
const runDynamoDb = getEnvVarAndLog("runDynamoDb", "TEST_DYNAMODB", null);
const bundleTableName = getEnvVarAndLog("bundleTableName", "BUNDLE_DYNAMODB_TABLE_NAME", null);
const hmrcApiRequestsTableName = getEnvVarAndLog("hmrcApiRequestsTableName", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", null);
const receiptsTableName = getEnvVarAndLog("receiptsTableName", "RECEIPTS_DYNAMODB_TABLE_NAME", null);
const hmrcTestVatNumber = getEnvVarAndLog("hmrcTestVatNumber", "TEST_HMRC_VAT_NUMBER", null);
const hmrcTestUsername = getEnvVarAndLog("hmrcTestUsername", "TEST_HMRC_USERNAME", null);
const hmrcTestPassword = getEnvVarAndLog("hmrcTestPassword", "TEST_HMRC_PASSWORD", null);

// The first company of the simulator's register.
const companyNumber = REGISTER_COMPANY_NUMBERS[0];

// The HMRC test user the run signs in as: the one the environment names, or one made in HMRC's sandbox.
async function hmrcTestUser(serviceNames = ["mtd-vat"]) {
  if (hmrcTestUsername && !serviceNames.includes("mtd-income-tax")) {
    return { userId: hmrcTestUsername, password: hmrcTestPassword, vrn: hmrcTestVatNumber };
  }
  const clientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
  const clientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
  if (!clientId || !clientSecret)
    throw new Error("HMRC_SANDBOX_CLIENT_ID and HMRC_SANDBOX_CLIENT_SECRET are needed to make an HMRC test user");
  return createHmrcTestUser(clientId, clientSecret, { serviceNames });
}

async function signIn(page, bundleName) {
  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) await ensureBundlePresent(page, bundleName, screenshotPath, { testPass: true });
}

let mockOAuth2Process;
let serverProcess;
let dynamoControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "dueListBehaviour" });
});

test.beforeAll(async () => {
  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }
  process.env = { ...originalEnv };
  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);
});

test.afterAll(async () => {
  if (serverProcess) serverProcess.kill();
  if (mockOAuth2Process) mockOAuth2Process.kill();
  try {
    await dynamoControl?.stop?.();
  } catch {}
});

test("Click through: sign in, add a company to the due list, see its rows, and open the accounts form from File this", async ({ page }) => {
  addOnPageLogging(page);

  await signIn(page, "Resident Ltd");

  await test.step("The user opens the due list and adds a company from a search", async () => {
    await page.goto(new URL("due.html", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#businessesView")).toBeVisible({ timeout: 20000 });
    await page.fill("#companyQuery", companyNumber);
    await page.click("#companySearchBtn");
    const add = page.locator(`#companyResults [data-company="${companyNumber}"]`);
    await expect(add).toBeVisible({ timeout: 20000 });
    await add.click();
    await page.screenshot({ path: `${screenshotPath}/01-company-added.png`, fullPage: true });
  });

  await test.step("The company's accounts, confirmation statement, return and payment rows are listed", async () => {
    for (const type of ["accounts", "confirmation-statement", "ct600", "ct-payment"]) {
      await expect(page.locator(`#dueRows tr[data-row-type="${type}"]`).first()).toBeVisible({ timeout: 20000 });
    }
    await expect(page.locator('#dueRows tr[data-row-type="accounts"]').first()).toContainText("Read from Companies House on");
    await page.screenshot({ path: `${screenshotPath}/02-company-rows.png`, fullPage: true });
  });

  await test.step("File this opens the accounts form with the company filled in", async () => {
    const fileThis = page.locator('#dueRows tr[data-row-type="accounts"] a[data-next-step="file"]').first();
    await expect(fileThis).toBeVisible();
    await fileThis.click();
    await expect(page).toHaveURL(new RegExp(`companyNumber=${companyNumber}`));
    await page.screenshot({ path: `${screenshotPath}/03-accounts-form.png`, fullPage: true });
  });
});

test("Click through: add a VAT business, give its VAT number, sign in to HMRC from the due list, and see HMRC's dates stored", async ({
  page,
}) => {
  addOnPageLogging(page);
  const hmrcUser = await hmrcTestUser();
  await signIn(page, "Day pass");

  await test.step("The user adds a VAT business by name and gives its VAT number, which stays in the browser", async () => {
    await page.goto(new URL("due.html", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#businessesView")).toBeVisible({ timeout: 20000 });
    await page.fill("#businessLabel", "Shop VAT");
    await page.selectOption("#businessKind", "vat");
    await page.click("#addLabelBtn");
    const vrnInput = page.locator(".due-vrn input");
    await expect(vrnInput).toBeVisible({ timeout: 20000 });
    await vrnInput.fill(hmrcUser.vrn);
    await page.locator('.due-vrn [data-action="vrn"]').click();
    await expect(page.locator("#hmrcSignInBtn")).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: `${screenshotPath}/04-hmrc-sign-in-offered.png`, fullPage: true });
  });

  await test.step("The user signs in to HMRC and comes back to the due list, which reads and stores the VAT dates", async () => {
    await page.click("#hmrcSignInBtn");
    // The sign-in builds HMRC's address before it leaves the page; a screenshot taken meanwhile fails.
    await page.waitForURL((url) => !url.pathname.endsWith("/due.html"), { waitUntil: "load", timeout: 30000 });
    await acceptCookiesHmrc(page, screenshotPath);
    await goToHmrcAuth(page, screenshotPath);
    await initHmrcAuth(page, screenshotPath);
    await fillInHmrcAuth(page, hmrcUser.userId, hmrcUser.password, screenshotPath);
    await submitHmrcAuth(page, screenshotPath);
    const stored = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/due-list/rows", { timeout: 120000 });
    await grantPermissionHmrcAuth(page, screenshotPath);
    await page.waitForURL(/\/due\.html/, { timeout: 60000 });
    expect((await stored).status()).toBe(200);
    await expect(page.locator("#hmrcSignIn")).toHaveCount(0);
    await expect(page.locator("[data-vrn-held]")).toBeVisible();
    await page.screenshot({ path: `${screenshotPath}/05-vat-rows-read.png`, fullPage: true });
  });
});

test("Click through: add a sole trader in Making Tax Digital for Income Tax, give the National Insurance number, sign in to HMRC, and see HMRC's dates stored", async ({
  page,
}) => {
  addOnPageLogging(page);
  const hmrcUser = await hmrcTestUser(["mtd-vat", "mtd-income-tax"]);
  await signIn(page, "Day pass");
  // The Income Tax read needs the resident bundle, granted through the admin pass API as the Income Tax journeys do.
  await ensureBundleViaPassApi(page, "resident-pro", screenshotPath, { testPass: true });

  await test.step("The user adds a sole trader and gives the National Insurance number, which stays in the browser", async () => {
    await page.goto(new URL("due.html", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#businessesView")).toBeVisible({ timeout: 20000 });
    await page.fill("#businessLabel", "Me, sole trader");
    await page.selectOption("#businessKind", "sole-trader");
    await page.check("#businessItsa");
    await page.click("#addLabelBtn");
    await expect(page.locator('#dueRows tr[data-row-type="itsa-quarterly-update"]').first()).toBeVisible({ timeout: 20000 });
    const ninoInput = page.locator(".due-nino input");
    await expect(ninoInput).toBeVisible({ timeout: 20000 });
    await ninoInput.fill(hmrcUser.nino);
    await page.locator('.due-nino [data-action="nino"]').click();
    await expect(page.locator("#hmrcSignInBtn")).toBeVisible({ timeout: 20000 });
  });

  await test.step("The user signs in to HMRC and comes back to the due list, which reads and stores the Income Tax dates", async () => {
    await page.click("#hmrcSignInBtn");
    // The sign-in builds HMRC's address before it leaves the page; a screenshot taken meanwhile fails.
    await page.waitForURL((url) => !url.pathname.endsWith("/due.html"), { waitUntil: "load", timeout: 30000 });
    await acceptCookiesHmrc(page, screenshotPath);
    await goToHmrcAuth(page, screenshotPath);
    await initHmrcAuth(page, screenshotPath);
    await fillInHmrcAuth(page, hmrcUser.userId, hmrcUser.password, screenshotPath);
    await submitHmrcAuth(page, screenshotPath);
    const stored = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/due-list/rows", { timeout: 120000 });
    await grantPermissionHmrcAuth(page, screenshotPath);
    await page.waitForURL(/\/due\.html/, { timeout: 60000 });
    expect((await stored).status()).toBe(200);
    await expect(page.locator("[data-nino-held]")).toBeVisible();
    await page.screenshot({ path: `${screenshotPath}/06-income-tax-rows-read.png`, fullPage: true });
  });
});
