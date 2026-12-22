// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileMicroEntityAccounts.register.browser.test.js
// Revising micro-entity accounts chosen from the Companies House register when the customer has no
// receipt: the register's sets are listed, an iXBRL set fills the form, a set held as a PDF opens
// for the customer to type, and a company with no accounts on the register is refused.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { accountsDocumentCases, microInputFromTestServiceCase, onRegisterCompany } from "@app/test-helpers/accountsDocumentCases.js";
import { buildMicroEntityAccounts } from "@app/services/microEntityAccountsIxbrl.js";
import { addressLine1, PEOPLE, registerCompany, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";
import { openRegisterRevision, lookUpToRevise } from "./accountsRegisterRevisionPage.js";
import { screenshotAtBothWidths } from "./revisedAccountsScreenshots.js";
import { longDateText as longDate } from "../public/lib/long-period.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PAGE_PATH = "companies-house/fileMicroEntityAccounts.html";
const JOINERY = registerCompany(REGISTER_COMPANY_NUMBERS[0]);
const MICRO_TEST_CASE = onRegisterCompany(
  JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/companies-house-test-service-cases.json"), "utf8")).find(
    (testCase) => testCase.name === "micro-entity-accounts",
  ),
  JOINERY,
  PEOPLE.eleanorBramwell,
  { addressLine1: "3 Church Street", cityOrTown: "Whitby", postalCode: "YO22 4DE", country: "England" },
);
const FILED = microInputFromTestServiceCase(MICRO_TEST_CASE);
const PROFILE = {
  companyName: JOINERY.name,
  registeredOffice: {
    addressLine1: addressLine1(JOINERY.address),
    cityOrTown: JOINERY.address.locality,
    postalCode: JOINERY.address.postalCode,
  },
};
const smallCase = accountsDocumentCases().find((candidate) => candidate.name === "small-company-accounts");

const PRIOR_END = `${Number(FILED.periodEnd.slice(0, 4)) - 1}${FILED.periodEnd.slice(4)}`;
const SETS = [
  {
    transactionId: "TX-AMENDED",
    madeUpDate: FILED.periodEnd,
    filedOn: "2026-10-01",
    accountsType: "micro-entity",
    amended: true,
    ixbrl: true,
  },
  {
    transactionId: "TX-ORIGINAL",
    madeUpDate: FILED.periodEnd,
    filedOn: "2026-09-20",
    accountsType: "micro-entity",
    amended: false,
    ixbrl: true,
  },
  {
    transactionId: "TX-PAPER",
    madeUpDate: PRIOR_END,
    filedOn: "2025-09-18",
    accountsType: "micro-entity",
    amended: false,
    paperFiled: true,
    ixbrl: false,
  },
];
const DOCUMENTS = { "TX-AMENDED": buildMicroEntityAccounts(FILED), "TX-ORIGINAL": buildMicroEntityAccounts(FILED) };

const COMPANY_NUMBER = MICRO_TEST_CASE.companyNumber;

function open(page, sets = SETS, documents = DOCUMENTS, { truncated = false } = {}) {
  return openRegisterRevision(page, { pagePath: PAGE_PATH, companyNumber: COMPANY_NUMBER, sets, documents, profile: PROFILE, truncated });
}

async function openList(page) {
  const opened = await open(page);
  await lookUpToRevise(page, COMPANY_NUMBER);
  return opened;
}

test.describe("File micro-entity accounts page - revising accounts chosen from the register", () => {
  test("lists the accounts the register holds, with the amended set marked", async ({ page }) => {
    await openList(page);
    await expect(page.locator("#registerView")).toBeVisible();
    await expect(page.locator("#registerCompanyName")).toHaveText(JOINERY.name);
    const rows = page.locator("#registerSets tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(longDate(FILED.periodEnd));
    await expect(rows.nth(0)).toContainText("1 October 2026");
    await expect(rows.nth(0).locator(".register-set-amended")).toHaveText("Amended");
    await expect(rows.nth(1).locator(".register-set-amended")).toHaveCount(0);
    await expect(rows.nth(2)).toContainText(longDate(PRIOR_END));
    await expect(page.locator("#chooseRegisterSet1")).toHaveAttribute(
      "aria-label",
      `Revise the accounts made up to ${longDate(FILED.periodEnd)}`,
    );
    expect(page.url()).not.toContain("amend=");
    await screenshotAtBothWidths(page, "register-sets");
  });

  test("fills the form from an iXBRL set, with its approval date, and says the revision replaces the amended set", async ({ page }) => {
    await openList(page);
    await page.click("#chooseRegisterSet1");
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).toHaveValue(FILED.directorDateApproved ?? "2026-09-15");
    await expect(page.locator("#revisionOriginalDate")).toHaveJSProperty("readOnly", true);
    await expect(page.locator("#periodEnd")).toHaveValue(FILED.periodEnd);
    await expect(page.locator("#currentCurrentAssets")).not.toHaveValue(/^0?$/);
    await expect(page.locator("#formCompanyNumber")).toHaveText(COMPANY_NUMBER);
    await expect(page.locator("#revisionRegisterNote")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toHaveText(
      "Companies House already holds amended accounts for this period, filed on 1 October 2026. These revised accounts replace them.",
    );
    await expect(page.locator("#revisionDownloads")).toContainText("Download the accounts being amended");
    expect(page.url()).not.toContain("amend=");
    await screenshotAtBothWidths(page, "register-ixbrl-set");
  });

  test("holds only the revised accounts' prior year after a lookup has filled the form's from the last accounts, and names a typed figure it clears", async ({
    page,
  }) => {
    await open(page);
    const base = `**/api/v1/companies-house/company/${COMPANY_NUMBER}`;
    const answer = (body) => (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    await page.route(base, answer({ ...PROFILE, companyNumber: COMPANY_NUMBER, accountsNextPeriodStart: "2098-05-01" }));
    await page.route(
      `${base}/last-accounts`,
      answer({
        companyNumber: COMPANY_NUMBER,
        outcome: "mapped",
        set: { transactionId: "TX-LAST", madeUpDate: "2098-04-30", filedOn: "2098-10-20", paperFiled: false },
        accounts: { regime: "micro", balanceSheet: { fixedAssets: 4321, prepaymentsAccruedIncome: 10188 }, profitAndLoss: null },
      }),
    );
    await page.fill("#companyNumber", COMPANY_NUMBER);
    await page.click("#companyLookupBtn");
    await expect(page.locator("#priorPrepaymentsAccruedIncome")).toHaveValue("10188");
    await page.fill("#priorProvisionsForLiabilities", "66");
    await page.click("#changeCompanyLink");
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet1");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#priorPrepaymentsAccruedIncome")).toHaveValue("");
    await expect(page.locator("#priorProvisionsForLiabilities")).toHaveValue("");
    await expect(page.locator("#priorFixedAssets")).not.toHaveValue("4321");
    await expect(page.locator(".prior-year-source")).toHaveCount(0);
    await expect(page.locator("#priorYearNote")).toHaveText(
      "The prior-year figures these held before are cleared: Provisions for liabilities.",
    );
  });

  test("opens a set held as a PDF with its period end, for the customer to type the figures and the original approval date", async ({
    page,
  }) => {
    const { requests } = await openList(page);
    await page.click("#chooseRegisterSet2");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toHaveText(
      `Companies House holds the accounts made up to ${longDate(PRIOR_END)} as a PDF, so this page cannot read them. Type the figures as they should be, and the date the original accounts were approved.`,
    );
    await expect(page.locator("#periodEnd")).toHaveValue(PRIOR_END);
    await expect(page.locator("#revisionOriginalDate")).toHaveValue("");
    await expect(page.locator("#revisionOriginalDate")).toBeEditable();
    await expect(page.locator("#currentCurrentAssets")).toHaveValue(/^0?$/);
    expect(requests.filter((request) => request.includes("TX-PAPER"))).toEqual([]);
    await screenshotAtBothWidths(page, "register-pdf-set");
  });

  test("reads a set with no comparatives as first accounts when the register holds no earlier set", async ({ page }) => {
    const firstYear = { ...FILED, balanceSheet: { current: FILED.balanceSheet.current } };
    await open(page, [SETS[1]], { "TX-ORIGINAL": buildMicroEntityAccounts(firstYear) });
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet0");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).not.toHaveValue("");
    await expect(page.locator("#currentCurrentAssets")).toHaveValue(String(FILED.balanceSheet.current.currentAssets));
    await expect(page.locator("#revisionRegisterNote")).toBeHidden();
  });

  test("opens a set it cannot read for the customer to type, when the register holds an earlier set the comparatives are missing for", async ({
    page,
  }) => {
    const noComparatives = buildMicroEntityAccounts({ ...FILED, balanceSheet: { current: FILED.balanceSheet.current } });
    await open(page, [SETS[1], SETS[2]], { "TX-ORIGINAL": noComparatives });
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet0");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toHaveText(
      `This page cannot read the figures in the accounts made up to ${longDate(FILED.periodEnd)} that Companies House holds. Type the figures as they should be, and the date the original accounts were approved.`,
    );
    await expect(page.locator("#periodEnd")).toHaveValue(FILED.periodEnd);
    await expect(page.locator("#revisionOriginalDate")).toBeEditable();
  });

  test("opens the oldest set of a list cut short for the customer to type, as the comparatives are missing and earlier sets may exist", async ({
    page,
  }) => {
    const noComparatives = buildMicroEntityAccounts({ ...FILED, balanceSheet: { current: FILED.balanceSheet.current } });
    await open(page, [SETS[1]], { "TX-ORIGINAL": noComparatives }, { truncated: true });
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet0");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toHaveText(
      `This page cannot read the figures in the accounts made up to ${longDate(FILED.periodEnd)} that Companies House holds. Type the figures as they should be, and the date the original accounts were approved.`,
    );
    await expect(page.locator("#currentCurrentAssets")).not.toHaveValue(String(FILED.balanceSheet.current.currentAssets));
    await expect(page.locator("#revisionOriginalDate")).toBeEditable();
  });
  test("says when the register holds no accounts for the company, and files nothing", async ({ page }) => {
    const { requests } = await open(page, [], {});
    await lookUpToRevise(page, COMPANY_NUMBER);
    await expect(page.locator("#statusMessagesContainer .status-error")).toContainText(
      "Companies House holds no accounts for this company, so there are no accounts for revised accounts to replace. Nothing has been filed.",
    );
    await expect(page.locator("#statusMessagesContainer .status-message-next")).toHaveText("Start again");
    await expect(page.locator("#statusMessagesContainer .status-message-next")).toHaveAttribute("href", "fileMicroEntityAccounts.html");
    await expect(page.locator("#companyView")).toBeVisible();
    await expect(page.locator("#registerView")).toBeHidden();
    await expect(page.locator("#formView")).toBeHidden();
    expect(requests.filter((request) => request.startsWith("POST"))).toEqual([]);
  });

  test("sends a small company's set to the small company accounts page", async ({ page }) => {
    const sets = [{ ...SETS[1], transactionId: "TX-SMALL", accountsType: "small" }];
    await open(page, sets, { "TX-SMALL": smallCase.xhtml });
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet0");
    await expect(page.locator("#statusMessagesContainer .status-error")).toContainText("small company accounts page");
    await expect(page.locator("#statusMessagesContainer .status-message-next")).toHaveAttribute("href", "fileSmallCompanyAccounts.html");
    await expect(page.locator("#formView")).toBeHidden();
  });

  test("looks the company up to file new accounts when the choice is not ticked", async ({ page }) => {
    const { requests } = await open(page);
    await expect(page.locator("#replacesFiledGroup")).toBeVisible({ timeout: 15000 });
    await page.fill("#companyNumber", COMPANY_NUMBER);
    await page.click("#companyLookupBtn");
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#revisionSection")).toBeHidden();
    expect(requests.filter((request) => request.includes("/filed-accounts"))).toEqual([]);
  });
});
