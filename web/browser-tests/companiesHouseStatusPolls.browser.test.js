// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companiesHouseStatusPolls.browser.test.js
// Each status call of the accounts page is a GetSubmissionStatus request to Companies House, and the
// scheduled presenter poll keeps those to one per 10 minutes or more. After a submission the page
// asks once, after the gateway's PollInterval, and leaves a pending filing to the scheduled poll
// with the receipt email as its answer. A fake clock runs a minute; the page's filing and status
// calls are stubbed.

import path from "path";
import { test, expect } from "@playwright/test";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/companies-house-status-polls");

test("the accounts page asks for a pending filing's status once in a minute and says the receipt comes by email", async ({ page }) => {
  await page.clock.install();
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => (url.pathname === "/api/v1/bundle" ? { bundles: [{ bundleId: "resident-ltd", allocated: true }] } : undefined),
  });
  await page.goto(`${SITE_ORIGIN}/companies-house/fileMicroEntityAccounts.html`, { waitUntil: "networkidle" });
  await declineConsent(page);
  await page.evaluate(() => {
    // eslint-disable-next-line no-undef -- the page's own view switch, to the view Submit is on
    showView("previewView");
    document.getElementById("companyAuthCode").value = "ABC123";
    window.buildAccountsPayload = () => ({});
    window.statusCalls = 0;
    window.submitMicroEntityAccounts = () =>
      Promise.resolve({ submissionNumber: "000001", gatewayTimestamp: "2026-01-31T10:00:00Z", pollInterval: 2 });
    window.pollMicroEntityAccounts = (submissionNumber) => {
      window.statusCalls += 1;
      return Promise.resolve({ submissionNumber, statusCode: "PENDING" });
    };
    document.getElementById("submitFilingBtn").click();
  });

  await page.clock.runFor(60_000);

  const result = page.locator("#filingResult");
  await expect(result).toContainText("Companies House is checking your filing.");
  await expect(result).toContainText("Companies House is checking submission 000001.");
  await expect(result).toContainText("We email you a copy of the receipt when it accepts the filing");
  await expect(page.locator("#checkAgainBtn")).toBeVisible();
  expect(await page.evaluate(() => window.statusCalls)).toBe(1);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "accounts-pending.png"), fullPage: false });

  await page.locator("#checkAgainBtn").click();
  await page.clock.runFor(60_000);
  expect(await page.evaluate(() => window.statusCalls)).toBe(2);
});

const FILING_PAGES = [
  { name: "fileConfirmationStatement", submit: "submitConfirmationStatement", payload: "buildStatementPayload" },
  { name: "fileMicroEntityAccounts", submit: "submitMicroEntityAccounts", payload: "buildAccountsPayload" },
  { name: "fileSmallCompanyAccounts", submit: "submitMicroEntityAccounts", payload: "buildAccountsPayload" },
];
const ACKNOWLEDGEMENTS = [
  {
    language: "English",
    directory: "",
    text: "Submission 000001 accepted by the gateway on 21 December 2026 at 23:46. Waiting for Companies House...",
  },
  {
    language: "Welsh",
    directory: "/cy",
    text: "Derbyniodd y porth gyflwyniad 000001 ar 21 Rhagfyr 2026 am 23:46. Wrthi’n aros am Dŷ’r Cwmnïau...",
  },
];

test.describe("the acknowledgement of a filing Companies House has not decided", () => {
  test.use({ timezoneId: "Europe/London" });

  for (const filingPage of FILING_PAGES) {
    for (const { language, directory, text } of ACKNOWLEDGEMENTS) {
      test(`${filingPage.name} gives the gateway's time as a reader writes it, in ${language}`, async ({ page }) => {
        await page.clock.install();
        await serveRealSite(page, {
          signedIn: true,
          apiHandler: (url) =>
            url.pathname === "/api/v1/bundle" ? { bundles: [{ bundleId: "resident-ltd", allocated: true }] } : undefined,
        });
        await page.goto(`${SITE_ORIGIN}${directory}/companies-house/${filingPage.name}.html`, { waitUntil: "networkidle" });
        await declineConsent(page);
        await page.evaluate(({ submit, payload }) => {
          // eslint-disable-next-line no-undef -- the page's own view switch, to the view Submit is on
          showView("previewView");
          document.getElementById("companyAuthCode").value = "ABC123";
          window[payload] = () => ({});
          window[submit] = () =>
            Promise.resolve({ submissionNumber: "000001", gatewayTimestamp: "2026-12-21T23:46:52.082Z", pollInterval: 30 });
          document.getElementById("submitFilingBtn").click();
        }, filingPage);

        await expect(page.locator("#filingResult")).toHaveText(text);
      });
    }
  }
});
