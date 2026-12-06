// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/microEntityAccountsIxbrl.js
// Builds a micro-entity's FRS 105 annual accounts as one iXBRL (XHTML + inline XBRL) document,
// referencing the FRS 102 entry point the Companies House accounts TIS points micro-entity
// filings at. Hand-built templating: the output is a single XHTML file, so a string template
// with escaping is simpler than a general XBRL-authoring library.

import { escapeXmlText } from "../lib/xmlDom.js";
import {
  CONCEPTS,
  DIMENSIONS,
  MEMBERS,
  NUMBER_FORMAT,
  qname,
  buildContexts,
  formatMonetary,
  formatNominalValue,
  periodEndedPhrase,
  periodSpanWord,
  renderStatement,
  renderFixedFact,
  renderDateFact,
  dimensionMemberXml,
  buildDimensionedContext,
  balanceSheetFacts,
  balanceSheetRows,
  OPTIONAL_BALANCE_SHEET_HEADINGS,
  pageHeading,
  coverPage,
  approvalHtml,
  renderAccountsDocument,
  renderProductionSoftwareFacts,
  renderReportHeaderFacts,
  renderTextFact,
  renderMonetaryFact,
  renderSigningDirectorFact,
  directorsAdvancesNotes,
  directorsAdvancesProblems,
  directorsGuaranteesProblems,
  accountsStatusMember,
  accountantsReportPage,
  renderCompanyDescriptionFacts,
  revisionPage,
  companyInformationNote,
  shareNoun,
  goingConcernParagraphs,
  commitmentsNotes,
} from "./accountsIxbrlCommon.js";
import { recordFigure, recordTable } from "../lib/submissionRecord.js";
import { accountsText } from "./accountsLanguage.js";
import { sharesIssuedFor } from "../../web/public/lib/accounts-notes-check.js";

// The FRS 105 micro-entity profit and loss account (Format 2) a Company Tax Return carries.
export const MICRO_PROFIT_AND_LOSS_LINES = [
  "turnover",
  "otherIncome",
  "rawMaterials",
  "staffCosts",
  "depreciation",
  "otherCharges",
  "profitBeforeTax",
  "tax",
  "profit",
];

const MICRO_PROFIT_AND_LOSS_CONCEPT_KEY = {
  turnover: "turnoverRevenue",
  otherIncome: "otherOperatingIncome",
  rawMaterials: "rawMaterialsConsumablesUsed",
  staffCosts: "staffCosts",
  depreciation: "depreciationWrittenOff",
  otherCharges: "otherOperatingExpenses",
  profitBeforeTax: "profitLossBeforeTax",
  tax: "taxOnProfitLoss",
  profit: "profitLoss",
};

const MICRO_PROFIT_AND_LOSS_ROW = {
  turnover: { label: "Turnover" },
  otherIncome: { label: "Other income" },
  rawMaterials: { label: "Raw materials and consumables", deduction: true },
  staffCosts: { label: "Staff costs", deduction: true },
  depreciation: { label: "Depreciation and other amounts written off assets", deduction: true },
  otherCharges: { label: "Other charges", deduction: true },
  profitBeforeTax: { label: "Profit or loss before tax", style: "subtotal" },
  tax: { label: "Tax", deduction: true },
  profit: { label: "Profit or loss for the financial year", style: "total" },
};

/**
 * The identities a micro-entity profit and loss account must hold, as messages; empty when they hold.
 * @param {object} figures - the lines of MICRO_PROFIT_AND_LOSS_LINES
 * @returns {string[]}
 */
export function microProfitAndLossProblems(figures) {
  const problems = [];
  const beforeTax =
    figures.turnover + figures.otherIncome - figures.rawMaterials - figures.staffCosts - figures.depreciation - figures.otherCharges;
  if (figures.profitBeforeTax !== beforeTax) {
    problems.push("profitBeforeTax must equal turnover plus otherIncome less rawMaterials, staffCosts, depreciation and otherCharges");
  }
  if (figures.profit !== figures.profitBeforeTax - figures.tax) problems.push("profit must equal profitBeforeTax less tax");
  return problems;
}

function microProfitAndLossPage({ heading, refs, current, prior, columns }) {
  const rows = MICRO_PROFIT_AND_LOSS_LINES.map((line) => {
    const { label, deduction, style } = MICRO_PROFIT_AND_LOSS_ROW[line];
    const conceptKey = MICRO_PROFIT_AND_LOSS_CONCEPT_KEY[line];
    const fact = (contextRef, value) => renderMonetaryFact(conceptKey, contextRef, "GBP", value);
    const cells = [recordFigure(fact(refs.current, current[line]), current[line], { deduction })];
    if (prior) cells.push(recordFigure(fact(refs.prior, prior[line]), prior[line], { deduction }));
    return { label: accountsText(label), style, cells };
  });
  return `<div class="page">
${heading}${recordTable({ columns: prior ? columns : columns.slice(0, 1), rows })}
</div>`;
}

const MANDATORY_CONCEPT_KEYS = [
  "companiesHouseRegisteredNumber",
  "entityCurrentLegalOrRegisteredName",
  "balanceSheetDate",
  "dateAuthorisationFinancialStatementsForIssue",
  "directorSigningFinancialStatements",
  "entityDormantTruefalse",
  "startDateForPeriodCoveredByReport",
  "endDateForPeriodCoveredByReport",
  "entityTradingStatus",
  "accountsStatusAuditedOrUnaudited",
  "accountsType",
  "accountingStandardsApplied",
];

const STATEMENT_KEYS = [
  "statementAuditExemptionSection477",
  "statementMembersNotRequiredAudit",
  "statementDirectorsResponsibilities",
  "statementMicroEntityProvisions",
];

const DORMANT_STATEMENT_KEYS = STATEMENT_KEYS.map((key) =>
  key === "statementAuditExemptionSection477" ? "statementAuditExemptionSection480" : key,
);

// A micro-entity need not describe its principal activity; Companies House's own examples carry this text.
const NO_PRINCIPAL_ACTIVITY_DESCRIPTION = "No description of principal activity";

const DORMANT_NEVER_TRADED_SENTENCE =
  "The company has not traded during the year or the preceding financial period. During this time the company received no income and incurred no expenditure and therefore no profit and loss account is presented.";

export const DORMANT_TRADING_STATUSES = ["neverTraded", "noLongerTrading"];

export const SHARE_CLASS_LABEL = {
  ordinaryShares: "ordinary",
  preferenceShares: "preference",
  deferredShares: "deferred",
  otherShares: "other",
};

// A heading shows in every year once any year carries a figure for it, so both columns agree;
// a heading no year carries is left out.
function withOptionalHeadings(balanceSheetYears) {
  const keys = OPTIONAL_BALANCE_SHEET_HEADINGS.map(({ key }) => key);
  const shown = keys.filter((key) => balanceSheetYears.some((figures) => (figures[key] ?? 0) !== 0));
  return balanceSheetYears.map((figures) => {
    const kept = Object.fromEntries(Object.entries(figures).filter(([key]) => !keys.includes(key)));
    return { ...kept, ...Object.fromEntries(shown.map((key) => [key, figures[key] ?? 0])) };
  });
}

/**
 * Build a micro-entity's FRS 105 annual accounts as one iXBRL document.
 *
 * @param {object} input
 * @param {string} input.companyNumber
 * @param {string} input.companyName
 * @param {object} input.registeredOffice - addressLine1, and optionally addressLine2, addressLine3, cityOrTown, countyRegion, postalCode and country
 * @param {string} input.periodStart - ISO date
 * @param {string} input.periodEnd - ISO date
 * @param {string} [input.priorBalanceSheetDate] - ISO date; defaults to the day before periodStart
 * @param {boolean} [input.dormant] - section 480 statement and a trading status member replace the
 *   section 477 statement and the default trading status
 * @param {"neverTraded"|"noLongerTrading"} [input.dormantTradingStatus] - required when dormant
 * @param {"ordinaryShares"|"preferenceShares"|"deferredShares"|"otherShares"} [input.shareClass] - required when dormant
 * @param {number} [input.nominalValue] - pounds per share; required when dormant
 * @param {number} input.averageNumberOfEmployees
 * @param {"going-concern"|"material-uncertainty"|"not-going-concern"} [input.goingConcernBasis] - the director's answer: the accounts are prepared on the going concern basis, with or without a material uncertainty, or not on it; the accounting policies note states it
 * @param {string} [input.goingConcernStatement] - the material uncertainty, which that basis requires, the reason the company is not a going concern, or the judgements made in the assessment
 * @param {string} [input.goingConcernPreparationBasis] - the basis accounts not prepared on the going concern basis are prepared on
 * @param {Array<{name: string, terms: string, maximumLiability: number, amountPaid?: number}>} [input.directorsGuarantees] - each guarantee the company gave for the director who signs, printed with the section 413 note
 * @param {object} [input.commitments] - financialCommitments, capitalCommitments, guarantees and contingencies, each {description, amount}, and offBalanceSheetArrangements: the notes print the items given
 * @param {string} input.directorName
 * @param {string} input.dateOfApproval - ISO date
 * @param {{originalDateOfApproval: string, nonCompliance: string, amendments: string}} [input.revision] - makes the document revised accounts that replace accounts already filed
 * @param {{accountantsName: string, statement: string}} [input.accountantsReport] - adds the accountants' report page and the audit exempt with accountants' report status
 * @param {object} input.balanceSheet
 * @param {object} input.balanceSheet.current - fixedAssets, currentAssets, creditorsWithinOneYear,
 *   creditorsAfterOneYear, calledUpShareCapital, profitAndLossAccount, capitalAndReserves
 * @param {number} [input.balanceSheet.current.calledUpShareCapitalNotPaid] - and prepaymentsAccruedIncome, provisionsForLiabilities,
 *   accrualsDeferredIncome: optional headings that enter the balance sheet totals
 * @param {object} [input.balanceSheet.prior] - the same shape as current, for the comparative year; first accounts have none
 * @param {string} [input.dateOfIncorporation] - ISO date; given for the company's first accounts, and equal to periodStart
 * @param {Array<{name: string, terms: string, balanceAtStart: number, advanced: number, repaid: number, balanceAtEnd: number}>} [input.directorsAdvances] - the section 413 note on advances and credits to directors, for a company whose directors owe it money
 * @param {{current: object, prior?: object}} [input.profitAndLoss] - MICRO_PROFIT_AND_LOSS_LINES; when
 *   present the document is the full copy HMRC takes with a Company Tax Return, with the profit and
 *   loss account and no section 444 exemption; when absent it is the Companies House copy
 * @returns {string} the XHTML document
 */
export function buildMicroEntityAccounts(input) {
  const profitAndLoss = input.profitAndLoss;
  const {
    xml: contextsXml,
    refs,
    entityIdentifierXml,
    periodXml,
  } = buildContexts(input, { includePriorPeriod: Boolean(profitAndLoss?.prior) });
  const additionalContexts = [];
  const hiddenFacts = [];

  const advancesProblems = [
    ...directorsAdvancesProblems(input.directorsAdvances ?? []),
    ...directorsGuaranteesProblems(input.directorsGuarantees ?? [], { signerName: input.directorName }),
  ];
  if (advancesProblems.length > 0) throw new Error(advancesProblems.join("; "));

  if (profitAndLoss) {
    const problems = [
      ...microProfitAndLossProblems(profitAndLoss.current).map((message) => `profitAndLoss.current: ${message}`),
      ...(profitAndLoss.prior ? microProfitAndLossProblems(profitAndLoss.prior).map((message) => `profitAndLoss.prior: ${message}`) : []),
    ];
    if (problems.length > 0) throw new Error(problems.join("; "));
  }

  // DirectorSigningFinancialStatements is a fixed (zero-length) fact on the signing director's
  // officer context; the same context carries the director's NameEntityOfficer on the approval line.
  const { fact: signingDirectorFact, officerContextRef } = renderSigningDirectorFact({
    additionalContexts,
    entityIdentifierXml,
    periodXml,
    refs,
    position: 1,
  });
  hiddenFacts.push(signingDirectorFact);
  hiddenFacts.push(...renderProductionSoftwareFacts(refs.current));
  hiddenFacts.push(...renderReportHeaderFacts({ refs, entityIdentifierXml, periodXml, additionalContexts }));
  hiddenFacts.push(
    ...renderCompanyDescriptionFacts({
      companyNumber: input.companyNumber,
      refs,
      entityIdentifierXml,
      periodXml,
      additionalContexts,
      revised: Boolean(input.revision),
    }),
  );
  hiddenFacts.push(
    `<ix:nonNumeric name="${qname(CONCEPTS.reportIncludesDetailedProfitLossStatement)}" contextRef="${refs.current}">${profitAndLoss ? "true" : "false"}</ix:nonNumeric>`,
  );
  if (!profitAndLoss) {
    hiddenFacts.push(
      `<ix:nonNumeric name="${qname(CONCEPTS.exemptionNotPublishingOwnProfitLossAccount)}" contextRef="${refs.current}">true</ix:nonNumeric>`,
    );
  }
  hiddenFacts.push(
    renderTextFact(
      "descriptionPrincipalActivities",
      refs.current,
      accountsText(input.dormant ? "Dormant company" : NO_PRINCIPAL_ACTIVITY_DESCRIPTION),
    ),
  );
  hiddenFacts.push(
    `<ix:nonNumeric name="${qname(CONCEPTS.entityDormantTruefalse)}" contextRef="${refs.current}">${input.dormant ? "true" : "false"}</ix:nonNumeric>`,
  );
  if (input.dormant) {
    hiddenFacts.push(
      `<ix:nonNumeric name="${qname(CONCEPTS.companyHasActedAsAnAgent)}" contextRef="${refs.current}">false</ix:nonNumeric>`,
    );
    const tradingStatusContextId = buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml: periodXml[refs.current],
      dimensionXml: dimensionMemberXml(DIMENSIONS.entityTradingStatus, MEMBERS[input.dormantTradingStatus]),
      id: `${refs.current}-trading-status`,
    });
    hiddenFacts.push(renderFixedFact("entityTradingStatus", tradingStatusContextId));
  } else {
    // EntityTradingStatus is reported at its default member (trading) with no dimension: a
    // dimension at its default value must not be reported.
    hiddenFacts.push(renderFixedFact("entityTradingStatus", refs.current));
  }

  for (const [conceptKey, dimension, member, id] of [
    ["accountsStatusAuditedOrUnaudited", DIMENSIONS.accountsStatus, accountsStatusMember(input), "accounts-status"],
    ["accountsType", DIMENSIONS.accountsType, profitAndLoss ? MEMBERS.fullAccounts : MEMBERS.filletedAccounts, "accounts-type"],
    ["accountingStandardsApplied", DIMENSIONS.accountingStandards, MEMBERS.microEntities, "accounting-standards"],
    ["applicableLegislation", DIMENSIONS.applicableLegislation, MEMBERS.smallCompaniesRegimeForAccounts, "applicable-legislation"],
  ]) {
    const contextRef = buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml: periodXml[refs.current],
      dimensionXml: dimensionMemberXml(dimension, member),
      id: `${refs.current}-${id}`,
    });
    hiddenFacts.push(renderFixedFact(conceptKey, contextRef));
  }

  const balanceSheetYears = withOptionalHeadings([input.balanceSheet.current, input.balanceSheet.prior].filter(Boolean));
  const years = [
    balanceSheetFacts({
      contextRef: refs.currentInstant,
      entityIdentifierXml,
      periodXml: periodXml[refs.currentInstant],
      additionalContexts,
      unitRef: "GBP",
      figures: balanceSheetYears[0],
    }),
  ];
  const columns = [input.periodEnd.slice(0, 4)];
  if (input.balanceSheet.prior) {
    years.push(
      balanceSheetFacts({
        contextRef: refs.priorInstant,
        entityIdentifierXml,
        periodXml: periodXml[refs.priorInstant],
        additionalContexts,
        unitRef: "GBP",
        figures: balanceSheetYears[1],
      }),
    );
    columns.push(refs.priorInstant.slice(1));
  }

  const goingConcern = goingConcernParagraphs(input, refs.current);
  if (goingConcern) hiddenFacts.push(goingConcern.hiddenFact);
  const goingConcernHtml = goingConcern ? `\n<h4>${accountsText("Going concern")}</h4>\n${goingConcern.html}` : "";
  const notes = [
    companyInformationNote(input, refs, { entityIdentifierXml, periodXml, additionalContexts }),
    {
      title: accountsText("Accounting policies"),
      html: `<p>${renderTextFact(
        "statementComplianceWithReportingFramework",
        refs.current,
        accountsText(
          "These financial statements have been prepared in accordance with FRS 105 The Financial Reporting Standard applicable to the Micro-entities Regime.",
        ),
      )}</p>${goingConcernHtml}`,
    },
    {
      title: accountsText("Employees"),
      html: `<p>${accountsText("The average number of employees during the {span} was {count}.", {
        span: periodSpanWord(input.periodStart, input.periodEnd),
        count: `<ix:nonFraction name="${qname(CONCEPTS.averageNumberEmployeesDuringPeriod)}" contextRef="${refs.current}" unitRef="pure" decimals="0" format="${NUMBER_FORMAT}">${formatMonetary(input.averageNumberOfEmployees)}</ix:nonFraction>`,
      })}</p>`,
    },
  ];

  notes.push(
    ...directorsAdvancesNotes({
      directorNames: [input.directorName],
      directorsAdvances: input.directorsAdvances,
      directorsGuarantees: input.directorsGuarantees,
      input,
      refs,
      entityIdentifierXml,
      periodXml,
      additionalContexts,
    }),
  );
  notes.push(...commitmentsNotes({ commitments: input.commitments, refs, entityIdentifierXml, periodXml, additionalContexts }));

  let shareCapitalNote;
  if (input.dormant) {
    const calledUp = input.balanceSheet.current.calledUpShareCapital;
    const unpaid = input.balanceSheet.current.calledUpShareCapitalNotPaid ?? 0;
    const sharesIssued = sharesIssuedFor(calledUp - unpaid, input.nominalValue);
    const sharesAllotted = unpaid > 0 ? sharesIssuedFor(calledUp, input.nominalValue) : sharesIssued;
    const paidVerb = sharesIssued === 1 ? "is" : "are";
    const kind = accountsText(SHARE_CLASS_LABEL[input.shareClass]);
    const shareClassDimensionXml = dimensionMemberXml(DIMENSIONS.entityShareClasses, MEMBERS[input.shareClass]);
    // The number of shares is held at the balance sheet date (an instant); the nominal value is
    // a duration item in the FRC taxonomy, so each fact takes its own share-class context.
    const shareClassInstantContextId = buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml: periodXml[refs.currentInstant],
      dimensionXml: shareClassDimensionXml,
      id: `${refs.currentInstant}-share-class`,
    });
    const shareClassDurationContextId = buildDimensionedContext({
      additionalContexts,
      entityIdentifierXml,
      periodXml: periodXml[refs.current],
      dimensionXml: shareClassDimensionXml,
      id: `${refs.current}-share-class`,
    });
    const nominal = `<ix:nonFraction name="${qname(CONCEPTS.nominalValueAllottedShareCapital)}" contextRef="${shareClassDurationContextId}" unitRef="GBP" decimals="INF">${formatNominalValue(input.nominalValue)}</ix:nonFraction>`;
    const sharesFact = (conceptKey, count) =>
      `<ix:nonFraction name="${qname(CONCEPTS[conceptKey])}" contextRef="${shareClassInstantContextId}" unitRef="shares" decimals="0" format="${NUMBER_FORMAT}">${formatMonetary(count)}</ix:nonFraction>`;
    notes.push({
      title: accountsText("Called up share capital"),
      html:
        unpaid > 0
          ? `<p>${accountsText(
              "Allotted and called up: {allotted} {kind} {allottedNoun} of £{nominal} each, of which {paid} {paidVerb} fully paid.",
              {
                allotted: sharesFact("numberSharesAllotted", sharesAllotted),
                kind,
                allottedNoun: shareNoun(sharesAllotted),
                nominal,
                paid: sharesFact("numberSharesIssuedFullyPaid", sharesIssued),
                paidVerb,
              },
            )}</p>`
          : `<p>${accountsText("Allotted, called up and fully paid: {shares} {kind} {noun} of £{nominal} each.", {
              shares: sharesFact("numberSharesIssuedFullyPaid", sharesIssued),
              kind,
              noun: shareNoun(sharesIssued),
              nominal,
            })}</p>`,
    });
    shareCapitalNote = notes.length;
  }

  const heading = (title, subtitleHtml) =>
    pageHeading({ companyName: input.companyName, companyNumber: input.companyNumber, title, subtitleHtml });
  const statementKeys = input.dormant ? DORMANT_STATEMENT_KEYS : STATEMENT_KEYS;
  const forThePeriod = escapeXmlText(accountsText("for the {period}", { period: periodEndedPhrase(input.periodStart, input.periodEnd) }));
  const accountantsPage = input.accountantsReport
    ? `\n${accountantsReportPage({
        heading: heading(
          accountsText("Accountants' report"),
          escapeXmlText(
            accountsText("to the board of directors of {company} on the unaudited financial statements for the {period}", {
              company: input.companyName,
              period: periodEndedPhrase(input.periodStart, input.periodEnd),
            }),
          ),
        ),
        accountantsReport: input.accountantsReport,
        refs,
      })}`
    : "";

  const revisionHtml = input.revision
    ? `\n${revisionPage({
        heading: heading(accountsText("Revised accounts"), forThePeriod),
        periodEnd: input.periodEnd,
        revision: input.revision,
        dateOfApproval: input.dateOfApproval,
        contextRef: refs.current,
      })}`
    : "";

  const bodyHtml = `${coverPage({
    refs,
    companyName: input.companyName,
    companyNumber: input.companyNumber,
    title: accountsText(input.dormant ? "Unaudited dormant micro-entity accounts" : "Unaudited micro-entity accounts"),
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    dateOfIncorporation: input.dateOfIncorporation,
  })}${revisionHtml}${accountantsPage}
<div class="page">
${heading(
  accountsText("Balance sheet"),
  accountsText("as at {date}", { date: renderDateFact("balanceSheetDate", refs.currentInstant, input.periodEnd) }),
)}${recordTable({
    columns,
    notes: Boolean(shareCapitalNote),
    noteHeading: accountsText("Note"),
    rows: balanceSheetRows({ years, notes: { calledUpShareCapital: shareCapitalNote } }),
  })}
${statementKeys.map((key) => `<p>${renderStatement(key, refs.current)}</p>`).join("\n")}
${input.dormant && input.dormantTradingStatus === "neverTraded" ? `<p>${escapeXmlText(accountsText(DORMANT_NEVER_TRADED_SENTENCE))}</p>` : ""}
${approvalHtml({ refs, dateOfApproval: input.dateOfApproval, directorName: input.directorName, officerContextRef })}
</div>
${
  profitAndLoss
    ? microProfitAndLossPage({
        heading: heading(accountsText("Profit and loss account"), forThePeriod),
        refs,
        current: profitAndLoss.current,
        prior: profitAndLoss.prior,
        columns: [input.periodEnd.slice(0, 4), ...(profitAndLoss.prior ? [refs.prior.slice(1)] : [])],
      })
    : ""
}
<div class="page">
${heading(accountsText("Notes to the financial statements"), forThePeriod)}${notes
    .map((note, index) => `<h3>${index + 1}. ${escapeXmlText(note.title)}</h3>\n${note.html}`)
    .join("\n")}
</div>`;

  return renderAccountsDocument({
    title: accountsText("{company} - Accounts", { company: input.companyName }),
    contextsXml: `${contextsXml}${additionalContexts.join("")}`,
    hiddenFactsXml: hiddenFacts.join("\n"),
    bodyHtml,
  });
}

export { MANDATORY_CONCEPT_KEYS, STATEMENT_KEYS, DORMANT_STATEMENT_KEYS };
