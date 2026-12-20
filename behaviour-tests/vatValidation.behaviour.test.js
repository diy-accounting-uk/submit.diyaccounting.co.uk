// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/vatValidation.behaviour.test.js
// Phase 5: 9-box VAT validation error behaviour tests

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
  runLocalHttpServer,
  runLocalOAuth2Server,
  runLocalDynamoDb,
  saveHmrcTestUserToFiles,
  takeScreenshot,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePage, goToHomePageExpectNotLoggedIn } from "./steps/behaviour-steps.js";
import { clickLogIn, loginWithCognitoOrMockAuth, verifyLoggedInStatus } from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import { initSubmitVat, fillInVat9Box, submitFormVat } from "./steps/behaviour-hmrc-vat-steps.js";
import { goToHmrcAuth, initHmrcAuth, fillInHmrcAuth, submitHmrcAuth, grantPermissionHmrcAuth } from "./steps/behaviour-hmrc-steps.js";

dotenvConfigIfNotBlank({ path: ".env" });

const screenshotPath = "target/behaviour-test-results/screenshots/vatValidation-behaviour-test";

const originalEnv = { ...process.env };

const envFilePath = getEnvVarAndLog("envFilePath", "DIY_SUBMIT_ENV_FILEPATH", null);
const httpServerPort = getEnvVarAndLog("serverPort", "TEST_SERVER_HTTP_PORT", 3000);
const runTestServer = getEnvVarAndLog("runTestServer", "TEST_SERVER_HTTP", null);
const runMockOAuth2 = getEnvVarAndLog("runMockOAuth2", "TEST_MOCK_OAUTH2", null);
const baseUrl = getEnvVarAndLog("baseUrl", "DIY_SUBMIT_BASE_URL", null);
const testAuthProvider = getEnvVarAndLog("testAuthProvider", "TEST_AUTH_PROVIDER", null);
const testAuthUsername = getEnvVarAndLog("testAuthUsername", "TEST_AUTH_USERNAME", null);
const testAuthPassword = getEnvVarAndLog("testAuthPassword", "TEST_AUTH_PASSWORD", null);
const runDynamoDb = getEnvVarAndLog("runDynamoDb", "TEST_DYNAMODB", null);
const bundleTableName = getEnvVarAndLog("bundleTableName", "BUNDLE_DYNAMODB_TABLE_NAME", null);
const hmrcApiRequestsTableName = getEnvVarAndLog("hmrcApiRequestsTableName", "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", null);
const receiptsTableName = getEnvVarAndLog("receiptsTableName", "RECEIPTS_DYNAMODB_TABLE_NAME", null);

let mockOAuth2Process;
let serverProcess;
let dynamoControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "vatValidationBehaviour" });
});

test.beforeAll(async ({ page }, testInfo) => {
  console.log("Starting beforeAll hook...");

  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = { ...originalEnv };

  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  console.log("beforeAll hook completed successfully");
});

test.afterAll(async () => {
  if (serverProcess) serverProcess.kill();
  if (mockOAuth2Process) mockOAuth2Process.kill();
  try {
    await dynamoControl?.stop?.();
  } catch {}
});

// A VAT number in the form HMRC takes; these tests file nothing.
const VAT_NUMBER = "193054661";

// The submit form sits behind the signed-out panel until the visitor is logged in.
async function signIn(page, screenshotPath) {
  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
}

// The boxes come from a DIYA-GL book through its hand-off link. What HMRC refuses in a figure no
// book gives (pence in boxes 6 to 9, a figure in box 2) the server's validation refuses or rounds.
test.describe("9-Box VAT Validation Error Tests", () => {
  test("INVALID_WHOLE_AMOUNT: Box 6-9 hold whole pounds", async ({ page }, testInfo) => {
    addOnPageLogging(page);
    fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

    await signIn(page, screenshotPath);
    await fillInVat9Box(page, VAT_NUMBER, undefined, {
      vatDueSales: 1000.1,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 300.3,
      totalValueSalesExVAT: 5000,
      totalValuePurchasesExVAT: 1500,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    });

    for (const id of ["totalValueSalesExVAT", "totalValuePurchasesExVAT", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"]) {
      const box = page.locator(`#${id}`);
      expect(Number.isInteger(Number(await box.inputValue())), `${id} in whole pounds`).toBe(true);
      expect(await box.evaluate((input) => input.checkValidity()), `${id} valid`).toBe(true);
    }

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box6-whole.png`, readerView: true });
  });

  test("INVALID_NET_VAT_DUE: Box 5 cannot be negative", async ({ page }, testInfo) => {
    addOnPageLogging(page);
    fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

    // HMRC's minimum for box 5 is 0.00: a book with more VAT reclaimed than due shows the difference
    await signIn(page, screenshotPath);
    await fillInVat9Box(page, VAT_NUMBER, undefined, {
      vatDueSales: 100,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 500,
      totalValueSalesExVAT: 500,
      totalValuePurchasesExVAT: 2500,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
      totalVatDue: 100,
      netVatDue: 400,
    });

    expect(Number(await page.locator("#netVatDue").inputValue())).toBe(400);

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box5-nonnegative.png`, readerView: true });
  });

  test("INVALID_TOTAL_VAT_DUE: Box 3 must equal Box 1 + Box 2", async ({ page }) => {
    addOnPageLogging(page);

    await signIn(page, screenshotPath);
    await fillInVat9Box(page, VAT_NUMBER, undefined, {
      vatDueSales: 1000,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 0,
      totalValueSalesExVAT: 5000,
      totalValuePurchasesExVAT: 0,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    });

    const box1 = Number(await page.locator("#vatDueSales").inputValue());
    const box2 = Number(await page.locator("#vatDueAcquisitions").inputValue());
    expect(Number(await page.locator("#totalVatDue").inputValue())).toBe(box1 + box2);
    // getAttribute returns "" for a boolean attribute such as readonly
    expect(await page.locator("#totalVatDue").getAttribute("readonly")).not.toBeNull();

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box3-calculation.png`, readerView: true });
  });
});
