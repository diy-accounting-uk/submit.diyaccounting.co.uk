// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/itsa-accounts.js
// Gov-Test-Scenario handlers for the Self Assessment Accounts (MTD) 4.0 read endpoints.
// The default bodies are HMRC's own examples from the Self Assessment Accounts (MTD) 4.0 openapi.yaml.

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

const balanceAndTransactions = {
  balanceDetails: {
    payableAmount: -99999999999.99,
    payableDueDate: "1920-02-29",
    pendingChargeDueAmount: -99999999999.99,
    pendingChargeDueDate: "1920-02-29",
    overdueAmount: -99999999999.99,
    bcdBalancePerYear: [
      {
        taxYear: "2022-23",
        bcdAmount: 1300.12,
      },
      {
        taxYear: "2020-21",
        bcdAmount: 1600.12,
      },
    ],
    earliestPaymentDateOverdue: "1920-02-29",
    totalBalance: -99999999999.99,
    amountCodedOut: 3456.67,
    totalBcdBalance: 2600.24,
    totalFormalInformalStandovers: 5009.99,
    unallocatedCredit: 3456.67,
    allocatedCredit: 2345.67,
    totalCredit: 4567.67,
    firstPendingAmountRequested: 1234.67,
    secondPendingAmountRequested: 3100.67,
    availableCredit: 1212.67,
  },
  codingDetails: [
    {
      returnTaxYear: "2020-21",
      totalLiabilityAmount: 5009.99,
      codingTaxYear: "2020-21",
      coded: {
        charge: 5009.99,
        initiationDate: "2021-04-05",
      },
    },
  ],
  documentDetails: [
    {
      taxYear: "2020-21",
      documentId: "1455",
      formBundleNumber: "88888888",
      creditReason: "Voluntary Payment",
      documentDate: "2018-04-05",
      documentText: "ITSA- Bal Charge",
      documentDueDate: "2021-04-05",
      documentDescription: "ITSA- POA 1",
      chargeClassification: "enquiry-amendment",
      originalAmount: 5009.99,
      outstandingAmount: 5009.99,
      lastClearing: {
        lastClearingDate: "2018-04-05",
        lastClearingReason: "Incoming Payment",
        lastClearedAmount: 5009.99,
      },
      isChargeEstimate: true,
      isCodedOut: true,
      paymentLot: "AB1023456789",
      paymentLotItem: "000001",
      effectiveDateOfPayment: "2021-04-05",
      latePaymentInterest: {
        latePaymentInterestId: "1234567890123456",
        accruingInterestAmount: 5009.99,
        interestRate: 5.99,
        interestStartDate: "2020-04-01",
        interestEndDate: "2020-04-05",
        interestAmount: 5009.99,
        interestDunningLockAmount: 5009.99,
        interestOutstandingAmount: 5009.99,
      },
      totalStandoverAmount: 5009.99,
      collectableAmount: 5009.99,
      amountCodedOut: 5009.99,
      reducedCharge: {
        chargeType: "AA",
        documentNumber: "1234567890123456",
        amendmentDate: "2018-04-05",
        taxYear: "2017-18",
      },
      poaRelevantAmount: 8999.98,
    },
  ],
  financialDetails: [
    {
      taxYear: "2016-17",
      chargeDetail: {
        documentId: "123456789012",
        documentType: "1234",
        documentTypeDescription: "Income Tax Estimate",
        chargeType: "5678",
        chargeTypeDescription: "Income Tax Estimate - ITSA",
      },
      taxPeriodFrom: "2018-08-13",
      taxPeriodTo: "2018-08-14",
      contractAccount: "X",
      documentNumber: "104000087245",
      documentNumberItem: "XM00",
      chargeReference: "XM002610011594",
      originalAmount: 10000,
      outstandingAmount: 10000,
      clearedAmount: 10000,
      accruedInterest: 10000,
      items: [
        {
          itemId: "001",
          dueDate: "2018-08-13",
          amount: 10000,
          clearingDate: "2018-08-13",
          clearingReason: "Outgoing Payment",
          outgoingPaymentMethod: "Payable Order Repayment",
          locks: {
            isChargeOnHold: true,
            isEstimatedChargeOnHold: true,
            isInterestAccrualOnHold: true,
            isInterestChargeOnHold: true,
            dunningLock: "currently suspended on appeal",
          },
          isReturn: true,
          paymentReference: "Ab12453535",
          paymentAmount: 10000,
          paymentMethod: "Payment",
          paymentLot: "81203010024",
          paymentLotItem: "000001",
          clearingSAPDocument: "3350000253",
          isChargeEstimate: true,
          codedOutStatus: "initiated",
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
      paymentAmount: 12345678912.02,
      paymentMethod: "A",
      transactionDate: "2010-02-27",
      allocations: [
        {
          chargeReference: "XM002610011594",
          periodKey: "16RL",
          periodKeyDescription: "2016/17 month 12 RTI",
          startDate: "2010-03-27",
          endDate: "2010-06-27",
          dueDate: "2010-07-27",
          chargeDetail: {
            documentId: "1040000872",
            documentType: "1234",
            documentTypeDescription: "Income Tax Estimate",
            chargeType: "5678",
            chargeTypeDescription: "Income Tax Estimate - ITSA",
          },
          amount: 12345678912.02,
          clearedAmount: 345678912.02,
          contractAccount: "ABC",
        },
        {
          chargeReference: "XM002610011560",
          periodKey: "16RR",
          periodKeyDescription: "2016/17 month 10 RTI",
          startDate: "2010-04-21",
          endDate: "2010-09-20",
          dueDate: "2010-11-29",
          chargeDetail: {
            documentId: "1040000872",
            documentType: "1234",
            documentTypeDescription: "Income Tax Estimate",
            chargeType: "5678",
            chargeTypeDescription: "Income Tax Estimate - ITSA",
          },
          amount: 12345678999.92,
          clearedAmount: 345678992.92,
          contractAccount: "ABS",
        },
      ],
    },
  ],
};

const chargeHistory = {
  chargeHistoryDetails: [
    {
      taxYear: "2022-23",
      transactionId: "X123456790A",
      transactionDate: "2018-04-05",
      description: "POA1, Balancing charge",
      chargeClassification: "enquiry-amendment",
      totalAmount: 600,
      changeDate: "2018-04-05",
      changeTimestamp: "2018-04-05T14:15:22.802Z",
      changeReason: "Amended return, Customer Request",
      poaAdjustmentReason: "004",
    },
  ],
};

const codingOutStatus = {
  processingDate: "2020-12-17T09:30:47Z",
  nino: "ZZ123456A",
  taxYear: "2020-21",
  optOutIndicator: true,
};

const codingOutUnderpayments = {
  taxCodeComponents: {
    selfAssessmentUnderpayment: [
      {
        amount: 89.78,
        relatedTaxYear: "2021-22",
        submittedOn: "2021-07-06T09:37:17.000Z",
        source: "user",
        id: 1234567891,
      },
    ],
    payeUnderpayment: [
      {
        amount: 14.45,
        relatedTaxYear: "2021-22",
        submittedOn: "2021-07-06T09:37:17.000Z",
        source: "user",
        id: 1234567891,
      },
    ],
    debt: [
      {
        amount: 12.01,
        relatedTaxYear: "2021-22",
        submittedOn: "2021-07-06T09:37:17.000Z",
        source: "user",
        id: 1234567891,
      },
    ],
    inYearAdjustment: {
      amount: 75.99,
      relatedTaxYear: "2021-22",
      submittedOn: "2021-07-06T09:37:17.000Z",
      source: "user",
      id: 1234567891,
    },
  },
  unmatchedCustomerSubmissions: {
    selfAssessmentUnderpayment: [
      {
        amount: 12.32,
        submittedOn: "2021-07-06T09:37:17.000Z",
        id: 1234567891,
      },
    ],
    payeUnderpayment: [
      {
        amount: 71.99,
        submittedOn: "2021-07-06T09:37:17.000Z",
        id: 1234567891,
      },
    ],
    debt: [
      {
        amount: 54.79,
        submittedOn: "2021-07-06T09:37:17.000Z",
        id: 1234567891,
      },
    ],
    inYearAdjustment: {
      amount: 56.74,
      submittedOn: "2021-07-06T09:37:17.000Z",
      id: 1234567891,
    },
  },
};

const penaltiesDefault = {
  totalisations: {
    lateSubmissionPenaltyTotalValue: 0,
    penalisedPrincipalTotal: 7014.02,
    latePaymentPenaltyPostedTotal: 805.21,
    latePaymentPenaltyEstimateTotal: 4762.36,
  },
  lateSubmissionPenalty: {
    summary: {
      activePenaltyPoints: 1,
      inactivePenaltyPoints: 1,
      periodOfComplianceAchievement: "2025-11-30",
      regimeThreshold: 4,
      penaltyChargeAmount: 0,
    },
    details: [
      {
        penaltyNumber: "12345678901234",
        penaltyStatus: "inactive",
        frequencyAdjustmentPointIndicator: true,
        penaltyCreationDate: "2022-11-14",
        penaltyExpiryDate: "2024-11-14",
        expiryReason: "submission-frequency-change",
        communicationsDate: "2022-11-15",
        lateSubmissions: [
          {
            lateSubmissionId: "104",
            incomeSource: "Income Tax Liability",
            taxPeriod: "22C3",
            taxReturnStatus: "fulfilled",
            taxPeriodStartDate: "2022-07-01",
            taxPeriodEndDate: "2022-09-30",
            taxPeriodDueDate: "2022-11-07",
            returnReceiptDate: "2022-11-13",
          },
        ],
        appealInformation: [
          {
            status: "appeal-upheld",
            level: "tribunal",
            description: "Reason to appeal",
          },
        ],
        chargeReference: "XP001286394838",
        chargeAmount: 543.29,
        chargeOutstandingAmount: 123.26,
        chargeDueDate: "2024-12-04",
      },
      {
        penaltyNumber: "34345678901256",
        penaltyOrder: "01",
        penaltyCategory: "point",
        penaltyStatus: "active",
        frequencyAdjustmentPointIndicator: true,
        penaltyCreationDate: "2024-11-14",
        penaltyExpiryDate: "2026-11-14",
        expiryReason: "submission-frequency-change",
        communicationsDate: "2024-11-15",
        lateSubmissions: [
          {
            lateSubmissionId: "105",
            incomeSource: "Income Tax Liability",
            taxPeriod: "24C3",
            taxReturnStatus: "fulfilled",
            taxPeriodStartDate: "2024-07-01",
            taxPeriodEndDate: "2024-09-30",
            taxPeriodDueDate: "2024-11-07",
            returnReceiptDate: "2024-11-13",
          },
        ],
        appealInformation: [
          {
            status: "appeal-upheld",
            level: "tribunal",
            description: "Reason to appeal",
          },
        ],
      },
    ],
  },
  latePaymentPenalty: {
    details: [
      {
        principalChargeReference: "XV123451234512",
        penaltyCategory: "lpp1",
        penaltyStatus: "accruing",
        penaltyAmountAccruing: 4018,
        penaltyAmountPosted: 1045.1,
        penaltyAmountPaid: 4507.2,
        penaltyAmountOutstanding: 7014.84,
        latePaymentPenalty1LowerRateCalculationAmount: 463.15,
        latePaymentPenalty1LowerRatePercentage: 2,
        latePaymentPenalty1HigherRateCalculationAmount: 0,
        latePaymentPenalty1HigherRatePercentage: 2,
        latePaymentPenalty2Days: 31,
        latePaymentPenalty2Percentage: 4,
        penaltyChargeCreationDate: "2024-12-08",
        communicationsDate: "2024-12-09",
        penaltyChargeReference: "XP298765432109",
        penaltyChargeDueDate: "2025-01-08",
        appealInformation: [
          {
            status: "cannot-be-appealed",
            level: "statutory-review",
            description: "Reason to appeal",
          },
        ],
        principalChargeDocNumber: "123456789012",
        principalChargeBillingFrom: "2024-07-01",
        principalChargeBillingTo: "2024-09-30",
        principalChargeDueDate: "2024-11-07",
        principalChargeLatestClearing: "2025-02-15",
        timeToPay: [
          {
            startDate: "2024-12-15",
            endDate: "2025-06-15",
          },
        ],
      },
    ],
  },
};

const penaltiesNone = {};

// The penalty scenarios below are assembled from the entries of HMRC's penalties example.
const [inactiveChargePenalty, activePointPenalty] = penaltiesDefault.lateSubmissionPenalty.details;
const [latePaymentPenaltyDetail] = penaltiesDefault.latePaymentPenalty.details;
const { totalisations, lateSubmissionPenalty } = penaltiesDefault;
const noPaymentTotals = { latePaymentPenaltyPostedTotal: 0, latePaymentPenaltyEstimateTotal: 0 };

function lateSubmissions(details, summary) {
  return { lateSubmissionPenalty: { summary: { ...lateSubmissionPenalty.summary, ...summary }, details } };
}

function numbered(entry, number, overrides) {
  return { ...entry, penaltyNumber: number, ...overrides };
}

const penaltyScenarios = {
  NO_PENALTIES: penaltiesNone,
  LATE_SUBMISSION: {
    totalisations: { ...totalisations, ...noPaymentTotals, penalisedPrincipalTotal: 0 },
    ...lateSubmissions([activePointPenalty], { activePenaltyPoints: 1, inactivePenaltyPoints: 0 }),
  },
  LATE_PAYMENT: {
    totalisations,
    latePaymentPenalty: { details: [latePaymentPenaltyDetail] },
  },
  MULTIPLE_PENALTIES: {
    totalisations,
    ...lateSubmissions([activePointPenalty], { activePenaltyPoints: 1, inactivePenaltyPoints: 0 }),
    latePaymentPenalty: { details: [latePaymentPenaltyDetail] },
  },
  MULTIPLE_LATE_PAYMENT_PENALTIES: {
    totalisations: { ...totalisations, lateSubmissionPenaltyTotalValue: 0 },
    latePaymentPenalty: {
      details: [
        latePaymentPenaltyDetail,
        {
          ...latePaymentPenaltyDetail,
          principalChargeReference: "XV123451234513",
          penaltyCategory: "lpp2",
          penaltyChargeReference: "XP298765432110",
        },
      ],
    },
  },
  MULTIPLE_INACTIVE_LATE_SUBMISSION_PENALTIES: {
    totalisations: { ...totalisations, ...noPaymentTotals, penalisedPrincipalTotal: 0 },
    ...lateSubmissions(
      [
        numbered(activePointPenalty, "12345678901234", { penaltyStatus: "inactive", expiryReason: "natural-expiry" }),
        numbered(activePointPenalty, "12345678901235", { penaltyStatus: "inactive", expiryReason: "natural-expiry", penaltyOrder: "02" }),
      ],
      { activePenaltyPoints: 0, inactivePenaltyPoints: 2 },
    ),
  },
  THRESHOLD_LATE_SUBMISSION_PENALTIES: {
    totalisations: { ...totalisations, ...noPaymentTotals },
    ...lateSubmissions(
      [
        numbered(activePointPenalty, "34345678901256"),
        numbered(activePointPenalty, "34345678901257", { penaltyOrder: "02" }),
        numbered(activePointPenalty, "34345678901258", { penaltyOrder: "03" }),
        numbered(activePointPenalty, "34345678901259", { penaltyOrder: "04", penaltyCategory: "threshold" }),
      ],
      { activePenaltyPoints: 4, inactivePenaltyPoints: 0, penaltyChargeAmount: 200 },
    ),
  },
  CHARGE_LATE_SUBMISSION_PENALTIES: {
    totalisations: { ...totalisations, ...noPaymentTotals },
    ...lateSubmissions(
      [
        numbered(activePointPenalty, "34345678901256"),
        numbered(activePointPenalty, "34345678901257", { penaltyOrder: "02" }),
        numbered(activePointPenalty, "34345678901258", { penaltyOrder: "03" }),
        numbered(activePointPenalty, "34345678901259", { penaltyOrder: "04", penaltyCategory: "threshold" }),
        { ...inactiveChargePenalty, penaltyOrder: "05", penaltyCategory: "charge", penaltyStatus: "active" },
      ],
      { activePenaltyPoints: 5, inactivePenaltyPoints: 0, penaltyChargeAmount: 400 },
    ),
  },
};

// HMRC gives one coding-out example, whose entries all have source "user"; the other sources
// differ from it only in each entry's source value.
function withSource(source) {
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

const codingOutAmounts = {
  latest: withSource("latest"),
  hmrcHeld: withSource("hmrcHeld"),
  user: codingOutUnderpayments,
};

export const CODING_OUT_SOURCES = Object.keys(codingOutAmounts);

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
export function getBalanceAndTransactionsForScenario(scenario) {
  return resolve(scenario, ok(balanceAndTransactions), notFoundOnly);
}

/** @returns {{status: number, body: object}} */
export function getPaymentsAndAllocationsForScenario(scenario) {
  return resolve(scenario, ok(paymentsAndAllocations), notFoundOnly);
}

/** @returns {{status: number, body: object}} */
export function getChargeHistoryForScenario(scenario) {
  return resolve(scenario, ok(chargeHistory), notFoundOnly);
}

/**
 * The STATEFUL scenario answers the source asked for, except that HMRC-held values are not
 * available in the sandbox, so source=hmrcHeld answers 404.
 * @param {string|undefined} scenario - Gov-Test-Scenario header value
 * @param {string|undefined} source - the source query: latest, hmrcHeld or user; latest when absent
 * @returns {{status: number, body: object}}
 */
export function getCodingOutAmountsForScenario(scenario, source) {
  const requested = ok(codingOutAmounts[source || "latest"]);
  return resolve(scenario, requested, {
    NOT_FOUND,
    STATEFUL: source === "hmrcHeld" ? NOT_FOUND : requested,
  });
}

/** @returns {{status: number, body: object}} */
export function getCodingOutStatusForScenario(scenario) {
  return resolve(scenario, ok(codingOutStatus), {
    STATEFUL: ok(codingOutStatus),
    BUSINESS_PARTNER_NOT_EXIST,
    ITSA_CONTRACT_OBJECT_NOT_EXIST,
  });
}

/** @returns {{status: number, body: object}} */
export function getPenaltiesForScenario(scenario) {
  const table = Object.fromEntries(Object.entries(penaltyScenarios).map(([name, body]) => [name, ok(body)]));
  return resolve(scenario, ok(penaltiesDefault), table);
}
