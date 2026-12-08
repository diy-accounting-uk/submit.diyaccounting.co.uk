// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountsPageFields.browser.test.js
// The micro-entity and small company accounts pages' fields that are not ledger lines put the section or paragraph that asks
// for the answer after their label, in brackets, and their note links to it. A note
// the page writes keeps its words and gains the link.

import path from "path";
import { test, expect } from "@playwright/test";
import { lookUpCompany, serveAccountsSite } from "./accountsLinesSite.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/accounts-page-fields");

async function openPage(page, name, { welsh = false } = {}) {
  await serveAccountsSite(page);
  await lookUpCompany(page, name, "00000001", { welsh });
  await expect(page.locator('label[for="directorsAdvanceTerms"]')).toContainText(
    welsh ? "Deddf Cwmnïau adran 413" : "Companies Act section 413",
  );
}

async function shoot(page, locator, name) {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await locator.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${width}.png`), fullPage: false });
  }
}

test("the micro-entity page's dormant, share, office and advance fields carry their reference and its link", async ({ page }) => {
  await openPage(page, "fileMicroEntityAccounts");
  await expect(page.locator('label[for="dormant"]')).toHaveText(
    "The company was dormant throughout the period (Companies Act section 1169)",
  );
  await expect(page.locator("#dormant-hint")).toContainText("no significant accounting transaction");
  await expect(page.locator("#dormant-hint a")).toHaveAttribute("href", "https://www.legislation.gov.uk/ukpga/2006/46/section/1169");
  await expect(page.locator("#dormant-hint a")).toHaveText("Companies Act 2006, section 1169");

  await page.locator("#dormant").check();
  await expect(page.locator('label[for="shareClass"]')).toHaveText("Share class (Companies Act section 629)");
  await expect(page.locator("#shareClass-hint")).toContainText("the same in every respect");
  await expect(page.locator("#shareClass")).toHaveAttribute("aria-describedby", /shareClass-hint/);
  await expect(page.locator('label[for="nominalValue"]')).toHaveText("Nominal value of each share, in pounds (Companies Act section 542)");
  await expect(page.locator("#nominalValue-hint")).toContainText("For example, 1 or 0.01.");
  await expect(page.locator("#nominalValue-hint a")).toHaveAttribute("href", "https://www.legislation.gov.uk/ukpga/2006/46/section/542");

  const office = page.locator("#officeHint").locator("xpath=preceding-sibling::h3[1]");
  await expect(office).toHaveText("Registered office (Companies Act section 86)");
  await expect(page.locator("#registeredOffice-hint a")).toHaveAttribute("href", "https://www.legislation.gov.uk/ukpga/2006/46/section/86");

  await expect(page.locator("#directorsAdvanceTerms-hint a")).toHaveCount(1);
  await expect(page.locator('label[for="directorsAdvanceAtEnd"]')).toHaveText(
    "Owed by the director at the end of the year (Companies Act section 413)",
  );
  await expect(page.locator('label[for="averageEmployees"]')).toContainText("Companies Act section 411");
  await expect(page.locator('label[for="averageEmployeesPriorYear"]')).toHaveText(
    "Average number of employees in the previous period (Companies Act section 411)",
  );
  await expect(page.locator("#averageEmployeesPriorYear-hint")).toContainText(
    "The same average for the previous period, as last year's accounts give it.",
  );
  await expect(page.locator("#averageEmployeesPriorYear-hint a")).toHaveAttribute(
    "href",
    "https://www.legislation.gov.uk/ukpga/2006/46/section/411",
  );
  await expect(page.locator('label[for="directorName"]')).toContainText("Companies Act section 414");
  await expect(page.locator("#statementSection477ExemptionLabel")).toHaveText(/^The company is entitled to exemption from audit/);
  await shoot(page, page.locator("#dormant"), "micro-dormant");
});

test("the small company page's policies, share capital note and advances carry their reference and its link", async ({ page }) => {
  await openPage(page, "fileSmallCompanyAccounts");
  await expect(page.locator('label[for="accountingPolicies"]')).toHaveText("Accounting policies (Schedule 1 paragraph 44)");
  await expect(page.locator("#accountingPolicies-hint a")).toHaveAttribute(
    "href",
    "https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/44",
  );
  await expect(page.locator('label[for="goingConcernStatement"]')).toHaveText("Going concern statement (Schedule 1 paragraph 11)");
  await expect(page.locator("#goingConcernStatement-hint")).toContainText("With a material uncertainty, describe it");
  await expect(page.locator("#goingConcernStatement-hint a")).toHaveAttribute(
    "href",
    "https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/11",
  );
  await expect(page.locator("#revenueRecognitionPolicy-hint")).toHaveCount(0);
  await expect(page.locator("#morePolicies > p.hint a")).toHaveText("The accounts regulations, Schedule 1, paragraph 44");
  await expect(page.locator("#morePolicies > p.hint")).toContainText("under its own heading");

  await expect(page.locator('label[for="includeShareCapitalNote"]')).toHaveText(
    "Add a note on the shares allotted (Schedule 1 paragraph 47)",
  );
  await expect(page.locator("#includeShareCapitalNote-hint")).toContainText("The note states the number of shares");
  await expect(page.locator("#includeShareCapitalNote-hint a")).toHaveAttribute(
    "href",
    "https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/47",
  );
  await page.locator("#includeShareCapitalNote").check();
  await expect(page.locator('label[for="shareCapitalClass"]')).toHaveText("Share class (Companies Act section 629)");
  await expect(page.locator('label[for="shareCapitalNominalValue"]')).toContainText("Companies Act section 542");

  await expect(page.locator('label[for="directorsAdvanceName"]')).toHaveText(
    "Director who owes the company money (Companies Act section 413)",
  );
  await expect(page.locator("#directorsAdvanceName-hint a")).toHaveAttribute(
    "href",
    "https://www.legislation.gov.uk/ukpga/2006/46/section/413",
  );
  await shoot(page, page.locator("#includeShareCapitalNote"), "small-share-capital");
  await page.locator("#morePolicies summary").click();
  await shoot(page, page.locator("#revenueRecognitionPolicy"), "small-policies");
});

test("an advance row added on the small company page carries the reference and the note with its own ids", async ({ page }) => {
  await openPage(page, "fileSmallCompanyAccounts");
  await page.evaluate(() => {
    // eslint-disable-next-line no-undef -- the page's own step
    addDirectorsAdvanceRow();
  });
  await expect(page.locator('label[for="directorsAdvanceName-2"]')).toHaveText(
    "Director who owes the company money (Companies Act section 413)",
  );
  await expect(page.locator("#directorsAdvanceName-2")).toHaveAttribute("aria-describedby", /directorsAdvanceName-hint-2/);
  await expect(page.locator("#directorsAdvanceName-hint-2 a")).toHaveCount(1);
});

test("the Welsh pages put the reference in Welsh after the label and mark the links as English", async ({ page }) => {
  await openPage(page, "fileMicroEntityAccounts", { welsh: true });
  await expect(page.locator('label[for="dormant"]')).toHaveText(/\(Deddf Cwmnïau adran 1169\)$/);
  await expect(page.locator("#dormant-hint .lang-mark")).toHaveText("(yn Saesneg)");
  await page.locator("#dormant").check();
  await expect(page.locator("#shareClass-hint")).toContainText("yr un fath ym mhob ffordd");
  await shoot(page, page.locator("#dormant"), "micro-dormant-cy");
});

test("the small company page's Schedule 1 notes lead with their paragraph and say what each asks", async ({ page }) => {
  await openPage(page, "fileSmallCompanyAccounts");
  for (const [id, paragraph] of [
    ["securedDebtsLine", 55],
    ["exceptionalItemLine", 61],
    ["eventsAfterPeriod", 64],
    ["parentUndertakingName", 65],
    ["relatedPartyRelationship", 66],
  ]) {
    await expect(page.locator(`label[for="${id}"]`), id).toContainText(`(Schedule 1 paragraph ${paragraph})`);
    await expect(page.locator(`#${id}-hint a`), id).toHaveAttribute(
      "href",
      `https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/${paragraph}`,
    );
  }
  await expect(page.locator('label[for="creditorsAfterFiveYears"]')).toContainText("Schedule 1 paragraph 55");
  await expect(page.locator("#exceptionalItemLine-hint")).toContainText("amount and nature of each item");
  await expect(page.locator("#eventsAfterPeriod-hint")).toContainText("nature and financial effect");
  await expect(page.locator("#relatedPartyRelationship-hint")).toContainText("not concluded under normal market conditions");
  await shoot(page, page.locator("#scheduleOneNotesSection"), "small-schedule-one-notes");
});
