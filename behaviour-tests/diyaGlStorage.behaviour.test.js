// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/diyaGlStorage.behaviour.test.js
//
// A person's DIYA-GL book in their account, from the Accounting area: sign in on Submit, start a book,
// save it, find it in the list, open it and delete it. The API's own answers that no page shows (a
// save on a stale ETag, the zip read back, the link that needs no sign-in) are read from the same
// page. Only Resident Pro keeps a book in the account, so the test user subscribes through Stripe's
// test checkout first, and the lane's test subscriptions are cancelled after the run.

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
import { ensureBundleViaCheckout, goToBundlesPage, waitForBundleWebhookActivation } from "./steps/behaviour-bundle-steps.js";
import {
  accountingRow,
  callSubmitApi,
  createBook,
  deleteBookFromAccount,
  deleteEveryAccountBook,
  downloadSavedBook,
  goToAccountingPage,
  openBookFromAccounting,
  saveBookToAccount,
  savedBookBody,
  signInOnSubmit,
  startBookFromAccounting,
} from "./steps/behaviour-accounting-steps.js";

dotenvConfigIfNotBlank({ path: ".env" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_ZIP_BASE64 = fs.readFileSync(path.join(__dirname, "../fixtures/diya-gl/diya-gl-example.zip")).toString("base64");

const screenshotPath = "target/behaviour-test-results/screenshots/diya-gl-behaviour-test";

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
  testInfo.annotations.push({ type: "test-id", description: "diyaGlBehaviour" });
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

test("a signed-in person saves, lists, opens and deletes a DIYA-GL book under Accounting", async ({ page }) => {
  test.skip(
    runTestServer === "run",
    "this suite starts the local server with no bucket for DIYA-GL books, so it runs on a deployed environment only; skipping.",
  );

  addOnPageLogging(page);
  await signInOnSubmit(page, { baseUrl, testAuthProvider, testAuthUsername, testAuthPassword }, screenshotPath);

  const { status, body } = await callSubmitApi(page, "diya-gl");
  expect(status, `list response: ${JSON.stringify(body)}`).toBe(200);
  if (body.entitlement.retention !== "resident") {
    await goToBundlesPage(page, screenshotPath);
    await ensureBundleViaCheckout(page, "resident-pro", screenshotPath, { skipPass: true });
    await waitForBundleWebhookActivation(page, "resident-pro", screenshotPath);
  }
  await deleteEveryAccountBook(page);

  const businessName = `Harbour Bakery ${crypto.randomUUID().slice(0, 8)}`;
  try {
    await goToAccountingPage(page, baseUrl, screenshotPath);
    await startBookFromAccounting(page, { type: "Basic Sole Trader", product: "bst", yearEnd: "2027-04-05" });
    await createBook(page, businessName, screenshotPath);
    await saveBookToAccount(page, businessName, screenshotPath);

    await goToAccountingPage(page, baseUrl, screenshotPath);
    const row = accountingRow(page, businessName);
    await expect(row).toContainText("In your account");
    await expect(row).toContainText("Basic Sole Trader");
    await expect(row.getByRole("button", { name: `Delete: ${businessName}` })).toBeVisible();

    // The server writes both from its own copy of the workbook templates.
    for (const format of ["xlsx", "zip"]) {
      const { filename, bytes } = await downloadSavedBook(page, format);
      expect(filename).toMatch(new RegExp(`[.]${format}$`));
      expect([...bytes.subarray(0, 2)]).toEqual([0x50, 0x4b]);
    }

    await openBookFromAccounting(page, businessName, screenshotPath);
    await deleteBookFromAccount(page, businessName, screenshotPath);

    await goToAccountingPage(page, baseUrl, screenshotPath);
    await expect(accountingRow(page, businessName)).toContainText("Only in this browser");
    expect((await callSubmitApi(page, "diya-gl")).body.books).toEqual([]);
  } finally {
    await deleteEveryAccountBook(page);
  }

  const bookId = crypto.randomUUID();
  try {
    const created = await callSubmitApi(page, `books/${bookId}`, { method: "PUT", body: savedBookBody(FIXTURE_ZIP_BASE64) });
    expect(created.status, `put response: ${JSON.stringify(created.body)}`).toBe(200);
    expect(created.body.metadata.retention).toBe("resident");

    const read = await callSubmitApi(page, `books/${bookId}/versions/latest`);
    expect(read.status).toBe(200);
    expect(read.body.zipBase64).toBe(FIXTURE_ZIP_BASE64);

    const stale = await callSubmitApi(page, `books/${bookId}`, {
      method: "PUT",
      headers: { "If-Match": "not-the-real-etag" },
      body: savedBookBody(FIXTURE_ZIP_BASE64),
    });
    expect(stale.status).toBe(412);
    expect(stale.body.code).toBe("etag-mismatch");
    expect(stale.body.latestETag).toBe(created.body.metadata.latestETag);

    // The link on the Submit host serves the saved zip with no sign-in.
    const link = await callSubmitApi(page, `books/${bookId}/versions/latest/link`, { method: "POST" });
    expect(link.status).toBe(200);
    expect(new URL(link.body.url).origin).toBe(new URL(baseUrl).origin);
    expect(new URL(link.body.openUrl).searchParams.get("book")).toBe(link.body.url);
    const served = await page.evaluate(async (url) => {
      const response = await fetch(url, { credentials: "omit" });
      return { status: response.status, firstBytes: [...new Uint8Array(await response.arrayBuffer()).slice(0, 2)] };
    }, link.body.url);
    expect(served).toEqual({ status: 200, firstBytes: [0x50, 0x4b] });
  } finally {
    await deleteEveryAccountBook(page);
  }
});
