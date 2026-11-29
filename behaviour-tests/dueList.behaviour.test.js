// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/dueList.behaviour.test.js

import { expect } from "@playwright/test";
import { test } from "./helpers/playwrightTestWithout.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  getEnvVarAndLog,
  isSyntheticMode,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn } from "./steps/behaviour-steps.js";
import { clickLogIn, loginWithCognitoOrMockAuth, verifyLoggedInStatus } from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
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

// The first company of the simulator's register.
const companyNumber = REGISTER_COMPANY_NUMBERS[0];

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

  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) await ensureBundlePresent(page, "Resident Ltd", screenshotPath, { testPass: true });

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
