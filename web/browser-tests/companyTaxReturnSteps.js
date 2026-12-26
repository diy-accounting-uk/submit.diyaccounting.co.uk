// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyTaxReturnSteps.js
// What the files of Company Tax Return tests share beyond companyTaxReturnForm.js: a filled form read back, the way to
// the review and the result, and a period of account longer than 12 months with the server's answers to its two returns.

import { expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";
import { ACCEPTED_RETURN, openForm, dropBook, completeTheAnswersTheBookLeaves, formValuesOnThePage } from "./companyTaxReturnForm.js";

export const DIRECTOR = `${PEOPLE.samPatel.forename} ${PEOPLE.samPatel.surname}`;

export async function filledFormValues(page) {
  await openForm(page);
  await dropBook(page);
  await completeTheAnswersTheBookLeaves(page);
  return formValuesOnThePage(page);
}

export async function submitAndAccept(page, { both = false } = {}) {
  const submission = {
    requests: [],
    status: 200,
    body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
    pollBody: ACCEPTED_RETURN,
  };
  await openForm(page, [], submission);
  const accountsPosts = [];
  await page.route("**/api/v1/companies-house/accounts", (route) => {
    accountsPosts.push(JSON.parse(route.request().postData()));
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ submissionNumber: "00001A", pollIntervalSeconds: 0 }),
    });
  });
  await page.route("**/api/v1/companies-house/accounts/00001A", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ statusCode: "ACCEPT", submissionNumber: "00001A", rejections: [] }),
    }),
  );
  await dropBook(page);
  await completeTheAnswersTheBookLeaves(page);
  if (both) await page.locator("#sendToBoth").check();
  await page.locator("#previewBtn").click();
  await expect(page.locator("#previewView")).toBeVisible();
  if (both) await page.locator("#companyAuthCode").fill("ABC123");
  await page.locator("#gatewayUserId").fill("gateway-user");
  await page.locator("#gatewayPassword").fill("gateway-password");
  await page.locator("#submitReturnBtn").click();
  await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return", { timeout: 30_000 });
  return { submission, accountsPosts };
}

// --- A period of account longer than 12 months: two returns -----------------------------------

const LONG_ANSWERS = {
  utr: "8596148860",
  periodStart: "2025-01-01",
  periodEnd: "2026-03-31",
  currentTurnover: "250000",
  currentCostOfSales: "50000",
  currentAdministrativeExpenses: "81000",
  currentInterestReceivable: "1000",
  currentTax: "24962",
  currentDebtors: "10000",
  currentCashAtBank: "116100",
  currentTradeCreditors: "5000",
  currentCorporationTax: "24962",
  currentTaxationSocialSecurity: "1000",
  currentCalledUpShareCapital: "100",
  currentProfitAndLossAccount: "95038",
  principalActivity: "Software consultancy",
  accountingPolicies: "The accounts are prepared under FRS 102 section 1A.",
  directors: DIRECTOR,
  averageEmployees: "2",
  directorName: DIRECTOR,
  directorDateApproved: "2026-06-30",
  declarantName: DIRECTOR,
  nonTradingLoanRelationshipCredits: "1000",
  depreciation: "6000",
  donations: "2000",
  donationsPaid: "2000",
  donationsPaidAp2: "0",
  annualInvestmentAllowance: "12000",
  mainPoolAllowances: "1800",
  mainPoolAllowancesAp2: "363",
};

export async function typeLongForm(page, extra = {}) {
  for (const [id, value] of Object.entries({ ...LONG_ANSWERS, ...extra })) {
    await openFoldsAround(page, id);
    await page.locator(`#${id}`).fill(value);
  }
  await page.locator("#loansMadeAp2Yes").check();
  await page.locator("#loanName1Ap2").fill(DIRECTOR);
  await page.locator("#loanAmount1Ap2").fill("15000");
  for (const id of [
    "statementSection477Exemption",
    "statementMembersNotRequiredAudit",
    "statementDirectorsResponsibilities",
    "statementSmallCompaniesRegime",
    "goingConcernBasisYes",
    "declarationAccepted",
  ]) {
    await page.locator(`#${id}`).check();
  }
}

const LONG_COMPUTATION_LINES = {
  profitLossPerAccounts: 120000,
  nonTradingLoanRelationshipCredits: 1000,
  depreciation: 6000,
  amortisation: 0,
  entertaining: 0,
  donations: 2000,
  adjustedProfitBeforeAccountingPeriodAdjustments: 127000,
  totalCapitalAllowances: 13800,
};

export const FIRST_RETURN_BOXES = {
  3: "8596148860",
  30: "2025-01-01",
  35: "2025-12-31",
  50: "yes",
  85: "yes",
  305: 2000,
  440: 19273.46,
  475: 19273.46,
};

export const SECOND_RETURN_BOXES = {
  3: "8596148860",
  30: "2026-01-01",
  35: "2026-03-31",
  50: "yes",
  85: "yes",
  440: 5688.68,
  480: 5062.5,
  475: 5688.68,
};

export const LONG_PREVIEW = (secondBoxes = SECOND_RETURN_BOXES) => ({
  periodOfAccount: { periodStart: "2025-01-01", periodEnd: "2026-03-31" },
  accountsIxbrl: "<html/>",
  returns: [
    {
      part: 1,
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      boxes: FIRST_RETURN_BOXES,
      computationsIxbrl: "<html/>",
      computationLines: {
        ...LONG_COMPUTATION_LINES,
        timeApportionment: -25121,
        adjustedProfitBeforeCapitalAllowances: 101879,
        adjustedProfit: 88079,
      },
      taxDueDate: "2026-10-01",
      returnDueDate: "2027-03-31",
    },
    {
      part: 2,
      periodStart: "2026-01-01",
      periodEnd: "2026-03-31",
      boxes: secondBoxes,
      computationsIxbrl: "<html/>",
      computationLines: {
        ...LONG_COMPUTATION_LINES,
        totalCapitalAllowances: 363,
        timeApportionment: -101879,
        adjustedProfitBeforeCapitalAllowances: 25121,
        adjustedProfit: 24758,
      },
      taxDueDate: "2027-01-01",
      returnDueDate: "2027-03-31",
    },
  ],
});

export const IRMARKS = { A1: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", A2: "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB" };

// The server's answers to each send: return 1 is accepted, return 2 gets the answer the test names.
export function longSubmission({ secondOutcome = "ACCEPT", secondPostStatus = 200 } = {}) {
  const submission = {
    requests: [],
    headers: [],
    status: 200,
    body: {},
    previewBody: LONG_PREVIEW(),
    reply: (body) => {
      const part = body.longPeriod?.part;
      if (part === 2 && secondPostStatus !== 200)
        return {
          status: secondPostStatus,
          body: { message: "Return 2 of 2 files after return 1 of 2 is accepted. Send return 1 first." },
        };
      return { status: 200, body: { correlationId: `CORR000${part}`, irmark: IRMARKS[`A${part}`], pollIntervalSeconds: 1 } };
    },
    poll: (correlationId) => {
      const part = Number(correlationId.slice(-1));
      if (part === 2 && secondOutcome === "REJECT") {
        return {
          statusCode: "REJECT",
          correlationId,
          irmark: IRMARKS.A2,
          businessErrors: [{ number: "9043", text: "Check that Box 435 agrees with the result of the computation of marginal relief" }],
        };
      }
      return {
        statusCode: "ACCEPT",
        correlationId,
        irmark: IRMARKS[`A${part}`],
        irmarkReceipt: IRMARKS[`A${part}`],
        receiptId: `2026-11-12T10:0${part}:00.000Z-CORR000${part}`,
      };
    },
  };
  return submission;
}

export async function reachLongReview(page, submission = longSubmission(), previewRequests = []) {
  await openForm(page, previewRequests, submission);
  await typeLongForm(page);
  await page.locator("#previewBtn").click();
  await expect(page.locator("#previewView")).toBeVisible();
}

export async function sendBoth(page) {
  await page.locator("#gatewayUserId").fill("gateway-user");
  await page.locator("#gatewayPassword").fill("gateway-password");
  await page.locator("#submitReturnBtn").click();
}

export async function reachReview(page) {
  await openForm(page);
  await dropBook(page);
  await completeTheAnswersTheBookLeaves(page);
  await page.locator("#previewBtn").click();
  await expect(page.locator("#previewView")).toBeVisible();
}

export async function workedBoxPounds(page, box) {
  const text = await page
    .locator("#workedTax .worked-tax__row", { hasText: `Box ${box}:` })
    .first()
    .locator("dd")
    .first()
    .textContent();
  return Number(text.replace(/[^0-9.-]/g, ""));
}
