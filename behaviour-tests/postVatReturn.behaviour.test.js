// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/postVatReturn.behaviour.test.js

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
import { consentToDataCollection, goToHomePage, goToHomePageExpectNotLoggedIn, goToHomePageUsingMainNav } from "./steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  logOutAndExpectToBeLoggedOut,
  verifyLoggedInStatus,
} from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, ensureBundleViaPassApi, getTokensRemaining, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import { completeVat, fillInVat, initSubmitVat, submitFormVat, verifyVatSubmission } from "./steps/behaviour-hmrc-vat-steps.js";
import { waitForSuccessOrError } from "./helpers/waitForSuccessOrError.js";
import {
  acceptCookiesHmrc,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { allowSyntheticObligationsOnForm, dropBookOnForm, writeFixtureBookFile } from "./steps/behaviour-books-import-steps.js";
import { exportAllTables } from "./helpers/dynamodb-export.js";
import {
  assertConsistentHashedSub,
  assertEssentialFraudPreventionHeadersPresent,
  assertFraudPreventionHeaders,
  assertHmrcApiRequestExists,
  assertHmrcApiRequestValues,
  intentionallyNotSuppliedHeaders,
  readDynamoDbExport,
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
dotenvConfigIfNotBlank({ path: ".env" });

const screenshotPath = "target/behaviour-test-results/screenshots/submit-vat-post-behaviour-test";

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
const hmrcTestUsername = getEnvVarAndLog("hmrcTestUsername", "TEST_HMRC_USERNAME", null);
const hmrcTestPassword = getEnvVarAndLog("hmrcTestPassword", "TEST_HMRC_PASSWORD", null);
const hmrcTestVatNumber = getEnvVarAndLog("hmrcTestVatNumber", "TEST_HMRC_VAT_NUMBER", null);
const runDynamoDb = getEnvVarAndLog("runDynamoDb", "TEST_DYNAMODB", null);
const bundleTableName = getEnvVarAndLog("bundleTableName", "BUNDLE_DYNAMODB_TABLE_NAME", null);
const hmrcApiRequestsTableName = getEnvVarAndLog("hmrcApiRequestsTableName", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", null);
const receiptsTableName = getEnvVarAndLog("receiptsTableName", "RECEIPTS_DYNAMODB_TABLE_NAME", null);
// Enable fraud prevention header validation in synthetic mode (required for HMRC API compliance testing)
const runFraudPreventionHeaderValidation = isSyntheticMode();
// Use any available open obligation in synthetic mode, since the fixed 2017 period may already be fulfilled
const allowSyntheticObligations = isSyntheticMode();

const hmrcVatDueAmount = "1000.00";

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;

test.setTimeout(1_200_000);
// 35 minutes for the timeout test
//test.setTimeout(10_800_000);

// Explicit, stable test ID for reporting
test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "postVatReturnBehaviour" });
});

test.beforeAll(async ({ page }, testInfo) => {
  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = { ...originalEnv };

  // Start services
  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });
  deleteUserSubTxt(outputDir);
  deleteHashedUserSubTxt(outputDir);
  deleteTraceparentTxt(outputDir);
});

test.afterAll(async () => {
  if (serverProcess) serverProcess.kill();
  if (mockOAuth2Process) mockOAuth2Process.kill();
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
 * Re-grant the day-guest bundle via pass API if tokens are running low.
 * Each grant provides tokensGranted=3 fresh tokens; the server replaces the existing bundle.
 */
async function refreshBundleIfTokensLow(page, minTokens = 1) {
  const bundleId = "day-guest";
  const remaining = await getTokensRemaining(page, bundleId);
  if (remaining !== null && remaining > minTokens) return;
  console.log(`[token-refresh] Tokens remaining=${remaining} (min=${minTokens}), re-granting ${bundleId} via pass API...`);
  await ensureBundleViaPassApi(page, bundleId, screenshotPath, { testPass: true });
  const after = await getTokensRemaining(page, bundleId);
  console.log(`[token-refresh] Tokens after re-grant: ${after}`);
}

// Races `promise` against a timer so a genuine stall (e.g. a redirect the browser never
// finishes loading, which leaves every subsequent page.locator() call on it waiting with
// no timeout of its own) fails fast with an attributable message instead of silently
// spending the whole test timeout on it. The raced-out work is abandoned, not cancelled -
// harmless here since the page/browser are torn down at the end of the test regardless.
function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

const REFUSED = "HMRC did not take the return. Nothing was filed.";
const UNKNOWN = "Submit does not know yet whether HMRC has the return.";
const ALREADY_FILED = "HMRC already has a return for this period, and nothing more was filed.";
const SUBMIT_FAULT = "This is a fault in Submit, not in your answers or your sign-in.";
const HMRC_FAULT = "HMRC answered with a fault of its own, so it is not known whether it has the return.";
const firstQuarterOf = (year) => ({ periodStart: `${year}-01-01`, periodEnd: `${year}-03-31` });

/**
 * The Gov-Test-Scenario values of HMRC's VAT sandbox for POST /organisations/vat/{vrn}/returns, then
 * Submit's own forced errors, each with the message the page shows for it and what the page says of
 * the return: HMRC did not take one it refused, has one it calls a duplicate, and Submit does not know yet after a fault.
 *
 * An accepted return holds the lock of its VAT number and period key, and a second filing of that
 * period is refused by Submit before HMRC reads the scenario. The sandbox's obligations do not
 * follow the dates on the form, so with synthetic obligations allowed the period key takes its year
 * from the form's start date: a year of its own gives each scenario a key no other filing holds.
 */
const FAILING_SCENARIOS = [
  {
    testScenario: "INVALID_VRN",
    periodDates: firstQuarterOf(2018),
    message: "HMRC did not accept the VAT registration number.",
    outcome: REFUSED,
  },
  {
    testScenario: "INVALID_PERIODKEY",
    periodDates: firstQuarterOf(2019),
    message: "HMRC does not know this VAT period.",
    outcome: REFUSED,
  },
  { testScenario: "INVALID_PAYLOAD", periodDates: firstQuarterOf(2020), message: SUBMIT_FAULT, outcome: REFUSED },
  {
    testScenario: "DUPLICATE_SUBMISSION",
    periodDates: firstQuarterOf(2021),
    message: "If you sent that return with Submit, look for its receipt on the receipts page.",
    outcome: ALREADY_FILED,
  },
  { testScenario: "TAX_PERIOD_NOT_ENDED", periodDates: firstQuarterOf(2022), message: "The VAT period has not ended.", outcome: REFUSED },
  {
    testScenario: "INSOLVENT_TRADER",
    periodDates: firstQuarterOf(2023),
    message: "HMRC does not take a return online for a trader it lists as insolvent.",
    outcome: REFUSED,
  },
  { testScenario: "SUBMIT_API_HTTP_500", periodDates: firstQuarterOf(2024), message: SUBMIT_FAULT, outcome: UNKNOWN },
  { testScenario: "SUBMIT_HMRC_API_HTTP_500", periodDates: firstQuarterOf(2024), message: HMRC_FAULT, outcome: UNKNOWN },
];

async function requestAndVerifySubmitReturn(
  page,
  { vatNumber, vatDue, testScenario, periodDates, message, outcome, runFraudPreventionHeaderValidation, allowSyntheticObligations },
) {
  // Ensure sufficient tokens before each submission (day-guest has tokensGranted=3)
  await refreshBundleIfTokensLow(page);
  await initSubmitVat(page, screenshotPath);
  await fillInVat(
    page,
    vatNumber,
    periodDates,
    vatDue,
    testScenario,
    runFraudPreventionHeaderValidation,
    screenshotPath,
    allowSyntheticObligations,
  );
  // Click submit. The HMRC access token may or may not be cached:
  // - Cached (first resubmission after success): client calls API directly
  // - Cleared (after a failed submission): client redirects to HMRC OAuth
  // Scope enforcement fetches the catalogue asynchronously before redirecting, so wait
  // - and fail-fast on a new error banner - for whichever of the HMRC consent redirect
  // or the VAT submission receipt appears first. A new error banner is the expected
  // terminal state for the HMRC sandbox failure scenarios below, so catch it here
  // rather than treat it as a test failure - completeVat() and verifyVatSubmission()
  // make the real assertions on the resulting page state.
  // Every scenario this helper is called with (see the calls below) resolves within
  // seconds - the SLOW_10S/503 scenarios that genuinely need minutes are not exercised
  // here - so the whole submit-and-maybe-reauth cycle is bounded below: a stalled
  // redirect fails fast with a clear message instead of hanging until the test timeout.
  await withTimeout(
    (async () => {
      await page.locator("#submitBtn").click({ timeout: 15_000 });
      await waitForSuccessOrError(page, {
        successSelector: "#appNameParagraph, #receiptDisplay",
        description: "HMRC consent page or VAT submission receipt",
        timeout: 60_000,
        screenshotPath,
      }).catch(() => {});
      const isHmrcAuthPage = await page
        .locator("#appNameParagraph")
        .isVisible()
        .catch(() => false);
      if (isHmrcAuthPage) {
        // Token was cleared by a previous failed submission - re-authenticate
        await acceptCookiesHmrc(page, screenshotPath);
        await goToHmrcAuth(page, screenshotPath);
        await initHmrcAuth(page, screenshotPath);
        await fillInHmrcAuth(page, currentTestUsername, currentTestPassword, screenshotPath);
        await submitHmrcAuth(page, screenshotPath);
        await grantPermissionHmrcAuth(page, screenshotPath);
      }
    })(),
    90_000,
    `Timed out waiting for the submit/HMRC-redirect cycle for scenario ${testScenario}`,
  );
  await completeVat(page, baseUrl, testScenario, screenshotPath);
  await verifyVatSubmission(page, testScenario, screenshotPath);
  await expect(page.locator("#failureDetail"), `the page's answer to ${testScenario}`).toContainText(message);
  await expect(page.locator("#failureDetail"), `whether HMRC has the return after ${testScenario}`).toContainText(outcome);
  await goToHomePageUsingMainNav(page, screenshotPath);
}

let currentTestUsername;
let currentTestPassword;

test("Click through: Submit VAT Return (single API focus: POST)", async ({ page }, testInfo) => {
  const testUrl = baseUrl;

  addOnPageLogging(page);

  const outputDir = testInfo.outputPath("");

  page.on("response", (response) => {
    try {
      if (observedTraceparent) return;
      const headers = response.headers?.() ?? {};
      const h = typeof headers === "function" ? headers() : headers;
      const tp = (h && (h["traceparent"] || h["Traceparent"])) || null;
      if (tp) observedTraceparent = tp;
    } catch {}
  });

  // HMRC TEST USER CREATION
  currentTestUsername = hmrcTestUsername;
  currentTestPassword = hmrcTestPassword;
  let testVatNumber = hmrcTestVatNumber;
  if (!hmrcTestUsername) {
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
    if (!hmrcClientId || !hmrcClientSecret) {
      throw new Error("HMRC_SANDBOX_CLIENT_ID/SECRET (or HMRC_CLIENT_ID/SECRET) required to create test users");
    }
    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat"] });
    currentTestUsername = testUser.userId;
    currentTestPassword = testUser.password;
    testVatNumber = testUser.vrn;
    const repoRoot = path.resolve(process.cwd());
    const outputDir = testInfo.outputPath("");
    saveHmrcTestUserToFiles(testUser, outputDir, repoRoot);
  }

  // HOME + LOGIN + BUNDLES
  await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  await ensureBundlePresent(page, "Day pass", screenshotPath, { testPass: true });
  if (envName !== "prod") {
    await goToHomePage(page, screenshotPath);
    await goToBundlesPage(page, screenshotPath);
  }
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* *************************** */
  /*  VAT RETURN SUBMIT (SIMPLE) */
  /* *************************** */
  // First submission: perform HMRC AUTH only this first time
  await initSubmitVat(page, screenshotPath);
  await fillInVat(
    page,
    testVatNumber,
    undefined,
    hmrcVatDueAmount,
    null,
    runFraudPreventionHeaderValidation,
    screenshotPath,
    allowSyntheticObligations,
  );
  await submitFormVat(page, screenshotPath);

  /* ************ */
  /* `HMRC AUTH   */
  /* ************ */
  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, currentTestUsername, currentTestPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  /* **************************** */
  /*  SUBMIT VAT RETURN: VERIFY   */
  /* **************************** */
  await completeVat(page, baseUrl, null, screenshotPath);
  await verifyVatSubmission(page, null, screenshotPath);
  await goToHomePageUsingMainNav(page, screenshotPath);

  /* ************************************* */
  /*  VAT RETURN SUBMIT: TEST SCENARIOS    */
  /* ************************************* */
  if (isSyntheticMode()) {
    for (const scenario of FAILING_SCENARIOS) {
      await requestAndVerifySubmitReturn(page, {
        vatNumber: testVatNumber,
        vatDue: hmrcVatDueAmount,
        ...scenario,
        runFraudPreventionHeaderValidation,
        allowSyntheticObligations,
      });
    }
    // VERY EXPENSIVE: Triggers after 1 HTTP 503, this triggers 2 retries (visibility delay 320s), so 27+ minutes to dlq
    // with a client timeout  = 1_630_000; // 90s + 3 x 300s (Submit VAT) + 2 x 320s (visibility)
    // Set test timeout at top level
    // 35 minutes for the timeout test
    //test.setTimeout(10_800_000);
    // await requestAndVerifySubmitReturn(page, {
    //   vatNumber: testVatNumber,
    //   vatDue: hmrcVatDueAmount,
    //   testScenario: "SUBMIT_HMRC_API_HTTP_503",
    //   runFraudPreventionHeaderValidation,
    // });
    //
    // Slow scenario should take >= 10s but < 30s end-to-end
    // const slowStartMs = Date.now();
    // await requestAndVerifySubmitReturn(page, {
    //   vatNumber: testVatNumber,
    //   vatDue: hmrcVatDueAmount,
    //   testScenario: "SUBMIT_HMRC_API_HTTP_SLOW_10S",
    //   runFraudPreventionHeaderValidation,
    // });
    // const slowElapsedMs = Date.now() - slowStartMs;
    // expect(
    //   slowElapsedMs,
    //   `Expected SUBMIT_HMRC_API_HTTP_SLOW_10S to take at least 5s but less than 60s, actual: ${slowElapsedMs}ms`,
    // ).toBeGreaterThanOrEqual(5_000);
    // expect(
    //   slowElapsedMs,
    //   `Expected SUBMIT_HMRC_API_HTTP_SLOW_10S to take at least 5s but less than 60s, actual: ${slowElapsedMs}ms`,
    // ).toBeLessThan(60_000);
  }

  /* ****************** */
  /*  Extract user sub  */
  /* ****************** */

  userSub = await extractUserSubFromLocalStorage(page, testInfo);

  /* ********* */
  /*  LOG OUT  */
  /* ********* */

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);

  // Build testContext.json
  const testContext = {
    testId: "postVatReturnBehaviour",
    name: testInfo.title,
    title: "Submit VAT Return (Single API Focus: POST)",
    description: "Submits VAT returns to HMRC with default and sandbox Gov-Test-Scenario variations.",
    hmrcApis: [
      { url: "/api/v1/hmrc/vat/return", method: "POST" },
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
      hmrcVatDueAmount,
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
  } catch {}

  /* ****************** */
  /*  FIGURES (SCREENSHOTS) */
  /* ****************** */

  // Select and copy key screenshots, then generate figures.json
  const { selectKeyScreenshots, copyScreenshots, generateFiguresMetadata, writeFiguresJson } = await import("./helpers/figures-helper.js");

  const keyScreenshotPatterns = [
    "10.*fill.*in.*submission.*pagedown",
    "02.*complete.*vat.*receipt",
    "01.*submit.*hmrc.*auth",
    "06.*view.*vat.*fill.*in.*filled",
    "04.*view.*vat.*return.*results",
  ];

  const screenshotDescriptions = {
    "10.*fill.*in.*submission.*pagedown": "VAT return form filled out with test data including VAT number, period key, and amount due",
    "02.*complete.*vat.*receipt": "Successful VAT return submission confirmation showing receipt details from HMRC",
    "01.*submit.*hmrc.*auth": "HMRC authorization page where user authenticates with HMRC",
    "06.*view.*vat.*fill.*in.*filled": "VAT query form filled out with test data including VAT number and period key",
    "04.*view.*vat.*return.*results": "Retrieved VAT return data showing previously submitted values",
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
    const postRequests = assertHmrcApiRequestExists(
      hmrcApiRequestsFile,
      "POST",
      `/organisations/vat/${testVatNumber}/returns`,
      "VAT return submission",
    );
    expect(postRequests.length).toBeGreaterThan(0);
    postRequests.forEach((postRequest) => {
      assertEssentialFraudPreventionHeadersPresent(postRequest, `POST ${postRequest.url}`);
      assertHmrcApiRequestValues(postRequest, { "httpRequest.method": "POST" });
      // TODO: Deeper inspection of expected responses based on getVatObligations.behaviour.test.js
    });

    // Assert Fraud prevention headers validation feedback GET request exists and validate key fields
    // Pass userSub to filter to current test user's records (CI DynamoDB contains historical data)
    if (runFraudPreventionHeaderValidation) {
      await assertFraudPreventionHeaders(hmrcApiRequestsFile, true, true, false, userSub);
    }

    // Pass userSub to filter to current test user's records (CI DynamoDB contains historical data)
    const hashedSubs = await assertConsistentHashedSub(hmrcApiRequestsFile, "Submit VAT POST test", { filterByUserSub: userSub });
    expect(hashedSubs.length).toBeGreaterThan(0);
  }
});

test("Click through: Submit a VAT return filled from a dropped book", async ({ page }, testInfo) => {
  addOnPageLogging(page);
  const outputDir = testInfo.outputPath("");

  let testUsername = hmrcTestUsername;
  let testPassword = hmrcTestPassword;
  let testVatNumber = hmrcTestVatNumber;
  if (!testUsername) {
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
    if (!hmrcClientId || !hmrcClientSecret) {
      throw new Error("HMRC_SANDBOX_CLIENT_ID/SECRET (or HMRC_CLIENT_ID/SECRET) required to create test users");
    }
    const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat"] });
    testUsername = testUser.userId;
    testPassword = testUser.password;
    testVatNumber = testUser.vrn;
    saveHmrcTestUserToFiles(testUser, outputDir, path.resolve(process.cwd()));
  }

  const bookFile = writeFixtureBookFile("brickwork-pro-ltd-vat", outputDir, { vatNumber: testVatNumber });

  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  await ensureBundlePresent(page, "Day pass", screenshotPath, { testPass: true });
  await goToHomePageUsingMainNav(page, screenshotPath);

  await initSubmitVat(page, screenshotPath);
  await page.locator("#vatNumber").fill(testVatNumber);
  await page.locator("#periodEnd").fill("2025-09-30");
  await dropBookOnForm(
    page,
    bookFile,
    "Filled the nine boxes from brickwork-pro-ltd-vat.json for the period 1 July 2025 to 30 September 2025",
    screenshotPath,
  );

  await expect(page.locator("#vatDueSales")).toHaveValue("5,580.00");
  await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("5,364.00");
  await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("27,900");
  await expect(page.locator("#totalValuePurchasesExVAT")).toHaveValue("26,820");
  await expect(page.locator("#periodStart")).toHaveValue("2025-07-01");
  await page.locator("#declaration").check();
  await allowSyntheticObligationsOnForm(page);

  await submitFormVat(page, screenshotPath);
  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, testUsername, testPassword, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  await completeVat(page, baseUrl, null, screenshotPath);
  await verifyVatSubmission(page, null, screenshotPath);
});
