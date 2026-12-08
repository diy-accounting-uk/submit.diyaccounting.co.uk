// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/accountsIxbrlCommon.js
// The parts of a Companies House annual accounts iXBRL document that every accounting regime
// shares: the FRS 102 entry point and namespaces, the concept, dimension and member names,
// context and fact writers, the fixed-wording statements and the document shell. The regime
// builders (microEntityAccountsIxbrl.js, smallCompanyAccountsIxbrl.js) choose which facts to write.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { escapeXmlText } from "../lib/xmlDom.js";
import { recordAmount, recordFigure, recordHeading, recordTable } from "../lib/submissionRecord.js";
import { RECORD_STYLE } from "../lib/submissionRecordStyle.js";
import { accountsText, buildingWelshAccounts, welshDisplayDate } from "./accountsLanguage.js";
import {
  DIRECTORS_ADVANCE_FIGURES,
  DIRECTORS_ADVANCE_OPTIONAL_FIGURES,
  MAX_DIRECTORS_GUARANTEES,
  MAX_ADVANCE_NAME_LENGTH,
  MAX_ADVANCE_TERMS_LENGTH,
  MAX_DIRECTORS_ADVANCES,
  directorsAdvancesFindings,
  directorsGuaranteesFindings,
} from "../../web/public/lib/accounts-notes-check.js";

const FRS_102_ENTRY_POINT = "https://xbrl.frc.org.uk/FRS-102/2026-01-01/FRS-102-2026-01-01.xsd";

// Namespace identifiers, not fetched URLs: they are compared as exact strings against the FRC
// taxonomy schema (see fixtures/frc-taxonomy/frs-102-2026-concepts.json), which defines them as
// http, and a validator rejects a document whose namespace doesn't match byte for byte.
const NAMESPACES = {
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  bus: "http://xbrl.frc.org.uk/cd/2026-01-01/business",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  core: "http://xbrl.frc.org.uk/fr/2026-01-01/core",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  direp: "http://xbrl.frc.org.uk/reports/2026-01-01/direp",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  countries: "http://xbrl.frc.org.uk/cd/2026-01-01/countries",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  curr: "http://xbrl.frc.org.uk/cd/2026-01-01/currencies",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
  accrep: "http://xbrl.frc.org.uk/reports/2026-01-01/accrep",
};

// The languages namespace, declared only on a Welsh document, which names its language with lang:Welsh.
// eslint-disable-next-line sonarjs/no-clear-text-protocols -- taxonomy namespace, not a fetch; see comment above
const LANGUAGES_NAMESPACE = "http://xbrl.frc.org.uk/cd/2026-01-01/languages";

// Resolved from the FRS 102 entry point by scripts/generate-frc-taxonomy-concepts.js (see
// fixtures/frc-taxonomy/frs-102-2026-concepts.json), not guessed from the accounts TIS prose. The
// TIS names UKCompaniesHouseRegisteredNumber .. AccountingStandardsApplied by their concept names
// directly; the balance sheet figures and AccountsTypeFullOrAbbreviated are not named in the TIS,
// so their entries below are resolved substitutes:
// - "AccountsTypeFullOrAbbreviated" does not exist in the taxonomy. The real concept is
//   AccountsType, dimensioned by AccountsTypeDimension; abbreviated accounts were abolished in
//   2016, so every filing reports the FullAccounts member.
// - The balance sheet lines (fixed assets, current assets, creditors, called up share capital,
//   profit and loss account, capital and reserves) are core:FixedAssets, core:CurrentAssets,
//   core:Creditors (dimensioned by MaturitiesOrExpirationPeriodsDimension for the within/after
//   one year split) and core:Equity (dimensioned by EquityClassesDimension for the share capital
//   and profit and loss account components; the total capital and reserves figure is core:Equity
//   at its default, undimensioned member).
export const CONCEPTS = {
  companiesHouseRegisteredNumber: { prefix: "bus", name: "UKCompaniesHouseRegisteredNumber" },
  dateFormationOrIncorporation: { prefix: "bus", name: "DateFormationOrIncorporation" },
  entityCurrentLegalOrRegisteredName: { prefix: "bus", name: "EntityCurrentLegalOrRegisteredName" },
  balanceSheetDate: { prefix: "bus", name: "BalanceSheetDate" },
  dateAuthorisationFinancialStatementsForIssue: { prefix: "core", name: "DateAuthorisationFinancialStatementsForIssue" },
  directorSigningFinancialStatements: { prefix: "core", name: "DirectorSigningFinancialStatements" },
  entityDormantTruefalse: { prefix: "bus", name: "EntityDormantTruefalse" },
  nameProductionSoftware: { prefix: "bus", name: "NameProductionSoftware" },
  versionProductionSoftware: { prefix: "bus", name: "VersionProductionSoftware" },
  startDateForPeriodCoveredByReport: { prefix: "bus", name: "StartDateForPeriodCoveredByReport" },
  endDateForPeriodCoveredByReport: { prefix: "bus", name: "EndDateForPeriodCoveredByReport" },
  entityTradingStatus: { prefix: "bus", name: "EntityTradingStatus" },
  accountsStatusAuditedOrUnaudited: { prefix: "bus", name: "AccountsStatusAuditedOrUnaudited" },
  accountsType: { prefix: "bus", name: "AccountsType" },
  accountingStandardsApplied: { prefix: "bus", name: "AccountingStandardsApplied" },
  applicableLegislation: { prefix: "bus", name: "ApplicableLegislation" },
  legalFormEntity: { prefix: "bus", name: "LegalFormEntity" },
  countryFormationOrIncorporation: { prefix: "bus", name: "CountryFormationOrIncorporation" },
  scopeAccounts: { prefix: "bus", name: "ScopeAccounts" },
  reportAmendedRevisedVersion: { prefix: "bus", name: "ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse" },
  revisedReportReplacesPreviouslyFiledReport: { prefix: "bus", name: "StatementThatRevisedReportReplacesPreviouslyFiledReportForPeriod" },
  revisedReportNowStatutoryAccounts: { prefix: "bus", name: "StatementThatThisReportNowStatutoryAccountsForPeriod" },
  revisedReportPreparedAsDatePreviouslyFiledReport: {
    prefix: "bus",
    name: "StatementThatThisReportHasBeenPreparedAsDatePreviouslyFiledReport",
  },
  previouslyFiledReportNonCompliance: {
    prefix: "bus",
    name: "StatementRespectsInWhichPreviouslyFiledReportDidNotComplyWithCompaniesAct2006",
  },
  previouslyFiledReportSignificantAmendments: { prefix: "bus", name: "StatementSignificantAmendmentsToPreviouslyFiledReport" },
  dateApprovalRevisionReport: { prefix: "bus", name: "DateApprovalRevisionReport" },
  addressLine1: { prefix: "bus", name: "AddressLine1" },
  addressLine2: { prefix: "bus", name: "AddressLine2" },
  addressLine3: { prefix: "bus", name: "AddressLine3" },
  principalLocationCityOrTown: { prefix: "bus", name: "PrincipalLocation-CityOrTown" },
  countyRegion: { prefix: "bus", name: "CountyRegion" },
  postalCodeZip: { prefix: "bus", name: "PostalCodeZip" },
  reportPeriod: { prefix: "bus", name: "ReportPeriod" },
  reportPrincipalLanguage: { prefix: "bus", name: "ReportPrincipalLanguage" },
  principalCurrencyUsedInBusinessReport: { prefix: "bus", name: "PrincipalCurrencyUsedInBusinessReport" },
  nameEntityAccountants: { prefix: "bus", name: "NameEntityAccountants" },
  statementOnScopeAccountantsReport: { prefix: "accrep", name: "StatementOnScopeAccountantsReport" },
  accountingStandardsAppliedMatchesEntryPoint: { prefix: "bus", name: "AccountingStandardsAppliedMatchesTaxonomyEntry-pointTruefalse" },

  statementAuditExemptionSection477: {
    prefix: "direp",
    name: "StatementThatCompanyEntitledToExemptionFromAuditUnderSection477CompaniesAct2006RelatingToSmallCompanies",
  },
  statementAuditExemptionSection480: {
    prefix: "direp",
    name: "StatementThatCompanyEntitledToExemptionFromAuditUnderSection480CompaniesAct2006RelatingToDormantCompanies",
  },
  statementMembersNotRequiredAudit: { prefix: "direp", name: "StatementThatMembersHaveNotRequiredCompanyToObtainAnAudit" },
  statementDirectorsResponsibilities: { prefix: "direp", name: "StatementThatDirectorsAcknowledgeTheirResponsibilitiesUnderCompaniesAct" },
  statementMicroEntityProvisions: {
    prefix: "direp",
    name: "StatementThatAccountsHaveBeenPreparedInAccordanceWithProvisionsSmallCompaniesRegime",
  },
  statementSmallCompaniesRegimeAccounts: {
    prefix: "direp",
    name: "StatementThatAccountsHaveBeenPreparedInAccordanceWithProvisionsSmallCompaniesRegime",
  },
  statementSmallCompaniesRegimeDirectorsReport: {
    prefix: "direp",
    name: "StatementThatDirectorsReportHasBeenPreparedInAccordanceWithProvisionsSmallCompaniesRegime",
  },
  statementProfitAndLossNotDelivered: {
    prefix: "direp",
    name: "StatementThatDirectorsHaveElectedNotToDeliverProfitLossAccountUnderSection4445ACompaniesAct2006",
  },

  descriptionPrincipalActivities: { prefix: "bus", name: "DescriptionPrincipalActivities" },
  nameEntityOfficer: { prefix: "bus", name: "NameEntityOfficer" },
  reportTitle: { prefix: "bus", name: "ReportTitle" },
  descriptionBodyAuthorisingFinancialStatements: { prefix: "core", name: "DescriptionBodyAuthorisingFinancialStatements" },
  dateSigningDirectorsReport: { prefix: "direp", name: "DateSigningDirectorsReport" },
  generalDescriptionBasisMeasurement: { prefix: "core", name: "GeneralDescriptionBasisMeasurementUsedInPreparingFinancialStatements" },
  statementComplianceWithReportingFramework: { prefix: "core", name: "StatementComplianceWithApplicableReportingFramework" },
  reportIncludesDetailedProfitLossStatement: { prefix: "bus", name: "ReportIncludesDetailedProfitLossStatementTruefalse" },
  exemptionNotPublishingOwnProfitLossAccount: {
    prefix: "direp",
    name: "EntityHasTakenExemptionUnderCompaniesActInNotPublishingItsOwnProfitLossAccountTruefalse",
  },
  directorSigningDirectorsReport: { prefix: "direp", name: "DirectorSigningDirectorsReport" },

  turnoverRevenue: { prefix: "core", name: "TurnoverRevenue" },
  costSales: { prefix: "core", name: "CostSales" },
  grossProfitLoss: { prefix: "core", name: "GrossProfitLoss" },
  administrativeExpenses: { prefix: "core", name: "AdministrativeExpenses" },
  distributionCosts: { prefix: "core", name: "DistributionCosts" },
  otherOperatingIncomeFormat1: { prefix: "core", name: "OtherOperatingIncomeFormat1" },
  operatingProfitLoss: { prefix: "core", name: "OperatingProfitLoss" },
  otherInterestReceivable: { prefix: "core", name: "OtherInterestReceivableSimilarIncomeFinanceIncome" },
  profitLossBeforeTax: { prefix: "core", name: "ProfitLossOnOrdinaryActivitiesBeforeTax" },
  taxOnProfitLoss: { prefix: "core", name: "TaxTaxCreditOnProfitOrLossOnOrdinaryActivities" },
  profitLoss: { prefix: "core", name: "ProfitLoss" },
  otherOperatingIncome: { prefix: "core", name: "OtherOperatingIncomeFormat2" },
  rawMaterialsConsumablesUsed: { prefix: "core", name: "RawMaterialsConsumablesUsed" },
  staffCosts: { prefix: "core", name: "StaffCostsEmployeeBenefitsExpense" },
  depreciationWrittenOff: { prefix: "core", name: "DepreciationAmortisationImpairmentExpense" },
  otherOperatingExpenses: { prefix: "core", name: "OtherOperatingExpensesFormat2" },
  increaseDecreaseInStocks: { prefix: "core", name: "IncreaseDecreaseInStocksInventoriesFinishedGoodsWorkInProgress" },
  ownWorkCapitalised: { prefix: "core", name: "OwnWorkCapitalised" },
  otherExternalCharges: { prefix: "core", name: "OtherExternalCharges" },
  interestPayable: { prefix: "core", name: "InterestPayableSimilarChargesFinanceCosts" },

  fixedAssets: { prefix: "core", name: "FixedAssets" },
  currentAssets: { prefix: "core", name: "CurrentAssets" },
  netCurrentAssetsLiabilities: { prefix: "core", name: "NetCurrentAssetsLiabilities" },
  totalAssetsLessCurrentLiabilities: { prefix: "core", name: "TotalAssetsLessCurrentLiabilities" },
  creditors: { prefix: "core", name: "Creditors" },
  netAssetsLiabilities: { prefix: "core", name: "NetAssetsLiabilities" },
  equity: { prefix: "core", name: "Equity" },
  totalInventories: { prefix: "core", name: "TotalInventories" },
  debtors: { prefix: "core", name: "Debtors" },
  cashBankOnHand: { prefix: "core", name: "CashBankOnHand" },
  tradeCreditors: { prefix: "core", name: "TradeCreditorsTradePayables" },
  corporationTaxPayable: { prefix: "core", name: "CorporationTaxPayable" },
  otherCreditors: { prefix: "core", name: "OtherCreditors" },
  averageNumberEmployeesDuringPeriod: { prefix: "core", name: "AverageNumberEmployeesDuringPeriod" },
  numberSharesIssuedFullyPaid: { prefix: "core", name: "NumberSharesIssuedFullyPaid" },
  numberSharesAllotted: { prefix: "core", name: "NumberSharesAllotted" },
  nominalValueAllottedShareCapital: { prefix: "core", name: "NominalValueAllottedShareCapital" },
  parValueShare: { prefix: "core", name: "ParValueShare" },
  descriptionShareType: { prefix: "bus", name: "DescriptionShareType" },
  taxPolicy: { prefix: "core", name: "TaxPolicy" },
  currentIncomeTaxPolicy: { prefix: "core", name: "CurrentIncomeTaxPolicy" },
  dividendPolicy: { prefix: "core", name: "DividendPolicy" },
  accruedLiabilities: { prefix: "core", name: "AccruedLiabilities" },
  calledUpShareCapitalNotPaid: { prefix: "core", name: "CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset" },
  prepaymentsAccruedIncome: { prefix: "core", name: "PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal" },
  accrualsDeferredIncome: { prefix: "core", name: "AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal" },
  provisionsForLiabilities: { prefix: "core", name: "ProvisionsForLiabilitiesBalanceSheetSubtotal" },
  companyHasActedAsAnAgent: { prefix: "direp", name: "CompanyHasActedAsAnAgentDuringPeriodTruefalse" },
  currentTaxForPeriod: { prefix: "core", name: "CurrentTaxForPeriod" },
  deferredTaxLiabilities: { prefix: "core", name: "DeferredTaxLiabilities" },
  calledUpShareCapitalNotPaidCurrentAsset: { prefix: "core", name: "CalledUpShareCapitalNotPaidCurrentAsset" },
  deferredTaxChargeTimingDifferences: { prefix: "core", name: "DeferredTaxExpenseCreditRelatingToOriginationReversalTimingDifferences" },
  bankBorrowingsOverdrafts: { prefix: "core", name: "BankBorrowingsOverdrafts" },
  otherTaxationSocialSecurityPayable: { prefix: "core", name: "OtherTaxationSocialSecurityPayable" },
  descriptionGoingConcernStatus: { prefix: "core", name: "DescriptionGoing-concernStatus" },
  preparedOnGoingConcernBasis: { prefix: "core", name: "FinancialStatementsArePreparedOnGoing-concernBasisTruefalse" },
  descriptionWhyNotGoingConcern: { prefix: "core", name: "DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus" },
  revenueRecognitionPolicy: { prefix: "core", name: "RevenueRecognitionPolicy" },
  propertyPlantEquipmentMeasurementBasis: { prefix: "core", name: "DescriptionMeasurementBasisForPropertyPlantEquipment" },
  impairmentPolicy: { prefix: "core", name: "ImpairmentNon-financialAssetsPolicy" },
  financialInstrumentsPolicy: { prefix: "core", name: "FinancialInstrumentsRecognitionMeasurementPolicy" },
  nameControllingParty: { prefix: "core", name: "NameControllingParty" },
  controllingPartyIsUltimate: { prefix: "core", name: "ControllingPartyUltimateControllingPartyTruefalse" },
  depreciationExpensePropertyPlantEquipment: { prefix: "core", name: "DepreciationExpensePropertyPlantEquipment" },
  tradeDebtors: { prefix: "core", name: "TradeDebtorsTradeReceivables" },
  otherDebtors: { prefix: "core", name: "OtherDebtors" },
  prepaymentsInDebtors: { prefix: "core", name: "PrepaymentsAccruedIncome" },
  amountsOwedToDirectors: { prefix: "core", name: "AmountsOwedToDirectors" },
  amountsOwedByDirectors: { prefix: "core", name: "AmountsOwedByDirectors" },
  advancesCreditsDirectors: { prefix: "direp", name: "AdvancesCreditsDirectors" },
  advancesCreditsMadeDirectors: { prefix: "direp", name: "AdvancesCreditsMadeInPeriodDirectors" },
  advancesCreditsRepaidDirectors: { prefix: "direp", name: "AdvancesCreditsRepaidInPeriodDirectors" },
  descriptionAdvanceConditionsDirectors: {
    prefix: "direp",
    name: "DescriptionSpecificAdvanceOrCreditItsConditionsIndicativeInterestRateDirectors",
  },
  descriptionGuaranteeTermsDirectors: { prefix: "direp", name: "DescriptionSpecificGuaranteeItsTermsDirectors" },
  financialCommitments: { prefix: "core", name: "FinancialCommitmentsOtherThanCapitalCommitments" },
  capitalCommitments: { prefix: "core", name: "CapitalCommitments" },
  descriptionCapitalCommitments: { prefix: "core", name: "DescriptionCapitalCommitments" },
  descriptionFinancialCommitments: { prefix: "core", name: "DescriptionFinancialCommitmentsOtherThanCapitalCommitments" },
  contingentLiabilities: { prefix: "core", name: "ContingentLiabilities" },
  descriptionContingentLiabilities: {
    prefix: "core",
    name: "GeneralDescriptionContingentLiabilitiesIncludingFinancialEffectUncertaintiesPossibleReimbursement",
  },
  descriptionOffBalanceSheetArrangements: {
    prefix: "core",
    name: "GeneralDescriptionAnyOff-balanceSheetArrangementsIncludingNaturePurposeFinancialImpactOnEntity",
  },
  maximumLiabilityGuaranteeDirectors: { prefix: "direp", name: "MaximumLiabilityUnderSpecificGuaranteeDirectors" },
  maximumLiabilityGuaranteesDirectors: { prefix: "direp", name: "MaximumLiabilityUnderGuaranteesDirectors" },
  amountPaidGuaranteesDirectors: { prefix: "direp", name: "AmountPaidLiabilityIncurredInFulfillingGuaranteesDirectors" },
  amountPaidGuaranteeDirectors: { prefix: "direp", name: "AmountPaidLiabilityIncurredInFulfillingSpecificGuaranteeDirectors" },
  amountsOwedToGroupUndertakings: { prefix: "core", name: "AmountsOwedToGroupUndertakings" },
  propertyPlantEquipmentPolicy: { prefix: "core", name: "PropertyPlantEquipmentPolicy" },
  depreciationMethodPolicy: { prefix: "core", name: "DescriptionDepreciationMethodForPropertyPlantEquipment" },
  inventoriesPolicy: { prefix: "core", name: "InventoriesPolicy" },
  cashCashEquivalentsPolicy: { prefix: "core", name: "CashCashEquivalentsPolicy" },
  financialInstrumentsClassificationPolicy: { prefix: "core", name: "FinancialInstrumentsClassificationPolicy" },
  employeeBenefitsPolicy: { prefix: "core", name: "EmployeeBenefitsPolicy" },
  definedContributionPensionsPolicy: { prefix: "core", name: "DefinedContributionPensionsPolicy" },
  foreignCurrencyTranslationPolicy: { prefix: "core", name: "ForeignCurrencyTranslationOperationsPolicy" },
  functionalPresentationCurrencyPolicy: { prefix: "core", name: "FunctionalPresentationCurrencyPolicy" },
  leasesPolicy: { prefix: "core", name: "LeasesPolicy" },
  deferredTaxPolicy: { prefix: "core", name: "DeferredTaxPolicy" },
  intangibleAssetsPolicy: { prefix: "core", name: "IntangibleAssetsPolicy" },
  intangibleAssets: { prefix: "core", name: "IntangibleAssets" },
  intangibleAssetsGrossCost: { prefix: "core", name: "IntangibleAssetsGrossCost" },
  additionsIntangibleAssets: { prefix: "core", name: "AdditionsOtherThanThroughBusinessCombinationsIntangibleAssets" },
  disposalsIntangibleAssets: { prefix: "core", name: "DisposalsIntangibleAssets" },
  accumulatedAmortisationIntangibleAssets: { prefix: "core", name: "AccumulatedAmortisationImpairmentIntangibleAssets" },
  amortisationChargeIntangibleAssets: { prefix: "core", name: "IncreaseFromAmortisationChargeForYearIntangibleAssets" },
  amortisationDisposalsIntangibleAssets: { prefix: "core", name: "DisposalsDecreaseInAmortisationImpairmentIntangibleAssets" },

  propertyPlantEquipment: { prefix: "core", name: "PropertyPlantEquipment" },
  propertyPlantEquipmentGrossCost: { prefix: "core", name: "PropertyPlantEquipmentGrossCost" },
  additionsPropertyPlantEquipment: { prefix: "core", name: "AdditionsOtherThanThroughBusinessCombinationsPropertyPlantEquipment" },
  disposalsPropertyPlantEquipment: { prefix: "core", name: "DisposalsPropertyPlantEquipment" },
  accumulatedDepreciationPropertyPlantEquipment: { prefix: "core", name: "AccumulatedDepreciationImpairmentPropertyPlantEquipment" },
  depreciationChargePropertyPlantEquipment: { prefix: "core", name: "IncreaseFromDepreciationChargeForYearPropertyPlantEquipment" },
  depreciationDisposalsPropertyPlantEquipment: { prefix: "core", name: "DisposalsDecreaseInDepreciationImpairmentPropertyPlantEquipment" },

  liabilitiesSecuredByAssets: { prefix: "core", name: "LiabilitiesSecuredByAssets" },
  creditorsComment: { prefix: "core", name: "CreditorsFree-textComment" },
  exceptionalItemsComment: { prefix: "core", name: "ExceptionalItemsFree-textComment" },
  nameParentSmallestGroup: { prefix: "core", name: "NameParentSmallestGroupInWhichResultsAreConsolidated" },
  addressParentSmallestGroup: { prefix: "core", name: "AddressParentSmallestGroup" },
  descriptionEventAfterReportingDate: { prefix: "core", name: "DescriptionEventAfterReportingDate" },
  descriptionRelatedPartyTransactions: { prefix: "core", name: "DescriptionNatureTransactionsBalancesWithRelatedParties" },
  dividendsPaidOnShares: { prefix: "core", name: "DividendsPaidOnShares" },
};

export const DIMENSIONS = {
  languages: { prefix: "lang", name: "LanguagesDimension" },
  entityTradingStatus: { prefix: "bus", name: "EntityTradingStatusDimension" },
  entityShareClasses: { prefix: "bus", name: "EntityShareClassesDimension" },
  entityOfficers: { prefix: "bus", name: "EntityOfficersDimension" },
  accountingStandards: { prefix: "bus", name: "AccountingStandardsDimension" },
  applicableLegislation: { prefix: "bus", name: "ApplicableLegislationDimension" },
  legalFormEntity: { prefix: "bus", name: "LegalFormEntityDimension" },
  countriesRegions: { prefix: "countries", name: "CountriesRegionsDimension" },
  accountsStatus: { prefix: "bus", name: "AccountsStatusDimension" },
  accountsType: { prefix: "bus", name: "AccountsTypeDimension" },
  equityClasses: { prefix: "core", name: "EquityClassesDimension" },
  maturities: { prefix: "core", name: "MaturitiesOrExpirationPeriodsDimension" },
  exceptionals: { prefix: "core", name: "ExceptionalsDimension" },
  financialInstrumentCurrentNonCurrent: { prefix: "core", name: "FinancialInstrumentCurrentNon-currentDimension" },
  taxJurisdiction: { prefix: "core", name: "TaxJurisdictionDimension" },
  propertyPlantEquipmentClasses: { prefix: "core", name: "PropertyPlantEquipmentClassesDimension" },
  entityContactType: { prefix: "bus", name: "EntityContactTypeDimension" },
  currencies: { prefix: "curr", name: "CurrenciesDimension" },
  controllingPartyGrouping: { prefix: "core", name: "X-ParentEntityOrControllingPartyUltimateControllingPartyGroupingDimension" },
  specificAdvanceOrCreditDirectors: { prefix: "direp", name: "X-SpecificAdvanceOrCreditDirectorsGroupingDimension" },
  specificGuaranteeDirectors: { prefix: "direp", name: "X-SpecificGuaranteeDirectorsGroupingDimension" },
  contingentLiabilitiesClasses: { prefix: "core", name: "ContingentLiabilitiesClassesDimension" },
};

const SPECIFIC_ADVANCE_DOMAIN = { prefix: "direp", name: "SpecificAdvanceOrCreditDirectorsGroupingDimension.domain" };

const SPECIFIC_GUARANTEE_DOMAIN = { prefix: "direp", name: "SpecificGuaranteeDirectorsGroupingDimension.domain" };

const CONTROLLING_PARTY_DOMAIN = {
  prefix: "core",
  name: "ParentEntityOrControllingPartyAndUltimateControllingPartyGroupingDimension.domain",
};

export const MEMBERS = {
  welsh: { prefix: "lang", name: "Welsh" },
  financialGuarantees: { prefix: "core", name: "FinancialGuarantees" },
  otherContingentLiabilities: { prefix: "core", name: "OtherProvisionsContingentLiabilities" },
  microEntities: { prefix: "bus", name: "Micro-entities" },
  smallEntities: { prefix: "bus", name: "SmallEntities" },
  privateLimitedCompanyLtd: { prefix: "bus", name: "PrivateLimitedCompanyLtd" },
  englandWales: { prefix: "countries", name: "EnglandWales" },
  scotland: { prefix: "countries", name: "Scotland" },
  northernIreland: { prefix: "countries", name: "NorthernIreland" },
  smallCompaniesRegimeForAccounts: { prefix: "bus", name: "SmallCompaniesRegimeForAccounts" },
  auditExemptNoAccountantsReport: { prefix: "bus", name: "AuditExempt-NoAccountantsReport" },
  auditExemptWithAccountantsReport: { prefix: "bus", name: "AuditExemptWithAccountantsReport" },
  fullAccounts: { prefix: "bus", name: "FullAccounts" },
  filletedAccounts: { prefix: "bus", name: "FilletedAccounts" },
  shareCapital: { prefix: "core", name: "ShareCapital" },
  neverTraded: { prefix: "bus", name: "EntityHasNeverTraded" },
  noLongerTrading: { prefix: "bus", name: "EntityNoLongerTradingButTradedInPast" },
  ordinaryShares: { prefix: "bus", name: "OrdinaryShareClass1" },
  preferenceShares: { prefix: "bus", name: "PreferenceShareClass1" },
  deferredShares: { prefix: "bus", name: "DeferredShareClass1" },
  otherShares: { prefix: "bus", name: "OtherShareClass1" },
  retainedEarningsAccumulatedLosses: { prefix: "core", name: "RetainedEarningsAccumulatedLosses" },
  withinOneYear: { prefix: "core", name: "WithinOneYear" },
  afterOneYear: { prefix: "core", name: "AfterOneYear" },
  moreThanFiveYears: { prefix: "core", name: "MoreThanFiveYears" },
  exceptional: { prefix: "core", name: "Exceptional" },
  currentFinancialInstruments: { prefix: "core", name: "CurrentFinancialInstruments" },
  ukTax: { prefix: "core", name: "UKTax" },
  landBuildings: { prefix: "core", name: "LandBuildings" },
  plantMachinery: { prefix: "core", name: "PlantMachinery" },
  furnitureFittings: { prefix: "core", name: "FurnitureFittings" },
  computerEquipment: { prefix: "core", name: "ComputerEquipment" },
  motorVehicles: { prefix: "core", name: "MotorVehicles" },
  registeredOffice: { prefix: "bus", name: "RegisteredOffice" },
  poundSterling: { prefix: "curr", name: "PoundSterling" },
};

const STATEMENT_TEXT = {
  statementAuditExemptionSection480:
    "The company is entitled to exemption from audit under section 480 of the Companies Act 2006 relating to dormant companies.",
  statementAuditExemptionSection477:
    "The company is entitled to exemption from audit under section 477 of the Companies Act 2006 relating to small companies.",
  statementMembersNotRequiredAudit:
    "The members have not required the company to obtain an audit in accordance with section 476 of the Companies Act 2006.",
  statementDirectorsResponsibilities:
    "The directors acknowledge their responsibilities for complying with the requirements of the Companies Act 2006 with respect to accounting records and the preparation of accounts.",
  statementMicroEntityProvisions:
    "These accounts have been prepared in accordance with the provisions applicable to companies subject to the micro-entities regime and delivered in accordance with the provisions applicable to companies subject to the small companies regime.",
  statementSmallCompaniesRegimeAccounts:
    "These accounts have been prepared and delivered in accordance with the provisions applicable to companies subject to the small companies regime.",
  statementSmallCompaniesRegimeDirectorsReport:
    "This report has been prepared in accordance with the provisions applicable to companies entitled to the small companies regime.",
  statementProfitAndLossNotDelivered:
    "The directors have elected not to deliver a copy of the profit and loss account to the registrar of companies in accordance with section 444(5A) of the Companies Act 2006.",
};

export function qname(concept) {
  return `${concept.prefix}:${concept.name}`;
}

export function previousDay(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function sameDayOneYearEarlier(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Build the xbrli contexts an accounts document needs: one duration context for the current
 * period, one instant context for the current balance sheet date (period end), one instant
 * context for the period start (StartDateForPeriodCoveredByReport is itself an instant-typed
 * fact), and, when comparatives are supplied, a prior-year instant context and a prior-year
 * duration context.
 *
 * @param {object} input - periodStart, periodEnd, companyNumber, and optionally priorBalanceSheetDate and priorPeriodStart
 * @param {object} [options]
 * @param {boolean} [options.includePriorInstant] - defaults to whether input.balanceSheet.prior is present
 * @param {boolean} [options.includePriorPeriod] - add the prior-year duration context (profit and loss comparatives)
 * @param {boolean} [options.priorPeriodFactsAreDimensioned] - the prior-year duration is only the base of dimensioned contexts: its period is returned in periodXml and its plain context is not written
 * @returns {{xml: string, refs: object, entityIdentifierXml: string, periodXml: Record<string,string>}}
 */
export function buildContexts(input, options = {}) {
  const {
    includePriorInstant = Boolean(input.balanceSheet?.prior),
    includePriorPeriod = false,
    priorPeriodFactsAreDimensioned = false,
  } = options;
  const currentYear = input.periodEnd.slice(0, 4);
  const refs = {
    current: `y${currentYear}`,
    currentInstant: `e${currentYear}`,
    periodStartInstant: `p${currentYear}`,
  };

  const entityIdentifierXml = `<xbrli:identifier scheme="http://www.companieshouse.gov.uk/">${escapeXmlText(input.companyNumber)}</xbrli:identifier>`;

  const periodXml = {
    [refs.current]: `<xbrli:period><xbrli:startDate>${input.periodStart}</xbrli:startDate><xbrli:endDate>${input.periodEnd}</xbrli:endDate></xbrli:period>`,
    [refs.currentInstant]: `<xbrli:period><xbrli:instant>${input.periodEnd}</xbrli:instant></xbrli:period>`,
    [refs.periodStartInstant]: `<xbrli:period><xbrli:instant>${input.periodStart}</xbrli:instant></xbrli:period>`,
  };

  const priorBalanceSheetDate = input.priorBalanceSheetDate || previousDay(input.periodStart);
  const priorYear = priorBalanceSheetDate.slice(0, 4);
  if ((includePriorInstant || includePriorPeriod) && priorYear === currentYear) {
    throw new Error(`The prior period ends in ${priorYear}, the same year as the current period, so their context ids would collide`);
  }
  if (includePriorInstant) {
    refs.priorInstant = `e${priorYear}`;
    periodXml[refs.priorInstant] = `<xbrli:period><xbrli:instant>${priorBalanceSheetDate}</xbrli:instant></xbrli:period>`;
  }
  if (includePriorPeriod) {
    const priorPeriodStart = input.priorPeriodStart || sameDayOneYearEarlier(input.periodStart);
    refs.prior = `y${priorYear}`;
    periodXml[refs.prior] =
      `<xbrli:period><xbrli:startDate>${priorPeriodStart}</xbrli:startDate><xbrli:endDate>${priorBalanceSheetDate}</xbrli:endDate></xbrli:period>`;
  }

  const contextsXml = Object.entries(periodXml)
    .filter(([id]) => !(priorPeriodFactsAreDimensioned && id === refs.prior))
    .map(([id, period]) => `<xbrli:context id="${id}"><xbrli:entity>${entityIdentifierXml}</xbrli:entity>${period}</xbrli:context>`)
    .join("");

  return { xml: contextsXml, refs, entityIdentifierXml, periodXml };
}

// The Inline XBRL transformation registry 2 namespace. Companies House and HMRC both accept it,
// and it carries the two transforms a printed set of accounts needs: figures with thousands
// separators and dates written out in English.
// eslint-disable-next-line sonarjs/no-clear-text-protocols -- transformation registry namespace, compared byte for byte, not fetched
export const IXT2_NAMESPACE = "http://www.xbrl.org/inlineXBRL/transformation/2011-07-31";
export const NUMBER_FORMAT = "ixt2:numdotdecimal";
export const DATE_FORMAT = "ixt2:datedaymonthyearen";
// A Welsh document writes a tagged date as numbers, because registry 2 reads month names in English only.
export const WELSH_DATE_FORMAT = "ixt2:datedaymonthyear";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Format a value as whole units with thousands separators, matching decimals="0" and the
 * ixt2:numdotdecimal transform. Returns the magnitude; callers add sign="-" to the ix:nonFraction
 * tag when the underlying figure is negative, and show the brackets outside the tag.
 * @param {number} value
 * @returns {string}
 */
export function formatMonetary(value) {
  return Math.round(Math.abs(value)).toLocaleString("en-GB");
}

/**
 * A nominal value per share as printed accounts write it: whole pounds plain, otherwise at least two decimals.
 * @param {number} value - pounds per share
 * @returns {string} e.g. "1", "0.20", "0.001"
 */
export function formatNominalValue(value) {
  if (Number.isInteger(value)) return String(value);
  const text = String(value);
  const decimals = text.includes(".") ? text.split(".")[1].length : 0;
  return value.toFixed(Math.max(2, decimals));
}

/**
 * An ISO date as printed accounts write it, the form ixt2:datedaymonthyearen reads back.
 * @param {string} isoDate
 * @returns {string} e.g. "31 December 2025"
 */
export function displayDate(isoDate) {
  if (buildingWelshAccounts()) return welshDisplayDate(isoDate);
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

function isOneYearPeriod(periodStart, periodEnd) {
  const start = new Date(`${periodStart}T00:00:00Z`);
  start.setUTCFullYear(start.getUTCFullYear() + 1);
  return previousDay(start.toISOString().slice(0, 10)) === periodEnd;
}

/**
 * "year" for a period of exactly one year, "period" otherwise, in the document's language.
 * @param {string} periodStart
 * @param {string} periodEnd
 * @returns {string}
 */
export function periodSpanWord(periodStart, periodEnd) {
  return accountsText(isOneYearPeriod(periodStart, periodEnd) ? "year" : "period");
}

/**
 * The employees note: the average number of employees in the period and, when the request gives it,
 * in the previous period, on the prior-year duration context.
 * @param {{periodStart: string, periodEnd: string, averageNumberOfEmployees: number, priorAverageNumberOfEmployees?: number}} input
 * @param {{current: string, prior?: string}} refs
 */
export function employeesNote(input, refs) {
  const count = (contextRef, value) =>
    `<ix:nonFraction name="${qname(CONCEPTS.averageNumberEmployeesDuringPeriod)}" contextRef="${contextRef}" unitRef="pure" decimals="0" format="${NUMBER_FORMAT}">${formatMonetary(value)}</ix:nonFraction>`;
  const paragraphs = [
    accountsText("The average number of employees during the {span} was {count}.", {
      span: escapeXmlText(periodSpanWord(input.periodStart, input.periodEnd)),
      count: count(refs.current, input.averageNumberOfEmployees),
    }),
  ];
  if (input.priorAverageNumberOfEmployees !== undefined) {
    paragraphs.push(
      accountsText("The average number of employees in the previous period was {count}.", {
        count: count(refs.prior, input.priorAverageNumberOfEmployees),
      }),
    );
  }
  return { title: accountsText("Employees"), html: paragraphs.map((text) => `<p>${text}</p>`).join("") };
}

/**
 * "year ended 31 December 2025" for a period of exactly one year, "period ended ..." otherwise.
 * @param {string} periodStart
 * @param {string} periodEnd
 * @returns {string}
 */
export function periodEndedPhrase(periodStart, periodEnd) {
  return isOneYearPeriod(periodStart, periodEnd)
    ? accountsText("year ended {date}", { date: displayDate(periodEnd) })
    : accountsText("period ended {date}", { date: displayDate(periodEnd) });
}

/**
 * Render one of the fixed-wording statements as a tagged ix:nonNumeric fact. The wording is fixed
 * (the page never lets a user edit it), matching the phrase checks Companies House runs on each
 * statement.
 * @param {keyof typeof STATEMENT_TEXT} key
 * @param {string} contextRef
 * @returns {string}
 */
export function renderStatement(key, contextRef) {
  const concept = CONCEPTS[key];
  const text = accountsText(STATEMENT_TEXT[key]);
  return `<ix:nonNumeric name="${qname(concept)}" contextRef="${contextRef}">${escapeXmlText(text)}</ix:nonNumeric>`;
}

export function renderFixedFact(conceptKey, contextRef) {
  return `<ix:nonNumeric name="${qname(CONCEPTS[conceptKey])}" contextRef="${contextRef}"></ix:nonNumeric>`;
}

export function renderTextFact(conceptKey, contextRef, text) {
  return `<ix:nonNumeric name="${qname(CONCEPTS[conceptKey])}" contextRef="${contextRef}">${escapeXmlText(text)}</ix:nonNumeric>`;
}

export const GOING_CONCERN_BASES = ["going-concern", "material-uncertainty", "not-going-concern"];

export const GOING_CONCERN_BASIS_TEXT =
  "These financial statements have been prepared on the going concern basis. The directors have considered information about the company's future covering at least 12 months from the date they approved these financial statements.";

const GOING_CONCERN_UNCERTAINTY_TEXT =
  "The directors are aware of material uncertainties that may cast significant doubt on the company's ability to continue as a going concern: {uncertainty}";

const NOT_GOING_CONCERN_TEXT =
  "These financial statements have not been prepared on the going concern basis, because the directors do not regard the company as a going concern: {reason}";

const NOT_GOING_CONCERN_PREPARATION_BASIS_TEXT = "They have been prepared on this basis: {basis}";

/**
 * The going concern paragraphs of the accounting policies note, from the director's answer. On the
 * going concern basis the basis is stated, with the confirmation that the directors looked at least
 * 12 months ahead (FRS 102 3.8A, which Section 1A requires at 1AC.2C; FRS 105 3.3; Schedule 1
 * paragraph 11). A material uncertainty follows it in the director's words (FRS 102 3.9, first
 * sentence), tagged as the uncertainties over going concern status; with no uncertainty the
 * director's words, when given, are the judgements made in the assessment, tagged as the going
 * concern statement. The basis is a hidden true fact. Accounts not prepared on the going concern basis say so, with the reason the company is not
 * a going concern, tagged, and the basis they are prepared on (FRS 102 3.9, second sentence;
 * FRS 105 3.9), and the basis fact is false.
 * @param {{goingConcernBasis?: string, goingConcernStatement?: string, goingConcernPreparationBasis?: string}} input
 * @param {string} contextRef - the current period's context
 * @returns {{html: string, hiddenFact: string}|null} null when the input carries no answer
 */
export function goingConcernParagraphs(input, contextRef) {
  const { goingConcernBasis, goingConcernStatement, goingConcernPreparationBasis } = input;
  if (!goingConcernBasis) {
    if (goingConcernStatement) throw new Error("goingConcernStatement needs goingConcernBasis");
    return null;
  }
  if (!GOING_CONCERN_BASES.includes(goingConcernBasis)) {
    throw new Error(`goingConcernBasis must be one of ${GOING_CONCERN_BASES.join(", ")}`);
  }
  if (goingConcernBasis === "material-uncertainty" && !goingConcernStatement) {
    throw new Error("A material uncertainty needs goingConcernStatement to describe it");
  }
  if (goingConcernBasis === "not-going-concern") {
    if (!goingConcernStatement || !goingConcernPreparationBasis) {
      throw new Error("Accounts not prepared on the going concern basis need goingConcernStatement and goingConcernPreparationBasis");
    }
    const reason = renderTextFact("descriptionWhyNotGoingConcern", contextRef, goingConcernStatement);
    return {
      html: [
        `<p>${escapeXmlText(accountsText(NOT_GOING_CONCERN_TEXT)).replace("{reason}", reason)}</p>`,
        `<p>${escapeXmlText(accountsText(NOT_GOING_CONCERN_PREPARATION_BASIS_TEXT)).replace("{basis}", escapeXmlText(goingConcernPreparationBasis))}</p>`,
      ].join("\n"),
      hiddenFact: renderTextFact("preparedOnGoingConcernBasis", contextRef, "false"),
    };
  }
  if (goingConcernPreparationBasis) throw new Error("goingConcernPreparationBasis is for accounts not prepared on the going concern basis");
  const paragraphs = [`<p>${escapeXmlText(accountsText(GOING_CONCERN_BASIS_TEXT))}</p>`];
  if (goingConcernBasis === "material-uncertainty") {
    const uncertainty = renderTextFact("descriptionWhyNotGoingConcern", contextRef, goingConcernStatement);
    paragraphs.push(`<p>${escapeXmlText(accountsText(GOING_CONCERN_UNCERTAINTY_TEXT)).replace("{uncertainty}", uncertainty)}</p>`);
  } else if (goingConcernStatement) {
    paragraphs.push(`<p>${renderTextFact("descriptionGoingConcernStatus", contextRef, goingConcernStatement)}</p>`);
  }
  return { html: paragraphs.join("\n"), hiddenFact: renderTextFact("preparedOnGoingConcernBasis", contextRef, "true") };
}

/**
 * The director's going concern answer from an accounts filing request: the accounts are prepared on
 * the going concern basis, on it with a material uncertainty that the statement describes, or not
 * on it, with the reason in the statement and the basis used in the preparation basis.
 * @param {{basis: unknown, statement: unknown, preparationBasis: unknown}} answer - the request's goingConcernBasis, goingConcernStatement and goingConcernPreparationBasis
 * @param {string} prefix - where the fields sit in the body, "" or "smallCompany."
 * @param {string[]} errorMessages - validation messages are appended here
 * @returns {{goingConcernBasis?: string, goingConcernStatement?: string, goingConcernPreparationBasis?: string}}
 */
export function readGoingConcern({ basis, statement, preparationBasis }, prefix, errorMessages) {
  if (!GOING_CONCERN_BASES.includes(basis)) {
    errorMessages.push(
      `Missing or invalid ${prefix}goingConcernBasis - the director must confirm the accounts are prepared on the going concern basis (going-concern), describe a material uncertainty (material-uncertainty), or say they are not prepared on it (not-going-concern)`,
    );
  }
  const textOf = (value, field) => {
    if (value !== undefined && value !== null && typeof value !== "string") errorMessages.push(`Invalid ${prefix}${field} - must be text`);
    return typeof value === "string" ? value.trim() : "";
  };
  const text = textOf(statement, "goingConcernStatement");
  const preparation = textOf(preparationBasis, "goingConcernPreparationBasis");
  if (basis === "material-uncertainty" && !text) {
    errorMessages.push(`Missing ${prefix}goingConcernStatement - describe the material uncertainty`);
  }
  if (basis === "not-going-concern") {
    if (!text) errorMessages.push(`Missing ${prefix}goingConcernStatement - say why the company is not regarded as a going concern`);
    if (!preparation) errorMessages.push(`Missing ${prefix}goingConcernPreparationBasis - say the basis the accounts are prepared on`);
  } else if (preparation) {
    errorMessages.push(
      `Invalid ${prefix}goingConcernPreparationBasis - only accounts not prepared on the going concern basis state another basis`,
    );
  }
  return {
    ...(GOING_CONCERN_BASES.includes(basis) ? { goingConcernBasis: basis } : {}),
    ...(text ? { goingConcernStatement: text } : {}),
    ...(preparation && basis === "not-going-concern" ? { goingConcernPreparationBasis: preparation } : {}),
  };
}

// The items of the note on financial commitments, guarantees and contingencies not in the balance
// sheet (Schedule 1 paragraph 57; FRS 105 6.2): each kind a list of descriptions and amounts, its
// total tagged with the concepts of the FRC taxonomy where it has one; guarantees and other
// contingencies are members of the contingent liabilities classes.
const COMMITMENT_ITEMS = [
  {
    field: "financialCommitments",
    label: "Financial commitments not included in the balance sheet",
    amountConcept: "financialCommitments",
    descriptionConcept: "descriptionFinancialCommitments",
  },
  {
    field: "capitalCommitments",
    label: "Capital commitments not included in the balance sheet",
    amountConcept: "capitalCommitments",
    descriptionConcept: "descriptionCapitalCommitments",
  },
  // Shown apart (Schedule 1 paragraph 57(3) and (4)); the FRC 2026 taxonomy has no concept for
  // them, so they print untagged, always as a list, which a revision reads them back by.
  { field: "pensionCommitments", label: "Pension commitments not included in the balance sheet" },
  { field: "groupUndertakingCommitments", label: "Commitments to group undertakings" },
  {
    field: "participatingInterestCommitments",
    label: "Commitments to undertakings in which the company has a participating interest",
  },
  {
    field: "guarantees",
    label: "Guarantees given by the company",
    amountConcept: "contingentLiabilities",
    descriptionConcept: "descriptionContingentLiabilities",
    member: "financialGuarantees",
  },
  {
    field: "contingencies",
    label: "Contingent liabilities",
    amountConcept: "contingentLiabilities",
    descriptionConcept: "descriptionContingentLiabilities",
    member: "otherContingentLiabilities",
    amountOptional: true,
  },
];

export const COMMITMENT_FIELDS = COMMITMENT_ITEMS.map(({ field }) => field);

/**
 * The commitments, guarantees, contingencies and off-balance sheet arrangements of an accounts
 * request: each of financialCommitments, capitalCommitments, pensionCommitments,
 * groupUndertakingCommitments, participatingInterestCommitments, guarantees and contingencies a list
 * of {description, amount} in whole pounds, the amount of a contingency optional; securityGiven, the
 * nature and form of any security the company gave for them; and offBalanceSheetArrangements. Undefined when the request gives none.
 * @param {unknown} value
 * @param {string} label - the request path, "commitments" or "smallCompany.commitments"
 * @param {string[]} errorMessages - validation messages are appended here
 * @returns {object|undefined}
 */
export function readCommitments(value, label, errorMessages) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    errorMessages.push(`Invalid ${label} - must be an object`);
    return undefined;
  }
  const commitments = {};
  for (const { field, amountOptional } of COMMITMENT_ITEMS) {
    const list = value[field];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list) || list.length === 0) {
      errorMessages.push(`Invalid ${label}.${field} - must be a list of at least one {description, amount}`);
      continue;
    }
    commitments[field] = list.map((item, index) => readCommitmentItem(item, `${label}.${field}[${index}]`, amountOptional, errorMessages));
  }
  for (const field of ["securityGiven"]) {
    if (value[field] === undefined || value[field] === null) continue;
    const text = typeof value[field] === "string" ? value[field].trim() : "";
    if (!text) errorMessages.push(`${label}.${field} must be text`);
    else if (text.length > MAX_ADVANCE_TERMS_LENGTH)
      errorMessages.push(`${label}.${field} must be at most ${MAX_ADVANCE_TERMS_LENGTH} characters`);
    commitments[field] = text;
  }
  if (value.offBalanceSheetArrangements !== undefined && value.offBalanceSheetArrangements !== null) {
    const arrangements = typeof value.offBalanceSheetArrangements === "string" ? value.offBalanceSheetArrangements.trim() : "";
    if (!arrangements) errorMessages.push(`${label}.offBalanceSheetArrangements must be text`);
    else if (arrangements.length > MAX_ADVANCE_TERMS_LENGTH) {
      errorMessages.push(`${label}.offBalanceSheetArrangements must be at most ${MAX_ADVANCE_TERMS_LENGTH} characters`);
    }
    commitments.offBalanceSheetArrangements = arrangements;
  }
  return Object.keys(commitments).length ? commitments : undefined;
}

// One item of a kind of commitment: its description, and its amount in whole pounds, which a
// contingency may leave out.
function readCommitmentItem(item, path, amountOptional, errorMessages) {
  const description = typeof item?.description === "string" ? item.description.trim() : "";
  const amount = Number(item?.amount);
  const noAmount = item?.amount === undefined || item?.amount === null;
  if (!description) errorMessages.push(`Missing ${path}.description`);
  else if (description.length > MAX_ADVANCE_TERMS_LENGTH) {
    errorMessages.push(`${path}.description must be at most ${MAX_ADVANCE_TERMS_LENGTH} characters`);
  }
  if (noAmount ? !amountOptional : !Number.isInteger(amount) || amount < 0) {
    errorMessages.push(`${path}.amount must be a whole number of pounds, not negative`);
  }
  return noAmount && amountOptional ? { description } : { description, amount };
}

// The items of a kind given more than one, each with its own amount, as a list after the tagged
// total and descriptions; the class names the kind, which a revision reads them back by.
function commitmentItemsList(field, list) {
  const items = list.map((item) =>
    item.amount === undefined
      ? `<li>${escapeXmlText(item.description)}</li>`
      : `<li>${escapeXmlText(item.description)}: £${formatMonetary(item.amount)}</li>`,
  );
  return `\n<ul class="commitment-items commitment-${field}">\n${items.join("\n")}\n</ul>`;
}

/**
 * The note on financial commitments, guarantees and contingencies not in the balance sheet
 * (Schedule 1 paragraph 57; FRS 105 6.2), and the note on off-balance sheet arrangements (Companies
 * Act 2006 section 410A; FRS 105 6.2), each only when the director gives an item for it. Each
 * kind's total is tagged at the balance sheet date and its descriptions over the period; a kind with
 * several items lists each with its amount.
 * @param {object} note
 * @param {object} [note.commitments] - readCommitments' answer
 * @returns {Array<{title: string, html: string}>}
 */
export function commitmentsNotes({ commitments, refs, entityIdentifierXml, periodXml, additionalContexts }) {
  if (!commitments) return [];
  const notes = [];
  const items = COMMITMENT_ITEMS.filter(({ field }) => commitments[field]);
  if (items.length || commitments.securityGiven) {
    const contextFor = (periodKey, member) =>
      member
        ? buildDimensionedContext({
            additionalContexts,
            entityIdentifierXml,
            periodXml: periodXml[periodKey],
            dimensionXml: dimensionMemberXml(DIMENSIONS.contingentLiabilitiesClasses, MEMBERS[member]),
            id: `${periodKey}-${member}`,
          })
        : periodKey;
    const totalOf = (list) => list.reduce((sum, item) => sum + (item.amount ?? 0), 0);
    const paragraphs = items.map(({ field, label, amountConcept, descriptionConcept, member }) => {
      const list = commitments[field];
      const amountGiven = list.some((item) => item.amount !== undefined);
      const labelText = escapeXmlText(accountsText(label));
      if (!amountConcept) {
        const total = amountGiven
          ? accountsText("{label}: £{amount}.", { label: labelText, amount: formatMonetary(totalOf(list)) })
          : `${labelText}:`;
        return `<p>${total}</p>${commitmentItemsList(field, list)}`;
      }
      const descriptionFact = renderTextFact(
        descriptionConcept,
        contextFor(refs.current, member),
        list.map((item) => item.description).join(" "),
      );
      const summary = amountGiven
        ? accountsText("{label}: £{amount}. {description}", {
            label: labelText,
            amount: renderMonetaryFact(amountConcept, contextFor(refs.currentInstant, member), "GBP", totalOf(list)),
            description: descriptionFact,
          })
        : accountsText("{label}: {description}", { label: labelText, description: descriptionFact });
      return `<p>${summary}</p>${list.length > 1 ? commitmentItemsList(field, list) : ""}`;
    });
    // The total of them all (Schedule 1 paragraph 57(1)) when two or more kinds are given; no concept of the taxonomy holds it.
    const kindsWithAmounts = items.filter(({ field }) => commitments[field].some((item) => item.amount !== undefined));
    if (kindsWithAmounts.length >= 2) {
      const total = kindsWithAmounts.reduce((sum, { field }) => sum + totalOf(commitments[field]), 0);
      paragraphs.push(
        `<p class="commitments-total">${accountsText("Total of the financial commitments, guarantees and contingencies not included in the balance sheet: £{amount}.", { amount: formatMonetary(total) })}</p>`,
      );
    }
    if (commitments.securityGiven) {
      paragraphs.push(
        `<p class="commitments-security">${accountsText("Security given for them: {security}", { security: escapeXmlText(commitments.securityGiven) })}</p>`,
      );
    }
    notes.push({ title: accountsText("Financial commitments, guarantees and contingencies"), html: paragraphs.join("\n") });
  }
  if (commitments.offBalanceSheetArrangements) {
    notes.push({
      title: accountsText("Off-balance sheet arrangements"),
      html: `<p>${renderTextFact("descriptionOffBalanceSheetArrangements", refs.current, commitments.offBalanceSheetArrangements)}</p>`,
    });
  }
  return notes;
}

export const PRODUCTION_SOFTWARE_NAME = "DIY Accounting Submit";

let cachedPackageVersion;

export function packageVersion() {
  if (!cachedPackageVersion) {
    const packagePath = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json");
    cachedPackageVersion = JSON.parse(readFileSync(packagePath, "utf8")).version;
  }
  return cachedPackageVersion;
}

/**
 * The hidden facts that name the software that produced the document, in the current period's context.
 * @param {string} contextRef
 * @returns {string[]}
 */
export function renderProductionSoftwareFacts(contextRef) {
  return [
    renderTextFact("nameProductionSoftware", contextRef, PRODUCTION_SOFTWARE_NAME),
    renderTextFact("versionProductionSoftware", contextRef, packageVersion()),
  ];
}

/**
 * The hidden facts that state the report's period, language and currency. Each sits on the
 * context where its dimension takes a non-default member: the plain current period for the report
 * period and language, and a sterling context for the currency.
 * @returns {string[]}
 */
export function renderReportHeaderFacts({ refs, entityIdentifierXml, periodXml, additionalContexts }) {
  // A Welsh report names its language with the Welsh member, as the accounts TIS requires; an
  // English report states the language with no dimension, which is English.
  const languageContextRef = buildingWelshAccounts()
    ? buildDimensionedContext({
        additionalContexts,
        entityIdentifierXml,
        periodXml: periodXml[refs.current],
        dimensionXml: dimensionMemberXml(DIMENSIONS.languages, MEMBERS.welsh),
        id: `${refs.current}-language`,
      })
    : refs.current;
  const sterlingContextRef = buildDimensionedContext({
    additionalContexts,
    entityIdentifierXml,
    periodXml: periodXml[refs.current],
    dimensionXml: dimensionMemberXml(DIMENSIONS.currencies, MEMBERS.poundSterling),
    id: `${refs.current}-currency`,
  });
  return [
    renderFixedFact("reportPeriod", refs.current),
    renderFixedFact("reportPrincipalLanguage", languageContextRef),
    renderFixedFact("principalCurrencyUsedInBusinessReport", sterlingContextRef),
  ];
}

export function renderDateFact(conceptKey, contextRef, isoDate) {
  if (buildingWelshAccounts()) {
    const [year, month, day] = isoDate.split("-");
    return `<ix:nonNumeric name="${qname(CONCEPTS[conceptKey])}" contextRef="${contextRef}" format="${WELSH_DATE_FORMAT}">${day}/${month}/${year}</ix:nonNumeric>`;
  }
  return `<ix:nonNumeric name="${qname(CONCEPTS[conceptKey])}" contextRef="${contextRef}" format="${DATE_FORMAT}">${displayDate(isoDate)}</ix:nonNumeric>`;
}

export function renderMonetaryFact(conceptKey, contextRef, unitRef, value) {
  const signAttribute = value < 0 ? ' sign="-"' : "";
  return `<ix:nonFraction name="${qname(CONCEPTS[conceptKey])}" contextRef="${contextRef}" unitRef="${unitRef}" decimals="0" format="${NUMBER_FORMAT}"${signAttribute}>${formatMonetary(value)}</ix:nonFraction>`;
}

/**
 * The member of AccountsStatusDimension: audit exempt with an accountants' report when the request
 * carries one, without otherwise.
 * @param {{accountantsReport?: object}} input
 */
export function accountsStatusMember(input) {
  return input.accountantsReport ? MEMBERS.auditExemptWithAccountantsReport : MEMBERS.auditExemptNoAccountantsReport;
}

/**
 * A typed dimension member, as the controlling party dimension takes.
 * @param {{prefix: string, name: string}} dimension
 * @param {{prefix: string, name: string}} domainElement
 * @param {string|number} value
 */
function typedMemberXml(dimension, domainElement, value) {
  return `<xbrldi:typedMember dimension="${qname(dimension)}"><${qname(domainElement)}>${escapeXmlText(String(value))}</${qname(domainElement)}></xbrldi:typedMember>`;
}

/**
 * The controlling party context and its hidden facts: whether the party is the ultimate controlling
 * party and, when the party is named, its name. A named party is shown by controllingPartyNote.
 * @returns {{facts: string[], contextRef: string}}
 */
export function renderControllingPartyFacts({ controllingParty, refs, entityIdentifierXml, periodXml, additionalContexts }) {
  const contextRef = buildDimensionedContext({
    additionalContexts,
    entityIdentifierXml,
    periodXml: periodXml[refs.current],
    dimensionXml: typedMemberXml(DIMENSIONS.controllingPartyGrouping, CONTROLLING_PARTY_DOMAIN, 1),
    id: `${refs.current}-controlling-party-1`,
  });
  return {
    contextRef,
    facts: [renderTextFact("controllingPartyIsUltimate", contextRef, controllingParty.ultimate ? "true" : "false")],
  };
}

/**
 * The note on the controlling party. A named party is tagged in the sentence.
 * @returns {{title: string, html: string}}
 */
export function controllingPartyNote({ controllingParty, contextRef }) {
  if (!controllingParty.name) {
    return {
      title: accountsText("Controlling party"),
      html: `<p>${accountsText(
        "The company has no ultimate controlling party. It is owned by its directors, and there is no single controlling party.",
      )}</p>`,
    };
  }
  const sentence = controllingParty.ultimate
    ? "The company's ultimate controlling party is {name}."
    : "The company's controlling party is {name}.";
  return {
    title: accountsText("Controlling party"),
    html: `<p>${accountsText(sentence, { name: renderTextFact("nameControllingParty", contextRef, controllingParty.name) })}</p>`,
  };
}

// The message the accounts route gives for each finding of the shared advances rules, under the
// request path of the rows.
function advanceFindingMessage(finding, label) {
  const row = `${label}[${finding.index}]`;
  switch (finding.rule) {
    case "too-many-rows":
      return `${label} lists ${finding.total} rows: the note holds at most ${MAX_DIRECTORS_ADVANCES}, one for each director`;
    case "name-missing":
      return `${row}.name is required`;
    case "name-too-long":
      return `${row}.name must be at most ${MAX_ADVANCE_NAME_LENGTH} characters`;
    case "figure":
      return `${row}.${finding.field} must be a whole number of pounds, not negative`;
    case "terms-missing":
      return `${row}.terms is required: state the interest rate and the main conditions`;
    case "terms-too-long":
      return `${row}.terms must be at most ${MAX_ADVANCE_TERMS_LENGTH} characters`;
    case "arithmetic":
      return finding.writtenOffOrWaived
        ? `${row}.balanceAtEnd must equal balanceAtStart plus advanced less repaid, writtenOff and waived`
        : `${row}.balanceAtEnd must equal balanceAtStart plus advanced less repaid`;

    case "same-director":
      return `${row}.name names ${finding.name} again: give each director one row, with the amounts of all their advances added together`;
    case "not-a-director":
      return `${row} names ${finding.name}, who is not among the directors of these accounts: add them to the directors`;
    case "not-the-signer":
      return `${row} names ${finding.name}: on micro-entity accounts an advance names the director who signs the accounts, ${finding.signer}`;
    default:
      return `${label} balanceAtEnd (${finding.total}) must equal balanceSheet.currentYear.amountsOwedByDirectors`;
  }
}

// The message the accounts route gives for each finding of the shared guarantees rules, under the
// request path of the list.
function guaranteeFindingMessage(finding, label) {
  const row = `${label}[${finding.index}]`;
  switch (finding.rule) {
    case "guarantee-name-missing":
      return `${row}.name is required`;
    case "guarantee-terms-missing":
      return `${row}.terms is required: state the main terms of the guarantee`;
    case "guarantee-terms-too-long":
      return `${row}.terms must be at most ${MAX_ADVANCE_TERMS_LENGTH} characters`;
    case "guarantee-figure":
      return `${row}.${finding.field} must be a whole number of pounds, not negative`;
    case "too-many-guarantees":
      return `${label} lists more than ${MAX_DIRECTORS_GUARANTEES} guarantees for ${finding.name}`;
    case "guarantee-not-a-director":
      return `${row} names ${finding.name}, who is not among the directors of these accounts: add them to the directors`;
    default:
      return `${row} names ${finding.name}: on micro-entity accounts a guarantee names the director who signs the accounts, ${finding.signer}`;
  }
}

/**
 * The problems in the guarantees given for directors, by the rules the accounts forms share.
 * @param {Array<{name: string, terms: string, maximumLiability: number, amountPaid?: number}>} directorsGuarantees
 * @param {{directorNames?: string[], signerName?: string}} [accounts]
 * @returns {string[]}
 */
export function directorsGuaranteesProblems(directorsGuarantees, accounts) {
  return directorsGuaranteesFindings(directorsGuarantees, accounts).map((finding) =>
    guaranteeFindingMessage(finding, "directorsGuarantees"),
  );
}

/**
 * The guarantees given for directors of a request body, trimmed, or undefined when the body carries
 * none. Pushes what is wrong with them to errorMessages.
 * @param {unknown} values
 * @param {string} label - the request path, e.g. "smallCompany.directorsGuarantees"
 * @param {string[]} errorMessages
 * @param {{directorNames?: string[], signerName?: string}} accounts - the directors each guarantee is for one of, or the director who signs micro-entity accounts
 */
export function readDirectorsGuarantees(values, label, errorMessages, accounts) {
  if (values === undefined || values === null) return undefined;
  if (!Array.isArray(values)) {
    errorMessages.push(`${label} must be a list`);
    return undefined;
  }
  const rows = values.map((row) => ({
    name: typeof row?.name === "string" ? row.name.trim() : "",
    terms: typeof row?.terms === "string" ? row.terms.trim() : "",
    maximumLiability: Number(row?.maximumLiability),
    ...(row?.amountPaid === undefined || row.amountPaid === null ? {} : { amountPaid: Number(row.amountPaid) }),
  }));
  for (const finding of directorsGuaranteesFindings(rows, accounts)) errorMessages.push(guaranteeFindingMessage(finding, label));
  return rows;
}

/**
 * The problems in the advances to directors rows, by the rules the accounts forms share: at most
 * one row for each director the taxonomy can name, a name and terms within their lengths, whole
 * pounds that are not negative, and a closing balance equal to the opening balance plus the
 * advances less the repayments.
 * @param {Array<{name: string, terms: string, balanceAtStart: number, advanced: number, repaid: number, balanceAtEnd: number}>} directorsAdvances
 * @param {{directorNames?: string[], amountsOwedByDirectors?: number}} [accounts] - as directorsAdvancesFindings takes them
 * @returns {string[]}
 */
export function directorsAdvancesProblems(directorsAdvances, accounts) {
  return directorsAdvancesFindings(directorsAdvances, accounts).map((finding) => advanceFindingMessage(finding, "directorsAdvances"));
}

/**
 * The advances to directors rows of a request body, as the builders take them, or undefined when the
 * body carries none. Pushes what is wrong with them to errorMessages.
 * @param {unknown} values
 * @param {string} label - the request path, e.g. "smallCompany.directorsAdvances"
 * @param {string[]} errorMessages
 * @param {{directorNames?: string[], signerName?: string, amountsOwedByDirectors?: number}} accounts - as
 *   directorsAdvancesFindings takes them: the directors each advance is to one of, or the director
 *   who signs micro-entity accounts, and the amounts owed by directors the closing balances add up to
 */
export function readDirectorsAdvances(values, label, errorMessages, accounts) {
  if (values === undefined || values === null) return undefined;
  if (!Array.isArray(values)) {
    errorMessages.push(`${label} must be a list`);
    return undefined;
  }
  const rows = values.map((row) => ({
    name: typeof row?.name === "string" ? row.name.trim() : "",
    terms: typeof row?.terms === "string" ? row.terms.trim() : "",
    ...Object.fromEntries(DIRECTORS_ADVANCE_FIGURES.map((field) => [field, Number(row?.[field])])),
    ...Object.fromEntries(
      DIRECTORS_ADVANCE_OPTIONAL_FIGURES.filter((field) => row?.[field] !== undefined && row[field] !== null).map((field) => [
        field,
        Number(row[field]),
      ]),
    ),
  }));
  for (const finding of directorsAdvancesFindings(rows, accounts)) {
    errorMessages.push(advanceFindingMessage(finding, label));
  }
  return rows;
}

const OPTIONAL_ADVANCE_COLUMNS = { writtenOff: "Written off", waived: "Waived" };

/**
 * The note on advances, credits and guarantees to directors (Companies Act 2006 section 413): per
 * director the balance owed at the start and the end of the year, the amounts advanced and repaid
 * in it, and, when there are any, the amounts written off and waived; then each guarantee given for
 * a director, with its terms, its maximum liability and any amount paid in fulfilling it. A
 * director with a guarantee and no advance has the guarantee alone. Each amount is a tagged fact on
 * the context of the director's officer position, but for the amounts written off and waived,
 * which the FRC 2026 taxonomy has no concept for and the note prints untagged.
 * @param {object} note
 * @param {Array<{name: string, balanceAtStart: number, advanced: number, repaid: number, writtenOff?: number, waived?: number, balanceAtEnd: number}>} [note.directorsAdvances]
 * @param {Array<{name: string, terms: string, maximumLiability: number, amountPaid?: number}>} [note.directorsGuarantees]
 * @param {string[]} note.directorNames - the directors in position order: a director's position names the officer context
 * @param {{periodStart: string, priorBalanceSheetDate?: string}} note.input
 * @returns {Array<{title: string, html: string}>} the one note, or none when no director owes the company money or has a guarantee
 */
export function directorsAdvancesNotes({
  directorsAdvances = [],
  directorsGuarantees = [],
  directorNames,
  input,
  refs,
  entityIdentifierXml,
  periodXml,
  additionalContexts,
}) {
  if (directorsAdvances.length === 0 && directorsGuarantees.length === 0) return [];
  const officer = (name, label) => {
    const position = directorNames.indexOf(name) + 1;
    if (position === 0) throw new Error(`${label} names ${name}, who is not one of the directors`);
    const dimensionXml = dimensionMemberXml(DIMENSIONS.entityOfficers, { prefix: "bus", name: `Director${position}` });
    const contextIn = (period, id, extraDimensionXml = "") =>
      buildDimensionedContext({
        additionalContexts,
        entityIdentifierXml,
        periodXml: period,
        dimensionXml: dimensionXml + extraDimensionXml,
        id,
      });
    return { position, contextIn };
  };
  // A context with no dimension for a period, for the totals section 413(5) asks for: the
  // document's own context for that period when it has one, else a new one.
  const plainContext = (periodXmlValue, id) => {
    const own = Object.entries(periodXml).find(([, value]) => value === periodXmlValue)?.[0];
    if (own) return own;
    if (!additionalContexts.some((context) => context.startsWith(`<xbrli:context id="${id}">`))) {
      additionalContexts.push(
        `<xbrli:context id="${id}"><xbrli:entity>${entityIdentifierXml}</xbrli:entity>${periodXmlValue}</xbrli:context>`,
      );
    }
    return id;
  };
  const guaranteesHtml = [
    ...directorsGuaranteesHtml({ directorsGuarantees, officer, refs, periodXml }),
    ...guaranteesTotalsHtml({ directorsGuarantees, refs, periodXml, plainContext }),
  ];
  if (directorsAdvances.length === 0) {
    return [{ title: accountsText("Guarantees given for directors"), html: guaranteesHtml.join("\n") }];
  }
  const startInstantXml = `<xbrli:period><xbrli:instant>${input.priorBalanceSheetDate || previousDay(input.periodStart)}</xbrli:instant></xbrli:period>`;
  const shownOptional = DIRECTORS_ADVANCE_OPTIONAL_FIGURES.filter((field) => directorsAdvances.some((advance) => advance[field] > 0));
  const termsHtml = [];
  const rows = directorsAdvances.map((advance) => {
    const { position, contextIn } = officer(advance.name, "directorsAdvances");
    const cell = (conceptKey, contextRef, value) => recordFigure(renderMonetaryFact(conceptKey, contextRef, "GBP", value), value);
    const duringYear = buildOfficerContext({ additionalContexts, entityIdentifierXml, periodXml, refs, position });
    // The terms describe one specific advance, so their context adds the typed advance dimension to the officer's.
    const termsContext = contextIn(
      periodXml[refs.current],
      `${refs.current}-director-${position}-advance-1`,
      typedMemberXml(DIMENSIONS.specificAdvanceOrCreditDirectors, SPECIFIC_ADVANCE_DOMAIN, 1),
    );
    termsHtml.push(
      `<p>${escapeXmlText(advance.name)}: ${renderTextFact("descriptionAdvanceConditionsDirectors", termsContext, advance.terms)}</p>`,
    );
    return {
      label: advance.name,
      cells: [
        cell(
          "advancesCreditsDirectors",
          contextIn(startInstantXml, `start-${refs.currentInstant}-director-${position}`),
          advance.balanceAtStart,
        ),
        cell("advancesCreditsMadeDirectors", duringYear, advance.advanced),
        cell("advancesCreditsRepaidDirectors", duringYear, advance.repaid),
        ...shownOptional.map((field) => recordAmount(advance[field] ?? 0)),
        cell(
          "advancesCreditsDirectors",
          contextIn(periodXml[refs.currentInstant], `${refs.currentInstant}-director-${position}`),
          advance.balanceAtEnd,
        ),
      ],
    };
  });
  if (directorsAdvances.length >= 2) {
    const total = (field) => directorsAdvances.reduce((sum, advance) => sum + (advance[field] ?? 0), 0);
    const totalCell = (conceptKey, contextRef, field) =>
      recordFigure(renderMonetaryFact(conceptKey, contextRef, "GBP", total(field)), total(field));
    rows.push({
      label: accountsText("Total"),
      style: "total",
      cells: [
        totalCell("advancesCreditsDirectors", plainContext(startInstantXml, `start-${refs.currentInstant}`), "balanceAtStart"),
        totalCell("advancesCreditsMadeDirectors", refs.current, "advanced"),
        totalCell("advancesCreditsRepaidDirectors", refs.current, "repaid"),
        ...shownOptional.map((field) => recordAmount(total(field))),
        totalCell("advancesCreditsDirectors", refs.currentInstant, "balanceAtEnd"),
      ],
    });
  }
  const guaranteesHeading = `<p>${escapeXmlText(accountsText("Guarantees given for directors:"))}</p>`;
  const guaranteesSection = guaranteesHtml.length ? ["", guaranteesHeading, ...guaranteesHtml].join("\n") : "";
  return [
    {
      title: accountsText("Advances and credits to directors"),
      html: `<p>${escapeXmlText(accountsText("Amounts owed to the company by its directors:"))}</p>
${recordTable({
  columns: [
    accountsText("Owed at start"),
    accountsText("Advanced"),
    accountsText("Repaid"),
    ...shownOptional.map((field) => accountsText(OPTIONAL_ADVANCE_COLUMNS[field])),
    accountsText("Owed at end"),
  ],
  rows,
})}
${termsHtml.join("\n")}${guaranteesSection}`,
    },
  ];
}

// The totals of the guarantees given for directors (section 413(5)(c) and (d)) when there are two or
// more: the maximum liability, and the amount paid when any guarantee states one, tagged without the
// officer dimension.
function guaranteesTotalsHtml({ directorsGuarantees, refs, periodXml, plainContext }) {
  if (directorsGuarantees.length < 2) return [];
  const maximum = directorsGuarantees.reduce((sum, guarantee) => sum + guarantee.maximumLiability, 0);
  const paidGiven = directorsGuarantees.some((guarantee) => guarantee.amountPaid !== undefined);
  const paid = directorsGuarantees.reduce((sum, guarantee) => sum + (guarantee.amountPaid ?? 0), 0);
  const amount = (conceptKey, contextRef, value) => renderMonetaryFact(conceptKey, contextRef, "GBP", value);
  const paidSentence = paidGiven
    ? ` ${accountsText("Total paid in fulfilling them in the year: £{paid}.", {
        paid: amount("amountPaidGuaranteesDirectors", plainContext(periodXml[refs.current], refs.current), paid),
      })}`
    : "";
  return [
    `<p>${accountsText("Total maximum liability under the guarantees given for directors: £{maximum}.", {
      maximum: amount("maximumLiabilityGuaranteesDirectors", refs.currentInstant, maximum),
    })}${paidSentence}</p>`,
  ];
}

// One paragraph for each guarantee given for a director: its terms, maximum liability and any amount
// paid, on the director's officer context with the guarantee's number among that director's as the
// typed specific guarantee member.
function directorsGuaranteesHtml({ directorsGuarantees, officer, refs, periodXml }) {
  const numberOfDirector = new Map();
  return directorsGuarantees.map((guarantee) => {
    const { position, contextIn } = officer(guarantee.name, "directorsGuarantees");
    const number = (numberOfDirector.get(position) ?? 0) + 1;
    numberOfDirector.set(position, number);
    const guaranteeMember = typedMemberXml(DIMENSIONS.specificGuaranteeDirectors, SPECIFIC_GUARANTEE_DOMAIN, number);
    const guaranteeId = `director-${position}-guarantee-${number}`;
    const during = contextIn(periodXml[refs.current], `${refs.current}-${guaranteeId}`, guaranteeMember);
    const atEnd = contextIn(periodXml[refs.currentInstant], `${refs.currentInstant}-${guaranteeId}`, guaranteeMember);
    const amount = (conceptKey, contextRef, value) => renderMonetaryFact(conceptKey, contextRef, "GBP", value);
    const paid =
      guarantee.amountPaid === undefined
        ? ""
        : ` ${accountsText("Paid in fulfilling the guarantee in the year: £{paid}.", {
            paid: amount("amountPaidGuaranteeDirectors", during, guarantee.amountPaid),
          })}`;
    return `<p>${accountsText("{name}: {terms} Maximum liability £{maximum}.", {
      name: escapeXmlText(guarantee.name),
      terms: renderTextFact("descriptionGuaranteeTermsDirectors", during, guarantee.terms),
      maximum: amount("maximumLiabilityGuaranteeDirectors", atEnd, guarantee.maximumLiability),
    })}${paid}</p>`;
  });
}

/**
 * The accountants' report page: the tagged statement of scope and the tagged name of the firm.
 * @param {object} page
 * @param {string} page.heading - the page heading, already built
 * @param {{accountantsName: string, statement: string}} page.accountantsReport
 * @param {{current: string}} page.refs
 * @returns {string}
 */
export function accountantsReportPage({ heading, accountantsReport, refs }) {
  return `<div class="page">
${heading}<p>${renderTextFact("statementOnScopeAccountantsReport", refs.current, accountantsReport.statement)}</p>
<p class="signature">${renderTextFact("nameEntityAccountants", refs.current, accountantsReport.accountantsName)}</p>
</div>`;
}

export function dimensionMemberXml(dimension, member) {
  return `<xbrldi:explicitMember dimension="${qname(dimension)}">${qname(member)}</xbrldi:explicitMember>`;
}

// A dimensionally-qualified fact needs its own context (an XBRL context is identified by its
// full period + entity + dimensional segment, not by period alone). Builds one such context on
// top of an existing base context's period, and appends it to additionalContexts.
export function buildDimensionedContext({ additionalContexts, entityIdentifierXml, periodXml, dimensionXml, id }) {
  if (additionalContexts.some((context) => context.startsWith(`<xbrli:context id="${id}">`))) return id;
  additionalContexts.push(
    `<xbrli:context id="${id}"><xbrli:entity>${entityIdentifierXml}<xbrli:segment>${dimensionXml}</xbrli:segment></xbrli:entity>${periodXml}</xbrli:context>`,
  );
  return id;
}

/**
 * The heading every page of the accounts carries: the company name and registered number, then
 * the page's title and the line under it.
 * @param {object} heading
 * @param {string} heading.companyName
 * @param {string} heading.companyNumber
 * @param {string} heading.title
 * @param {string} heading.subtitleHtml - already escaped, may hold a tagged fact
 * @returns {string}
 */
export function pageHeading({ companyName, companyNumber, title, subtitleHtml }) {
  return recordHeading({
    nameHtml: escapeXmlText(companyName),
    referenceHtml: [escapeXmlText(accountsText("Company registration number: {number}", { number: companyNumber }))],
    title,
    subtitleHtml,
  });
}

/**
 * The cover page: the company name and registered number tagged, the kind of accounts, and the
 * period with its start and end dates tagged. First accounts say so, with the date of incorporation
 * tagged; it equals the period's start date, which is how a reader knows the accounts have no
 * preceding year.
 */
export function coverPage({ refs, companyName, companyNumber, title, periodStart, periodEnd, dateOfIncorporation }) {
  return `<div class="page cover">
<p class="cover-name">${renderTextFact("entityCurrentLegalOrRegisteredName", refs.current, companyName)}</p>
<p class="cover-line">${accountsText("Company registration number: {number}", { number: renderTextFact("companiesHouseRegisteredNumber", refs.current, companyNumber) })}</p>
<p class="cover-title">${renderTextFact("reportTitle", refs.current, title)}</p>
<p class="cover-line">${escapeXmlText(accountsText("for the {period}", { period: periodEndedPhrase(periodStart, periodEnd) }))}</p>
<p class="cover-line">${accountsText("Period from {start} to {end}", {
    start: renderDateFact("startDateForPeriodCoveredByReport", refs.periodStartInstant, periodStart),
    end: renderDateFact("endDateForPeriodCoveredByReport", refs.currentInstant, periodEnd),
  })}</p>${
    dateOfIncorporation
      ? `
<p class="cover-line">${accountsText("The company's first accounts, from its incorporation on {date}", {
          date: renderDateFact("dateFormationOrIncorporation", refs.periodStartInstant, dateOfIncorporation),
        })}</p>`
      : ""
  }
</div>`;
}

/**
 * The page that makes accounts a revision by replacement: the statements the Companies (Revision of
 * Defective Accounts and Reports) Regulations 2008 require of revised accounts, the respects in
 * which the original accounts did not comply with the Act, the significant amendments, and the date
 * the directors approved the revised accounts. Each statement and the date are tagged, as the
 * gateway requires of revised accounts that carry no supplementary note. Revised accounts carry
 * that approval date on the balance sheet too, as any accounts do.
 * @param {object} input
 * @param {string} input.periodEnd - ISO date the accounts are made up to
 * @param {{originalDateOfApproval: string, nonCompliance: string, amendments: string}} input.revision
 * @param {string} input.dateOfApproval - ISO date the directors approved the revised accounts
 * @param {string} input.contextRef - the current period's context
 * @param {string} input.heading - the page heading, already built
 * @returns {string}
 */
export function revisionPage({ heading, periodEnd, revision, dateOfApproval, contextRef }) {
  const statement = (conceptKey, english, values) => renderTextFact(conceptKey, contextRef, accountsText(english, values));
  const approval = accountsText("The directors approved these revised accounts on {date}.", {
    date: renderDateFact("dateApprovalRevisionReport", contextRef, dateOfApproval),
  });
  return `<div class="page">
${heading}<p>${statement(
    "revisedReportReplacesPreviouslyFiledReport",
    "These are revised accounts. They replace the original accounts of the company for the financial year ended {end}, which were approved on {approved}.",
    { end: displayDate(periodEnd), approved: displayDate(revision.originalDateOfApproval) },
  )}</p>
<p>${statement("revisedReportNowStatutoryAccounts", "The revised accounts are now the statutory accounts of the company.")}</p>
<p>${statement(
    "revisedReportPreparedAsDatePreviouslyFiledReport",
    "They have been prepared as at the date of the original accounts, not as at the date of the revision, and so they do not deal with events between those dates.",
  )}</p>
<p>${escapeXmlText(
    accountsText(
      "They have been prepared in accordance with the provisions of the Companies Act 2006 that applied to the original accounts when those were approved.",
    ),
  )}</p>
<h3>${escapeXmlText(accountsText("What was wrong with the original accounts"))}</h3>
<p>${renderTextFact("previouslyFiledReportNonCompliance", contextRef, revision.nonCompliance)}</p>
<h3>${escapeXmlText(accountsText("What the revised accounts change"))}</h3>
<p>${renderTextFact("previouslyFiledReportSignificantAmendments", contextRef, revision.amendments)}</p>
<p>${approval}</p>
</div>`;
}

/**
 * The approval line under the balance sheet statements: the board that approves, the tagged
 * approval date and the name of the director who signs. A director's name is tagged as an officer
 * when the caller passes the context that names the officer; the directors' report tags the
 * names of a full set of accounts, so it passes none.
 * @param {object} approval
 * @param {string} [approval.officerContextRef] - the dimensioned context of the signing director
 */
export function approvalHtml({ refs, dateOfApproval, directorName, officerContextRef }) {
  const signature = officerContextRef ? renderTextFact("nameEntityOfficer", officerContextRef, directorName) : escapeXmlText(directorName);
  const approval = accountsText("Approved by {board} on {date} and signed on its behalf by:", {
    board: renderTextFact("descriptionBodyAuthorisingFinancialStatements", refs.current, accountsText("the board of directors")),
    date: renderDateFact("dateAuthorisationFinancialStatementsForIssue", refs.currentInstant, dateOfApproval),
  });
  return `<p class="approval">${approval}</p>
<p class="signature">${signature}<br/>${escapeXmlText(accountsText("Director"))}</p>`;
}

/**
 * The context that names a director as an officer of the entity over the current period.
 * @returns {string} the context id
 */
export function buildOfficerContext({ additionalContexts, entityIdentifierXml, periodXml, refs, position }) {
  return buildDimensionedContext({
    additionalContexts,
    entityIdentifierXml,
    periodXml: periodXml[refs.current],
    dimensionXml: dimensionMemberXml(DIMENSIONS.entityOfficers, { prefix: "bus", name: `Director${position}` }),
    id: `${refs.current}-director-${position}`,
  });
}

/**
 * The signing director's fact: DirectorSigningFinancialStatements on the director's officer
 * context, the member the same director's NameEntityOfficer fact sits on.
 * @returns {{fact: string, officerContextRef: string}}
 */
export function renderSigningDirectorFact({ additionalContexts, entityIdentifierXml, periodXml, refs, position }) {
  const officerContextRef = buildOfficerContext({ additionalContexts, entityIdentifierXml, periodXml, refs, position });
  return { fact: renderFixedFact("directorSigningFinancialStatements", officerContextRef), officerContextRef };
}

/**
 * The country a company is formed in, from its Companies House number: SC is Scotland, NI and R
 * are Northern Ireland, every other prefix is England and Wales.
 * @param {string} companyNumber
 * @returns {{prefix: string, name: string}} a countries member
 */
export function countryMemberForCompanyNumber(companyNumber) {
  const number = String(companyNumber).trim().toUpperCase();
  if (number.startsWith("SC")) return MEMBERS.scotland;
  if (number.startsWith("NI") || /^R\d/.test(number)) return MEMBERS.northernIreland;
  return MEMBERS.englandWales;
}

/**
 * The hidden facts that describe the filing company and its accounts: legal form, country of
 * formation, the scope of the accounts, whether the report is an amended (revised) version of one
 * already filed, and that the accounting standards applied match the entry point.
 * @param {object} input
 * @param {boolean} [input.revised] - true for revised accounts that replace accounts already filed
 * @returns {string[]}
 */
export function renderCompanyDescriptionFacts({
  companyNumber,
  refs,
  entityIdentifierXml,
  periodXml,
  additionalContexts,
  revised = false,
}) {
  const dimensioned = (dimension, member, id) =>
    buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml: periodXml[refs.current],
      dimensionXml: dimensionMemberXml(dimension, member),
      id: `${refs.current}-${id}`,
    });
  return [
    renderFixedFact("legalFormEntity", dimensioned(DIMENSIONS.legalFormEntity, MEMBERS.privateLimitedCompanyLtd, "legal-form")),
    renderFixedFact(
      "countryFormationOrIncorporation",
      dimensioned(DIMENSIONS.countriesRegions, countryMemberForCompanyNumber(companyNumber), "country"),
    ),
    renderFixedFact("scopeAccounts", refs.current),
    renderTextFact("reportAmendedRevisedVersion", refs.current, revised ? "true" : "false"),
    renderTextFact("accountingStandardsAppliedMatchesEntryPoint", refs.current, "true"),
  ];
}

// In the order the register prints an address. The country is shown and not tagged.
const REGISTERED_OFFICE_PARTS = [
  { field: "addressLine1", conceptKey: "addressLine1" },
  { field: "addressLine2", conceptKey: "addressLine2" },
  { field: "addressLine3", conceptKey: "addressLine3" },
  { field: "cityOrTown", conceptKey: "principalLocationCityOrTown" },
  { field: "countyRegion", conceptKey: "countyRegion" },
  { field: "country", conceptKey: null },
  { field: "postalCode", conceptKey: "postalCodeZip" },
];
export const REGISTERED_OFFICE_FIELDS = REGISTERED_OFFICE_PARTS.map(({ field }) => field);

/**
 * The registered office on one line, as the accounts print it.
 * @param {Record<string, string>} office
 * @returns {string}
 */
export function registeredOfficeLine(office) {
  return REGISTERED_OFFICE_PARTS.map(({ field }) => office?.[field])
    .filter(Boolean)
    .join(", ");
}

const COUNTRY_PHRASE = {
  [MEMBERS.englandWales.name]: "England and Wales",
  [MEMBERS.scotland.name]: "Scotland",
  [MEMBERS.northernIreland.name]: "Northern Ireland",
};

/**
 * The sentence that states the principal activity, with the activity tagged. The activity reads as
 * a noun phrase, such as "the retail of accounting software".
 * @param {string} activity
 * @param {{current: string}} refs
 * @returns {string} one paragraph
 */
export function principalActivitySentence(activity, refs) {
  return `<p>${accountsText("The company's principal activity is {activity}.", {
    activity: renderTextFact("descriptionPrincipalActivities", refs.current, activity),
  })}</p>`;
}

/**
 * "share" for a count of one, "shares" otherwise.
 * @param {number} count
 * @returns {string}
 */
export function shareNoun(count) {
  return count === 1 ? accountsText("share") : accountsText("shares");
}

/**
 * The company information a set of accounts states under section 396(A1) of the Companies Act
 * 2006, as the first note: the legal form, where the company is registered, its number and its
 * registered office. The name and number are tagged where they appear.
 * @param {object} input
 * @param {string} input.companyName
 * @param {string} input.companyNumber
 * @param {object} input.registeredOffice - the address parts; see registeredOfficeLine
 * @param {string} [input.principalActivityShown] - the principal activity, stated in the note when no directors' report shows it
 * @param {{current: string}} refs
 * @param {object} contexts - entityIdentifierXml, periodXml and additionalContexts, for the registered office context
 * @returns {{title: string, html: string}} the note
 */
export function companyInformationNote(
  { companyName, companyNumber, registeredOffice, principalActivityShown },
  refs,
  { entityIdentifierXml, periodXml, additionalContexts },
) {
  if (!registeredOffice?.addressLine1)
    throw new Error("registeredOffice.addressLine1 is required: the accounts state the registered office address");
  const officeContextRef = buildDimensionedContext({
    additionalContexts,
    entityIdentifierXml,
    periodXml: periodXml[refs.current],
    dimensionXml: dimensionMemberXml(DIMENSIONS.entityContactType, MEMBERS.registeredOffice),
    id: `${refs.current}-registered-office`,
  });
  const officeHtml = REGISTERED_OFFICE_PARTS.filter(({ field }) => registeredOffice[field])
    .map(({ field, conceptKey }) =>
      conceptKey ? renderTextFact(conceptKey, officeContextRef, registeredOffice[field]) : escapeXmlText(registeredOffice[field]),
    )
    .join(", ");
  const country = escapeXmlText(accountsText(COUNTRY_PHRASE[countryMemberForCompanyNumber(companyNumber).name]));
  const activity = principalActivityShown ? `\n${principalActivitySentence(principalActivityShown, refs)}` : "";
  const name = renderTextFact("entityCurrentLegalOrRegisteredName", refs.current, companyName);
  const number = renderTextFact("companiesHouseRegisteredNumber", refs.current, companyNumber);
  return {
    title: accountsText("General information"),
    html: `<p>${accountsText(
      "{name} is a private company limited by shares, registered in {country}, registered number {number}. Its registered office is {office}.",
      { name, country, number, office: officeHtml },
    )}</p>${activity}`,
  };
}

function netLabel(base, values) {
  return accountsText(values.some((value) => value < 0) ? `${base} (liabilities)` : base);
}

/**
 * The balance sheet facts for one balance sheet date, keyed by line: fixed assets, current
 * assets, creditors by maturity, net current assets, total assets less current liabilities, net
 * assets and the equity components, each one ix:nonFraction element with its value. Builds the
 * dimensioned contexts the creditors and equity lines need. Throws when capital and reserves does
 * not equal the net assets derived from the lines.
 * @returns {Record<string, {xml: string, value: number}>}
 */
export function balanceSheetFacts({
  contextRef,
  entityIdentifierXml,
  periodXml,
  additionalContexts,
  unitRef,
  figures,
  withAccrualsContext = false,
}) {
  const netCurrentAssets = figures.currentAssets + (figures.prepaymentsAccruedIncome ?? 0) - figures.creditorsWithinOneYear;
  const totalAssetsLessCurrentLiabilities = (figures.calledUpShareCapitalNotPaid ?? 0) + figures.fixedAssets + netCurrentAssets;
  const netAssets =
    totalAssetsLessCurrentLiabilities -
    figures.creditorsAfterOneYear -
    (figures.provisionsForLiabilities ?? 0) -
    (figures.accrualsDeferredIncome ?? 0);

  if (Math.round(netAssets) !== Math.round(figures.capitalAndReserves)) {
    throw new Error(
      `Capital and reserves (${figures.capitalAndReserves}) does not equal net assets (${netAssets}) for context ${contextRef}`,
    );
  }

  const dimensioned = (dimension, member, suffix) =>
    buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml,
      dimensionXml: dimensionMemberXml(dimension, member),
      id: `${contextRef}-${suffix}`,
    });
  const fact = (conceptKey, factContextRef, value) => ({ xml: renderMonetaryFact(conceptKey, factContextRef, unitRef, value), value });
  // Accruals sit on the within one year context of a current financial instrument, as Companies House's example tags them.
  // The caller asks for the context in every year when any year shows the line, because each year's column refers to it.
  if (withAccrualsContext) {
    buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml,
      dimensionXml:
        dimensionMemberXml(DIMENSIONS.financialInstrumentCurrentNonCurrent, MEMBERS.currentFinancialInstruments) +
        dimensionMemberXml(DIMENSIONS.maturities, MEMBERS.withinOneYear),
      id: `${contextRef}-accruals`,
    });
  }

  return {
    fixedAssets: fact("fixedAssets", contextRef, figures.fixedAssets),
    currentAssets: fact("currentAssets", contextRef, figures.currentAssets),
    creditorsWithinOneYear: fact(
      "creditors",
      dimensioned(DIMENSIONS.maturities, MEMBERS.withinOneYear, "within-one-year"),
      figures.creditorsWithinOneYear,
    ),
    netCurrentAssets: fact("netCurrentAssetsLiabilities", contextRef, netCurrentAssets),
    totalAssetsLessCurrentLiabilities: fact("totalAssetsLessCurrentLiabilities", contextRef, totalAssetsLessCurrentLiabilities),
    creditorsAfterOneYear: fact(
      "creditors",
      dimensioned(DIMENSIONS.maturities, MEMBERS.afterOneYear, "after-one-year"),
      figures.creditorsAfterOneYear,
    ),
    netAssets: fact("netAssetsLiabilities", contextRef, netAssets),
    calledUpShareCapital: fact(
      "equity",
      dimensioned(DIMENSIONS.equityClasses, MEMBERS.shareCapital, "share-capital"),
      figures.calledUpShareCapital,
    ),
    profitAndLossAccount: fact(
      "equity",
      dimensioned(DIMENSIONS.equityClasses, MEMBERS.retainedEarningsAccumulatedLosses, "profit-and-loss-account"),
      figures.profitAndLossAccount,
    ),
    capitalAndReserves: fact("equity", contextRef, figures.capitalAndReserves),
    ...Object.fromEntries(
      OPTIONAL_BALANCE_SHEET_HEADINGS.filter(({ key }) => figures[key] !== undefined).map(({ key }) => [
        key,
        fact(key, contextRef, figures[key]),
      ]),
    ),
  };
}

// Statutory headings of the micro-entity format 1 balance sheet that a year shows only when it
// carries the figure; each is one undimensioned fact and enters the balance sheet totals.
export const OPTIONAL_BALANCE_SHEET_HEADINGS = [
  { key: "calledUpShareCapitalNotPaid", label: "Called up share capital not paid" },
  { key: "prepaymentsAccruedIncome", label: "Prepayments and accrued income" },
  { key: "provisionsForLiabilities", label: "Provisions for liabilities" },
  { key: "accrualsDeferredIncome", label: "Accruals and deferred income" },
];

/**
 * The balance sheet rows in the Companies Act format 1 order, one figure column per year. The
 * current assets and creditors lines can carry indented sub-lines above their subtotal.
 *
 * @param {object} rowsInput
 * @param {Array<Record<string, {xml: string, value: number}>>} rowsInput.years - balanceSheetFacts per column
 * @param {object[]} [rowsInput.currentAssetLines] - {label, cells} rows shown under "Current assets"
 * @param {object[]} [rowsInput.creditorLines] - {label, cells} rows shown under the creditors heading
 * @param {object[]} [rowsInput.creditorAfterOneYearLines] - {label, cells} rows shown under the after one year heading
 * @param {object} [rowsInput.notes] - note numbers keyed by line (fixedAssets, calledUpShareCapital, and an optional heading)
 * @returns {object[]} recordTable rows
 */
export function balanceSheetRows({ years, currentAssetLines, creditorLines, creditorAfterOneYearLines, notes = {} }) {
  const cells = (line, options) => years.map((year) => recordFigure(year[line].xml, year[line].value, options));
  const values = (line) => years.map((year) => year[line].value);
  const optionalRow = (key) => {
    if (!years[0][key]) return [];
    const label = accountsText(OPTIONAL_BALANCE_SHEET_HEADINGS.find((heading) => heading.key === key).label);
    return [{ label, note: notes[key], cells: cells(key) }];
  };
  const rows = [
    ...optionalRow("calledUpShareCapitalNotPaid"),
    { label: accountsText("Fixed assets"), note: notes.fixedAssets, cells: cells("fixedAssets") },
  ];
  if (currentAssetLines) {
    rows.push({ label: accountsText("Current assets"), style: "heading" }, ...currentAssetLines.map((line) => ({ ...line, indent: true })));
    rows.push({ label: "", style: "subtotal", cells: cells("currentAssets") });
  } else {
    rows.push({ label: accountsText("Current assets"), cells: cells("currentAssets") });
  }
  rows.push(...optionalRow("prepaymentsAccruedIncome"));
  if (creditorLines) {
    rows.push(
      { label: accountsText("Creditors: amounts falling due within one year"), style: "heading" },
      ...creditorLines.map((line) => ({ ...line, indent: true })),
    );
    rows.push({ label: "", style: "subtotal", cells: cells("creditorsWithinOneYear", { deduction: true }) });
  } else {
    rows.push({
      label: accountsText("Creditors: amounts falling due within one year"),
      cells: cells("creditorsWithinOneYear", { deduction: true }),
    });
  }
  rows.push(
    { label: netLabel("Net current assets", values("netCurrentAssets")), style: "subtotal", cells: cells("netCurrentAssets") },
    { label: accountsText("Total assets less current liabilities"), cells: cells("totalAssetsLessCurrentLiabilities") },
  );
  if (creditorAfterOneYearLines) {
    rows.push(
      { label: accountsText("Creditors: amounts falling due after more than one year"), style: "heading" },
      ...creditorAfterOneYearLines.map((line) => ({ ...line, indent: true })),
      { label: "", style: "subtotal", cells: cells("creditorsAfterOneYear", { deduction: true }) },
    );
  } else {
    rows.push({
      label: accountsText("Creditors: amounts falling due after more than one year"),
      cells: cells("creditorsAfterOneYear", { deduction: true }),
    });
  }
  rows.push(
    ...optionalRow("provisionsForLiabilities"),
    ...optionalRow("accrualsDeferredIncome"),
    { label: netLabel("Net assets", values("netAssets")), style: "total", cells: cells("netAssets") },
    { label: accountsText("Capital and reserves"), style: "heading" },
    {
      label: accountsText("Called up share capital"),
      note: notes.calledUpShareCapital,
      indent: true,
      cells: cells("calledUpShareCapital"),
    },
    { label: accountsText("Profit and loss account"), indent: true, cells: cells("profitAndLossAccount") },
    { label: accountsText("Shareholders' funds"), style: "total", cells: cells("capitalAndReserves") },
  );
  return rows;
}

/**
 * Wrap rendered contexts, hidden facts and the visible pages in the iXBRL document shell. The
 * ix:header sits inside a hidden div, so a browser shows the pages and nothing of the header.
 * @param {object} parts
 * @param {string} parts.title - the document title, e.g. "ACME LIMITED - Accounts"
 * @param {string} parts.contextsXml - every xbrli:context, already concatenated
 * @param {string} parts.hiddenFactsXml - facts with no place on the face of the accounts
 * @param {string} parts.bodyHtml - the visible pages with their tagged facts
 * @returns {string}
 */
export function renderAccountsDocument({ title, contextsXml, hiddenFactsXml, bodyHtml }) {
  const welsh = buildingWelshAccounts();
  const namespaceAttributes = Object.entries({ ...NAMESPACES, ...(welsh ? { lang: LANGUAGES_NAMESPACE } : {}) })
    .map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`)
    .join(" ");
  const languageAttribute = welsh ? ' xml:lang="cy"' : "";

  return `<?xml version="1.0"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:ixt2="${IXT2_NAMESPACE}" xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" ${namespaceAttributes}${languageAttribute}>
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>
<title>${escapeXmlText(title)}</title>
<style type="text/css">${RECORD_STYLE}</style>
</head>
<body>
<div style="display:none">
<ix:header>
<ix:hidden>
${hiddenFactsXml}
</ix:hidden>
<ix:references><link:schemaRef xlink:type="simple" xlink:href="${FRS_102_ENTRY_POINT}"/></ix:references>
<ix:resources>
${contextsXml}
<xbrli:unit id="GBP"><xbrli:measure>iso4217:GBP</xbrli:measure></xbrli:unit>
<xbrli:unit id="pure"><xbrli:measure>pure</xbrli:measure></xbrli:unit>
<xbrli:unit id="shares"><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unit>
</ix:resources>
</ix:header>
</div>
${bodyHtml}
</body>
</html>
`;
}

let cachedConceptList;

/**
 * The checked-in list of concept qualified names the FRS 102 entry point declares, produced by
 * scripts/generate-frc-taxonomy-concepts.js. Cached across calls within one process.
 * @returns {string[]}
 */
export function loadFrcTaxonomyConcepts() {
  if (!cachedConceptList) {
    const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "frc-taxonomy", "frs-102-2026-concepts.json");
    const data = JSON.parse(readFileSync(fixturePath, "utf8"));
    cachedConceptList = data.concepts;
  }
  return cachedConceptList;
}
