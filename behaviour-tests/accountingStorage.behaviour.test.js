// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/accountingStorage.behaviour.test.js
//
// A person's DIYA-GL book from this browser to their account, on the Accounting list. They start a
// book, read that it is in this browser only, ask to save it, buy Resident Pro and come back to a
// saved book. A second browser of theirs changes it, so the two copies differ, and they choose one.
// They delete it at the end. A local server keeps the account's books in a bucket of its own.

import { test } from "./helpers/playwrightTestWithout.js";
import { cancelLaneTestSubscriptions } from "./helpers/stripeTestTeardown.js";
import { expect } from "@playwright/test";
import crypto from "node:crypto";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  getEnvVarAndLog,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import { runLocalDiyaGlBucket } from "./helpers/localDiyaGlBucket.js";
import { clearBundles, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import {
  accountingRow,
  addSaleToOpenBook,
  buyResidentProFromSave,
  callSubmitApi,
  chooseCopy,
  createBook,
  deleteBookFromList,
  deleteEveryAccountBook,
  goToAccountingPage,
  openBookFromList,
  putListedBookInAccount,
  signInOnSubmit,
  startBookFromAccounting,
} from "./steps/behaviour-accounting-steps.js";

dotenvConfigIfNotBlank({ path: ".env" });

const screenshotPath = "target/behaviour-test-results/screenshots/accounting-storage-behaviour-test";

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
const signIn = { baseUrl, testAuthProvider, testAuthUsername, testAuthPassword };

let mockOAuth2Process;
let serverProcess;
let dynamoControl;
let bucketControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "diyaGlBehaviour" });
});

test.beforeAll(async () => {
  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = { ...originalEnv };

  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  bucketControl = await runLocalDiyaGlBucket(runTestServer);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);
});

test.afterAll(async () => {
  if (serverProcess) serverProcess.kill();
  if (mockOAuth2Process) mockOAuth2Process.kill();
  await bucketControl?.stop();
  try {
    await dynamoControl?.stop?.();
  } catch {}
  await cancelLaneTestSubscriptions({ email: testAuthUsername });
});

const versionsInAccount = async (page, businessName) => {
  const { body } = await callSubmitApi(page, "diya-gl");
  return body.books.find(({ title }) => title === businessName).latestVersion;
};

test("a person's DIYA-GL book goes from this browser to their account with Resident Pro, and is deleted", async ({ page }) => {
  addOnPageLogging(page);
  await signInOnSubmit(page, signIn, screenshotPath);
  await deleteEveryAccountBook(page);
  await goToBundlesPage(page, screenshotPath);
  await clearBundles(page, screenshotPath);

  const businessName = `Harbour Bakery ${crypto.randomUUID().slice(0, 8)}`;
  try {
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await startBookFromAccounting(page, { type: "Basic Sole Trader", product: "bst", yearEnd: "2027-04-05" });
    await createBook(page, businessName, screenshotPath);

    await goToAccountingPage(page, baseUrl, screenshotPath);
    await expect(accountingRow(page, businessName)).toContainText("Only in this browser");
    await buyResidentProFromSave(page, businessName, screenshotPath);
    await expect(page.locator("#purchaseBox")).toContainText(`${businessName} is in your account`, { timeout: 60_000 });
    await expect(accountingRow(page, businessName)).toContainText("In your account");
    expect(await versionsInAccount(page, businessName)).toBe(1);

    await openBookFromList(page, businessName, screenshotPath);
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await deleteBookFromList(page, businessName, screenshotPath);
    expect((await callSubmitApi(page, "diya-gl")).body.books).toEqual([]);
  } finally {
    await deleteEveryAccountBook(page);
  }
});

test("a DIYA-GL book changed in two browsers asks which copy to go on with, and the account keeps both", async ({ page, browser }) => {
  addOnPageLogging(page);
  await signInOnSubmit(page, signIn, screenshotPath);
  await goToAccountingPage(page, baseUrl, screenshotPath);
  const notesTheAccount = await page.evaluate(() => typeof window.DiyaGlAutosave?.noteOf === "function");
  test.skip(!notesTheAccount, "the DIYA-GL pages served here keep no note of what the account holds, so the list compares no copies.");

  await deleteEveryAccountBook(page);
  const businessName = `Harbour Bakery ${crypto.randomUUID().slice(0, 8)}`;
  const elsewhere = await browser.newContext();
  try {
    await startBookFromAccounting(page, { type: "Basic Sole Trader", product: "bst", yearEnd: "2027-04-05" });
    await createBook(page, businessName, screenshotPath);
    await goToAccountingPage(page, baseUrl, screenshotPath);
    const { body } = await callSubmitApi(page, "diya-gl");
    if (body.entitlement.refusal) await buyResidentProFromSave(page, businessName, screenshotPath);
    else await putListedBookInAccount(page, businessName, screenshotPath);
    await expect(accountingRow(page, businessName)).toContainText("In your account", { timeout: 60_000 });

    // Open here before the other browser changes it, so this browser goes on from the earlier version.
    await openBookFromList(page, businessName, screenshotPath);
    const otherPage = await elsewhere.newPage();
    await signInOnSubmit(otherPage, signIn, screenshotPath);
    await goToAccountingPage(otherPage, baseUrl, screenshotPath);
    await openBookFromList(otherPage, businessName, screenshotPath);
    await addSaleToOpenBook(otherPage, businessName, { amount: "210.00", detail: "Wedding cake" }, screenshotPath);
    await goToAccountingPage(otherPage, baseUrl, screenshotPath);
    await putListedBookInAccount(otherPage, businessName, screenshotPath);

    await addSaleToOpenBook(page, businessName, { amount: "48.00", detail: "Bread order" }, screenshotPath);
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await expect(accountingRow(page, businessName)).toContainText("Two copies differ");
    const before = await versionsInAccount(page, businessName);
    await chooseCopy(page, businessName, "In your account", screenshotPath);
    await expect(page.getByText(`${businessName}: this browser now has your account's copy.`)).toBeVisible({ timeout: 60_000 });
    await expect(accountingRow(page, businessName)).toContainText("In your account");
    expect(await versionsInAccount(page, businessName)).toBe(before + 2);

    await openBookFromList(page, businessName, screenshotPath);
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await deleteBookFromList(page, businessName, screenshotPath);
  } finally {
    await elsewhere.close();
    await deleteEveryAccountBook(page);
  }
});
