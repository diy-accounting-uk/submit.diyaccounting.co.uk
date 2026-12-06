// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/itsaIncome.behaviour.test.js

import { test } from "./helpers/playwrightTestWithout.js";
import { expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  createHmrcTestUser,
  getEnvVarAndLog,
  isSyntheticMode,
  loggedClick,
  loggedFill,
  loggedSelectOption,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
  saveHmrcTestUserToFiles,
  takeScreenshot,
  timestamp,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn, goToHomePageUsingMainNav } from "./steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  logOutAndExpectToBeLoggedOut,
  verifyLoggedInStatus,
} from "./steps/behaviour-login-steps.js";
import { ensureBundleViaPassApi } from "./steps/behaviour-bundle-steps.js";
import { waitForSuccessOrError } from "./helpers/waitForSuccessOrError.js";
import {
  acceptCookiesHmrc,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { exportAllTables } from "./helpers/dynamodb-export.js";
import {
  assertHmrcApiRequestExists,
  assertConsistentHashedSub,
  assertEssentialFraudPreventionHeadersPresent,
  assertFraudPreventionHeaders,
  intentionallyNotSuppliedHeaders,
} from "./helpers/dynamodb-assertions.js";
import {
  appendTraceparentTxt,
  appendUserSubTxt,
  appendHashedUserSubTxt,
  deleteTraceparentTxt,
  deleteUserSubTxt,
  deleteHashedUserSubTxt,
  extractUserSubFromLocalStorage,
} from "./helpers/fileHelper.js";

dotenvConfigIfNotBlank({ path: ".env" }); // Not checked in, HMRC API credentials

const screenshotPath = "target/behaviour-test-results/screenshots/itsa-income-behaviour-test";

const originalEnv = { ...process.env };

const envFilePath = getEnvVarAndLog("envFilePath", "DIY_SUBMIT_ENV_FILEPATH", null);
const envName = getEnvVarAndLog("envName", "ENVIRONMENT_NAME", "local");
const httpServerPort = getEnvVarAndLog("serverPort", "TEST_SERVER_HTTP_PORT", 3000);
const runTestServer = getEnvVarAndLog("runTestServer", "TEST_SERVER_HTTP", null);
const runMockOAuth2 = getEnvVarAndLog("runMockOAuth2", "TEST_MOCK_OAUTH2", null);
const testAuthProvider = getEnvVarAndLog("testAuthProvider", "TEST_AUTH_PROVIDER", null);
const testAuthUsername = getEnvVarAndLog("testAuthUsername", "TEST_AUTH_USERNAME", null);
const testAuthPassword = getEnvVarAndLog("testAuthPassword", "TEST_AUTH_PASSWORD", null);
const baseUrl = getEnvVarAndLog("baseUrl", "DIY_SUBMIT_BASE_URL", null);
const hmrcTestNino = getEnvVarAndLog("hmrcTestNino", "TEST_HMRC_NINO", null);
const hmrcTestUsername = getEnvVarAndLog("hmrcTestUsername", "TEST_HMRC_USERNAME", null);
const hmrcTestPassword = getEnvVarAndLog("hmrcTestPassword", "TEST_HMRC_PASSWORD", null);
const runDynamoDb = getEnvVarAndLog("runDynamoDb", "TEST_DYNAMODB", null);
const bundleTableName = getEnvVarAndLog("bundleTableName", "BUNDLE_DYNAMODB_TABLE_NAME", null);
const hmrcApiRequestsTableName = getEnvVarAndLog("hmrcApiRequestsTableName", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", null);
const receiptsTableName = getEnvVarAndLog("receiptsTableName", "RECEIPTS_DYNAMODB_TABLE_NAME", null);
// Enable fraud prevention header validation in synthetic mode (required for HMRC API compliance testing)
const runFraudPreventionHeaderValidation = isSyntheticMode();

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;

test.setTimeout(1200_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "itsaIncomeBehaviour" });
});

test.beforeAll(async ({ page }, testInfo) => {
  console.log("Starting beforeAll hook...");

  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = {
    ...originalEnv,
  };

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });
  deleteUserSubTxt(outputDir);
  deleteHashedUserSubTxt(outputDir);
  deleteTraceparentTxt(outputDir);

  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  console.log("beforeAll hook completed successfully");
});

test.afterAll(async () => {
  if (serverProcess) {
    serverProcess.kill();
  }
  if (mockOAuth2Process) {
    mockOAuth2Process.kill();
  }
  try {
    await dynamoControl?.stop?.();
  } catch {}
});

test.afterEach(async ({ page }, testInfo) => {
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });
  appendUserSubTxt(outputDir, testInfo, userSub);
  await appendHashedUserSubTxt(outputDir, testInfo, userSub);
  appendTraceparentTxt(outputDir, testInfo, observedTraceparent);
});

async function waitForIncomeYear(page, description) {
  await waitForSuccessOrError(page, { successSelector: "#incomeYear", description, timeout: 450_000, screenshotPath });
  await expect(page.locator("#incomeYear")).toBeVisible();
}

// A write reloads the year; the saved line says what HMRC now has.
async function expectSaved(page, text) {
  await expect(page.locator("#incomeSaved")).toContainText(text, { timeout: 120_000 });
  await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-saved.png`, readerView: true });
}

test("Click through: Send ITSA other income to HMRC", async ({ page }, testInfo) => {
  const testUrl = baseUrl;

  addOnPageLogging(page);

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  page.on("response", (response) => {
    try {
      if (observedTraceparent) return;
      const headers = response.headers?.() ?? {};
      const h = typeof headers === "function" ? headers() : headers;
      const tp = (h && (h["traceparent"] || h["Traceparent"])) || null;
      if (tp) {
        observedTraceparent = tp;
      }
    } catch (_e) {
      // ignore header parsing errors
    }
  });

  /* ************************* */
  /* HMRC TEST USER CREATION   */
  /* ************************* */

  let testUsername = hmrcTestUsername;
  let testPassword = hmrcTestPassword;
  let testNino = hmrcTestNino;

  if (!hmrcTestUsername) {
    console.log("[HMRC Test User] Synthetic mode detected without full credentials - creating test user");
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;

    if (!hmrcClientId) {
      throw new Error("HMRC_SANDBOX_CLIENT_ID or HMRC_CLIENT_ID is required to create test users");
    }
    if (!hmrcClientSecret) {
      throw new Error("HMRC_SANDBOX_CLIENT_SECRET or HMRC_CLIENT_SECRET is required to create test users");
    }

    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, {
      serviceNames: ["mtd-vat", "mtd-income-tax"],
    });

    testUsername = testUser.userId;
    testPassword = testUser.password;
    testNino = testUser.nino;

    if (!testNino) {
      throw new Error("HMRC test user creation did not return a nino for the mtd-income-tax service");
    }

    const repoRoot = path.resolve(process.cwd());
    saveHmrcTestUserToFiles(testUser, outputDir, repoRoot);
  }

  /* ****** */
  /*  HOME  */
  /* ****** */

  await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);

  /* ******* */
  /*  LOGIN  */
  /* ******* */

  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);

  /* ********* */
  /*  BUNDLES  */
  /* ********* */

  await ensureBundleViaPassApi(page, "resident-pro", screenshotPath, { testPass: true });
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ******************** */
  /*  LOAD THE TAX YEAR   */
  /* ******************** */

  // The sandbox keeps what a test user sends only under STATEFUL; a live account sends no scenario.
  const testScenario = isSyntheticMode() ? "STATEFUL" : null;
  const taxYear = "2025-26";

  await test.step("The user opens the other income page and loads a tax year", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/income.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await expect(page.locator("#incomeLoadForm")).toBeVisible();
    await loggedFill(page, "#nino", testNino, "Entering National Insurance number", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    if (testScenario || runFraudPreventionHeaderValidation) {
      await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      await expect(page.locator("#developerSection")).toBeVisible({ timeout: 5000 });
      if (testScenario) await loggedSelectOption(page, "#testScenario", testScenario, "a developer test scenario", { screenshotPath });
      if (runFraudPreventionHeaderValidation) await page.locator("#runFraudPreventionHeaderValidation").check();
    }
    // The first load leaves for HMRC's sign-in; wait for that page before the sign-in steps read it.
    // The simulator's page commits at /oauth/authorize; HMRC's sandbox redirects from there to
    // /oauth/start, which is the page that loads.
    await Promise.all([
      page.waitForURL(/\/oauth\/(authorize|start)/, { timeout: 30_000 }),
      loggedClick(page, "#loadBtn", "Loading the other income", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
  });

  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  await waitForIncomeYear(page, "the year's other income");

  /* ************************************************* */
  /*  DIVIDENDS, SAVINGS, A JOB AND A FOREIGN PENSION  */
  /* ************************************************* */

  await test.step("The user sends the year's UK dividends", async () => {
    await loggedFill(page, "#ukDividends", "1200", "Entering dividends from UK companies", { screenshotPath });
    await loggedClick(page, "#saveDividendsBtn", "Sending the dividends to HMRC", { screenshotPath });
    await expectSaved(page, "HMRC has your dividends.");
    await expect(page.locator("#dividendsHeld")).toContainText("£1,200.00");
  });

  const accountName = "Halifax savings";
  await test.step("The user adds a savings account and sends its interest", async () => {
    await loggedFill(page, "#accountName", accountName, "Entering the savings account's name", { screenshotPath });
    await loggedClick(page, "#addAccountBtn", "Adding the savings account", { screenshotPath });
    await expectSaved(page, `HMRC has your savings account ${accountName}.`);
    const account = page.locator(".savings-account", { hasText: accountName });
    await account.locator("input").first().fill("88.40");
    await account.getByRole("button", { name: "Send this account's interest to HMRC" }).click();
    await expectSaved(page, `HMRC has the interest on ${accountName}.`);
  });

  const employerName = "Calder Joinery";
  await test.step("The user adds a job HMRC does not show, sends its pay, and deletes it", async () => {
    await loggedFill(page, "#employerName", employerName, "Entering the employer's name", { screenshotPath });
    await loggedFill(page, "#employmentStartDate", `${taxYear.slice(0, 4)}-09-01`, "Entering the start date", { screenshotPath });
    await loggedClick(page, "#addEmploymentBtn", "Adding the job", { screenshotPath });
    await expectSaved(page, `HMRC has your job at ${employerName}.`);
    const job = page.locator(".employment", { hasText: employerName });
    await job.locator("input").nth(0).fill("4000");
    await job.locator("input").nth(1).fill("320");
    await job.getByLabel("No", { exact: true }).check();
    await job.getByRole("button", { name: "Send this job's pay to HMRC" }).click();
    await expectSaved(page, `HMRC has your pay from ${employerName}.`);
    await page.locator(".employment", { hasText: employerName }).getByRole("button", { name: "Delete this job" }).click();
    await page
      .getByRole("group", { name: `Confirm deleting your job at ${employerName}` })
      .getByRole("button", { name: "Yes, delete" })
      .click();
    await expectSaved(page, `HMRC no longer holds your job at ${employerName}.`);
  });

  await test.step("The user sends a foreign pension and deletes it", async () => {
    await loggedFill(page, "#pensionCountry", "ESP", "Entering the country code", { screenshotPath });
    await loggedFill(page, "#pensionTaxable", "5000", "Entering the taxable amount", { screenshotPath });
    await loggedClick(page, "#savePensionsBtn", "Sending the foreign pension to HMRC", { screenshotPath });
    await expectSaved(page, "HMRC has your foreign pension.");
    await loggedClick(page, "#deletePensionsBtn", "Deleting the pensions record", { screenshotPath });
    await page
      .getByRole("group", { name: "Confirm deleting the foreign pensions and overseas contributions" })
      .getByRole("button", { name: "Yes, delete" })
      .click();
    await expectSaved(page, "HMRC no longer holds foreign pensions or overseas pension contributions for this year.");
  });

  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ****************** */
  /*  Extract user sub  */
  /* ****************** */

  userSub = await extractUserSubFromLocalStorage(page, testInfo);

  /* ********* */
  /*  LOG OUT  */
  /* ********* */

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);

  /* ****************** */
  /*  TEST CONTEXT JSON */
  /* ****************** */

  const testContext = {
    testId: "itsaIncomeBehaviour",
    name: testInfo.title,
    title: "Send ITSA other income (HMRC: Dividends, Savings, Employments and Pensions Income)",
    description:
      "Loads a tax year's other income, sends dividends, a savings account and its interest, a job and its pay, and a foreign pension.",
    hmrcApis: [
      { url: "/api/v1/hmrc/itsa/dividends", method: "PUT" },
      { url: "/api/v1/hmrc/itsa/savings-accounts", method: "POST" },
      { url: "/api/v1/hmrc/itsa/savings", method: "PUT" },
      { url: "/api/v1/hmrc/itsa/employments", method: "POST" },
      { url: "/api/v1/hmrc/itsa/employment-pay", method: "PUT" },
      { url: "/api/v1/hmrc/itsa/employments", method: "DELETE" },
      { url: "/api/v1/hmrc/itsa/pensions-income", method: "PUT" },
      { url: "/api/v1/hmrc/itsa/pensions-income", method: "DELETE" },
      { url: "/test/fraud-prevention-headers/validate", method: "GET" },
    ],
    env: {
      envName,
      baseUrl,
      serverPort: httpServerPort,
      runTestServer,
      runMockOAuth2,
      testAuthProvider,
      testAuthUsername,
      bundleTableName,
      hmrcApiRequestsTableName,
      receiptsTableName,
      runDynamoDb,
    },
    testData: {
      hmrcTestUsername: testUsername,
      hmrcTestPassword: testPassword ? "***MASKED***" : "<not provided>",
      testUserGenerated: isSyntheticMode() && !hmrcTestUsername,
      taxYear,
      userSub,
      observedTraceparent,
      testUrl,
      isSyntheticMode: isSyntheticMode(),
      intentionallyNotSuppliedHeaders,
    },
    artefactsDir: outputDir,
    screenshotPath,
    testStartTime: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(path.join(outputDir, "testContext.json"), JSON.stringify(testContext, null, 2), "utf-8");
  } catch (_e) {}

  /* **************** */
  /*  EXPORT DYNAMODB */
  /* **************** */

  if (runDynamoDb === "run" || runDynamoDb === "useExisting") {
    console.log("[DynamoDB Export]: Starting export of all tables...");
    try {
      const exportResults = await exportAllTables(
        outputDir,
        dynamoControl.endpoint,
        {
          bundleTableName,
          hmrcApiRequestsTableName,
          receiptsTableName,
        },
        userSub,
      );
      console.log("[DynamoDB Export]: Export completed:", exportResults);
    } catch (error) {
      console.error("[DynamoDB Export]: Failed to export tables:", error);
    }
  }

  /* ********************************** */
  /*  ASSERT DYNAMODB HMRC API REQUESTS */
  /* ********************************** */

  if (runDynamoDb === "run" || runDynamoDb === "useExisting") {
    const hmrcApiRequestsFile = path.join(outputDir, "hmrc-api-requests.jsonl");

    const oauthRequests = assertHmrcApiRequestExists(hmrcApiRequestsFile, "POST", "/oauth/token", "OAuth token exchange");
    console.log(`[DynamoDB Assertions]: Found ${oauthRequests.length} OAuth token exchange request(s)`);

    const postRequests = assertHmrcApiRequestExists(
      hmrcApiRequestsFile,
      "POST",
      `/individuals/savings-income/uk-accounts/${testNino}`,
      "ITSA savings account add",
    );
    expect(postRequests.length).toBeGreaterThan(0);
    postRequests.forEach((postRequest, index) => {
      assertEssentialFraudPreventionHeadersPresent(postRequest, `POST savings account request ${index + 1}`);
    });

    if (runFraudPreventionHeaderValidation) {
      await assertFraudPreventionHeaders(hmrcApiRequestsFile, true, true, false, userSub);
    }

    const hashedSubs = await assertConsistentHashedSub(hmrcApiRequestsFile, "ITSA other income test", {
      filterByUserSub: userSub,
    });
    console.log(`[DynamoDB Assertions]: Found ${hashedSubs.length} unique hashedSub value(s): ${hashedSubs.join(", ")}`);
  }
});
