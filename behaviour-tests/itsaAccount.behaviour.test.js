// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/itsaAccount.behaviour.test.js
//
// The Income Tax account page against HMRC's Self Assessment Accounts (MTD) reads: the balance and
// charges, a charge's history, payments and their allocations, coding out, penalties, and HMRC's
// error answers through the sandbox's test scenarios.

import { test } from "./helpers/playwrightTestWithout.js";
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
  fillInItsaAccount,
  initItsaAccount,
  submitItsaAccountForm,
  verifyItsaAccountError,
  verifyItsaAccountWaysToPay,
  verifyItsaAccountPenalties,
  verifyItsaAccountSections,
  verifyItsaChargeHistory,
} from "./steps/behaviour-hmrc-itsa-account-steps.js";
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

const screenshotPath = "target/behaviour-test-results/screenshots/itsa-account-behaviour-test";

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
// The HMRC sandbox rejects the CLIENT_OR_AGENT_NOT_AUTHORISED scenario on the account read, so it
// runs only against our HTTP simulator, which .env.simulator (and only .env.simulator) starts with
// TEST_HTTP_SIMULATOR=run.
const usingHttpSimulator = getEnvVarAndLog("usingHttpSimulator", "TEST_HTTP_SIMULATOR", null) === "run";
// Enable fraud prevention header validation in synthetic mode (required for HMRC API compliance testing)
const runFraudPreventionHeaderValidation = isSyntheticMode();

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;

test.setTimeout(1200_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "itsaAccountBehaviour" });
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

async function readAccount(page, accountQuery) {
  await initItsaAccount(page, screenshotPath);
  await fillInItsaAccount(page, { ...accountQuery, runFraudPreventionHeaderValidation }, screenshotPath);
  await submitItsaAccountForm(page, screenshotPath);
}

const WAYS_TO_PAY_UTR = "1234567890";

test("Click through: Read the Income Tax account from HMRC", async ({ page }, testInfo) => {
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

  // The run's own test user, minted with mtd-income-tax, supplies a National Insurance number;
  // an account's figures are never assumed.
  if (!hmrcTestUsername) {
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
    if (!hmrcClientId) throw new Error("HMRC_SANDBOX_CLIENT_ID or HMRC_CLIENT_ID is required to create test users");
    if (!hmrcClientSecret) throw new Error("HMRC_SANDBOX_CLIENT_SECRET or HMRC_CLIENT_SECRET is required to create test users");

    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat", "mtd-income-tax"] });
    testUsername = testUser.userId;
    testPassword = testUser.password;
    testNino = testUser.nino;
    if (!testNino) throw new Error("HMRC test user creation did not return a nino for the mtd-income-tax service");
    console.log(`[HMRC Test User] Created test user ${testUser.userId}`);
    saveHmrcTestUserToFiles(testUser, outputDir, path.resolve(process.cwd()));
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

  // The account activity requires resident-pro, an on-subscription bundle: grant it through the
  // admin pass API, as the other Income Tax suites do.
  await ensureBundleViaPassApi(page, "resident-pro", screenshotPath, { testPass: true });
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ************** */
  /*  READ ACCOUNT  */
  /* ************** */

  await readAccount(page, { hmrcNino: testNino });

  /* ************ */
  /*  HMRC AUTH   */
  /* ************ */

  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  /* ******************* */
  /*  VIEW THE ACCOUNT   */
  /* ******************* */

  await verifyItsaAccountSections(page, screenshotPath);
  await verifyItsaChargeHistory(page, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ************************************ */
  /*  READ THE ACCOUNT WITH TEST SCENARIOS */
  /* ************************************ */
  if (isSyntheticMode()) {
    /**
     * Self Assessment Accounts (MTD) 4.0 sandbox scenarios (the Gov-Test-Scenario header):
     *  - the account reads: NOT_FOUND, CLIENT_OR_AGENT_NOT_AUTHORISED
     *  - the penalties read: NO_PENALTIES, LATE_SUBMISSION, LATE_PAYMENT, MULTIPLE_PENALTIES,
     *    THRESHOLD_LATE_SUBMISSION_PENALTIES, CHARGE_LATE_SUBMISSION_PENALTIES
     */
    await readAccount(page, { hmrcNino: testNino, testScenario: "NOT_FOUND" });
    await verifyItsaAccountError(page, "HMRC holds no account data for this period", screenshotPath);
    await goToHomePageUsingMainNav(page, screenshotPath);

    if (usingHttpSimulator) {
      await readAccount(page, { hmrcNino: testNino, testScenario: "CLIENT_OR_AGENT_NOT_AUTHORISED" });
      await verifyItsaAccountError(page, "Sign in to HMRC as the person it belongs to, or as their main agent.", screenshotPath);
      await goToHomePageUsingMainNav(page, screenshotPath);
    }

    await readAccount(page, { hmrcNino: testNino, utr: WAYS_TO_PAY_UTR });
    await verifyItsaAccountWaysToPay(page, { utr: WAYS_TO_PAY_UTR }, screenshotPath);
    await goToHomePageUsingMainNav(page, screenshotPath);

    await readAccount(page, { hmrcNino: testNino, penaltiesTestScenario: "NO_PENALTIES" });
    await verifyItsaAccountPenalties(page, { expectNone: true }, screenshotPath);
    await goToHomePageUsingMainNav(page, screenshotPath);

    for (const penaltiesTestScenario of [
      "LATE_SUBMISSION",
      "LATE_PAYMENT",
      "MULTIPLE_PENALTIES",
      "THRESHOLD_LATE_SUBMISSION_PENALTIES",
      "CHARGE_LATE_SUBMISSION_PENALTIES",
    ]) {
      await readAccount(page, { hmrcNino: testNino, penaltiesTestScenario });
      await verifyItsaAccountPenalties(page, { expectNone: false }, screenshotPath);
      await goToHomePageUsingMainNav(page, screenshotPath);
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
    testId: "itsaAccountBehaviour",
    name: testInfo.title,
    title: "Read the Income Tax account (HMRC: Self Assessment Accounts GETs)",
    description:
      "Reads the balance and charges, a charge's history, payments and allocations, coding out and penalties from HMRC, and HMRC's error answers, and verifies what the account page shows.",
    hmrcApis: [
      { url: "/api/v1/hmrc/itsa/account/balance", method: "GET" },
      { url: "/api/v1/hmrc/itsa/account/payments", method: "GET" },
      { url: "/api/v1/hmrc/itsa/account/charge-history", method: "GET" },
      { url: "/api/v1/hmrc/itsa/account/coding-out", method: "GET" },
      { url: "/api/v1/hmrc/itsa/account/coding-out-status", method: "GET" },
      { url: "/api/v1/hmrc/itsa/account/penalties", method: "GET" },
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

  /* ********************** */
  /*  FIGURES (SCREENSHOTS) */
  /* ********************** */

  const { selectKeyScreenshots, copyScreenshots, generateFiguresMetadata, writeFiguresJson } = await import("./helpers/figures-helper.js");

  const keyScreenshotPatterns = ["02.*account-filled-in", "04.*account-results", "05.*account-charge-history", "07.*account-penalties"];
  const screenshotDescriptions = {
    "02.*account-filled-in": "Filling in the account form",
    "04.*account-results": "Viewing the Income Tax account",
    "05.*account-charge-history": "Viewing a charge's history",
    "07.*account-penalties": "Viewing the penalties for a test scenario",
  };

  const selectedScreenshots = selectKeyScreenshots(screenshotPath, keyScreenshotPatterns, 5);
  const copiedScreenshots = copyScreenshots(screenshotPath, outputDir, selectedScreenshots);
  writeFiguresJson(outputDir, generateFiguresMetadata(copiedScreenshots, screenshotDescriptions));

  /* **************** */
  /*  EXPORT DYNAMODB */
  /* **************** */

  if (runDynamoDb === "run" || runDynamoDb === "useExisting") {
    try {
      const exportResults = await exportAllTables(
        outputDir,
        dynamoControl.endpoint,
        { bundleTableName, hmrcApiRequestsTableName, receiptsTableName },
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

    assertHmrcApiRequestExists(hmrcApiRequestsFile, "POST", "/oauth/token", "OAuth token exchange");
    for (const [read, description] of [
      [`/accounts/self-assessment/${testNino}/balance-and-transactions`, "balance and transactions"],
      [`/accounts/self-assessment/${testNino}/payments-and-allocations`, "payments and allocations"],
      [`/accounts/self-assessment/${testNino}/penalties`, "penalties"],
      [`/accounts/self-assessment/${testNino}/`, "coding out"],
    ]) {
      const requests = assertHmrcApiRequestExists(hmrcApiRequestsFile, "GET", read, description);
      requests.forEach((request, index) => assertEssentialFraudPreventionHeadersPresent(request, `GET ${description} ${index + 1}`));
    }

    if (runFraudPreventionHeaderValidation) {
      await assertFraudPreventionHeaders(hmrcApiRequestsFile, true, true, false, userSub);
    }

    const hashedSubs = await assertConsistentHashedSub(hmrcApiRequestsFile, "ITSA Account test", { filterByUserSub: userSub });
    console.log(`[DynamoDB Assertions]: Found ${hashedSubs.length} unique hashedSub value(s): ${hashedSubs.join(", ")}`);
  }
});
