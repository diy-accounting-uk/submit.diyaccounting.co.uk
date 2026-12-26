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

const INTRO = {
  "": "Nothing has been submitted to Companies House yet.",
  "cy/": "Nid oes dim wedi’i gyflwyno i Dŷ’r Cwmnïau eto.",
};

// Opens an accounts page on its preview, with a payload, a renderer and a refused filing that name an earlier one.
async function openAccountsPreview(page, pagePath) {
  await openPage(page, pagePath);
  await page.evaluate((refusal) => {
    for (const check of ["formProblem", "notesProblem", "capitalAndReservesProblem", "emptyPriorYearWarning"]) window[check] = () => null;
    window.readYear = () => ({ capitalAndReserves: 0 });
    window.netAssetsOf = () => 0;
    window.formErrors = {
      ...window.formErrors,
      requireFormFields: () => true,
      reportMoneyProblems: () => false,
      requireChecked: () => true,
    };
    window.accountsFormSections = { ...window.accountsFormSections, requireCommitments: () => true, requireGoingConcern: () => true };
    window.buildAccountsPayload = () => ({ companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" });
    window.renderMicroEntityAccounts = () => Promise.resolve({ ixbrl: "<html><body>The accounts</body></html>" });
    document.getElementById("periodEnd").value = "2026-03-31";
    document.getElementById("directorDateApproved").value = "2026-06-30";
    window.previewAgain = () => {
      // eslint-disable-next-line no-undef -- the page's own preview, which the form's submit calls
      return handleAccountsFormSubmit({ preventDefault() {}, currentTarget: document.getElementById("accountsForm") });
    };
    window.submitMicroEntityAccounts = () => Promise.reject(Object.assign(new Error(refusal.body.message), refusal));
    window.earlierStatus = "PENDING";
    window.pollMicroEntityAccounts = (submissionNumber) =>
      Promise.resolve({ submissionNumber, statusCode: window.earlierStatus, rejections: [] });
  }, HELD_REFUSAL);
  await page.evaluate(() => window.previewAgain());
  await expect(page.locator("#previewView")).toBeVisible();
  await page.locator("#companyAuthCode").fill("ABC123");
}

for (const pageName of ["fileMicroEntityAccounts", "fileSmallCompanyAccounts"]) {
  for (const [prefix, intro] of Object.entries(INTRO)) {
    test(`${prefix}${pageName}: once the earlier accounts are accepted, the preview does not say that nothing was submitted`, async ({
      page,
    }) => {
      await openAccountsPreview(page, `${prefix}companies-house/${pageName}.html`);
      const preview = page.locator("#previewView");
      const held = page.locator("#heldFiling");
      await expect(preview).toContainText(intro);

      await page.locator("#submitFilingBtn").click();
      await expect(held).toContainText("00001A");
      await expect(preview).toContainText(intro);

      await page.evaluate(() => (window.earlierStatus = "ACCEPT"));
      await page.locator("#submitFilingBtn").click();
      await expect(held).toHaveClass(/outcome--ok/);
      expect(await preview.innerText()).not.toContain(intro);
      await expect(page.locator("#submissionCost")).toBeHidden();
      await expect(page.locator("#submitFilingBtn")).toBeHidden();

      await page.locator("#backToFormBtn").click();
      await page.evaluate(() => window.previewAgain());
      await expect(preview).toContainText(intro);
      await expect(page.locator("#previewIntro")).toBeVisible();
      expect(await page.locator("#submissionCost").evaluate((cost) => cost.style.display)).toBe("");
      await expect(held).toBeHidden();
    });
  }
}

for (const pageName of ["fileMicroEntityAccounts", "fileSmallCompanyAccounts", "fileCompanyTaxReturn"]) {
  test(`${pageName}: the result of an earlier filing stands clear of what is above and below it`, async ({ page }) => {
    await openPage(page, `companies-house/${pageName}.html`);
    const [above, below] = await page.evaluate(() => {
      const held = document.getElementById("heldFiling");
      for (let element = held.parentElement; element.tagName !== "MAIN"; element = element.parentElement) {
        element.hidden = false;
        element.style.display = "block";
      }
      held.hidden = false;
      held.className = "outcome";
      held.textContent = "Your earlier filing is still with Companies House.";
      const isShown = (element) => element.getBoundingClientRect().height > 0;
      let before = held.previousElementSibling;
      while (!isShown(before)) before = before.previousElementSibling;
      let after = held.nextElementSibling;
      while (!isShown(after)) after = after.nextElementSibling;
      const box = held.getBoundingClientRect();
      return [box.top - before.getBoundingClientRect().bottom, after.getBoundingClientRect().top - box.bottom];
    });
    expect(above).toBeGreaterThanOrEqual(12);
    expect(below).toBeGreaterThanOrEqual(12);
  });
}

for (const pageName of ["fileMicroEntityAccounts", "fileSmallCompanyAccounts"]) {
  test(`${pageName}: after a rejected earlier filing the preview has one button that files`, async ({ page }) => {
    await openAccountsPreview(page, `companies-house/${pageName}.html`);
    const own = page.locator("#submitFilingBtn");
    await page.evaluate(() => (window.earlierStatus = "REJECT"));
    await own.click();
    await expect(page.locator("#refileBtn")).toBeVisible();
    await expect(own).toBeHidden();

    await page.evaluate(() => (window.earlierStatus = "PENDING"));
    await page.locator("#refileBtn").click();
    await expect(page.locator("#heldFiling")).toContainText("is still with Companies House");
    await expect(page.locator("#refileBtn")).toHaveCount(0);
    await expect(own).toBeVisible();
  });
}
