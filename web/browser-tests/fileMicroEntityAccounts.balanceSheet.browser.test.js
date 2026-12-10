// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileMicroEntityAccounts.balanceSheet.browser.test.js
// The micro-entity form checks the balance sheet's own arithmetic before the preview: capital and
// reserves equal called up share capital plus the profit and loss account in each year.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, servePageScripts, serveSiteStyles } from "./hmrcFieldTableAssets.js";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "@app/functions/companies-house/companiesHouseAccountsPost.js";
import { notesOf } from "../public/lib/accounts-revision.js";
import { screenshotAtBothWidths } from "./revisedAccountsScreenshots.js";
import { registerCompany } from "@app/http-simulator/fixtures/register.js";

const COMPANY = registerCompany("00000001");

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const PAGE_PATH = "companies-house/fileMicroEntityAccounts.html";

const CONSISTENT_YEARS = {
  current: {
    fixedAssets: 1000,
    currentAssets: 5000,
    creditorsWithinOneYear: 2000,
    creditorsAfterOneYear: 0,
    calledUpShareCapital: 100,
    profitAndLossAccount: 3900,
    capitalAndReserves: 4000,
  },
  prior: {
    fixedAssets: 900,
    currentAssets: 3500,
    creditorsWithinOneYear: 1500,
    creditorsAfterOneYear: 0,
    calledUpShareCapital: 100,
    profitAndLossAccount: 2800,
    capitalAndReserves: 2900,
  },
};

async function openFormView(page) {
  const url = `http://localhost:3000/${PAGE_PATH}`;
  await page.addInitScript(() => {
    window.rendered = [];
    window.showLoading = () => {};
    window.hideLoading = () => {};
    window.hideStatus = () => document.getElementById("statusMessagesContainer")?.replaceChildren();
    window.showStatus = (text, type) => {
      const message = document.createElement("div");
      message.className = `status-message status-${type}`;
      message.textContent = text;
      document.getElementById("statusMessagesContainer").replaceChildren(message);
    };
    window.renderMicroEntityAccounts = async (accounts) => {
      window.rendered.push(accounts);
      return { ixbrl: "<html></html>" };
    };
  });
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    else await route.continue();
  });
  await servePageScripts(page);
  await serveMoneyInput(page);
  await page.route("**/lib/balance-sheet-check.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/balance-sheet-check.js"), "utf-8"),
    }),
  );
  await page.route("**/lib/accounts-notes-check.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/accounts-notes-check.js"), "utf-8"),
    }),
  );
  await page.route("**/lib/approval-date-check.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/approval-date-check.js"), "utf-8"),
    }),
  );
  const html = fs.readFileSync(path.join(PUBLIC_DIR, PAGE_PATH), "utf-8");
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.evaluate((companyName) => {
    company = { companyNumber: "00000001", companyName };
    showView("formView");
  }, COMPANY.name);
}

function upperFirst(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function fillForm(page, years) {
  await page.fill("#periodStart", "2025-01-01");
  await page.fill("#periodEnd", "2025-12-31");
  for (const [prefix, figures] of Object.entries(years)) {
    for (const [field, value] of Object.entries(figures)) await page.fill(`#${prefix}${upperFirst(field)}`, String(value));
  }
  await page.fill("#averageEmployees", "2");
  await page.fill("#directorName", "Jo Director");
  await page.fill("#directorDateApproved", "2026-01-15");
  for (const id of [
    "statementSection477Exemption",
    "statementMembersNotRequiredAudit",
    "statementDirectorsResponsibilities",
    "statementMicroEntityProvisions",
    "goingConcernBasisYes",
  ]) {
    await page.check(`#${id}`);
  }
}

test.describe("File micro-entity accounts page - the balance sheet adds up", () => {
  test("shows a prior year whose capital and reserves differ from the lines under them, and renders nothing", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, {
      ...CONSISTENT_YEARS,
      prior: { ...CONSISTENT_YEARS.prior, profitAndLossAccount: 1900, capitalAndReserves: 2900 },
    });
    await page.click("#previewBtn");

    await expect(page.locator("#statusMessagesContainer .status-error")).toHaveText(
      "Capital and reserves of £2,900 for the prior year do not equal called up share capital plus the profit and loss account, which add up to £2,000.",
    );
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
  });

  test("shows a current year whose capital and reserves differ from the lines under them", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, { ...CONSISTENT_YEARS, current: { ...CONSISTENT_YEARS.current, profitAndLossAccount: 3800 } });
    await page.click("#previewBtn");
    await expect(page.locator("#statusMessagesContainer .status-error")).toContainText("for the current year");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
  });

  test("an original filing shows the page's own status line", async ({ page }) => {
    await openFormView(page);
    await expect(page.locator("[data-feature-status]")).toBeVisible();
    await expect(page.locator("[data-feature-status]")).toContainText("Status: production.");
  });

  test("refuses a date approved after today, with the date in the sentence, and renders nothing", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.fill("#directorDateApproved", tomorrow);
    await page.click("#previewBtn");
    await expect(page.locator(".error-summary")).toContainText(
      `The date approved, ${tomorrow}, is after today. Enter the date the directors approved the accounts.`,
    );
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
    const later = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.fill("#directorDateApproved", later);
    await expect(page.locator(".error-summary")).toContainText("is after today");
    await page.fill("#directorDateApproved", new Date().toISOString().slice(0, 10));
    await expect(page.locator(".error-summary")).toHaveCount(0);
  });

  test("refuses a period that ends after today and an approval before the period ends, each beside its field, and renders nothing", async ({
    page,
  }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#directorDateApproved", "2025-12-30");
    await page.click("#previewBtn");
    await expect(page.locator("#directorDateApproved-error")).toContainText(
      "The date approved, 2025-12-30, is before the period ends on 2025-12-31. The directors approve the accounts after the period ends.",
    );
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);

    await page.fill("#periodStart", "2098-01-01");
    await page.fill("#periodEnd", "2098-12-31");
    await page.fill("#directorDateApproved", "2026-01-15");
    await page.click("#previewBtn");
    await expect(page.locator("#periodEnd-error")).toContainText(
      "The period ends on 2098-12-31, after today. Companies House takes accounts only for a period that has ended, so file them after that date.",
    );
    await expect(page.locator("#directorDateApproved-error")).toContainText("is before the period ends on 2098-12-31");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
  });

  test("an original filing sends the advance to the director, and the accounts it builds carry the advance back", async ({ page }) => {
    await serveSiteStyles(page);
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#directorsAdvanceTerms", "Interest free and repayable on demand");
    await page.fill("#directorsAdvanceAtStart", "200");
    await page.fill("#directorsAdvanceMade", "1,000");
    await page.fill("#directorsAdvanceRepaid", "400");
    await page.fill("#directorsAdvanceAtEnd", "800");
    await page.evaluate(() => {
      document.getElementById("formCompanyName").textContent = company.companyName;
      document.getElementById("formCompanyNumber").textContent = company.companyNumber;
    });
    await screenshotAtBothWidths(page, "micro-original-advance");
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();

    const [accounts] = await page.evaluate(() => window.rendered);
    const advance = {
      name: "Jo Director",
      terms: "Interest free and repayable on demand",
      balanceAtStart: 200,
      advanced: 1000,
      repaid: 400,
      balanceAtEnd: 800,
    };
    expect(accounts.directorsAdvances).toEqual([advance]);
    const errors = [];
    const validated = extractAndValidateAccountsParameters(
      {
        body: JSON.stringify({
          ...accounts,
          companyNumber: "00000003",
          companyAuthCode: "ABC123",
          registeredOffice: { addressLine1: "14 Castle Street", cityOrTown: "Cardiff", postalCode: "CF10 1BS" },
        }),
      },
      errors,
    );
    expect(errors).toEqual([]);
    expect(notesOf(buildAccountsIxbrl(validated)).directorsAdvances).toEqual([advance]);
  });

  test("an advance with an amount written off and a guarantee reaches the request, and the accounts it builds tag the guarantee", async ({
    page,
  }) => {
    await serveSiteStyles(page);
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#directorsAdvanceTerms", "Interest free and repayable on demand");
    await page.fill("#directorsAdvanceAtStart", "1,000");
    await page.fill("#directorsAdvanceRepaid", "300");
    await page.fill("#directorsAdvanceWrittenOff", "200");
    await page.fill("#directorsAdvanceAtEnd", "500");
    await page.locator(".directors-guarantee summary").click();
    await page.fill("#directorsGuaranteeTerms", "The director's bank loan, to 31 March 2028.");
    await page.fill("#directorsGuaranteeMaximum", "15,000");
    await page.fill("#directorsGuaranteePaid", "0");
    await page.evaluate(() => {
      document.getElementById("formCompanyName").textContent = company.companyName;
      document.getElementById("formCompanyNumber").textContent = company.companyNumber;
    });
    await screenshotAtBothWidths(page, "micro-advance-written-off-guarantee");
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();

    const [accounts] = await page.evaluate(() => window.rendered);
    expect(accounts.directorsAdvances).toEqual([
      {
        name: "Jo Director",
        terms: "Interest free and repayable on demand",
        balanceAtStart: 1000,
        advanced: 0,
        repaid: 300,
        writtenOff: 200,
        balanceAtEnd: 500,
      },
    ]);
    expect(accounts.directorsGuarantees).toEqual([
      { name: "Jo Director", terms: "The director's bank loan, to 31 March 2028.", maximumLiability: 15000, amountPaid: 0 },
    ]);
    const errors = [];
    const validated = extractAndValidateAccountsParameters(
      {
        body: JSON.stringify({
          ...accounts,
          companyNumber: "00000003",
          companyAuthCode: "ABC123",
          registeredOffice: { addressLine1: "14 Castle Street", cityOrTown: "Cardiff", postalCode: "CF10 1BS" },
        }),
      },
      errors,
    );
    expect(errors).toEqual([]);
    const xhtml = buildAccountsIxbrl(validated);
    expect(xhtml).toContain('<th class="figure">Written off</th>');
    expect(xhtml).toMatch(/name="direp:MaximumLiabilityUnderSpecificGuaranteeDirectors" contextRef="[^"]+"[^>]*>15,000</);
  });

  test("two guarantees for the director with the advance boxes left empty send both guarantees and no advance", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.locator(".directors-guarantee summary").click();
    await page.fill("#directorsGuaranteeTerms", "A lease the director signed.");
    await page.fill("#directorsGuaranteeMaximum", "12,000");
    await page.getByRole("button", { name: "Add another guarantee", exact: true }).click();
    const second = page.locator(".directors-guarantee-item").nth(1);
    await second.locator('[data-guarantee-field="terms"]').fill("The director's car finance.");
    await second.locator('[data-guarantee-field="maximumLiability"]').fill("9,000");
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    const [accounts] = await page.evaluate(() => window.rendered);
    expect(accounts).not.toHaveProperty("directorsAdvances");
    expect(accounts.directorsGuarantees).toEqual([
      { name: "Jo Director", terms: "A lease the director signed.", maximumLiability: 12000 },
      { name: "Jo Director", terms: "The director's car finance.", maximumLiability: 9000 },
    ]);
  });

  test("a commitment needs its total before the preview, and the commitment and the arrangement reach the request", async ({ page }) => {
    await serveSiteStyles(page);
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#commitmentsFinancialDescription", "A five-year lease of the workshop.");
    await page.click("#previewBtn");
    await expect(page.locator(".error-summary")).toContainText("Financial commitments not included in the balance sheet: give the total");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);

    await page.fill("#commitmentsFinancialAmount", "24,000");
    await page.fill("#commitmentsCapitalDescription", "A new delivery van.");
    await page.fill("#commitmentsCapitalAmount", "32,000");
    await page.fill("#commitmentsOffBalanceSheet", "Stock held for the company by its distributor.");
    await page.evaluate(() => {
      document.getElementById("formCompanyName").textContent = company.companyName;
      document.getElementById("formCompanyNumber").textContent = company.companyNumber;
    });
    const addButton = await page.locator('[data-commitment-kind="financialCommitments"] .commitment-add').boundingBox();
    const nextLabel = await page.locator('label[for="commitmentsCapitalDescription"]').boundingBox();
    expect(nextLabel.y - (addButton.y + addButton.height)).toBeGreaterThanOrEqual(16);
    await screenshotAtBothWidths(page, "micro-commitments");
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    const [accounts] = await page.evaluate(() => window.rendered);
    expect(accounts.commitments).toEqual({
      financialCommitments: [{ description: "A five-year lease of the workshop.", amount: 24000 }],
      capitalCommitments: [{ description: "A new delivery van.", amount: 32000 }],
      offBalanceSheetArrangements: "Stock held for the company by its distributor.",
    });
  });

  test("an empty commitments section sends nothing", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    expect(await page.evaluate(() => window.rendered[0])).not.toHaveProperty("commitments");
  });

  test("an advance that does not add up is refused before the preview, in a sentence that names the director", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#directorsAdvanceTerms", "Interest free and repayable on demand");
    await page.fill("#directorsAdvanceAtStart", "200");
    await page.fill("#directorsAdvanceMade", "1000");
    await page.fill("#directorsAdvanceRepaid", "400");
    await page.fill("#directorsAdvanceAtEnd", "900");
    await page.click("#previewBtn");
    await expect(page.locator("#statusMessagesContainer .status-error")).toHaveText(
      "The advance to Jo Director does not add up: owed at the start, plus advanced, less repaid is £800, so owed at the end is £800.",
    );
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
  });

  test("an original filing with the advance boxes left empty sends no advance", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    const [accounts] = await page.evaluate(() => window.rendered);
    expect(accounts.directorsAdvances).toBeUndefined();
  });

  test("a form left at its starting 0s previews, with every amount and the average number of employees at 0", async ({ page }) => {
    await openFormView(page);
    await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
    await expect(page.locator("#averageEmployees")).toHaveValue("0");
    await fillForm(page, {});
    await page.fill("#averageEmployees", "0");
    await page.click("#previewBtn");

    await expect(page.locator("#previewView")).toBeVisible();
    const accounts = await page.evaluate(() => window.rendered[0]);
    expect(accounts.averageEmployees).toBe(0);
    expect(JSON.stringify(accounts)).not.toContain("NaN");
  });

  test("an amount that is not a number is refused before the preview", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.fill("#currentFixedAssets", "lots");
    await page.click("#previewBtn");

    await expect(page.locator("#previewView")).toBeHidden();
    await expect(page.locator("#currentFixedAssets")).toHaveAttribute("aria-invalid", "true");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);
  });

  test("an advance fills the terms with a common arrangement, and the note links section 413", async ({ page }) => {
    await openFormView(page);
    const terms = page.locator("#directorsAdvanceTerms");
    await expect(terms).toHaveValue("");
    await page.fill("#directorsAdvanceMade", "500");
    await expect(terms).toHaveValue("Interest free if repaid within 12 months of the year end; unsecured; repayable on demand.");
    await expect(page.locator("#directorsAdvanceTerms-hint")).toContainText("This is a common arrangement.");
    await expect(page.locator("#directorsAdvanceTerms-hint").getByRole("link", { name: "Section 413" })).toHaveAttribute(
      "href",
      "https://www.legislation.gov.uk/ukpga/2006/46/section/413",
    );
    await page.fill("#directorsAdvanceMade", "0");
    await expect(terms).toHaveValue("");
    await page.fill("#directorsAdvanceAtStart", "1200");
    await expect(terms).toHaveValue("Interest free if repaid within 12 months of the year end; unsecured; repayable on demand.");
  });

  test("terms the person types stay when the amounts change", async ({ page }) => {
    await openFormView(page);
    await page.fill("#directorsAdvanceMade", "500");
    const terms = page.locator("#directorsAdvanceTerms");
    await expect(terms).toHaveValue("Interest free if repaid within 12 months of the year end; unsecured; repayable on demand.");
    await terms.fill("4% a year, secured on the director's car, repaid by March");
    await page.fill("#directorsAdvanceMade", "0");
    await page.fill("#directorsAdvanceMade", "800");
    await expect(terms).toHaveValue("4% a year, secured on the director's car, repaid by March");
  });

  test("renders accounts that add up", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    expect(await page.evaluate(() => window.rendered.length)).toBe(1);
  });

  test("renders nothing until the director answers the going concern question, and sends a material uncertainty in their words", async ({
    page,
  }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.evaluate(() => {
      document.getElementById("goingConcernBasisYes").checked = false;
    });
    await page.click("#previewBtn");
    await expect(page.locator(".error-summary")).toContainText(
      "Say whether the company can keep going for at least 12 months from the day the directors approve these accounts",
    );
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);

    await page.check("#goingConcernBasisUncertain");
    await page.click("#previewBtn");
    await expect(page.locator(".error-summary")).toContainText("Describe the material uncertainty in the going concern statement");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);

    await page.fill("#goingConcernStatement", "The company's only customer ends its contract in March.");
    await page.locator("#goingConcernSection").screenshot({ path: "target/browser-test-results/going-concern/micro-entity.png" });
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    expect(await page.evaluate(() => window.rendered[0])).toMatchObject({
      goingConcernBasis: "material-uncertainty",
      goingConcernStatement: "The company's only customer ends its contract in March.",
    });
  });

  test("sends accounts not prepared on the going concern basis only with the reason and the basis used", async ({ page }) => {
    await openFormView(page);
    await fillForm(page, CONSISTENT_YEARS);
    await page.check("#goingConcernBasisNot");
    await page.click("#previewBtn");
    await expect(page.locator(".error-summary")).toContainText(
      "Say in the going concern statement why the directors do not regard the company as a going concern",
    );
    await expect(page.locator(".error-summary")).toContainText("Say the basis the accounts are prepared on instead of going concern");
    expect(await page.evaluate(() => window.rendered.length)).toBe(0);

    await page.fill("#goingConcernStatement", "The directors intend to wind the company up.");
    await page.fill("#goingConcernPreparationBasis", "Assets at the amounts they are expected to realise.");
    await page
      .locator("#goingConcernSection")
      .screenshot({ path: "target/browser-test-results/going-concern/micro-entity-not-going-concern.png" });
    await page.click("#previewBtn");
    await expect(page.locator("#previewView")).toBeVisible();
    expect(await page.evaluate(() => window.rendered[0])).toMatchObject({
      goingConcernBasis: "not-going-concern",
      goingConcernStatement: "The directors intend to wind the company up.",
      goingConcernPreparationBasis: "Assets at the amounts they are expected to realise.",
    });
  });
});
