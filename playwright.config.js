// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// playwright.config.js
import { defineConfig } from "@playwright/test";

// A suite run against a deployed environment hashes the test user's sub, which reads the salt
// secret. The SDK app id in the user agent tells ci's salt-read alarm that the read is a test's;
// prod still counts it. Every behaviour process loads this file, so every such read carries it.
export const BEHAVIOUR_TEST_APP_ID = "submit-behaviour-test";
process.env.AWS_SDK_UA_APP_ID ??= BEHAVIOUR_TEST_APP_ID;

export default defineConfig({
  projects: [
    {
      name: "allBehaviour",
      testDir: "behaviour-tests",
      // testMatch: ["**/submitVat.behaviour.test.js", "**/bundles.behaviour.test.js"],
      testMatch: [
        "**/auth.behaviour.test.js",
        "**/bundles.behaviour.test.js",
        "**/compliance.behaviour.test.js",
        "**/submitVat.behaviour.test.js",
        "**/postVatReturn.behaviour.test.js",
        "**/getVatReturn.behaviour.test.js",
        "**/postVatReturnFraudPreventionHeaders.behaviour.test.js",
        "**/getVatObligations.behaviour.test.js",
        "**/getVatLiabilities.behaviour.test.js",
        "**/getVatPayments.behaviour.test.js",
        "**/getVatPenalties.behaviour.test.js",
        "**/itsaBusinessDetails.behaviour.test.js",
        "**/itsaObligations.behaviour.test.js",
        "**/itsaSelfEmploymentPeriod.behaviour.test.js",
        "**/itsaAnnualSubmission.behaviour.test.js",
        "**/itsaFinalDeclaration.behaviour.test.js",
        "**/passRedemption.behaviour.test.js",
        "**/tokenEnforcement.behaviour.test.js",
        "**/companiesHouse.behaviour.test.js",
      ],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "authBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/auth.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "bundleBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/bundles.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "submitVatBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/submitVat.behaviour.test.js"],
      workers: 1,
      // Overridable so two concurrent runs (see test:submitVatBehaviour-simulator) don't share
      // one outputDir, where one run's cleanup can delete the other's in-flight trace artifacts.
      outputDir: process.env.PLAYWRIGHT_SUBMITVAT_OUTPUT_DIR || "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "postVatReturnFraudPreventionHeadersBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/postVatReturnFraudPreventionHeaders.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "getVatObligationsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/getVatObligations.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "getVatLiabilitiesBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/getVatLiabilities.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "getVatPaymentsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/getVatPayments.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaBusinessDetailsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaBusinessDetails.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaObligationsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaObligations.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaSelfEmploymentPeriodBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaSelfEmploymentPeriod.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaAnnualSubmissionBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaAnnualSubmission.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaUkPropertyPeriodBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaUkPropertyPeriod.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaUkPropertyAnnualSubmissionBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaUkPropertyAnnualSubmission.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaForeignPropertyPeriodBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaForeignPropertyPeriod.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaForeignPropertyAnnualSubmissionBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaForeignPropertyAnnualSubmission.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaLossesAndClaimsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaLossesAndClaims.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaReliefsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaReliefs.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaCisDeductionsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaCisDeductions.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaIncomeBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaIncome.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaFinalDeclarationBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaFinalDeclaration.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "itsaAccountBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/itsaAccount.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "getVatPenaltiesBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/getVatPenalties.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "postVatReturnBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/postVatReturn.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "practiceLicenceBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/practiceLicence.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "getVatReturnBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/getVatReturn.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "complianceBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/compliance.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "helpBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/help.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "vatValidationBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/vatValidation.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "hmrcAssistBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/hmrcAssist.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 600_000,
    },
    {
      name: "vatSchemesBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/vatSchemes.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "passRedemptionBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/passRedemption.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "commissionJourneysBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/commissionJourneys.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 900_000,
    },
    {
      name: "commissionJourneysStripeBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/commissionJourneysStripe.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 3_600_000,
    },
    {
      name: "tokenEnforcementBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/tokenEnforcement.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 600_000,
    },
    {
      name: "generatePassActivityBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/generatePassActivity.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "tokenRefreshBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/tokenRefresh.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "paymentBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/payment.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 600_000,
      use: {
        // Playwright's default headless Chromium reports "HeadlessChrome" in the User-Agent
        // Client Hints, which GA4's bot filter drops — so a real analytics hit from this suite
        // (DIY_SUBMIT_ALLOW_REAL_ANALYTICS=true) needs Chromium's "chrome"-branded headless mode.
        channel: "chromium",
      },
    },
    {
      name: "companiesHouseBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/companiesHouse.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "diyaGlBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/diyaGlStorage.behaviour.test.js", "**/accountingStorage.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "mcpHostedBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/mcpHosted.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "mcpHmrcGrantBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/mcpHmrcGrant.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "mcpPrepareVatReturnBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/mcpPrepareVatReturn.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 600_000,
    },
    {
      name: "diyaGlSubscriptionBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/diyaGlSubscription.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "changeRegisteredOfficeBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/changeRegisteredOffice.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "dueListBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/dueList.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "spreadsheetsDownloadBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/spreadsheetsDownload.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "changeRegisteredEmailBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/changeRegisteredEmail.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "fileMicroEntityAccountsBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/fileMicroEntityAccounts.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "companyTaxReturnBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/companyTaxReturn.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "fileConfirmationStatementBehaviour",
      testDir: "behaviour-tests",
      testMatch: ["**/fileConfirmationStatement.behaviour.test.js"],
      workers: 1,
      outputDir: "./target/behaviour-test-results/",
      timeout: 300_000,
    },
    {
      name: "browser-tests",
      testDir: "web/browser-tests",
      // CI and the cloud workers set PW_BROWSER_WORKERS to run more tests at once, with --workers because Playwright
      // caps a run at half the CPUs. PW_VIDEO, PW_TRACE and PW_SCREENSHOT take a Playwright mode, such as
      // retain-on-failure, in place of a recording of every test.
      workers: Number(process.env.PW_BROWSER_WORKERS || 1),
      outputDir: "./target/browser-test-results/",
      use: {
        // A UK reader's browser: dates in day, month, year order and the clock of Europe/London. Chromium
        // draws a date input in the order of the process's LANG, which the locale option leaves alone.
        locale: "en-GB",
        timezoneId: "Europe/London",
        launchOptions: { env: { ...process.env, LANG: "en_GB.UTF-8" } },
        ...(process.env.PW_VIDEO ? { video: process.env.PW_VIDEO } : {}),
        ...(process.env.PW_TRACE && !process.env.TEST_AUTH_PASSWORD ? { trace: process.env.PW_TRACE } : {}),
        ...(process.env.PW_SCREENSHOT ? { screenshot: process.env.PW_SCREENSHOT } : {}),
      },
    },
  ],

  // Output directory for all artifacts (screenshots, videos, traces, etc.)
  outputDir: "./target/test-results/",

  // Don't delete the output directory before running tests
  preserveOutput: "always",

  use: {
    // A real desktop Chrome UA with a marker appended, not replaced: the Cognito Hosted UI and
    // the site's own visitorClassifier both read the browser tokens. scanRate404Detect.js
    // excludes this marker from its 404-rate query, so behaviour-test traffic never raises a
    // scan alert against a real environment. This is a telemetry filter, not a security control
    // — anyone can send this user agent — see ../private.diyaccounting.co.uk/security/RUNBOOK_INFORMATION_SECURITY.md section 7.5.
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 DIYAccountingProbe/1",
    // Save a video for every test
    video: {
      mode: "on", // 'on', 'retain-on-failure', or 'off'
      size: { width: 1280, height: 1446 }, // (optional)
      // Playwright always uses .webm for video
    },
    // Match viewport to video size so screenshots and recordings align
    viewport: { width: 1280, height: 1446 },
    // Screenshot options
    screenshot: "on",
    // Screenshots are png by default, but jpeg is also possible
    // To get jpeg: page.screenshot({ type: 'jpeg' }) in test code

    // Enable detailed logging
    // A trace holds every filled value, and CI uploads it
    trace: process.env.TEST_AUTH_PASSWORD ? "off" : "on",

    // Anti-detection flags for headless Chrome in CI Docker environments.
    // Stripe's checkout SPA may detect automated browsers and silently block payment
    // processing. These flags make the browser appear more like a regular user session.
    launchOptions: {
      args: ["--disable-blink-features=AutomationControlled", "--disable-features=IsolateOrigins,site-per-process"],
    },
  },

  reporter: [
    [
      "html",
      {
        outputFolder: "target/test-reports/html-report",
        open: "never", // <-- prevent auto-serving and terminal blocking
      },
    ],
    ["list"],
    ["./scripts/playwright-video-reporter.js", { verbose: false }],
  ],

  // Optional: customize test timeout or other settings here
  timeout: 120_000,
});
