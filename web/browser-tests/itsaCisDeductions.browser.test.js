// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaCisDeductions.browser.test.js
// Browser tests for the ITSA CIS deductions page

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, serveFormErrors, serveCarriedIdentifiers, serveItsaPageScripts, serveHmrcWrite } from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PAGE_URL = "http://localhost:3000/hmrc/itsa/cisDeductions.html";

const POSITION = {
  totalDeductionAmount: 300,
  totalGrossAmountPaid: 1500,
  cisDeductions: [
    {
      contractorName: "Ashworth Building Services",
      employerRef: "475/BS20391",
      periodData: [
        {
          deductionFromDate: "2025-04-06",
          deductionToDate: "2025-05-05",
          deductionAmount: 200,
          grossAmountPaid: 1000,
          source: "contractor",
        },
      ],
    },
    {
      contractorName: "Hartley Groundworks",
      employerRef: "123/AB56797",
      periodData: [
        {
          deductionFromDate: "2025-05-06",
          deductionToDate: "2025-06-05",
          deductionAmount: 100,
          grossAmountPaid: 500,
          source: "customer",
          submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
        },
      ],
    },
  ],
};

// The person sent Hartley Groundworks' months in two submissions; HMRC holds each under its own id.
const TWO_SUBMISSIONS = {
  ...POSITION,
  cisDeductions: [
    {
      contractorName: "Hartley Groundworks",
      employerRef: "123/AB56797",
      periodData: [
        {
          deductionFromDate: "2025-05-06",
          deductionToDate: "2025-06-05",
          deductionAmount: 100,
          grossAmountPaid: 500,
          source: "customer",
          submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
          submissionDate: "2026-05-11T16:38:57Z",
        },
        {
          deductionFromDate: "2025-08-06",
          deductionToDate: "2025-09-05",
          deductionAmount: 40,
          grossAmountPaid: 200,
          source: "customer",
          submissionId: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
          submissionDate: "2026-06-02T09:00:00Z",
        },
      ],
    },
  ],
};

// The add-on client and the books import card stand in: the client records each call and answers
// with the position above; the card hands back the fill the page gave it.
async function loadPage(page, position = POSITION) {
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    else await route.continue();
  });
  await serveItsaPageScripts(page);
  await serveMoneyInput(page);
  await serveFormErrors(page);
  await serveCarriedIdentifiers(page);
  await serveHmrcWrite(page);

  const html = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/cisDeductions.html"), "utf-8").replace(
    "<body>",
    `<body><script>
window.showStatus = function(){};
window.hideStatus = function(){};
window.showLoading = function(){};
window.hideLoading = function(){};
window.generateRandomState = function(){ return "test-state"; };
window.getGovClientHeaders = function(){ return Promise.resolve({}); };
window.cisCalls = [];
window.itsaAddOns = {
  getCisDeductions: (nino, taxYear) => { window.cisCalls.push({ call: "get", nino, taxYear }); return Promise.resolve(${JSON.stringify(position)}); },
  createCisDeductions: (deductions) => { window.cisCalls.push({ call: "create", deductions }); return Promise.resolve({ submissionId: "new", receiptId: "R-1", correlationId: "corr-cis-1" }); },
  amendCisDeductions: (amendment) => { window.cisCalls.push({ call: "amend", amendment }); return Promise.resolve({ receiptId: "R-2" }); },
  deleteCisDeductions: (nino, taxYear, submissionId) => { window.cisCalls.push({ call: "delete", submissionId }); return Promise.resolve({ receiptId: "R-3" }); },
};
window.booksImport = { mount: (container, options) => { window.booksImportOptions = options; } };
</script>`,
  );
  await page.route(PAGE_URL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
  await delay(200);
  await page.evaluate(() => sessionStorage.setItem("hmrcGrantId", "grant-1"));
}

async function loadYear(page) {
  await page.locator("#nino").fill("AA123456A");
  await page.locator("#taxYear").selectOption("2025-26");
  await page.locator("#loadBtn").click();
  await expect(page.locator("#cisYear")).toBeVisible();
}

test.describe("ITSA CIS deductions", () => {
  test("lists each contractor's months, with change and delete on the person's own", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await expect(page.locator("#cisYearHeading")).toHaveText("CIS deductions for 2025-26");
    await expect(page.locator("#cisTotals")).toHaveText("Tax taken off £300.00 on gross pay of £1,500.00, with materials of £0.00.");
    const contractors = page.locator(".cis-contractor");
    await expect(contractors).toHaveCount(2);
    await expect(contractors.nth(0)).toContainText("From the contractor");
    await expect(contractors.nth(0).locator("button")).toHaveCount(0);
    await expect(contractors.nth(1)).toContainText("Entered by you");
    await expect(contractors.nth(1).getByRole("button", { name: "Change your months" })).toBeVisible();
  });

  test("refuses an employer reference out of HMRC's pattern", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await page.locator("#contractorName").fill("Pennine Roofing");
    await page.locator("#employerRef").fill("12/AB");
    await page.locator("#saveBtn").click();

    await expect(page.locator(".error-summary")).toContainText("three numbers, a slash and the rest");
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "create"))).toHaveLength(0);

    await page.locator("#employerRef").fill("123/ABCDEFGHIJ");
    await page.locator("#saveBtn").click();
    await expect(page.locator(".error-summary")).toContainText("three numbers, a slash and the rest");
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "create"))).toHaveLength(0);
  });

  test("sends a new contractor's months for the whole tax year", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await page.locator("#contractorName").fill("Pennine Roofing");
    await page.locator("#employerRef").fill("321/pr 4471");
    await page.locator("#month-1").selectOption("2025-06-06");
    await page.locator("#deduction-1").fill("60");
    await page.locator("#gross-1").fill("300");
    await page.locator("#saveBtn").click();

    await expect(page.locator("#cisResults")).toBeVisible();
    await expect(page.locator("#cisCopy")).toContainText("HMRC has your deductions from Pennine Roofing.");
    const panel = page.locator("#cisResults .filing-result");
    await expect(panel.locator("h3")).toHaveText("CIS deductions sent");
    await expect(panel).toContainText("FiledCIS deductions from Pennine Roofing");
    await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
    await expect(panel).toContainText("HMRC submission IDnew");
    await expect(panel).toContainText("HMRC referencecorr-cis-1");
    await expect(panel).toContainText("Deductions£60.00");
    await expect(panel).toContainText("Gross amount paid£300.00");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute("href", "../receipt/receipts.html?receipt=R-1.json");
    const create = await page.evaluate(() => window.cisCalls.find((c) => c.call === "create").deductions);
    expect(create).toEqual({
      nino: "AA123456A",
      taxYear: "2025-26",
      contractorName: "Pennine Roofing",
      employerRef: "321/PR4471",
      periodData: [{ deductionFromDate: "2025-06-06", deductionToDate: "2025-07-05", deductionAmount: 60, grossAmountPaid: 300 }],
    });
  });

  test("changes the person's own months by their submission", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await page.getByRole("button", { name: "Change your months" }).click();
    await expect(page.locator("#cisFormHeading")).toHaveText("Change your deductions from Hartley Groundworks");
    await expect(page.locator("#employerRef")).toBeDisabled();
    await page.locator("#deduction-1").fill("120");
    await page.locator("#saveBtn").click();

    await expect(page.locator("#cisCopy")).toContainText("HMRC has your changed deductions from Hartley Groundworks.");
    await expect(page.locator("#cisResults .filing-result h3")).toHaveText("CIS deductions changed");
    await expect(page.locator("#cisResults .filing-result")).toContainText("HMRC submission ID4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    const amend = await page.evaluate(() => window.cisCalls.find((c) => c.call === "amend").amendment);
    expect(amend.submissionId).toBe("4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    expect(amend.periodData).toEqual([
      { deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05", deductionAmount: 120, grossAmountPaid: 500 },
    ]);
  });

  test("asks before deleting the person's own months, and keeps them on Keep", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    const own = page.locator(".cis-contractor").nth(1);
    await own.getByRole("button", { name: "Delete your months" }).click();
    const confirm = page.getByRole("group", { name: "Confirm deleting your months from Hartley Groundworks" });
    await expect(confirm).toContainText(
      "Delete your months from Hartley Groundworks? HMRC will no longer hold them. The months Hartley Groundworks reported to HMRC stay.",
    );
    await expect(confirm.getByRole("button", { name: "Yes, delete" })).toBeFocused();
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "delete"))).toHaveLength(0);

    await confirm.getByRole("button", { name: "Keep" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(own.getByRole("button", { name: "Delete your months" })).toBeFocused();
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "delete"))).toHaveLength(0);
  });

  test("deletes the person's own months by their submission once they confirm", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await page.locator(".cis-contractor").nth(1).getByRole("button", { name: "Delete your months" }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();

    await expect(page.locator("#cisCopy")).toContainText("HMRC no longer holds your deductions from Hartley Groundworks.");
    await expect(page.locator("#cisResults .filing-result h3")).toHaveText("CIS deductions deleted");
    await expect(page.locator("#cisResults .filing-result")).not.toContainText("Deductions£");
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "delete"))).toEqual([
      { call: "delete", submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c" },
    ]);
    await expect(page.locator("#cisDeleteConfirm")).toHaveCount(0);
  });

  test("fills the form from a contractor a DIYA-GL book holds", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    expect(await page.evaluate(() => window.booksImportOptions.kind)).toBe("itsa-cis");
    expect(await page.evaluate(() => window.booksImportOptions.taxYear())).toBe("2025-26");
    await page.evaluate(() =>
      window.booksImportOptions.fill([
        {
          contractorName: "Pennine Roofing",
          fromDate: "2025-04-06",
          toDate: "2026-04-05",
          periodData: [{ deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05", deductionAmount: 60, grossAmountPaid: 300 }],
        },
      ]),
    );
    await page.getByRole("button", { name: "Use Pennine Roofing" }).click();

    await expect(page.locator("#contractorName")).toHaveValue("Pennine Roofing");
    await expect(page.locator("#month-1")).toHaveValue("2025-05-06");
    await expect(page.locator("#deduction-1")).toHaveValue("60");
  });

  test("changes and deletes each of the person's submissions for a contractor on its own", async ({ page }) => {
    await loadPage(page, TWO_SUBMISSIONS);
    await loadYear(page);

    const own = page.locator(".cis-contractor");
    await expect(own.getByRole("button", { name: /^Change your months sent/ })).toHaveCount(2);
    await own.getByRole("button", { name: "Change your months sent 2 Jun 2026" }).click();
    await page.locator("#deduction-1").fill("45");
    await page.locator("#saveBtn").click();
    const amend = await page.evaluate(() => window.cisCalls.find((c) => c.call === "amend").amendment);
    expect(amend.submissionId).toBe("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d");
    expect(amend.periodData).toEqual([
      { deductionFromDate: "2025-08-06", deductionToDate: "2025-09-05", deductionAmount: 45, grossAmountPaid: 200 },
    ]);

    await page.locator("#backToYearBtn").click();
    await page.locator(".cis-contractor").getByRole("button", { name: "Delete your months sent 11 May 2026" }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "delete"))).toEqual([
      { call: "delete", submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c" },
    ]);
  });

  test("shows a sentence for each code HMRC refuses CIS deductions with", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);
    const refuse = (responseBody) =>
      page.evaluate((body) => {
        window.itsaAddOns.amendCisDeductions = () =>
          Promise.reject(
            Object.assign(new Error("Could not send the deductions."), {
              status: 400,
              body: { error: { hmrcResponseCode: 400, responseBody: body } },
            }),
          );
      }, responseBody);
    const listed = page.locator("#failureDetail [data-part='errors'] li");

    await refuse({
      code: "INVALID_REQUEST",
      message: "Invalid request",
      errors: [
        { code: "RULE_DUPLICATE_PERIOD", message: "More than one deduction period" },
        { code: "RULE_GROSS_AMOUNT_PAID", message: "The gross amount should be a positive number" },
      ],
    });
    await page.getByRole("button", { name: "Change your months" }).click();
    await page.locator("#saveBtn").click();
    await expect(listed).toHaveText([
      "The same tax month appears more than once. Enter each month once, then send again.",
      "HMRC does not accept a gross amount paid. Enter pounds and pence, 0 or more, with no more than two decimal places.",
    ]);

    await refuse({ code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    await page.locator("#saveBtn").click();
    await expect(listed).toHaveText([
      "HMRC holds nothing that matches this request. Load the year again to see what HMRC holds, then try again.",
    ]);
  });

  test("offers adding a contractor only once the tax year has ended, and keeps change for the person's own", async ({ page }) => {
    await loadPage(page);
    const current = await page.evaluate(() => window.CarriedIdentifiers.currentTaxYear());
    await page.locator("#nino").fill("AA123456A");
    await page.locator("#taxYear").selectOption(current);
    await page.locator("#loadBtn").click();
    await expect(page.locator("#cisYear")).toBeVisible();

    await expect(page.locator("#cisForm")).toBeHidden();
    await expect(page.locator("#cisAddAfterYearEnd")).toContainText(
      `HMRC takes a contractor's deductions for ${current} once the tax year ends`,
    );
    await page.getByRole("button", { name: "Change your months" }).click();
    await expect(page.locator("#cisForm")).toBeVisible();
    await expect(page.locator("#cisAddAfterYearEnd")).toBeHidden();
  });

  test("says a month removed in a change is deleted at HMRC, and asks for the tax taken off in every month", async ({ page }) => {
    await loadPage(page);
    await loadYear(page);

    await expect(page.locator("#cisAmendHint")).toBeHidden();
    await page.getByRole("button", { name: "Change your months" }).click();
    await expect(page.locator("#cisAmendHint")).toHaveText(
      "HMRC replaces this submission's months with the ones below. A month you remove here is deleted at HMRC when you send.",
    );
    await page.locator("#deduction-1").fill("");
    await page.locator("#saveBtn").click();
    await expect(page.locator(".error-summary")).toContainText("Enter the tax taken off for month 1, or 0");
    expect(await page.evaluate(() => window.cisCalls.filter((c) => c.call === "amend"))).toHaveLength(0);
  });

  test("offers the five tax years HMRC reads CIS deductions for", async ({ page }) => {
    await loadPage(page);
    const options = await page.locator("#taxYear option").evaluateAll((all) => all.map((option) => option.value).filter(Boolean));
    expect(options).toHaveLength(5);
  });
});
