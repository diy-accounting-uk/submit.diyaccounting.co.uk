// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companiesHouseHeldFiling.browser.test.js
// A filing refused because an earlier filing of the same company and kind holds its lock asks the
// status route about the earlier submission once. A rejected earlier filing is shown with its
// reasons and File again, which files and gets the new outcome; a pending one keeps the wait
// message. The page's own filing and status calls are stubbed here.

import path from "path";
import { test, expect } from "@playwright/test";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/held-filing");

const HELD_REFUSAL = {
  status: 409,
  body: {
    code: "COMPANIES_HOUSE_FILING_IN_PROGRESS",
    submissionNumber: "00001A",
    message:
      "An earlier filing of this is with Companies House. Wait for its result, then try again if you need to. Nothing more has been sent.",
  },
};

async function openPage(page, pagePath) {
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => (url.pathname === "/api/v1/bundle" ? { bundles: [{ bundleId: "resident-ltd", allocated: true }] } : undefined),
  });
  await page.goto(`${SITE_ORIGIN}/${pagePath}`, { waitUntil: "networkidle" });
  await declineConsent(page);
}

test("the accounts page settles a rejected earlier filing through its status call, then File again files", async ({ page }) => {
  await openPage(page, "companies-house/fileMicroEntityAccounts.html");
  await page.evaluate((refusal) => {
    // eslint-disable-next-line no-undef -- the page's own view switch, to the view Submit is on
    showView("previewView");
    document.getElementById("companyAuthCode").value = "ABC123";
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
    window.filingsSent = 0;
    window.statusCalls = [];
    window.submitMicroEntityAccounts = () => {
      window.filingsSent += 1;
      if (window.filingsSent === 1) return Promise.reject(Object.assign(new Error(refusal.body.message), refusal));
      return Promise.resolve({ submissionNumber: "00001B", gatewayTimestamp: "2026-01-31T10:00:00Z", pollInterval: 1 });
    };
    window.pollMicroEntityAccounts = (submissionNumber) => {
      window.statusCalls.push(submissionNumber);
      return Promise.resolve(
        submissionNumber === "00001A"
          ? { submissionNumber, statusCode: "REJECT", rejections: [{ rejectCode: "9999", description: "The made up date is wrong" }] }
          : { submissionNumber, statusCode: "ACCEPT", rejections: [] },
      );
    };
    document.getElementById("submitFilingBtn").click();
  }, HELD_REFUSAL);

  const held = page.locator("#heldFiling");
  await expect(held).toBeVisible();
  await expect(held).toContainText("Companies House rejected your earlier filing (submission 00001A). You can file again now.");
  await expect(held).toContainText("9999: The made up date is wrong");
  expect(await page.evaluate(() => window.statusCalls)).toEqual(["00001A"]);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "accounts-held-rejected.png"), fullPage: false });

  await page.locator("#refileBtn").click();
  await expect(page.locator("#filingResult")).toContainText("Companies House accepted the accounts.");
  expect(await page.evaluate(() => [window.filingsSent, window.statusCalls[0], window.statusCalls.length > 1])).toEqual([
    2,
    "00001A",
    true,
  ]);
});

test("the accounts page keeps the wait message while the earlier filing is pending, and offers no File again", async ({ page }) => {
  await openPage(page, "companies-house/fileMicroEntityAccounts.html");
  await page.evaluate((refusal) => {
    // eslint-disable-next-line no-undef -- the page's own view switch, to the view Submit is on
    showView("previewView");
    document.getElementById("companyAuthCode").value = "ABC123";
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
    window.submitMicroEntityAccounts = () => Promise.reject(Object.assign(new Error(refusal.body.message), refusal));
    window.pollMicroEntityAccounts = (submissionNumber) => Promise.resolve({ submissionNumber, statusCode: "PENDING" });
    document.getElementById("submitFilingBtn").click();
  }, HELD_REFUSAL);

  const held = page.locator("#heldFiling");
  await expect(held).toBeVisible();
  await expect(held).toContainText(
    "Your earlier filing (submission 00001A) is still with Companies House. Wait for its result, then try again.",
  );
  await expect(page.locator("#refileBtn")).toHaveCount(0);
});

test("a form page settles a rejected earlier filing through its status call, then File again files", async ({ page }) => {
  await openPage(page, "companies-house/ceasePsc.html");
  await page.evaluate((refusal) => {
    window.filingsSent = 0;
    window.statusCalls = [];
    window.submitCompaniesHouseForm = () => {
      window.filingsSent += 1;
      if (window.filingsSent === 1) return Promise.reject(Object.assign(new Error(refusal.body.message), refusal));
      return Promise.resolve({ submissionNumber: "00001B", pollInterval: 1 });
    };
    window.pollCompaniesHouseForm = (kind, submissionNumber) => {
      window.statusCalls.push(`${kind}:${submissionNumber}`);
      return Promise.resolve(
        submissionNumber === "00001A"
          ? { submissionNumber, statusCode: "REJECT", rejections: [{ rejectCode: "1234", description: "The cessation date is wrong" }] }
          : { submissionNumber, statusCode: "ACCEPT", rejections: [] },
      );
    };
    const result = document.createElement("div");
    result.id = "heldFilingResult";
    document.querySelector("main").append(result);
    window.companiesHouseFormPage.fileAndShowOutcome({
      kind: "psc-cessation",
      form: {},
      result,
      filed: {
        company: { companyNumber: "00000001", companyName: "HELD LTD" },
        filed: "Notice that a person with significant control has ceased",
      },
    });
  }, HELD_REFUSAL);

  const result = page.locator("#heldFilingResult");
  await expect(result).toContainText("Companies House rejected your earlier filing (submission 00001A). You can file again now.");
  await expect(result).toContainText("1234: The cessation date is wrong");
  expect(await page.evaluate(() => window.statusCalls)).toEqual(["psc-cessation:00001A"]);

  await page.locator("#refileBtn").click();
  await expect(result).toContainText(/Companies House submission number\s*00001B/);
  expect(await page.evaluate(() => window.filingsSent)).toBe(2);
});
