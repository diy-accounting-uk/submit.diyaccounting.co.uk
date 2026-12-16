// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companiesHouseNotYetIndexed.browser.test.js
//
// A status poll of a submission Companies House has not yet indexed answers pending with
// notYetIndexed. A page polls once, then says Companies House is checking the submission and offers
// Check again. Every
// Companies House filing page offers Start a new filing only once Companies House has decided the
// submission, or when the gateway asked for no more polls; a failed status check shows the submission
// as sent, and a submission still pending or unread gets Check again.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { registerCompany } from "@app/http-simulator/fixtures/register.js";

const COMPANY = registerCompany("00000001");

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

// The signed-in person holds the pass the filing pages need.
const HELD_BUNDLES = { bundles: [{ bundleId: "resident-ltd", allocated: true }] };

async function serveSite(page, { language, apiBodies = {} }) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const body =
        Object.entries({ "/api/v1/bundle": HELD_BUNDLES, ...apiBodies }).find(([prefix]) => url.pathname.startsWith(prefix))?.[1] ?? {};
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("siteLanguage", siteLanguage);
  }, language);
}

// Answers each poll by the next entry of answers, the last repeating: "hold" waits until the test
// calls window.releasePoll and then answers ACCEPT, "throw" fails the poll, anything else is the answer.
function answerPollsInPage() {
  return `window.pollAnswer = (pollAnswers) => {
    let polls = 0;
    window.releasePoll = null;
    return async () => {
      const next = pollAnswers[Math.min(polls++, pollAnswers.length - 1)];
      if (next === "throw") throw new Error("Companies House gateway returned an error while polling this submission");
      if (next === "hold") {
        await new Promise((resolve) => {
          window.releasePoll = resolve;
        });
        return { statusCode: "ACCEPT", submissionNumber: "000001", rejections: [], receiptId: "receipt-1" };
      }
      return next;
    };
  };`;
}

// Files on the real accounts page with the submit answered in the page and each poll answered by
// answerPollsInPage's rule. Does not wait for the outcome.
async function fileWithPolls(page, pagePath, answers) {
  await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
  await page.waitForFunction(() => typeof window.handleSubmitFiling === "function" || typeof handleSubmitFiling === "function");
  await page.addScriptTag({ content: answerPollsInPage() });
  await page.evaluate(
    ({ pollAnswers, companyName }) => {
      window.submitMicroEntityAccounts = async () => ({ submissionNumber: "000001", pollInterval: 1 });
      window.pollMicroEntityAccounts = window.pollAnswer(pollAnswers);
      window.buildAccountsPayload = () => ({
        companyNumber: "00000001",
        companyName: "HARBOUR LANE JOINERY LIMITED",
        periodStart: "2025-04-01",
        periodEnd: "2026-03-31",
        balanceSheet: { currentYear: { fixedAssets: 1000, currentAssets: 500, creditorsWithinOneYear: 200, creditorsAfterOneYear: 0 } },
        smallCompany: {
          balanceSheet: {
            currentYear: {
              fixedAssets: 1000,
              stocks: 0,
              debtors: 300,
              cashAtBank: 200,
              bankLoansOverdrafts: 0,
              tradeCreditors: 200,
              corporationTax: 0,
              taxationSocialSecurity: 0,
              otherCreditors: 0,
              creditorsAfterOneYear: 0,
              provisionsForLiabilities: 0,
            },
          },
          profitAndLoss: { currentYear: { turnover: 9000, profit: 1300 } },
        },
      });
      company = { companyNumber: "00000001", companyName };
      showView("previewView");
      document.getElementById("companyAuthCode").value = "ABC123";
      handleSubmitFiling();
    },
    { pollAnswers: answers, companyName: COMPANY.name },
  );
}

const NOT_YET_INDEXED = { submissionNumber: "000001", statusCode: "PENDING", rejections: [], notYetIndexed: true };

test.describe("A submission Companies House has not yet indexed", () => {
  for (const pagePath of ["companies-house/fileMicroEntityAccounts.html", "companies-house/fileSmallCompanyAccounts.html"]) {
    test(`${pagePath} says Companies House is checking the submission, and offers Start a new filing only once Companies House decides`, async ({
      page,
    }) => {
      await serveSite(page, { language: "en" });

      await fileWithPolls(page, pagePath, [NOT_YET_INDEXED, "hold"]);

      const result = page.locator("#filingResult");
      await expect(result).toContainText("Companies House is checking submission 000001.", { timeout: 15000 });
      await expect(page.locator("#startAgainBtn")).toBeHidden();
      await page.locator("#checkAgainBtn").click();
      await page.waitForFunction(() => typeof window.releasePoll === "function");
      await expect(page.locator("#startAgainBtn")).toBeHidden();

      await page.evaluate(() => window.releasePoll());

      await expect(result).toContainText("accepted", { timeout: 15000 });
      await expect(page.locator("#startAgainBtn")).toBeVisible();
    });
  }

  test("the micro-entity page says in Welsh that Companies House is checking the submission", async ({ page }) => {
    await serveSite(page, { language: "cy" });

    await fileWithPolls(page, "cy/companies-house/fileMicroEntityAccounts.html", [NOT_YET_INDEXED]);

    await expect(page.locator("#filingResult")).toContainText("Mae Tŷ’r Cwmnïau yn gwirio cyflwyniad 000001.", { timeout: 15000 });
    await expect(page.locator("#filingResult")).toContainText("Rydym yn anfon copi o’r dderbynneb atoch drwy e-bost");
  });

  test("the micro-entity page still pending after its poll offers Check again and not Start a new filing", async ({ page }) => {
    await serveSite(page, { language: "en" });

    await fileWithPolls(page, "companies-house/fileMicroEntityAccounts.html", [NOT_YET_INDEXED]);

    await expect(page.locator("#checkAgainBtn")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await expect(page.locator("#filingResult")).toContainText("Companies House is checking submission 000001.");
  });

  test("the small company page shows a submission whose first status check fails as sent, with Check again and not Start a new filing", async ({
    page,
  }) => {
    await serveSite(page, { language: "en" });

    await fileWithPolls(page, "companies-house/fileSmallCompanyAccounts.html", ["throw", { ...NOT_YET_INDEXED, notYetIndexed: false }]);

    const result = page.locator("#filingResult");
    await expect(result).toContainText("Submission 000001 was sent to Companies House, and its outcome is not known yet", {
      timeout: 15000,
    });
    await expect(page.locator("#checkAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await expect(page.locator("#statusMessagesContainer")).not.toContainText("Failed to file");
    await expect(page.locator("#resultView")).toBeVisible();
  });

  test("Check again after a failed status check on the small company page shows Companies House's decision", async ({ page }) => {
    await serveSite(page, { language: "en" });

    await fileWithPolls(page, "companies-house/fileSmallCompanyAccounts.html", ["throw", "hold"]);
    await expect(page.locator("#checkAgainBtn")).toBeVisible({ timeout: 15000 });

    await page.locator("#checkAgainBtn").click();
    await page.waitForFunction(() => typeof window.releasePoll === "function");
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await page.evaluate(() => {
      window.resultTexts = [];
      const result = document.getElementById("filingResult");
      new MutationObserver(() => window.resultTexts.push(result.textContent)).observe(result, { childList: true });
      window.releasePoll();
    });

    const result = page.locator("#filingResult");
    await expect(result).toContainText("Companies House accepted the accounts.", { timeout: 15000 });
    await expect(result).toContainText(/Companies House submission number\s*000001/);
    expect(await page.evaluate(() => window.resultTexts.filter((text) => text.includes("was accepted")))).toEqual([]);
    await expect(page.locator("#startAgainBtn")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer")).not.toContainText("Waiting for Companies House's answer");
  });

  test("the micro-entity page offers Check again after a failed status check and not Start a new filing", async ({ page }) => {
    await serveSite(page, { language: "en" });

    await fileWithPolls(page, "companies-house/fileMicroEntityAccounts.html", ["throw"]);

    await expect(page.locator("#filingResult")).toContainText("The status check failed", { timeout: 15000 });
    await expect(page.locator("#checkAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainBtn")).toBeHidden();
  });

  test("the confirmation statement page says a submission is not indexed and offers no Start a new filing while it is pending", async ({
    page,
  }) => {
    await serveSite(page, { language: "en" });
    await page.goto("http://localhost:3000/companies-house/fileConfirmationStatement.html", { waitUntil: "load" });
    await page.waitForFunction(() => typeof window.handleSubmitFiling === "function" || typeof handleSubmitFiling === "function");
    await page.addScriptTag({ content: answerPollsInPage() });
    await page.evaluate(
      ({ notYetIndexed }) => {
        window.submitConfirmationStatement = async () => ({ submissionNumber: "000001", pollInterval: 1 });
        window.pollConfirmationStatement = window.pollAnswer([notYetIndexed]);
        window.buildStatementPayload = () => ({ companyNumber: "00000001" });
        companyAuthCode = "ABC123";
        handleSubmitFiling();
      },
      { notYetIndexed: NOT_YET_INDEXED },
    );

    const result = page.locator("#filingResult");
    await expect(page.locator("#checkAgainBtn")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await expect(result).toContainText("Companies House is checking submission 000001.");
  });

  test("the confirmation statement page shows a submission whose status check fails as sent, with Check again and not Start a new filing", async ({
    page,
  }) => {
    await serveSite(page, { language: "en" });
    await page.goto("http://localhost:3000/companies-house/fileConfirmationStatement.html", { waitUntil: "load" });
    await page.waitForFunction(() => typeof window.handleSubmitFiling === "function" || typeof handleSubmitFiling === "function");
    await page.addScriptTag({ content: answerPollsInPage() });
    await page.evaluate(() => {
      window.submitConfirmationStatement = async () => ({ submissionNumber: "000001", pollInterval: 1 });
      window.pollConfirmationStatement = window.pollAnswer(["throw"]);
      window.buildStatementPayload = () => ({ companyNumber: "00000001" });
      companyAuthCode = "ABC123";
      handleSubmitFiling();
    });

    await expect(page.locator("#filingResult")).toContainText("Submission 000001 was sent to Companies House", { timeout: 15000 });
    await expect(page.locator("#checkAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await expect(page.locator("#statusMessagesContainer")).not.toContainText("Failed to file");
  });

  for (const formPage of ["allotShares", "appointOfficer", "changeCompanyName", "notifyPsc"]) {
    test(`${formPage} offers Start a new filing only once Companies House decides`, async ({ page }) => {
      await serveSite(page, { language: "en" });
      await page.goto(`http://localhost:3000/companies-house/${formPage}.html`, { waitUntil: "load" });
      await page.waitForFunction(() => window.companiesHouseFormPage && window.companiesHouseGatewayPoll);
      await page.addScriptTag({ content: answerPollsInPage() });

      await page.evaluate(() => {
        window.submitCompaniesHouseForm = async () => ({ submissionNumber: "000001", pollInterval: 1 });
        window.pollCompaniesHouseForm = window.pollAnswer(["hold"]);
        showView("resultView");
        window.companiesHouseFormPage.fileAndShowOutcome({
          kind: "form",
          form: {},
          result: document.getElementById("filingResult"),
          filed: { company: { companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" }, filed: "The change" },
        });
      });
      await page.waitForFunction(() => typeof window.releasePoll === "function");
      await expect(page.locator("#startAgainBtn")).toBeHidden();

      await page.evaluate(() => window.releasePoll());

      await expect(page.locator("#filingResult")).toContainText(/Companies House submission number\s*000001/, { timeout: 15000 });
      await expect(page.locator("#startAgainBtn")).toBeVisible();
    });
  }

  test("a form page still pending after its poll offers Check again and not Start a new filing", async ({ page }) => {
    await serveSite(page, { language: "en" });
    await page.goto("http://localhost:3000/companies-house/recordsLocation.html", { waitUntil: "load" });
    await page.waitForFunction(() => window.companiesHouseFormPage && window.companiesHouseGatewayPoll);
    await page.addScriptTag({ content: answerPollsInPage() });

    await page.evaluate(
      ({ pending }) => {
        window.submitCompaniesHouseForm = async () => ({ submissionNumber: "000001", pollInterval: 1 });
        window.pollCompaniesHouseForm = window.pollAnswer([pending, "hold"]);
        showView("resultView");
        window.companiesHouseFormPage.fileAndShowOutcome({
          kind: "form",
          form: {},
          result: document.getElementById("filingResult"),
          filed: { company: { companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" }, filed: "The change" },
        });
      },
      { pending: { submissionNumber: "000001", statusCode: "PENDING", rejections: [] } },
    );

    const result = page.locator("#filingResult");
    await expect(result).toContainText("Companies House is checking submission 000001.", { timeout: 20000 });
    await expect(result).toContainText("Choose Check again");
    await expect(page.locator("#checkAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainBtn")).toBeHidden();

    await page.locator("#checkAgainBtn").click();
    await page.waitForFunction(() => typeof window.releasePoll === "function");
    await page.evaluate(() => window.releasePoll());

    await expect(result).toContainText(/Companies House submission number\s*000001/, { timeout: 15000 });
    await expect(page.locator("#checkAgainBtn")).toHaveCount(0);
    await expect(page.locator("#startAgainBtn")).toBeVisible();
  });

  test("a form page whose status check fails shows the submission as sent, with Check again and not Start a new filing", async ({
    page,
  }) => {
    await serveSite(page, { language: "en" });
    await page.goto("http://localhost:3000/companies-house/removeOfficer.html", { waitUntil: "load" });
    await page.waitForFunction(() => window.companiesHouseFormPage && window.companiesHouseGatewayPoll);
    await page.addScriptTag({ content: answerPollsInPage() });

    await page.evaluate(() => {
      window.submitCompaniesHouseForm = async () => ({ submissionNumber: "000001", pollInterval: 1 });
      window.pollCompaniesHouseForm = window.pollAnswer(["throw"]);
      showView("resultView");
      window.companiesHouseFormPage.fileAndShowOutcome({
        kind: "form",
        form: {},
        result: document.getElementById("filingResult"),
        filed: { company: { companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" }, filed: "The change" },
      });
    });

    await expect(page.locator("#filingResult")).toContainText("Submission 000001 was sent to Companies House", { timeout: 15000 });
    await expect(page.locator("#checkAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainBtn")).toBeHidden();
  });

  test("a form page whose gateway asked for no more polls offers Start a new filing and no Check again", async ({ page }) => {
    await serveSite(page, { language: "en" });
    await page.goto("http://localhost:3000/companies-house/removeOfficer.html", { waitUntil: "load" });
    await page.waitForFunction(() => window.companiesHouseFormPage && window.companiesHouseGatewayPoll);
    await page.addScriptTag({ content: answerPollsInPage() });

    await page.evaluate(() => {
      window.submitCompaniesHouseForm = async () => ({ submissionNumber: "000001", pollInterval: 0 });
      window.pollCompaniesHouseForm = window.pollAnswer([{ submissionNumber: "000001", statusCode: "PENDING", rejections: [] }]);
      showView("resultView");
      window.companiesHouseFormPage.fileAndShowOutcome({
        kind: "form",
        form: {},
        result: document.getElementById("filingResult"),
        filed: { company: { companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" }, filed: "The change" },
      });
    });

    await expect(page.locator("#filingResult")).toContainText("Companies House is checking submission 000001.", { timeout: 15000 });
    await expect(page.locator("#checkAgainBtn")).toHaveCount(0);
    await expect(page.locator("#startAgainBtn")).toBeVisible();
  });
});
