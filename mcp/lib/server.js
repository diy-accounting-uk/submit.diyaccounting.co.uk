// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-01 Expose the submission MCP server and tools
// - **Use when:** a session needs the submission MCP's tool set, over stdio or one call across every practice client.
// - **Does:** createServer in mcp/lib/server.js builds an McpServer and registers every tool in its TOOLS table. mcp/bin/diya-submit-mcp.js connects that server to stdio, or runs one tool for every practice client with --all-clients. The session (createSession in mcp/lib/book-tools.js) holds the loaded book, the cloud book pointer and the HMRC grant id that request_hmrc_authorisation sets (MCP-21).
// - **Run:** `node mcp/bin/diya-submit-mcp.js`; `node mcp/bin/diya-submit-mcp.js --all-clients <tool> [--arg key=value ...]`; `npm --prefix mcp start`
// - **Entry:** `mcp/lib/server.js:createServer`; `mcp/bin/diya-submit-mcp.js`
// - **Files:** mcp/lib/server.js, mcp/bin/diya-submit-mcp.js, mcp/vitest.config.js
// - **Keywords:** mcp server, mcp tools, stdio, model context protocol, diya-submit-mcp, all-clients, tool registry
// - **Related:** MCP-02, MCP-09, MCP-21
// @end-capability

// server.js -- the submission MCP server, written once over the MCP SDK's
// transport abstraction so the stdio surface (bin/diya-submit-mcp.js) and
// the hosted streamable-HTTP surface register the same tools against the
// same session.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { createSession, listBooks, openBook, saveBook, SAVE_FORMATS, withNewerVersionNotice } from "./book-tools.js";
import { signIn, signOut } from "./auth.js";
import { writeFinancePackage } from "./finance/package-writer.js";
import {
  deriveCompanyTaxReturn,
  deriveMicroEntityAccounts,
  deriveSmallCompanyAccounts,
  getFiledAccounts,
  newBookFromCompaniesHouse,
} from "./accounts-tools.js";
import {
  prepareCompanyTaxReturn,
  prepareMicroEntityAccounts,
  prepareSmallCompanyAccounts,
  prepareVatPayment,
  prepareVatReturn,
} from "./handoff-tools.js";
import { bookFormat, findHelp, HELP_SOURCES, MAX_MATCHES } from "./help-tools.js";
import { PERSON_ANSWERS } from "./vat-questions.js";
import { deriveVatReturn } from "./vat-tools.js";
import { registerVatReviewCard, VAT_REVIEW_CARD_TOOLS, VAT_REVIEW_CARD_TOOL_META } from "./vat-review-card.js";
import { ITSA_TOOLS } from "./itsa-tools.js";
import { BOOK_READ_TOOLS } from "./book-read-tools.js";
import { BUSINESS_TYPES, TAX_YEARS, mtdStartDate } from "./mtd-start-tools.js";
import { lookUpRule, RULE_FACTS_BY_TOOL, withRuleSources } from "./rules-tools.js";
import { runForClients, RUN_FOR_CLIENTS_TOOLS } from "./batch-tools.js";
import { moveBookToClient, listClients, addClient, inviteClient, clientAuthorisationStatus } from "./practice-tools.js";
import { toolErrorText } from "./tool-error-text.js";
import { ADDS, CHANGES, CHANGES_OUTSIDE, READS, READS_OUTSIDE } from "./tool-annotations.js";
import {
  listVatObligations,
  listVatLiabilities,
  listVatPayments,
  listVatPenalties,
  getVatReturn,
  submitVatReturn,
  getVatReceipt,
  listVatReceipts,
  listAccountsReceipts,
  companyFilingDeadlines,
  renderMicroEntityAccounts,
  submitMicroEntityAccounts,
  renderSmallCompanyAccounts,
  submitSmallCompanyAccounts,
  pollSubmission,
  SUBMISSION_KINDS,
  getConfirmationStatementData,
  renderConfirmationStatement,
  submitConfirmationStatement,
  requestCompaniesHouseCodes,
  requestHmrcAuthorisation,
  HMRC_SERVICES,
  HMRC_ACCOUNTS,
} from "./submit-tools.js";

const PACKAGE_JSON = resolve(dirname(fileURLToPath(import.meta.url)), "..", "package.json");

export const SERVER_INFO = {
  name: "diya-submit",
  version: JSON.parse(readFileSync(PACKAGE_JSON, "utf8")).version,
  icons: [{ src: "https://submit.diyaccounting.co.uk/images/connector-icon.png", mimeType: "image/png", sizes: ["512x512"] }],
};

const balanceSheetYearSchema = z.object({
  fixedAssets: z.number(),
  currentAssets: z.number(),
  creditorsWithinOneYear: z.number(),
  creditorsAfterOneYear: z.number(),
  calledUpShareCapital: z.number(),
  profitAndLossAccount: z.number(),
  capitalAndReserves: z.number(),
  calledUpShareCapitalNotPaid: z.number().optional().describe("Whole pounds of share capital called up and not paid; left out when 0"),
  prepaymentsAccruedIncome: z.number().optional().describe("Whole pounds of prepayments and accrued income; left out when 0"),
  provisionsForLiabilities: z.number().optional().describe("Whole pounds of provisions, deferred tax among them; left out when 0"),
  accrualsDeferredIncome: z.number().optional().describe("Whole pounds of accruals and deferred income; left out when 0"),
});

const registeredOfficeSchema = z
  .object({
    addressLine1: z.string(),
    addressLine2: z.string().optional(),
    addressLine3: z.string().optional(),
    cityOrTown: z.string().optional(),
    countyRegion: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().optional(),
  })
  .optional()
  .describe("The registered office as address parts; taken from the company's Companies House record when left out");

const accountantsReportSchema = z
  .object({
    accountantsName: z.string().describe("The accountancy firm's name"),
    statement: z.string().describe("The statement of the scope of the accountants' report"),
  })
  .optional()
  .describe("Adds the accountants' report page and files the accounts as exempt from audit with an accountants' report");

const revisionSchema = z
  .object({
    originalDateOfApproval: z
      .string()
      .describe(
        "The date the directors approved the accounts already filed, YYYY-MM-DD; Companies House prints it in the statement that the revised accounts replace them",
      ),
    nonCompliance: z
      .string()
      .describe(
        'How the accounts already filed did not comply with the Companies Act 2006; Companies House prints it under "What was wrong with the original accounts"',
      ),
    amendments: z
      .string()
      .describe('The significant amendments the revised accounts make; Companies House prints it under "What the revised accounts change"'),
    revisesReceipt: z
      .string()
      .optional()
      .describe(
        "The name of the receipt of the accepted accounts these revise, ending .json, as list_accounts_receipts answers it; the filing route refuses one that is not found, not accounts, not accepted, part of a joint filing, already revised or for another company. Leave it out when the user does not have it",
      ),
  })
  .optional()
  .describe(
    "Makes these revised accounts that replace the accounts already filed for the same period; director.dateApproved is then the date the directors approved the revision",
  );

const directorsAdvancesSchema = z
  .array(
    z.object({
      name: z.string().describe("The director, one of the directors the accounts name"),
      terms: z.string().describe("The interest rate and the main conditions of the advance or credit"),
      balanceAtStart: z.number().describe("Whole pounds the director owed at the start of the period"),
      advanced: z.number().describe("Whole pounds advanced to the director in the period"),
      repaid: z.number().describe("Whole pounds the director repaid in the period"),
      writtenOff: z.number().optional().describe("Whole pounds the company wrote off in the period, when it wrote any off"),
      waived: z.number().optional().describe("Whole pounds the company waived in the period, when it waived any"),
      balanceAtEnd: z.number().describe("Whole pounds owed at the end: balanceAtStart plus advanced less repaid, writtenOff and waived"),
    }),
  )
  .optional()
  .describe(
    "One row per director who owed the company money in the period; Companies House prints them in the note on advances and credits to directors (section 413)",
  );

const directorsGuaranteesSchema = z
  .array(
    z.object({
      name: z.string().describe("The director the guarantee was given for, one of the directors the accounts name"),
      terms: z.string().describe("The main terms of the guarantee"),
      maximumLiability: z.number().describe("Whole pounds: the company's maximum liability under the guarantee"),
      amountPaid: z.number().optional().describe("Whole pounds the company paid in fulfilling the guarantee in the period"),
    }),
  )
  .optional()
  .describe("Each guarantee the company gave for a director, with or without an advance (section 413); at most ten for a director");

const documentLanguageSchema = z
  .enum(["en", "cy"])
  .optional()
  .describe(
    "cy files the accounts in Welsh, which only a company registered in Wales may do: Companies House prints every statement, heading and label in Welsh. en, the default, files them in English",
  );

const goingConcernBasisSchema = z
  .enum(["going-concern", "material-uncertainty", "not-going-concern"])
  .describe(
    "The director's answer, asked of the user before filing: going-concern when the company can continue for at least 12 months from approval, material-uncertainty when there is a material uncertainty about that, which goingConcernStatement then describes, not-going-concern when the directors do not regard the company as a going concern, with the reason in goingConcernStatement and the basis used in goingConcernPreparationBasis",
  );
const goingConcernStatementSchema = z
  .string()
  .optional()
  .describe(
    "Required with material-uncertainty: the uncertainty, in the director's words. Required with not-going-concern: why the company is not regarded as a going concern. Otherwise the judgements made, if any",
  );
const goingConcernPreparationBasisSchema = z
  .string()
  .optional()
  .describe("Required with not-going-concern, and only then: the basis the accounts are prepared on, in the director's words");

const commitmentItemSchema = z.object({
  description: z.string().describe("What it is, in the director's words"),
  amount: z.number().describe("Whole pounds: its amount, not in the balance sheet, at the end of the period"),
});
const contingencyItemSchema = z.object({
  description: z.string().describe("What it is, in the director's words"),
  amount: z.number().optional().describe("Whole pounds, when the amount can be estimated"),
});
const commitmentsSchema = z
  .object({
    financialCommitments: z.array(commitmentItemSchema).optional().describe("Each financial commitment"),
    capitalCommitments: z.array(commitmentItemSchema).optional().describe("Each commitment to buy fixed assets"),
    pensionCommitments: z.array(commitmentItemSchema).optional().describe("Each pension commitment, shown apart"),
    groupUndertakingCommitments: z.array(commitmentItemSchema).optional().describe("Each commitment to a group undertaking, shown apart"),
    participatingInterestCommitments: z
      .array(commitmentItemSchema)
      .optional()
      .describe("Each commitment to an undertaking in which the company has a participating interest, shown apart"),
    securityGiven: z.string().optional().describe("The nature and form of any security the company gave for these"),
    guarantees: z.array(commitmentItemSchema).optional().describe("Each guarantee the company gave"),
    contingencies: z.array(contingencyItemSchema).optional().describe("Each other contingent liability"),
    offBalanceSheetArrangements: z
      .string()
      .optional()
      .describe("Arrangements the balance sheet does not show: their nature, purpose and effect on the company"),
  })
  .optional()
  .describe(
    "Only what the company has: the accounts print a note of financial commitments, guarantees and contingencies, and one of off-balance sheet arrangements, for the items given",
  );

const accountsFilingInputSchema = {
  registeredOffice: registeredOfficeSchema,
  accountantsReport: accountantsReportSchema,
  revision: revisionSchema,
  directorsAdvances: directorsAdvancesSchema,
  directorsGuarantees: directorsGuaranteesSchema.describe(
    "Each guarantee the company gave for the director who signs, with or without an advance (section 413); at most ten",
  ),
  documentLanguage: documentLanguageSchema,
  dormant: z
    .boolean()
    .optional()
    .describe(
      "True for a company dormant throughout the period: Companies House prints the section 480 statement in place of the section 477 one, and the trading status and share note below",
    ),
  dormantTradingStatus: z
    .enum(["neverTraded", "noLongerTrading"])
    .optional()
    .describe(
      "Required when dormant. neverTraded prints that the company has not traded during the year or the preceding period and presents no profit and loss account",
    ),
  shareClass: z
    .enum(["ordinaryShares", "preferenceShares", "deferredShares", "otherShares"])
    .optional()
    .describe("Required when dormant: the class of the allotted shares, printed in the share capital note"),
  nominalValue: z
    .number()
    .optional()
    .describe(
      "Required when dormant: pounds per share. Companies House prints the number of shares called up share capital represents, of this nominal value each",
    ),
  goingConcernBasis: goingConcernBasisSchema,
  goingConcernStatement: goingConcernStatementSchema,
  goingConcernPreparationBasis: goingConcernPreparationBasisSchema,
  commitments: commitmentsSchema,
  companyNumber: z.string().describe("The 8-character Companies House company number"),
  companyName: z.string().describe("The registered company name"),
  periodStart: z.string().describe("The accounting period's start date, YYYY-MM-DD"),
  periodEnd: z.string().describe("The accounting period's end date, YYYY-MM-DD"),
  balanceSheet: z
    .object({ currentYear: balanceSheetYearSchema, priorYear: balanceSheetYearSchema })
    .describe("The FRS 105 lines for the current and prior year, as derive_micro_entity_accounts answers them"),
  averageEmployees: z.number().describe("The average number of employees in the period"),
  priorAverageEmployees: z
    .number()
    .optional()
    .describe(
      "The average number of employees in the previous period, beside the prior-year balance sheet, as derive answers priorAverageNumberOfEmployees",
    ),
  director: z
    .object({ name: z.string(), dateApproved: z.string().describe("YYYY-MM-DD") })
    .describe("The signing director and the date the accounts were approved"),
  statementsAccepted: z
    .object({
      section477Exemption: z.boolean(),
      membersNotRequiredAudit: z.boolean(),
      directorsResponsibilities: z.boolean(),
      microEntityProvisions: z.boolean(),
    })
    .describe("Every micro-entity exemption statement, confirmed true by the user before filing"),
};

const smallCompanyBalanceSheetYearSchema = z.object({
  fixedAssets: z.number(),
  stocks: z.number(),
  debtors: z.number(),
  cashAtBank: z.number(),
  tradeCreditors: z.number(),
  corporationTax: z.number(),
  otherCreditors: z.number(),
  creditorsAfterOneYear: z.number(),
  bankLoansOverdrafts: z.number().optional().describe("Whole pounds owed to a bank within one year; 0 when left out"),
  taxationSocialSecurity: z
    .number()
    .optional()
    .describe("Whole pounds of PAYE, National Insurance and VAT owed within one year; 0 when left out"),
  accruals: z.number().optional().describe("Whole pounds of accruals and deferred income due within one year; 0 when left out"),
  bankLoansAfterOneYear: z.number().optional().describe("The part of creditorsAfterOneYear owed to a bank; 0 when left out"),
  tradeDebtors: z
    .number()
    .optional()
    .describe(
      "Part of debtors; with otherDebtors, amountsOwedByDirectors, calledUpShareCapitalNotPaidInDebtors, debtorsAfterOneYear and prepayments it adds up to debtors",
    ),
  otherDebtors: z.number().optional().describe("Part of debtors"),
  amountsOwedByDirectors: z
    .number()
    .optional()
    .describe(
      "Part of debtors owed by directors; smallCompany.directorsAdvances then states each director's advance, closing at this total",
    ),
  prepayments: z.number().optional().describe("Part of debtors"),
  debtorsAfterOneYear: z.number().optional().describe("The part of debtors due after more than one year; 0 when left out"),
  calledUpShareCapitalNotPaidInDebtors: z
    .number()
    .optional()
    .describe("The part of debtors that is share capital called up and not paid; 0 when left out"),
  provisionsForLiabilities: z.number().optional().describe("Whole pounds of provisions; 0 when left out"),
  deferredTax: z.number().optional().describe("The part of provisionsForLiabilities that is deferred tax; 0 when left out"),
  amountsOwedToDirectors: z.number().optional().describe("The part of creditorsAfterOneYear owed to directors; 0 when left out"),
  amountsOwedToGroupUndertakings: z
    .number()
    .optional()
    .describe("The part of creditorsAfterOneYear owed to group undertakings; 0 when left out"),
  calledUpShareCapital: z.number(),
  profitAndLossAccount: z.number(),
  capitalAndReserves: z.number(),
});

const smallCompanyProfitAndLossYearSchema = z.object({
  turnover: z.number(),
  costOfSales: z.number(),
  grossProfit: z.number(),
  distributionCosts: z.number().optional().describe("Format 1 line 4; 0 when left out"),
  administrativeExpenses: z.number(),
  otherOperatingIncome: z.number().optional().describe("Format 1 line 6; 0 when left out"),
  operatingProfit: z.number().describe("grossProfit less distributionCosts and administrativeExpenses, plus otherOperatingIncome"),
  interestReceivable: z.number(),
  interestPayable: z.number().optional().describe("Format 1 line 12; 0 when left out"),
  profitBeforeTax: z.number().describe("operatingProfit plus interestReceivable less interestPayable"),
  tax: z.number(),
  profit: z.number(),
});

// The Schedule 1 notes of a small company; each prints in the accounts only when given.
const smallCompanyScheduleOneNotesSchema = {
  creditorsAfterFiveYears: z
    .number()
    .optional()
    .describe("Whole pounds of creditorsAfterOneYear falling due after more than five years; not more than creditorsAfterOneYear"),
  securedDebts: z
    .array(
      z.object({
        line: z
          .enum([
            "bankLoansOverdrafts",
            "tradeCreditors",
            "otherCreditors",
            "bankLoansAfterOneYear",
            "amountsOwedToGroupUndertakings",
            "creditorsAfterOneYear",
          ])
          .describe("The balance sheet creditor line the secured debt sits under"),
        amount: z.number().describe("Whole pounds secured, not more than the line"),
        security: z.string().describe("The nature and form of the security the company gave"),
      }),
    )
    .optional()
    .describe("Schedule 1 paragraph 55(2): one row for each creditor line holding debts the company secured"),
  exceptionalItems: z
    .array(
      z.object({
        line: z
          .string()
          .describe("The profit and loss line of the chosen format the item sits on, such as administrativeExpenses; one item a line"),
        description: z.string().describe("Its nature"),
        amount: z.number().describe("Whole pounds, not more than the line"),
      }),
    )
    .optional()
    .describe("Schedule 1 paragraph 61(2): each item of income or expenditure of exceptional size or incidence"),
  eventsAfterPeriod: z.string().optional().describe("Events after the reporting period: their nature and financial effect"),
  parentUndertaking: z
    .object({
      name: z.string().describe("The parent of the smallest group that draws up group accounts including the company"),
      registeredOffice: z.string().describe("Its registered office, or its principal place of business if it is unincorporated"),
    })
    .optional()
    .describe("Schedule 1 paragraph 65, for a company that is a subsidiary undertaking"),
  relatedPartyTransactions: z
    .array(
      z.object({
        relationship: z.string().describe("The related party and the nature of the relationship"),
        description: z.string().describe("The transaction and anything needed to understand it"),
        amount: z.number().describe("Whole pounds"),
      }),
    )
    .optional()
    .describe("Schedule 1 paragraph 66: material related party transactions not concluded under normal market conditions"),
  dividends: z
    .object({
      declared: z.number().describe("Whole pounds declared in the period"),
      unpaidAtPeriodEnd: z.number().optional().describe("Whole pounds of declared not yet paid at the balance sheet date"),
    })
    .optional()
    .describe("Dividends declared in the period"),
};

const fixedAssetClassSchema = z.object({
  costAtStart: z.number(),
  additions: z.number(),
  disposals: z.number(),
  depreciationAtStart: z.number(),
  depreciationCharge: z.number(),
  depreciationOnDisposals: z.number(),
});

const smallCompanyFilingInputSchema = {
  registeredOffice: registeredOfficeSchema,
  accountantsReport: accountantsReportSchema,
  revision: revisionSchema,
  documentLanguage: documentLanguageSchema,
  companyNumber: z.string().describe("The 8-character Companies House company number"),
  companyName: z.string().describe("The registered company name"),
  periodStart: z.string().describe("The accounting period's start date, YYYY-MM-DD"),
  periodEnd: z.string().describe("The accounting period's end date, YYYY-MM-DD"),
  averageEmployees: z.number().describe("The average number of employees in the period"),
  priorAverageEmployees: z
    .number()
    .optional()
    .describe(
      "The average number of employees in the previous period, beside the prior-year balance sheet, as derive answers priorAverageNumberOfEmployees",
    ),
  director: z
    .object({ name: z.string(), dateApproved: z.string().describe("YYYY-MM-DD") })
    .describe("The signing director and the date the accounts were approved"),
  statementsAccepted: z
    .object({
      section477Exemption: z.boolean(),
      membersNotRequiredAudit: z.boolean(),
      directorsResponsibilities: z.boolean(),
      smallCompaniesRegime: z.boolean(),
    })
    .describe("Every small-company statement, confirmed true by the user before filing"),
  smallCompany: z
    .object({
      filleted: z.boolean().optional().describe("True to file the filleted copy, without the profit and loss account"),
      principalActivity: z.string(),
      accountingPolicies: z.string(),
      taxPolicy: z.string().optional(),
      currentIncomeTaxPolicy: z.string().optional().describe("How current tax is calculated"),
      dividendPolicy: z.string().optional(),
      goingConcernBasis: goingConcernBasisSchema,
      goingConcernStatement: goingConcernStatementSchema,
      goingConcernPreparationBasis: goingConcernPreparationBasisSchema,
      commitments: commitmentsSchema,
      revenueRecognitionPolicy: z.string().optional(),
      tangibleFixedAssetsPolicy: z.string().optional(),
      impairmentPolicy: z.string().optional(),
      financialInstrumentsPolicy: z.string().optional(),
      controllingParty: z
        .object({ ultimate: z.boolean(), name: z.string().optional().describe("Required when the party is ultimate") })
        .optional()
        .describe("Without a name, states that the company has no ultimate controlling party"),
      ...smallCompanyScheduleOneNotesSchema,
      directors: z.array(z.string()).describe("Every director's name, at least one"),
      directorsAdvances: directorsAdvancesSchema.describe(
        "Inside smallCompany: one row per director who owed the company money in the period, each named as in directors; Companies House prints them in the note on advances and credits to directors (section 413)",
      ),
      directorsGuarantees: directorsGuaranteesSchema.describe(
        "Inside smallCompany: each guarantee the company gave for a director named in directors, with or without an advance (section 413)",
      ),
      balanceSheet: z.object({
        currentYear: smallCompanyBalanceSheetYearSchema,
        priorYear: smallCompanyBalanceSheetYearSchema.optional(),
      }),
      profitAndLoss: z.object({
        currentYear: smallCompanyProfitAndLossYearSchema,
        priorYear: smallCompanyProfitAndLossYearSchema.optional(),
      }),
      fixedAssetNote: z
        .partialRecord(
          z.enum(["landBuildings", "plantMachinery", "furnitureFittings", "computerEquipment", "motorVehicles"]),
          fixedAssetClassSchema,
        )
        .optional()
        .describe("The classes the company holds, each by its name; a class it holds none of is left out"),
      intangibleAssetNote: z
        .object({
          costAtStart: z.number(),
          additions: z.number(),
          disposals: z.number(),
          amortisationAtStart: z.number(),
          amortisationCharge: z.number(),
          amortisationOnDisposals: z.number(),
        })
        .optional()
        .describe("The intangible assets note, goodwill among them; left out when the company holds none"),
      deferredTaxCharge: z
        .object({ currentYear: z.number().optional(), priorYear: z.number().optional() })
        .optional()
        .describe("The deferred tax part of each year's tax charge, a release negative; left out when 0"),
    })
    .describe("The figures and notes, as derive_small_company_accounts answers them plus principalActivity and accountingPolicies"),
};

const confirmationStatementDirectorSchema = z.object({
  title: z.string().optional(),
  forename: z.string(),
  otherForenames: z.string().optional(),
  surname: z.string(),
  dob: z.string().describe("YYYY-MM-DD"),
  nameMismatchReason: z.string().optional().describe("Required when the director's register name differs from Companies House's own"),
});

const confirmationStatementFilingInputSchema = {
  companyNumber: z.string().describe("The 8-character Companies House company number"),
  companyName: z.string().describe("The registered company name"),
  dateSigned: z.string().describe("The date the statement is signed, YYYY-MM-DD"),
  reviewDate: z.string().describe("The confirmation statement's review date, YYYY-MM-DD, not in the future"),
  sicCodes: z.array(z.string()).max(4).optional().describe("Up to 4 SIC codes; sent only when they have changed"),
  statementOfCapital: z
    .object({
      totalAmountUnpaid: z.number(),
      totalNumberOfIssuedShares: z.number(),
      shareCurrency: z.string(),
      totalAggregateNominalValue: z.number(),
      shares: z.array(
        z.object({
          shareClass: z.string(),
          prescribedParticulars: z.string(),
          numShares: z.number(),
          aggregateNominalValue: z.number(),
        }),
      ),
    })
    .optional()
    .describe("Sent only when the statement of capital has changed"),
  shareholdings: z
    .array(
      z.object({
        shareClass: z.string(),
        numberHeld: z.number(),
        transfers: z.array(z.object({ dateOfTransfer: z.string(), numberSharesTransferred: z.number() })).optional(),
        shareholders: z
          .array(
            z.object({
              amalgamatedName: z.string().optional(),
              forename: z.string().optional(),
              surname: z.string().optional(),
              address: z.record(z.string(), z.string()).optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional()
    .describe("Sent only when Companies House requires it (a new shareholding, or on request)"),
  registeredEmailAddress: z.string().optional().describe("Sent only when it has changed"),
  lawfulPurposeStatementAccepted: z
    .literal(true)
    .describe("The user's confirmation that the company's intended future activities are lawful"),
  stateConfirmationAccepted: z
    .literal(true)
    .describe(
      "The user's confirmation that the information the company must deliver to the registrar is delivered and that the statement is correct as at the confirmation date",
    ),
  directors: z.array(confirmationStatementDirectorSchema).describe("One verification statement row per current director"),
};

// A handler's _meta goes beside the answer: a chat app passes it to the review card and keeps it from the assistant.
function asToolResult({ _meta, ...value }) {
  return { ...(_meta ? { _meta } : {}), content: [{ type: "text", text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

function asToolError(err) {
  return { isError: true, content: [{ type: "text", text: toolErrorText(err) }] };
}

/**
 * The tools the server registers, keyed by MCP name, with the handler each
 * one calls: a test can drive the handlers directly against a session
 * without a transport.
 */
function hmrcAccountSchema() {
  return z.enum(HMRC_ACCOUNTS).optional().describe("Which HMRC environment to call; defaults to the session's HMRC authorisation's own");
}

function vatEnquirySchema() {
  return {
    vrn: z.string().describe("VAT registration number, 9 digits"),
    from: z.string().optional().describe("From date, YYYY-MM-DD; HMRC's default range when omitted"),
    to: z.string().optional().describe("To date, YYYY-MM-DD; HMRC's default range when omitted"),
    hmrcAccount: hmrcAccountSchema(),
    govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
  };
}

export const TOOLS = {
  sign_in: {
    title: "Sign in",
    annotations: CHANGES,
    description:
      "Sign in to DIY Accounting Submit as the MCP's own Cognito app client: opens the pool's hosted UI in the " +
      "operator's browser (or prints the URL, when it cannot open one) with a PKCE code challenge, catches the " +
      "authorization code on a loopback listener, and stores the refresh token under " +
      "~/.config/diya-submit/credentials.json mode 600. Every tool that reaches the deployed API (the VAT, " +
      "Companies House, practice and saved DIYA-GL book tools) uses the resulting session; run this once before any of " +
      "them, and again after a sign_out or once the stored refresh token has expired.",
    inputSchema: {},
    handler: (_session, _params) => signIn(),
  },
  sign_out: {
    title: "Sign out",
    annotations: CHANGES,
    description:
      "Ends the MCP's own session: revokes the refresh token at Cognito, tells DIY Accounting Submit's sign-out " +
      "route to close it server-side too, then deletes the local credentials file. Best-effort on both network " +
      "calls, so it still clears the local session when offline or the token is already expired.",
    inputSchema: {},
    handler: (_session, _params) => signOut(),
  },
  open_book: {
    title: "Open a DIYA-GL book",
    annotations: READS,
    description:
      "Open a DIYA-GL book from the filesystem: a directory holding book.toml and lines.jsonl, or a single file " +
      "(a DIY Accounting workbook, a package zip, a diya-gl zip, or a diya-gl JSON file). With cloud: true, opens " +
      "bookId from the DIY Accounting Submit account instead (a practice client's own book with clientId), signed in as the session's credentials " +
      "idToken(). Answers the product, the entity, the period covered, the line count and the book checks " +
      "summary. Replaces the session's loaded book.",
    inputSchema: {
      path: z
        .string()
        .optional()
        .describe("Path to the book: a directory of book.toml + lines.jsonl, or one file the engine reads; unused with cloud"),
      cloud: z.boolean().optional().describe("Open bookId from the DIY Accounting Submit account instead of the filesystem"),
      bookId: z.string().optional().describe("The cloud book's id; required with cloud: true"),
      clientId: z.string().optional().describe("A practice client's id, to open that client's book instead of the practice's own"),
    },
    handler: openBook,
  },
  list_books: {
    title: "List saved DIYA-GL books",
    annotations: READS,
    description:
      "Lists the DIYA-GL books saved in the person's DIY Accounting Submit account, most recently updated first. A " +
      "DIYA-GL book holds one business's sales, purchases and bank lines. Each row gives the bookId that open_book takes, " +
      "the book's title, its product and the period it covers. With clientId, lists that practice client's DIYA-GL books. " +
      "Use this when the person asks about their VAT return, their MTD VAT or the quarter's VAT and no DIYA-GL book is " +
      "open yet, or asks which DIYA-GL books they have saved. It does not open or change a book and does not contact HMRC.",
    inputSchema: {
      clientId: z.string().optional().describe("A practice client's id, to list that client's books instead of the practice's own"),
    },
    handler: listBooks,
  },
  save_book: {
    title: "Save the DIYA-GL book",
    annotations: CHANGES,
    description:
      "Save the session's loaded DIYA-GL book to the filesystem. Formats: diya-gl-dir (book.toml + lines.jsonl into a " +
      "directory; the default for a path with no extension), diya-gl-zip, json, xlsx (the product's recalculating " +
      "workbook) and zip (the product's package). xlsx and zip fetch the template from spreadsheets.diyaccounting.co.uk " +
      "on first use. With cloud: true, writes to the DIY Accounting Submit account by bookId instead (a practice client's book set with " +
      "clientId), signed in as the session's credentials; carries the if-match etag from the session's last cloud " +
      "open or save of the same bookId.",
    inputSchema: {
      path: z.string().optional().describe("Where to write: a directory for diya-gl-dir, otherwise a file path; unused with cloud"),
      format: z.enum(SAVE_FORMATS).optional().describe("One of diya-gl-dir, diya-gl-zip, json, xlsx, zip; unused with cloud"),
      cloud: z.boolean().optional().describe("Save to the DIY Accounting Submit account by bookId instead of the filesystem"),
      bookId: z.string().optional().describe("The cloud book's id; required with cloud: true"),
      clientId: z.string().optional().describe("A practice client's id, to save into that client's book set"),
    },
    handler: saveBook,
  },
  write_finance_package: {
    title: "Write a finance package",
    annotations: CHANGES,
    description:
      "Writes a DIYA-GL book and its lines as the unzipped spreadsheets package directory a completed year's package " +
      "holds: one workbook for a single-file product (Basic Sole Trader, Taxi Driver), the whole named set for a " +
      "multi-file one (Self Employed, Company), under outputDir in a directory named the product's own way. Reads the " +
      "book from bookPath (a diya-gl-dir, or any file open_book reads) or from book and lines given directly; does not " +
      "touch the session's own loaded book. Reads the workbook templates from templatePackagePath (the spreadsheets " +
      "repository's app/ directory) when given, otherwise fetches them from spreadsheets.diyaccounting.co.uk on first use.",
    inputSchema: {
      bookPath: z.string().optional().describe("Path to the book: a directory of book.toml + lines.jsonl, or one file the engine reads"),
      book: z.record(z.string(), z.any()).optional().describe("A parsed book.toml, instead of bookPath"),
      lines: z.array(z.record(z.string(), z.any())).optional().describe("Parsed lines.jsonl entries, instead of bookPath"),
      templatePackagePath: z
        .string()
        .optional()
        .describe("The spreadsheets repository's app/ directory, read directly instead of fetching templates over the network"),
      outputDir: z.string().describe("The directory the package's own named directory is written under"),
    },
    handler: (_session, params) => writeFinancePackage(params),
  },
  derive_vat_return: {
    title: "Derive a VAT return",
    annotations: READS,
    _meta: VAT_REVIEW_CARD_TOOL_META,
    description:
      "Works out the nine VAT return boxes for one quarter from the open DIYA-GL book: the quarter ending on periodEnd, " +
      "with HMRC's box names and rounding, each month's figures, and the lines behind boxes 1, 4, 6 and 7. Use this when " +
      "the person asks what their VAT return comes to, for their MTD VAT figures or the quarter's VAT, what the nine " +
      "boxes are, or why a box has its figure. It refuses a book that is not VAT registered and a quarter whose lines do " +
      "not agree with the book's VAT figures. notCovered names the days of the quarter that the book does not hold: ask " +
      "the person about them before a link, and never answer for them. leftOut names each line in no box, with the " +
      "reason: tell the person. It does not file the return or contact HMRC; prepare_vat_return gives the link to file it.",
    inputSchema: {
      periodEnd: z.string().describe("The obligation's period end, YYYY-MM-DD; must be a month end the book's VAT interface carries"),
      periodStart: z
        .string()
        .optional()
        .describe(
          "The obligation's period start, YYYY-MM-DD, in the quarter ending periodEnd. Give it for a first VAT period, which starts on the day the business registered: no line dated before it counts",
        ),
      periodKey: z.string().optional().describe("The obligation's period key, echoed back in the answer"),
    },
    handler: deriveVatReturn,
  },
  prepare_vat_return: {
    title: "Prepare a VAT return to file in the browser",
    annotations: READS,
    _meta: VAT_REVIEW_CARD_TOOL_META,
    description:
      "Works out the VAT return for the quarter ending on periodEnd from the open DIYA-GL book, as derive_vat_return " +
      "does, and answers a link to the VAT return form on DIY Accounting Submit with the seven figures filled in (the " +
      "form works out boxes 3 and 5). The person opens the link, checks the figures on the page, ticks the declaration " +
      "and files there. Use this when the person asks to file, submit or send their VAT return or their MTD VAT for a " +
      "quarter. When the book does not hold every day of the quarter, it asks the person about the days in notCovered and " +
      "gives no link until they have answered: never answer for them. It never files anything and contacts no outside " +
      "service: the figures filed are the ones the person sees on the page.",
    inputSchema: {
      periodEnd: z.string().describe("The obligation's period end, YYYY-MM-DD; must be a month end the book's VAT interface carries"),
      periodStart: z
        .string()
        .optional()
        .describe(
          "The obligation's period start, YYYY-MM-DD, in the quarter ending periodEnd. Give it for a first VAT period, which starts on the day the business registered: no line dated before it counts",
        ),
      periodKey: z.string().optional().describe("The obligation's period key"),
      ...PERSON_ANSWERS,
    },
    handler: prepareVatReturn,
  },
  prepare_vat_payment: {
    title: "Prepare a VAT payment to make in the browser",
    annotations: READS,
    description:
      "Works out what a VAT return leaves to pay: for the quarter ending on periodEnd it derives the return from the open " +
      "DIYA-GL book, as prepare_vat_return does, and takes box 5, or it takes an amount. It answers the amount and " +
      "whether the person owes HMRC or HMRC owes them, a link to the VAT liabilities page on DIY Accounting Submit, " +
      "where the person reads what HMRC says is due and presses Pay now, HMRC's bank details with the VAT registration " +
      "number as the reference, and GOV.UK's Direct Debit and guidance pages. Use this when the person asks how to pay " +
      "their VAT, what they owe HMRC for a quarter, or HMRC's bank details for VAT. It never pays anything and contacts " +
      "no outside service: the payment starts in the person's own browser or bank.",
    inputSchema: {
      ...PERSON_ANSWERS,
      periodEnd: z
        .string()
        .optional()
        .describe("The return's period end, YYYY-MM-DD; must be a month end the book's VAT interface carries"),
      periodStart: z
        .string()
        .optional()
        .describe(
          "The return's period start, YYYY-MM-DD, in the quarter ending periodEnd. Give it for a first VAT period, which starts on the day the business registered: no line dated before it counts",
        ),
      amount: z.number().nonnegative().optional().describe("The amount to pay in pounds, when no periodEnd is given"),
      vrn: z.string().optional().describe("The 9-digit VAT registration number, the payment reference; the book's own by default"),
    },
    handler: prepareVatPayment,
  },
  derive_micro_entity_accounts: {
    title: "Derive micro-entity accounts",
    annotations: READS,
    description:
      "Works out the FRS 105 balance sheet lines a micro-entity's accounts take, from the open DIYA-GL book: this " +
      "year from the book's balance sheet and last year from its opening balance, in whole pounds with capital and " +
      "reserves equal to net assets, plus the period dates, the company number and name, the first director and the " +
      "employee count. Use this when the person asks what their micro-entity accounts will show, for their company's " +
      "year-end balance sheet, or to check the figures before they file. It refuses a book whose balance sheets do not " +
      "balance, and it does not file the accounts or contact Companies House.",
    inputSchema: {},
    handler: deriveMicroEntityAccounts,
  },
  derive_small_company_accounts: {
    title: "Derive small-company accounts",
    annotations: READS,
    description:
      "Works out the figures a small company's FRS 102 section 1A accounts take, from the open DIYA-GL book: this year's " +
      "profit and loss account and balance sheet lines, last year's balance sheet from the opening balance, the tangible " +
      "fixed asset note by class, the intangible assets note, the deferred tax part of the tax charge, the period " +
      "dates, the company number and name, the directors and the employee count, " +
      "in whole pounds with every subtotal holding. The book holds no profit and loss account for last year, so none is " +
      "given. Use this when the person asks what their small company accounts will show or for their full year-end " +
      "accounts figures. It refuses a book whose balance sheets do not balance, and it does not file the accounts or " +
      "contact Companies House.",
    inputSchema: {},
    handler: deriveSmallCompanyAccounts,
  },
  derive_company_tax_return: {
    title: "Derive a Company Tax Return",
    annotations: READS,
    description:
      "Works out the figures a Company Tax Return (CT600) takes, from the open DIYA-GL book of a company: the accounting " +
      "period, the computation figures (depreciation, amortisation, entertaining, capital allowances, franked investment " +
      "income, losses brought forward), the profit and loss account, and the book's own trading profit and Corporation " +
      "Tax as a check. With a path, also writes the answer as the JSON file the Company Tax Return page's \"Fill from " +
      'your records" card reads. Use this when the person asks what their Corporation Tax will be, for their CT600 ' +
      "figures, or how their taxable profit is worked out. It refuses a book that is not a company's, makes a trading loss or carries net " +
      "non-trading loan relationship debits, and it does not file the return or contact HMRC.",
    inputSchema: {
      path: z
        .string()
        .optional()
        .describe("Where to write the answer as JSON for the Company Tax Return page's Fill from your records card"),
    },
    handler: deriveCompanyTaxReturn,
  },
  request_hmrc_authorisation: {
    title: "Request HMRC authorisation",
    annotations: CHANGES_OUTSIDE,
    description:
      "Answers HMRC's sign-in link for this session, so the VAT tools can call HMRC without a token in the chat. " +
      "Answers {url, expiresAt, scope, hmrcAccount}: show the user the url, wait for them to say HMRC access is " +
      "granted, then call list_vat_obligations or submit_vat_return. The link works once, for ten minutes. DIY " +
      "Accounting Submit keeps HMRC's tokens itself and renews the access token for the rest of the session. A " +
      "second call replaces the session's authorisation. hmrcAccount synthetic is HMRC's sandbox. Over the deployed API.",
    inputSchema: {
      services: z
        .array(z.enum(HMRC_SERVICES))
        .optional()
        .describe(
          "The HMRC services to ask access for: vat (the default), itsa, and agent (the practice tools invite_client and client_authorisation_status)",
        ),
      hmrcAccount: z.enum(HMRC_ACCOUNTS).optional().describe("Which HMRC environment: live (the default) or synthetic"),
    },
    handler: requestHmrcAuthorisation,
  },
  list_vat_obligations: {
    title: "List VAT obligations",
    annotations: READS_OUTSIDE,
    description:
      "The open and fulfilled VAT obligations HMRC holds for one VRN, or for one practice client's VRN when clientId " +
      "is given instead of vrn, over the deployed API. Uses the session's HMRC authorisation: call " +
      "request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: {
      vrn: z.string().optional().describe("VAT registration number, 9 digits; required unless clientId is given"),
      clientId: z.string().optional().describe("A practice client's id, to resolve vrn from the client row instead"),
      from: z.string().optional().describe("From date, YYYY-MM-DD; defaults to the start of the current calendar year"),
      to: z.string().optional().describe("To date, YYYY-MM-DD; defaults to today"),
      status: z.enum(["O", "F"]).optional().describe("O (Open) or F (Fulfilled); both when omitted"),
      hmrcAccount: z
        .enum(HMRC_ACCOUNTS)
        .optional()
        .describe("Which HMRC environment to call; defaults to the session's HMRC authorisation's own"),
      govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
    },
    handler: listVatObligations,
  },
  list_vat_liabilities: {
    title: "List VAT liabilities",
    annotations: READS_OUTSIDE,
    description:
      "What HMRC says the business owes for VAT, by period, for one VRN over the deployed API. Uses the session's HMRC " +
      "authorisation: call request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: vatEnquirySchema(),
    handler: listVatLiabilities,
  },
  list_vat_payments: {
    title: "List VAT payments",
    annotations: READS_OUTSIDE,
    description:
      "The VAT payments HMRC has received from the business, by date, for one VRN over the deployed API. Uses the " +
      "session's HMRC authorisation: call request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: vatEnquirySchema(),
    handler: listVatPayments,
  },
  list_vat_penalties: {
    title: "List VAT penalties",
    annotations: READS_OUTSIDE,
    description:
      "The VAT penalties and late-submission points HMRC holds for one VRN over the deployed API. Uses the session's " +
      "HMRC authorisation: call request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: vatEnquirySchema(),
    handler: listVatPenalties,
  },
  get_vat_return: {
    title: "Get a submitted VAT return",
    annotations: READS_OUTSIDE,
    description:
      "One past VAT return as HMRC holds it, by its period key (the periodKey list_vat_obligations answers for a " +
      "fulfilled obligation), over the deployed API. Use it to see what HMRC holds; to read Submit's stored copy of a " +
      "return it filed, use get_vat_receipt. Uses the session's HMRC authorisation: call " +
      "request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: {
      vrn: z.string().describe("VAT registration number, 9 digits"),
      periodKey: z.string().describe("The obligation's period key, for example 18A1"),
      hmrcAccount: hmrcAccountSchema(),
      govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
    },
    handler: getVatReturn,
  },
  submit_vat_return: {
    title: "Submit a VAT return",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files the VAT return for the quarter ending on periodEnd over the deployed API, for vatNumber or, when clientId " +
      "is given instead, for that practice client's own VRN. The nine boxes come from the open DIYA-GL book, worked out " +
      "as derive_vat_return works them out: HMRC does not permit typed figures, so this tool takes no box. Show the " +
      "person derive_vat_return's boxes and file only once they confirm. With no book open it files nothing and says " +
      "to call open_book. Boxes 3 and 5 are HMRC's own totals; the route derives them. Uses the session's HMRC " +
      "authorisation: call request_hmrc_authorisation first if this tool says none is held.",
    inputSchema: {
      vatNumber: z.string().optional().describe("VAT registration number, 9 digits; required unless clientId is given"),
      clientId: z.string().optional().describe("A practice client's id, to resolve vatNumber from the client row instead"),
      periodEnd: z.string().describe("The obligation's period end, YYYY-MM-DD; the boxes are the open book's for this quarter"),
      periodStart: z
        .string()
        .optional()
        .describe("The obligation's period start, YYYY-MM-DD, when the quarter is not the three months to periodEnd"),
      ...PERSON_ANSWERS,
      hmrcAccount: z
        .enum(HMRC_ACCOUNTS)
        .optional()
        .describe("Which HMRC environment to call; defaults to the session's HMRC authorisation's own"),
      govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
      runFraudPreventionHeaderValidation: z.boolean().optional(),
      allowSyntheticObligations: z
        .boolean()
        .optional()
        .describe("Synthetic only: file under any open obligation if the dates do not match"),
    },
    handler: submitVatReturn,
  },
  get_vat_receipt: {
    title: "Get a VAT receipt",
    annotations: READS,
    description:
      "Reads one stored VAT return receipt by its file name, which list_vat_receipts gives: what HMRC answered when it " +
      "accepted the return, that is the processing date, the form bundle number, the payment indicator and the charge " +
      "reference. clientId narrows the read to one of a practice's clients but does not change which receipt is read. " +
      "Use this when the person asks for the HMRC receipt of a VAT return, its form bundle number, or whether HMRC " +
      "accepted a return they filed. It does not file, change or resend anything.",
    inputSchema: {
      name: z.string().describe("The receipt file name, including .json, which list_vat_receipts gives"),
      clientId: z.string().optional().describe("A practice client's id, to check the receipt belongs to that client"),
    },
    handler: getVatReceipt,
  },
  list_vat_receipts: {
    title: "List VAT receipts",
    annotations: READS,
    description:
      "Lists the VAT return receipts DIY Accounting Submit has stored for the signed-in account, newest first: each row " +
      "gives the name get_vat_receipt takes, HMRC's form bundle number and the day the return was filed. clientId " +
      "narrows the list to one of a practice's clients. Use this when the person asks which VAT returns they have " +
      "filed, for their HMRC receipts, or when a return was last filed. It does not file anything or contact HMRC.",
    inputSchema: {
      clientId: z.string().optional().describe("A practice client's id, to list that client's receipts"),
    },
    handler: listVatReceipts,
  },
  company_filing_deadlines: {
    title: "Look up a company's filing deadlines",
    annotations: READS_OUTSIDE,
    description:
      "Looks up a company on the Companies House public register by its company number and answers its name, status and " +
      "type, when its next accounts are due and the period they cover, whether they are overdue, when its next " +
      "confirmation statement is due, and the type of its last accounts. Use this when the person asks when their " +
      "company's accounts or confirmation statement are due, whether a filing is overdue, or what the register holds for " +
      "a company number. It reads the public register only: it needs no DIYA-GL book, and it does not file anything with " +
      "Companies House.",
    inputSchema: {
      companyNumber: z.string().describe("The company number, 8 characters, such as 00006400 or SC123456"),
    },
    handler: companyFilingDeadlines,
  },
  get_filed_accounts: {
    title: "Read a company's filed accounts",
    annotations: READS_OUTSIDE,
    description:
      "Lists the sets of accounts Companies House holds for a company, newest first: each set's transactionId, the " +
      "date it was made up to, when it was filed, its accounts type, whether it is amended accounts, whether it was " +
      "filed on paper and whether Companies House holds it as iXBRL. With transactionId, it reads that set's iXBRL " +
      "document as the DIYA-GL book of the year it covers, loads it as the session's book, and answers its period, the " +
      "filed balance sheet and a link that opens the DIYA-GL book in the DIYA-GL app; save_book then writes it to a " +
      "file. Use this when the person asks which accounts a company has filed, or wants to work from a set already " +
      "filed. It does not file anything with Companies House.",
    inputSchema: {
      companyNumber: z.string().describe("The company number, 8 characters, such as 00006400 or SC123456"),
      transactionId: z
        .string()
        .optional()
        .describe("One set's transactionId from the list, to read its document as the session's DIYA-GL book"),
    },
    handler: getFiledAccounts,
  },
  new_book_from_companies_house: {
    title: "Start a company's DIYA-GL book from its filed accounts",
    annotations: READS_OUTSIDE,
    description:
      "Starts the DIYA-GL book of a company's next accounting period from what Companies House holds: the company, " +
      "its registered office, its directors and secretaries, and the roll forward of its newest filed accounts when " +
      "Companies House holds them as iXBRL, so the opening balance sheet equals the filed closing one. Where the " +
      "connector lists request_companies_house_codes, the codesEntryId it answers (kind confirmation-statement-data) also " +
      "writes in the statement of capital and the shareholders by name. Loads the DIYA-GL book as the session's book and answers " +
      "its period, the opening balance sheet, the differences between the register and the DIYA-GL book, and a link " +
      "that opens it in the DIYA-GL app; save_book then writes the DIYA-GL zip, the JSON, the workbook or the package " +
      "to a path. Use this when the person starts a company's records for its next year. It does not file anything " +
      "and does not save the DIYA-GL book in the person's account.",
    inputSchema: {
      companyNumber: z.string().describe("The company number, 8 characters, such as 00006400 or SC123456"),
      periodEnd: z.string().optional().describe("The year end chosen, YYYY-MM-DD, on or after the register's next period end"),
      codesEntryId: z
        .string()
        .optional()
        .describe(
          "An entry of request_companies_house_codes, where the connector lists it (kind confirmation-statement-data), to add the capital and the shareholders",
        ),
      madeUpDate: z.string().optional().describe("The date the shareholdings are read as at, YYYY-MM-DD; today by default"),
    },
    handler: newBookFromCompaniesHouse,
  },
  list_accounts_receipts: {
    title: "List accounts receipts",
    annotations: READS,
    description:
      "Lists the accounts filings of the signed-in account, newest first. Each accepted filing gives the receipt name " +
      "(a tool that files revised accounts takes it as revision.revisesReceipt), the company number, the period, the type of accounts, whether it is itself " +
      "revised accounts, whether it went with a Company Tax Return, and revisable. A rejected filing gives its " +
      "submission number and Companies House's reasons. A receipt that cannot be read gives problem with the reason. " +
      "It lists the newest 25 filings and answers more true when there are older ones. clientId narrows the list to " +
      "one of a practice's clients. Use this when the person asks which accounts they have filed, whether Companies " +
      "House accepted or rejected them, or before revising accounts already filed. It does not file, change or revise " +
      "anything.",
    inputSchema: {
      clientId: z.string().optional().describe("A practice client's id, to list that client's accounts filings"),
    },
    handler: listAccountsReceipts,
  },
  render_micro_entity_accounts_sandbox: {
    title: "Render micro-entity accounts",
    annotations: READS,
    description:
      "The rendered FRS 105 micro-entity iXBRL for confirmed figures (derive_micro_entity_accounts' answer), over the " +
      "deployed API. Never reaches the Companies House XML Gateway. The route never resolves a company from a " +
      "practice client's row, so this tool takes companyNumber only, not clientId. With revision, it renders revised " +
      "accounts that replace accounts already filed for the same period.",
    inputSchema: accountsFilingInputSchema,
    handler: renderMicroEntityAccounts,
  },
  submit_micro_entity_accounts_sandbox: {
    title: "Submit micro-entity accounts (sandbox)",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files confirmed micro-entity accounts through the Companies House XML Gateway, over the deployed API, for " +
      "companyNumber or, when clientId is given instead, for that practice client's own company number; returns the " +
      "submission number. The company authentication code is not an argument: the user types it on the link " +
      "request_companies_house_codes answers, and this call names that entry by codesEntryId. A single entry is used up by this " +
      "call; a batch entry (clientIds) gives up only this clientId's codes, so run_for_clients can pass one codesEntryId for every client. " +
      "With revision, it files revised accounts that replace accounts already filed for the same period.",
    inputSchema: {
      ...accountsFilingInputSchema,
      companyNumber: accountsFilingInputSchema.companyNumber.optional().describe("Required unless clientId is given"),
      clientId: z.string().optional().describe("A practice client's id, to resolve companyNumber from the client row instead"),
      codesEntryId: z
        .string()
        .describe("The entryId request_companies_house_codes answered, once the user has typed the codes on its link"),
    },
    handler: submitMicroEntityAccounts,
  },
  render_small_company_accounts_sandbox: {
    title: "Render small-company accounts",
    annotations: READS,
    description:
      "The rendered FRS 102 section 1A small-company iXBRL for confirmed figures (derive_small_company_accounts' answer, " +
      "with principalActivity and accountingPolicies added), over the deployed API. Never reaches the Companies House XML " +
      "Gateway. The route never resolves a company from a practice client's row, so this tool takes companyNumber only, " +
      "not clientId. With revision, it renders revised accounts that replace accounts already filed for the same period.",
    inputSchema: smallCompanyFilingInputSchema,
    handler: renderSmallCompanyAccounts,
  },
  submit_small_company_accounts_sandbox: {
    title: "Submit small-company accounts (sandbox)",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files confirmed small-company accounts through the Companies House XML Gateway, over the deployed API, for " +
      "companyNumber or, when clientId is given instead, for that practice client's own company number; returns the " +
      "submission number. The company authentication code is not an argument: the user types it on the link " +
      "request_companies_house_codes answers (kind accounts), and this call names that entry by codesEntryId. A single entry " +
      "is used up by this call; a batch entry (clientIds) gives up only this clientId's codes, so run_for_clients can pass " +
      "one codesEntryId for every client. poll_submission with kind accounts reaches the outcome. With revision, it files " +
      "revised accounts that replace accounts already filed for the same period.",
    inputSchema: {
      ...smallCompanyFilingInputSchema,
      companyNumber: smallCompanyFilingInputSchema.companyNumber.optional().describe("Required unless clientId is given"),
      clientId: z.string().optional().describe("A practice client's id, to resolve companyNumber from the client row instead"),
      codesEntryId: z
        .string()
        .describe("The entryId request_companies_house_codes answered, once the user has typed the codes on its link"),
    },
    handler: submitSmallCompanyAccounts,
  },
  request_companies_house_codes: {
    title: "Request Companies House codes",
    annotations: ADDS,
    description:
      "Answers a link where the user types the Companies House codes a filing needs, so the codes never appear in " +
      "the chat. Answers {entryId, url, expiresAt}: show the user the url, wait for them to say they have saved the " +
      "codes, then pass entryId as codesEntryId to the filing tool. The link works for ten minutes. A single entry is " +
      "used up by one filing call; ask again for a second filing. To file for several practice clients through " +
      "run_for_clients, give clientIds (kind accounts or confirmation-statement-data, no companyNumber): the page then asks " +
      "for one company authentication code per client by name, and each client's filing call takes only its own client's codes, so " +
      "the one entryId serves the whole batch. kind accounts is for submit_micro_entity_accounts_sandbox and submit_small_company_accounts_sandbox, " +
      "confirmation-statement-data for get_confirmation_statement_data_sandbox, and confirmation-statement (with " +
      "directors, in the order the filing lists them) for submit_confirmation_statement_sandbox. Over the deployed API.",
    inputSchema: {
      kind: z.enum(["accounts", "confirmation-statement", "confirmation-statement-data"]).describe("Which filing the codes are for"),
      companyNumber: z.string().optional().describe("The 8-character Companies House company number; required unless clientIds is given"),
      clientIds: z
        .array(z.string())
        .optional()
        .describe("Practice client ids for a batch filing through run_for_clients: the page asks for one code per client"),
      directors: z
        .array(z.object({ forename: z.string(), surname: z.string() }))
        .optional()
        .describe("Confirmation statement only: the directors in filing order; the page asks for one personal code each"),
    },
    handler: requestCompaniesHouseCodes,
  },
  get_confirmation_statement_data_sandbox: {
    title: "Get confirmation statement data",
    annotations: READS_OUTSIDE,
    description:
      "The register data a confirmation statement form is built from -- MadeUpDate, NextDueDate, SIC codes, " +
      "RegisteredEmailAddress, officers, PSCs, StatementOfCapital, Shareholdings, TradingOnMarket, DTR5Applies, the PSC " +
      "exemption flags, and whether the payment period is paid -- over the deployed API. The company " +
      "authentication code is not an argument: the user types it on the link request_companies_house_codes " +
      "(kind confirmation-statement-data) answers, and this call names that entry by codesEntryId, which it uses up.",
    inputSchema: {
      companyNumber: z.string().describe("The 8-character Companies House company number"),
      codesEntryId: z
        .string()
        .describe("The entryId request_companies_house_codes answered, once the user has typed the codes on its link"),
      madeUpDate: z.string().describe("The confirmation statement's made-up date, YYYY-MM-DD"),
      companyType: z.string().optional().describe("The company type, when the gateway needs it to resolve the request"),
    },
    handler: getConfirmationStatementData,
  },
  render_confirmation_statement_sandbox: {
    title: "Render a confirmation statement",
    annotations: READS,
    description:
      "The rendered ConfirmationAndVerificationStatement body for confirmed answers, over the deployed API. Never " +
      "reaches the Companies House XML Gateway; every director's personal code is masked in the rendered body before " +
      "it leaves the route.",
    inputSchema: confirmationStatementFilingInputSchema,
    handler: renderConfirmationStatement,
  },
  submit_confirmation_statement_sandbox: {
    title: "Submit a confirmation statement (sandbox)",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files a confirmed confirmation statement through the Companies House XML Gateway, over the deployed API; " +
      "returns the submission number. The company authentication code and every director's personal code are not " +
      "arguments: the user types them on the link request_companies_house_codes (kind confirmation-statement, with " +
      "the directors in the order given here) answers, and this call names that entry by codesEntryId, which it uses up.",
    inputSchema: {
      ...confirmationStatementFilingInputSchema,
      codesEntryId: z
        .string()
        .describe("The entryId request_companies_house_codes answered, once the user has typed the codes on its link"),
    },
    handler: submitConfirmationStatement,
  },
  poll_submission: {
    title: "Check a Companies House submission",
    annotations: READS_OUTSIDE,
    description:
      "Accepted, rejected with reasons, or pending, for a submitted Companies House filing, over the deployed API. kind " +
      "accounts is a micro-entity or small-company accounts filing (submit_micro_entity_accounts_sandbox, submit_small_company_accounts_sandbox); kind confirmation-statement is " +
      "a confirmation statement (submit_confirmation_statement_sandbox).",
    inputSchema: {
      kind: z.enum(SUBMISSION_KINDS).describe("accounts or confirmation-statement"),
      submissionNumber: z.string().describe("The 6-character submission number"),
    },
    handler: pollSubmission,
  },
  move_book_to_client: {
    title: "Move a DIYA-GL book to a client",
    annotations: CHANGES,
    description:
      "Move one of the practice's own DIYA-GL books to a client's book set (during migration from sole trader to practice). " +
      "Calls DIY Accounting Submit's own move route, which copies the book and every kept version, verifies each copy, " +
      "then deletes the source. Refuses when the client already has a book with this id, or the practice has no such book of its own.",
    inputSchema: {
      clientId: z.string().describe("The client's id"),
      bookId: z.string().describe("The book's id, one of the practice's own"),
    },
    handler: moveBookToClient,
  },
  list_clients: {
    title: "List clients",
    annotations: READS,
    description:
      "The signed-in practice's own client list over the deployed API: each client's id, display name, identifiers " +
      "(VRN, NINO, UTR, company number) and current HMRC authorisation state per service. Archived clients are excluded.",
    inputSchema: {},
    handler: listClients,
  },
  add_client: {
    title: "Add a client",
    annotations: ADDS,
    description:
      "Adds one client to the practice's list, over the deployed API. Every identifier is optional, but a given one " +
      "must match its HMRC or Companies House format.",
    inputSchema: {
      displayName: z.string().describe("The client's name as the practice knows them, 1 to 200 characters"),
      vrn: z.string().optional().describe("VAT registration number, 9 digits"),
      nino: z.string().optional().describe("National Insurance number"),
      utr: z.string().optional().describe("Unique Taxpayer Reference, 10 digits"),
      companyNumber: z.string().optional().describe("Companies House company number, 8 characters"),
    },
    handler: addClient,
  },
  invite_client: {
    title: "Invite a client",
    annotations: CHANGES_OUTSIDE,
    description:
      "Sends an HMRC Agent Authorisation invitation for one client and one service, over the deployed API. The " +
      "client's own VRN or NINO comes from the client row, not from this call. Uses the session's HMRC " +
      "authorisation: call request_hmrc_authorisation with services agent first if this tool says none is held.",
    inputSchema: {
      clientId: z.string().describe("The client's id"),
      service: z.enum(["MTD-VAT", "MTD-IT"]).describe("The HMRC service to request authorisation for"),
      knownFact: z.string().describe("The VAT registration date (MTD-VAT) or the client's postcode (MTD-IT)"),
      arn: z
        .string()
        .optional()
        .describe("The practice's HMRC agent reference number; stored for reuse when given, read back when omitted"),
    },
    handler: inviteClient,
  },
  client_authorisation_status: {
    title: "Check a client's authorisation",
    annotations: READS_OUTSIDE,
    description:
      "One client's current authorisation status for one HMRC service, over the deployed API: re-reads a pending " +
      "invitation's own status, or HMRC's relationships endpoint when none is pending. Uses the session's HMRC " +
      "authorisation: call request_hmrc_authorisation with services agent first if this tool says none is held.",
    inputSchema: {
      clientId: z.string().describe("The client's id"),
      service: z.enum(["MTD-VAT", "MTD-IT"]).describe("The HMRC service to check"),
    },
    handler: clientAuthorisationStatus,
  },
  run_for_clients: {
    title: "Run a tool for every client",
    annotations: CHANGES_OUTSIDE,
    description:
      "Runs one client-scoped tool once per client in the practice's own list (list_clients), passing each client's " +
      "clientId in turn. Returns one row per client -- {clientId, displayName, ok, result or error} -- plus a summary " +
      "count; one client's failure never stops the rest. tool is one of list_vat_obligations, " +
      "get_vat_receipt, submit_micro_entity_accounts_sandbox, submit_small_company_accounts_sandbox, open_book, save_book. For the two accounts tools, " +
      "put in args a codesEntryId that request_companies_house_codes answered for these clients' clientIds; each client's call " +
      "takes its own codes from it.",
    inputSchema: {
      tool: z.enum(RUN_FOR_CLIENTS_TOOLS).describe("The client-scoped tool to run for every client"),
      args: z
        .record(z.string(), z.any())
        .optional()
        .describe("That tool's other arguments; clientId is added per client and overrides any given here"),
    },
    handler: runForClients,
  },
  look_up_rule: {
    title: "Look up a tax or filing rule",
    annotations: READS,
    description:
      'Looks up an HMRC or Companies House rule or rate by its words or its fact id (such as "annual investment ' +
      'allowance", "marginal relief", "accounts due 9 months" or corporation-tax-main-rate-fy2026) and answers each ' +
      "match with its figure or words, the tax year or financial year it applies to, and the gov.uk page that states " +
      "it: the page's title, link, the words quoted from it and the date it was read. Use this when the person asks " +
      "what a rate, allowance, threshold or deadline is, or where a figure in a derived return comes from. Give the " +
      "rule with its source and quote it; do not advise on the person's own case, and send them to HMRC or " +
      "Companies House for that. It needs no DIYA-GL book and does not contact an outside service.",
    inputSchema: {
      query: z.string().describe("A fact id, or the words of the rule or rate, such as annual investment allowance"),
    },
    handler: lookUpRule,
  },
  mtd_start_date: {
    title: "Find when Making Tax Digital for Income Tax starts",
    annotations: READS,
    description:
      "Works out the date Making Tax Digital for Income Tax applies from, for a sole trader, a landlord or both, from one " +
      "tax year's qualifying income: self-employment and property income before expenses, added together. Answers the " +
      "date, or why there is none for that income, a partnership or a limited company, with the gov.uk page that states " +
      "the rule, the day it was read, HMRC's exemptions and a link to the calendar of Making Tax Digital dates. Use this " +
      "when a sole trader or landlord asks when, or whether, Making Tax Digital applies to them. Ask for the income and " +
      "its tax year when the person has not given them. It needs no DIYA-GL book, does not contact HMRC and does not " +
      "send or prepare anything.",
    inputSchema: {
      businessType: z.enum(BUSINESS_TYPES).describe("How the person earns the income"),
      qualifyingIncome: z
        .number()
        .min(0)
        .optional()
        .describe("Pounds of self-employment and property income before expenses in taxYear; needed for a sole trader or a landlord"),
      taxYear: z.enum(TAX_YEARS).optional().describe("The tax year of that income; needed for a sole trader or a landlord"),
    },
    handler: mtdStartDate,
  },
  prepare_micro_entity_accounts: {
    title: "Prepare micro-entity accounts to file in the browser",
    annotations: READS,
    description:
      "Works out the micro-entity accounts from the open DIYA-GL book, as derive_micro_entity_accounts does, and answers " +
      "a link to the micro-entity accounts form on DIY Accounting Submit with the period, both years' balance sheets, " +
      "the employee count and the director filled in. The person opens the link, looks up the company, checks the " +
      "figures, adds the date approved and the statements, and files there with the company's authentication code. Use " +
      "this when the person asks to file their micro-entity accounts at Companies House. It never files anything and " +
      "contacts no outside service: the figures filed are the ones the person sees on the page.",
    inputSchema: {},
    handler: prepareMicroEntityAccounts,
  },
  prepare_small_company_accounts: {
    title: "Prepare small company accounts to file in the browser",
    annotations: READS,
    description:
      "Works out the small company accounts from the open DIYA-GL book, as derive_small_company_accounts does, and " +
      "answers a link to the small company accounts form on DIY Accounting Submit with the period, the profit and loss " +
      "account, both years' balance sheets, the fixed asset note, the employee count and the directors filled in. The " +
      "person opens the link, looks up the company, checks the figures, adds the accounting policies, the date approved " +
      "and the statements, and files there with the company's authentication code. Use this when the person asks to " +
      "file their small company accounts at Companies House. It never files anything and contacts no outside service.",
    inputSchema: {},
    handler: prepareSmallCompanyAccounts,
  },
  prepare_company_tax_return: {
    title: "Prepare a Company Tax Return to file in the browser",
    annotations: READS,
    description:
      "Works out the Company Tax Return figures from the open DIYA-GL book, as derive_company_tax_return does, and " +
      "answers a link to the Company Tax Return (CT600) form on DIY Accounting Submit with the period, the profit and " +
      "loss account and the computation figures filled in. The person opens the link, looks up the company, checks the " +
      "figures, fills the balance sheet and the rest of the return, and files there with their Government Gateway " +
      "sign-in. Use this when the person asks to file their Company Tax Return or CT600. It never files anything and " +
      "contacts no outside service.",
    inputSchema: {},
    handler: prepareCompanyTaxReturn,
  },
  find_help: {
    title: "Find help",
    annotations: READS,
    description:
      "Searches the DIY Accounting Submit guide (its how-to journeys and the MCP, rates and MTD calendar pages), the " +
      "diya-gl knowledge base, the DIYA-GL book format's sections (the history, imports, documents, reconciliation, " +
      "the month-end check, packs and the management reports), the spreadsheet manuals' sections and the bookkeeping " +
      "course's lessons for a question, and answers each match's title, a two-line summary and its public address, " +
      "best match first. A manual section or a lesson also answers the spreadsheet's sheets and cells, the source of " +
      "each rule, its videos and, for a lesson, the manual sections it cites. Use this when the person asks how to do " +
      "something on DIY Accounting Submit or in a DIY Accounting spreadsheet, what a step of a filing involves, or a " +
      "bookkeeping or tax question the knowledge base explains, and give them the address to read. " +
      "It needs no DIYA-GL book, does not read the person's records, and gives no advice on their own case.",
    inputSchema: {
      query: z.string().describe("The question or the words to search for, as the person put it"),
      source: z
        .enum(Object.keys(HELP_SOURCES))
        .optional()
        .describe(
          "Search only the Submit guide (guide), the diya-gl knowledge base (knowledge-base), the DIYA-GL book format (book-format), the spreadsheet manuals (manual) or the bookkeeping course (course)",
        ),
      limit: z
        .number()
        .int()
        .min(1)
        .max(MAX_MATCHES)
        .optional()
        .describe(`How many matches to answer, 1 to ${MAX_MATCHES}; 5 when omitted`),
    },
    handler: findHelp,
  },
  book_format: {
    title: "Describe the DIYA-GL book format",
    annotations: READS,
    description:
      "Answers the format of a DIYA-GL book: its files, book.toml (the business, the period, the chart of accounts, " +
      "the tax settings and the registers), lines.jsonl (one transaction line a row) and documents/ (the attached " +
      "documents), each field with its type and meaning, the fields of the import log, provisional lines, documents, " +
      "the history and the partners register, and the published schemas. With part ct600 it answers the Company Tax Return (CT600) box map instead: each " +
      "box's number, label, section and format, narrowed to one section when section is given. Use this when you are about " +
      "to read or change lines of a DIYA-GL book, or when the person asks what a CT600 box holds. It does not read a " +
      "DIYA-GL book or change anything.",
    inputSchema: {
      part: z.enum(["book", "ct600"]).optional().describe("book (the default) for the DIYA-GL book format, ct600 for the CT600 box map"),
      section: z.string().optional().describe("With part ct600, the CT600 section to narrow the boxes to, such as Tax calculation"),
    },
    handler: bookFormat,
  },
};

// The tools whose answers are figures worked out from the open DIYA-GL book.
const FIGURE_TOOL_NAMES = new Set([
  ...Object.keys(TOOLS).filter((name) => name.startsWith("derive_") || name.startsWith("prepare_")),
  ...["report", "trial_balance", "checks", "lines", "ledger", "directors_loan", "dividend_reserves", "month_end_status", "pack"],
]);

/**
 * An McpServer with the tools registered against one session. Connect it to
 * whichever transport the surface uses. toolNames limits the registration to
 * those names; overrides replaces a named tool's description, inputSchema and
 * handler. With look_up_rule among the names, each derivation's answer carries ruleSources.
 * @param {Object} [session] - defaults to a fresh, empty session
 * @param {{toolNames?: string[], overrides?: Object, instructions?: string,
 *   securitySchemesOf?: (name: string) => Array<Object>}} [options] - instructions, when given, go to the
 *   client in the initialize result; securitySchemesOf, when given, answers each tool's _meta.securitySchemes
 * @returns {McpServer}
 */
export function createServer(session = createSession(), { toolNames, overrides = {}, instructions, securitySchemesOf } = {}) {
  const server = new McpServer(SERVER_INFO, instructions ? { instructions } : undefined);
  const known = { ...TOOLS, ...ITSA_TOOLS, ...BOOK_READ_TOOLS };
  const names = toolNames ?? Object.keys(known);
  // A derivation answers the source of each rule and rate it used where look_up_rule is offered beside it.
  const withSources = names.includes("look_up_rule");
  for (const name of names) {
    const tool = overrides[name] ?? known[name];
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    const sourced = withSources && RULE_FACTS_BY_TOOL[name] ? withRuleSources(name, tool.handler) : tool.handler;
    const handler = FIGURE_TOOL_NAMES.has(name) ? withNewerVersionNotice(sourced) : sourced;
    server.registerTool(
      name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: { title: tool.title, ...tool.annotations },
        _meta: securitySchemesOf ? { ...tool._meta, securitySchemes: securitySchemesOf(name) } : tool._meta,
      },
      async (params) => {
        try {
          return asToolResult(await handler(session, params));
        } catch (err) {
          return asToolError(err);
        }
      },
    );
  }
  if (names.some((name) => VAT_REVIEW_CARD_TOOLS.includes(name))) registerVatReviewCard(server);
  return server;
}
