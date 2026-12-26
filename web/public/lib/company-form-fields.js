// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-form-fields.js
// What loading a DIYA-GL book does to each field of the three company forms: the Company Tax Return, the micro-entity
// accounts and the small company accounts. Every field a form draws has one kind here.
//
//   book    every book gives it, or a book that leaves it out means nil: it takes the new book's value or is emptied
//   stated  a book gives it only when it states it, and its silence cannot be told from nil: the new book's value takes its
//           place; with none, a value from an earlier file goes, and one that the person gave stays and is named on the card
//   prior   a prior-year figure: as "stated", with the whole column decided together
//   loan    the loans to participators, decided together as "stated"
//   words   the book offers a first wording: it goes in while the field is empty or holds an earlier file's
//   figure  no book holds it: it stays, and is named on the card when it is above nil
//   person  the person's own answer, choice or statement: a load leaves it alone

import { CT600_FORM_FIELDS, DONATIONS_PAID_FIELD, SECOND_PERIOD_SUFFIX } from "./ct600-fields.js";
import {
  ACCOUNTS_REGIMES,
  MICRO_BALANCE_SHEET_FIELDS,
  MICRO_PROFIT_AND_LOSS_FIELDS,
  BALANCE_SHEET_FIELDS,
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_FIELDS,
  PROFIT_AND_LOSS_FIELDS,
  balanceSheetId,
  microId,
  noteId,
  profitAndLossId,
  upperFirst,
} from "./company-accounts-fields.js";

const idsOf = (names) => names.trim().split(/\s+/);
const prefixed = (prefix, names) => names.map((name) => prefix + upperFirst(name));
const ids = (fields) => fields.map(({ id }) => id);

const NOTE_IDS = FIXED_ASSET_CLASSES.flatMap(({ id: className }) => FIXED_ASSET_FIELDS.map(({ id }) => noteId(className, id)));

// The answers that the three forms share.
const GOING_CONCERN = idsOf(
  "goingConcernBasisYes goingConcernBasisUncertain goingConcernBasisNot goingConcernStatement goingConcernPreparationBasis",
);
const AUDIT_STATEMENTS = idsOf(
  "statementSection477Exemption statementMembersNotRequiredAudit statementDirectorsResponsibilities statementSmallCompaniesRegime statementMicroEntityProvisions",
);

const COMPANY_TAX_RETURN = {
  book: [
    ...idsOf(
      "periodStart periodEnd includeFixedAssetNote nonTradingLoanRelationshipCredits depreciation amortisation entertaining lossOnAssetsSold",
    ),
    ...idsOf("donations annualInvestmentAllowance mainPoolAllowances mainPoolBalancingCharges incomeTaxDeducted"),
    ...ids(PROFIT_AND_LOSS_FIELDS).map((id) => profitAndLossId("current", id)),
    ...ids(BALANCE_SHEET_FIELDS).map((id) => balanceSheetId("current", id)),
    ...ids([...MICRO_PROFIT_AND_LOSS_FIELDS, ...MICRO_BALANCE_SHEET_FIELDS]).map((id) => microId("current", id)),
    ...NOTE_IDS,
  ],
  stated: idsOf(
    "associatedCompanies frankedInvestmentIncome lossesBroughtForward specialRatePoolAllowances specialRatePoolAnnualInvestmentAllowance specialRatePoolBalancingCharges donationsPaid averageEmployees directors directorName declarantName directorsAdvanceName directorsAdvanceAtStart directorsAdvanceMade directorsAdvanceRepaid",
  ),
  prior: [
    ...ids(PROFIT_AND_LOSS_FIELDS).map((id) => profitAndLossId("prior", id)),
    ...ids(BALANCE_SHEET_FIELDS).map((id) => balanceSheetId("prior", id)),
    ...ids([...MICRO_PROFIT_AND_LOSS_FIELDS, ...MICRO_BALANCE_SHEET_FIELDS]).map((id) => microId("prior", id)),
  ],
  words: idsOf("principalActivity accountingPolicies tradeName"),
  figure: [
    ...idsOf("fullExpensingAllowances fullExpensingBalancingCharges specialRateAllowances specialRateBalancingCharges"),
    ...idsOf("specialRateAllowanceExpenditure annualInvestmentAllowanceOutsideTrade firstYearAllowanceExpenditure"),
    ...idsOf("otherMachineryAndPlantExpenditure lossAgainstTotalProfits lossesBroughtForwardAgainstTotalProfits lossCarriedBack"),
    ...idsOf("priorPeriodChargeableProfits lossOutsideUk taxAlreadyPaid ownCorporationTax"),
  ],
  person: [
    ...idsOf("sendToHmrc sendToBoth utr companyTypeNo companyTypeYes otherPagesNeededNo otherPagesNeededYes firstPeriodStartNo"),
    ...idsOf("firstPeriodStartYes includeComparatives copyFull copyFilleted directorsAdvanceTerms directorDateApproved"),
    ...idsOf("declarantStatus declarationAccepted agentAuthorised"),
    ...ACCOUNTS_REGIMES.map(({ id }) => id),
    ...GOING_CONCERN,
    ...AUDIT_STATEMENTS,
  ],
};

const LOAN_FIELD = /^(loansMade|releasedBeforeEnd|repaidSince)(Ap2)?(Yes|No)$|^(loan|repayment)[A-Z][A-Za-z]*\d+(Ap2)?$/;

// The fields of the accounts forms that a book does not fill.
const ACCOUNTS_FIGURES = idsOf(
  "directorsAdvanceAtStart directorsAdvanceMade directorsAdvanceRepaid directorsAdvanceWrittenOff directorsAdvanceWaived directorsAdvanceAtEnd directorsGuaranteeMaximum directorsGuaranteePaid commitmentsFinancialAmount commitmentsCapitalAmount commitmentsPensionAmount commitmentsGroupAmount commitmentsParticipatingAmount commitmentsGuaranteesAmount commitmentsContingenciesAmount",
);
const ACCOUNTS_ANSWERS = [
  ...idsOf("replacesFiledAccounts revisionOriginalDate revisionNonCompliance revisionAmendments documentLanguageEn documentLanguageCy"),
  ...idsOf("officeAddressLine1 officeAddressLine2 officeAddressLine3 officeCityOrTown officeCountyRegion officePostalCode officeCountry"),
  ...idsOf("directorDateApproved includeAccountantsReport accountantsName accountantsStatement directorsAdvanceName"),
  ...idsOf("directorsAdvanceTerms directorsGuaranteeTerms commitmentsFinancialDescription commitmentsCapitalDescription"),
  ...idsOf("commitmentsPensionDescription commitmentsGroupDescription commitmentsParticipatingDescription"),
  ...idsOf("commitmentsGuaranteesDescription commitmentsContingenciesDescription commitmentsSecurityGiven"),
  ...idsOf("commitmentsOffBalanceSheet directorsReportConsistent companyAuthCode useOwnPresenter ownPresenterId ownPresenterCode"),
  ...idsOf("govTestScenario"),
  ...GOING_CONCERN,
  ...AUDIT_STATEMENTS,
];

const MICRO_LINES = idsOf(
  "calledUpShareCapitalNotPaid fixedAssets currentAssets prepaymentsAccruedIncome creditorsWithinOneYear creditorsAfterOneYear provisionsForLiabilities accrualsDeferredIncome calledUpShareCapital profitAndLossAccount capitalAndReserves",
);
const MICRO_ENTITY_ACCOUNTS = {
  book: ["periodStart", "periodEnd", ...prefixed("current", MICRO_LINES)],
  stated: idsOf("averageEmployees directorName dormant"),
  prior: [...prefixed("prior", MICRO_LINES), "averageEmployeesPriorYear"],
  figure: ACCOUNTS_FIGURES,
  person: [...ACCOUNTS_ANSWERS, ...idsOf("dormantTradingStatus shareClass nominalValue")],
};

const SMALL_LINES = idsOf(
  `changeInStocks ownWorkCapitalised rawMaterialsConsumables otherExternalCharges staffCosts depreciation otherOperatingExpenses turnover
  costOfSales distributionCosts administrativeExpenses otherOperatingIncome interestReceivable interestPayable tax deferredTaxCharge
  fixedAssets stocks debtors tradeDebtors otherDebtors amountsOwedByDirectors calledUpShareCapitalNotPaidInDebtors debtorsAfterOneYear
  prepayments cashAtBank bankLoansOverdrafts tradeCreditors corporationTax taxationSocialSecurity accruals otherCreditors
  creditorsAfterOneYear bankLoansAfterOneYear amountsOwedToDirectors amountsOwedToGroupUndertakings provisionsForLiabilities deferredTax
  calledUpShareCapital profitAndLossAccount`,
);
const SMALL_COMPANY_ACCOUNTS = {
  book: [
    ...idsOf("periodStart periodEnd includeFixedAssetNote includeIntangibleAssetNote"),
    ...prefixed("current", SMALL_LINES),
    ...NOTE_IDS,
    ...prefixed("intangibleNote", idsOf("costAtStart additions disposals amortisationAtStart amortisationCharge amortisationOnDisposals")),
  ],
  stated: idsOf(
    "averageEmployees directors directorName dividendsDeclared dividendsUnpaid securedDebtsLine securedDebtsAmount securedDebtsSecurity",
  ),
  prior: [...prefixed("prior", SMALL_LINES), "averageEmployeesPriorYear"],
  figure: [...ACCOUNTS_FIGURES, ...idsOf("creditorsAfterFiveYears exceptionalItemAmount relatedPartyAmount shareCapitalNominalValue")],
  person: [
    ...ACCOUNTS_ANSWERS,
    ...idsOf("copyFull copyFilleted profitAndLossFormat1 profitAndLossFormat2 includeComparatives principalActivity accountingPolicies"),
    ...idsOf("revenueRecognitionPolicy tangibleFixedAssetsPolicy propertyPlantEquipmentPolicy depreciationMethodPolicy"),
    ...idsOf("intangibleAssetsPolicy impairmentPolicy inventoriesPolicy cashCashEquivalentsPolicy financialInstrumentsPolicy"),
    ...idsOf("financialInstrumentsClassificationPolicy employeeBenefitsPolicy definedContributionPensionsPolicy"),
    ...idsOf("foreignCurrencyTranslationPolicy functionalPresentationCurrencyPolicy leasesPolicy taxPolicy currentIncomeTaxPolicy"),
    ...idsOf("deferredTaxPolicy dividendPolicy controllingPartyNone controllingPartyNoUltimate controllingPartyNamed"),
    ...idsOf("controllingPartyName controllingPartyUltimate exceptionalItemLine exceptionalItems eventsAfterPeriod parentUndertakingName"),
    ...idsOf("parentUndertakingOffice relatedPartyRelationship relatedPartyTransactions includeShareCapitalNote shareCapitalClass"),
  ],
};

const kindsById = (lists) => new Map(Object.entries(lists).flatMap(([kind, fieldIds]) => fieldIds.map((id) => [id, kind])));
const FORMS = {
  "ct600": kindsById(COMPANY_TAX_RETURN),
  "micro-entity-accounts": kindsById(MICRO_ENTITY_ACCOUNTS),
  "small-company-accounts": kindsById(SMALL_COMPANY_ACCOUNTS),
};

/**
 * The kind of a field, or undefined for one that the list does not name. A row that the person added carries its list's
 * first id with a hyphen and a number after it. Only a book of more than twelve months fills the second column of a long period,
 * so that column is "stated".
 * @param {"ct600"|"micro-entity-accounts"|"small-company-accounts"} form
 * @param {string} id
 */
export function kindOfField(form, id) {
  if (form === "ct600" && LOAN_FIELD.test(id)) return "loan";
  const kinds = FORMS[form];
  if (kinds.has(id)) return kinds.get(id);
  if (form === "ct600" && id.endsWith(SECOND_PERIOD_SUFFIX)) {
    const first = kinds.get(id.slice(0, -SECOND_PERIOD_SUFFIX.length));
    return first === "book" ? "stated" : first;
  }
  return kinds.get(id.split("-")[0]);
}

const RETURN_STARTS = new Map([...CT600_FORM_FIELDS, DONATIONS_PAID_FIELD].map((field) => [field.id, field.default]));

/** What a field holds before anything fills it. The return's figures start at 0, which its inputs hold as a value alone. */
export function startOfField(form, input) {
  if (input.tagName === "SELECT")
    return (Array.from(input.options).find((option) => option.defaultSelected) ?? input.options[0])?.value ?? "";
  if (form !== "ct600") return input.defaultValue;
  const start = RETURN_STARTS.get(input.id.endsWith(SECOND_PERIOD_SUFFIX) ? input.id.slice(0, -SECOND_PERIOD_SUFFIX.length) : input.id);
  return start ?? input.defaultValue;
}
