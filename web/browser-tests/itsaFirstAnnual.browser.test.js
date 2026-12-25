// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaFirstAnnual.browser.test.js
// A person's first annual submission, on the three pages of the real site: HMRC holds nothing for the year, the form
// opens empty and says so, and the save goes from the check page. Any other failure of the load stops the form.

import { expect, test } from "@playwright/test";
import { NOTHING_HELD, fileFromCheckPage, openForeignPage, writesOf } from "./foreignPropertyBooks.js";

const HOLDS_NOTHING = "HMRC holds no annual submission yet for this tax year.";
const PAGES = [
  {
    name: "self-employment",
    file: "annualSubmission.html",
    api: "/api/v1/hmrc/itsa/self-employment/annual",
    async claim(page) {
      await page.locator("#allowanceTypeTrading").check();
      await page.locator("#tradingIncomeAllowance").fill("1000");
    },
    sent: { allowances: { tradingIncomeAllowance: 1000 } },
  },
  {
    name: "UK property",
    file: "ukPropertyAnnualSubmission.html",
    api: "/api/v1/hmrc/itsa/uk-property/annual",
    async claim(page) {
      await page.locator("#allowanceTypePropertyIncome").check();
      await page.locator("#propertyIncomeAllowance").fill("1000");
    },
    sent: { allowances: { propertyIncomeAllowance: 1000 } },
  },
  {
    name: "foreign property",
    file: "foreignPropertyAnnualSubmission.html",
    api: "/api/v1/hmrc/itsa/foreign-property/annual",
    async claim(page) {
      await page.locator("#fa-add").click();
      await page.locator("#fa-1-country").selectOption("FRA");
      await page.locator("#fa-1-allowanceTypePropertyIncome").check();
      await page.locator("#fa-1-propertyIncomeAllowance").fill("1000");
    },
    sent: { foreignProperty: [{ countryCode: "FRA", allowances: { propertyIncomeAllowance: 1000 } }] },
  },
];
const FAILURES = [
  [
    "HMRC's server fails",
    { status: 500, body: { message: "HMRC had a problem", hmrcResponseCode: 500, responseBody: { code: "INTERNAL_SERVER_ERROR" } } },
  ],
  ["the address is not found, and HMRC was not asked", { status: 404, body: { message: "No such address" } }],
];

async function load(page) {
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XAIS12345678910");
  await page.locator("#taxYear").selectOption("2025-26");
  await page.locator("#loadBtn").click();
}

for (const { name, file, api, claim, sent } of PAGES) {
  test.describe(`the first annual submission of ${name}`, () => {
    test("opens an empty form that says so, and saves from the check page", async ({ page }) => {
      const answer = ({ method }) => (method === "GET" ? NOTHING_HELD : { status: 200, body: { correlationId: "corr-1" } });
      const calls = await openForeignPage(page, file, { answers: { [api]: answer } });
      await load(page);
      await expect(page.locator("#annualEditForm")).toBeVisible();
      await expect(page.locator("#annualEditForm")).toContainText(HOLDS_NOTHING);
      await expect(page.locator("#annualEditForm")).not.toContainText("are the ones HMRC has");
      await expect(page.locator("#statusMessagesContainer")).toBeEmpty();
      await claim(page);
      await fileFromCheckPage(page, "saveBtn");
      await expect(page.locator("#annualSubmissionResults h3").first()).toHaveText("Annual submission saved");
      expect(writesOf(calls)).toHaveLength(1);
      expect(writesOf(calls)[0].body).toMatchObject({ businessId: "XAIS12345678910", taxYear: "2025-26", ...sent });
    });

    for (const [failure, answer] of FAILURES) {
      test(`stays closed and says why when ${failure}`, async ({ page }) => {
        await openForeignPage(page, file, { answers: { [api]: () => answer } });
        await load(page);
        await expect(page.locator("#statusMessagesContainer")).toContainText("Failed to load the annual submission");
        await expect(page.locator("#annualEditForm")).toBeHidden();
      });
    }
  });
}

test("a year with a submission after a first year says that the figures are HMRC's", async ({ page }) => {
  let held = NOTHING_HELD;
  await openForeignPage(page, "annualSubmission.html", {
    answers: { "/api/v1/hmrc/itsa/self-employment/annual": ({ method }) => (method === "GET" ? held : { status: 200, body: {} }) },
  });
  await load(page);
  await expect(page.locator("#annualEditForm")).toContainText(HOLDS_NOTHING);
  await PAGES[0].claim(page);
  await fileFromCheckPage(page, "saveBtn");
  held = { status: 200, body: { allowances: { tradingIncomeAllowance: 700 } } };
  await page.locator("#newSearchBtn").click();
  await load(page);
  await expect(page.locator("#annualEditForm")).toContainText("The figures below are the ones HMRC has for the year.");
  await expect(page.locator("#tradingIncomeAllowance")).toHaveValue("700");
});
