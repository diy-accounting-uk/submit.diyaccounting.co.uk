// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaAccount.browser.test.js
// Browser tests for the Income Tax account page. The account routes answer from the HTTP
// simulator's Self Assessment Accounts scenarios, wrapped as the Submit API wraps HMRC's answers.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import {
  getBalanceAndTransactionsForScenario,
  getPaymentsAndAllocationsForScenario,
  getChargeHistoryForScenario,
  getCodingOutAmountsForScenario,
  getCodingOutStatusForScenario,
  getPenaltiesForScenario,
} from "@app/http-simulator/scenarios/itsa-accounts.js";
import {
  serveCarriedIdentifiers,
  serveFormErrors,
  serveHmrcFieldTableAssets,
  serveItsaPageScripts,
  serveSiteStyles,
  screenshotPath,
  expectCleanFigures,
} from "./hmrcFieldTableAssets.js";

const PAGE_URL = "http://localhost:3000/hmrc/itsa/account.html";
const WELSH_PAGE_URL = "http://localhost:3000/cy/hmrc/itsa/account.html";
const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const NINO = "AA123456A";

const SIMULATED_ROUTES = {
  "balance": (scenario) => getBalanceAndTransactionsForScenario(scenario),
  "payments": (scenario) => getPaymentsAndAllocationsForScenario(scenario),
  "charge-history": (scenario) => getChargeHistoryForScenario(scenario),
  "coding-out": (scenario, query) => getCodingOutAmountsForScenario(scenario, query.get("source")),
  "coding-out-status": (scenario) => getCodingOutStatusForScenario(scenario),
  "penalties": (scenario) => getPenaltiesForScenario(scenario),
};

// What the Submit API sends the browser: HMRC's body on a 200, and on a refusal HMRC's body
// under responseBody, as the hmrcApi.js responders build it.
function submitApiAnswer({ status, body }) {
  if (status === 200) return { status, body };
  return { status, body: { message: "Refused by HMRC", hmrcResponseCode: status, responseBody: body } };
}

async function loadAccountPage(
  page,
  { overrides = {}, developer = false, agentClient = null, practiceGrantId = null, welsh = false } = {},
) {
  const requests = [];
  await page.addInitScript(
    ({ developerOptions, client, practiceGrant }) => {
      sessionStorage.setItem("hmrcGrantId", "test-grant");
      sessionStorage.setItem("hmrcAccount", "synthetic");
      if (developerOptions) sessionStorage.setItem("showDeveloperOptions", "true");
      if (client) sessionStorage.setItem("itsaAccountClient", JSON.stringify(client));
      if (practiceGrant) sessionStorage.setItem("practiceHmrcGrantId", practiceGrant);
    },
    { developerOptions: developer, client: agentClient, practiceGrant: practiceGrantId },
  );
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await serveItsaPageScripts(page);
  await serveHmrcFieldTableAssets(page);
  await serveCarriedIdentifiers(page);
  await serveFormErrors(page);
  await serveSiteStyles(page);
  await page.route("**/lib/hmrc-display-format.js", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/hmrc-display-format.js"), "utf-8"),
    });
  });
  await page.route("**/lib/itsa-account-rejections.js", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "lib/itsa-account-rejections.js"), "utf-8"),
    });
  });
  // The ways-to-pay widget has its own tests; here it records what the page asks of it.
  await page.route("**/widgets/vat-ways-to-pay.js", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: WAYS_TO_PAY_STAND_IN });
  });
  await page.route("**/api/v1/hmrc/itsa/account/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop();
    const scenario = url.searchParams.get("Gov-Test-Scenario") || undefined;
    requests.push({ name, query: url.searchParams, grant: route.request().headers()["x-mcp-hmrc-grant"] });
    const answer = overrides[name]
      ? overrides[name](url.searchParams)
      : submitApiAnswer(SIMULATED_ROUTES[name](scenario, url.searchParams));
    await route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) });
  });

  if (welsh) {
    for (const file of ["lib/welsh-text.js", "widgets/page-chrome.js"]) {
      await page.route(`**/${file}`, (route) =>
        route.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(path.join(PUBLIC_DIR, file), "utf-8") }),
      );
    }
  }
  const pagePath = welsh ? "cy/hmrc/itsa/account.html" : "hmrc/itsa/account.html";
  const html = fs.readFileSync(path.join(PUBLIC_DIR, pagePath), "utf-8").replace(
    "<body>",
    `<body><script>
window.showStatus = function (message, type) {
  const line = document.createElement("p");
  line.className = "status-line status-" + type;
  line.textContent = message;
  document.getElementById("statusMessagesContainer").appendChild(line);
};
window.hideStatus = function () { document.getElementById("statusMessagesContainer").replaceChildren(); };
window.showLoading = function () {};
window.hideLoading = function () {};
window.generateRandomState = function () { return "test-state"; };
window.getGovClientHeaders = function () { return Promise.resolve({}); };
window.authorizedFetch = function (url, options) { return fetch(url, { method: options.method, headers: options.headers }); };
</script>`,
  );
  const pageBase = welsh ? WELSH_PAGE_URL : PAGE_URL;
  const pageUrl = agentClient ? `${pageBase}?as=agent` : pageBase;
  await page.route(pageUrl, async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: html });
  });
  await page.goto(pageUrl, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#fromDate")).not.toHaveValue("");
  return requests;
}

const WAYS_TO_PAY_STAND_IN = `
window.__panels = [];
window.__readBacks = [];
export async function renderWaysToPay(container, options) {
  window.__panels.push(options);
  container.textContent = "Ways to pay " + options.amountInPence + " by " + options.dueDate;
  return true;
}
export async function readBackPayment(container, options) {
  window.__readBacks.push(options);
  return null;
}
`;

async function readAccount(page) {
  await page.locator("#nino").fill(NINO);
  await page.locator("#readAccountBtn").click();
  await expect(page.locator("#accountResults")).toBeVisible();
}

function errorLines(page) {
  return page.locator("#statusMessagesContainer .status-error");
}

test.describe("Income Tax account page", () => {
  test("defaults the date range to the current and last tax year and the coding-out year to last tax year", async ({ page }) => {
    await loadAccountPage(page);

    const { fromDate, toDate, codingOutTaxYear } = await page.evaluate(() => {
      const startYear = Number(window.CarriedIdentifiers.currentTaxYear().slice(0, 4));
      const today = new Date();
      const pad = (number) => String(number).padStart(2, "0");
      return {
        fromDate: `${startYear - 1}-04-06`,
        toDate: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`,
        codingOutTaxYear: `${startYear - 1}-${String(startYear % 100).padStart(2, "0")}`,
      };
    });
    await expect(page.locator("#fromDate")).toHaveValue(fromDate);
    await expect(page.locator("#toDate")).toHaveValue(toDate);
    await expect(page.locator("#codingOutTaxYear")).toHaveValue(codingOutTaxYear);
    await expect(page.locator("#mtdYearsOnly a")).toHaveAttribute("href", "https://www.gov.uk/log-in-file-self-assessment-tax-return");
  });

  test("shows the balance, charges, payments, coding out and penalties in that order", async ({ page }) => {
    const requests = await loadAccountPage(page);
    await readAccount(page);

    const headings = await page.locator("#accountResults section > h2").allTextContents();
    expect(headings).toEqual([
      "Balance",
      "Charges by tax year",
      "Payments and how HMRC allocated them",
      "Coding out",
      "Penalties in the last 24 months",
    ]);

    const balance = page.locator("#balanceContent");
    await expect(balance).toContainText("Overdue");
    await expect(balance).toContainText("Payable now");
    await expect(balance).toContainText("Not yet due");
    await expect(balance).toContainText("Total");
    await expect(balance).toContainText("Credit available");
    await expect(balance).toContainText("£347.65");
    await expect(balance).toContainText("£1,840.60");
    await expect(page.locator("#refundRequested")).toHaveCount(0);

    const charges = page.locator("#chargesContent");
    const taxYears = [...new Set(getBalanceAndTransactionsForScenario().body.documentDetails.map((charge) => charge.taxYear))];
    await expect(charges.locator("h3")).toHaveText(
      taxYears
        .sort()
        .reverse()
        .map((taxYear) => `Tax year ${taxYear}`),
    );
    await expect(charges).toContainText("payment on account");
    await expect(charges).toContainText("Balancing payment");
    await expect(charges).not.toContainText("ITSA-");
    await expect(charges).toContainText("collected through your tax code");
    await expect(charges).toContainText("£1,450.00");
    await expect(charges).toContainText("£312.40");

    const payments = page.locator("#paymentsContent");
    await expect(payments.locator("h3")).toHaveCount(1);
    await expect(payments).toContainText("£1,137.60");
    await expect(payments).toContainText("XM002610011594");
    await expect(payments.locator(".payment-method")).toHaveText("Method: Bank transfer (Bacs) Reference 1594");
    await expect(payments.locator("tbody tr")).toHaveCount(1);

    const codingOut = page.locator("#codingOutContent");
    await expect(codingOut).toContainText("Collected through your tax code");
    await expect(codingOut).toContainText("£450.00");
    await expect(codingOut).toContainText("Self Assessment underpayment");
    await expect(codingOut).toContainText("£89.78");
    await expect(page.locator("#codingOutOptOut")).toHaveText("You have opted out of paying through your tax code.");

    const penalties = page.locator("#penaltiesContent");
    await page.locator("#penaltyPoints").scrollIntoViewIfNeeded();
    await page
      .locator("#penaltiesContent")
      .screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/itsa-penalty-point-en.png") });
    await expect(page.locator("#penaltyPoints")).toHaveText("1 active penalty point of 4 before a penalty is charged.");
    await expect(penalties).toContainText("First late payment penalty");
    await expect(penalties).toContainText("£35.25");

    expect(requests.map((request) => request.name).sort()).toEqual(
      ["balance", "coding-out", "coding-out", "coding-out-status", "payments", "penalties"].sort(),
    );
    const codingOutSources = requests.filter((request) => request.name === "coding-out").map((request) => request.query.get("source"));
    expect(codingOutSources.sort()).toEqual(["hmrcHeld", "user"]);
    const balanceQuery = requests.find((request) => request.name === "balance").query;
    expect(balanceQuery.get("nino")).toBe(NINO);
    expect(balanceQuery.get("fromDate")).toBeTruthy();
    expect(balanceQuery.get("toDate")).toBeTruthy();
    await expect(errorLines(page)).toHaveCount(0);

    expectCleanFigures(expect, (await page.locator("#accountResults td").allInnerTexts()).join(" "));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("#accountResults").screenshot({ path: screenshotPath("itsaAccount-sections") });
  });

  test("names HMRC's charge codes and payment methods in words, and keeps HMRC's text for one it does not know", async ({ page }) => {
    const charge = (documentId, documentDescription) => ({
      taxYear: "2025-26",
      documentId,
      documentDescription,
      documentDueDate: "2026-01-31",
      originalAmount: 100,
      outstandingAmount: 100,
    });
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({
          status: 200,
          body: {
            balanceDetails: { totalBalance: 300 },
            documentDetails: [charge("1", "ITSA - POA 2"), charge("2", "ITSA- Bal Charge"), charge("3", "Something new")],
          },
        }),
        payments: () => ({
          status: 200,
          body: {
            payments: [
              { paymentAmount: 50, transactionDate: "2026-01-10", paymentMethod: "BACS", paymentReference: "PAY123", allocations: [] },
              { paymentAmount: 20, transactionDate: "2026-01-12", paymentMethod: "Postal order", allocations: [] },
              { paymentAmount: 30, transactionDate: "2026-01-14", paymentMethod: "BACS RECEIPTS", allocations: [] },
              { paymentAmount: 40, transactionDate: "2026-01-16", paymentMethod: "DEBIT CARD", allocations: [] },
            ],
          },
        }),
      },
    });
    await readAccount(page);

    const charges = page.locator("#chargesContent tbody tr:not(.charge-history-row) td:first-child");
    await expect(charges).toHaveText(["Second payment on account", "Balancing payment", "Something new"]);
    await expect(page.locator("#paymentsContent .payment-method")).toHaveText([
      "Method: Bank transfer (Bacs) Reference PAY123",
      "Method: Postal order",
      "Method: Bank transfer (Bacs)",
      "Method: Debit or credit card",
    ]);
  });

  test("names a refund HMRC is dealing with, and shows none for a request of nothing", async ({ page }) => {
    const balanceWith = (balanceDetails) => () => ({ status: 200, body: { balanceDetails: { totalBalance: 0, ...balanceDetails } } });
    await loadAccountPage(page, {
      overrides: { balance: balanceWith({ firstPendingAmountRequested: 0, secondPendingAmountRequested: 120 }) },
    });
    await readAccount(page);
    await expect(page.locator("#refundRequested")).toContainText("HMRC is dealing with the refund you asked for: £120.00. Follow it in");
    await expect(page.locator("#refundRequested")).not.toContainText("£0.00");
    await expect(page.locator("#refundRequested a")).toHaveAttribute("href", "https://www.gov.uk/log-in-file-self-assessment-tax-return");
  });

  test("shows no refund line when both refund requests are nothing", async ({ page }) => {
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({
          status: 200,
          body: { balanceDetails: { totalBalance: 0, firstPendingAmountRequested: 0, secondPendingAmountRequested: 0 } },
        }),
      },
    });
    await readAccount(page);
    await expect(page.locator("#balanceContent")).toContainText("Total");
    await expect(page.locator("#refundRequested")).toHaveCount(0);
  });

  const BALANCE_LEADS = [
    [
      { overdueAmount: 120, earliestPaymentDateOverdue: "2026-02-01", payableAmount: 50, totalBalance: 170 },
      "You have £120.00 overdue, since 1 Feb 2026.",
    ],
    [{ overdueAmount: 0, payableAmount: 50, payableDueDate: "2026-07-31", totalBalance: 50 }, "You have £50.00 to pay by 31 Jul 2026."],
    [
      { pendingChargeDueAmount: 900, pendingChargeDueDate: "2027-01-31", totalBalance: 900 },
      "Nothing is due yet. £900.00 falls due on 31 Jan 2027.",
    ],
    [{ totalBalance: -75, availableCredit: 75 }, "You owe nothing, and you have £75.00 in credit with HMRC."],
    [{ totalBalance: 0, overdueAmount: 0, payableAmount: 0 }, "You owe nothing."],
  ];
  for (const [index, [balanceDetails, lead]] of BALANCE_LEADS.entries()) {
    test(`leads the balance with one sentence for where the person stands (${index})`, async ({ page }) => {
      await loadAccountPage(page, { overrides: { balance: () => ({ status: 200, body: { balanceDetails, documentDetails: [] } }) } });
      await readAccount(page);

      await expect(page.locator("#balanceLead")).toContainText(lead);
      await expect(page.locator("#accountResults")).not.toContainText("null");
    });
  }

  test("shows the interest already owed on a charge beside the interest still accruing, and marks an estimate", async ({ page }) => {
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({
          status: 200,
          body: {
            balanceDetails: { totalBalance: 1000 },
            documentDetails: [
              {
                taxYear: "2025-26",
                documentId: "9",
                documentDescription: "ITSA- POA 1",
                documentDueDate: "2026-01-31",
                originalAmount: 1000,
                outstandingAmount: 1000,
                isChargeEstimate: true,
                latePaymentInterest: { accruingInterestAmount: 12.5, interestOutstandingAmount: 30.25 },
              },
            ],
          },
        }),
      },
    });
    await readAccount(page);

    const headings = await page.locator("#chargesContent thead th").allTextContents();
    expect(headings).toEqual(["Charge", "Due", "Original amount", "Outstanding", "Interest accruing", "Interest owed", "History"]);
    const row = page.locator("#chargesContent tbody tr").first();
    await expect(row).toContainText("£12.50");
    await expect(row).toContainText("£30.25");
    await expect(row.locator(".charge-estimate")).toHaveText(" an estimate, until your tax return");
  });

  test("names each penalty's type, status and appeal in words, lists every late update, and shows an accruing penalty's amount", async ({
    page,
  }) => {
    await loadAccountPage(page, {
      overrides: {
        penalties: () => ({
          status: 200,
          body: {
            lateSubmissionPenalty: {
              summary: { activePenaltyPoints: 2 },
              details: [
                {
                  penaltyCategory: "point",
                  penaltyStatus: "active",
                  penaltyExpiryDate: "2027-07-31",
                  lateSubmissions: [
                    { taxPeriodStartDate: "2025-04-06", taxPeriodEndDate: "2025-07-05" },
                    { taxPeriodStartDate: "2025-07-06", taxPeriodEndDate: "2025-10-05" },
                  ],
                  appealInformation: [{ status: "under-appeal" }],
                },
                { penaltyCategory: "charge", penaltyStatus: "inactive", chargeAmount: 200, lateSubmissions: [] },
              ],
            },
            latePaymentPenalty: {
              details: [
                {
                  penaltyCategory: "lpp1",
                  penaltyStatus: "accruing",
                  penaltyAmountAccruing: 48.2,
                  penaltyAmountOutstanding: 0,
                  principalChargeReference: "XV123451234512",
                  principalChargeBillingFrom: "2025-04-06",
                  principalChargeBillingTo: "2026-04-05",
                },
                {
                  penaltyCategory: "lpp2",
                  penaltyStatus: "posted",
                  penaltyAmountOutstanding: 75,
                  appealInformation: [{ status: "cannot-be-appealed" }],
                },
              ],
            },
          },
        }),
      },
    });
    await readAccount(page);

    await expect(page.locator("#penaltyPoints")).toHaveText("2 active penalty points.");
    const [submissionTable, paymentTable] = [
      page.locator("#penaltiesContent table").nth(0),
      page.locator("#penaltiesContent table").nth(1),
    ];
    const point = submissionTable.locator("tbody tr").nth(0);
    await expect(point.locator("td").nth(0)).toHaveText("Penalty point");
    await expect(point.locator("td").nth(1)).toContainText(";");
    await expect(point.locator("td").nth(2)).toHaveText("Counts towards a penalty");
    await expect(point.locator("td").nth(5)).toHaveText("Under appeal");
    const charge = submissionTable.locator("tbody tr").nth(1);
    await expect(charge.locator("td").nth(0)).toHaveText("Penalty charge");
    await expect(charge.locator("td").nth(2)).toHaveText("No longer counts");
    const accruing = paymentTable.locator("tbody tr").nth(0);
    await expect(accruing.locator("td").nth(0)).toContainText("Tax for");
    await expect(accruing.locator("td").nth(0)).toContainText("XV123451234512");
    await expect(accruing.locator("td").nth(1)).toHaveText("First late payment penalty");
    await expect(accruing.locator("td").nth(2)).toHaveText("Still growing");
    await expect(accruing.locator("td").nth(4)).toHaveText("£48.20");
    const posted = paymentTable.locator("tbody tr").nth(1);
    await expect(posted.locator("td").nth(1)).toHaveText("Second late payment penalty");
    await expect(posted.locator("td").nth(2)).toHaveText("Charged");
    await expect(posted.locator("td").nth(4)).toHaveText("£75.00");
    await expect(posted.locator("td").nth(5)).toHaveText("Cannot be appealed");
  });

  test("says one penalty point in the singular in Welsh", async ({ page }) => {
    await loadAccountPage(page, { welsh: true });
    await readAccount(page);
    await page.locator("#penaltyPoints").scrollIntoViewIfNeeded();
    await page
      .locator("#penaltiesContent")
      .screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/itsa-penalty-point-cy.png") });
    await expect(page.locator("#penaltyPoints")).toHaveText("1 pwynt cosb gweithredol o 4 cyn codi cosb.");
  });

  test("lists the payments and repayments on the account apart from the charges", async ({ page }) => {
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({
          status: 200,
          body: {
            balanceDetails: { totalBalance: 100 },
            documentDetails: [
              {
                taxYear: "2025-26",
                documentId: "1",
                documentDescription: "ITSA- POA 1",
                documentDueDate: "2026-01-31",
                originalAmount: 400,
                outstandingAmount: 100,
              },
              {
                taxYear: "2025-26",
                documentId: "2",
                documentDescription: "Payment",
                documentDate: "2026-01-20",
                originalAmount: -300,
                outstandingAmount: 0,
              },
              {
                taxYear: "2025-26",
                documentId: "3",
                documentDescription: "Repayment",
                documentDate: "2026-02-02",
                originalAmount: -50,
                outstandingAmount: -50,
              },
            ],
          },
        }),
      },
    });
    await readAccount(page);

    const chargeRows = page.locator("#chargesContent table").first().locator("tbody tr:not(.charge-history-row)");
    await expect(chargeRows).toHaveCount(1);
    await expect(chargeRows.first()).toContainText("First payment on account");
    await expect(page.locator("#creditsHeading")).toHaveText("Payments and repayments on your account");
    const creditRows = page.locator("#chargesContent table").last().locator("tbody tr");
    await expect(creditRows).toHaveCount(2);
    await expect(creditRows.nth(0)).toContainText("Payment");
    await expect(creditRows.nth(0)).toContainText("£300.00");
    await expect(creditRows.nth(1)).toContainText("Repayment to you");
    await expect(creditRows.nth(1)).toContainText("£50.00");
  });

  test("gives every table header a column scope, and names each history button by its charge, which opens and closes the history", async ({
    page,
  }) => {
    await loadAccountPage(page);
    await readAccount(page);

    const scopes = await page.locator("#accountResults th").evaluateAll((all) => all.map((heading) => heading.getAttribute("scope")));
    expect(scopes.length).toBeGreaterThan(0);
    expect(scopes.every((scope) => scope === "col")).toBe(true);
    const button = page.getByRole("button", { name: "Show the history of First payment on account" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    const historyRow = page.locator(`#${await button.getAttribute("aria-controls")}`);
    await button.click();
    await expect(historyRow).toBeVisible();
    const hide = page.getByRole("button", { name: "Hide the history of First payment on account" });
    await expect(hide).toHaveAttribute("aria-expanded", "true");
    await hide.click();
    await expect(historyRow).toBeHidden();
    await expect(page.getByRole("button", { name: "Show the history of First payment on account" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("checks the date range before reading: the to date after the from date, and at most 732 days", async ({ page }) => {
    const requests = await loadAccountPage(page);
    await page.locator("#nino").fill(NINO);

    await page.locator("#fromDate").fill("2026-06-01");
    await page.locator("#toDate").fill("2026-05-01");
    await page.locator("#readAccountBtn").click();
    await expect(page.locator(".error-summary")).toContainText("The to date must be the same as or after the from date");

    await page.locator("#fromDate").fill("2023-01-01");
    await page.locator("#toDate").fill("2026-01-01");
    await page.locator("#readAccountBtn").click();
    await expect(page.locator(".error-summary")).toContainText("HMRC reads at most 732 days at a time");
    expect(requests).toEqual([]);
    await expect(page.locator("#fromDate-hint")).toHaveText(
      "6 April of last tax year unless you change it, so the page covers this tax year and the last.",
    );
  });

  test("lists the coding-out figures the person sent that HMRC has not matched", async ({ page }) => {
    await loadAccountPage(page);
    await readAccount(page);

    const unmatched = page.locator("#unmatchedSubmissions");
    await expect(unmatched).toContainText("HMRC has not matched them");
    await expect(unmatched).toContainText("Self Assessment underpayment");
    await expect(unmatched).toContainText("£12.32");
    await expect(unmatched).toContainText("PAYE underpayment");
    await expect(unmatched).toContainText("£71.99");
  });

  test("opens a charge's history from the charge-history route", async ({ page }) => {
    const requests = await loadAccountPage(page);
    await readAccount(page);

    await page.locator(".charge-history-button").first().click();
    const history = page.locator(".charge-history").first();
    await expect(history).toContainText("Amended return, Customer Request");
    await expect(history).toContainText("£1,620.00");
    const historyRequest = requests.find((request) => request.name === "charge-history");
    const documentIds = getBalanceAndTransactionsForScenario().body.documentDetails.map((charge) => charge.documentId);
    expect(documentIds).toContain(historyRequest.query.get("transactionId"));
  });

  test("shows each section's empty state when HMRC holds nothing", async ({ page }) => {
    await loadAccountPage(page, {
      overrides: {
        "balance": () => ({ status: 200, body: { documentDetails: [] } }),
        "payments": () => ({ status: 200, body: { payments: [] } }),
        "coding-out": () => submitApiAnswer(getCodingOutAmountsForScenario("NOT_FOUND")),
        "coding-out-status": () => ({ status: 200, body: {} }),
        "penalties": () => submitApiAnswer(getPenaltiesForScenario("NO_PENALTIES")),
      },
    });
    await readAccount(page);

    await expect(page.locator("#balanceContent")).toHaveText("HMRC returned no balance for this period.");
    await expect(page.locator("#chargesContent")).toHaveText("HMRC holds no charges for this period.");
    await expect(page.locator("#paymentsContent")).toHaveText("HMRC holds no payments for this period.");
    await expect(page.locator("#codingOutContent")).toContainText("HMRC holds no coding-out amounts for that year.");
    await expect(page.locator("#codingOutOptOut")).toHaveText("HMRC did not say whether you have opted out.");
    await expect(page.locator("#penaltiesContent")).toContainText("No late submission penalties.");
    await expect(page.locator("#penaltiesContent")).toContainText("No late payment penalties.");
    await expect(errorLines(page)).toHaveCount(0);
  });

  test("says a section could not be read when its read failed, and never shows its empty sentence", async ({ page }) => {
    const failure = () => submitApiAnswer({ status: 500, body: { code: "SERVER_ERROR", message: "Service unavailable" } });
    await loadAccountPage(page, {
      overrides: {
        "balance": failure,
        "payments": failure,
        "penalties": failure,
        "coding-out": (query) =>
          query.get("source") === "hmrcHeld" ? failure() : submitApiAnswer(getCodingOutAmountsForScenario("NOT_FOUND")),
        "coding-out-status": failure,
      },
    });
    await readAccount(page);

    await expect(page.locator("#balanceContent")).toHaveText("Could not read your balance from HMRC.");
    await expect(page.locator("#chargesContent")).toHaveText("Could not read your charges from HMRC.");
    await expect(page.locator("#paymentsContent")).toHaveText("Could not read your payments from HMRC.");
    await expect(page.locator("#penaltiesContent")).toHaveText("Could not read your penalties from HMRC.");
    await expect(page.locator("#codingOutContent")).toContainText("Could not read the coding-out amounts from HMRC.");
    await expect(page.locator("#codingOutContent")).not.toContainText("HMRC holds no coding-out amounts");
    await expect(page.locator("#codingOutOptOut")).toHaveText("Could not read from HMRC whether you have opted out.");
    await expect(page.locator("#accountResults")).not.toContainText("No late submission penalties.");
    await expect(errorLines(page)).toHaveCount(1);
  });

  test("shows HMRC's message for a 403 in the error area", async ({ page }) => {
    await loadAccountPage(page, { developer: true });
    await page.locator("#testScenario").selectOption("CLIENT_OR_AGENT_NOT_AUTHORISED");
    await readAccount(page);

    await expect(errorLines(page)).toHaveCount(1);
    await expect(errorLines(page)).toContainText("Sign in to HMRC as the person it belongs to, or as their main agent.");
    await expect(errorLines(page)).not.toContainText("The client or agent is not authorised");
  });

  const SENTENCES = {
    FORMAT_NINO: "HMRC does not accept this National Insurance number.",
    FORMAT_FROM_DATE: "The start date is not a date HMRC accepts.",
    FORMAT_TO_DATE: "The end date is not a date HMRC accepts.",
    MISSING_FROM_DATE: "Enter a start date",
    MISSING_TO_DATE: "Enter an end date",
    RANGE_TO_DATE_BEFORE_FROM_DATE: "The end date is before the start date.",
    RULE_INVALID_DATE_RANGE: "HMRC reads at most 732 days",
    RULE_INCONSISTENT_QUERY_PARAMS: "HMRC does not accept this mix of dates and options.",
    FORMAT_DOC_NUMBER: "HMRC does not recognise this charge's document number.",
    FORMAT_PAYMENT_LOT: "HMRC does not recognise this payment's lot number.",
    FORMAT_PAYMENT_LOT_ITEM: "HMRC does not recognise this payment's lot item.",
    MISSING_PAYMENT_LOT: "HMRC needs the payment's lot number",
    MISSING_PAYMENT_LOT_ITEM: "HMRC needs the payment's lot item",
    FORMAT_TAX_YEAR: "HMRC does not accept this tax year.",
    RULE_TAX_YEAR_NOT_SUPPORTED: "only from the 2021-22 tax year",
    RULE_TAX_YEAR_RANGE_INVALID: "A tax year runs over two consecutive years",
    FORMAT_SOURCE: "HMRC does not accept this source for coding-out figures.",
    RULE_BUSINESS_PARTNER_NOT_EXIST: "HMRC has no record of this National Insurance number.",
    RULE_ITSA_CONTRACT_OBJECT_NOT_EXIST: "HMRC holds no Income Tax account for this person yet",
    FORMAT_TRANSACTION_ID: "HMRC does not recognise this charge's transaction ID.",
    FORMAT_CHARGE_REFERENCE: "HMRC does not recognise this charge's reference.",
  };
  for (const [code, sentence] of Object.entries(SENTENCES)) {
    test(`shows a sentence in place of HMRC's English message for ${code}`, async ({ page }) => {
      await loadAccountPage(page, {
        overrides: { balance: () => submitApiAnswer({ status: 400, body: { code, message: `HMRC says ${code}` } }) },
      });
      await readAccount(page);

      await expect(errorLines(page)).toHaveCount(1);
      await expect(errorLines(page)).toContainText(sentence);
      await expect(errorLines(page)).not.toContainText(`HMRC says ${code}`);
    });
  }

  test("keeps HMRC's own message for a code with no sentence", async ({ page }) => {
    await loadAccountPage(page, {
      overrides: { balance: () => submitApiAnswer({ status: 400, body: { code: "SOMETHING_NEW", message: "HMRC says something new" } }) },
    });
    await readAccount(page);

    await expect(errorLines(page)).toHaveText(["HMRC says something new"]);
  });

  test("sends the developer scenario picker's Gov-Test-Scenario and shows NOT_FOUND as no account data", async ({ page }) => {
    const requests = await loadAccountPage(page, { developer: true });
    await expect(page.locator("#developerSection")).toBeVisible();
    await page.locator("#testScenario").selectOption("NOT_FOUND");
    await page.locator("#penaltiesTestScenario").selectOption("LATE_SUBMISSION");
    await readAccount(page);

    // The status read knows no NOT_FOUND scenario, so HMRC's refusal of the scenario shows beside it.
    await expect(errorLines(page).filter({ hasText: "HMRC holds no account data for this period" })).toHaveCount(1);
    for (const request of requests.filter((entry) => entry.name !== "penalties")) {
      expect(request.query.get("Gov-Test-Scenario"), request.name).toBe("NOT_FOUND");
    }
    expect(requests.find((request) => request.name === "penalties").query.get("Gov-Test-Scenario")).toBe("LATE_SUBMISSION");
    await expect(page.locator("#penaltiesContent")).toContainText("No late payment penalties.");
    await page.locator("#developerSection").screenshot({ path: screenshotPath("itsaAccount-developer") });
  });

  async function loadWithBalance(page, balanceDetails) {
    const balance = getBalanceAndTransactionsForScenario().body;
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({ status: 200, body: { ...balance, balanceDetails: { ...balance.balanceDetails, ...balanceDetails } } }),
      },
    });
    await page.locator("#utr").fill("12345 67890");
    await readAccount(page);
  }

  const NOTHING_OWED = { overdueAmount: 0, payableAmount: 0 };

  test("shows one ways-to-pay panel for the overdue and the payable amounts together, with its parts named", async ({ page }) => {
    await loadWithBalance(page, {
      overdueAmount: 120.5,
      earliestPaymentDateOverdue: "2026-07-31",
      payableAmount: 2500,
      payableDueDate: "2027-01-31",
    });

    await expect(page.locator("#accountWaysToPay .account-ways-to-pay")).toHaveCount(1);
    await expect(page.locator("#amountToPayParts")).toHaveText(
      "To pay now: £2,620.50. That is £120.50 overdue since 31 Jul 2026 and £2,500.00 due by 31 Jan 2027.",
    );
    expect(await page.evaluate(() => window.__panels)).toEqual([
      { taxRegime: "SelfAssessment", reference: "1234567890", amountInPence: 262050, backPath: "hmrc/itsa/account.html" },
    ]);
  });

  test("shows the payable amount alone with the date it is due", async ({ page }) => {
    await loadWithBalance(page, { ...NOTHING_OWED, payableAmount: 2500, payableDueDate: "2027-01-31" });

    await expect(page.locator("#amountToPayParts")).toHaveText("To pay now: £2,500.00. That is £2,500.00 due by 31 Jan 2027.");
    expect(await page.evaluate(() => window.__panels)).toEqual([
      {
        taxRegime: "SelfAssessment",
        reference: "1234567890",
        amountInPence: 250000,
        dueDate: "2027-01-31",
        backPath: "hmrc/itsa/account.html",
      },
    ]);
  });

  test("shows the overdue amount alone with the date it fell due", async ({ page }) => {
    await loadWithBalance(page, { ...NOTHING_OWED, overdueAmount: 120.5, earliestPaymentDateOverdue: "2026-07-31" });

    await expect(page.locator("#amountToPayParts")).toHaveText("To pay now: £120.50. That is £120.50 overdue since 31 Jul 2026.");
    expect((await page.evaluate(() => window.__panels))[0].amountInPence).toBe(12050);
  });

  test("asks for the UTR in place of a panel when an amount is owed and no UTR is given", async ({ page }) => {
    const balance = getBalanceAndTransactionsForScenario().body;
    await loadAccountPage(page, {
      overrides: {
        balance: () => ({ status: 200, body: { ...balance, balanceDetails: { ...balance.balanceDetails, payableAmount: 2500 } } }),
      },
    });
    await readAccount(page);

    await expect(page.locator("#utrNeededToPay")).toBeVisible();
    expect(await page.evaluate(() => window.__panels)).toEqual([]);
  });

  test("shows no panel when nothing is owed", async ({ page }) => {
    await loadWithBalance(page, NOTHING_OWED);

    await expect(page.locator("#accountWaysToPay")).toBeEmpty();
  });

  test("reads back the Self Assessment payment the customer last started when the page opens", async ({ page }) => {
    await loadAccountPage(page);

    await expect.poll(() => page.evaluate(() => window.__readBacks)).toEqual([{ taxRegime: "SelfAssessment" }]);
    await expect(page.locator("#itsaPaymentReadback")).toHaveCount(1);
  });
});

test.describe("Income Tax account page for a practice's client", () => {
  const CLIENT = { clientId: "01AUTHORISEDITSA000000000", nino: "AB123456D", displayName: "Sam Sole Trader" };
  const PRACTICE_GRANT = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";

  test("a main agent reads the client's account with the practice's grant and the client's NINO", async ({ page }) => {
    const requests = await loadAccountPage(page, { agentClient: CLIENT, practiceGrantId: PRACTICE_GRANT });
    await expect(page.locator("#nino")).toHaveValue("AB123456D");
    await expect(page.locator("#nino")).toHaveJSProperty("readOnly", true);
    await expect(page.locator("#agentClientLine")).toContainText("Sam Sole Trader's account as their agent");

    await page.locator("#readAccountBtn").click();
    await expect(page.locator("#accountResults")).toBeVisible();
    await expect(page.locator("#balanceContent")).toContainText("Credit available");
    expect(requests.length).toBe(6);
    for (const request of requests) {
      expect(request.grant, request.name).toBe(PRACTICE_GRANT);
      expect(request.query.get("nino"), request.name).toBe("AB123456D");
      expect(request.query.get("clientId"), request.name).toBe("01AUTHORISEDITSA000000000");
    }
    await expect(errorLines(page)).toHaveCount(0);
  });

  test("a supporting agent's 403 reads that only the main agent can see the account", async ({ page }) => {
    const refused = () => submitApiAnswer(getBalanceAndTransactionsForScenario("CLIENT_OR_AGENT_NOT_AUTHORISED"));
    await loadAccountPage(page, {
      agentClient: CLIENT,
      practiceGrantId: PRACTICE_GRANT,
      overrides: { "balance": refused, "payments": refused, "penalties": refused, "coding-out-status": refused },
    });
    await page.locator("#readAccountBtn").click();

    await expect(errorLines(page)).toHaveText(["Only your client's main agent can see their HMRC account"]);
  });

  for (const [code, sentence] of [
    ["client-not-authorised", "Your practice is not authorised to act for this client for Income Tax."],
    ["client-without-nino", "This client has no National Insurance number on record."],
    ["client-nino-mismatch", "That National Insurance number is not this client's."],
  ]) {
    test(`says in a sentence that Submit refused the client's account read with ${code}`, async ({ page }) => {
      const refused = () => ({ status: 403, body: { message: "refused", error: { code } } });
      await loadAccountPage(page, { agentClient: CLIENT, practiceGrantId: PRACTICE_GRANT, overrides: { balance: refused } });
      await page.locator("#readAccountBtn").click();

      await expect(errorLines(page)).toHaveCount(1);
      await expect(errorLines(page)).toContainText(sentence);
    });
  }

  test("asks the practice to connect to HMRC when it holds no grant, and reads nothing", async ({ page }) => {
    const requests = await loadAccountPage(page, { agentClient: CLIENT });
    await page.locator("#readAccountBtn").click();

    await expect(errorLines(page)).toHaveText(["Connect to HMRC on the practice page, then open the account again."]);
    expect(requests).toEqual([]);
  });
});
