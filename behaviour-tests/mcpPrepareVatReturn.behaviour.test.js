// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/mcpPrepareVatReturn.behaviour.test.js
//
// The hand-off from an assistant to the browser, by its two links, for a person who starts signed out, with no bundle and
// no HMRC grant. The tools run through a real MCP client over an in-memory transport.
// - The hosted connector's prepare_vat_return works on records in the call. The link its card gets opens the DIYA-GL book on
//   the site of DIYA_GL_BASE_URL, whose File button opens the VAT form with the figures and the book.
// - The figures-only link opens the VAT form itself, from a book opened in the session.
// The form names one next step at a time: sign in, get a pass, connect to HMRC. The person declares and files, and the
// receipt shows, with the link to the DIYA-GL book when the book travelled.

import { test } from "./helpers/playwrightTestWithout.js";
import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { createSession, openBook } from "../mcp/lib/book-tools.js";
import { callHarnessTool } from "../mcp/lib/harness.js";
import { FILING_LINK_META } from "../mcp/lib/hosted-filing-link.js";
import { HOSTED_OVERRIDES } from "../mcp/lib/hosted-tools.js";
import { createServer } from "../mcp/lib/server.js";
import { installDiyaGlSubmitOrigin } from "../scripts/lib/video/diyaGlHandoff.js";
import { vatBox, vatBoxFigure } from "../web/public/lib/vat-box-labels.js";
import { filingViewHandoff } from "./helpers/filing-view-handoff.js";
import {
  addOnPageLogging,
  createHmrcTestUser,
  getEnvVarAndLog,
  longDateText,
  runLocalDynamoDb,
  runLocalHttpServer,
  runLocalOAuth2Server,
} from "./helpers/behaviour-helpers.js";
import { consentToDataCollection } from "./steps/behaviour-steps.js";
import { loginWithCognitoOrMockAuth } from "./steps/behaviour-login-steps.js";
import { clearBundles, ensureBundlePresent, goToBundlesPage } from "./steps/behaviour-bundle-steps.js";
import { completeVat, verifyVatSubmission } from "./steps/behaviour-hmrc-vat-steps.js";
import {
  acceptCookiesHmrc,
  fillInHmrcAuth,
  goToHmrcAuth,
  grantPermissionHmrcAuth,
  initHmrcAuth,
  submitHmrcAuth,
} from "./steps/behaviour-hmrc-steps.js";
import { allowSyntheticObligationsOnForm } from "./steps/behaviour-books-import-steps.js";

dotenvConfigIfNotBlank({ path: ".env" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BOOK_FIXTURE_DIRECTORY = path.join(__dirname, "../mcp/test/fixtures/brickwork-pro-ltd-vat");
const PERIOD_END = "2025-09-30";
const screenshotPath = "target/behaviour-test-results/screenshots/mcp-prepare-vat-return-behaviour-test";

const originalEnv = { ...process.env };

const envFilePath = getEnvVarAndLog("envFilePath", "DIY_SUBMIT_ENV_FILEPATH", null);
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
// "run" goes through the filing view on the site of DIYA_GL_BASE_URL. Any other value stops at that site's page and goes on
// from the hand-off that the view's File button makes, for a site that does not have the view yet.
const usesFilingView = getEnvVarAndLog("usesFilingView", "TEST_DIYA_GL_FILING_VIEW", null) === "run";
const diyaGlBaseUrl = getEnvVarAndLog("diyaGlBaseUrl", "DIYA_GL_BASE_URL", null);

let mockOAuth2Process;
let serverProcess;
let dynamoControl;

test.setTimeout(600_000);

test.beforeEach(async ({}, testInfo) => {
  testInfo.annotations.push({ type: "test-id", description: "mcpPrepareVatReturnBehaviour" });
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

async function callTool(session, tool, args) {
  const answer = await callHarnessTool(session, tool, args);
  expect(answer.ok, `${tool}: ${JSON.stringify(answer.result)}`).toBe(true);
  return answer.result;
}

/** One tool of the hosted connector, answered as the app gets it: the text the assistant reads and the _meta the card gets. */
async function callHostedTool(name, args) {
  const server = createServer(createSession(), { toolNames: [name], overrides: HOSTED_OVERRIDES });
  const client = new Client({ name: "claude-ai", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  try {
    const answer = await client.callTool({ name, arguments: args });
    const text = answer.content.map((part) => part.text ?? "").join("\n");
    expect(answer.isError, text).toBeFalsy();
    return { result: JSON.parse(text), meta: answer._meta ?? {}, text };
  } finally {
    await client.close();
    await server.close();
  }
}

async function hmrcTestBusiness() {
  if (hmrcTestUsername) return { username: hmrcTestUsername, password: hmrcTestPassword, vatNumber: hmrcTestVatNumber };
  const hmrcClientId = process.env.HMRC_SANDBOX_CLIENT_ID || process.env.HMRC_CLIENT_ID;
  const hmrcClientSecret = process.env.HMRC_SANDBOX_CLIENT_SECRET || process.env.HMRC_CLIENT_SECRET;
  if (!hmrcClientId || !hmrcClientSecret) {
    throw new Error("HMRC_SANDBOX_CLIENT_ID/SECRET (or HMRC_CLIENT_ID/SECRET) required to create test users");
  }
  const testUser = await createHmrcTestUser(hmrcClientId, hmrcClientSecret, { serviceNames: ["mtd-vat"] });
  return { username: testUser.userId, password: testUser.password, vatNumber: testUser.vrn };
}

/** The records of the test business: the example DIYA-GL book under the VAT registration number that HMRC gave it. */
function recordsOf({ vatNumber }) {
  const bookToml = readFileSync(path.join(BOOK_FIXTURE_DIRECTORY, "book.toml"), "utf8");
  const named = bookToml.replace(/^"diya-gl:vatNumber" = "\d{9}"$/m, `"diya-gl:vatNumber" = "${vatNumber}"`);
  expect(named).toContain(`"diya-gl:vatNumber" = "${vatNumber}"`);
  return { bookToml: named, linesJsonl: readFileSync(path.join(BOOK_FIXTURE_DIRECTORY, "lines.jsonl"), "utf8") };
}

const nextStep = (page) => page.locator("#handoffArrival .handoff-arrival-next");
const shoot = (page, name) => page.screenshot({ path: `${screenshotPath}/${name}.png` });

async function expectFormHolds(page, { period, figures }, derived) {
  await expect(page.locator("#periodStart")).toHaveValue(period.periodStart, { timeout: 30_000 });
  await expect(page.locator("#periodEnd")).toHaveValue(period.periodEnd);
  for (const [field, figure] of Object.entries(figures)) {
    await expect(page.locator(`#${field}`)).toHaveValue(vatBoxFigure(vatBox(field).box, figure));
  }
  await expect(page.locator("#totalVatDue")).toHaveValue(vatBoxFigure(3, derived.hmrc.totalVatDue));
  await expect(page.locator("#netVatDue")).toHaveValue(vatBoxFigure(5, derived.hmrc.netVatDue));
}

/** From the VAT form, signed out, to the receipt, by the one next step that the form names each time. */
async function followTheNextSteps(page, prepared, derived, business) {
  const summary = page.locator("#handoffArrival .handoff-arrival-summary");
  await test.step("The signed-out form names the return and says that the figures wait", async () => {
    await expect(summary).toContainText("VAT return for 1 July to 30 September 2025", { timeout: 30_000 });
    await expect(nextStep(page)).toHaveText("Sign in to check and file it.");
    await expect(page.locator("#handoffArrival")).toContainText("Your figures wait in this tab while you sign in.");
    await consentToDataCollection(page, screenshotPath);
    await shoot(page, "form-signed-out");
    await page.locator("#signedOutPanel").getByRole("link", { name: "Sign in" }).click();
  });
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);

  await test.step("The sign-in leads back to the form with the figures in it", async () => {
    await expect(page).toHaveURL(/\/hmrc\/vat\/submitVat\.html/, { timeout: 30_000 });
    await expectFormHolds(page, prepared, derived);
  });

  // The test user can hold a bundle from a journey before this one.
  await goToBundlesPage(page, screenshotPath);
  await clearBundles(page, screenshotPath);
  await page.goto(new URL("/hmrc/vat/submitVat.html", baseUrl).toString());

  await test.step("The form asks for a pass first, and Bundles leads back to it", async () => {
    await expect(nextStep(page)).toContainText("You need a pass to submit it.", { timeout: 30_000 });
    await expectFormHolds(page, prepared, derived);
    await shoot(page, "form-no-pass");
    await page.locator("#handoffArrivalPass").click();
    await expect(page).toHaveURL(/\/bundles\.html\?next=/);
    await page.waitForLoadState("networkidle");
    await ensureBundlePresent(page, "Day pass", screenshotPath, { testPass: true });
    await page.locator("#continueToFormLink").click({ timeout: 30_000 });
  });

  await test.step("The form asks for HMRC's grant, and the figures are still in it", async () => {
    await expect(nextStep(page)).toContainText("Next, connect to HMRC", { timeout: 30_000 });
    await expect(summary).toContainText("VAT return for 1 July to 30 September 2025");
    await expectFormHolds(page, prepared, derived);
    await shoot(page, "form-connect");
    await page.locator("#handoffArrivalConnect").click();
  });
  await acceptCookiesHmrc(page, screenshotPath);
  await goToHmrcAuth(page, screenshotPath);
  await initHmrcAuth(page, screenshotPath);
  await fillInHmrcAuth(page, business.username, business.password, screenshotPath);
  await submitHmrcAuth(page, screenshotPath);
  await grantPermissionHmrcAuth(page, screenshotPath);

  await test.step("The user gives the test business's number, declares and submits", async () => {
    await expect(page).toHaveURL(/\/hmrc\/vat\/submitVat\.html/, { timeout: 30_000 });
    await expectFormHolds(page, prepared, derived);
    await page.locator("#vatNumber").fill(business.vatNumber);
    await expect(nextStep(page)).not.toHaveText("Checking what this return needs next.", { timeout: 60_000 });
    await allowSyntheticObligationsOnForm(page);
    await page.locator("#declaration").check();
    await expect(page.locator("#submitBtn")).toBeEnabled();
    await shoot(page, "form-ready");
    await page.locator("#submitBtn").click();
  });
  await completeVat(page, baseUrl, null, screenshotPath);
  await verifyVatSubmission(page, null, screenshotPath);
  await expect(page.locator("#handoffArrival")).toHaveCount(0);
}

test("the card's link opens the DIYA-GL book, and its File button leads to a filed return that links the book", async ({
  page,
  context,
}, testInfo) => {
  addOnPageLogging(page);
  process.env.DIYA_SUBMIT_BASE_URL = baseUrl;
  await installDiyaGlSubmitOrigin(context, baseUrl);
  const business = await hmrcTestBusiness();
  const session = createSession();
  await openBook(session, { path: BOOK_FIXTURE_DIRECTORY });
  const derived = await callTool(session, "derive_vat_return", { periodEnd: PERIOD_END });

  const { result: prepared, link } = await test.step("The connector prepares the return from records in the call", async () => {
    const answer = await callHostedTool("prepare_vat_return", {
      periodEnd: PERIOD_END,
      ...recordsOf(business),
    });
    const filingLink = answer.meta[FILING_LINK_META];
    expect(filingLink, `the answer's _meta holds ${FILING_LINK_META} for the card`).toBeTruthy();
    expect(answer.text).not.toContain(filingLink);
    expect(new URL(filingLink).origin).toBe(new URL(diyaGlBaseUrl).origin);
    return { ...answer, link: filingLink };
  });

  await test.step("The card's link opens the DIYA-GL book on the DIYA-GL site", async () => {
    await page.goto(link);
    await expect(page.locator("body")).toContainText("BrickWork Pro Ltd", { timeout: 30_000 });
    await shoot(page, "card-link-opened");
  });

  await test.step("The File button opens the VAT form", async () => {
    if (!usesFilingView) {
      const message =
        `Stopped at ${new URL(diyaGlBaseUrl).origin}: the filing view is not on this site yet, so the test goes on from the ` +
        "hand-off that its File button makes. Set TEST_DIYA_GL_FILING_VIEW=run to go through the view.";
      console.log(message);
      testInfo.annotations.push({ type: "filing view", description: message });
      await page.goto((await filingViewHandoff(baseUrl, link)).link);
      return;
    }
    await expect(page.getByRole("heading", { name: "Check your VAT return" })).toBeVisible({ timeout: 30_000 });
    await shoot(page, "filing-view");
    await page.getByRole("button", { name: "File with DIY Accounting Submit" }).first().click();
    await expect(page).toHaveURL(new RegExp(`^${new URL(baseUrl).origin}/hmrc/vat/submitVat.html`), { timeout: 30_000 });
  });

  await followTheNextSteps(page, prepared, derived, business);

  await test.step("The receipt names the DIYA-GL book and links it", async () => {
    await expect(page.locator("#filedFillSource")).toContainText("From your DIYA-GL book");
    await expect(page.locator("#filedOpenBookLink")).toHaveAttribute("href", /#book=/);
    await shoot(page, "receipt-with-book");
  });
});

test("the figures-only link opens the VAT form, and the user files the return and sees how to pay it", async ({ page }) => {
  addOnPageLogging(page);
  process.env.DIYA_SUBMIT_BASE_URL = baseUrl;
  const business = await hmrcTestBusiness();
  const session = createSession();
  await openBook(session, { path: BOOK_FIXTURE_DIRECTORY });
  const derived = await callTool(session, "derive_vat_return", { periodEnd: PERIOD_END });

  const prepared = await test.step("The assistant prepares the hand-off", async () => {
    const answer = await callTool(session, "prepare_vat_return", { periodEnd: PERIOD_END });
    expect(answer.figures).toEqual(Object.fromEntries(Object.keys(answer.figures).map((name) => [name, derived.hmrc[name]])));
    expect(Object.keys(answer.figures)).toHaveLength(7);
    expect(new URL(answer.link).origin).toBe(new URL(baseUrl).origin);
    expect(new URL(answer.link).pathname).toBe("/hmrc/vat/submitVat.html");
    expect(answer.instruction).toContain("Nothing has been filed");
    return answer;
  });

  await page.goto(prepared.link);
  await expect(page.locator("#handoffArrival")).toContainText("To see the lines behind these figures", { timeout: 30_000 });
  await followTheNextSteps(page, prepared, derived, business);

  const payment = await test.step("The assistant says what the return leaves to pay and where to pay it", async () => {
    const answer = await callTool(session, "prepare_vat_payment", { periodEnd: PERIOD_END, vrn: business.vatNumber });
    expect(answer.amount).toBe(derived.hmrc.netVatDue);
    expect(answer.direction).toBe(derived.hmrc.vatReclaimedCurrPeriod > derived.hmrc.totalVatDue ? "repayment" : "pay");
    expect(new URL(answer.link).origin).toBe(new URL(baseUrl).origin);
    expect(new URL(answer.link).pathname).toBe("/hmrc/vat/vatLiabilities.html");
    expect(answer.bankDetails).toMatchObject({
      accountName: "HMRC VAT",
      sortCode: "08 32 00",
      accountNumber: "11963155",
      reference: business.vatNumber,
    });
    expect(answer.instruction).toMatch(/Nothing has been paid\.$/);
    return answer;
  });

  await test.step("The user opens the payment link and the liabilities page asks for the VAT number", async () => {
    await page.goto(payment.link);
    await expect(page.locator("#vrn")).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${screenshotPath}/handoff-payment-liabilities.png` });
  });
});
