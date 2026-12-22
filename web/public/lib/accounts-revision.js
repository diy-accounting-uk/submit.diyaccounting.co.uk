// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability CH-24 File revised accounts to Companies House
// - **Use when:** a page offers to revise accounts already filed at Companies House, from the receipt of the accepted filing.
// - **Does:** accounts-revision.js reads an accounts receipt, refuses one that is not accounts, not accepted or part of a joint filing, and maps the filed document with the books bundle's mapIxbrlAccounts for either regime. It answers the regime, the original approval date, the period, the figures, the signer, the dormant facts, the balance sheet lines and the notes the mapping does not read (the accounting policies, the controlling party, the debtors, the advances to directors and the intangible assets note), and keeps the filed document and the mapped accounts; the form opens with each note filled as filed and names any note it cannot carry. It shows the page's revision section and checks it: both revision texts, and a new approval date on or after the original. fileMicroEntityAccounts.html and fileSmallCompanyAccounts.html file the revision with the accounts request's revision field; a filleted copy holds no profit and loss account, so the small company form asks for those lines.
// - **Run:** `companies-house/fileMicroEntityAccounts.html?amend=<receipt name>` or `companies-house/fileSmallCompanyAccounts.html?amend=<receipt name>`, opened from "Amend" on companies-house/filings.html
// - **Entry:** `web/public/lib/accounts-revision.js:readRevisionSource`; `web/public/lib/accounts-revision.js:checkRevision`
// - **Files:** web/public/lib/accounts-revision.js, web/public/companies-house/fileMicroEntityAccounts.page.js, web/public/companies-house/fileSmallCompanyAccounts.page.js, web/public/companies-house/filings.page.js, web/public/lib/filing-record.js, web/browser-tests/fileMicroEntityAccounts.amend.browser.test.js
// - **Keywords:** revised accounts, amend accounts, revision, section 454, 28 days, original approval date, revision texts, file-revised-accounts
// - **Related:** CH-07, CH-08
// @end-capability

// web/public/lib/accounts-revision.js
// Revised accounts start from the receipt of the accounts they revise. The module reads that receipt,
// maps the document filed with it, and checks the revision the customer describes. It holds no page
// state: a page passes in its fetch, its bundle loader and its elements.

import { MAX_DIRECTORS_ADVANCES } from "./accounts-notes-check.js";
import { longDateText } from "./long-period.js";

export const ACCOUNTS_RECEIPT_KIND = "companies-house-accounts";

// The law asks the directors to deliver revised accounts within this many days of approving them.
export const DELIVERY_DAYS = 28;

const DAY_MS = 24 * 60 * 60 * 1000;

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/**
 * Whether this person may file revised accounts in this environment: the catalogue shows them the
 * revised accounts activity. A catalogue or environment that cannot be read offers no revision.
 * @returns {Promise<boolean>}
 */
export async function isRevisionOfferedHere() {
  try {
    const service = await import("/lib/services/catalog-service.js");
    const viewerSettings = await import("/lib/services/viewer-settings.js");
    const [text, environmentName, viewer] = await Promise.all([
      service.fetchCatalogText(),
      service.fetchCurrentEnvironmentName(),
      viewerSettings.fetchViewer(),
    ]);
    return service.isRevisedAccountsOffered(service.parseCatalogueText(text), environmentName, viewer);
  } catch (error) {
    console.warn("Revised accounts are off because the catalogue could not be read:", error);
    return false;
  }
}

/**
 * The period a filed document is for: the duration context its company name is stated in.
 * @param {string} document - the filed iXBRL
 * @returns {{periodStart: string, periodEnd: string}|null}
 */
export function filedPeriodOf(document) {
  const contextRef = /<ix:nonNumeric name="bus:EntityCurrentLegalOrRegisteredName" contextRef="([^"]+)"/.exec(document)?.[1];
  const context = contextRef ? new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1] : null;
  const periodStart = /<xbrli:startDate>([^<]+)</.exec(context ?? "")?.[1];
  const periodEnd = /<xbrli:endDate>([^<]+)</.exec(context ?? "")?.[1];
  return periodStart && periodEnd ? { periodStart, periodEnd } : null;
}

/**
 * Why a receipt cannot be revised here, or null when it can. The page and the accounts route both
 * apply it; the route also names the company and the period the revised accounts are for.
 * @param {object|null} receipt - the stored receipt, or null when none was found
 * @param {string} [companyNumber] - the company of the revised accounts
 * @param {{periodStart: string, periodEnd: string}} [period] - the period of the revised accounts
 * @returns {string|null}
 */
export function refusalOf(receipt, companyNumber, period) {
  if (!receipt) return siteText("ch.revision.refuse-not-found", "The receipt these revised accounts name is not in your account.");
  if (receipt.kind !== ACCOUNTS_RECEIPT_KIND) {
    return siteText("ch.revision.refuse-kind", "That receipt is not an accounts filing, so there are no accounts to revise.");
  }
  if (receipt.statusCode !== "ACCEPT") {
    return siteText("ch.revision.refuse-not-accepted", "Companies House did not accept those accounts, so there is nothing to revise.");
  }
  if (receipt.amended) {
    return siteText(
      "ch.revision.refuse-already-revised",
      "These accounts are already revised accounts, and this site does not yet file a second revision.",
    );
  }
  if (receipt.jointFilingId) {
    return siteText(
      "ch.revision.refuse-joint",
      "Those accounts were filed with a Company Tax Return, so revise them on the Company Tax Return page.",
    );
  }
  if (!receipt.filedDocument) {
    return siteText("ch.revision.refuse-no-document", "The document filed with that receipt was not kept, so it cannot be revised here.");
  }
  if (companyNumber && String(receipt.companyNumber).toUpperCase() !== String(companyNumber).toUpperCase()) {
    return siteText("ch.revision.refuse-other-company", "The receipt these revised accounts name is for another company.");
  }
  const filed = filedPeriodOf(receipt.filedDocument);
  if (!filed) {
    return siteText(
      "ch.revision.refuse-no-period",
      "The accounts on that receipt do not state their period, so this site cannot revise them here.",
    );
  }
  if (period && (filed.periodStart !== period.periodStart || filed.periodEnd !== period.periodEnd)) {
    return siteText(
      "ch.revision.refuse-other-period",
      "The accounts the receipt names are for the period {from} to {to}, so revised accounts for {start} to {end} cannot replace them.",
      { from: filed.periodStart, to: filed.periodEnd, start: period.periodStart, end: period.periodEnd },
    );
  }
  return null;
}

/**
 * The accounts a receipt filed, mapped for a revision.
 * @param {object} receipt - an accounts receipt that refusalOf accepts
 * @param {{mapIxbrlAccounts: Function}} bundle - the books bundle
 */
export function revisionSourceOf(receipt, bundle) {
  return { receipt, ...filedDocumentSourceOf(receipt.filedDocument, receipt.companyNumber, bundle) };
}

/**
 * The accounts a filed iXBRL document holds, mapped for a revision.
 * @param {string} filedDocument - the filed iXBRL
 * @param {string} companyNumber - the company, where the document does not state it
 * @param {{mapIxbrlAccounts: Function}} bundle - the books bundle
 */
export function filedDocumentSourceOf(filedDocument, companyNumber, bundle, { firstAccounts = false } = {}) {
  const mapped = bundle.mapIxbrlAccounts(filedDocument, { regime: "any", firstAccounts });
  return {
    regime: mapped.regime,
    companyNumber: mapped.company?.number || companyNumber,
    approvalDate: mapped.approvalDate,
    period: mapped.period,
    figures: mapped.balanceSheet,
    averageEmployees: mapped.averageEmployees,
    signer: mapped.signer || mapped.directors?.[0] || "",
    dormant: { dormant: mapped.dormant, tradingStatus: mapped.tradingStatus, shareNote: mapped.shareNote },
    language: documentLanguageOf(filedDocument),
    accountantsReport: accountantsReportOf(filedDocument),
    notes: notesOf(filedDocument),
    balanceSheetLines: balanceSheetLinesOf(filedDocument),
    registeredOffice: registeredOfficeOf(filedDocument),
    filedDocument,
    mapped,
  };
}

const OFFICE_FACTS = {
  addressLine1: "bus:AddressLine1",
  addressLine2: "bus:AddressLine2",
  addressLine3: "bus:AddressLine3",
  cityOrTown: "bus:PrincipalLocation-CityOrTown",
  countyRegion: "bus:CountyRegion",
  postalCode: "bus:PostalCodeZip",
};

/**
 * The registered office a filed document states, as at the date of the accounts: each tagged part,
 * and the country the builder writes untagged before the postcode. null when it states no office.
 * @param {string} document - the filed iXBRL
 */
export function registeredOfficeOf(document) {
  const office = {};
  for (const [field, name] of Object.entries(OFFICE_FACTS)) {
    const text = new RegExp(`<ix:nonNumeric name="${name}" contextRef="[^"]*-registered-office">([^<]*)</ix:nonNumeric>`).exec(
      document,
    )?.[1];
    if (text) office[field] = unescapeXmlText(text);
  }
  const country =
    /-registered-office">[^<]*<\/ix:nonNumeric>, ([^<]+?)(?:, <ix:nonNumeric name="bus:PostalCodeZip" contextRef="[^"]*-registered-office">|\.<\/p>)/.exec(
      document,
    )?.[1];
  if (country) office.country = unescapeXmlText(country);
  return office.addressLine1 ? office : null;
}

/**
 * The language a filed document is written in: "cy" when its root carries xml:lang="cy", else "en".
 * @param {string} document - the filed iXBRL
 */
export function documentLanguageOf(document) {
  return /<html\b[^>]*\sxml:lang="cy"/.test(document) ? "cy" : "en";
}

function textFactOf(document, name) {
  const match = new RegExp(`<ix:nonNumeric name="${name}"[^>]*>([^<]*)</ix:nonNumeric>`).exec(document);
  return match ? unescapeXmlText(match[1]) : null;
}

/**
 * The accountants' report a filed document carries: the firm and the statement of scope; null when it
 * has none; { unreadable: true } when the document says it has one that these facts do not give.
 * @param {string} document - the filed iXBRL
 */
export function accountantsReportOf(document) {
  const accountantsName = textFactOf(document, "bus:NameEntityAccountants");
  const statement = textFactOf(document, "accrep:StatementOnScopeAccountantsReport");
  if (accountantsName && statement) return { accountantsName, statement };
  return document.includes("AuditExemptWithAccountantsReport") ? { unreadable: true } : null;
}

// The notes the builders write that the books mapping does not read, by the facts each is tagged with.
export const NOTE_POLICY_FACTS = {
  accountingPolicies: "core:GeneralDescriptionBasisMeasurementUsedInPreparingFinancialStatements",
  goingConcernStatement: "core:DescriptionGoing-concernStatus",
  revenueRecognitionPolicy: "core:RevenueRecognitionPolicy",
  tangibleFixedAssetsPolicy: "core:DescriptionMeasurementBasisForPropertyPlantEquipment",
  propertyPlantEquipmentPolicy: "core:PropertyPlantEquipmentPolicy",
  depreciationMethodPolicy: "core:DescriptionDepreciationMethodForPropertyPlantEquipment",
  intangibleAssetsPolicy: "core:IntangibleAssetsPolicy",
  impairmentPolicy: "core:ImpairmentNon-financialAssetsPolicy",
  inventoriesPolicy: "core:InventoriesPolicy",
  cashCashEquivalentsPolicy: "core:CashCashEquivalentsPolicy",
  financialInstrumentsPolicy: "core:FinancialInstrumentsRecognitionMeasurementPolicy",
  financialInstrumentsClassificationPolicy: "core:FinancialInstrumentsClassificationPolicy",
  employeeBenefitsPolicy: "core:EmployeeBenefitsPolicy",
  definedContributionPensionsPolicy: "core:DefinedContributionPensionsPolicy",
  foreignCurrencyTranslationPolicy: "core:ForeignCurrencyTranslationOperationsPolicy",
  functionalPresentationCurrencyPolicy: "core:FunctionalPresentationCurrencyPolicy",
  leasesPolicy: "core:LeasesPolicy",
  taxPolicy: "core:TaxPolicy",
  currentIncomeTaxPolicy: "core:CurrentIncomeTaxPolicy",
  deferredTaxPolicy: "core:DeferredTaxPolicy",
  dividendPolicy: "core:DividendPolicy",
};

export const NOTE_CONTROLLING_PARTY_FACTS = {
  ultimate: "core:ControllingPartyUltimateControllingPartyTruefalse",
  name: "core:NameControllingParty",
};

// The going concern answer the accounts builders write: the basis as a hidden true or false fact,
// the judgements made on the going concern basis, the material uncertainty or the reason the
// company is not a going concern, and for accounts not prepared on that basis the basis they are
// prepared on, in the untagged sentence after the reason.
export const NOTE_GOING_CONCERN_FACTS = {
  basis: "core:FinancialStatementsArePreparedOnGoing-concernBasisTruefalse",
  statement: "core:DescriptionGoing-concernStatus",
  uncertaintyOrNotGoingConcernReason: "core:DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus",
};

// The opening of the preparation basis sentence, in each language the builders write.
const PREPARATION_BASIS = /<p>(?:They have been prepared on this basis: |Maent wedi eu paratoi ar y sail hon: )([^<]*)<\/p>/;

/**
 * The director's going concern answer from the facts that carry it: the basis (going-concern,
 * material-uncertainty or not-going-concern), the statement, and for accounts not prepared on that
 * basis the basis used; null when no basis is stated.
 * @param {(concept: string) => string|null} valueOf - the value of a fact, by its prefixed name, or null
 * @param {string} document - the filed iXBRL, for the untagged preparation basis sentence
 * @returns {{goingConcernBasis: string, goingConcernStatement?: string, goingConcernPreparationBasis?: string}|null}
 */
export function goingConcernAnswerOf(valueOf, document) {
  const basis = valueOf(NOTE_GOING_CONCERN_FACTS.basis);
  const uncertaintyOrReason = valueOf(NOTE_GOING_CONCERN_FACTS.uncertaintyOrNotGoingConcernReason);
  if (basis === "false") {
    const preparation = PREPARATION_BASIS.exec(document)?.[1];
    return {
      goingConcernBasis: "not-going-concern",
      ...(uncertaintyOrReason ? { goingConcernStatement: uncertaintyOrReason } : {}),
      ...(preparation ? { goingConcernPreparationBasis: unescapeXmlText(preparation) } : {}),
    };
  }
  if (basis !== "true") return null;
  if (uncertaintyOrReason) return { goingConcernBasis: "material-uncertainty", goingConcernStatement: uncertaintyOrReason };
  const statement = valueOf(NOTE_GOING_CONCERN_FACTS.statement);
  return { goingConcernBasis: "going-concern", ...(statement ? { goingConcernStatement: statement } : {}) };
}

/**
 * The going concern answer a document the accounts builders wrote carries, as the accounts forms
 * ask it.
 * @param {string} document - the filed iXBRL
 */
export function goingConcernOf(document) {
  return goingConcernAnswerOf((concept) => textFactOf(document, concept), document);
}

const GOING_CONCERN_BASIS_INPUT = {
  "going-concern": "goingConcernBasisYes",
  "material-uncertainty": "goingConcernBasisUncertain",
  "not-going-concern": "goingConcernBasisNot",
};

/**
 * Put a going concern answer into the accounts form's question and its two boxes; answers how many
 * of them it filled.
 * @param {{goingConcernBasis: string, goingConcernStatement?: string, goingConcernPreparationBasis?: string}|null} answer
 */
export function fillGoingConcern(answer) {
  if (!answer) return 0;
  let filled = 0;
  const fill = (element, apply) => {
    if (!element) return;
    apply(element);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    filled += 1;
  };
  fill(document.getElementById(GOING_CONCERN_BASIS_INPUT[answer.goingConcernBasis]), (radio) => {
    radio.checked = true;
  });
  if (answer.goingConcernStatement) {
    fill(document.getElementById("goingConcernStatement"), (statementBox) => {
      statementBox.value = answer.goingConcernStatement;
    });
  }
  if (answer.goingConcernPreparationBasis) {
    fill(document.getElementById("goingConcernPreparationBasis"), (basisBox) => {
      basisBox.value = answer.goingConcernPreparationBasis;
    });
  }
  return filled;
}

export const NOTE_ADVANCE_FACTS = {
  terms: "direp:DescriptionSpecificAdvanceOrCreditItsConditionsIndicativeInterestRateDirectors",
  balance: "direp:AdvancesCreditsDirectors",
  advanced: "direp:AdvancesCreditsMadeInPeriodDirectors",
  repaid: "direp:AdvancesCreditsRepaidInPeriodDirectors",
};

// The items of the commitments note, by the concepts of the amount and the description and the
// contingent liabilities class member of their context, or none.
export const NOTE_COMMITMENT_FACTS = {
  financialCommitments: {
    amount: "core:FinancialCommitmentsOtherThanCapitalCommitments",
    description: "core:DescriptionFinancialCommitmentsOtherThanCapitalCommitments",
  },
  capitalCommitments: { amount: "core:CapitalCommitments", description: "core:DescriptionCapitalCommitments" },
  guarantees: {
    amount: "core:ContingentLiabilities",
    description: "core:GeneralDescriptionContingentLiabilitiesIncludingFinancialEffectUncertaintiesPossibleReimbursement",
    member: "core:FinancialGuarantees",
  },
  contingencies: {
    amount: "core:ContingentLiabilities",
    description: "core:GeneralDescriptionContingentLiabilitiesIncludingFinancialEffectUncertaintiesPossibleReimbursement",
    member: "core:OtherProvisionsContingentLiabilities",
  },
};

// The kinds the note shows apart and the taxonomy has no concept for, which it always lists item by item.
const LISTED_COMMITMENT_KINDS = ["pensionCommitments", "groupUndertakingCommitments", "participatingInterestCommitments"];

export const NOTE_OFF_BALANCE_SHEET_FACT =
  "core:GeneralDescriptionAnyOff-balanceSheetArrangementsIncludingNaturePurposeFinancialImpactOnEntity";

export const NOTE_GUARANTEE_FACTS = {
  terms: "direp:DescriptionSpecificGuaranteeItsTermsDirectors",
  maximumLiability: "direp:MaximumLiabilityUnderSpecificGuaranteeDirectors",
  amountPaid: "direp:AmountPaidLiabilityIncurredInFulfillingSpecificGuaranteeDirectors",
};

export const NOTE_INTANGIBLE_FACTS = {
  cost: "core:IntangibleAssetsGrossCost",
  additions: "core:AdditionsOtherThanThroughBusinessCombinationsIntangibleAssets",
  disposals: "core:DisposalsIntangibleAssets",
  amortisation: "core:AccumulatedAmortisationImpairmentIntangibleAssets",
  amortisationCharge: "core:IncreaseFromAmortisationChargeForYearIntangibleAssets",
  amortisationOnDisposals: "core:DisposalsDecreaseInAmortisationImpairmentIntangibleAssets",
};

export const NOTE_DEBTOR_FACTS = {
  tradeDebtors: "core:TradeDebtorsTradeReceivables",
  otherDebtors: "core:OtherDebtors",
  amountsOwedByDirectors: "core:AmountsOwedByDirectors",
  prepayments: "core:PrepaymentsAccruedIncome",
};

export const NOTE_SHARE_CAPITAL_FACTS = {
  shares: "core:NumberSharesIssuedFullyPaid",
  parValue: "core:ParValueShare",
  nominalValue: "core:NominalValueAllottedShareCapital",
};

const SHARE_CLASS_MEMBERS = {
  "bus:OrdinaryShareClass1": "ordinaryShares",
  "bus:PreferenceShareClass1": "preferenceShares",
  "bus:DeferredShareClass1": "deferredShares",
  "bus:OtherShareClass1": "otherShares",
};

export const NOTE_TAX_FACT = "core:CurrentTaxForPeriod";

function unescapeXmlText(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function carriesFact(document, name) {
  return document.includes(`name="${name}"`);
}

// Each monetary fact of a concept, with its context and its value in whole pounds.
function figuresOf(document, name) {
  const pattern = new RegExp(`<ix:nonFraction name="${name}" contextRef="([^"]+)"([^>]*)>([^<]*)</ix:nonFraction>`, "g");
  return Array.from(document.matchAll(pattern), ([, contextRef, attributes, text]) => {
    const digits = text.replace(/[,\s]/g, "");
    let value = NaN;
    // A fact stated in hundreds or thousands carries the power of ten in its scale.
    const scaled = Number(digits) * 10 ** Number(/\sscale="(-?\d+)"/.exec(attributes)?.[1] ?? 0);
    if (/^\d+$/.test(digits) && Number.isInteger(scaled)) value = scaled;
    else if (/^-?$/.test(digits)) value = 0;
    return { contextRef, value: /\ssign="-"/.test(attributes) ? -value : value };
  });
}

function instantOf(document, contextRef) {
  const context = new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1];
  return /<xbrli:instant>([^<]+)</.exec(context ?? "")?.[1] ?? null;
}

function policiesOf(document) {
  const policies = {};
  let unreadable = false;
  for (const [field, name] of Object.entries(NOTE_POLICY_FACTS)) {
    const text = textFactOf(document, name);
    if (text !== null) policies[field] = text;
    else if (carriesFact(document, name)) unreadable = true;
  }
  return { policies, unreadable };
}

function controllingPartyOf(document) {
  const ultimate = textFactOf(document, NOTE_CONTROLLING_PARTY_FACTS.ultimate);
  if (ultimate === null) return { controllingParty: null, unreadable: carriesFact(document, NOTE_CONTROLLING_PARTY_FACTS.ultimate) };
  const name = textFactOf(document, NOTE_CONTROLLING_PARTY_FACTS.name);
  if (name === null) {
    return {
      controllingParty: { ultimate: false },
      unreadable: ultimate !== "false" || carriesFact(document, NOTE_CONTROLLING_PARTY_FACTS.name),
    };
  }
  return { controllingParty: { name, ultimate: ultimate === "true" }, unreadable: false };
}

// One row per director the note names: the name the terms are written after, and the four figures
// on the contexts of that director's officer position.
function directorsAdvancesOf(document, periodEnd) {
  if (!carriesFact(document, NOTE_ADVANCE_FACTS.balance)) return { directorsAdvances: [], unreadable: false };
  const termsPattern = new RegExp(
    `<p>([^<]*): <ix:nonNumeric name="${NOTE_ADVANCE_FACTS.terms}" contextRef="[^"]*-director-(\\d+)-advance-1">([^<]*)</ix:nonNumeric></p>`,
    "g",
  );
  const balances = figuresOf(document, NOTE_ADVANCE_FACTS.balance);
  const made = figuresOf(document, NOTE_ADVANCE_FACTS.advanced);
  const repaid = figuresOf(document, NOTE_ADVANCE_FACTS.repaid);
  const ofDirector = (figures, position) => figures.filter(({ contextRef }) => contextRef.endsWith(`-director-${position}`));
  const directorsAdvances = Array.from(document.matchAll(termsPattern), ([, name, position, terms]) => {
    const balance = ofDirector(balances, position);
    return {
      name: unescapeXmlText(name),
      terms: unescapeXmlText(terms),
      balanceAtStart: balance.find(({ contextRef }) => instantOf(document, contextRef) !== periodEnd)?.value,
      advanced: ofDirector(made, position)[0]?.value,
      repaid: ofDirector(repaid, position)[0]?.value,
      balanceAtEnd: balance.find(({ contextRef }) => instantOf(document, contextRef) === periodEnd)?.value,
    };
  });
  const complete = directorsAdvances.every((row) => Object.values(row).every((value) => value !== undefined && !Number.isNaN(value)));
  return complete && directorsAdvances.length > 0 ? { directorsAdvances, unreadable: false } : { directorsAdvances: [], unreadable: true };
}

// The contingent liabilities class member of a context, or null when it has none.
function contingentClassOf(document, contextRef) {
  const context = new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1] ?? "";
  return /<xbrldi:explicitMember dimension="core:ContingentLiabilitiesClassesDimension">([^<]+)</.exec(context)?.[1] ?? null;
}

// The items of a kind of commitment the note lists one by one, each with its amount in whole pounds
// when it has one; null when the note gives the kind as one item.
function listedCommitmentsOf(document, field) {
  const list = new RegExp(`<ul class="commitment-items commitment-${field}">([\\s\\S]*?)</ul>`).exec(document)?.[1];
  if (!list) return null;
  return Array.from(list.matchAll(/<li>([^<]*)<\/li>/g), ([, text]) => {
    const withAmount = /^([\s\S]*): £([\d,]+)$/.exec(text);
    return withAmount
      ? { description: unescapeXmlText(withAmount[1]), amount: Number(withAmount[2].replace(/,/g, "")) }
      : { description: unescapeXmlText(text) };
  });
}

// The commitments note and the off-balance sheet arrangements note, item by item: the amount at the
// balance sheet date and the description of each, told apart by the class member of their context.
function commitmentsOf(document) {
  const names = [...new Set(Object.values(NOTE_COMMITMENT_FACTS).flatMap(({ amount, description }) => [amount, description]))];
  const untaggedParts = document.includes('<ul class="commitment-items') || document.includes('<p class="commitments-security">');
  if (!untaggedParts && ![...names, NOTE_OFF_BALANCE_SHEET_FACT].some((name) => carriesFact(document, name))) {
    return { commitments: null, unreadable: false };
  }
  const descriptionsOf = (name) =>
    Array.from(
      document.matchAll(new RegExp(`<ix:nonNumeric name="${name}" contextRef="([^"]+)">([^<]*)</ix:nonNumeric>`, "g")),
      ([, contextRef, text]) => ({ contextRef, text: unescapeXmlText(text) }),
    );
  const commitments = {};
  let unreadable = false;
  for (const [field, { amount, description, member }] of Object.entries(NOTE_COMMITMENT_FACTS)) {
    const listed = listedCommitmentsOf(document, field);
    if (listed) {
      commitments[field] = listed;
      continue;
    }
    const ofItem = ({ contextRef }) => contingentClassOf(document, contextRef) === (member ?? null);
    const figure = figuresOf(document, amount).find(ofItem);
    const text = descriptionsOf(description).find(ofItem);
    if (!figure && !text) continue;
    if (!figure && text && field === "contingencies") commitments[field] = [{ description: text.text }];
    else if (!figure || !text || Number.isNaN(figure.value)) unreadable = true;
    else commitments[field] = [{ description: text.text, amount: figure.value }];
  }
  for (const field of LISTED_COMMITMENT_KINDS) {
    const listed = listedCommitmentsOf(document, field);
    if (listed) commitments[field] = listed;
  }
  const security = /<p class="commitments-security">[^<]*?: ([^<]*)<\/p>/.exec(document)?.[1];
  if (security) commitments.securityGiven = unescapeXmlText(security);
  const arrangements = textFactOf(document, NOTE_OFF_BALANCE_SHEET_FACT);
  if (arrangements) commitments.offBalanceSheetArrangements = arrangements;
  return { commitments: Object.keys(commitments).length ? commitments : null, unreadable };
}

// The guarantees given for directors, each by the director the paragraph names and the three
// specific guarantee facts on that director's officer context and guarantee member. The amounts
// written off or waived of an advance carry no tag, so they do not come back.
function directorsGuaranteesOf(document) {
  if (!carriesFact(document, NOTE_GUARANTEE_FACTS.terms)) return { directorsGuarantees: [], unreadable: false };
  const termsPattern = new RegExp(
    `<p>([^<]*): <ix:nonNumeric name="${NOTE_GUARANTEE_FACTS.terms}" contextRef="[^"]*(-director-\\d+-guarantee-\\d+)">([^<]*)</ix:nonNumeric>`,
    "g",
  );
  const maximum = figuresOf(document, NOTE_GUARANTEE_FACTS.maximumLiability);
  const paid = figuresOf(document, NOTE_GUARANTEE_FACTS.amountPaid);
  const directorsGuarantees = Array.from(document.matchAll(termsPattern), ([, name, member, terms]) => {
    const amountPaid = paid.find(({ contextRef }) => contextRef.endsWith(member))?.value;
    return {
      name: unescapeXmlText(name),
      terms: unescapeXmlText(terms),
      maximumLiability: maximum.find(({ contextRef }) => contextRef.endsWith(member))?.value,
      ...(amountPaid === undefined ? {} : { amountPaid }),
    };
  });
  const complete = directorsGuarantees.every((row) => Object.values(row).every((value) => value !== undefined && !Number.isNaN(value)));
  return complete && directorsGuarantees.length > 0
    ? { directorsGuarantees, unreadable: false }
    : { directorsGuarantees: [], unreadable: true };
}

// The figures of the intangible assets note: the opening cost and amortisation are the facts at the
// instant before the period, the movements the facts of the period.
function intangibleAssetNoteOf(document, periodEnd) {
  if (!Object.values(NOTE_INTANGIBLE_FACTS).some((name) => carriesFact(document, name)))
    return { intangibleAssetNote: null, unreadable: false };
  const atStart = (name) =>
    figuresOf(document, name).find(({ contextRef }) => {
      const instant = instantOf(document, contextRef);
      return instant !== null && instant !== periodEnd;
    })?.value;
  const inPeriod = (name) => figuresOf(document, name).find(({ contextRef }) => instantOf(document, contextRef) === null)?.value;
  const note = {
    costAtStart: atStart(NOTE_INTANGIBLE_FACTS.cost),
    additions: inPeriod(NOTE_INTANGIBLE_FACTS.additions),
    disposals: inPeriod(NOTE_INTANGIBLE_FACTS.disposals),
    amortisationAtStart: atStart(NOTE_INTANGIBLE_FACTS.amortisation),
    amortisationCharge: inPeriod(NOTE_INTANGIBLE_FACTS.amortisationCharge),
    amortisationOnDisposals: inPeriod(NOTE_INTANGIBLE_FACTS.amortisationOnDisposals),
  };
  const complete = Object.values(note).every((value) => value !== undefined && !Number.isNaN(value));
  return complete ? { intangibleAssetNote: note, unreadable: false } : { intangibleAssetNote: null, unreadable: true };
}

// The balance sheet lines the books mapping does not give as the forms file them, by the concept and
// the dimension members of the context each is tagged on: the creditor splits, the provisions, the
// creditors after one year without the provisions, the micro-entity headings outside the totals, the
// debtors due after more than one year, and a small company's called up share capital not paid among
// its debtors.
// A line with earlierName is read from that concept when the document does not state name: documents
// filed with the taxation line on the total's concept keep it.
const WITHIN_ONE_YEAR = ["core:MaturitiesOrExpirationPeriodsDimension=core:WithinOneYear"];
const AFTER_ONE_YEAR = ["core:MaturitiesOrExpirationPeriodsDimension=core:AfterOneYear"];
export const BALANCE_SHEET_LINE_FACTS = {
  bankLoansOverdrafts: { name: "core:BankBorrowingsOverdrafts", members: WITHIN_ONE_YEAR },
  taxationSocialSecurity: {
    name: "core:OtherTaxationSocialSecurityPayable",
    earlierName: "core:TaxationSocialSecurityPayable",
    members: WITHIN_ONE_YEAR,
  },
  accruals: {
    name: "core:AccruedLiabilities",
    members: ["core:FinancialInstrumentCurrentNon-currentDimension=core:CurrentFinancialInstruments", ...WITHIN_ONE_YEAR],
  },
  creditorsAfterOneYear: { name: "core:Creditors", members: AFTER_ONE_YEAR },
  bankLoansAfterOneYear: { name: "core:BankBorrowingsOverdrafts", members: AFTER_ONE_YEAR },
  amountsOwedToDirectors: { name: "core:AmountsOwedToDirectors", members: AFTER_ONE_YEAR },
  amountsOwedToGroupUndertakings: { name: "core:AmountsOwedToGroupUndertakings", members: AFTER_ONE_YEAR },
  provisionsForLiabilities: { name: "core:ProvisionsForLiabilitiesBalanceSheetSubtotal", members: [] },
  calledUpShareCapitalNotPaid: { name: "core:CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset", members: [] },
  prepaymentsAccruedIncome: { name: "core:PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal", members: [] },
  accrualsDeferredIncome: { name: "core:AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal", members: [] },
  debtorsAfterOneYear: { name: "core:Debtors", members: AFTER_ONE_YEAR },
  deferredTax: { name: "core:DeferredTaxLiabilities", members: [] },
  calledUpShareCapitalNotPaidInDebtors: { name: "core:CalledUpShareCapitalNotPaidCurrentAsset", members: [] },
};

function membersOf(document, contextRef) {
  const context = new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1] ?? "";
  return Array.from(
    context.matchAll(/<xbrldi:explicitMember dimension="([^"]+)">([^<]+)<\/xbrldi:explicitMember>/g),
    ([, dimension, member]) => `${dimension}=${member}`,
  ).sort();
}

/**
 * The balance sheet lines of BALANCE_SHEET_LINE_FACTS a filed document states, per year: the facts at
 * the balance sheet date and at the date before the period. unreadable is true when one is stated
 * with a value that is not a whole number of pounds.
 * @param {string} document - the filed iXBRL
 * @returns {{current: Record<string, number>, prior: Record<string, number>, unreadable: boolean}}
 */
export function balanceSheetLinesOf(document) {
  const periodEnd = filedPeriodOf(document)?.periodEnd;
  const lines = { current: {}, prior: {}, unreadable: false };
  for (const [line, { name, earlierName, members }] of Object.entries(BALANCE_SHEET_LINE_FACTS)) {
    const wanted = [...members].sort().join("|");
    const onTheLine = (concept) =>
      figuresOf(document, concept).filter(
        ({ contextRef }) => instantOf(document, contextRef) !== null && membersOf(document, contextRef).join("|") === wanted,
      );
    const stated = onTheLine(name);
    for (const { contextRef, value } of stated.length > 0 || !earlierName ? stated : onTheLine(earlierName)) {
      if (Number.isNaN(value)) lines.unreadable = true;
      else lines[instantOf(document, contextRef) === periodEnd ? "current" : "prior"][line] = value;
    }
  }
  // Where debtors are split by when they fall due, the mapping reads the part within one year as the
  // debtors; the total stands on the debtors note.
  for (const { contextRef, value } of figuresOf(document, "core:Debtors")) {
    const instant = instantOf(document, contextRef);
    const year = lines[instant === periodEnd ? "current" : "prior"];
    if (instant !== null && membersOf(document, contextRef).length === 0 && year.debtorsAfterOneYear !== undefined && !Number.isNaN(value))
      year.debtors = value;
  }
  return lines;
}

// The lines of the debtors note per year: the facts at the balance sheet date and at the date before
// the period.
function debtorsOf(document, periodEnd) {
  const debtors = { current: {}, prior: {} };
  let unreadable = false;
  for (const [line, name] of Object.entries(NOTE_DEBTOR_FACTS)) {
    for (const { contextRef, value } of figuresOf(document, name)) {
      const instant = instantOf(document, contextRef);
      if (instant === null) continue;
      if (Number.isNaN(value)) unreadable = true;
      else debtors[instant === periodEnd ? "current" : "prior"][line] = value;
    }
  }
  const carried = Object.keys(debtors.current).length + Object.keys(debtors.prior).length > 0;
  return { debtors: carried && !unreadable ? debtors : null, unreadable };
}

// The share capital note: the class is the share class member of the context the number of shares is
// stated in, and the nominal value is the par value of a small company's note or the nominal value of
// a dormant micro-entity's.
function shareCapitalOf(document) {
  const [shares] = figuresOf(document, NOTE_SHARE_CAPITAL_FACTS.shares);
  if (!shares) return { shareCapital: null, unreadable: false };
  const member = membersOf(document, shares.contextRef)
    .find((pair) => pair.startsWith("bus:EntityShareClassesDimension="))
    ?.split("=")[1];
  const nominalText = [NOTE_SHARE_CAPITAL_FACTS.parValue, NOTE_SHARE_CAPITAL_FACTS.nominalValue]
    .map((name) => new RegExp(`<ix:nonFraction name="${name}"[^>]*>([^<]*)</ix:nonFraction>`).exec(document)?.[1])
    .find((text) => text !== undefined);
  const nominalValue = Number(String(nominalText ?? "").replace(/,/g, ""));
  const shareClass = SHARE_CLASS_MEMBERS[member];
  return shareClass && nominalValue > 0
    ? { shareCapital: { shareClass, nominalValue }, unreadable: false }
    : { shareCapital: null, unreadable: true };
}

// The tax on profit note of a filleted copy, which holds no profit and loss account: the current tax
// of each year, by the end date of the year's context.
function taxNoteOf(document, periodEnd) {
  const taxNote = {};
  for (const { contextRef, value } of figuresOf(document, NOTE_TAX_FACT)) {
    const context = new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1];
    const end = /<xbrli:endDate>([^<]+)</.exec(context ?? "")?.[1];
    if (end && !Number.isNaN(value)) taxNote[end === periodEnd ? "current" : "prior"] = value;
  }
  return Object.keys(taxNote).length ? taxNote : null;
}

// The employees note's count for the previous period: the undimensioned count over a period that ends
// before this one. null when the document states none.
export function priorAverageEmployeesOf(document, periodEnd) {
  for (const { contextRef, value } of figuresOf(document, "core:AverageNumberEmployeesDuringPeriod")) {
    const context = new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1] ?? "";
    const end = /<xbrli:endDate>([^<]+)</.exec(context)?.[1];
    if (end && end !== periodEnd && membersOf(document, contextRef).length === 0 && !Number.isNaN(value)) return value;
  }
  return null;
}

/**
 * The notes a filed document carries that the books mapping does not read: the accounting policies,
 * the controlling party, the debtors, the advances to directors, the intangible assets note, the
 * share capital note, a filleted copy's tax note and the previous period's average employees. unreadable names each note the document carries
 * that its facts do not give.
 * @param {string} document - the filed iXBRL
 * @returns {{policies: Record<string,string>, controllingParty: object|null, debtors: object|null, directorsAdvances: object[], intangibleAssetNote: object|null, shareCapital: object|null, taxNote: {current?: number, prior?: number}|null, priorAverageEmployees: number|null, unreadable: string[]}}
 */
// The pounds of a printed amount such as "£1,500", or NaN.
const poundsOf = (text) => (/^[\d,]+$/.test(text ?? "") ? Number(text.replace(/,/g, "")) : NaN);

// The text of each list item of a class the small company builder prints, by the item's own class.
function listItemsOf(document, itemPattern) {
  return Array.from(document.matchAll(new RegExp(`<li class="${itemPattern}">([\\s\\S]*?)</li>`, "g")), (match) => match.slice(1));
}

/**
 * The Schedule 1 notes of filed small company accounts (paragraphs 55, 61, 64, 65, 66 and the
 * dividends), as the request carries them: the tagged facts, and the items of each list by the
 * class of the line they sit on. A note the document does not carry is left out.
 * @param {string} document - the filed iXBRL
 * @returns {object}
 */
export function scheduleOneNotesOf(document) {
  const notes = {};
  const contextOf = (contextRef) => new RegExp(`<xbrli:context id="${contextRef}">([\\s\\S]*?)</xbrli:context>`).exec(document)?.[1] ?? "";
  const fiveYears = figuresOf(document, "core:Creditors").find(({ contextRef }) =>
    contextOf(contextRef).includes("core:MoreThanFiveYears"),
  );
  if (fiveYears) notes.creditorsAfterFiveYears = fiveYears.value;
  const securedDebts = listItemsOf(document, "secured-debt secured-([A-Za-z]+)").map(([line, text]) => {
    const [, amount, security] = /: £([\d,]+)\. ([\s\S]*)$/.exec(unescapeXmlText(text)) ?? [];
    return { line, amount: poundsOf(amount), security };
  });
  if (securedDebts.length) notes.securedDebts = securedDebts;
  const exceptionalItems = listItemsOf(document, "exceptional exceptional-([A-Za-z]+)").map(([line, html]) => {
    const [, amount, description] = /£<ix:nonFraction[^>]*>([\d,]+)<\/ix:nonFraction>\. ([\s\S]*)$/.exec(html) ?? [];
    return { line, description: unescapeXmlText(description ?? ""), amount: poundsOf(amount) };
  });
  if (exceptionalItems.length) notes.exceptionalItems = exceptionalItems;
  const events = textFactOf(document, "core:DescriptionEventAfterReportingDate");
  if (events) notes.eventsAfterPeriod = events;
  const parentName = textFactOf(document, "core:NameParentSmallestGroupInWhichResultsAreConsolidated");
  if (parentName) {
    notes.parentUndertaking = { name: parentName, registeredOffice: textFactOf(document, "core:AddressParentSmallestGroup") };
  }
  const relatedPartyTransactions = listItemsOf(document, "related-party").map(([html]) => ({
    relationship: unescapeXmlText(/<span class="related-party-relationship">([^<]*)<\/span>/.exec(html)?.[1] ?? ""),
    description: unescapeXmlText(/<span class="related-party-description">([^<]*)<\/span>/.exec(html)?.[1] ?? ""),
    amount: poundsOf(/£([\d,]+)\.$/.exec(html)?.[1]),
  }));
  if (relatedPartyTransactions.length) notes.relatedPartyTransactions = relatedPartyTransactions;
  const declared = figuresOf(document, "core:DividendsPaidOnShares")[0]?.value;
  if (declared !== undefined) {
    const unpaid = /<p class="dividends-unpaid">[^<]*?£([\d,]+)/.exec(document)?.[1];
    notes.dividends = { declared, ...(unpaid ? { unpaidAtPeriodEnd: poundsOf(unpaid) } : {}) };
  }
  return notes;
}

export function notesOf(document) {
  const periodEnd = filedPeriodOf(document)?.periodEnd;
  const policies = policiesOf(document);
  const controllingParty = controllingPartyOf(document);
  const debtors = debtorsOf(document, periodEnd);
  const advances = directorsAdvancesOf(document, periodEnd);
  const guarantees = directorsGuaranteesOf(document);
  const commitments = commitmentsOf(document);
  const intangible = intangibleAssetNoteOf(document, periodEnd);
  const shareCapital = shareCapitalOf(document);
  const unreadable = [
    ["policies", policies.unreadable],
    ["controllingParty", controllingParty.unreadable],
    ["debtors", debtors.unreadable],
    ["directorsAdvances", advances.unreadable],
    ["directorsGuarantees", guarantees.unreadable],
    ["commitments", commitments.unreadable],
    ["intangibleAssetNote", intangible.unreadable],
    ["shareCapital", shareCapital.unreadable],
  ]
    .filter(([, isUnreadable]) => isUnreadable)
    .map(([note]) => note);
  return {
    policies: policies.policies,
    controllingParty: controllingParty.controllingParty,
    debtors: debtors.debtors,
    directorsAdvances: advances.directorsAdvances,
    directorsGuarantees: guarantees.directorsGuarantees,
    commitments: commitments.commitments,
    intangibleAssetNote: intangible.intangibleAssetNote,
    shareCapital: shareCapital.shareCapital,
    taxNote: taxNoteOf(document, periodEnd),
    priorAverageEmployees: priorAverageEmployeesOf(document, periodEnd),
    scheduleOne: scheduleOneNotesOf(document),
    goingConcern: goingConcernOf(document),
    unreadable,
  };
}

/**
 * The next step of a refusal, as the link its sentence names: back to the receipts, to the filing's
 * record, or to the other accounts form with the receipt carried.
 * @param {"receipts"|"record"|"small"|"micro"} step
 * @param {string} receiptName - the receipt the amend address names
 * @returns {{label: string, href: string}}
 */
export function refusalNextStep(step, receiptName) {
  const receipt = encodeURIComponent(receiptName);
  return {
    receipts: { label: siteText("ch.revision.next-receipts", "Back to your receipts"), href: "../hmrc/receipt/receipts.html" },
    record: { label: siteText("ch.revision.next-record", "See the filing"), href: `filings.html?receipt=${receipt}` },
    small: {
      label: siteText("ch.revision.next-small", "Revise them on the small company accounts page"),
      href: `fileSmallCompanyAccounts.html?amend=${receipt}`,
    },
    micro: {
      label: siteText("ch.revision.next-micro", "Revise them on the micro-entity accounts page"),
      href: `fileMicroEntityAccounts.html?amend=${receipt}`,
    },
  }[step];
}

/**
 * Read a receipt and the accounts it filed.
 * @param {string} receiptName - the receipt's stored name
 * @param {{fetchReceipt: (name: string) => Promise<Response>, loadBundle: () => Promise<object>}} io
 * @returns {Promise<{refusal: string, next: "receipts"|"record"}|{source: object}>}
 */
export async function readRevisionSource(receiptName, { fetchReceipt, loadBundle }) {
  const response = await fetchReceipt(receiptName);
  if (!response.ok) {
    return {
      refusal: siteText("ch.revision.refuse-load", "We could not load that receipt. Open the filing again from your receipts."),
      next: "receipts",
    };
  }
  const receipt = await response.json();
  const refusal = refusalOf(receipt);
  // A receipt that is missing or not accounts has no accounts record to go back to.
  if (refusal) return { refusal, next: receipt?.kind === ACCOUNTS_RECEIPT_KIND ? "record" : "receipts" };
  const bundle = await loadBundle();
  return { source: { ...revisionSourceOf(receipt, bundle), receiptName } };
}

// The register's accounts types, as the filing history names them, in words.
const ACCOUNTS_TYPE_TEXT = {
  "micro-entity": () => siteText("ch.revision.type-micro-entity", "Micro-entity"),
  "small": () => siteText("ch.revision.type-small", "Small company"),
  "total-exemption-full": () => siteText("ch.revision.type-total-exemption-full", "Small company, full"),
  "total-exemption-small": () => siteText("ch.revision.type-total-exemption-small", "Small company, abbreviated"),
  "unaudited-abridged": () => siteText("ch.revision.type-unaudited-abridged", "Small company, abridged"),
  "dormant": () => siteText("ch.revision.type-dormant", "Dormant company"),
  "full": () => siteText("ch.revision.type-full", "Full"),
};

/**
 * The accounts type of a set on the register, in words: the register's own name, with its hyphens as
 * spaces, where this page has no words for it.
 * @param {string|undefined} accountsType - the filing history's type, for example micro-entity
 */
export function accountsTypeText(accountsType) {
  if (!accountsType) return siteText("ch.revision.type-unknown", "Accounts");
  return ACCOUNTS_TYPE_TEXT[accountsType]?.() ?? accountsType.replace(/-/g, " ");
}

/**
 * The next step a refusal of a revision chosen from the register offers: the page again, from the
 * company lookup.
 * @param {string} page - the accounts page's file name
 * @returns {{label: string, href: string}}
 */
export function registerRefusalNextStep(page) {
  return { label: siteText("ch.revision.next-start-again", "Start again"), href: page };
}

/**
 * Read the sets of accounts the register holds for a company, newest first as the register lists them.
 * @param {string} companyNumber
 * @param {{fetchFiledAccounts: (companyNumber: string) => Promise<Response>}} io
 * @returns {Promise<{refusal: string}|{sets: object[], truncated: boolean}>} truncated when the register's list stops short of the company's oldest set
 */
export async function readRegisterSets(companyNumber, { fetchFiledAccounts }) {
  const response = await fetchFiledAccounts(companyNumber);
  if (!response.ok) {
    return {
      refusal: siteText(
        "ch.revision.register-load",
        "We could not read the accounts Companies House holds for this company. Try again in a few minutes.",
      ),
    };
  }
  const body = await response.json();
  const sets = (body?.filedAccounts ?? []).filter((set) => set.madeUpDate);
  if (sets.length === 0) {
    return {
      refusal: siteText(
        "ch.revision.register-none",
        "Companies House holds no accounts for this company, so there are no accounts for revised accounts to replace. Nothing has been filed.",
      ),
    };
  }
  return { sets, truncated: body.truncated === true };
}

/**
 * The amended accounts the register already holds for the period a set is made up to, or undefined.
 * Revised accounts filed now replace them.
 * @param {object[]} sets - the register's sets, from readRegisterSets
 * @param {object} set - the chosen set
 */
export function amendedSetFor(sets, set) {
  return sets.find((other) => other.amended && other.madeUpDate === set.madeUpDate);
}

/**
 * List the register's sets as a table with a button on each row that chooses it.
 * @param {HTMLElement} holder - where the table goes
 * @param {object[]} sets - the register's sets, from readRegisterSets
 * @param {(set: object) => void} onChoose
 */
export function renderRegisterSets(holder, sets, onChoose) {
  const table = document.createElement("table");
  table.className = "data-table register-sets";
  const caption = document.createElement("caption");
  caption.textContent = siteText("ch.revision.register-caption", "Accounts on the Companies House register");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const title of [
    siteText("ch.revision.register-made-up", "Made up to"),
    siteText("ch.revision.register-filed", "Filed on"),
    siteText("ch.revision.register-type", "Type"),
    siteText("ch.revision.register-choose", "Revise"),
  ]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = title;
    headRow.append(cell);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  sets.forEach((set, index) => {
    const row = document.createElement("tr");
    row.dataset.transactionId = set.transactionId;
    const madeUp = document.createElement("td");
    madeUp.textContent = longDateText(set.madeUpDate);
    const filed = document.createElement("td");
    filed.textContent = set.filedOn ? longDateText(set.filedOn) : "";
    const type = document.createElement("td");
    type.textContent = accountsTypeText(set.accountsType);
    if (set.amended) {
      const mark = document.createElement("strong");
      mark.className = "register-set-amended";
      mark.textContent = siteText("ch.revision.register-amended", "Amended");
      type.append(" ", mark);
    }
    const choose = document.createElement("td");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-secondary";
    button.id = `chooseRegisterSet${index}`;
    button.textContent = siteText("ch.revision.register-choose-set", "Revise these accounts");
    button.setAttribute(
      "aria-label",
      siteText("ch.revision.register-choose-set-label", "Revise the accounts made up to {date}", { date: longDateText(set.madeUpDate) }),
    );
    button.addEventListener("click", () => onChoose(set));
    choose.append(button);
    row.append(madeUp, filed, type, choose);
    body.append(row);
  });
  table.append(caption, head, body);
  holder.replaceChildren(table);
}

/**
 * The accounts a set on the register holds, for a revision. A set with an iXBRL document is read
 * and mapped as a receipt's document is, as first accounts when the register's whole list holds no
 * earlier set; a list cut short says nothing about earlier sets, so its oldest set needs its prior year.
 * A set held as a PDF only, or a document this page cannot read, gives its period end, and the
 * customer types the figures and the original approval date.
 * @param {string} companyNumber
 * @param {object} set - the chosen set, from readRegisterSets
 * @param {{sets: object[], truncated: boolean}} register - the register's sets, from readRegisterSets
 * @param {{fetchDocument: (companyNumber: string, transactionId: string) => Promise<Response>, loadBundle: () => Promise<object>}} io
 * @returns {Promise<{refusal: string}|{source: object}>}
 */
export async function readRegisterRevisionSource(companyNumber, set, register, { fetchDocument, loadBundle }) {
  if (!set.ixbrl) return { source: typedRevisionSourceOf(companyNumber, set, "pdf") };
  const response = await fetchDocument(companyNumber, set.transactionId);
  // No iXBRL after all, or one too large to answer: the customer types the accounts, as for a PDF.
  if (response.status === 404 || response.status === 413) return { source: typedRevisionSourceOf(companyNumber, set, "pdf") };
  if (!response.ok) {
    return {
      refusal: siteText(
        "ch.revision.register-document-load",
        "We could not read those accounts from Companies House. Try again in a few minutes.",
      ),
    };
  }
  const body = await response.json();
  const bundle = await loadBundle();
  const firstAccounts = !register.truncated && !register.sets.some((other) => other.madeUpDate < set.madeUpDate);
  try {
    return { source: { ...filedDocumentSourceOf(body.document, companyNumber, bundle, { firstAccounts }), registerSet: set } };
  } catch (error) {
    if (error?.name !== "IxbrlError") throw error;
    console.warn(`The accounts made up to ${set.madeUpDate} do not map, so the customer types them:`, error.message);
    return { source: typedRevisionSourceOf(companyNumber, set, "unreadable") };
  }
}

/**
 * A revision of a set the register holds as a PDF only, or in a document this page cannot read: its
 * period end, and nothing else read.
 * @param {string} companyNumber
 * @param {object} set
 * @param {"pdf"|"unreadable"} typed - why the customer types the accounts
 */
export function typedRevisionSourceOf(companyNumber, set, typed) {
  return { regime: null, companyNumber, approvalDate: "", period: { end: set.madeUpDate }, registerSet: set, typed };
}

/**
 * The notes a revision chosen from the register shows above its texts: that the customer types the
 * figures and the original approval date of a set held as a PDF only, and that revised accounts filed
 * now replace amended accounts already on the register for the period.
 * @param {HTMLElement} holder - the page's revisionRegisterNote
 * @param {object} source - from readRegisterRevisionSource
 * @param {object[]} sets - the register's sets
 */
export function showRegisterNotes(holder, source, sets) {
  const lines = [];
  if (source.typed === "pdf") {
    lines.push(
      siteText(
        "ch.revision.register-typed",
        "Companies House holds the accounts made up to {date} as a PDF, so this page cannot read them. Type the figures as they should be, and the date the original accounts were approved.",
        { date: longDateText(source.registerSet.madeUpDate) },
      ),
    );
  }
  if (source.typed === "unreadable") {
    lines.push(
      siteText(
        "ch.revision.register-unreadable",
        "This page cannot read the figures in the accounts made up to {date} that Companies House holds. Type the figures as they should be, and the date the original accounts were approved.",
        { date: longDateText(source.registerSet.madeUpDate) },
      ),
    );
  }
  const amended = amendedSetFor(sets, source.registerSet);
  if (amended) {
    lines.push(
      siteText(
        "ch.revision.register-replaces-amended",
        "Companies House already holds amended accounts for this period, filed on {date}. These revised accounts replace them.",
        { date: longDateText(amended.filedOn) },
      ),
    );
  }
  holder.replaceChildren(
    ...lines.map((line) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = line;
      return paragraph;
    }),
  );
  holder.hidden = lines.length === 0;
}

const originalDateNeeded = () =>
  siteText("ch.revision.need-original-date", "Enter the date the original accounts were approved, as the filed accounts show it");
const nonComplianceNeeded = () => siteText("ch.revision.need-non-compliance", "Say what was wrong with the original accounts");
const amendmentsNeeded = () => siteText("ch.revision.need-amendments", "Say what the revised accounts change");

/**
 * The problems with a revision: each revision text is required, and the revised accounts are
 * approved on or after the date the original accounts were approved.
 * @param {{originalDateOfApproval: string, nonCompliance: string, amendments: string, dateApproved: string}} revision
 * @returns {{field: "originalDateOfApproval"|"nonCompliance"|"amendments"|"dateApproved", message: string}[]}
 */
export function checkRevision({ originalDateOfApproval, nonCompliance, amendments, dateApproved }) {
  const problems = [];
  if (!String(originalDateOfApproval ?? "").trim()) problems.push({ field: "originalDateOfApproval", message: originalDateNeeded() });
  if (!String(nonCompliance ?? "").trim()) problems.push({ field: "nonCompliance", message: nonComplianceNeeded() });
  if (!String(amendments ?? "").trim()) problems.push({ field: "amendments", message: amendmentsNeeded() });
  if (dateApproved && originalDateOfApproval && dateApproved < originalDateOfApproval) {
    problems.push({
      field: "dateApproved",
      message: siteText(
        "ch.revision.date-before-original",
        "The revised accounts must be approved on or after {date}, when the original accounts were approved",
        {
          date: originalDateOfApproval,
        },
      ),
    });
  }
  return problems;
}

/**
 * Whether the revised accounts were approved more than the delivery days before today.
 * @param {string} dateApproved - YYYY-MM-DD
 * @param {Date} today
 */
export function isPastDeliveryDays(dateApproved, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateApproved ?? ""))) return false;
  const approved = Date.parse(`${dateApproved}T00:00:00Z`);
  const startOfToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return startOfToday - approved > DELIVERY_DAYS * DAY_MS;
}

/**
 * Show the revision section for a source and leave the texts to the customer.
 * @param {{section: HTMLElement, originalDate: HTMLInputElement, nonCompliance: HTMLTextAreaElement, amendments: HTMLTextAreaElement}} elements
 * @param {{approvalDate: string}} source
 */
export function showRevisionSection({ section, originalDate, nonCompliance, amendments }, source) {
  // A set held as a PDF gives its period end alone, and the customer types the start.
  if (source.typed) document.getElementById("periodEnd").value = source.period.end;
  document.getElementById("periodStart").readOnly = !source.typed;
  document.getElementById("periodEnd").readOnly = true;
  originalDate.value = source.approvalDate || "";
  originalDate.readOnly = Boolean(source.approvalDate);
  originalDate.required = !source.approvalDate;
  originalDate.dataset.requiredMessage = originalDateNeeded();
  nonCompliance.required = true;
  nonCompliance.dataset.requiredMessage = nonComplianceNeeded();
  amendments.required = true;
  amendments.dataset.requiredMessage = amendmentsNeeded();
  section.hidden = false;
}

const NOTE_TITLE = {
  policies: () => siteText("ch.revision.note-policies", "accounting policies"),
  controllingParty: () => siteText("ch.revision.note-controlling-party", "controlling party"),
  debtors: () => siteText("ch.revision.note-debtors", "debtors"),
  directorsAdvances: () => siteText("ch.revision.note-directors-advances", "advances and credits to directors"),
  directorsGuarantees: () => siteText("ch.revision.note-directors-guarantees", "guarantees given for directors"),
  commitments: () => siteText("ch.revision.note-commitments", "financial commitments, guarantees and contingencies"),
  intangibleAssetNote: () => siteText("ch.revision.note-intangible-assets", "intangible assets"),
  shareCapital: () => siteText("ch.revision.note-share-capital", "called up share capital"),
};

const box = (id) => document.getElementById(id);

const BALANCE_SHEET_LINE_TITLE = {
  bankLoansOverdrafts: () => siteText("ch.revision.line-bank-loans-overdrafts", "bank loans and overdrafts"),
  taxationSocialSecurity: () => siteText("ch.revision.line-taxation-social-security", "taxation and social security"),
  accruals: () => siteText("ch.revision.line-accruals", "accruals"),
  creditorsAfterOneYear: () => siteText("ch.revision.line-creditors-after-one-year", "creditors after more than one year"),
  bankLoansAfterOneYear: () => siteText("ch.revision.line-bank-loans-after-one-year", "bank loans after more than one year"),
  amountsOwedToDirectors: () => siteText("ch.revision.line-amounts-owed-to-directors", "amounts owed to directors"),
  amountsOwedToGroupUndertakings: () =>
    siteText("ch.revision.line-amounts-owed-to-group-undertakings", "amounts owed to group undertakings"),
  provisionsForLiabilities: () => siteText("ch.revision.line-provisions", "provisions for liabilities"),
  calledUpShareCapitalNotPaid: () => siteText("ch.revision.line-share-capital-not-paid", "called up share capital not paid"),
  prepaymentsAccruedIncome: () => siteText("ch.revision.line-prepayments", "prepayments and accrued income"),
  accrualsDeferredIncome: () => siteText("ch.revision.line-accruals-deferred-income", "accruals and deferred income"),
};

// Fill each balance sheet line into the form's box for its year, over what the books mapping gave,
// and answer the titles of the lines the document states and this form has no box for.
function fillBalanceSheetLines({ current, prior, unreadable }) {
  const toEnter = new Set();
  for (const [year, lines] of [
    ["current", current],
    ["prior", prior],
  ]) {
    for (const [line, value] of Object.entries(lines)) {
      const lineBox = box(`${year}${line[0].toUpperCase()}${line.slice(1)}`);
      if (lineBox) lineBox.value = String(value);
      else if (value !== 0) toEnter.add(line);
    }
  }
  const titles = Object.keys(BALANCE_SHEET_LINE_TITLE)
    .filter((line) => toEnter.has(line))
    .map((line) => BALANCE_SHEET_LINE_TITLE[line]());
  return unreadable ? [...titles, siteText("ch.revision.line-unreadable", "balance sheet lines")] : titles;
}

// A single-line box drops a line break and joins the words either side; the filed document shows it as a space.
const oneLine = (text) =>
  text
    .split(/\n+/)
    .map((part) => part.trim())
    .join(" ");

const COMMITMENT_KINDS = [
  "financialCommitments",
  "capitalCommitments",
  "pensionCommitments",
  "groupUndertakingCommitments",
  "participatingInterestCommitments",
  "guarantees",
  "contingencies",
];

// Fill each item of the commitments and off-balance sheet notes into its boxes, as filed: a kind
// takes another item on the form for each item past its first.
function fillCommitments(commitments) {
  if (!commitments || !box("commitmentsSection")) return;
  for (const field of COMMITMENT_KINDS) {
    const kind = document.querySelector(`[data-commitment-kind="${field}"]`);
    (commitments[field] ?? []).forEach((item, index) => {
      const target = kind.querySelectorAll(".commitment-item")[index] ?? window.accountsFormSections.addCommitmentItem(kind);
      target.querySelector('[data-commitment-field="description"]').value = item.description;
      target.querySelector('[data-commitment-field="amount"]').value = item.amount === undefined ? "" : String(item.amount);
    });
  }
  if (commitments.securityGiven) box("commitmentsSecurityGiven").value = commitments.securityGiven;
  if (commitments.offBalanceSheetArrangements) box("commitmentsOffBalanceSheet").value = commitments.offBalanceSheetArrangements;
}

// Fill each guarantee into a guarantee item of the advance row of its director: the one row of the
// micro-entity form, or on the small company form the row that names the director, else an empty
// row, else a new one; a row takes another item for each further guarantee of its director.
// Answers the guarantees taken.
function fillDirectorsGuarantees(directorsGuarantees, advanceRows) {
  const taken = [];
  const nameBox = (row) => row.querySelector('[data-advance-field="name"]');
  const rowEmpty = (row) =>
    Array.from(row.querySelectorAll("[data-advance-field], [data-guarantee-field]")).every((input) => input.value.trim() === "");
  const itemEmpty = (item) => Array.from(item.querySelectorAll("[data-guarantee-field]")).every((input) => input.value.trim() === "");
  for (const guarantee of directorsGuarantees) {
    let row;
    if (!box("addDirectorsAdvance")) {
      row = advanceRows()[0];
    } else {
      const rows = Array.from(advanceRows());
      row = rows.find((candidate) => nameBox(candidate).value.trim() === guarantee.name) ?? rows.find(rowEmpty);
      if (!row && rows.length < MAX_DIRECTORS_ADVANCES) {
        box("addDirectorsAdvance").click();
        row = Array.from(advanceRows()).at(-1);
      }
    }
    if (!row) continue;
    if (nameBox(row)) nameBox(row).value = oneLine(guarantee.name);
    const disclosure = row.querySelector(".directors-guarantee");
    const item =
      Array.from(row.querySelectorAll(".directors-guarantee-item")).find(itemEmpty) ??
      window.accountsFormSections.addGuaranteeItem(disclosure);
    const field = (name) => item.querySelector(`[data-guarantee-field="${name}"]`);
    field("terms").value = oneLine(guarantee.terms);
    field("maximumLiability").value = String(guarantee.maximumLiability);
    field("amountPaid").value = guarantee.amountPaid === undefined ? "" : String(guarantee.amountPaid);
    disclosure.open = true;
    taken.push(guarantee);
  }
  return taken;
}

// Fill a repeated list's rows with the items as filed, adding a row for each item past the first.
function fillRepeatedRows(listId, items) {
  const list = box(listId);
  items.forEach((item, index) => {
    const row = list.querySelectorAll(".repeated-row")[index] ?? window.accountsFormSections.addRepeatedRow(list);
    for (const [field, value] of Object.entries(item)) {
      const target = row.querySelector(`[data-row-field="${field}"]`);
      if (target) target.value = typeof value === "number" ? String(value) : oneLine(value);
    }
  });
}

// Fill the small company form's Other notes boxes with the Schedule 1 notes as filed.
function fillScheduleOneNotes(scheduleOne) {
  if (!scheduleOne || !box("scheduleOneNotesSection")) return;
  if (scheduleOne.creditorsAfterFiveYears !== undefined) box("creditorsAfterFiveYears").value = String(scheduleOne.creditorsAfterFiveYears);
  if (scheduleOne.securedDebts) fillRepeatedRows("securedDebtRows", scheduleOne.securedDebts);
  if (scheduleOne.exceptionalItems) fillRepeatedRows("exceptionalItemRows", scheduleOne.exceptionalItems);
  if (scheduleOne.eventsAfterPeriod) box("eventsAfterPeriod").value = scheduleOne.eventsAfterPeriod;
  if (scheduleOne.parentUndertaking) {
    box("parentUndertakingName").value = oneLine(scheduleOne.parentUndertaking.name);
    box("parentUndertakingOffice").value = oneLine(scheduleOne.parentUndertaking.registeredOffice ?? "");
  }
  if (scheduleOne.relatedPartyTransactions) fillRepeatedRows("relatedPartyRows", scheduleOne.relatedPartyTransactions);
  if (scheduleOne.dividends) {
    box("dividendsDeclared").value = String(scheduleOne.dividends.declared);
    box("dividendsUnpaid").value =
      scheduleOne.dividends.unpaidAtPeriodEnd === undefined ? "" : String(scheduleOne.dividends.unpaidAtPeriodEnd);
  }
}

// Fill each note into the form's boxes as filed, and answer the titles of the notes whose facts the
// document carries and does not give, with the advance rows the document holds and the form took.
// Each form has the boxes for every note its builder writes.
function fillNotes(notes) {
  const policyFields = Object.keys(notes.policies);
  for (const field of policyFields) box(field).value = notes.policies[field];
  const morePolicies = policyFields.filter((field) => field !== "accountingPolicies" && field !== "goingConcernStatement");
  if (morePolicies.length && box("morePolicies")) box("morePolicies").open = true;
  fillGoingConcern(notes.goingConcern);
  if (notes.priorAverageEmployees !== null && box("averageEmployeesPriorYear")) {
    box("averageEmployeesPriorYear").value = String(notes.priorAverageEmployees);
  }

  if (notes.controllingParty?.name) {
    box("controllingPartyNamed").checked = true;
    box("controllingPartyName").value = oneLine(notes.controllingParty.name);
    box("controllingPartyUltimate").checked = notes.controllingParty.ultimate;
  } else if (notes.controllingParty) box("controllingPartyNoUltimate").checked = true;

  // The micro-entity balance sheet has no debtors line to split, and its builder writes no debtors note.
  if (notes.debtors && box("currentDebtors")) {
    for (const [year, lines] of Object.entries(notes.debtors)) {
      for (const [line, value] of Object.entries(lines)) box(`${year}${line[0].toUpperCase()}${line.slice(1)}`).value = String(value);
    }
  }

  // One advance row per advance, up to the rows the form takes: the note's limit where the form adds
  // rows, and the one row of the micro-entity form, which names no director because its note is for
  // the director approving the accounts.
  const advanceRows = () => document.querySelectorAll(".directors-advance-row");
  const rowsTaken = Math.min(notes.directorsAdvances.length, box("addDirectorsAdvance") ? MAX_DIRECTORS_ADVANCES : advanceRows().length);
  for (let rows = advanceRows().length; rows < rowsTaken; rows += 1) box("addDirectorsAdvance").click();
  const advancesFilled = notes.directorsAdvances.slice(0, rowsTaken);
  advancesFilled.forEach((advance, index) => {
    for (const [field, value] of Object.entries(advance)) {
      const advanceBox = advanceRows()[index].querySelector(`[data-advance-field="${field}"]`);
      if (advanceBox) advanceBox.value = typeof value === "string" ? oneLine(value) : String(value);
    }
  });
  const guaranteesTaken = fillDirectorsGuarantees(notes.directorsGuarantees, advanceRows);
  // A filleted copy has no directors' report, so a director an advance or a guarantee names may be missing from the list.
  const namedDirectors = [...advancesFilled, ...guaranteesTaken].map((row) => row.name);
  if (box("directors") && namedDirectors.length) {
    const directors = box("directors")
      .value.split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const missing = namedDirectors.filter((name) => !directors.includes(name));
    if (missing.length) box("directors").value = [...directors, ...new Set(missing)].join("\n");
  }

  fillCommitments(notes.commitments);

  if (notes.intangibleAssetNote) {
    box("includeIntangibleAssetNote").checked = true;
    for (const [field, value] of Object.entries(notes.intangibleAssetNote)) {
      box(`intangibleNote${field[0].toUpperCase()}${field.slice(1)}`).value = String(value);
    }
  }

  if (notes.taxNote && box("currentTax")) {
    for (const [year, value] of Object.entries(notes.taxNote)) box(`${year}Tax`).value = String(value);
  }

  fillScheduleOneNotes(notes.scheduleOne);

  // A dormant micro-entity's share capital note comes back through the books mapping, into its own boxes.
  if (notes.shareCapital && box("includeShareCapitalNote")) {
    box("includeShareCapitalNote").checked = true;
    box("shareCapitalClass").value = notes.shareCapital.shareClass;
    box("shareCapitalNominalValue").value = String(notes.shareCapital.nominalValue);
  }
  const guaranteesLeft = guaranteesTaken.length < notes.directorsGuarantees.length;
  return {
    toEnter: Object.keys(NOTE_TITLE)
      .filter((note) => notes.unreadable.includes(note) || (note === "directorsGuarantees" && guaranteesLeft))
      .map((note) => NOTE_TITLE[note]()),
    advanceRows: { filed: notes.directorsAdvances.length, taken: rowsTaken },
  };
}

/**
 * Fill the parts of the filed accounts the books mapping does not give: the notes, the accountants'
 * report and the language the accounts were filed in. The accounts forms share the boxes this fills,
 * and the revision section's notes that name what the customer must enter again.
 * @param {{accountantsReport: object|null, language: string, notes: object}} source
 */
export function fillCarriedOver({ accountantsReport, language, notes, balanceSheetLines }) {
  const filledNotes = fillNotes(notes);
  const notesToEnter = [...fillBalanceSheetLines(balanceSheetLines), ...filledNotes.toEnter];
  const sentences = [];
  if (notesToEnter.length) {
    sentences.push(
      siteText("ch.revision.notes-to-enter", "The filed accounts carry these notes, which you must enter again: {notes}.", {
        notes: notesToEnter.join(", "),
      }),
    );
  }
  if (filledNotes.advanceRows.filed > filledNotes.advanceRows.taken) {
    sentences.push(
      siteText(
        "ch.revision.advance-rows-over",
        "The filed accounts hold {filed} rows of advances to directors and this form takes {taken}, so the rows after row {taken} are not filled.",
        filledNotes.advanceRows,
      ),
    );
  }
  const notesNote = document.getElementById("revisionNotesNote");
  notesNote.textContent = sentences.join(" ");
  notesNote.hidden = sentences.length === 0;
  if (accountantsReport?.accountantsName) {
    document.getElementById("includeAccountantsReport").checked = true;
    document.getElementById("accountantsName").value = accountantsReport.accountantsName;
    document.getElementById("accountantsStatement").value = accountantsReport.statement;
    window.accountsFormSections.showAccountantsReportFields();
  }
  document.getElementById("revisionAccountantsNote").hidden = !accountantsReport?.unreadable;
  if (!document.getElementById("documentLanguageSection").hidden) {
    document.getElementById(language === "cy" ? "documentLanguageCy" : "documentLanguageEn").checked = true;
  }
}

/**
 * Show each problem with the revision beside its field, through the page's form errors; answers true
 * when there is one.
 * @param {{originalDate: HTMLInputElement, nonCompliance: HTMLTextAreaElement, amendments: HTMLTextAreaElement}} elements
 * @param {HTMLInputElement} dateApproved - the approval date of the revised accounts
 */
export function showRevisionProblems(elements, dateApproved) {
  const problems = checkRevision({ ...revisionPayload(elements), dateApproved: dateApproved.value });
  if (problems.length === 0) return false;
  const inputs = {
    originalDateOfApproval: elements.originalDate,
    nonCompliance: elements.nonCompliance,
    amendments: elements.amendments,
    dateApproved,
  };
  // Each line goes once its field meets the rule it names.
  const passes = (field) => () =>
    !checkRevision({ ...revisionPayload(elements), dateApproved: dateApproved.value }).some((problem) => problem.field === field);
  window.formErrors.showFormErrors(problems.map(({ field, message }) => ({ input: inputs[field], message, passes: passes(field) })));
  return true;
}

/**
 * Hide the revision section and leave its fields as an original filing needs them.
 * @param {{section: HTMLElement, originalDate: HTMLInputElement, nonCompliance: HTMLTextAreaElement, amendments: HTMLTextAreaElement}} elements
 */
export function hideRevisionSection({ section, originalDate, nonCompliance, amendments }) {
  for (const id of ["periodStart", "periodEnd"]) document.getElementById(id).readOnly = false;
  document.getElementById("revisionDownloads")?.replaceChildren();
  const registerNote = document.getElementById("revisionRegisterNote");
  if (registerNote) {
    registerNote.replaceChildren();
    registerNote.hidden = true;
  }
  section.hidden = true;
  nonCompliance.required = false;
  amendments.required = false;
  originalDate.required = false;
  originalDate.readOnly = true;
}

/**
 * The revision field of the accounts request a form sends: what the customer typed, and the name of
 * the receipt of the accounts it revises.
 * @param {{originalDate: HTMLInputElement, nonCompliance: HTMLTextAreaElement, amendments: HTMLTextAreaElement}} elements
 * @param {{receiptName: string}} source
 */
export function revisionRequest(elements, source) {
  return { ...revisionPayload(elements), revisesReceipt: source.receiptName };
}

// A form's status line names its own filing; while revising, it states the status the catalogue gives
// revised accounts instead.
const REVISION_STATUS_TEXT = {
  "production": () => [
    siteText("ch.revision.status-production-label", "Status: production."),
    siteText("ch.revision.status-production", "Revised accounts you file here reach the live Companies House register."),
  ],
  "sandbox": () => [
    siteText("ch.revision.status-sandbox-label", "Status: sandbox."),
    siteText("ch.revision.status-sandbox", "Revised accounts you file here go to the Companies House test service and file nothing real."),
  ],
  "preview": () => [
    siteText("ch.revision.status-preview-label", "Status: preview."),
    siteText(
      "ch.revision.status-preview",
      "Revised accounts are a preview here: nothing you file reaches the live Companies House register.",
    ),
  ],
  // activityStatus answers null for an activity that is not listed on prod and whose name carries no
  // sandbox or preview word.
  "simulator": () => [
    siteText("ch.lane.status-simulator", "Status: simulator."),
    siteText(
      "ch.revision.status-simulator",
      "Revised accounts you file here go to a Companies House simulator. Nothing reaches Companies House.",
    ),
  ],
  "not-production": () => [
    siteText("ch.revision.status-not-production-label", "Status: not yet in production."),
    siteText(
      "ch.revision.status-not-production",
      "Revised accounts are not filed for real from here yet. The availability table says what each filing does.",
    ),
  ],
};

/**
 * State the revised accounts activity's status in a form's status line. Answers a function that puts
 * the form's own line back.
 * @param {HTMLElement} statusLine - the form's [data-feature-status] line
 * @returns {Promise<() => void>}
 */
export async function showRevisionStatus(statusLine) {
  const pageLine = statusLine.cloneNode(true);
  const service = await import("/lib/services/catalog-service.js");
  const catalog = service.parseCatalogueText(await service.fetchCatalogText());
  // The lane banner (companies-house-lane.js) knows a deployment whose Companies House is the simulator.
  const simulated = (await window.companiesHouseSimulated?.()) === true;
  const status = simulated
    ? "simulator"
    : (service.activityStatus(catalog.activities?.find((activity) => activity.id === "file-revised-accounts")) ?? "not-production");
  const [label, sentence] = REVISION_STATUS_TEXT[status]();
  const strong = document.createElement("strong");
  strong.textContent = label;
  statusLine.dataset.featureStatus = status;
  statusLine.replaceChildren(strong, ` ${sentence}`);
  return () => {
    statusLine.dataset.featureStatus = pageLine.dataset.featureStatus;
    statusLine.replaceChildren(...pageLine.childNodes);
  };
}

/** The revision field of the accounts request. */
export function revisionPayload({ originalDate, nonCompliance, amendments }) {
  return {
    originalDateOfApproval: originalDate.value,
    nonCompliance: nonCompliance.value.trim(),
    amendments: amendments.value.trim(),
  };
}
