// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/spreadsheetsDownload.behaviour.test.js

import { expect } from "@playwright/test";
import { test } from "./helpers/playwrightTestWithout.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  getEnvVarAndLog,
  isSyntheticMode,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn } from "./steps/behaviour-steps.js";
import { clickLogIn, loginWithCognitoOrMockAuth, verifyLoggedInStatus } from "./steps/behaviour-login-steps.js";
import { ensureBundlePresent, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import { REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env" }); // Not checked in, real credentials for the ci/prod lanes

const screenshotPath = "target/behaviour-test-results/screenshots/spreadsheets-download-behaviour-test";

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

const SPREADSHEETS_ORIGIN =
  new URL(baseUrl || "http://localhost/").hostname === "submit.diyaccounting.co.uk"
    ? "https://spreadsheets.diyaccounting.co.uk"
    : "https://ci-spreadsheets.diyaccounting.co.uk";

// The first company of the simulator's register.
const companyNumber = REGISTER_COMPANY_NUMBERS[0];

async function signInWithResidentPro(page) {
  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) await ensureBundlePresent(page, "Resident Pro", screenshotPath, { testPass: true });
}

async function openDownloadPage(page) {
  await page.goto(new URL("spreadsheets/download.html", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await expect(page.locator("#product-select option").first()).toBeAttached({ timeout: 30000 });
}

let mockOAuth2Process;
let serverProcess;
let dynamoControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "spreadsheetsDownloadBehaviour" });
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
});

test("Click through: with Resident Pro, download a package with no donation step, find it in the list, and delete it", async ({ page }) => {
  addOnPageLogging(page);
  await signInWithResidentPro(page);

  await test.step("The page offers the spreadsheets site's products and periods", async () => {
    await openDownloadPage(page);
    await page.selectOption("#product-select", "Company");
    await expect(page.locator("#period-select option").first()).toBeAttached();
    await expect(page.locator("#company-lookup")).toBeVisible();
    // The spreadsheets site's company scripts load from its origin under the page's CSP.
    await expect.poll(() => page.evaluate(() => typeof window.initCompanyLookup)).toBe("function");
    await expect(page.locator("#company-status")).not.toContainText("could not be loaded");
    await page.screenshot({ path: `${screenshotPath}/01-download-page.png`, fullPage: true });
  });

  let packageUrl;
  await test.step("Download links straight to the package's zip, with no donation step", async () => {
    const button = page.locator("#downloadPackageBtn");
    packageUrl = await button.getAttribute("href");
    expect(packageUrl).toMatch(new RegExp(`^${SPREADSHEETS_ORIGIN.replace(/\./g, "\\.")}/zips/.+\\.zip$`));
    expect(packageUrl).not.toContain("donate");
    // The zip is the spreadsheets site's: this run checks that it answers, then records the download
    // the way the button's click does, without leaving the page for the file.
    const zip = await page.request.head(packageUrl);
    expect(zip.ok()).toBe(true);
    await page.evaluate(() => {
      const link = document.getElementById("downloadPackageBtn");
      link.addEventListener("click", (event) => event.preventDefault(), { once: true });
      link.click();
    });
  });

  await test.step("The list shows the package with a direct link to its zip", async () => {
    const item = page.locator("#downloadsList li").first();
    await expect(item).toBeVisible({ timeout: 20000 });
    await expect(item.locator("a.downloads-list-link")).toHaveAttribute("href", packageUrl);
    await expect(page.locator("#downloadsListEmpty")).toBeHidden();
    await page.screenshot({ path: `${screenshotPath}/02-list-with-package.png`, fullPage: true });
  });

  await test.step("The list is the account's: it is there after a reload", async () => {
    await openDownloadPage(page);
    await expect(page.locator("#downloadsList li")).toHaveCount(1, { timeout: 20000 });
  });

  await test.step("Delete takes the package off the list", async () => {
    await page.locator("#downloadsList li .downloads-list-delete").first().click();
    await expect(page.locator("#downloadsList li")).toHaveCount(0, { timeout: 20000 });
    await expect(page.locator("#downloadsListEmpty")).toBeVisible();
    await page.screenshot({ path: `${screenshotPath}/03-list-empty.png`, fullPage: true });
  });
});

test("Click through: with Resident Pro, generate a company's package, and see it in the list with Generate again", async ({ page }) => {
  // The spreadsheets site's generate-package.js skips its donation choice when the page sets
  // GENERATE_SKIP_DONATION; until that change is on the spreadsheets site, this journey waits for it.
  const generateScript = await page.request.get(`${SPREADSHEETS_ORIGIN}/lib/generate-package.js`);
  test.skip(
    !(await generateScript.text()).includes("GENERATE_SKIP_DONATION"),
    `${SPREADSHEETS_ORIGIN}/lib/generate-package.js does not read GENERATE_SKIP_DONATION yet`,
  );
  addOnPageLogging(page);
  await signInWithResidentPro(page);
  await openDownloadPage(page);
  await page.selectOption("#product-select", "Company");

  await test.step("The company lookup finds the company and offers Generate for a year end", async () => {
    await page.fill("#company-query", companyNumber);
    await page.click("#company-search-btn");
    await page.locator("#company-matches button").first().click({ timeout: 20000 });
    await page.locator("#company-periods button").first().click({ timeout: 20000 });
    await expect(page.locator("#company-generate")).toBeVisible();
  });

  await test.step("Generate builds the package, downloads it at once, and adds it to the list", async () => {
    const download = page.waitForEvent("download", { timeout: 120000 });
    await page.click("#company-generate-btn");
    await download;
    await expect(page.locator("#company-generate-donate")).toHaveCount(0);
    const item = page.locator("#downloadsList li").first();
    await expect(item).toContainText(companyNumber, { timeout: 20000 });
    await expect(item.locator(".downloads-list-generate")).toBeVisible();
    await page.screenshot({ path: `${screenshotPath}/04-list-with-generated.png`, fullPage: true });
  });
});
