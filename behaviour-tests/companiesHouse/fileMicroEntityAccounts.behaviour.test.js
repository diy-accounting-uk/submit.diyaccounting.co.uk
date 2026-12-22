// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/companiesHouse/fileMicroEntityAccounts.behaviour.test.js

import { test } from "../helpers/playwrightTestWithout.js";
import { expect } from "@playwright/test";
import fs from "node:fs";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  addOnPageLogging,
  getEnvVarAndLog,
  isSyntheticMode,
  longDateText,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
  runStripeListen,
} from "../helpers/behaviour-helpers.js";
import { consentToDataCollection, goToHomePage, goToHomePageExpectNotLoggedIn } from "../steps/behaviour-steps.js";
import {
  clickLogIn,
  loginWithCognitoOrMockAuth,
  verifyLoggedInStatus,
  logOutAndExpectToBeLoggedOut,
} from "../steps/behaviour-login-steps.js";
import { ensureBundlePresent, goToBundlesPage } from "../steps/behaviour-bundle-steps.js";
import {
  goToFileMicroEntityAccounts,
  goToFileSmallCompanyAccounts,
  fillInSmallCompanyAccountsForm,
  showPreviewPage,
  verifyPreviewContains,
  enterCompanyNumberAndLookUp,
  verifyCompanyLookedUp,
  fillInAccountsForm,
  previewAccounts,
  setGovTestScenario,
  enterCompanyAuthCodeAndSubmit,
  verifyFilingAccepted,
  openFilingCustomerCopy,
  verifyFilingRejected,
  filesThroughRealCompaniesHouseGateway,
  writeFixtureBookZip,
  writeRolledFixtureBookZip,
  writeBuiltIxbrlFile,
  fillAccountsFormFromBook,
  completeMicroEntityAnswersTheBookLeaves,
  completeSmallCompanyAnswersTheBookLeaves,
  fillInDormantAnswers,
  amendFiledAccountsFromCopy,
  openAmendFormAgain,
  reviseAccountsChosenFromTheRegister,
  describeTheRevision,
  verifyRevisionPreview,
  verifyRevisionAccepted,
  verifyRevisionRejected,
  verifyRevisedAccountsOnRecord,
  describeTheSmallCompanyRevision,
  dropCorrectedBookOnTheRevision,
  downloadTheBookAndChangeOneLine,
} from "../steps/behaviour-companies-house-accounts-steps.js";
import {
  companiesHouseFilingCompany,
  companiesHouseLookupFixture,
  isCompaniesHouseSimulatorLane,
  TEST_SERVICE_COMPANIES,
} from "../steps/behaviour-companies-house-filing-steps.js";
import { COMPANY_AUTHENTICATION_CODE, PEOPLE } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env" }); // Not checked in, real credentials for the ci/prod lanes

const screenshotPath = "target/behaviour-test-results/screenshots/file-micro-entity-accounts-behaviour-test";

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

const { companyNumber, companyName } = companiesHouseLookupFixture(envFilePath);

function balancedYear({
  fixedAssets,
  currentAssets,
  creditorsWithinOneYear,
  provisionsForLiabilities = 0,
  calledUpShareCapital,
  profitAndLossAccount,
}) {
  const creditorsAfterOneYear = 0;
  const capitalAndReserves = fixedAssets + (currentAssets - creditorsWithinOneYear) - creditorsAfterOneYear - provisionsForLiabilities;
  return {
    ...(provisionsForLiabilities ? { provisionsForLiabilities } : {}),
    fixedAssets,
    currentAssets,
    creditorsWithinOneYear,
    creditorsAfterOneYear,
    calledUpShareCapital,
    profitAndLossAccount,
    capitalAndReserves,
  };
}

function buildAccounts() {
  return {
    periodStart: "2025-01-01",
    periodEnd: "2025-12-31",
    balanceSheet: {
      currentYear: balancedYear({
        fixedAssets: 1000,
        currentAssets: 5000,
        creditorsWithinOneYear: 2000,
        provisionsForLiabilities: 300,
        calledUpShareCapital: 100,
        profitAndLossAccount: 3600,
      }),
      priorYear: balancedYear({
        fixedAssets: 900,
        currentAssets: 3500,
        creditorsWithinOneYear: 1500,
        provisionsForLiabilities: 200,
        calledUpShareCapital: 100,
        profitAndLossAccount: 2600,
      }),
    },
    averageEmployees: 2,
    director: { name: "Jo Director", dateApproved: "2026-01-15" },
  };
}

const FORMAT_2_PROFIT_AND_LOSS = {
  current: {
    turnover: 20000,
    changeInStocks: 100,
    ownWorkCapitalised: 0,
    otherOperatingIncome: 200,
    rawMaterialsConsumables: 3000,
    otherExternalCharges: 1500,
    staffCosts: 7000,
    depreciation: 300,
    otherOperatingExpenses: 2500,
    interestReceivable: 0,
    interestPayable: 0,
    tax: 600,
  },
  prior: {
    turnover: 15000,
    changeInStocks: -50,
    ownWorkCapitalised: 0,
    otherOperatingIncome: 0,
    rawMaterialsConsumables: 2500,
    otherExternalCharges: 1000,
    staffCosts: 6000,
    depreciation: 250,
    otherOperatingExpenses: 2200,
    interestReceivable: 0,
    interestPayable: 0,
    tax: 200,
  },
};

function buildSmallCompanyAccounts({ withComparatives = false, profitAndLossFormat = 1 } = {}) {
  const currentYear = {
    profitAndLoss:
      profitAndLossFormat === 2
        ? FORMAT_2_PROFIT_AND_LOSS.current
        : { turnover: 20000, costOfSales: 5000, administrativeExpenses: 12000, interestReceivable: 0, tax: 600 },
    balanceSheet: {
      fixedAssets: 1000,
      stocks: 500,
      debtors: 2500,
      cashAtBank: 2000,
      tradeCreditors: 1000,
      corporationTax: 700,
      otherCreditors: 300,
      creditorsAfterOneYear: 0,
      calledUpShareCapital: 100,
      profitAndLossAccount: 3900,
    },
  };
  const priorYear = {
    profitAndLoss:
      profitAndLossFormat === 2
        ? FORMAT_2_PROFIT_AND_LOSS.prior
        : { turnover: 15000, costOfSales: 4000, administrativeExpenses: 10000, interestReceivable: 0, tax: 200 },
    balanceSheet: {
      fixedAssets: 900,
      stocks: 400,
      debtors: 1500,
      cashAtBank: 1600,
      tradeCreditors: 900,
      corporationTax: 500,
      otherCreditors: 100,
      creditorsAfterOneYear: 0,
      calledUpShareCapital: 100,
      profitAndLossAccount: 2800,
    },
  };
  return {
    periodStart: "2025-01-01",
    periodEnd: "2025-12-31",
    currentYear,
    ...(withComparatives ? { priorYear } : {}),
    principalActivity: "Software consultancy",
    accountingPolicies: "The accounts are prepared under the historical cost convention.",
    averageEmployees: 2,
    directors: ["Jo Director", "Alex Jones"],
    dateApproved: "2026-01-15",
  };
}

// The simulator checks the authentication code its register holds; the other lanes file with their own.
const companyAuthCode = isCompaniesHouseSimulatorLane(envFilePath) ? COMPANY_AUTHENTICATION_CODE : "AB12CD";

const fullName = (person) => `${person.forename} ${person.surname}`;
// The books' directors and members, named as people of the simulator's register.
const bookPeople = {
  "Carol Smith": fullName(PEOPLE.eleanorBramwell),
  "David Brown": fullName(PEOPLE.marcusTennant),
  "Emma Wilson": fullName(PEOPLE.priyaHaldane),
};

let mockOAuth2Process;
let serverProcess;
let stripeListenProcess;
let dynamoControl;

test.setTimeout(300_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "fileMicroEntityAccountsBehaviour" });
});

test.beforeAll(async () => {
  console.log("Starting beforeAll hook...");

  if (!envFilePath) {
    throw new Error("Environment variable DIY_SUBMIT_ENV_FILEPATH is not set, assuming no environment; not attempting tests.");
  }

  process.env = {
    ...originalEnv,
  };

  dynamoControl = await runLocalDynamoDb(runDynamoDb, bundleTableName, hmrcApiRequestsTableName, receiptsTableName);
  mockOAuth2Process = await runLocalOAuth2Server(runMockOAuth2);
  // A subscription bundle is granted by Stripe's webhook, so a local server with real Stripe
  // prices needs stripe listen, started before the server reads its signing secret.
  stripeListenProcess = await runStripeListen(new URL("api/v1/billing/webhook", baseUrl).href);
  if (stripeListenProcess) {
    process.env.STRIPE_TEST_WEBHOOK_SECRET = stripeListenProcess.secret;
  }
  serverProcess = await runLocalHttpServer(runTestServer, httpServerPort);

  console.log("beforeAll hook completed successfully");
});

test.afterAll(async () => {
  if (serverProcess) {
    serverProcess.kill();
  }
  if (stripeListenProcess) {
    stripeListenProcess.kill();
  }
  if (mockOAuth2Process) {
    mockOAuth2Process.kill();
  }
  try {
    await dynamoControl?.stop?.();
  } catch {}
});

test("Click through: file micro-entity accounts end to end and see the filing accepted", async ({ page }, testInfo) => {
  const testUrl = baseUrl;

  addOnPageLogging(page);

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);

  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);

  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) {
    await ensureBundlePresent(page, "Resident Ltd", screenshotPath, { testPass: true });
  }
  await goToHomePage(page, screenshotPath);

  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInAccountsForm(page, buildAccounts(), screenshotPath);
  await previewAccounts(page, screenshotPath, { lines: ["Provisions for liabilities"] });
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);
  await openFilingCustomerCopy(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file micro-entity accounts shows the reject reason Companies House returns", async ({ page }, testInfo) => {
  // The reject comes from the simulator's ACCOUNTS_REJECTED scenario; the real gateway has no such
  // scenario and answers a valid test filing PENDING.
  test.skip(filesThroughRealCompaniesHouseGateway(), "the simulator's reject scenario has no counterpart on the real gateway");
  const testUrl = baseUrl;

  addOnPageLogging(page);

  const outputDir = testInfo.outputPath("");
  fs.mkdirSync(outputDir, { recursive: true });

  await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);

  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);

  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) {
    await ensureBundlePresent(page, "Resident Ltd", screenshotPath, { testPass: true });
  }
  await goToHomePage(page, screenshotPath);

  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInAccountsForm(page, buildAccounts(), screenshotPath);
  await previewAccounts(page, screenshotPath);
  await setGovTestScenario(page, "ACCOUNTS_REJECTED", screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingRejected(page, "1", screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

// A revision starts from the receipt of accepted accounts. The real gateway answers a filing PENDING
// while Companies House checks it, so the original has no receipt to revise within a journey.
const REVISION = {
  averageEmployees: 3,
  nonCompliance: "The original accounts gave the average number of employees as 2; it was 3.",
  amendments: "The average number of employees is now 3. No other figure changes.",
  dateApproved: "2026-02-10",
};

function dormantAccounts() {
  const dormantYear = balancedYear({
    fixedAssets: 0,
    currentAssets: 100,
    creditorsWithinOneYear: 0,
    calledUpShareCapital: 100,
    profitAndLossAccount: 0,
  });
  return { ...buildAccounts(), balanceSheet: { currentYear: dormantYear, priorYear: dormantYear }, averageEmployees: 0 };
}

async function fileOriginalAccountsAndOpenTheCopy(page, accounts, { dormant = false } = {}) {
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInAccountsForm(page, accounts, screenshotPath);
  if (dormant)
    await fillInDormantAnswers(page, { tradingStatus: "neverTraded", shareClass: "ordinaryShares", nominalValue: "1" }, screenshotPath);
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);
  await openFilingCustomerCopy(page, screenshotPath);
}

test("Click through: file micro-entity accounts, amend them from the receipt and see the revised accounts accepted", async ({
  page,
}, testInfo) => {
  test.skip(filesThroughRealCompaniesHouseGateway(), "the real gateway leaves the original pending, so it has no receipt to revise");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await fileOriginalAccountsAndOpenTheCopy(page, buildAccounts());
  await amendFiledAccountsFromCopy(page, screenshotPath);
  await describeTheRevision(page, REVISION, screenshotPath);
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: revise micro-entity accounts chosen from the register and see the revised accounts accepted", async ({
  page,
}, testInfo) => {
  test.skip(!isCompaniesHouseSimulatorLane(envFilePath), "the simulator's register holds the filed accounts the journey revises");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await reviseAccountsChosenFromTheRegister(page, companyNumber, screenshotPath);
  await describeTheRevision(page, REVISION, screenshotPath);
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file dormant accounts, amend them from the receipt and see the revised accounts accepted", async ({
  page,
}, testInfo) => {
  test.skip(filesThroughRealCompaniesHouseGateway(), "the real gateway leaves the original pending, so it has no receipt to revise");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await fileOriginalAccountsAndOpenTheCopy(page, dormantAccounts(), { dormant: true });
  await amendFiledAccountsFromCopy(page, screenshotPath);
  await expect(page.locator("#dormant")).toBeChecked();
  await describeTheRevision(page, { ...REVISION, averageEmployees: 1 }, screenshotPath);
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: Companies House rejects the revised accounts, and the fixed revision is accepted", async ({ page }, testInfo) => {
  test.skip(filesThroughRealCompaniesHouseGateway(), "the simulator's reject scenario has no counterpart on the real gateway");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await fileOriginalAccountsAndOpenTheCopy(page, buildAccounts());
  const amendHref = await amendFiledAccountsFromCopy(page, screenshotPath);
  await describeTheRevision(page, REVISION, screenshotPath);
  await verifyRevisionPreview(page, screenshotPath);
  await setGovTestScenario(page, "ACCOUNTS_REJECTED", screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionRejected(page, "1", screenshotPath);

  await openAmendFormAgain(page, amendHref, screenshotPath);
  await describeTheRevision(page, REVISION, screenshotPath);
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

async function signInWithResidentBundle(page, testUrl) {
  await goToHomePageExpectNotLoggedIn(page, testUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
  await goToBundlesPage(page, screenshotPath);
  if (isSyntheticMode()) {
    await ensureBundlePresent(page, "Resident Ltd", screenshotPath, { testPass: true });
  }
  await goToHomePage(page, screenshotPath);
}

for (const filleted of [false, true]) {
  test(`Click through: file ${filleted ? "filleted" : "full"} small company accounts, amend them from the receipt and see the revised accounts accepted`, async ({
    page,
  }, testInfo) => {
    test.skip(filesThroughRealCompaniesHouseGateway(), "the real gateway leaves the original pending, so it has no receipt to revise");
    addOnPageLogging(page);
    fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
    const accounts = buildSmallCompanyAccounts({ withComparatives: true });

    await signInWithResidentBundle(page, baseUrl);
    await goToFileSmallCompanyAccounts(page, screenshotPath);
    await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
    await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
    await fillInSmallCompanyAccountsForm(page, accounts, { filleted }, screenshotPath);
    await previewAccounts(page, screenshotPath);
    await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
    await verifyFilingAccepted(page, screenshotPath);
    await openFilingCustomerCopy(page, screenshotPath);
    await amendFiledAccountsFromCopy(page, screenshotPath);
    await expect(page.locator(filleted ? "#copyFilleted" : "#copyFull")).toBeChecked();
    await describeTheSmallCompanyRevision(page, { revision: REVISION, accounts, filleted }, screenshotPath);
    await verifyRevisionPreview(page, screenshotPath);
    await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
    await verifyRevisionAccepted(page, screenshotPath);
    await verifyRevisedAccountsOnRecord(page, screenshotPath);

    await logOutAndExpectToBeLoggedOut(page, screenshotPath);
  });
}

test("Click through: file small company accounts in full with comparatives and see the filing accepted", async ({ page }, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.morganTechnical);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInSmallCompanyAccountsForm(page, buildSmallCompanyAccounts({ withComparatives: true }), {}, screenshotPath);
  await previewAccounts(page, screenshotPath);
  await verifyPreviewContains(
    page,
    {
      source: ["core:TurnoverRevenue", 'contextRef="y2024"'],
      notInSource: ["section 444(5A)"],
      rendered: ["Profit and loss account", "Directors' report", "Balance sheet", "Notes to the financial statements"],
    },
    screenshotPath,
  );
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file Format 2 small company accounts with comparatives and see the filing accepted", async ({ page }, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.cxoInsight);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInSmallCompanyAccountsForm(
    page,
    buildSmallCompanyAccounts({ withComparatives: true, profitAndLossFormat: 2 }),
    { profitAndLossFormat: 2 },
    screenshotPath,
  );
  await previewAccounts(page, screenshotPath);
  await showPreviewPage(page, "Profit and loss account", screenshotPath);
  await verifyPreviewContains(
    page,
    {
      source: ["core:IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress", "core:OtherExternalCharges", 'contextRef="y2024"'],
      notInSource: ["core:CostSales", "core:AdministrativeExpenses", "section 444(5A)"],
      rendered: [
        "Profit and loss account",
        "Change in stocks of finished goods and in work in progress",
        "Raw materials and consumables",
        "Staff costs",
        "Profit for the financial year",
        "Balance sheet",
      ],
      notRendered: ["Cost of sales", "Administrative expenses"],
    },
    screenshotPath,
  );
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file filleted small company accounts and see the filing accepted", async ({ page }, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.newsquestMedia);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillInSmallCompanyAccountsForm(page, buildSmallCompanyAccounts({ withComparatives: true }), { filleted: true }, screenshotPath);
  await previewAccounts(page, screenshotPath);
  await verifyPreviewContains(
    page,
    {
      source: ["core:NetAssetsLiabilities"],
      notInSource: ["core:TurnoverRevenue"],
      rendered: ["section 444(5A)", "Balance sheet"],
      notRendered: ["Directors' report", "Turnover"],
    },
    screenshotPath,
  );
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: amend micro-entity accounts from the receipt, download them as a DIYA-GL book, change one line, drop it back and see the revised accounts accepted", async ({
  page,
}, testInfo) => {
  test.skip(filesThroughRealCompaniesHouseGateway(), "the real gateway leaves the original pending, so it has no receipt to revise");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const accounts = buildAccounts();

  await signInWithResidentBundle(page, baseUrl);
  await fileOriginalAccountsAndOpenTheCopy(page, accounts);
  await amendFiledAccountsFromCopy(page, screenshotPath);
  const changedBook = await downloadTheBookAndChangeOneLine(page, testInfo.outputPath("downloaded-books"), screenshotPath);
  await dropCorrectedBookOnTheRevision(
    page,
    changedBook,
    `for the period ${longDateText(accounts.periodStart)} to ${longDateText(accounts.periodEnd)}.`,
    screenshotPath,
  );
  await describeTheRevision(
    page,
    {
      ...REVISION,
      nonCompliance: "The original accounts left out sales of 500 made in the year.",
      amendments: "The sales of 500 are now in the debtors, with the Corporation Tax on them in the creditors.",
    },
    screenshotPath,
  );
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file micro-entity accounts from a book, amend them from a corrected book and see the revised accounts accepted", async ({
  page,
}, testInfo) => {
  test.skip(filesThroughRealCompaniesHouseGateway(), "the real gateway leaves the original pending, so it has no receipt to revise");
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("precision-code-ltd", companyNumber, testInfo.outputPath("books"), bookPeople);
  const correctedBookZipFile = await writeFixtureBookZip(
    "precision-code-ltd-loan",
    companyNumber,
    testInfo.outputPath("corrected-books"),
    bookPeople,
  );

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    { currentFixedAssets: "208990" },
    screenshotPath,
  );
  await completeMicroEntityAnswersTheBookLeaves(page, "2026-04-15", screenshotPath);
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);
  await openFilingCustomerCopy(page, screenshotPath);
  await amendFiledAccountsFromCopy(page, screenshotPath);
  await dropCorrectedBookOnTheRevision(page, correctedBookZipFile, "for the period 1 April 2025 to 31 March 2026.", screenshotPath);
  await describeTheRevision(
    page,
    {
      averageEmployees: 3,
      nonCompliance: "The original accounts left out the loan the company took out in the year.",
      amendments: "The loan is now shown in the creditors, and net assets change with it.",
      dateApproved: "2026-04-20",
    },
    screenshotPath,
  );
  await verifyRevisionPreview(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyRevisionAccepted(page, screenshotPath);
  await verifyRevisedAccountsOnRecord(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file micro-entity accounts from a book and see the filing accepted", async ({ page }, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.morganTechnical);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("precision-code-ltd", companyNumber, testInfo.outputPath("books"), bookPeople);

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentFixedAssets: "208990",
      currentCurrentAssets: "206175",
      currentCreditorsWithinOneYear: "60755",
      currentCreditorsAfterOneYear: "46650",
      currentCalledUpShareCapital: "100",
      currentProfitAndLossAccount: "307660",
      currentCapitalAndReserves: "307760",
      priorFixedAssets: "182902",
      priorCapitalAndReserves: "180802",
      averageEmployees: "3",
      directorName: bookPeople["Carol Smith"],
    },
    screenshotPath,
  );
  await completeMicroEntityAnswersTheBookLeaves(page, "2026-04-15", screenshotPath);
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file micro-entity accounts from a book with a year-end accrual and prepayment and see the filing accepted", async ({
  page,
}, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.streatham);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("precision-code-ltd-accruals", companyNumber, testInfo.outputPath("books"), bookPeople);

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentFixedAssets: "208990",
      currentCurrentAssets: "206175",
      currentPrepaymentsAccruedIncome: "1500",
      currentCreditorsWithinOneYear: "60930",
      currentCreditorsAfterOneYear: "46650",
      currentAccrualsDeferredIncome: "840",
      currentCalledUpShareCapital: "100",
      currentProfitAndLossAccount: "308145",
      currentCapitalAndReserves: "308245",
      priorPrepaymentsAccruedIncome: "0",
      priorAccrualsDeferredIncome: "0",
      priorCapitalAndReserves: "180802",
    },
    screenshotPath,
  );
  await completeMicroEntityAnswersTheBookLeaves(page, "2026-04-15", screenshotPath);
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file micro-entity accounts from an iXBRL accounts document and see the filing accepted", async ({
  page,
}, testInfo) => {
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const ixbrlFile = writeBuiltIxbrlFile("micro-entity-accounts", { companyNumber, companyName }, testInfo.outputPath("ixbrl"));

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    ixbrlFile,
    "(FRS 102 2026 taxonomy) for the period 1 April 2025 to 31 March 2026.",
    {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentFixedAssets: "800",
      currentCurrentAssets: "6000",
      currentCreditorsWithinOneYear: "1968",
      currentCalledUpShareCapital: "100",
      currentProfitAndLossAccount: "4732",
      currentCapitalAndReserves: "4832",
      priorFixedAssets: "0",
      priorCapitalAndReserves: "134",
      averageEmployees: "0",
      directorName: "Antony Christopher Cartwright",
    },
    screenshotPath,
  );
  await completeMicroEntityAnswersTheBookLeaves(page, "2026-09-15", screenshotPath);
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: a book with no activity ticks the dormant box on the micro-entity form", async ({ page }, testInfo) => {
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("dormant-ltd", companyNumber, testInfo.outputPath("books"), bookPeople);

  await signInWithResidentBundle(page, baseUrl);
  await goToFileMicroEntityAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "so the dormant box is ticked",
    { currentCalledUpShareCapital: "100", currentProfitAndLossAccount: "0", priorProfitAndLossAccount: "0", averageEmployees: "0" },
    screenshotPath,
  );
  await expect(page.locator("#dormant")).toBeChecked();
  await expect(page.locator("#dormantFields")).toBeVisible();

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});

test("Click through: file small company accounts from a book and see the filing accepted", async ({ page }, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.cxoInsight);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("precision-code-ltd", companyNumber, testInfo.outputPath("books"), bookPeople);

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      currentTurnover: "339200",
      currentOtherOperatingIncome: "2083",
      currentCostOfSales: "18787",
      currentAdministrativeExpenses: "151848",
      currentTax: "28966",
      currentFixedAssets: "208990",
      currentCashAtBank: "192995",
      currentProfitAndLossAccount: "307660",
      noteLandBuildingsCostAtStart: "200000",
      averageEmployees: "3",
      directors: Object.values(bookPeople).join("\n"),
      directorName: bookPeople["Carol Smith"],
    },
    screenshotPath,
  );
  await completeSmallCompanyAnswersTheBookLeaves(
    page,
    {
      principalActivity: "IT consultancy and software development",
      accountingPolicies: "The accounts are prepared under the historical cost convention.",
      dateApproved: "2026-04-15",
    },
    screenshotPath,
  );
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});
test("Click through: file small company accounts from a book with a provision, a long-term debtor, deferred tax and an intangible asset", async ({
  page,
}, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.newsquestMedia);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  const bookZipFile = await writeFixtureBookZip("precision-code-ltd-provisions", companyNumber, testInfo.outputPath("books"), bookPeople);

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    {
      currentFixedAssets: "213790",
      priorFixedAssets: "188302",
      currentDebtorsAfterOneYear: "4000",
      priorDebtorsAfterOneYear: "4000",
      currentProvisionsForLiabilities: "12987",
      priorProvisionsForLiabilities: "4000",
      currentDeferredTax: "11487",
      priorDeferredTax: "2500",
      currentDeferredTaxCharge: "8987",
      intangibleNoteCostAtStart: "6000",
      intangibleNoteAmortisationAtStart: "600",
      intangibleNoteAmortisationCharge: "600",
    },
    screenshotPath,
  );
  await expect(page.locator("#includeIntangibleAssetNote")).toBeChecked();
  await completeSmallCompanyAnswersTheBookLeaves(
    page,
    {
      principalActivity: "IT consultancy and software development",
      accountingPolicies: "The accounts are prepared under the historical cost convention.",
      dateApproved: "2026-04-15",
    },
    screenshotPath,
  );
  await previewAccounts(page, screenshotPath);
  await verifyPreviewContains(
    page,
    {
      source: ["core:IntangibleAssets", "core:ProvisionsForLiabilitiesBalanceSheetSubtotal", "core:DeferredTaxLiabilities"],
      rendered: [
        "Intangible assets",
        "Debtors: amounts falling due after more than one year",
        "Provisions for liabilities",
        "Deferred tax",
        "Other provisions",
        "Deferred tax: origination and reversal of timing differences",
        "213,790",
        "188,302",
        "12,987",
        "11,487",
        "8,987",
        "4,800",
      ],
    },
    screenshotPath,
  );
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});
test("Click through: file small company accounts from a rolled book, with last year's profit and loss and employee count as the prior year", async ({
  page,
}, testInfo) => {
  const { companyNumber, companyName } = companiesHouseFilingCompany(envFilePath, TEST_SERVICE_COMPANIES.millenniumStadium);
  addOnPageLogging(page);
  fs.mkdirSync(testInfo.outputPath(""), { recursive: true });
  // Precision Code a year earlier, so the year it rolls into has ended and can be filed.
  const bookZipFile = await writeRolledFixtureBookZip(
    "precision-code-ltd-year-before",
    companyNumber,
    testInfo.outputPath("books"),
    bookPeople,
  );

  await signInWithResidentBundle(page, baseUrl);
  await goToFileSmallCompanyAccounts(page, screenshotPath);
  await enterCompanyNumberAndLookUp(page, companyNumber, screenshotPath);
  await verifyCompanyLookedUp(page, companyName, companyNumber, screenshotPath);
  await fillAccountsFormFromBook(
    page,
    bookZipFile,
    "for the period 1 April 2025 to 31 March 2026.",
    {
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      priorTurnover: "339200",
      priorOtherOperatingIncome: "2083",
      priorCostOfSales: "18787",
      priorAdministrativeExpenses: "151848",
      priorInterestReceivable: "276",
      priorTax: "28966",
      priorFixedAssets: "208990",
      priorStocks: "6000",
      priorCashAtBank: "192995",
      priorProfitAndLossAccount: "307660",
      averageEmployeesPriorYear: "3",
    },
    screenshotPath,
  );
  await completeSmallCompanyAnswersTheBookLeaves(
    page,
    {
      principalActivity: "IT consultancy and software development",
      accountingPolicies: "The accounts are prepared under the historical cost convention.",
      dateApproved: "2026-04-15",
    },
    screenshotPath,
  );
  await previewAccounts(page, screenshotPath);
  await enterCompanyAuthCodeAndSubmit(page, companyAuthCode, screenshotPath);
  await verifyFilingAccepted(page, screenshotPath);

  await logOutAndExpectToBeLoggedOut(page, screenshotPath);
});
