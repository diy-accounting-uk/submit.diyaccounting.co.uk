// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-accounts.js
// Gov-Test-Scenario handlers for the Self Assessment Accounts (MTD) 4.0 read endpoints.
// The bodies keep the shape of HMRC's examples in the Self Assessment Accounts (MTD) 4.0 openapi.yaml,
// with a sole trader's amounts and dates counted from the day of the request.

import { addDays, addMonths } from "../fixtures/register.js";

const CLIENT_OR_AGENT_NOT_AUTHORISED = {
  status: 403,
  body: {
    code: "CLIENT_OR_AGENT_NOT_AUTHORISED",
    message:
      "The client or agent is not authorised. This is because: the client is not enrolled for MTD, the agent is not enrolled for Agent Services, the client has not authorised the agent to act on their behalf, or the Authorization token provided is not correct.",
  },
};

const NOT_FOUND = {
  status: 404,
  body: { code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" },
};

const RULE_INCORRECT_GOV_TEST_SCENARIO = {
  status: 400,
  body: { code: "RULE_INCORRECT_GOV_TEST_SCENARIO", message: "The supplied Gov-Test-Scenario is not valid" },
};

const BUSINESS_PARTNER_NOT_EXIST = {
  status: 400,
  body: { code: "RULE_BUSINESS_PARTNER_NOT_EXIST", message: "Provided NINO is not registered as business partner." },
};

const ITSA_CONTRACT_OBJECT_NOT_EXIST = {
  status: 400,
  body: { code: "RULE_ITSA_CONTRACT_OBJECT_NOT_EXIST", message: "ITSA contract object does not exist." },
};

const OVERDUE_CHARGE = 1450.0;
const PAID_LATE = 1137.6;
const STILL_OWED = 312.4;
const NEXT_PAYMENT_ON_ACCOUNT = 1840.6;
const LATE_PAYMENT_INTEREST_RATE = 7.75;
const LATE_PAYMENT_PENALTY_RATE = 2;
const SECOND_LATE_PAYMENT_PENALTY_RATE = 4;
const LATE_SUBMISSION_CHARGE = 200;
const CODED_OUT = 450.0;

const isoDate = (date) => date.toISOString().slice(0, 10);
const round2 = (amount) => Math.round(amount * 100) / 100;
const daysBetween = (fromIso, toIso) => Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);

/** The tax year that starts on 6 April of a year, as HMRC writes it ("2026-27"). */
function taxYearStarting(year) {
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
}

/** The year whose 6 April starts the tax year a day falls in. */
function taxYearStartOf(iso) {
  const year = Number(iso.slice(0, 4));
  return iso >= `${year}-04-06` ? year : year - 1;
}

const taxYearBounds = (startYear) => ({ from: `${startYear}-04-06`, to: `${startYear + 1}-04-05` });

/**
 * A payment on account falls due on 31 January and 31 July. A due date in year Y is for the tax
 * year that starts in Y - 1: the first payment in January, the second in July.
 */
function paymentOnAccount(dueDate) {
  const startYear = Number(dueDate.slice(0, 4)) - 1;
  const first = dueDate.slice(5, 7) === "01";
  return { startYear, taxYear: taxYearStarting(startYear), description: first ? "ITSA- POA 1" : "ITSA- POA 2" };
}

/** The first 31 January or 31 July after a day. */
function nextPaymentOnAccountDate(today) {
  const year = Number(today.slice(0, 4));
  return [`${year}-01-31`, `${year}-07-31`, `${year + 1}-01-31`].find((due) => due > today);
}

/**
 * The quarterly update periods end on 5 July, 5 October, 5 January and 5 April, and each update is
 * due one month and two days after its period ends. Back 0 is the latest period whose update was due
 * at least 30 days before the day; back 1 the period before it, and so on.
 */
function quarterlyPeriod(today, back) {
  const year = Number(today.slice(0, 4));
  const ends = [];
  for (let y = year + 1; y >= year - 5; y -= 1) ends.push(`${y}-04-05`, `${y}-01-05`, `${y - 1}-10-05`, `${y - 1}-07-05`);
  const dueOf = (end) => addDays(addMonths(end, 1), 2);
  const late = ends.filter((end) => dueOf(end) <= addDays(today, -30));
  const end = late[back];
  const start = addDays(addMonths(end, -3), 1);
  const quarter = [7, 10, 1, 4].indexOf(Number(end.slice(5, 7))) + 1;
  return { start, end, due: dueOf(end), code: `${String(taxYearStartOf(start) % 100).padStart(2, "0")}P${quarter}` };
}

/** The account on a day: one overdue payment on account, partly paid late, and the next one to come. */
function accountOn(todayDate) {
  const today = isoDate(todayDate);
  const nextDue = nextPaymentOnAccountDate(today);
  const sixMonthsBefore = addMonths(nextDue, -6);
  const overdueDue = daysBetween(sixMonthsBefore, today) >= 60 ? sixMonthsBefore : addMonths(nextDue, -12);
  const overdue = paymentOnAccount(overdueDue);
  const next = paymentOnAccount(nextDue);
  const paidOn = addDays(overdueDue, 20);
  const chargedOn = addMonths(overdueDue, -3);
  const nextChargedOn = [addMonths(nextDue, -3), today].sort()[0];
  const interest = round2(
    (OVERDUE_CHARGE * LATE_PAYMENT_INTEREST_RATE * 20) / 36_500 +
      (STILL_OWED * LATE_PAYMENT_INTEREST_RATE * daysBetween(paidOn, today)) / 36_500,
  );
  const firstPenalty = round2(((OVERDUE_CHARGE + STILL_OWED) * LATE_PAYMENT_PENALTY_RATE) / 100);
  const secondPenalty = round2(
    (STILL_OWED * SECOND_LATE_PAYMENT_PENALTY_RATE * Math.max(0, daysBetween(addDays(overdueDue, 30), today))) / 36_500,
  );
  const dueWithin30Days = daysBetween(today, nextDue) <= 30;
  const overdueAmount = round2(STILL_OWED + firstPenalty);
  const payableAmount = dueWithin30Days ? NEXT_PAYMENT_ON_ACCOUNT : 0;
  const pendingChargeDueAmount = NEXT_PAYMENT_ON_ACCOUNT;
  const pendingChargeDueDate = dueWithin30Days ? addMonths(nextDue, 6) : nextDue;
  const overdueYear = taxYearBounds(overdue.startYear);
  const currentTaxYear = taxYearStartOf(today);

  const overdueChargeDetail = {
    documentId: "123456789012",
    documentType: "4920",
    documentTypeDescription: "Payment on account",
    chargeType: "4920",
    chargeTypeDescription: "Income Tax payment on account - ITSA",
  };

  const balanceAndTransactions = {
    balanceDetails: {
      payableAmount,
      ...(dueWithin30Days ? { payableDueDate: nextDue } : {}),
      pendingChargeDueAmount,
      pendingChargeDueDate,
      overdueAmount,
      bcdBalancePerYear: [{ taxYear: overdue.taxYear, bcdAmount: STILL_OWED }],
      earliestPaymentDateOverdue: overdueDue,
      totalBalance: round2(overdueAmount + payableAmount + pendingChargeDueAmount),
      amountCodedOut: CODED_OUT,
      totalBcdBalance: STILL_OWED,
      totalFormalInformalStandovers: 0,
      unallocatedCredit: 0,
      allocatedCredit: 0,
      totalCredit: 0,
      availableCredit: 0,
    },
    codingDetails: [
      {
        returnTaxYear: taxYearStarting(currentTaxYear - 2),
        totalLiabilityAmount: CODED_OUT,
        codingTaxYear: taxYearStarting(currentTaxYear),
        coded: { charge: CODED_OUT, initiationDate: `${currentTaxYear}-04-06` },
      },
    ],
    documentDetails: [
      {
        taxYear: overdue.taxYear,
        documentId: overdueChargeDetail.documentId,
        formBundleNumber: "88888888",
        documentDate: chargedOn,
        documentText: "ITSA- Payment on account",
        documentDueDate: overdueDue,
        documentDescription: overdue.description,
        originalAmount: OVERDUE_CHARGE,
        outstandingAmount: STILL_OWED,
        lastClearing: { lastClearingDate: paidOn, lastClearingReason: "Incoming Payment", lastClearedAmount: PAID_LATE },
        isChargeEstimate: false,
        isCodedOut: false,
        paymentLot: "081203010024",
        paymentLotItem: "000001",
        effectiveDateOfPayment: paidOn,
        latePaymentInterest: {
          latePaymentInterestId: "1234567890123456",
          accruingInterestAmount: interest,
          interestRate: LATE_PAYMENT_INTEREST_RATE,
          interestStartDate: addDays(overdueDue, 1),
          interestEndDate: today,
          interestAmount: interest,
          interestDunningLockAmount: 0,
          interestOutstandingAmount: interest,
        },
        collectableAmount: STILL_OWED,
        poaRelevantAmount: OVERDUE_CHARGE * 2,
      },
      {
        taxYear: taxYearStarting(currentTaxYear - 2),
        documentId: "123456789014",
        formBundleNumber: "88888890",
        documentDate: `${currentTaxYear - 1}-12-30`,
        documentText: "ITSA- Bal Charge",
        documentDueDate: `${currentTaxYear + 1}-04-05`,
        documentDescription: "ITSA- Bal Charge",
        originalAmount: CODED_OUT,
        outstandingAmount: CODED_OUT,
        isChargeEstimate: false,
        isCodedOut: true,
        amountCodedOut: CODED_OUT,
        collectableAmount: 0,
      },
      {
        taxYear: next.taxYear,
        documentId: "123456789013",
        formBundleNumber: "88888889",
        documentDate: nextChargedOn,
        documentText: "ITSA- Payment on account",
        documentDueDate: nextDue,
        documentDescription: next.description,
        originalAmount: NEXT_PAYMENT_ON_ACCOUNT,
        outstandingAmount: NEXT_PAYMENT_ON_ACCOUNT,
        isChargeEstimate: false,
        isCodedOut: false,
        collectableAmount: NEXT_PAYMENT_ON_ACCOUNT,
        poaRelevantAmount: NEXT_PAYMENT_ON_ACCOUNT * 2,
      },
    ],
    financialDetails: [
      {
        taxYear: overdue.taxYear,
        chargeDetail: overdueChargeDetail,
        taxPeriodFrom: overdueYear.from,
        taxPeriodTo: overdueYear.to,
        contractAccount: "X",
        documentNumber: overdueChargeDetail.documentId,
        documentNumberItem: "0001",
        chargeReference: "XM002610011594",
        originalAmount: OVERDUE_CHARGE,
        outstandingAmount: STILL_OWED,
        clearedAmount: PAID_LATE,
        accruedInterest: interest,
        items: [
          {
            itemId: "001",
            dueDate: overdueDue,
            amount: OVERDUE_CHARGE,
            clearingDate: paidOn,
            clearingReason: "Incoming Payment",
            locks: {
              isChargeOnHold: false,
              isEstimatedChargeOnHold: false,
              isInterestAccrualOnHold: false,
              isInterestChargeOnHold: false,
            },
            isReturn: false,
            paymentReference: "1594",
            paymentAmount: PAID_LATE,
            paymentMethod: "Payment",
            paymentLot: "081203010024",
            paymentLotItem: "000001",
            clearingSAPDocument: "3350000253",
            isChargeEstimate: false,
          },
        ],
      },
    ],
  };

  const paymentsAndAllocations = {
    payments: [
      {
        paymentLot: "081203010024",
        paymentLotItem: "000001",
        paymentReference: "1594",
        paymentAmount: PAID_LATE,
        paymentMethod: "BACS RECEIPTS",
        transactionDate: paidOn,
        allocations: [
          {
            chargeReference: "XM002610011594",
            startDate: overdueYear.from,
            endDate: overdueYear.to,
            dueDate: overdueDue,
            chargeDetail: overdueChargeDetail,
            amount: PAID_LATE,
            clearedAmount: PAID_LATE,
            contractAccount: "X",
          },
        ],
      },
    ],
  };

  const amendedOn = addDays(chargedOn, 30);
  const chargeHistory = {
    chargeHistoryDetails: [
      {
        taxYear: overdue.taxYear,
        transactionId: "X123456790A",
        transactionDate: chargedOn,
        description: overdue.description,
        chargeClassification: "enquiry-amendment",
        totalAmount: 1620.0,
        changeDate: amendedOn,
        changeTimestamp: `${amendedOn}T14:15:22.802Z`,
        changeReason: "Amended return, Customer Request",
        poaAdjustmentReason: "004",
      },
    ],
  };

  const codingOutStatus = {
    processingDate: `${addDays(today, -30)}T09:30:47Z`,
    nino: "ZZ123456A",
    taxYear: taxYearStarting(currentTaxYear),
    optOutIndicator: true,
  };

  const submittedOn = `${addDays(today, -40)}T09:37:17.000Z`;
  const relatedTaxYear = taxYearStarting(currentTaxYear - 1);
  const coded = (amount) => ({ amount, relatedTaxYear, submittedOn, source: "user", id: 1234567891 });
  const unmatched = (amount) => ({ amount, submittedOn, id: 1234567891 });
  const codingOutUnderpayments = {
    taxCodeComponents: {
      selfAssessmentUnderpayment: [coded(89.78)],
      payeUnderpayment: [coded(14.45)],
      debt: [coded(12.01)],
      inYearAdjustment: coded(75.99),
    },
    unmatchedCustomerSubmissions: {
      selfAssessmentUnderpayment: [unmatched(12.32)],
      payeUnderpayment: [unmatched(71.99)],
      debt: [unmatched(54.79)],
      inYearAdjustment: unmatched(56.74),
    },
  };

  const latePaymentPenalty1 = {
    principalChargeReference: "XM002610011594",
    penaltyCategory: "lpp1",
    penaltyStatus: "posted",
    penaltyAmountAccruing: 0,
    penaltyAmountPosted: firstPenalty,
    penaltyAmountPaid: 0,
    penaltyAmountOutstanding: firstPenalty,
    latePaymentPenalty1LowerRateCalculationAmount: OVERDUE_CHARGE,
    latePaymentPenalty1LowerRatePercentage: LATE_PAYMENT_PENALTY_RATE,
    latePaymentPenalty1HigherRateCalculationAmount: STILL_OWED,
    latePaymentPenalty1HigherRatePercentage: LATE_PAYMENT_PENALTY_RATE,
    latePaymentPenalty2Days: 31,
    latePaymentPenalty2Percentage: SECOND_LATE_PAYMENT_PENALTY_RATE,
    penaltyChargeCreationDate: addDays(overdueDue, 31),
    communicationsDate: addDays(overdueDue, 32),
    penaltyChargeReference: "XP298765432109",
    penaltyChargeDueDate: addDays(overdueDue, 61),
    appealInformation: [{ status: "appeal-rejected", level: "statutory-review", description: "Did not know the payment was due" }],
    principalChargeDocNumber: overdueChargeDetail.documentId,
    principalChargeBillingFrom: overdueYear.from,
    principalChargeBillingTo: overdueYear.to,
    principalChargeDueDate: overdueDue,
    principalChargeLatestClearing: paidOn,
  };

  const latePaymentPenalty2 = {
    principalChargeReference: "XM002610011594",
    penaltyCategory: "lpp2",
    penaltyStatus: "accruing",
    penaltyAmountAccruing: secondPenalty,
    penaltyAmountPosted: 0,
    penaltyAmountPaid: 0,
    penaltyAmountOutstanding: 0,
    latePaymentPenalty2Days: 31,
    latePaymentPenalty2Percentage: SECOND_LATE_PAYMENT_PENALTY_RATE,
    penaltyChargeReference: "XP298765432110",
    principalChargeDocNumber: overdueChargeDetail.documentId,
    principalChargeBillingFrom: overdueYear.from,
    principalChargeBillingTo: overdueYear.to,
    principalChargeDueDate: overdueDue,
    principalChargeLatestClearing: paidOn,
  };

  return {
    today,
    balanceAndTransactions,
    paymentsAndAllocations,
    chargeHistory,
    codingOutStatus,
    codingOutUnderpayments,
    latePaymentPenalty1,
    latePaymentPenalty2,
    firstPenalty,
    secondPenalty,
  };
}

/**
 * A late submission penalty for one late quarterly update: a point that counts for 24 months, or
 * at the threshold and after it a charge as well.
 */
function lateSubmissionPenalty(
  today,
  { back, penaltyNumber, penaltyOrder, penaltyCategory = "point", penaltyStatus = "active", charge = false },
) {
  const period = quarterlyPeriod(today, back);
  const returnReceiptDate = addDays(period.due, 6);
  const penaltyCreationDate = addDays(returnReceiptDate, 1);
  const penaltyExpiryDate = addMonths(penaltyCreationDate, 24);
  return {
    penaltyNumber,
    penaltyOrder,
    penaltyCategory,
    penaltyStatus,
    frequencyAdjustmentPointIndicator: false,
    penaltyCreationDate,
    penaltyExpiryDate,
    ...(penaltyStatus === "inactive" ? { expiryReason: "natural-expiry" } : {}),
    communicationsDate: addDays(penaltyCreationDate, 1),
    lateSubmissions: [
      {
        lateSubmissionId: String(100 + Number(penaltyOrder)),
        incomeSource: "Income Tax Liability",
        taxPeriod: period.code,
        taxReturnStatus: "fulfilled",
        taxPeriodStartDate: period.start,
        taxPeriodEndDate: period.end,
        taxPeriodDueDate: period.due,
        returnReceiptDate,
      },
    ],
    ...(charge
      ? {
          chargeReference: `XP00128639${penaltyNumber.slice(-4)}`,
          chargeAmount: LATE_SUBMISSION_CHARGE,
          chargeOutstandingAmount: LATE_SUBMISSION_CHARGE,
          chargeDueDate: addDays(penaltyCreationDate, 30),
        }
      : {}),
  };
}

const REGIME_THRESHOLD = 4;

function lateSubmissions(details, { inactive = 0 } = {}) {
  const active = details.filter((detail) => detail.penaltyStatus === "active").length;
  const charged = details.reduce((sum, detail) => sum + (detail.chargeAmount || 0), 0);
  return {
    lateSubmissionPenalty: {
      summary: {
        activePenaltyPoints: active,
        inactivePenaltyPoints: inactive,
        periodOfComplianceAchievement: addMonths(details.at(-1).penaltyCreationDate, 12),
        regimeThreshold: REGIME_THRESHOLD,
        penaltyChargeAmount: charged,
      },
      details,
    },
  };
}

function penaltyScenarios(account) {
  const { today, latePaymentPenalty1, latePaymentPenalty2, firstPenalty, secondPenalty } = account;
  const penalty = (options) => lateSubmissionPenalty(today, options);
  const expiredPoint = penalty({ back: 9, penaltyNumber: "12345678901234", penaltyOrder: "01", penaltyStatus: "inactive" });
  const activePoint = penalty({ back: 1, penaltyNumber: "34345678901256", penaltyOrder: "02" });
  const thresholdPoints = [
    penalty({ back: 4, penaltyNumber: "34345678901256", penaltyOrder: "01" }),
    penalty({ back: 3, penaltyNumber: "34345678901257", penaltyOrder: "02" }),
    penalty({ back: 2, penaltyNumber: "34345678901258", penaltyOrder: "03" }),
    penalty({ back: 1, penaltyNumber: "34345678901259", penaltyOrder: "04", penaltyCategory: "threshold", charge: true }),
  ];
  const principal = account.balanceAndTransactions.financialDetails[0].originalAmount;
  const totalisations = (lateSubmissionPenaltyTotalValue, posted, estimate) => ({
    lateSubmissionPenaltyTotalValue,
    penalisedPrincipalTotal: posted || estimate ? principal : 0,
    latePaymentPenaltyPostedTotal: posted,
    latePaymentPenaltyEstimateTotal: estimate,
  });
  const latePayment = (details) => ({ latePaymentPenalty: { details } });

  return {
    DEFAULT: {
      totalisations: totalisations(0, firstPenalty, 0),
      ...lateSubmissions([expiredPoint, activePoint], { inactive: 1 }),
      ...latePayment([latePaymentPenalty1]),
    },
    NO_PENALTIES: {},
    LATE_SUBMISSION: {
      totalisations: totalisations(0, 0, 0),
      ...lateSubmissions([activePoint]),
    },
    LATE_PAYMENT: {
      totalisations: totalisations(0, firstPenalty, 0),
      ...latePayment([latePaymentPenalty1]),
    },
    MULTIPLE_PENALTIES: {
      totalisations: totalisations(0, firstPenalty, 0),
      ...lateSubmissions([activePoint]),
      ...latePayment([latePaymentPenalty1]),
    },
    MULTIPLE_LATE_PAYMENT_PENALTIES: {
      totalisations: totalisations(0, firstPenalty, secondPenalty),
      ...latePayment([latePaymentPenalty1, latePaymentPenalty2]),
    },
    MULTIPLE_INACTIVE_LATE_SUBMISSION_PENALTIES: {
      totalisations: totalisations(0, 0, 0),
      ...lateSubmissions(
        [
          penalty({ back: 10, penaltyNumber: "12345678901234", penaltyOrder: "01", penaltyStatus: "inactive" }),
          penalty({ back: 9, penaltyNumber: "12345678901235", penaltyOrder: "02", penaltyStatus: "inactive" }),
        ],
        { inactive: 2 },
      ),
    },
    THRESHOLD_LATE_SUBMISSION_PENALTIES: {
      totalisations: totalisations(LATE_SUBMISSION_CHARGE, 0, 0),
      ...lateSubmissions(thresholdPoints),
    },
    CHARGE_LATE_SUBMISSION_PENALTIES: {
      totalisations: totalisations(LATE_SUBMISSION_CHARGE * 2, 0, 0),
      ...lateSubmissions([
        penalty({ back: 5, penaltyNumber: "34345678901256", penaltyOrder: "01" }),
        penalty({ back: 4, penaltyNumber: "34345678901257", penaltyOrder: "02" }),
        penalty({ back: 3, penaltyNumber: "34345678901258", penaltyOrder: "03" }),
        penalty({ back: 2, penaltyNumber: "34345678901259", penaltyOrder: "04", penaltyCategory: "threshold", charge: true }),
        penalty({ back: 1, penaltyNumber: "34345678901260", penaltyOrder: "05", penaltyCategory: "charge", charge: true }),
      ]),
    },
  };
}

// HMRC gives one coding-out example, whose entries all have source "user"; the other sources
// differ from it only in each entry's source value.
function withSource(codingOutUnderpayments, source) {
  const components = codingOutUnderpayments.taxCodeComponents;
  const entries = (list) => list.map((entry) => ({ ...entry, source }));
  return {
    ...codingOutUnderpayments,
    taxCodeComponents: {
      selfAssessmentUnderpayment: entries(components.selfAssessmentUnderpayment),
      payeUnderpayment: entries(components.payeUnderpayment),
      debt: entries(components.debt),
      inYearAdjustment: { ...components.inYearAdjustment, source },
    },
  };
}

export const CODING_OUT_SOURCES = ["latest", "hmrcHeld", "user"];

function ok(body) {
  return { status: 200, body };
}

/**
 * Resolve a Gov-Test-Scenario header against a table of named responses. No header answers the
 * default; a name outside the table is HMRC's RULE_INCORRECT_GOV_TEST_SCENARIO.
 * @param {string|undefined} scenario - Gov-Test-Scenario header value
 * @param {{status: number, body: object}} defaultResponse
 * @param {Record<string, {status: number, body: object}>} table
 * @returns {{status: number, body: object}}
 */
function resolve(scenario, defaultResponse, table) {
  if (!scenario) return defaultResponse;
  const name = scenario.toUpperCase();
  if (name === "CLIENT_OR_AGENT_NOT_AUTHORISED") return CLIENT_OR_AGENT_NOT_AUTHORISED;
  return table[name] || RULE_INCORRECT_GOV_TEST_SCENARIO;
}

const notFoundOnly = { NOT_FOUND };

/** @returns {{status: number, body: object}} */
export function getBalanceAndTransactionsForScenario(scenario, today = new Date()) {
  return resolve(scenario, ok(accountOn(today).balanceAndTransactions), notFoundOnly);
}

/** @returns {{status: number, body: object}} */
export function getPaymentsAndAllocationsForScenario(scenario, today = new Date()) {
  return resolve(scenario, ok(accountOn(today).paymentsAndAllocations), notFoundOnly);
}

/** @returns {{status: number, body: object}} */
export function getChargeHistoryForScenario(scenario, today = new Date()) {
  return resolve(scenario, ok(accountOn(today).chargeHistory), notFoundOnly);
}

/**
 * The STATEFUL scenario answers the source asked for, except that HMRC-held values are not
 * available in the sandbox, so source=hmrcHeld answers 404.
 * @param {string|undefined} scenario - Gov-Test-Scenario header value
 * @param {string|undefined} source - the source query: latest, hmrcHeld or user; latest when absent
 * @param {Date} [today]
 * @returns {{status: number, body: object}}
 */
export function getCodingOutAmountsForScenario(scenario, source, today = new Date()) {
  const { codingOutUnderpayments } = accountOn(today);
  const chosen = source || "latest";
  const requested = ok(chosen === "user" ? codingOutUnderpayments : withSource(codingOutUnderpayments, chosen));
  return resolve(scenario, requested, {
    NOT_FOUND,
    STATEFUL: source === "hmrcHeld" ? NOT_FOUND : requested,
  });
}

/** @returns {{status: number, body: object}} */
export function getCodingOutStatusForScenario(scenario, today = new Date()) {
  const { codingOutStatus } = accountOn(today);
  return resolve(scenario, ok(codingOutStatus), {
    STATEFUL: ok(codingOutStatus),
    BUSINESS_PARTNER_NOT_EXIST,
    ITSA_CONTRACT_OBJECT_NOT_EXIST,
  });
}

/** @returns {{status: number, body: object}} */
export function getPenaltiesForScenario(scenario, today = new Date()) {
  const { DEFAULT, ...named } = penaltyScenarios(accountOn(today));
  const table = Object.fromEntries(Object.entries(named).map(([name, body]) => [name, ok(body)]));
  return resolve(scenario, ok(DEFAULT), table);
}
