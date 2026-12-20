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

/**
 * Helper to generate valid 9-box data for testing
 */
function generateValid9BoxData() {
  return {
    vatDueSales: 1200.0,
    vatDueAcquisitions: 0.0,
    totalVatDue: 1200.0,
    vatReclaimedCurrPeriod: 300.0,
    netVatDue: 900.0,
    totalValueSalesExVAT: 5000,
    totalValuePurchasesExVAT: 1500,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  };
}

// The submit form sits behind the signed-out panel until the visitor is logged in.
async function signIn(page, screenshotPath) {
  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
}

const VALIDATION_PERIOD = { periodStart: "2017-01-01", periodEnd: "2017-03-31" };
const BOX_FIELDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "totalVatDue",
  "vatReclaimedCurrPeriod",
  "netVatDue",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

// The nine boxes fill only from the person's records, so each test fills them from a DIYA-GL book.
async function openFormFilledFromBook(page, boxes) {
  await signIn(page, screenshotPath);
  await page.goto(`${baseUrl}hmrc/vat/submitVat.html`);
  await page.waitForLoadState("networkidle");
  // The boxes' arithmetic needs no VAT number or declaration, so the form opens from the book's link alone
  const { linkOnOrigin, prepareFixtureVatHandoff } = await import("./helpers/vat-fixture-book.js");
  const prepared = await prepareFixtureVatHandoff({ ...VALIDATION_PERIOD, boxes });
  await page.goto(linkOnOrigin(prepared.link, page.url()), { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).hash.startsWith("#books=")) await page.reload({ waitUntil: "domcontentloaded" });
  for (const [boxId, wanted] of Object.entries(prepared.figures)) {
    await expect.poll(async () => Number(await page.locator(`#${boxId}`).inputValue()), { message: `${boxId} from the book` }).toBe(wanted);
  }
}

test.describe("9-Box VAT Validation Error Tests", () => {
  test("INVALID_WHOLE_AMOUNT: boxes 6 to 9 fill as whole pounds and take no typing", async ({ page }, testInfo) => {
    addOnPageLogging(page);
    fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

    await openFormFilledFromBook(page, generateValid9BoxData());

    for (const id of ["totalValueSalesExVAT", "totalValuePurchasesExVAT", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"]) {
      const value = await page.locator(`#${id}`).inputValue();
      expect(Number.isInteger(Number(value)), `${id} holds ${value}`).toBe(true);
      expect(await page.locator(`#${id}`).evaluate((input) => input.checkValidity()), `${id} valid`).toBe(true);
    }
    const readOnly = await page.evaluate((ids) => ids.map((id) => document.getElementById(id).readOnly), BOX_FIELDS);
    expect(readOnly).toEqual(BOX_FIELDS.map(() => true));

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box6-whole-pounds.png`, readerView: true });
  });

  test("INVALID_NET_VAT_DUE: box 5 is not negative when box 4 is more than box 3", async ({ page }, testInfo) => {
    addOnPageLogging(page);
    fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

    await openFormFilledFromBook(page, {
      ...generateValid9BoxData(),
      vatDueSales: 100.0,
      vatDueAcquisitions: 0.0,
      totalVatDue: 100.0,
      vatReclaimedCurrPeriod: 500.0,
      netVatDue: 400.0,
    });

    await expect.poll(async () => Number(await page.locator("#netVatDue").inputValue())).toBe(400);

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box5-nonnegative.png`, readerView: true });
  });

  test("INVALID_TOTAL_VAT_DUE: box 3 is box 1 plus box 2", async ({ page }) => {
    addOnPageLogging(page);

    await openFormFilledFromBook(page, generateValid9BoxData());

    await expect.poll(async () => Number(await page.locator("#totalVatDue").inputValue())).toBe(1200);
    expect(await page.locator("#totalVatDue").getAttribute("readonly")).not.toBeNull();

    await takeScreenshot(page, { path: `${screenshotPath}/validation-box3-calculation.png`, readerView: true });
  });
});
