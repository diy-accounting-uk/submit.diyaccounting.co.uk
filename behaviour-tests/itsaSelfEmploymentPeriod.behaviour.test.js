// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/itsaSelfEmploymentPeriod.behaviour.test.js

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
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
  saveHmrcTestUserToFiles,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn, goToHomePageUsingMainNav } from "./steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  logOutAndExpectToBeLoggedOut,
  verifyLoggedInStatus,
} from "./steps/behaviour-login-steps.js";
import { ensureBundleViaPassApi } from "./steps/behaviour-bundle-steps.js";
import {
  fillInItsaBusinessDetails,
  fillInItsaSelfEmploymentPeriod,
  initItsaBusinessDetails,
  initItsaSelfEmploymentPeriod,
  submitItsaBusinessDetailsForm,
  submitItsaSelfEmploymentPeriodForm,
  verifyItsaBusinessDetailsResults,
  verifyItsaSelfEmploymentPeriodResults,
} from "./steps/behaviour-hmrc-itsa-steps.js";
import {
  acceptCookiesHmrc,
  completeHmrcReauthIfPresented,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { dropBookOnForm, writeFixtureBookFile } from "./steps/behaviour-books-import-steps.js";
import { exportAllTables } from "./helpers/dynamodb-export.js";
import {
  assertHmrcApiRequestExists,
  assertConsistentHashedSub,
  assertEssentialFraudPreventionHeadersPresent,
  countHmrcApiRequestValues,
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

const screenshotPath = "target/behaviour-test-results/screenshots/itsa-self-employment-period-behaviour-test";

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
// The two forced HTTP 500 scenarios below are implemented only by our own HTTP simulator
// (app/http-simulator/scenarios/itsa-self-employment-period.js), not by the real HMRC sandbox.
// isSyntheticMode() can't tell the two apart, so use TEST_HTTP_SIMULATOR (only .env.simulator
// sets it to "run") to gate the simulator-only scenarios out of any lane that talks to the
// real sandbox.
const usingHttpSimulator = getEnvVarAndLog("usingHttpSimulator", "TEST_HTTP_SIMULATOR", null) === "run";

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;

test.setTimeout(1200_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "itsaSelfEmploymentPeriodBehaviour" });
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

/**
 * Read the businessId of the first business row from the Business Details results table
 * already displayed on the page. Every self-employment endpoint after Business Details
 * needs this id - it is never guessed or hardcoded.
 */
async function readFirstBusinessId(page) {
  const rowLocator = page.locator("#businessDetailsTable table tbody tr");
  const rowCount = await rowLocator.count();
  if (rowCount === 0) return null;
  return (await rowLocator.first().locator("td").nth(2).innerText()).trim();
}

async function requestAndVerifyPeriodFiling(page, periodQuery) {
  await initItsaSelfEmploymentPeriod(page, screenshotPath);
  await fillInItsaSelfEmploymentPeriod(page, { ...periodQuery, runFraudPreventionHeaderValidation }, screenshotPath);
  await submitItsaSelfEmploymentPeriodForm(page, screenshotPath);
  await verifyItsaSelfEmploymentPeriodResults(page, periodQuery, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);
}

test("Click through: File an ITSA Quarterly Update with HMRC", async ({ page }, testInfo) => {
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

  // HMRC obligations and business ids are unpredictable - never hardcode either. The run's
  // own test user, minted with both mtd-vat and mtd-income-tax, supplies a NINO; the
  // businessId comes from a real Business Details read further down.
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

  /* ***************************************** */
  /*  GET BUSINESS DETAILS - NEEDED FOR businessId  */
  /* ***************************************** */

  await initItsaBusinessDetails(page, screenshotPath);
  await fillInItsaBusinessDetails(page, { hmrcNino: testNino, runFraudPreventionHeaderValidation }, screenshotPath);
  await submitItsaBusinessDetailsForm(page, screenshotPath);

  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  await verifyItsaBusinessDetailsResults(page, screenshotPath);
  const businessId = await readFirstBusinessId(page);
  if (!businessId) {
    throw new Error("Business Details returned no businesses - cannot file a quarterly update without a businessId");
  }
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ******************************* */
  /*  FILE A QUARTERLY UPDATE        */
  /* ******************************* */

  await initItsaSelfEmploymentPeriod(page, screenshotPath);
  await fillInItsaSelfEmploymentPeriod(
    page,
    {
      hmrcNino: testNino,
      businessId,
      taxYear: "2024-25",
      periodStartDate: "2024-04-06",
      periodEndDate: "2024-07-05",
      turnover: 1000,
      runFraudPreventionHeaderValidation,
    },
    screenshotPath,
  );
  await submitItsaSelfEmploymentPeriodForm(page, screenshotPath);
  // The quarterly update needs write:self-assessment; Business Details above only granted
  // read:self-assessment, so this click just cleared that token and asked HMRC for a wider one.
  await completeHmrcReauthIfPresented(page, testUsername, testPassword, screenshotPath);

  await verifyItsaSelfEmploymentPeriodResults(page, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ***************************************** */
  /*  FILE WITH TEST SCENARIOS  */
  /* ***************************************** */
  if (isSyntheticMode()) {
    /**
     * Self Employment Business v5.0 sandbox scenarios (see _developers/hmrc/ITSA_SPIKE.md and
     * the OpenAPI spec's create-period-summary description)
     */
    await requestAndVerifyPeriodFiling(page, {
      hmrcNino: testNino,
      businessId,
      taxYear: "2023-24",
      periodStartDate: "2023-04-06",
      periodEndDate: "2023-07-05",
      turnover: 500,
      testScenario: "OVERLAPPING_PERIOD",
    });
    await requestAndVerifyPeriodFiling(page, {
      hmrcNino: testNino,
      businessId,
      taxYear: "2023-24",
      periodStartDate: "2023-04-06",
      periodEndDate: "2023-07-05",
      turnover: 500,
      testScenario: "NOT_FOUND",
    });

    // Custom forced error scenarios are simulator-only (see the usingHttpSimulator comment
    // above) - the real HMRC sandbox rejects these Gov-Test-Scenario values with a 400, so
    // only run them against our own simulator.
    if (usingHttpSimulator) {
      await requestAndVerifyPeriodFiling(page, {
        hmrcNino: testNino,
        businessId,
        taxYear: "2023-24",
        periodStartDate: "2023-04-06",
        periodEndDate: "2023-07-05",
        turnover: 500,
        testScenario: "SUBMIT_API_HTTP_500",
      });
      await requestAndVerifyPeriodFiling(page, {
        hmrcNino: testNino,
        businessId,
        taxYear: "2023-24",
        periodStartDate: "2023-04-06",
        periodEndDate: "2023-07-05",
        turnover: 500,
        testScenario: "SUBMIT_HMRC_API_HTTP_500",
      });
    }
  }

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
    testId: "itsaSelfEmploymentPeriodBehaviour",
    name: testInfo.title,
    title: "File an ITSA Quarterly Update (HMRC: Self Employment Business POST)",
    description: "Creates a self-employment period summary with HMRC and verifies the result flows in the UI.",
    hmrcApis: [
      { url: "/api/v1/hmrc/itsa/business/details", method: "GET" },
      { url: "/api/v1/hmrc/itsa/self-employment/period", method: "POST" },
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
      businessId,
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

  /* ****************** */
  /*  FIGURES (SCREENSHOTS) */
  /* ****************** */

  const { selectKeyScreenshots, copyScreenshots, generateFiguresMetadata, writeFiguresJson } = await import("./helpers/figures-helper.js");

  const keyScreenshotPatterns = [
    "00.*focus.*submitting.*self-employment.*period.*form",
    "01.*self-employment-period-submit",
    "02.*self-employment-period-results",
    "00.*focus.*a.*developer.*test.*scenario",
  ];

  const screenshotDescriptions = {
    "00.*focus.*submitting.*self-employment.*period.*form": "Filling in the quarterly update form",
    "01.*self-employment-period-submit": "Submitting the quarterly update form",
    "02.*self-employment-period-results": "Viewing the quarterly update result",
    "00.*focus.*a.*developer.*test.*scenario": "Submitting the quarterly update form with a test scenario",
  };

  const selectedScreenshots = selectKeyScreenshots(screenshotPath, keyScreenshotPatterns, 5);
  console.log(`[Figures]: Selected ${selectedScreenshots.length} key screenshots from ${screenshotPath}`);

  const copiedScreenshots = copyScreenshots(screenshotPath, outputDir, selectedScreenshots);
  console.log(`[Figures]: Copied ${copiedScreenshots.length} screenshots to ${outputDir}`);

  const figures = generateFiguresMetadata(copiedScreenshots, screenshotDescriptions);
  writeFiguresJson(outputDir, figures);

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

    const periodRequests = assertHmrcApiRequestExists(
      hmrcApiRequestsFile,
      "POST",
      `/individuals/business/self-employment/${testNino}/${businessId}/period`,
      "ITSA self-employment period creation",
    );
    console.log(`[DynamoDB Assertions]: Found ${periodRequests.length} ITSA self-employment period POST request(s)`);

    expect(periodRequests.length).toBeGreaterThan(0);
    let http200OkResults = 0;
    periodRequests.forEach((periodRequest, index) => {
      assertEssentialFraudPreventionHeadersPresent(periodRequest, `POST self-employment period request ${index + 1}`);
      http200OkResults += countHmrcApiRequestValues(periodRequest, {
        "httpRequest.method": "POST",
        "httpResponse.statusCode": 200,
      });
    });

    console.log("[DynamoDB Assertions]: ITSA Self-Employment Period POST request results summary:");
    console.log(`  HTTP 200 OK: ${http200OkResults}`);
    // 1 = the initial filing. OVERLAPPING_PERIOD and NOT_FOUND return a 400/404 instead. The
    // two forced-500 scenarios never reach hmrcHttpPost, so they never appear in this table.
    expect(http200OkResults).toBe(1);

    if (runFraudPreventionHeaderValidation) {
      await assertFraudPreventionHeaders(hmrcApiRequestsFile, true, true, false, userSub);
    }

    const hashedSubs = await assertConsistentHashedSub(hmrcApiRequestsFile, "ITSA Self-Employment Period test", {
      filterByUserSub: userSub,
    });
    console.log(`[DynamoDB Assertions]: Found ${hashedSubs.length} unique hashedSub value(s): ${hashedSubs.join(", ")}`);
  }
});

test("Click through: File an ITSA Quarterly Update filled from a dropped book", async ({ page }, testInfo) => {
  addOnPageLogging(page);
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  let testUsername = hmrcTestUsername;
  let testPassword = hmrcTestPassword;
  let testNino = hmrcTestNino;
  if (!hmrcTestUsername) {
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
    if (!hmrcClientId || !hmrcClientSecret) {
      throw new Error("HMRC_SANDBOX_CLIENT_ID/SECRET (or HMRC_CLIENT_ID/SECRET) required to create test users");
    }
    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat", "mtd-income-tax"] });
    testUsername = testUser.userId;
    testPassword = testUser.password;
    testNino = testUser.nino;
    if (!testNino) {
      throw new Error("HMRC test user creation did not return a nino for the mtd-income-tax service");
    }
    saveHmrcTestUserToFiles(testUser, outputDir, path.resolve(process.cwd()));
  }

  const bookFile = writeFixtureBookFile("brickwork-pro-se-vat", outputDir);

  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await ensureBundleViaPassApi(page, "resident-pro", screenshotPath, { testPass: true });
  await goToHomePageUsingMainNav(page, screenshotPath);

  await initItsaBusinessDetails(page, screenshotPath);
  await fillInItsaBusinessDetails(page, { hmrcNino: testNino }, screenshotPath);
  await submitItsaBusinessDetailsForm(page, screenshotPath);
  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);
  await verifyItsaBusinessDetailsResults(page, screenshotPath);
  const businessId = await readFirstBusinessId(page);
  if (!businessId) {
    throw new Error("Business Details returned no businesses - cannot file a quarterly update without a businessId");
  }
  await goToHomePageUsingMainNav(page, screenshotPath);

  await initItsaSelfEmploymentPeriod(page, screenshotPath);
  await page.locator("#nino").fill(testNino);
  await page.locator("#businessId").fill(businessId);
  await page.locator("#periodEndDate").fill("2025-10-05");
  await dropBookOnForm(page, bookFile, "figures from brickwork-pro-se-vat.json for the period ending 5 October 2025", screenshotPath);

  await expect(page.locator("#taxYear")).toHaveValue("2025-26");
  await expect(page.locator("#periodStartDate")).toHaveValue("2025-04-06");
  await expect(page.locator("#turnover")).toHaveValue("55950");
  await expect(page.locator("#otherIncome")).toHaveValue("0");
  await expect(page.locator("#costOfGoods")).toHaveValue("12450");
  await expect(page.locator("#otherExpenses")).toHaveValue("1800");

  await submitItsaSelfEmploymentPeriodForm(page, screenshotPath);
  await completeHmrcReauthIfPresented(page, testUsername, testPassword, screenshotPath);
  await verifyItsaSelfEmploymentPeriodResults(page, screenshotPath);
});
