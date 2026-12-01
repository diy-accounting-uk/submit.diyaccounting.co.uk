// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaIncome.browser.test.js
// Browser tests for the ITSA other income page

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, serveFormErrors, serveCarriedIdentifiers, serveItsaPageScripts, serveHmrcWrite } from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PAGE_URL = "http://localhost:3000/hmrc/itsa/income.html";
const HMRC_JOB = "4557ecb5-fd32-48cc-81f5-e6acd1099f3c";
const OWN_JOB = "7d1c8a51-2f0e-4c39-9a7b-0f5f3a1e2b44";

// The add-on client stands in: each call is recorded, and each read answers what HMRC holds here.
const HELD = {
  dividends: { ukDividends: 1200, otherUkDividends: 85.5 },
  accounts: { savingsAccounts: [{ savingsAccountId: "SAVKB2UVwUTBQGJ", accountName: "Halifax savings" }] },
  savings: { untaxedUkInterest: 88.4 },
  employments: {
    employments: [{ employmentId: HMRC_JOB, employerName: "Pennine Builders Merchants Ltd" }],
    customEmployments: [{ employmentId: OWN_JOB, employerName: "Calder Joinery" }],
  },
  pay: { employment: { pay: { taxablePayToDate: 18250, totalTaxToDate: 1136 } } },
};

async function loadPage(page, { pensions, taxYear = "2025-26", pay = HELD.pay, suspend = false } = {}) {
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    else await route.continue();
  });
  await serveItsaPageScripts(page);
  await serveMoneyInput(page);
  await serveFormErrors(page);
  await serveCarriedIdentifiers(page);
  await serveHmrcWrite(page);

  const html = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/income.html"), "utf-8").replace(
    "<body>",
    `<body><script>
window.showStatus = function(){};
window.hideStatus = function(){};
window.showLoading = function(){};
window.hideLoading = function(){};
window.generateRandomState = function(){ return "test-state"; };
window.getGovClientHeaders = function(){ return Promise.resolve({}); };
const HELD = ${JSON.stringify({ ...HELD, pay })};
const notFound = () => Promise.reject(Object.assign(new Error("Not found"), { status: 404 }));
window.calls = [];
const record = (call, detail, answer) => { window.calls.push({ call, detail }); return Promise.resolve(answer ?? {}); };
window.itsaAddOns = {
  getDividends: () => record("getDividends", null, HELD.dividends),
  saveDividends: (detail) => record("saveDividends", detail, { receiptId: "R-1" }),
  deleteDividends: () => record("deleteDividends"),
  getSavingsAccounts: () => record("getSavingsAccounts", null, HELD.accounts),
  addSavingsAccount: (nino, accountName) => record("addSavingsAccount", { accountName }),
  getSavings: () => record("getSavings", null, HELD.savings),
  saveSavings: (detail) => record("saveSavings", detail),
  getEmployments: () => record("getEmployments", null, HELD.employments),
  addEmployment: (detail) => record("addEmployment", detail),
  deleteEmployment: (nino, taxYear, employmentId) => record("deleteEmployment", { employmentId }),
  getEmploymentPay: (nino, taxYear, employmentId) => (employmentId === "${HMRC_JOB}" ? record("getEmploymentPay", null, HELD.pay) : notFound()),
  saveEmploymentPay: (detail) => record("saveEmploymentPay", detail),
  setEmploymentIgnored: (detail) => record("setEmploymentIgnored", detail),
  getPensionsIncome: () => ${pensions ? `record("getPensionsIncome", null, ${JSON.stringify(pensions)})` : "notFound()"},
  savePensionsIncome: (detail) => record("savePensionsIncome", detail),
  deletePensionsIncome: () => record("deletePensionsIncome"),
};
</script>`,
  );
  await page.route(PAGE_URL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
  await delay(200);
  await page.evaluate(() => sessionStorage.setItem("hmrcGrantId", "grant-1"));
  await page.locator("#nino").fill("AA123456A");
  await page.locator("#taxYear").selectOption(taxYear);
  if (suspend) await page.locator("#suspendTemporalValidations").evaluate((box) => (box.checked = true));
  await page.locator("#loadBtn").click();
  await expect(page.locator("#incomeYear")).toBeVisible();
}

const callsOf = (page, name) => page.evaluate((call) => window.calls.filter((c) => c.call === call).map((c) => c.detail), name);

test.describe("ITSA other income", () => {
  test("shows what HMRC holds in each of the four sections", async ({ page }) => {
    await loadPage(page);

    await expect(page.locator("#incomeYearHeading")).toHaveText("Other income for 2025-26");
    await expect(page.locator("#ukDividends")).toHaveValue("1200");
    await expect(page.locator("#dividendsHeld")).toHaveText("HMRC holds £1,200.00 from UK companies and £85.50 from UK funds.");
    await expect(page.locator(".savings-account legend")).toHaveText("Halifax savings");
    await expect(page.locator("#untaxed-0")).toHaveValue("88.4");
    await expect(page.locator("#untaxed-0-hint")).toHaveText("Leave this blank to clear what HMRC holds for it.");
    await expect(page.locator("#taxed-0-hint")).toHaveText("Leave this blank to clear what HMRC holds for it.");
    await expect(page.locator(".employment")).toHaveCount(2);
    await expect(page.locator("#pay-0")).toHaveValue("18250");
    await expect(page.locator(".employment").nth(1)).toContainText("A job you added.");
    await expect(page.locator("#pensionsHeld")).toHaveText("HMRC holds no foreign pensions for this tax year yet.");
    await expect(page.locator("#deletePensionsBtn")).toBeHidden();
  });

  test("sends the dividends rounded as typed and says HMRC has them", async ({ page }) => {
    await loadPage(page);
    await page.locator("#ukDividends").fill("1,500.25");
    await page.locator("#otherUkDividends").fill("");
    await page.locator("#saveDividendsBtn").click();

    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your dividends. Kept in your receipts as R-1.");
    expect(await callsOf(page, "saveDividends")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", ukDividends: 1500.25, otherUkDividends: null },
    ]);
  });

  test("sends one account's interest, and refuses an account name HMRC would refuse", async ({ page }) => {
    await loadPage(page);
    await page.locator("#taxed-0").fill("12");
    await page.getByRole("button", { name: "Send this account's interest to HMRC" }).click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has the interest on Halifax savings.");
    expect(await callsOf(page, "saveSavings")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", savingsId: "SAVKB2UVwUTBQGJ", untaxedUkInterest: 88.4, taxedUkInterest: 12 },
    ]);

    await page.locator("#accountName").fill("Savings #1");
    await page.locator("#addAccountBtn").click();
    await expect(page.locator(".error-summary")).toContainText("up to 32 letters");
    expect(await callsOf(page, "addSavingsAccount")).toEqual([]);
  });

  test("leaves HMRC's job out of the year, and deletes the person's own", async ({ page }) => {
    await loadPage(page);
    await page.getByRole("button", { name: "Leave this job out of the year" }).click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC will leave your job at Pennine Builders Merchants Ltd out of this year.");
    expect(await callsOf(page, "setEmploymentIgnored")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", employmentId: HMRC_JOB, ignore: true },
    ]);

    await page.getByRole("button", { name: "Delete this job" }).click();
    await page
      .getByRole("group", { name: "Confirm deleting your job at Calder Joinery" })
      .getByRole("button", { name: "Yes, delete" })
      .click();
    expect(await callsOf(page, "deleteEmployment")).toEqual([{ employmentId: OWN_JOB }]);
  });

  test("asks before deleting the dividends, and sends nothing on Keep", async ({ page }) => {
    await loadPage(page);
    await page.locator("#deleteDividendsBtn").click();
    const confirm = page.getByRole("group", { name: "Confirm deleting the dividends" });
    await expect(confirm).toContainText("Delete the dividends for this year? HMRC will no longer hold them.");
    await expect(confirm.getByRole("button", { name: "Yes, delete" })).toBeFocused();
    await confirm.getByRole("button", { name: "Keep" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.locator("#deleteDividendsBtn")).toBeFocused();
    expect(await callsOf(page, "deleteDividends")).toEqual([]);

    await page.locator("#deleteDividendsBtn").click();
    await page.getByRole("button", { name: "Yes, delete" }).click();
    expect(await callsOf(page, "deleteDividends")).toHaveLength(1);
  });

  test("asks before deleting a job or the whole pensions record, one question at a time", async ({ page }) => {
    await loadPage(page);
    await page.getByRole("button", { name: "Delete this job" }).click();
    await expect(page.getByRole("group", { name: "Confirm deleting your job at Calder Joinery" })).toContainText(
      "Delete your job at Calder Joinery? HMRC will no longer hold it.",
    );
    await page.locator("#deleteDividendsBtn").click();
    await expect(page.locator("#incomeDeleteConfirm")).toHaveCount(1);
    await expect(page.getByRole("group", { name: "Confirm deleting the dividends" })).toBeVisible();
    await page.getByRole("button", { name: "Keep" }).click();
    expect(await callsOf(page, "deleteEmployment")).toEqual([]);
    expect(await callsOf(page, "deleteDividends")).toEqual([]);

    await page.locator("#pensionCountry").fill("ESP");
    await page.locator("#pensionTaxable").fill("5000");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your foreign pension.");
    await page.evaluate(() => (document.getElementById("deletePensionsBtn").hidden = false));
    await page.locator("#deletePensionsBtn").click();
    await expect(page.locator("#deletePensionsBtn")).toHaveText("Delete the foreign pensions and overseas contributions");
    await expect(page.getByRole("group", { name: "Confirm deleting the foreign pensions and overseas contributions" })).toContainText(
      "Delete the whole pensions record for this year? HMRC will no longer hold your foreign pensions or your overseas pension contributions.",
    );
    expect(await callsOf(page, "deletePensionsIncome")).toEqual([]);
    await page.getByRole("button", { name: "Yes, delete" }).click();
    expect(await callsOf(page, "deletePensionsIncome")).toHaveLength(1);
  });

  test("sends a job's pay with a tax refund below nothing", async ({ page }) => {
    await loadPage(page);
    await page.locator("#pay-1").fill("4000");
    await page.locator("#tax-1").fill("-20");
    await page.getByRole("button", { name: "Send this job's pay to HMRC" }).nth(1).click();
    await expect(page.locator(".error-summary")).toContainText("Say whether you were an off-payroll worker for this job");
    expect(await callsOf(page, "saveEmploymentPay")).toEqual([]);
    await page.locator("#offpayroll-yes-1").check();
    await page.getByRole("button", { name: "Send this job's pay to HMRC" }).nth(1).click();
    expect(await callsOf(page, "saveEmploymentPay")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", employmentId: OWN_JOB, taxablePayToDate: 4000, totalTaxToDate: -20, offPayrollWorker: true },
    ]);
  });

  test("asks the off-payroll question from 2023-24, prefilled from HMRC's answer, and not before", async ({ page }) => {
    const pay = { employment: { pay: { taxablePayToDate: 18250, totalTaxToDate: 1136 }, offPayrollWorker: false } };
    await loadPage(page, { pay });
    await expect(page.locator("#offpayroll-no-0")).toBeChecked();
    await expect(page.locator("#offpayroll-yes-1")).not.toBeChecked();
    await page.getByRole("button", { name: "Send this job's pay to HMRC" }).first().click();
    expect(await callsOf(page, "saveEmploymentPay")).toEqual([
      {
        nino: "AA123456A",
        taxYear: "2025-26",
        employmentId: HMRC_JOB,
        taxablePayToDate: 18250,
        totalTaxToDate: 1136,
        offPayrollWorker: false,
      },
    ]);
  });

  test("leaves the off-payroll question out before 2023-24", async ({ page }) => {
    await loadPage(page, { taxYear: "2022-23" });
    await expect(page.locator(".off-payroll")).toHaveCount(0);
    await page.getByRole("button", { name: "Send this job's pay to HMRC" }).first().click();
    expect(await callsOf(page, "saveEmploymentPay")).toEqual([
      { nino: "AA123456A", taxYear: "2022-23", employmentId: HMRC_JOB, taxablePayToDate: 18250, totalTaxToDate: 1136 },
    ]);
  });

  test("adds a job HMRC does not show", async ({ page }) => {
    await loadPage(page);
    await page.locator("#employerName").fill("Ryburn Kitchens");
    await page.locator("#employerPayeRef").fill("321/ rk 889");
    await page.locator("#employmentStartDate").fill("2025-09-01");
    await page.locator("#addEmploymentBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your job at Ryburn Kitchens.");
    expect(await callsOf(page, "addEmployment")).toEqual([
      {
        nino: "AA123456A",
        taxYear: "2025-26",
        employerName: "Ryburn Kitchens",
        employerRef: "321/RK889",
        startDate: "2025-09-01",
        occupationalPension: false,
      },
    ]);
  });

  test("sends a foreign pension and refuses a country that is not a three-letter code", async ({ page }) => {
    await loadPage(page);
    await page.locator("#pensionCountry").fill("ES");
    await page.locator("#pensionTaxable").fill("5000");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator(".error-summary")).toContainText("three-letter country code");

    await page.locator("#pensionCountry").fill("esp");
    await page.locator("#pensionBeforeTax").fill("5200");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your foreign pension.");
    expect(await callsOf(page, "savePensionsIncome")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", foreignPensions: [{ countryCode: "ESP", taxableAmount: 5000, amountBeforeTax: 5200 }] },
    ]);
  });

  test("sends an overseas pension contribution with its relief and treaty, as HMRC's API takes it", async ({ page }) => {
    await loadPage(page);
    await expect(page.locator("#contributionsHeld")).toHaveText("HMRC holds no overseas pension contributions for this tax year yet.");
    await page.locator("#contribReference").fill("PENSIONINCOME245");
    await page.locator("#contribExempt").fill("1999.99");
    await page.locator("#contribQops").fill("QOPS000000");
    await page.locator("#contribDtrAmount").fill("250");
    await page.locator("#contribDtrCountry").fill("fra");
    await page.locator("#contribDtrArticle").fill("AB3211-1");
    await page.locator("#contribDtrTreaty").fill("Munich");
    await page.locator("#contribSf74").fill("SF74-123456");
    await page.locator("#saveContributionsBtn").click();

    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your overseas pension contribution.");
    expect(await callsOf(page, "savePensionsIncome")).toEqual([
      {
        nino: "AA123456A",
        taxYear: "2025-26",
        overseasPensionContributions: [
          {
            exemptEmployersPensionContribs: 1999.99,
            customerReference: "PENSIONINCOME245",
            migrantMemReliefQopsRefNo: "QOPS000000",
            dblTaxationRelief: 250,
            dblTaxationCountryCode: "FRA",
            dblTaxationArticle: "AB3211-1",
            dblTaxationTreaty: "Munich",
            sf74reference: "SF74-123456",
          },
        ],
      },
    ]);
  });

  test("refuses a contribution with no exempt amount, a reference out of HMRC's pattern or treaty fields with no relief", async ({
    page,
  }) => {
    await loadPage(page);
    await page.locator("#contribQops").fill("QOPS#1");
    await page.locator("#contribSf74").fill("SF74/123456");
    await page.locator("#contribDtrCountry").fill("FR");
    await page.locator("#contribDtrTreaty").fill("Munich");
    await page.locator("#saveContributionsBtn").click();

    const summary = page.locator(".error-summary");
    await expect(summary).toContainText("Enter the employer's contributions exempt from UK tax");
    await expect(summary.getByText("Use letters, numbers, spaces and - _ & ` ( ) : . ' ^ only, up to 90 characters")).toHaveCount(2);
    await expect(summary).toContainText("Enter the three-letter country code");
    await expect(summary).toContainText("Enter the double taxation relief, or leave the treaty fields blank");
    expect(await callsOf(page, "savePensionsIncome")).toEqual([]);
  });

  test("keeps what HMRC holds of the other part when it sends a foreign pension or a contribution", async ({ page }) => {
    const pensions = {
      foreignPensions: [{ countryCode: "ESP", taxableAmount: 5000 }],
      overseasPensionContributions: [{ exemptEmployersPensionContribs: 800 }],
    };
    await loadPage(page, { pensions });
    await expect(page.locator("#contributionsHeld")).toHaveText("HMRC holds £800.00 of exempt employer's contributions.");
    await expect(page.locator("#contribExempt")).toHaveValue("800");

    await page.locator("#contribExempt").fill("900");
    await page.locator("#saveContributionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your overseas pension contribution.");
    await page.locator("#pensionTaxable").fill("5100");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your foreign pension.");

    expect(await callsOf(page, "savePensionsIncome")).toEqual([
      {
        nino: "AA123456A",
        taxYear: "2025-26",
        foreignPensions: [{ countryCode: "ESP", taxableAmount: 5000 }],
        overseasPensionContributions: [{ exemptEmployersPensionContribs: 900 }],
      },
      {
        nino: "AA123456A",
        taxYear: "2025-26",
        foreignPensions: [{ countryCode: "ESP", taxableAmount: 5100 }],
        overseasPensionContributions: [{ exemptEmployersPensionContribs: 800 }],
      },
    ]);
  });

  test("edits the second held foreign pension and contribution and sends every held entry with its unshown fields", async ({ page }) => {
    const pensions = {
      foreignPensions: [
        { countryCode: "ESP", taxableAmount: 5000, specialWithholdingTax: 120.5, foreignTaxCreditRelief: true },
        { countryCode: "FRA", taxableAmount: 3000, amountBeforeTax: 3500 },
      ],
      overseasPensionContributions: [
        { exemptEmployersPensionContribs: 800, customerReference: "FIRST" },
        { exemptEmployersPensionContribs: 400, customerReference: "SECOND" },
      ],
    };
    await loadPage(page, { pensions });
    await expect(page.locator("#pensionPick option")).toHaveText(["ESP £5,000.00", "FRA £3,000.00", "Add a new foreign pension"]);
    await page.locator("#pensionPick").selectOption("1");
    await expect(page.locator("#pensionCountry")).toHaveValue("FRA");
    await page.locator("#pensionTaxable").fill("3100");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your foreign pension.");

    await page.locator("#contribPick").selectOption("1");
    await expect(page.locator("#contribReference")).toHaveValue("SECOND");
    await page.locator("#contribExempt").fill("450");
    await page.locator("#saveContributionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your overseas pension contribution.");

    await page.locator("#pensionPick").selectOption("new");
    await expect(page.locator("#pensionCountry")).toHaveValue("");
    await page.locator("#pensionCountry").fill("ITA");
    await page.locator("#pensionTaxable").fill("700");
    await page.locator("#savePensionsBtn").click();
    await expect(page.locator("#incomeSaved")).toHaveText("HMRC has your foreign pension.");

    const calls = await callsOf(page, "savePensionsIncome");
    expect(calls[0].foreignPensions).toEqual([
      pensions.foreignPensions[0],
      { countryCode: "FRA", taxableAmount: 3100, amountBeforeTax: 3500 },
    ]);
    expect(calls[0].overseasPensionContributions).toEqual(pensions.overseasPensionContributions);
    expect(calls[1].foreignPensions).toEqual(pensions.foreignPensions);
    expect(calls[1].overseasPensionContributions).toEqual([
      pensions.overseasPensionContributions[0],
      { exemptEmployersPensionContribs: 450, customerReference: "SECOND" },
    ]);
    expect(calls[2].foreignPensions).toEqual([...pensions.foreignPensions, { countryCode: "ITA", taxableAmount: 700 }]);
  });

  test("says the job writes need a finished tax year, and asks the sandbox to suspend the check when the developer option is on", async ({
    page,
  }) => {
    await loadPage(page, { suspend: true });
    await expect(page.locator("#employmentsYearEnd")).toHaveText(
      "You can add a job, send a job's pay, and leave a job out or count it again only after the tax year has ended. Before then HMRC refuses the change.",
    );
    await page.getByRole("button", { name: "Leave this job out of the year" }).click();
    await expect(page.locator("#incomeSaved")).toContainText("leave your job");
    await page.locator("#pay-1").fill("4000");
    await page.locator("#tax-1").fill("20");
    await page.locator("#offpayroll-no-1").check();
    await page.getByRole("button", { name: "Send this job's pay to HMRC" }).nth(1).click();
    await expect(page.locator("#incomeSaved")).toContainText("your pay");
    await page.locator("#employerName").fill("Ryburn Kitchens");
    await page.locator("#employmentStartDate").fill("2025-09-01");
    await page.locator("#addEmploymentBtn").click();
    await expect(page.locator("#incomeSaved")).toContainText("your job at Ryburn");
    await page.getByRole("button", { name: "Delete this job" }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();

    expect((await callsOf(page, "setEmploymentIgnored"))[0].suspendTemporalValidations).toBe(true);
    expect((await callsOf(page, "saveEmploymentPay"))[0].suspendTemporalValidations).toBe(true);
    expect((await callsOf(page, "addEmployment"))[0].suspendTemporalValidations).toBe(true);
    expect((await callsOf(page, "deleteEmployment"))[0]).toEqual({ employmentId: OWN_JOB });
  });

  test("does not ask the sandbox to suspend the check unless the developer option is on", async ({ page }) => {
    await loadPage(page);
    await page.getByRole("button", { name: "Leave this job out of the year" }).click();
    await expect(page.locator("#incomeSaved")).toContainText("leave your job");
    expect(await callsOf(page, "setEmploymentIgnored")).toEqual([
      { nino: "AA123456A", taxYear: "2025-26", employmentId: HMRC_JOB, ignore: true },
    ]);
  });

  test("shows a sentence per HMRC code in the failure panel, and HMRC's own message for a code it does not know", async ({ page }) => {
    await loadPage(page);
    const refuse = (responseBody) =>
      page.evaluate((body) => {
        window.itsaAddOns.saveDividends = () =>
          Promise.reject(
            Object.assign(new Error("Could not save the dividends."), {
              status: 422,
              body: { error: { hmrcResponseCode: 422, responseBody: body } },
            }),
          );
      }, responseBody);
    const listed = page.locator("#failureDetail [data-part='errors'] li");

    await refuse({ code: "RULE_TAX_YEAR_NOT_ENDED", message: "Tax year not ended" });
    await page.locator("#saveDividendsBtn").click();
    await expect(listed).toHaveText(["This tax year has not ended yet. Send this again after 5 April, when the year ends."]);

    await refuse({
      code: "INVALID_REQUEST",
      message: "Invalid request",
      errors: [
        { code: "RULE_COUNTRY_CODE", message: "Country code not recognised" },
        { code: "FORMAT_VALUE", message: "Value format wrong" },
      ],
    });
    await page.locator("#saveDividendsBtn").click();
    await expect(listed).toHaveText([
      "HMRC does not recognise this country code. Use the three-letter code of the country, for example ESP.",
      "HMRC does not accept one of the amounts. Use pounds and pence with no more than two decimal places, within HMRC's limits.",
    ]);

    await refuse({ code: "RULE_SOMETHING_NEW", message: "Something HMRC says" });
    await page.locator("#saveDividendsBtn").click();
    await expect(listed).toHaveText(["Something HMRC says (RULE_SOMETHING_NEW)"]);
  });
});
