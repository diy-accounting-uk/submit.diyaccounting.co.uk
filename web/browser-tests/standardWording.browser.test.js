// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/standardWording.browser.test.js
// The standard wording buttons beside the free-text boxes of the micro-entity and small company
// accounts forms: a button fills an empty box, and a box with the person's own text keeps it.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, servePageScripts } from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

async function openFormView(page, pagePath) {
  const url = `http://localhost:3000/${pagePath}`;
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await servePageScripts(page);
  await serveMoneyInput(page);
  const html = fs.readFileSync(path.join(process.cwd(), "web/public", pagePath), "utf-8");
  await page.route(url, async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: html });
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    company = { companyNumber: "00000001", companyName: "HARBOUR LANE JOINERY LIMITED" };
    showView("formView");
  });
}

test.describe("Standard wording on the small company accounts form", () => {
  test("a policy box's button fills the empty box, and the person's own text stays", async ({ page }) => {
    await openFormView(page, "companies-house/fileSmallCompanyAccounts.html");
    await page.locator("#morePolicies > summary").click();
    const box = page.locator("#inventoriesPolicy");
    const button = page.locator('[data-standard-wording-for="inventoriesPolicy"] button');
    await expect(button).toHaveText("Use standard wording");
    await button.click();
    await expect(box).toHaveValue("Stocks are valued at the lower of cost and estimated selling price less costs to complete and sell.");

    const going = page.locator("#goingConcernStatement");
    await going.fill("The company has the support of its bank for the next 12 months.");
    await page.locator('[data-standard-wording-for="goingConcernStatement"] button').click();
    await expect(going).toHaveValue("The company has the support of its bank for the next 12 months.");
  });

  test("the depreciation method offers two choices and selects the rate for the person to type", async ({ page }) => {
    await openFormView(page, "companies-house/fileSmallCompanyAccounts.html");
    await page.locator("#morePolicies > summary").click();
    const choices = page.locator('[data-standard-wording-for="depreciationMethodPolicy"] button');
    await expect(choices).toHaveText(["Straight line", "Reducing balance"]);
    await choices.nth(1).click();
    await page.keyboard.type("25");
    await expect(page.locator("#depreciationMethodPolicy")).toHaveValue(
      "Depreciation is charged to write off the cost of each asset over its useful life on a reducing balance basis at 25% a year.",
    );
  });

  test("the revised accounts statement offers its wording, and the read-only directors' report box offers none", async ({ page }) => {
    await openFormView(page, "companies-house/fileSmallCompanyAccounts.html");
    await expect(page.locator('[data-standard-wording-for="revisionAmendments"] button')).toHaveText("Use standard wording");
    await expect(page.locator('[data-standard-wording-for="directorsReportConsistent"]')).toHaveCount(0);
    await expect(page.locator('[data-standard-wording-for="principalActivity"]')).toHaveCount(0);
  });
});

test.describe("Standard wording on the micro-entity accounts form", () => {
  test("the advance terms offer three choices, and a choice replaces another but not the person's own terms", async ({ page }) => {
    await openFormView(page, "companies-house/fileMicroEntityAccounts.html");
    const terms = page.locator("#directorsAdvanceTerms");
    const choices = page.locator('[data-standard-wording-for="directorsAdvanceTerms"] button');
    await expect(choices).toHaveText([
      "Interest free, repayable on demand",
      "Interest at HMRC's official rate",
      "Interest at a fixed rate",
    ]);
    await choices.nth(0).click();
    await expect(terms).toHaveValue("Interest free if repaid within 12 months of the year end; unsecured; repayable on demand.");
    await choices.nth(1).click();
    await expect(terms).toHaveValue("Interest charged at HMRC's official rate; unsecured; repayable on demand.");
    await terms.fill("Interest at 2% a year; secured on the company van.");
    await choices.nth(0).click();
    await expect(terms).toHaveValue("Interest at 2% a year; secured on the company van.");
  });

  test("the accountant's statement offers two wordings, and its prefilled wording gives way to the ICAEW one", async ({ page }) => {
    await openFormView(page, "companies-house/fileMicroEntityAccounts.html");
    await page.check("#includeAccountantsReport");
    const statement = page.locator("#accountantsStatement");
    const choices = page.locator('[data-standard-wording-for="accountantsStatement"] button');
    await expect(choices).toHaveText(["From your instructions", "ICAEW compilation wording"]);
    await choices.nth(1).click();
    await expect(statement).toHaveValue(
      "We have compiled these financial statements from the accounting records and information and explanations you have given us, in accordance with the requirements of ICAEW as detailed at icaew.com/compilation.",
    );
  });
});
