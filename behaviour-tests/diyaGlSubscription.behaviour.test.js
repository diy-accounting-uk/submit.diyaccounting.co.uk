// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/diyaGlSubscription.behaviour.test.js
//
// Resident Pro is what keeps a DIYA-GL book in the account. Without it, Accounting offers the
// subscription, the book page offers no save and the API refuses one. After Stripe's test checkout the
// same person, on the same sign-in, saves the book.

import { test } from "./helpers/playwrightTestWithout.js";
import { cancelLaneTestSubscriptions } from "./helpers/stripeTestTeardown.js";
import { expect } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  getEnvVarAndLog,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import { clearBundles, ensureBundleViaCheckout, goToBundlesPage, waitForBundleWebhookActivation } from "./steps/behaviour-bundle-steps.js";
import {
  accountingRow,
  callSubmitApi,
  createBook,
  deleteEveryAccountBook,
  expectSaveNeedsResidentPro,
  goToAccountingPage,
  saveBookToAccount,
  savedBookBody,
  signInOnSubmit,
  startBookFromAccounting,
} from "./steps/behaviour-accounting-steps.js";

dotenvConfigIfNotBlank({ path: ".env" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_ZIP_BASE64 = fs.readFileSync(path.join(__dirname, "../fixtures/diya-gl/diya-gl-example.zip")).toString("base64");

const screenshotPath = "target/behaviour-test-results/screenshots/diya-gl-subscription-behaviour-test";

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

let mockOAuth2Process;
let serverProcess;
let dynamoControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "diyaGlSubscriptionBehaviour" });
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
  await cancelLaneTestSubscriptions({ email: testAuthUsername });
});

test("a DIYA-GL book is refused a place in the account until the person has Resident Pro", async ({ page }) => {
  test.skip(
    runTestServer === "run",
    "this suite starts the local server with no bucket for DIYA-GL books, so it runs on a deployed environment only; skipping.",
  );

  addOnPageLogging(page);
  await signInOnSubmit(page, { baseUrl, testAuthProvider, testAuthUsername, testAuthPassword }, screenshotPath);
  await deleteEveryAccountBook(page);
  await goToBundlesPage(page, screenshotPath);
  await clearBundles(page, screenshotPath);

  await goToAccountingPage(page, baseUrl, screenshotPath);
  await expect(page.getByRole("link", { name: "Get Resident Pro" })).toBeVisible();

  const refusedBookId = crypto.randomUUID();
  const refused = await callSubmitApi(page, `books/${refusedBookId}`, { method: "PUT", body: savedBookBody(FIXTURE_ZIP_BASE64) });
  expect(refused.status, `refused put response: ${JSON.stringify(refused.body)}`).toBe(403);
  expect(refused.body.code).toBe("records-need-resident-pro");
  expect(refused.body.subscribeUrl).toBe("/bundles.html");
  expect((await callSubmitApi(page, `books/${refusedBookId}/versions/latest`)).status).toBe(404);

  const businessName = `Harbour Bakery ${crypto.randomUUID().slice(0, 8)}`;
  await startBookFromAccounting(page, { type: "Basic Sole Trader", product: "bst", yearEnd: "2027-04-05" });
  await createBook(page, businessName, screenshotPath);
  await expectSaveNeedsResidentPro(page, screenshotPath);

  await goToBundlesPage(page, screenshotPath);
  await ensureBundleViaCheckout(page, "resident-pro", screenshotPath, { skipPass: true });
  await waitForBundleWebhookActivation(page, "resident-pro", screenshotPath);

  try {
    // The book made before the subscription is still in this browser, so the person carries on with it.
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await expect(page.getByRole("link", { name: "Get Resident Pro" })).toBeHidden();
    const row = accountingRow(page, businessName);
    await expect(row).toContainText("Only in this browser");
    await row.getByRole("link", { name: `Open: ${businessName}` }).click();
    await saveBookToAccount(page, businessName, screenshotPath);

    await goToAccountingPage(page, baseUrl, screenshotPath);
    await expect(accountingRow(page, businessName)).toContainText("In your account");
  } finally {
    await deleteEveryAccountBook(page);
  }
});
