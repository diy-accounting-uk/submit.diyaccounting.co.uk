// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileSmallCompanyAccounts.register.browser.test.js
// Revising small company accounts chosen from the Companies House register when the customer has no
// receipt: the register's sets are listed, an iXBRL set fills the form, a set held as a PDF opens
// for the customer to type, and a company with no accounts on the register is refused.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { accountsDocumentCases, microInputFromTestServiceCase } from "@app/test-helpers/accountsDocumentCases.js";
import { buildMicroEntityAccounts } from "@app/services/microEntityAccountsIxbrl.js";
import { openRegisterRevision, lookUpToRevise } from "./accountsRegisterRevisionPage.js";
import { screenshotAtBothWidths } from "./revisedAccountsScreenshots.js";
import { longDateText as longDate } from "../public/lib/long-period.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PAGE_PATH = "companies-house/fileSmallCompanyAccounts.html";
const COMPANY_NUMBER = "04549236";
const PROFILE = {
  companyName: "SMALL COMPANY TEST LIMITED",
  registeredOffice: { addressLine1: "22 While Road", cityOrTown: "Sutton Coldfield", postalCode: "B72 1ND" },
};
const smallCase = accountsDocumentCases().find((candidate) => candidate.name === "small-company-accounts");
const microDocument = buildMicroEntityAccounts(
  microInputFromTestServiceCase(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/companies-house-test-service-cases.json"), "utf8")).find(
      (testCase) => testCase.name === "micro-entity-accounts",
    ),
  ),
);

const PERIOD_END = "2026-03-31";
const PRIOR_END = "2025-03-31";
const SETS = [
  { transactionId: "TX-AMENDED", madeUpDate: PERIOD_END, filedOn: "2026-10-01", accountsType: "small", amended: true, ixbrl: true },
  { transactionId: "TX-ORIGINAL", madeUpDate: PERIOD_END, filedOn: "2026-09-20", accountsType: "small", amended: false, ixbrl: true },
  {
    transactionId: "TX-PAPER",
    madeUpDate: PRIOR_END,
    filedOn: "2025-09-18",
    accountsType: "total-exemption-full",
    amended: false,
    paperFiled: true,
    ixbrl: false,
  },
];
const DOCUMENTS = { "TX-AMENDED": smallCase.xhtml, "TX-ORIGINAL": smallCase.xhtml };

function open(page, sets = SETS, documents = DOCUMENTS) {
  return openRegisterRevision(page, { pagePath: PAGE_PATH, companyNumber: COMPANY_NUMBER, sets, documents, profile: PROFILE });
}

async function openList(page) {
  const opened = await open(page);
  await lookUpToRevise(page, COMPANY_NUMBER);
  return opened;
}

test.describe("File small company accounts page - revising accounts chosen from the register", () => {
  test("lists the accounts the register holds, with the amended set marked", async ({ page }) => {
    await openList(page);
    await expect(page.locator("#registerView")).toBeVisible();
    await expect(page.locator("#registerCompanyNumber")).toHaveText(COMPANY_NUMBER);
    const rows = page.locator("#registerSets tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator(".register-set-amended")).toHaveText("Amended");
    await expect(rows.nth(0)).toContainText("Small company");
    await expect(rows.nth(2)).toContainText("Small company, full");
    await expect(page.locator("#registerSets caption")).toHaveText("Accounts on the Companies House register");
  });

  test("fills the form from an iXBRL set, with its approval date, and says the revision replaces the amended set", async ({ page }) => {
    await openList(page);
    await page.click("#chooseRegisterSet1");
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionOriginalDate")).toHaveValue("2026-09-15");
    await expect(page.locator("#revisionOriginalDate")).toHaveJSProperty("readOnly", true);
    await expect(page.locator("#periodEnd")).toHaveValue(PERIOD_END);
    await expect(page.locator("#currentDebtors")).not.toHaveValue(/^0?$/);
    await expect(page.locator("#revisionCopyNote")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toHaveText(
      "Companies House already holds amended accounts for this period, filed on 1 October 2026. These revised accounts replace them.",
    );
    await expect(page.locator("#revisionDownloads")).toContainText("Download the accounts being amended");
    await screenshotAtBothWidths(page, "register-ixbrl-set-small");
  });

  test("opens a set held as a PDF with its period end, for the customer to type the figures and the original approval date", async ({
    page,
  }) => {
    const { requests } = await openList(page);
    await page.click("#chooseRegisterSet2");
    await expect(page.locator("#revisionSection")).toBeVisible();
    await expect(page.locator("#revisionRegisterNote")).toContainText(
      `Companies House holds the accounts made up to ${longDate(PRIOR_END)} as a PDF`,
    );
    await expect(page.locator("#periodEnd")).toHaveValue(PRIOR_END);
    await expect(page.locator("#periodStart")).toBeEditable();
    await expect(page.locator("#revisionOriginalDate")).toHaveValue("");
    await expect(page.locator("#revisionOriginalDate")).toBeEditable();
    await expect(page.locator("#revisionCopyNote")).toBeHidden();
    expect(requests.filter((request) => request.includes("TX-PAPER"))).toEqual([]);
  });

  test("says when the register holds no accounts for the company, and files nothing", async ({ page }) => {
    const { requests } = await open(page, [], {});
    await lookUpToRevise(page, COMPANY_NUMBER);
    await expect(page.locator("#statusMessagesContainer .status-error")).toContainText(
      "Companies House holds no accounts for this company, so there are no accounts for revised accounts to replace. Nothing has been filed.",
    );
    await expect(page.locator("#statusMessagesContainer .status-message-next")).toHaveAttribute("href", "fileSmallCompanyAccounts.html");
    await expect(page.locator("#formView")).toBeHidden();
    expect(requests.filter((request) => request.startsWith("POST"))).toEqual([]);
  });

  test("sends a micro-entity's set to the micro-entity accounts page", async ({ page }) => {
    const sets = [{ ...SETS[1], transactionId: "TX-MICRO", accountsType: "micro-entity" }];
    await open(page, sets, { "TX-MICRO": microDocument });
    await lookUpToRevise(page, COMPANY_NUMBER);
    await page.click("#chooseRegisterSet0");
    await expect(page.locator("#statusMessagesContainer .status-error")).toContainText("micro-entity accounts page");
    await expect(page.locator("#statusMessagesContainer .status-message-next")).toHaveAttribute("href", "fileMicroEntityAccounts.html");
    await expect(page.locator("#formView")).toBeHidden();
  });
});
