// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/payment.behaviour.test.js
//
// Payment funnel behaviour test — exercises the entire conversion journey:
// Free guest → token exhaustion → upgrade to pro via checkout → verified token usage.
// This is the core business conversion funnel (The Human Test Journey).
// Simulator: checkout auto-completes (fakes Stripe like it fakes OAuth login).
// Proxy/CI/Prod: real Stripe test checkout with test card 4242 4242 4242 4242.

import { test } from "./helpers/playwrightTestWithout.js";
import { cancelLaneTestSubscriptions } from "./helpers/stripeTestTeardown.js";
import { expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  createHmrcTestUser,
  generatePeriodDates,
  getEnvVarAndLog,
  isSyntheticMode,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
  runStripeListen,
  saveHmrcTestUserToFiles,
  timestamp,
  takeScreenshot,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn, goToHomePage, goToHomePageUsingMainNav } from "./steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  logOutAndExpectToBeLoggedOut,
  verifyLoggedInStatus,
} from "./steps/behaviour-login-steps.js";
import {
  clearBundles,
  createPassCode,
  ensureBundlePresent,
  ensureBundleViaPassApi,
  ensureBundleViaCheckout,
  getTokensRemaining,
  goToBundlesPage,
  goToUsagePage,
  verifyBundleApiResponse,
  verifySubscriptionManagement,
  verifyTokenConsumption,
  verifyTokenSources,
  waitForBundleWebhookActivation,
  navigateToStripePortal,
  cancelSubscriptionViaPortal,
  waitForCancellationWebhook,
  verifySubscriptionDeletionWebhook,
} from "./steps/behaviour-bundle-steps.js";
import { fillInVat } from "./steps/behaviour-hmrc-vat-steps.js";
import { waitForSuccessOrError } from "./helpers/waitForSuccessOrError.js";
import {
  acceptCookiesHmrc,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { initializeSalt } from "@app/services/subHasher.js";
import { consumeToken } from "@app/data/dynamoDbBundleRepository.js";
import {
  appendTraceparentTxt,
  appendUserSubTxt,
  appendHashedUserSubTxt,
  deleteTraceparentTxt,
  deleteUserSubTxt,
  deleteHashedUserSubTxt,
  extractUserSubFromLocalStorage,
} from "./helpers/fileHelper.js";
import {
  exportDatasetExists,
  exportFirstWholeDayStartMs,
  exportedTransactionWindow,
  findPastStripeSubscriptions,
  isGa4PurchaseHitFor,
  pollForPurchaseEvent,
} from "./helpers/ga4PurchaseQuery.js";

dotenvConfigIfNotBlank({ path: ".env" });

const screenshotPath = "target/behaviour-test-results/screenshots/payment-behaviour-test";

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
const runFraudPreventionHeaderValidation = isSyntheticMode();
const allowSyntheticObligations = isSyntheticMode();

let mockOAuth2Process;
let serverProcess;
let stripeListenProcess;
let dynamoControl;
let userSub = null;
let observedTraceparent = null;
let webhookActivation = null;

test.setTimeout(600_000); // 10 minutes

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "paymentBehaviour" });
});

test.beforeAll(async () => {
  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = { ...originalEnv };

  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);

  // Must start, and have its signing secret in env, before runLocalHttpServer spawns the
  // server — resolveWebhookSecret() caches the first STRIPE_TEST_WEBHOOK_SECRET it reads.
  stripeListenProcess = await runStripeListen(new URL("api/v1/billing/webhook", baseUrl).href);
  if (stripeListenProcess) {
    process.env.STRIPE_TEST_WEBHOOK_SECRET = stripeListenProcess.secret;
  }

  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  if (bundleTableName) {
    await initializeSalt();
  } else {
    console.log("BUNDLE_DYNAMODB_TABLE_NAME not set; skipping initializeSalt (direct DynamoDB steps will be skipped)");
  }
});

test.afterAll(async () => {
  if (serverProcess) serverProcess.kill();
  if (stripeListenProcess) stripeListenProcess.kill();
  if (mockOAuth2Process) mockOAuth2Process.kill();
  try {
    await dynamoControl?.stop?.();
  } catch {}
  await cancelLaneTestSubscriptions({ email: testAuthUsername });
});

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    const outputDir = testInfo.outputPath("");
    fs.mkdirSync(outputDir, { recursive: true });
    await page.screenshot({ path: `${outputDir}/test-failed-${Date.now()}.png`, fullPage: true });
  }
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });
  appendUserSubTxt(outputDir, testInfo, userSub);
  await appendHashedUserSubTxt(outputDir, testInfo, userSub);
  appendTraceparentTxt(outputDir, testInfo, observedTraceparent);
});

/**
 * Helper to extract user sub from browser localStorage
 */
async function extractUserSub(page) {
  return page.evaluate(() => {
    const token = localStorage.getItem("cognitoIdToken");
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      return payload.sub;
    } catch {
      return null;
    }
  });
}

test("Payment funnel: guest → exhaustion → upgrade → submission → usage", async ({ page }, testInfo) => {
  const testUrl = baseUrl;

  addOnPageLogging(page);

  // Capture traceparent
  page.on("response", (response) => {
    try {
      if (observedTraceparent) return;
      const headers = response.headers?.() ?? {};
      const h = typeof headers === "function" ? headers() : headers;
      const tp = (h && (h["traceparent"] || h["Traceparent"])) || null;
      if (tp) observedTraceparent = tp;
    } catch (_e) {}
  });

  // Use HMRC test credentials
  let currentTestUsername = hmrcTestUsername;
  let currentTestPassword = hmrcTestPassword;
  let testVatNumber = hmrcTestVatNumber;
  if (!hmrcTestUsername) {
    const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
    const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
    if (hmrcClientId && hmrcClientSecret) {
      const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat"] });
      currentTestUsername = testUser.userId;
      currentTestPassword = testUser.password;
      testVatNumber = testUser.vrn;
      const outputDir = testInfo.outputPath("");
      const repoRoot = path.resolve(process.cwd());
      saveHmrcTestUserToFiles(testUser, outputDir, repoRoot);
    }
  }

  const hmrcVatNumber = testVatNumber || "123456789";
  const hmrcVatDueAmount = "500.00";
  const { periodStart, periodEnd } = generatePeriodDates();

  // ============================================================
  // STEP 1: Login and clear bundles
  // ============================================================
  await test.step("Login and clear existing bundles", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 1: Login and clear bundles");
    console.log("=".repeat(60));

    await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);
    await clickLogIn(page, screenshotPath);
    await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
    await verifyLoggedInStatus(page, screenshotPath);
    await consentToDataCollection(page, screenshotPath);

    await goToBundlesPage(page, screenshotPath);
    await clearBundles(page, screenshotPath);
  });

  // ============================================================
  // STEP 2: Get day-guest via generated pass (3 tokens)
  // ============================================================
  await test.step("Get day-guest bundle via pass (3 tokens)", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 2: Get day-guest via pass");
    console.log("=".repeat(60));

    await ensureBundleViaPassApi(page, "day-guest", screenshotPath, { testPass: true });

    const tokens = await getTokensRemaining(page, "day-guest");
    console.log(`Day-guest tokens remaining: ${tokens}`);
    expect(tokens).toBe(3);

    // Extract userSub for direct DynamoDB access later
    userSub = await extractUserSub(page);
    console.log(`User sub: ${userSub}`);
    expect(userSub).toBeTruthy();

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-day-guest-granted.png`, readerView: true });
  });

  // ============================================================
  // STEP 3: Drain the 3 tokens
  // ============================================================
  await test.step("Drain all 3 day-guest tokens", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 3: Drain 3 tokens");
    console.log("=".repeat(60));

    if (!bundleTableName) {
      console.log("BUNDLE_DYNAMODB_TABLE_NAME not set; skipping direct token exhaustion");
      return;
    }

    // Consume all 3 tokens directly via repository (faster than UI submissions)
    let remaining = 3;
    let consumed = 0;
    while (remaining > 0) {
      const result = await consumeToken(userSub, "day-guest");
      consumed++;
      remaining = result.tokensRemaining;
      console.log(`Consumed token ${consumed}: remaining=${remaining}`);
      expect(result.consumed).toBe(true);
    }
    console.log(`Exhausted all day-guest tokens (consumed ${consumed})`);

    // Verify 0 tokens remaining via API
    const tokensAfterExhaust = await getTokensRemaining(page, "day-guest");
    console.log(`Tokens remaining after exhaustion: ${tokensAfterExhaust}`);
    expect(tokensAfterExhaust).toBe(0);

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-tokens-exhausted.png`, readerView: true });
  });

  // ============================================================
  // STEP 4: Verify activities are disabled on home page
  // ============================================================
  await test.step("Verify activities disabled when tokens exhausted", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 4: Verify activities disabled");
    console.log("=".repeat(60));

    if (!bundleTableName) {
      console.log("BUNDLE_DYNAMODB_TABLE_NAME not set; skipping exhaustion verification");
      return;
    }

    await goToHomePageUsingMainNav(page, screenshotPath);
    await page.waitForTimeout(2000);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-home-exhausted.png`, readerView: true });

    // The Submit VAT button should be disabled with "Insufficient tokens"
    // day-guest bundle maps to "Submit VAT (HMRC)" activity, not the synthetic variant
    const activityButtonText = "Submit VAT (HMRC)";
    const submitButton = page.locator(`button:has-text('${activityButtonText}')`);
    await expect(submitButton).toBeVisible({ timeout: 10_000 });
    await expect(submitButton).toBeDisabled({ timeout: 10_000 });

    const buttonText = await submitButton.textContent();
    console.log(`Submit VAT button text: "${buttonText.trim()}"`);
    expect(buttonText).toContain("Insufficient tokens");

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-activities-disabled.png`, readerView: true });
  });

  // ============================================================
  // STEP 5: Verify upsell link to bundles page
  // ============================================================
  await test.step("Verify upsell link to bundles page", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 5: Check upsell link to bundles");
    console.log("=".repeat(60));

    if (!bundleTableName) {
      console.log("BUNDLE_DYNAMODB_TABLE_NAME not set; skipping upsell verification");
      return;
    }

    // Look for a "View Bundles" or bundles link near the disabled activity
    const bundlesLink = page.locator('a[href*="bundles.html"]');
    const bundlesLinkCount = await bundlesLink.count();
    console.log(`Found ${bundlesLinkCount} bundles link(s) on the page`);

    // Navigate to bundles page (either via upsell link or main nav)
    await goToBundlesPage(page, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-bundles-page-after-exhaustion.png`, readerView: true });

    // Verify day-guest shows 0 tokens
    const dayGuestTokens = await getTokensRemaining(page, "day-guest");
    console.log(`Day-guest tokens on bundles page: ${dayGuestTokens}`);
    expect(dayGuestTokens).toBe(0);

    // Verify resident-vat is visible in catalogue
    const residentVatVisible = await page
      .locator('button[data-bundle-id="resident-vat"], .service-item:has-text("Resident VAT")')
      .first()
      .isVisible({ timeout: 5000 })
      .catch(() => false);
    console.log(`Resident VAT visible in catalogue: ${residentVatVisible}`);
    expect(residentVatVisible).toBe(true);
  });

  // ============================================================
  // STEP 6: Subscribe to resident-vat via direct checkout (100 tokens)
  // resident-vat is publicly visible (enable=always, allocation=on-subscription) — no pass needed.
  // Simulator: checkout auto-completes (fakes Stripe like OAuth)
  // Proxy/CI/Prod: real Stripe test checkout with test card
  // ============================================================
  await test.step("Subscribe to resident-vat via direct checkout (100 tokens)", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 6: Subscribe to resident-vat via direct checkout");
    console.log("=".repeat(60));

    await goToBundlesPage(page, screenshotPath);
    const checkoutResult = await ensureBundleViaCheckout(page, "resident-vat", screenshotPath, { skipPass: true });

    // If real Stripe checkout was used, wait for the webhook to activate the bundle.
    // This is the key verification that would catch webhook signature failures.
    if (checkoutResult?.isStripeCheckout) {
      console.log("Real Stripe checkout detected — waiting for webhook to activate bundle...");
      webhookActivation = await waitForBundleWebhookActivation(page, "resident-vat", screenshotPath, { timeoutMs: 45_000 });
      console.log("Webhook activation confirmed — bundle has stripeSubscriptionId");
    } else {
      console.log("Simulator checkout — skipping webhook activation wait");
    }

    const tokens = await getTokensRemaining(page, "resident-vat");
    console.log(`Resident-vat tokens remaining: ${tokens}`);
    expect(tokens).toBe(100);

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-resident-vat-granted.png`, readerView: true });
  });

  // ============================================================
  // STEP 6a: Fire a real GA4 purchase event and confirm an earlier run's
  // purchase reached BigQuery.
  //
  // Only runs with DIY_SUBMIT_ALLOW_REAL_ANALYTICS=true (playwrightTestWithout.js stubs
  // gtag/collect otherwise) and a real Stripe checkout (never the simulator).
  //
  // GA4's BigQuery link for this property has only the daily export enabled (see
  // infra/google/ga4/ga4-sync.js) — no streaming — so a same-run purchase event's row cannot
  // exist yet by the time this test checks. Instead this step looks up a Stripe subscription id
  // from an earlier scheduled run (old enough that its daily export should already have landed)
  // and confirms BigQuery has ingested a purchase event carrying it. A prior run's stripeSubscriptionId
  // stands in for a persisted "last transaction id" here, since every ci run of this test creates
  // and later cancels one such subscription.
  // ============================================================
  await test.step("Fire a GA4 purchase event and verify an earlier run's purchase reached BigQuery", async () => {
    if (process.env.DIY_SUBMIT_ALLOW_REAL_ANALYTICS !== "true") {
      console.log("DIY_SUBMIT_ALLOW_REAL_ANALYTICS is not set — skipping the GA4 purchase assertion");
      return;
    }
    if (!webhookActivation?.stripeSubscriptionId) {
      console.log("No real Stripe checkout this run — skipping the GA4 purchase assertion");
      return;
    }

    console.log("\n" + "=".repeat(60));
    console.log("STEP 6a: GA4 purchase event and BigQuery verification");
    console.log("=".repeat(60));

    const purchaseTransactionId = webhookActivation.stripeSubscriptionId;
    const collectTimeoutMs = 15_000;
    const collectRequestPromise = page
      .waitForRequest((request) => isGa4PurchaseHitFor({ url: request.url(), postData: request.postData() }, purchaseTransactionId), {
        timeout: collectTimeoutMs,
      })
      .catch(() => null);

    await page.evaluate((transactionId) => {
      window.gtag("event", "purchase", {
        transaction_id: transactionId,
        value: 0,
        currency: "GBP",
        items: [{ item_id: "resident-vat", item_name: "Resident VAT" }],
      });
    }, webhookActivation.stripeSubscriptionId);
    console.log(`Dispatched GA4 purchase event: transaction_id=${webhookActivation.stripeSubscriptionId}`);

    const collectRequest = await collectRequestPromise;
    if (collectRequest) {
      const collectUrl = new URL(collectRequest.url());
      const collectResponse = await Promise.race([
        collectRequest.response(),
        new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
      ]).catch(() => null);
      const collectStatus = collectResponse ? collectResponse.status() : "no response";
      console.log(`GA4 collect request sent: ${collectRequest.method()} ${collectUrl.host}${collectUrl.pathname} status=${collectStatus}`);
    } else {
      console.log(`::warning::GA4 collect request for ${purchaseTransactionId} not seen in the browser within ${collectTimeoutMs / 1000}s`);
    }
    expect(collectRequest, `The browser never sent the GA4 purchase hit for ${purchaseTransactionId}`).not.toBeNull();

    const projectId = process.env.GA4_BIGQUERY_PROJECT_ID;
    const datasetId = process.env.GA4_BIGQUERY_DATASET_ID;
    const location = process.env.GA4_BIGQUERY_LOCATION;
    if (!projectId || !datasetId || !location) {
      console.log("GA4_BIGQUERY_PROJECT_ID/GA4_BIGQUERY_DATASET_ID/GA4_BIGQUERY_LOCATION not set — skipping the BigQuery lookup");
      return;
    }
    if (!(await exportDatasetExists({ projectId, datasetId }))) {
      console.log(
        `BigQuery dataset ${projectId}.${datasetId} does not exist yet (GA4 creates it with the first daily export) — skipping the BigQuery assertion`,
      );
      return;
    }

    const lookbackDays = 4;
    const window = exportedTransactionWindow({
      nowMs: Date.now(),
      lookbackDays,
      exportFirstWholeDayStartMs: await exportFirstWholeDayStartMs({ projectId, datasetId }),
    });
    const priorSubscriptions = window
      ? await findPastStripeSubscriptions({ ...window, currentSubscriptionId: webhookActivation.stripeSubscriptionId })
      : [];
    if (priorSubscriptions.length === 0) {
      console.log(
        "No prior ci subscription of this user pool created on a London day whose daily export has landed and that the query window covers — skipping the BigQuery assertion",
      );
      return;
    }

    let foundTransactionId = null;
    let tablesQueried = [];
    const missing = [];
    for (const priorSubscription of priorSubscriptions) {
      const priorCreatedIso = new Date(priorSubscription.createdMs).toISOString();
      console.log(
        `Checking BigQuery for a purchase event carrying transaction_id=${priorSubscription.id} (subscription created ${priorCreatedIso})...`,
      );
      const result = await pollForPurchaseEvent(
        { transactionId: priorSubscription.id, projectId, datasetId, location, lookbackDays },
        { attempts: 3, intervalMs: 10_000 },
      );
      tablesQueried = result.tablesQueried;
      console.log(`BigQuery purchase lookup: found=${result.found} (tables queried: ${result.tablesQueried.join(", ")})`);
      if (result.found) {
        foundTransactionId = priorSubscription.id;
        break;
      }
      missing.push({ id: priorSubscription.id, createdIso: priorCreatedIso });
      console.log(
        `::warning::purchase event for subscription ${priorSubscription.id} (created ${priorCreatedIso}) is not in ${result.tablesQueried.join(", ")}`,
      );
    }
    const oldest = missing[missing.length - 1];
    expect(
      foundTransactionId,
      `purchase transaction_id=${missing[0]?.id} (subscription created ${missing[0]?.createdIso}) not in ${tablesQueried.join(", ")}` +
        (missing.length > 1 ? `; ${missing.length} prior subscriptions checked back to ${oldest.id} (created ${oldest.createdIso})` : ""),
    ).not.toBeNull();
  });

  // ============================================================
  // STEP 6b: Verify subscription management is visible
  // After checkout, the "Manage Subscription" button should appear
  // and the billing portal API should return a valid portal URL.
  // ============================================================
  await test.step("Verify subscription management is visible", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 6b: Verify subscription management");
    console.log("=".repeat(60));

    await goToBundlesPage(page, screenshotPath);
    const result = await verifySubscriptionManagement(page, "resident-vat", screenshotPath);
    console.log(`Subscription management verified: button visible, portal URL obtained`);
    expect(result.manageButtonVisible).toBe(true);
    expect(result.portalUrl).toBeTruthy();

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06b-manage-subscription.png`, readerView: true });
  });

  // A pass for a bundle that this account pays for is refused and keeps its use.
  await test.step("A pass for the subscribed bundle answers already_held and keeps its use", async () => {
    await goToBundlesPage(page, screenshotPath);
    const created = await createPassCode(page, "resident-vat", { testPass: true });
    expect(created.ok && created.code).toBeTruthy();

    const redeemAttempt = await page.evaluate(async (code) => {
      const idToken = localStorage.getItem("cognitoIdToken");
      const response = await fetch("/api/v1/pass", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
        body: JSON.stringify({ code }),
      });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    }, created.code);
    console.log(`Pass for the subscribed bundle: ${JSON.stringify(redeemAttempt)}`);
    expect(redeemAttempt.status).toBe(409);
    expect(redeemAttempt.body?.error?.reason ?? redeemAttempt.body?.data?.reason ?? redeemAttempt.body?.reason).toBe("already_held");

    const check = await page.evaluate(async (code) => {
      const response = await fetch(`/api/v1/pass?code=${encodeURIComponent(code)}`);
      return await response.json();
    }, created.code);
    const checkData = check?.data ?? check;
    expect(checkData.valid).toBe(true);
    expect(checkData.usesRemaining).toBe(1);
  });

  // ============================================================
  // STEP 7: Use a token for a VAT submission
  // ============================================================
  await test.step("Submit VAT return (consumes 1 token from resident-vat)", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 7: Submit VAT return");
    console.log("=".repeat(60));

    await goToHomePageUsingMainNav(page, screenshotPath);
    // Navigate to Submit VAT — synthetic mode is set in sessionStorage by index.html
    // because the user's bundle has qualifiers.synthetic = true (from test pass)
    const submitVatButton = page.locator(`button:has-text('Submit VAT (HMRC)')`);
    await expect(submitVatButton).toBeVisible({ timeout: 10_000 });
    await submitVatButton.click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#vatSubmissionForm")).toBeVisible();

    await fillInVat(
      page,
      hmrcVatNumber,
      { periodStart, periodEnd },
      hmrcVatDueAmount,
      undefined,
      runFraudPreventionHeaderValidation,
      screenshotPath,
      allowSyntheticObligations,
    );

    // Submit the form — scope enforcement fetches the catalogue asynchronously before
    // redirecting to HMRC OAuth, and a successful submission's own polling can run far
    // longer than a short fixed wait, so wait - with a long budget and fail-fast on a
    // new error banner - for whichever of the HMRC consent redirect or the VAT
    // submission receipt appears first.
    await page.locator("#submitBtn").click();
    await waitForSuccessOrError(page, {
      successSelector: "#appNameParagraph, #receiptDisplay",
      description: "HMRC consent page or VAT submission receipt",
      timeout: 1_000_000,
      screenshotPath,
    }).catch(() => {});
    const isHmrcAuthPage = await page
      .locator("#appNameParagraph")
      .isVisible()
      .catch(() => false);

    // Handle HMRC OAuth if redirected
    if (isHmrcAuthPage) {
      await acceptCookiesHmrc(page, screenshotPath);
      await goToHmrcAuth(page, screenshotPath);
      await initHmrcAuth(page, screenshotPath);
      await fillInHmrcAuth(page, currentTestUsername, currentTestPassword, screenshotPath);
      await submitHmrcAuth(page, screenshotPath);
      await grantPermissionHmrcAuth(page, screenshotPath);
    }

    // Wait for receipt (success) or error
    const receiptOrError = page.locator("#receiptDisplay, #statusMessagesContainer:has-text('failed')");
    await receiptOrError.first().waitFor({ state: "visible", timeout: 120_000 });

    const receiptVisible = await page
      .locator("#receiptDisplay")
      .isVisible()
      .catch(() => false);
    expect(receiptVisible).toBeTruthy();
    console.log("VAT return submitted successfully");

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-vat-submitted.png`, readerView: true });
  });

  // ============================================================
  // STEP 8: Verify token consumed (99 remaining)
  // ============================================================
  await test.step("Verify token consumed - 99 remaining", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 8: Verify tokens = 99");
    console.log("=".repeat(60));

    await goToHomePageUsingMainNav(page, screenshotPath);
    await goToBundlesPage(page, screenshotPath);

    const tokensAfterSubmission = await getTokensRemaining(page, "resident-vat");
    console.log(`Resident-vat tokens remaining after submission: ${tokensAfterSubmission}`);
    expect(tokensAfterSubmission).toBe(99);

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-tokens-after-submission.png`, readerView: true });
  });

  // ============================================================
  // STEP 9: Check the token usage page
  // ============================================================
  await test.step("Check token usage page shows correct transactions", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("[payment-test]: STEP 9: Verify token usage page");
    console.log("=".repeat(60));

    await goToUsagePage(page, screenshotPath);

    // Verify Token Sources table: resident-vat bundle should be present with 100 granted, 99 remaining
    // (day-guest may or may not appear depending on whether exhausted bundles are shown)
    await verifyTokenSources(
      page,
      [
        {
          bundleId: "resident-vat",
          tokensGranted: 100,
          tokensRemainingAtLeast: 98,
          tokensRemainingAtMost: 100,
        },
      ],
      screenshotPath,
    );

    // Verify Token Consumption table: at least 1 submit-vat entry from the VAT submission in Step 7
    // The resident-vat bundle should have at least 1 consumption event
    await verifyTokenConsumption(
      page,
      [
        {
          activity: "submit-vat",
          minCount: 1,
          tokensUsed: 1,
        },
      ],
      screenshotPath,
    );

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-usage-page-full.png`, fullPage: true, readerView: true });
    console.log("[payment-test]: Usage page verification complete.");
  });

  // ============================================================
  // STEP 10: Navigate to Stripe portal, cancel subscription
  // After all business activities are complete, exercise the
  // Stripe billing portal and cancel the subscription.
  // Simulator: skips portal (mock redirects straight back).
  // Proxy/CI/Prod: real Stripe portal, real cancellation.
  // ============================================================
  await test.step("Navigate to Stripe portal and cancel subscription", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 10: Navigate to Stripe portal and cancel subscription");
    console.log("=".repeat(60));

    await goToBundlesPage(page, screenshotPath);

    const portalResult = await navigateToStripePortal(page, "resident-vat", screenshotPath);

    if (portalResult.isSimulator) {
      console.log("Simulator detected — skipping portal cancellation");
    } else {
      // Real Stripe portal: verify subscription visible, then cancel
      console.log("In Stripe billing portal — cancelling subscription...");
      const bundlesUrl = new URL("bundles.html", testUrl).href;
      const cancelResult = await cancelSubscriptionViaPortal(page, bundlesUrl, screenshotPath);
      console.log(`Cancellation result: ${JSON.stringify(cancelResult)}`);

      // Verify we landed back on bundles.html
      const currentUrl = page.url();
      console.log(`Post-cancellation URL: ${currentUrl}`);
      expect(currentUrl).toContain("bundles.html");

      // Wait for cancellation webhook (soft fail — don't break the test if webhook is slow)
      const webhookResult = await waitForCancellationWebhook(page, "resident-vat", screenshotPath, { timeoutMs: 30_000 });
      if (webhookResult.timedOut) {
        console.warn("WARNING: Cancellation webhook did not fire within 30s — subscription may still show as active");
      } else {
        console.log(
          `Cancellation webhook confirmed: cancelAtPeriodEnd=${webhookResult.cancelAtPeriodEnd}, status=${webhookResult.subscriptionStatus}`,
        );
      }
    }

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-portal-complete.png`, readerView: true });
  });

  // ============================================================
  // STEP 10b: Verify subscription.deleted webhook (immediate cancel via API)
  // After the portal cancellation (which sets cancelAtPeriodEnd=true),
  // do an immediate API cancellation to trigger customer.subscription.deleted.
  // This verifies the deletion webhook handler in the pipeline.
  // Simulator: skipped (no real Stripe).
  // Proxy/CI/Prod: real Stripe API call → real webhook → real DynamoDB update.
  // ============================================================
  await test.step("Verify subscription deletion webhook via immediate API cancel", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 10b: Verify subscription.deleted webhook (immediate cancel via Stripe API)");
    console.log("=".repeat(60));

    // Only run when real Stripe is available (Stripe secret key configured)
    const stripeKeyAvailable = !!(
      process.env.STRIPE_SECRET_KEY ||
      process.env.STRIPE_TEST_SECRET_KEY ||
      process.env.STRIPE_SECRET_KEY_ARN ||
      process.env.STRIPE_TEST_SECRET_KEY_ARN
    );
    if (!stripeKeyAvailable) {
      console.log("No Stripe secret key available — skipping deletion webhook verification (simulator mode)");
      return;
    }

    await goToBundlesPage(page, screenshotPath);
    const deletionResult = await verifySubscriptionDeletionWebhook(page, "resident-vat", screenshotPath, { timeoutMs: 45_000 });

    if (deletionResult.skipped) {
      console.log("Subscription already gone — skipping deletion webhook verification");
    } else if (deletionResult.timedOut) {
      console.warn("WARNING: Subscription deletion webhook did not fire within 45s");
    } else if (deletionResult.deleted) {
      console.log(`Subscription deletion webhook confirmed: status=${deletionResult.subscriptionStatus}`);
      expect(deletionResult.subscriptionStatus).toBe("canceled");
    }

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10b-deletion-webhook-complete.png`, readerView: true });
  });

  // ============================================================
  // STEP 10c: Change resident-vat to resident-pro, which includes it
  // Simulator only: with real Stripe the subscription is cancelled by now, and the portal's own
  // page takes the change (infra/stripe/prove-bundle-change.js proves that page).
  // ============================================================
  await test.step("Change to resident-pro, which ends resident-vat", async () => {
    if (webhookActivation) {
      console.log("Real Stripe checkout: the portal change is proved by infra/stripe/prove-bundle-change.js");
      return;
    }
    await goToBundlesPage(page, screenshotPath);
    const change = page.locator('button[data-subscribe][data-bundle-id="resident-pro"][data-interval="annual"]');
    await expect(change).toContainText("Change to Resident Pro");
    await expect(page.locator('[data-bundle-change="resident-pro"]')).toContainText("Resident VAT ends");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10c-change-of-bundle.png`, readerView: true });
    await change.click();

    const heldPaidBundles = () =>
      page.evaluate(async () => {
        const token = localStorage.getItem("cognitoIdToken");
        const response = await fetch("/api/v1/bundle", { headers: { Authorization: `Bearer ${token}` } });
        const { bundles } = await response.json();
        return bundles.filter((b) => b.allocated && b.stripeSubscriptionId).map((b) => b.bundleId);
      });
    await page.waitForURL(/bundles\.html/);
    await expect(page.locator("#currentBundles")).toContainText("Resident Pro");
    expect(await heldPaidBundles()).toEqual(["resident-pro"]);
    await expect(page.locator("#currentBundles")).not.toContainText("Resident VAT");
  });

  // ============================================================
  // STEP 11: Logout
  // ============================================================
  await test.step("Logout", async () => {
    console.log("\n" + "=".repeat(60));
    console.log("STEP 11: Logout");
    console.log("=".repeat(60));

    await logOutAndExpectToBeLoggedOut(page, screenshotPath);
  });

  // ============================================================
  // Test Context JSON
  // ============================================================
  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  const testContext = {
    testId: "paymentBehaviour",
    name: testInfo.title,
    title: "Payment Funnel (App UI)",
    description:
      "Exercises the full conversion funnel (The Human Test Journey): day-guest pass → token exhaustion → upgrade to resident-vat via checkout → VAT submission → token usage verification.",
    hmrcApi: isSyntheticMode() ? "synthetic" : "live",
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
      userSub,
      observedTraceparent,
      testUrl,
      bundlesTested: ["day-guest", "resident-vat"],
    },
    artefactsDir: outputDir,
    screenshotPath,
    testStartTime: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(path.join(outputDir, "testContext.json"), JSON.stringify(testContext, null, 2), "utf-8");
  } catch (_e) {}

  userSub = await extractUserSubFromLocalStorage(page, testInfo);
});
