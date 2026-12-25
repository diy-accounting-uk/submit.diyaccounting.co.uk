// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/getVatLiabilities.behaviour.test.js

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
  timestamp,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePage, goToHomePageExpectNotLoggedIn, goToHomePageUsingMainNav } from "./steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  logOutAndExpectToBeLoggedOut,
  verifyLoggedInStatus,
} from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import {
  fillInVatLiabilities,
  initVatLiabilities,
  submitVatLiabilitiesForm,
  verifyVatLiabilitiesResults,
} from "./steps/behaviour-hmrc-vat-steps.js";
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

const screenshotPath = "target/behaviour-test-results/screenshots/vat-liabilities-behaviour-test";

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
const hmrcTestVatNumber = getEnvVarAndLog("hmrcTestVatNumber", "TEST_HMRC_VAT_NUMBER", null);
const hmrcTestUsername = getEnvVarAndLog("hmrcTestUsername", "TEST_HMRC_USERNAME", null);
const hmrcTestPassword = getEnvVarAndLog("hmrcTestPassword", "TEST_HMRC_PASSWORD", null);
const hmrcVatPeriodFromDate = "2025-02-01";
const hmrcVatPeriodToDate = "2026-01-10";
const runDynamoDb = getEnvVarAndLog("runDynamoDb", "TEST_DYNAMODB", null);
const bundleTableName = getEnvVarAndLog("bundleTableName", "BUNDLE_DYNAMODB_TABLE_NAME", null);
const hmrcApiRequestsTableName = getEnvVarAndLog("hmrcApiRequestsTableName", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", null);
const receiptsTableName = getEnvVarAndLog("receiptsTableName", "RECEIPTS_DYNAMODB_TABLE_NAME", null);
// Enable fraud prevention header validation in synthetic mode (required for HMRC API compliance testing)
const runFraudPreventionHeaderValidation = isSyntheticMode();
// SUBMIT_HMRC_API_HTTP_SLOW_10S and the two forced-500 scenarios below are implemented only by
// our own HTTP simulator (app/http-simulator/scenarios/liabilities.js), not by the real HMRC
// sandbox. isSyntheticMode() can't tell the two apart: .env.simulator also sets HMRC_ACCOUNT=synthetic
// so it enables the same extended scenario list. TEST_HTTP_SIMULATOR=run is what .env.simulator
// (and only .env.simulator) sets, so use that to gate the simulator-only scenarios out of any lane
// that talks to the real sandbox, where they send a Gov-Test-Scenario value HMRC doesn't recognise.
const usingHttpSimulator = getEnvVarAndLog("usingHttpSimulator", "TEST_HTTP_SIMULATOR", null) === "run";

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;

test.setTimeout(1200_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "getVatLiabilitiesBehaviour" });
});

test.beforeAll(async ({ page }, testInfo) => {
  console.log("Starting beforeAll hook...");

  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = {
    ...originalEnv,
  };

  // Clean up any existing artefacts from previous test runs
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });
  deleteUserSubTxt(outputDir);
  deleteHashedUserSubTxt(outputDir);
  deleteTraceparentTxt(outputDir);

  // Run servers needed for the test
  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  console.log("beforeAll hook completed successfully");
});

test.afterAll(async () => {
  // Shutdown local servers at end of test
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

async function requestAndVerifyLiabilities(page, liabilitiesQuery) {
  await initVatLiabilities(page, screenshotPath);
  await fillInVatLiabilities(page, { ...liabilitiesQuery, runFraudPreventionHeaderValidation }, screenshotPath);
  await submitVatLiabilitiesForm(page, screenshotPath);
  await verifyVatLiabilitiesResults(page, liabilitiesQuery, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);
}

// Pay an outstanding liability from the liabilities page: pay now opens the simulator's payment
// page, its return link brings the browser back, and the page reads the payment back as paid.
async function payFromLiabilitiesPage(page, liabilitiesQuery) {
  await initVatLiabilities(page, screenshotPath);
  await fillInVatLiabilities(page, { ...liabilitiesQuery, runFraudPreventionHeaderValidation }, screenshotPath);
  await submitVatLiabilitiesForm(page, screenshotPath);
  await verifyVatLiabilitiesResults(page, liabilitiesQuery, screenshotPath);
  const payNow = page.locator("#liabilitiesWaysToPay .vat-ways-to-pay-button").first();
  await expect(payNow).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `${screenshotPath}/${timestamp()}-pay-01-ways-to-pay.png` });
  await Promise.all([page.waitForURL(/\/payments\/make-payment\/journey\//), payNow.click()]);
  await page.screenshot({ path: `${screenshotPath}/${timestamp()}-pay-02-payment-page.png` });
  await Promise.all([page.waitForURL(/hmrc\/vat\/vatLiabilities\.html/), page.locator("#returnLink").click()]);
  await expect(page.locator("#vatPaymentReadback")).toHaveText(/^Paid £[\d,]+\.\d{2}\.$/, { timeout: 15_000 });
  await page.screenshot({ path: `${screenshotPath}/${timestamp()}-pay-03-paid.png` });
  await goToHomePageUsingMainNav(page, screenshotPath);
}

// Start payment journeys at HMRC's sandbox from the liabilities page. A start answers an https
// redirectURL and HMRC's journey id; a journey started with a test scenario reads back its status
// when the page opens again. HMRC's sandbox pages cannot finish a journey, so the browser is held
// on a stand-in page in place of following the redirect.
const SANDBOX_PAYMENT_READBACK = {
  COMPLETED: /^Paid £[\d,]+\.\d{2}\.$/,
  FAILED: /^Payment failed\. You can pay again\.$/,
  IN_PROGRESS: /^Payment in progress\. HMRC has not finished taking it yet\.$/,
};

async function startSandboxPaymentsFromLiabilitiesPage(page, liabilitiesQuery) {
  const ourHost = new URL(baseUrl).hostname;
  const holdOffSite = async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && new URL(request.url()).hostname !== ourHost) {
      await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>HMRC sandbox journey</title>" });
      return;
    }
    await route.continue();
  };
  // The page leaves for HMRC's redirectURL as soon as the start answers, so the test reads the answer
  // as it passes through, before the browser drops it.
  let lastStart = null;
  const readStart = async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    lastStart = { status: response.status(), body: await response.json() };
    return route.fulfill({ response });
  };
  await page.route("**/*", holdOffSite);
  await page.route("**/api/v1/hmrc/vat/payment", readStart);
  const starts = [];
  try {
    for (const scenario of ["", "COMPLETED", "FAILED", "IN_PROGRESS"]) {
      await page.evaluate(() => sessionStorage.setItem("showDeveloperOptions", "true"));
      await initVatLiabilities(page, screenshotPath);
      await fillInVatLiabilities(page, { ...liabilitiesQuery, runFraudPreventionHeaderValidation }, screenshotPath);
      await submitVatLiabilitiesForm(page, screenshotPath);
      await verifyVatLiabilitiesResults(page, liabilitiesQuery, screenshotPath);
      const panel = page.locator("#liabilitiesWaysToPay").first();
      await expect(panel.locator(".vat-ways-to-pay-button").first()).toBeVisible({ timeout: 15_000 });
      if (scenario) await panel.locator("select.vat-ways-to-pay-scenario").first().selectOption(scenario);
      lastStart = null;
      await panel.locator(".vat-ways-to-pay-button").first().click();
      await expect.poll(() => lastStart, { timeout: 30_000 }).not.toBeNull();
      const { status, body } = lastStart;
      starts.push({ scenario: scenario || "none", status, clientJourneyId: body.clientJourneyId });
      console.log(`[sandbox payment] scenario=${scenario || "none"} status=${status} clientJourneyId=${body.clientJourneyId}`);
      expect(status).toBe(201);
      expect(body.redirectURL).toMatch(/^https:\/\//);
      expect(body.clientJourneyId).toMatch(/\S/);
      await page.waitForURL((url) => url.hostname !== ourHost, { timeout: 15_000 });
      await page.goto(new URL("hmrc/vat/vatLiabilities.html", baseUrl).toString());
      await page.screenshot({ path: `${screenshotPath}/${timestamp()}-sandbox-pay-${scenario || "none"}.png` });
      if (scenario) {
        await expect(page.locator("#vatPaymentReadback")).toHaveText(SANDBOX_PAYMENT_READBACK[scenario], { timeout: 15_000 });
      }
      await goToHomePageUsingMainNav(page, screenshotPath);
    }
  } finally {
    await page.unroute("**/api/v1/hmrc/vat/payment", readStart);
    await page.unroute("**/*", holdOffSite);
  }
  return starts;
}

test("Click through: View VAT liabilities from HMRC", async ({ page }, testInfo) => {
  const testUrl = baseUrl;

  // Add console logging to capture browser messages
  addOnPageLogging(page);

  // ---------- Test artefacts (video-adjacent) ----------
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  // Capture the first traceparent header observed in any API response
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

  // Variables to hold test credentials (either from env or generated)
  let testUsername = hmrcTestUsername;
  let testPassword = hmrcTestPassword;
  let testVatNumber = hmrcTestVatNumber;

  // If in synthetic mode and credentials are not provided, create a test user
  if (!hmrcTestUsername) {
    console.log("[HMRC Test User] Synthetic mode detected without full credentials - creating test user");
    // Get HMRC client ID from environment (sandbox or default)
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;

    if (!hmrcClientId) {
      console.error("[HMRC Test User] No HMRC client ID found in environment. Cannot create test user.");
      throw new Error("HMRC_SANDBOX_CLIENT_ID or HMRC_CLIENT_ID is required to create test users");
    }

    if (!hmrcClientSecret) {
      console.error("[HMRC Test User] No HMRC client secret found in environment. Cannot create test user.");
      throw new Error("HMRC_SANDBOX_CLIENT_SECRET or HMRC_CLIENT_SECRET is required to create test users");
    }

    console.log("[HMRC Test User] Creating HMRC sandbox test user with VAT enrolment using client credentials");

    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, {
      serviceNames: ["mtd-vat"],
    });

    // Extract credentials from the created test user
    testUsername = testUser.userId;
    testPassword = testUser.password;
    testVatNumber = testUser.vrn;

    console.log("[HMRC Test User] Successfully created test user:");
    console.log(`  User ID: ${testUser.userId}`);
    console.log(`  User Full Name: ${testUser.userFullName}`);
    console.log(`  VAT registration number: ${testUser.vrn}`);
    console.log(`  Organisation: ${testUser.organisationDetails?.name || "N/A"}`);

    // Save test user details to files
    const repoRoot = path.resolve(process.cwd());
    saveHmrcTestUserToFiles(testUser, outputDir, repoRoot);

    // Update environment variables for this test run

    console.log("[HMRC Test User] Updated environment variables with generated credentials");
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

  await goToBundlesPage(page, screenshotPath);
  await ensureBundlePresent(page, "Day Guest", screenshotPath, { testPass: true });
  // TODO: Support testing in non-synthetic mode with production credentials
  if (envName !== "prod") {
    await goToHomePage(page, screenshotPath);
    await goToBundlesPage(page, screenshotPath);
  }
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ******************* */
  /*  GET LIABILITIES    */
  /* ******************* */

  await initVatLiabilities(page, screenshotPath);
  await fillInVatLiabilities(
    page,
    {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      /* No test scenario */
      runFraudPreventionHeaderValidation,
    },
    screenshotPath,
  );
  await submitVatLiabilitiesForm(page, screenshotPath);

  /* ************ */
  /* `HMRC AUTH   */
  /* ************ */

  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  /* ******************** */
  /*  VIEW LIABILITIES    */
  /* ******************** */

  await verifyVatLiabilitiesResults(page, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ************************************* */
  /*  GET LIABILITIES WITH TEST SCENARIOS  */
  /* ************************************* */
  if (isSyntheticMode()) {
    /**
     * HMRC VAT API Sandbox scenarios (excerpt from reference/hmrc-mtd-vat-api-1.0.yaml)
     *
     * GET /organisations/vat/{vrn}/liabilities
     *  - Default (No header value): no data found
     *  - SINGLE_LIABILITY: one liability, dates 2017-01-02..2017-02-02
     *  - MULTIPLE_LIABILITIES: several liabilities, dates 2017-04-05..2017-12-21
     *  - SINGLE_LIABILITY_2018_19: one liability, dates 2018-01-02..2018-02-02
     *  - MULTIPLE_LIABILITIES_2018_19: several liabilities, dates 2018-04-05..2018-12-21
     *  - INSOLVENT_TRADER: Client is an insolvent trader
     */
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      /* No test scenario */
    });
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      testScenario: "SINGLE_LIABILITY",
    });
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      testScenario: "MULTIPLE_LIABILITIES",
    });
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      testScenario: "SINGLE_LIABILITY_2018_19",
    });
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      testScenario: "MULTIPLE_LIABILITIES_2018_19",
    });
    await requestAndVerifyLiabilities(page, {
      hmrcVatNumber: testVatNumber,
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
      testScenario: "INSOLVENT_TRADER",
    });

    // HMRC's sandbox has the Initiate payment API; the simulator's own journey is proved below.
    if (!usingHttpSimulator) {
      await startSandboxPaymentsFromLiabilitiesPage(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "MULTIPLE_LIABILITIES_2018_19",
      });
    }

    // Custom forced error scenarios and the slow scenario (mirrors obligations tests) are
    // simulator-only (see the usingHttpSimulator comment above) - the real HMRC sandbox rejects
    // these Gov-Test-Scenario values with a 400, so only run them against our own simulator.
    if (usingHttpSimulator) {
      await payFromLiabilitiesPage(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "SINGLE_LIABILITY",
      });
      await requestAndVerifyLiabilities(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "CURRENT_YEAR",
      });
      await requestAndVerifyLiabilities(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "SUBMIT_API_HTTP_500",
      });
      await requestAndVerifyLiabilities(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "SUBMIT_HMRC_API_HTTP_500",
      });

      // Slow scenario should take >= 5s but < 60s end-to-end
      const slowStartMs = Date.now();
      await requestAndVerifyLiabilities(page, {
        hmrcVatNumber: testVatNumber,
        hmrcVatPeriodFromDate,
        hmrcVatPeriodToDate,
        testScenario: "SUBMIT_HMRC_API_HTTP_SLOW_10S",
      });
      const slowElapsedMs = Date.now() - slowStartMs;
      expect(
        slowElapsedMs,
        `Expected SUBMIT_HMRC_API_HTTP_SLOW_10S to take at least 4.5s (10% tolerance below the 5s nominal delay) but less than 60s, actual: ${slowElapsedMs}ms`,
      ).toBeGreaterThanOrEqual(4_500);
      expect(
        slowElapsedMs,
        `Expected SUBMIT_HMRC_API_HTTP_SLOW_10S to take at least 4.5s (10% tolerance below the 5s nominal delay) but less than 60s, actual: ${slowElapsedMs}ms`,
      ).toBeLessThan(60_000);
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

  // Build and write testContext.json
  const testContext = {
    testId: "getVatLiabilitiesBehaviour",
    name: testInfo.title,
    title: "View VAT Liabilities (HMRC: VAT Liabilities GET)",
    description: "Retrieves VAT liabilities from HMRC MTD VAT API and verifies the results flow in the UI.",
    hmrcApis: [
      {
        url: "/api/v1/hmrc/vat/liability",
        method: "GET",
      },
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
      hmrcTestVatNumber: testVatNumber,
      hmrcTestUsername: testUsername,
      hmrcTestPassword: testPassword ? "***MASKED***" : "<not provided>", // Mask password in test context
      hmrcVatPeriodFromDate,
      hmrcVatPeriodToDate,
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

  /* ****************** */
  /*  FIGURES (SCREENSHOTS) */
  /* ****************** */

  // Select and copy key screenshots, then generate figures.json
  const { selectKeyScreenshots, copyScreenshots, generateFiguresMetadata, writeFiguresJson } = await import("./helpers/figures-helper.js");

  const keyScreenshotPatterns = [
    "00.*focus.*submitting.*vat.*liabilities.*form",
    "02.*liabilities.*submit",
    "04.*liabilities.*results.*pagedown",
    "00.*focus.*a.*developer.*test.*scenario",
  ];

  const screenshotDescriptions = {
    "00.*focus.*submitting.*vat.*liabilities.*form": "Filling in VAT liabilities form",
    "02.*liabilities.*submit": "Submitting VAT liabilities form",
    "04.*liabilities.*results.*pagedown": "Viewing VAT liabilities results",
    "00.*focus.*a.*developer.*test.*scenario": "Submitting VAT liabilities form with a test scenario",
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

  // Export DynamoDB tables if dynalite was used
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

  // Assert that HMRC API requests were logged correctly
  if (runDynamoDb === "run" || runDynamoDb === "useExisting") {
    const hmrcApiRequestsFile = path.join(outputDir, "hmrc-api-requests.jsonl");

    // Assert OAuth token exchange request exists
    const oauthRequests = assertHmrcApiRequestExists(hmrcApiRequestsFile, "POST", "/oauth/token", "OAuth token exchange");
    console.log(`[DynamoDB Assertions]: Found ${oauthRequests.length} OAuth token exchange request(s)`);

    // Assert VAT liabilities GET request exists and validate key fields
    const liabilitiesRequests = assertHmrcApiRequestExists(
      hmrcApiRequestsFile,
      "GET",
      `/organisations/vat/${testVatNumber}/liabilities`,
      "VAT liabilities retrieval",
    );
    console.log(`[DynamoDB Assertions]: Found ${liabilitiesRequests.length} VAT liabilities GET request(s)`);

    expect(liabilitiesRequests.length).toBeGreaterThan(0);
    let http200OkResults = 0;
    let http400BadRequestResults = 0;
    let http403ForbiddenResults = 0;
    let http404NotFoundResults = 0;
    liabilitiesRequests.forEach((liabilitiesRequest, index) => {
      assertEssentialFraudPreventionHeadersPresent(liabilitiesRequest, `GET liabilities request ${index + 1}`);
      console.log(`[DynamoDB Assertions]: Validating VAT liabilities GET request ${index + 1} of ${liabilitiesRequests.length}`);
      const thisRequestHttp200OkResults = countHmrcApiRequestValues(liabilitiesRequest, {
        "httpRequest.method": "GET",
        "httpResponse.statusCode": 200,
      });
      if (thisRequestHttp200OkResults === 1) {
        // Check that response body contains liabilities data
        const responseBody = liabilitiesRequest.httpResponse.body;
        expect(responseBody).toBeDefined();
        expect(responseBody.liabilities).toBeDefined();
        console.log("[DynamoDB Assertions]: VAT liabilities response validated successfully");
      }
      http200OkResults += thisRequestHttp200OkResults;
      http400BadRequestResults += countHmrcApiRequestValues(liabilitiesRequest, {
        "httpRequest.method": "GET",
        "httpResponse.statusCode": 400,
      });
      http403ForbiddenResults += countHmrcApiRequestValues(liabilitiesRequest, {
        "httpRequest.method": "GET",
        "httpResponse.statusCode": 403,
      });
      const thisRequestHttp404Results = countHmrcApiRequestValues(liabilitiesRequest, {
        "httpRequest.method": "GET",
        "httpResponse.statusCode": 404,
      });
      if (thisRequestHttp404Results === 1 && !usingHttpSimulator) {
        // Real HMRC sandbox answers 404 NOT_FOUND when a fresh test user has no liabilities in
        // the queried range, not when the VRN or endpoint is missing. The handler (see
        // hmrcVatLiabilitiesGet.js) treats that specific code as an empty result for the
        // browser, so confirm every 404 audit record is that no-data response rather than a
        // real error slipping through as a false pass. The audit repository masks any field
        // named "code" before persisting (app/lib/dataMasking.js), so `code` and
        // `errors[0].code` always read back as "***MASKED***" here — the HMRC message text
        // survives masking, so check that instead.
        const responseBody = liabilitiesRequest.httpResponse.body;
        const errorMessage = responseBody?.message ?? responseBody?.errors?.[0]?.message;
        expect(errorMessage).toMatch(/no data can be found/i);
      }
      http404NotFoundResults += thisRequestHttp404Results;
    });

    // Assert result counts. HMRC's own sandbox behaviour for liability retries is not fully
    // predictable ahead of a real run (see the obligations test's comment on the same point),
    // so the 200 count is checked as a lower bound rather than an exact figure that could only
    // be pinned down empirically from a real -proxy or -ci run.
    console.log("[DynamoDB Assertions]: VAT Liabilities GET request results summary:");
    console.log(`  HTTP 200 OK: ${http200OkResults}`);
    console.log(`  HTTP 400 Bad Request: ${http400BadRequestResults}`);
    console.log(`  HTTP 403 Forbidden: ${http403ForbiddenResults}`);
    console.log(`  HTTP 404 Not Found: ${http404NotFoundResults}`);
    expect(http200OkResults).toBeGreaterThan(0);
    expect(http400BadRequestResults).toBe(0);
    expect(http403ForbiddenResults).toBe(1);
    if (usingHttpSimulator) {
      // The simulator's plain-query scenario returns liabilities data, so no 404s are expected.
      expect(http404NotFoundResults).toBe(0);
    }
    // In the real sandbox, a fresh test user has no liabilities in range, so HMRC's 404
    // NOT_FOUND is expected; each 404 record above was already confirmed to carry that message.

    // Assert Fraud prevention headers validation feedback GET request exists and validate key fields
    // Pass userSub to filter to current test user's records (CI DynamoDB contains historical data)
    if (runFraudPreventionHeaderValidation) {
      await assertFraudPreventionHeaders(hmrcApiRequestsFile, true, true, false, userSub);
    }

    // Assert consistent hashedSub across authenticated requests
    // Pass userSub to filter to current test user's records (CI DynamoDB contains historical data)
    const hashedSubs = await assertConsistentHashedSub(hmrcApiRequestsFile, "VAT Liabilities test", { filterByUserSub: userSub });
    console.log(`[DynamoDB Assertions]: Found ${hashedSubs.length} unique hashedSub value(s): ${hashedSubs.join(", ")}`);
  }
});
