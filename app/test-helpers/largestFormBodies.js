// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-helpers/largestFormBodies.js
// The largest body a person can honestly send from each form, keyed "METHOD path". A list with a limit of its own is
// filled to that limit; a list without one holds LONG_LIST rows, and a text without one holds LONG_TEXT characters.

import {
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_CLASS_FIELDS,
  INTANGIBLE_ASSET_FIELDS,
  SMALL_COMPANY_BALANCE_SHEET_LINES,
  SMALL_COMPANY_OPTIONAL_BALANCE_SHEET_LINES,
  SMALL_COMPANY_POLICY_FIELDS,
} from "../services/smallCompanyAccountsIxbrl.js";

const LONG_LIST = 40;
const LONG_TEXT = 500;
const MONEY = 99999999999.99;
const POUNDS = 999999999;
const DATE = "2026-03-31";
const UUID = "8e8b8450-dc1b-4360-8109-7067337b42cb";

const text = (length) => "The company's own words. ".repeat(Math.ceil(length / 25)).slice(0, length);
const rows = (count, build) => Array.from({ length: count }, (_, index) => build(index));
const each = (fields, value) => Object.fromEntries(fields.map((field) => [field, value]));

const ADDRESS = {
  premise: "Unit 12, The Old Maltings Business Centre",
  street: "Great Northern Industrial Estate Road",
  thoroughfare: "Lower Bramwell Tennant Crossing",
  postTown: "Newcastle upon Tyne",
  county: "Northumberland and Tyneside",
  country: "United Kingdom",
  postcode: "NE99 9ZZ",
};
const PERSON = {
  title: "Professor",
  forename: "Bartholomew-Alexander",
  otherForenames: "Montgomery Fitzgerald",
  surname: "Featherstonehaugh-Smythe",
};
const COMPANY = { companyNumber: "00000007", companyName: `${text(152)} LIMITED`, companyAuthCode: "ABCD1234", dateSigned: DATE };
const PRESENTER = { ownPresenter: { id: "9".repeat(32), code: "9".repeat(32) } };
const FORM = { ...COMPANY, ...PRESENTER };

const ITSA = { nino: "AB123456C", businessId: "XAIS12345678901", taxYear: "2026-27", runFraudPreventionHeaderValidation: false };
const PERIOD = { ...ITSA, fromDate: "2026-04-06", toDate: "2027-04-05" };
const BUILDING_CLAIM = {
  amount: MONEY,
  firstYear: { qualifyingDate: DATE, qualifyingAmountExpenditure: MONEY },
  building: { name: text(90), number: "Unit 12", postcode: "NE99 9ZZ" },
};
const TRADE_EXPENSES = [
  "costOfGoods",
  "paymentsToSubcontractors",
  "wagesAndStaffCosts",
  "carVanTravelExpenses",
  "premisesRunningCosts",
  "maintenanceCosts",
  "adminCosts",
  "businessEntertainmentCosts",
  "advertisingCosts",
  "interestOnBankOtherLoans",
  "financeCharges",
  "irrecoverableDebts",
  "professionalFees",
  "depreciation",
  "otherExpenses",
];
const PROPERTY_EXPENSES = [
  "premisesRunningCosts",
  "repairsAndMaintenance",
  "financialCosts",
  "professionalFees",
  "costOfServices",
  "travelCosts",
  "other",
  "residentialFinancialCost",
  "broughtFwdResidentialFinancialCost",
];
const ALLOWANCES = [
  "annualInvestmentAllowance",
  "capitalAllowanceMainPool",
  "capitalAllowanceSpecialRatePool",
  "zeroEmissionsGoodsVehicleAllowance",
  "businessPremisesRenovationAllowance",
  "enhancedCapitalAllowance",
  "allowanceOnSales",
  "capitalAllowanceSingleAssetPool",
  "electricChargePointAllowance",
  "zeroEmissionsCarAllowance",
  "costOfReplacingDomesticGoods",
  "otherCapitalAllowance",
];
const TRADE_ADJUSTMENTS = [
  "includedNonTaxableProfits",
  "basisAdjustment",
  "overlapReliefUsed",
  "accountingAdjustment",
  "averagingAdjustment",
  "outstandingBusinessIncome",
  "balancingChargeBpra",
  "balancingChargeOther",
  "goodsAndServicesOwnUse",
  "transitionProfitAmount",
  "transitionProfitAccelerationAmount",
];
const PROPERTY_INCOME = ["premiumsOfLeaseGrant", "otherPropertyIncome", "foreignTaxPaidOrDeducted", "specialWithholdingTaxOrUkTaxPaid"];
const foreignProperty = (build) => rows(LONG_LIST, (index) => ({ propertyId: `${UUID.slice(0, -2)}${10 + index}`, ...build }));
const foreignPeriod = {
  ...PERIOD,
  foreignProperty: foreignProperty({
    income: { rentIncome: { rentAmount: MONEY }, foreignTaxCreditRelief: true, ...each(PROPERTY_INCOME, MONEY) },
    expenses: each(PROPERTY_EXPENSES, MONEY),
  }),
};
const ukPropertyPeriod = {
  ...PERIOD,
  ...each(["ukFhlProperty", "ukNonFhlProperty"], {
    income: {
      ...each(["periodAmount", "taxDeducted", "premiumsOfLeaseGrant", "reversePremiums", "otherIncome"], MONEY),
      rentARoom: { rentsReceived: MONEY },
    },
    expenses: { ...each(PROPERTY_EXPENSES, MONEY), rentARoom: { amountClaimed: MONEY } },
  }),
};
const selfEmploymentPeriod = {
  ...PERIOD,
  ...each(["turnover", "other", "taxTakenOffTradingIncome"], MONEY),
  expenses: each(TRADE_EXPENSES, MONEY),
  disallowableExpenses: each(
    TRADE_EXPENSES.map((field) => `${field}Disallowable`),
    MONEY,
  ),
};
const cis = {
  ...ITSA,
  submissionId: UUID,
  contractorName: text(105),
  employerRef: "123/AB56797",
  periodData: rows(12, () => ({
    ...each(["deductionAmount", "costOfMaterials", "grossAmountPaid"], MONEY),
    deductionFromDate: DATE,
    deductionToDate: DATE,
  })),
};

const confirmationStatement = {
  ...FORM,
  codesEntryId: UUID,
  reviewDate: DATE,
  lawfulPurposeStatementAccepted: true,
  stateConfirmationAccepted: true,
  sicCodes: ["62012", "62020", "62030", "62090"],
  registeredEmailAddress: `${"a".repeat(242)}@example.com`,
  directors: rows(5, () => ({ ...PERSON, dob: "1970-01-31", personalCode: "ABCDEFGHJK1", nameMismatchReason: text(100) })),
  officers: rows(5, () => ({
    identityVerificationDetails: { appointmentVerificationStartOn: DATE, appointmentVerificationStatementDueOn: DATE },
  })),
  statementOfCapital: {
    totalAmountUnpaid: MONEY,
    totalNumberOfIssuedShares: POUNDS,
    shareCurrency: "GBP",
    totalAggregateNominalValue: MONEY,
    shares: rows(4, () => ({
      shareClass: "Ordinary A",
      prescribedParticulars: text(4000),
      numShares: POUNDS,
      aggregateNominalValue: MONEY,
    })),
  },
  shareholdings: rows(LONG_LIST, () => ({
    shareClass: "Ordinary A",
    numberHeld: POUNDS,
    transfers: rows(4, () => ({ dateOfTransfer: DATE, numberSharesTransferred: POUNDS })),
    shareholders: rows(2, () => ({ surname: PERSON.surname, forename: PERSON.forename, address: ADDRESS })),
  })),
};

const smallBalanceSheet = each([...SMALL_COMPANY_BALANCE_SHEET_LINES, ...SMALL_COMPANY_OPTIONAL_BALANCE_SHEET_LINES], POUNDS);
const smallProfitAndLoss = each(
  [
    "turnover",
    "costOfSales",
    "grossProfit",
    "distributionCosts",
    "administrativeExpenses",
    "otherOperatingIncome",
    "operatingProfit",
    "interestReceivable",
    "interestPayable",
    "profitBeforeTax",
    "tax",
    "profit",
  ],
  POUNDS,
);
const DIRECTORS = rows(4, (index) => `${PERSON.forename} ${PERSON.surname} ${index + 1}`);
const accounts = {
  ...FORM,
  registeredOffice: {
    addressLine1: ADDRESS.premise,
    addressLine2: ADDRESS.street,
    cityOrTown: ADDRESS.postTown,
    countyRegion: ADDRESS.county,
    postalCode: ADDRESS.postcode,
  },
  accountantsReport: { name: text(100), address: text(200), date: DATE, text: text(LONG_TEXT) },
  periodStart: "2025-04-01",
  periodEnd: DATE,
  dateApproved: DATE,
  averageEmployees: 49,
  priorAverageEmployees: 49,
  director: { name: DIRECTORS[0] },
  statementsAccepted: each(["section477Exemption", "membersNotRequiredAudit", "directorsResponsibilities", "smallCompaniesRegime"], true),
  revision: { type: "replacement", originalDateApproved: DATE, reasons: text(LONG_TEXT) },
  smallCompany: {
    principalActivity: text(LONG_TEXT),
    accountingPolicies: text(LONG_TEXT),
    policies: Object.fromEntries(SMALL_COMPANY_POLICY_FIELDS.map(({ field }) => [field, text(LONG_TEXT)])),
    directors: DIRECTORS,
    balanceSheet: { currentYear: smallBalanceSheet, priorYear: smallBalanceSheet },
    profitAndLoss: { currentYear: smallProfitAndLoss, priorYear: smallProfitAndLoss },
    fixedAssetNote: each(FIXED_ASSET_CLASSES, each(FIXED_ASSET_CLASS_FIELDS, POUNDS)),
    intangibleAssetNote: each(INTANGIBLE_ASSET_FIELDS, POUNDS),
    directorsAdvances: DIRECTORS.map((name) => ({
      name,
      ...each(["balanceAtStart", "advanced", "repaid", "balanceAtEnd", "writtenOff", "waived"], POUNDS),
      terms: text(4000),
    })),
    directorsGuarantees: rows(10, () => ({ name: DIRECTORS[0], maximumLiability: POUNDS, amountPaid: POUNDS, terms: text(LONG_TEXT) })),
    relatedPartyTransactions: rows(5, () => ({ relationship: text(100), description: text(LONG_TEXT), amount: POUNDS })),
    eventsAfterPeriod: text(LONG_TEXT),
    commitments: rows(3, () => ({ description: text(LONG_TEXT), amount: POUNDS })),
  },
};

const officer = {
  ...FORM,
  ...PERSON,
  dateOfBirth: "1970-01-31",
  personalCode: "ABCDEFGHJK1",
  appointmentDate: DATE,
  nationality: "British",
  occupation: text(100),
  countryOfResidence: "United Kingdom",
  formerNames: rows(4, () => PERSON),
  serviceAddress: ADDRESS,
  residentialAddress: ADDRESS,
  corporateName: text(160),
  identification: each(["legalForm", "lawGoverned", "placeRegistered", "registrationNumber", "countryOrState"], text(160)),
};
const psc = {
  ...officer,
  pscKind: "corporate-entity-person-with-significant-control",
  newName: PERSON,
  address: ADDRESS,
  naturesOfControl: rows(12, () => "significant-influence-or-control-as-trust-limited-liability-partnership"),
  confirmationDate: DATE,
  dateOfChange: DATE,
  existing: { ...PERSON, address: ADDRESS },
};
const recordLocations = {
  ...FORM,
  sailAddress: ADDRESS,
  records: rows(12, () => "register-of-secretaries-residential-addresses"),
  destination: "SAIL",
};

const dueListRows = {
  businessId: UUID,
  rows: rows(60, () => ({
    type: "income-tax-quarterly-update",
    kind: "filing",
    periodStart: DATE,
    periodEnd: DATE,
    dueDate: DATE,
    amount: MONEY,
    source: "hmrc",
  })),
};

export const LARGEST_FORM_BODIES = {
  "POST /api/v1/companies-house/accounts": accounts,
  "POST /api/v1/companies-house/accounts/render": accounts,
  "POST /api/v1/companies-house/confirmation-statement": confirmationStatement,
  "POST /api/v1/companies-house/confirmation-statement/render": confirmationStatement,
  "POST /api/v1/companies-house/allotment-of-shares": {
    ...FORM,
    startDate: DATE,
    endDate: DATE,
    allotments: rows(50, () => ({
      shareClass: "O".repeat(50),
      currency: "GBP",
      numShares: "999999999999999.999999",
      amountPaidPerShare: "999999999999999.999999",
      amountUnpaidPerShare: "999999999999999.999999",
      nominalValue: "99999999",
      consideration: text(2000),
    })),
    statementOfCapital: ["GBP", "EUR", "USD"].map((currency) => ({
      currency,
      totalAmountUnpaid: "999999999999999.999999",
      shares: rows(50, () => ({
        shareClass: "O".repeat(50),
        prescribedParticulars: text(4000),
        numShares: "999999999999999.999999",
        aggregateNominalValue: "999999999999999.999999",
      })),
    })),
    capitalDifferenceConfirmed: true,
  },
  "POST /api/v1/companies-house/change-of-name": {
    ...FORM,
    method: "resolution",
    proposedName: text(160),
    meetingDate: DATE,
    sameDay: false,
    noticeGiven: true,
    supportingDocument: { kind: "sensitive-words", contentBase64: "A".repeat(4_000_000) },
  },
  "POST /api/v1/companies-house/accounting-reference-date": {
    ...FORM,
    currentPeriodEnd: DATE,
    newPeriodEnd: DATE,
    fiveYearExtensionReason: "secretary-of-state-approval",
    extensionAuthorisedCode: "ABCD",
  },
  "POST /api/v1/companies-house/officer-appointment": officer,
  "POST /api/v1/companies-house/officer-change": { ...officer, existing: { ...PERSON, dateOfBirth: "1970-01-31" }, dateOfChange: DATE },
  "POST /api/v1/companies-house/officer-resignation": officer,
  "POST /api/v1/companies-house/psc-cessation": psc,
  "POST /api/v1/companies-house/psc-change-details": psc,
  "POST /api/v1/companies-house/psc-notification": psc,
  "POST /api/v1/companies-house/psc-statement-notification": psc,
  "POST /api/v1/companies-house/psc-statement-withdrawal": psc,
  "POST /api/v1/companies-house/psc-verification-statement": psc,
  "POST /api/v1/companies-house/record-location": recordLocations,
  "POST /api/v1/companies-house/sail-address": recordLocations,
  "POST /api/v1/companies-house/company/:companyNumber/filing-data": { ...FORM, madeUpDate: DATE, companyType: "ltd" },
  "POST /api/v1/companies-house/transaction": { companyNumber: "00000007", description: text(200) },
  "PUT /api/v1/companies-house/transaction/:transactionId": { status: "closed" },
  "POST /api/v1/companies-house/transaction/:transactionId/registered-office-address": ADDRESS,
  "POST /api/v1/companies-house/transaction/:transactionId/registered-email-address": {
    registeredEmailAddress: `${"a".repeat(242)}@example.com`,
  },

  "POST /api/v1/hmrc/vat/return": {
    vatNumber: "123456789",
    periodKey: "26A1",
    ...each(
      rows(9, (box) => `totalValueGoodsSuppliedBox${box}`),
      MONEY,
    ),
    finalised: true,
  },
  "POST /api/v1/hmrc/vat/assist/report": {
    vrn: "111222333",
    periodKey: "26A1",
    ...each(
      rows(9, (box) => `totalValueGoodsSuppliedBox${box}`),
      MONEY,
    ),
  },
  "POST /api/v1/hmrc/vat/assist/acknowledge": { vrn: "111222333", reportId: UUID, correlationId: UUID },
  "POST /api/v1/hmrc/itsa/assist/report": { ...ITSA, calculationId: UUID },
  "POST /api/v1/hmrc/itsa/assist/acknowledge": { ...ITSA, reportId: UUID, correlationId: UUID },
  "POST /api/v1/hmrc/itsa/self-employment/period": selfEmploymentPeriod,
  "PUT /api/v1/hmrc/itsa/self-employment/period": { ...selfEmploymentPeriod, periodId: "2026-04-06_2027-04-05" },
  "PUT /api/v1/hmrc/itsa/self-employment/annual": {
    ...ITSA,
    adjustments: each(TRADE_ADJUSTMENTS, MONEY),
    allowances: {
      ...each(ALLOWANCES, MONEY),
      structuredBuildingAllowance: rows(LONG_LIST, () => BUILDING_CLAIM),
      enhancedStructuredBuildingAllowance: rows(LONG_LIST, () => BUILDING_CLAIM),
    },
    nonFinancials: { class4NicsExemptionReason: "non-resident" },
  },
  "POST /api/v1/hmrc/itsa/uk-property/period": ukPropertyPeriod,
  "PUT /api/v1/hmrc/itsa/uk-property/period": { ...ukPropertyPeriod, submissionId: UUID },
  "PUT /api/v1/hmrc/itsa/uk-property/annual": {
    ...ITSA,
    adjustments: {
      ...each(["balancingCharge", "privateUseAdjustment", "businessPremisesRenovationAllowanceBalancingCharges"], MONEY),
      nonResidentLandlord: false,
      rentARoom: { jointlyLet: false },
    },
    allowances: {
      ...each(ALLOWANCES, MONEY),
      structuredBuildingAllowance: rows(LONG_LIST, () => BUILDING_CLAIM),
      enhancedStructuredBuildingAllowance: rows(LONG_LIST, () => BUILDING_CLAIM),
    },
  },
  "POST /api/v1/hmrc/itsa/foreign-property/period": foreignPeriod,
  "PUT /api/v1/hmrc/itsa/foreign-property/period": { ...foreignPeriod, submissionId: UUID },
  "PUT /api/v1/hmrc/itsa/foreign-property/annual": {
    ...ITSA,
    foreignProperty: foreignProperty({
      adjustments: each(["privateUseAdjustment", "balancingCharge"], MONEY),
      allowances: { ...each(ALLOWANCES.slice(0, 6), MONEY), structuredBuildingAllowance: [BUILDING_CLAIM] },
    }),
  },
  "POST /api/v1/hmrc/itsa/foreign-property/details": {
    ...ITSA,
    propertyName: text(105),
    countryCode: "FRA",
    endDate: DATE,
    endReason: "no-longer-renting-property-out",
  },
  "PUT /api/v1/hmrc/itsa/foreign-property/details": {
    ...ITSA,
    propertyId: UUID,
    propertyName: text(105),
    endDate: DATE,
    endReason: "no-longer-renting-property-out",
  },
  "POST /api/v1/hmrc/itsa/bsas/trigger": { ...PERIOD, typeOfBusiness: "foreign-property-fhl-eea" },
  "POST /api/v1/hmrc/itsa/bsas/self-employment/adjust": {
    ...ITSA,
    calculationId: UUID,
    income: each(["turnover", "other"], MONEY),
    expenses: each(TRADE_EXPENSES, MONEY),
    additions: each(
      TRADE_EXPENSES.map((field) => `${field}Disallowable`),
      MONEY,
    ),
  },
  "POST /api/v1/hmrc/itsa/bsas/uk-property/adjust": { ...ukPropertyPeriod, calculationId: UUID },
  "POST /api/v1/hmrc/itsa/bsas/foreign-property/adjust": {
    ...ITSA,
    calculationId: UUID,
    foreignProperty: foreignProperty({
      income: each(["totalRentsReceived", "premiumsOfLeaseGrant", "otherPropertyIncome"], MONEY),
      expenses: each(PROPERTY_EXPENSES.slice(0, 8), MONEY),
    }),
  },
  "POST /api/v1/hmrc/itsa/calculation/trigger": { ...ITSA, calculationType: "intent-to-finalise" },
  "POST /api/v1/hmrc/itsa/final-declaration": { ...ITSA, calculationId: UUID, finalDeclarationAccepted: true },
  "PUT /api/v1/hmrc/itsa/losses-and-claims": {
    ...ITSA,
    typeOfBusiness: "self-employment",
    losses: { broughtForwardLosses: MONEY },
    claims: {
      carryForward: each(["currentYearLosses", "previousYearsLosses"], MONEY),
      carrySideways: each(["currentYearGeneralIncome"], MONEY),
      carryBack: each(["previousYearGeneralIncome", "earlyYearLosses", "terminalLosses"], MONEY),
      preferenceOrder: { applyFirst: "carry-sideways" },
    },
  },
  "PUT /api/v1/hmrc/itsa/tax-liability-adjustments": {
    ...ITSA,
    carryBackLossesDecrease: each(["incomeTax", "class4", "capitalGainsTax"], MONEY),
    taxRefundedOrSetOff: each(["incomeTax", "class4", "capitalGainsTax"], MONEY),
  },
  "POST /api/v1/hmrc/itsa/cis-deductions": cis,
  "PUT /api/v1/hmrc/itsa/cis-deductions": cis,
  "PUT /api/v1/hmrc/itsa/dividends": { ...ITSA, ukDividends: MONEY, otherUkDividends: MONEY },
  "POST /api/v1/hmrc/itsa/savings-accounts": { ...ITSA, accountName: text(32) },
  "PUT /api/v1/hmrc/itsa/savings": { ...ITSA, savingsAccountId: "SAVKB2UVwUTBQGJ", taxedUkInterest: MONEY, untaxedUkInterest: MONEY },
  "POST /api/v1/hmrc/itsa/employments": {
    ...ITSA,
    employerRef: "123/AB56797",
    employerName: text(74),
    startDate: DATE,
    cessationDate: DATE,
    payrollId: "9".repeat(38),
    occupationalPension: false,
  },
  "POST /api/v1/hmrc/itsa/employment-ignore": { ...ITSA, employmentId: UUID },
  "PUT /api/v1/hmrc/itsa/employment-pay": { ...ITSA, employmentId: UUID, taxablePayToDate: MONEY, totalTaxToDate: MONEY },
  "POST /api/v1/hmrc/itsa/state-benefits": { ...ITSA, benefitType: "employmentSupportAllowance", startDate: DATE, endDate: DATE },
  "PUT /api/v1/hmrc/itsa/state-benefit-amounts": { ...ITSA, benefitId: UUID, amount: MONEY, taxPaid: MONEY },
  "PUT /api/v1/hmrc/itsa/child-benefit-charge": { ...ITSA, amountOfChildBenefitReceived: MONEY, numberOfChildren: 99, dateCeased: DATE },
  "PUT /api/v1/hmrc/itsa/gift-aid": {
    ...ITSA,
    ...each(
      rows(8, (index) => `giftAidPaymentsAndGiftsOfLand${index}`),
      MONEY,
    ),
    nonUkCharities: text(LONG_TEXT),
  },
  "PUT /api/v1/hmrc/itsa/pension-reliefs": {
    ...ITSA,
    ...each(
      rows(5, (index) => `regularPensionContributions${index}`),
      MONEY,
    ),
  },
  "PUT /api/v1/hmrc/itsa/pensions-income": {
    ...ITSA,
    foreignPensions: rows(LONG_LIST, () => ({
      countryCode: "FRA",
      ...each(["amountBeforeTax", "taxTakenOff", "specialWithholdingTax", "taxableAmount"], MONEY),
      foreignTaxCreditRelief: true,
    })),
    overseasPensionContributions: rows(LONG_LIST, () => ({
      ...each(
        ["customerReference", "migrantMemReliefQopsRefNo", "dblTaxationArticle", "dblTaxationTreaty", "sf74reference"],
        "A".repeat(90),
      ),
      exemptEmployersPensionContribs: MONEY,
      dblTaxationRelief: MONEY,
      dblTaxationCountryCode: "FRA",
    })),
  },

  "POST /api/v1/due-list/rows": dueListRows,
  "PUT /api/v1/due-list/businesses/:id": { kind: "company", label: text(200), companyNumber: "00000007" },
  "PUT /api/v1/due-list/user-rows/:rowId": { label: text(200), dueDate: DATE, status: "closed" },
  // Three bytes for each character, as Chinese text takes.
  "POST /api/v1/support/ticket": {
    subject: "字".repeat(100),
    description: "字".repeat(2000),
    category: "submission",
    email: `${"a".repeat(242)}@example.com`,
  },
  "POST /api/v1/practice/clients": {
    displayName: text(200),
    companyNumber: "00000007",
    vrn: "111222333",
    utr: "8596148860",
    nino: "AB123456C",
  },
};

/** The body of the codes page an assistant links to, for the most practice clients one link may name. */
export const LARGEST_CODES_ENTRY_BODY = { clients: rows(100, () => ({ clientId: UUID, companyAuthCode: "ABCD1234" })) };
