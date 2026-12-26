// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-06 Derive ITSA quarterly and annual submission figures
// - **Use when:** a self-employed book's quarterly update or annual submission figures are needed for HMRC's Self Employment Business API.
// - **Does:** deriveItsaQuarterlyUpdate and deriveItsaAnnualSubmission in mcp/lib/itsa-tools.js call the diya-gl package's se-derivations module. registerItsaTools registers both against an MCP server and session. Each answer is restricted to the field set sa103-mtd-mapping.json allows for that tax year, omitting fields the book cannot source.
// - **Run:** no command; see Does and Entry
// - **Entry:** `mcp/lib/itsa-tools.js:deriveItsaQuarterlyUpdate`; `mcp/lib/itsa-tools.js:deriveItsaAnnualSubmission`; `mcp/lib/itsa-tools.js:registerItsaTools`
// - **Files:** mcp/lib/itsa-tools.js, mcp/test/itsa-tools.test.js, mcp/test/fixtures/brickwork-pro-se-vat/book.toml
// - **Keywords:** itsa, self employment business api, quarterly update, annual submission, se-derivations, sa103, mtd it
// - **Related:** MCP-03
// @end-capability

// itsa-tools.js -- the ITSA derivations over the session's loaded book:
// derive_itsa_quarterly_update answers one period of HMRC's Self Employment
// Business API (a period's own figures in a tax year filed as dated period
// summaries, a running total from 6 April in a year filed as cumulative
// period summaries), and derive_itsa_annual_submission answers the year's
// allowances and adjustments. Both call the published diya-gl package's own
// derivations and add only the session's "no book loaded" check; the annual
// answer can also be written to a file for the annual submission page.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";

import {
  deriveForeignPropertyAnnual as deriveForeignPropertyAnnualFromBook,
  deriveForeignPropertyPeriod as deriveForeignPropertyPeriodFromBook,
  deriveItsaAnnualSubmission as deriveAnnualFromBook,
  deriveItsaQuarterlyUpdate as deriveQuarterlyFromBook,
  deriveUkPropertyAnnual as deriveUkPropertyAnnualFromBook,
  deriveUkPropertyPeriod as deriveUkPropertyPeriodFromBook,
} from "@diy-accounting-uk/diya-gl";
import { QUARTERLY_PERIOD_TYPES } from "@diy-accounting-uk/diya-gl/dist/app/lib/derivations/itsa.js";
import { z } from "zod";

import { accountNameAndId, sentenceWithNameAndId } from "../../app/services/accountNames.js";
import { propertyMarkRefusal } from "../../app/services/propertyMarks.js";
import { callSubmitApi, hmrcGrantFor, HMRC_ACCOUNTS, refuseLiveFilingFromSample, requireField } from "./submit-tools.js";
import { CHANGES_OUTSIDE, READS } from "./tool-annotations.js";

function requireLoaded(session) {
  if (!session.book || !session.lines) {
    throw new Error("No book is loaded. Call open_book first.");
  }
}

/**
 * derive_itsa_quarterly_update: one period of the Self Employment Business
 * API from the loaded book. In a tax year HMRC files as dated period
 * summaries the answer is that period's own figures; in a year filed as
 * cumulative period summaries (2025-26 on) it is the running total from the
 * year's first period through the one named. With no periodEndDate every
 * period is answered.
 * @param {Object} session
 * @param {{periodEndDate?: string, quarterlyPeriodType?: string, taxYear?: string}} params
 */
export async function deriveItsaQuarterlyUpdate(session, params = {}) {
  requireLoaded(session);
  return deriveQuarterlyFromBook(session.book, session.lines, params);
}

/**
 * derive_itsa_annual_submission: the year's allowances and adjustments from
 * the loaded book, restricted to the fields HMRC's schema accepts for that
 * tax year. With a path, the answer is also written there as JSON, the file
 * hmrc/itsa/annualSubmission.html's "Import from a book" control reads.
 * @param {Object} session
 * @param {{taxYear?: string, path?: string}} params
 */
export async function deriveItsaAnnualSubmission(session, { taxYear, path } = {}) {
  requireLoaded(session);
  const answer = await deriveAnnualFromBook(session.book, session.lines, { taxYear });
  if (path) {
    const resolved = resolvePath(path);
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(resolved, JSON.stringify(answer, null, 2) + "\n");
    answer.path = resolved;
  }
  return answer;
}

// The figures of the loaded book's property accounts, or what the person does when a trade account has their mark.
function fromPropertyAccounts(session, location, derive, params) {
  requireLoaded(session);
  try {
    const derived = derive(session.book, session.lines, params);
    return { ...derived, warnings: derived.warnings.map((warning) => sentenceWithNameAndId(session.book, warning)) };
  } catch (error) {
    const refusal = propertyMarkRefusal(error, session.book, location, accountNameAndId);
    if (!refusal) throw new Error(sentenceWithNameAndId(session.book, error.message), { cause: error });
    throw new Error(
      `${refusal} The chart tool lists the open book's accounts. Where the connector lists new_book, it starts one when it is given property.`,
      { cause: error },
    );
  }
}

/**
 * derive_uk_property_period: one period's rental income and expenses from the property accounts of the loaded book.
 * @param {Object} session
 * @param {{periodStartDate: string, periodEndDate: string, residentialFinancialCostsCarriedForward?: number}} params
 */
export async function deriveUkPropertyPeriod(session, params = {}) {
  return fromPropertyAccounts(session, "uk", deriveUkPropertyPeriodFromBook, params);
}

/**
 * derive_uk_property_annual: the year's adjustments and allowances from the property accounts of the loaded book.
 * @param {Object} session
 * @param {{taxYear: string}} params
 */
export async function deriveUkPropertyAnnual(session, params = {}) {
  return fromPropertyAccounts(session, "uk", deriveUkPropertyAnnualFromBook, params);
}

/**
 * derive_foreign_property_period: one period's income and expenses for each country or property abroad, from the
 * foreign property accounts of the loaded book.
 * @param {Object} session
 * @param {{periodStartDate: string, periodEndDate: string, oneTotalOfExpenses?: boolean,
 *   residentialFinancialCostsBroughtForward?: Object<string, number>}} params
 */
export async function deriveForeignPropertyPeriod(session, params = {}) {
  return fromPropertyAccounts(session, "foreign", deriveForeignPropertyPeriodFromBook, params);
}

/**
 * derive_foreign_property_annual: the year's allowances for each country or property abroad, from the foreign property
 * accounts of the loaded book.
 * @param {Object} session
 * @param {{taxYear: string}} params
 */
export async function deriveForeignPropertyAnnual(session, params = {}) {
  return fromPropertyAccounts(session, "foreign", deriveForeignPropertyAnnualFromBook, params);
}

const moneySection = z.record(z.string(), z.number());

/**
 * submit_itsa_quarterly_update: files one period of the Self Employment Business API over the
 * deployed route, with the session's HMRC grant for the itsa service. Sends only the sections
 * the caller gave; the route drops an empty one.
 * @param {Object} session
 * @param {{nino: string, businessId: string, taxYear: string, periodStartDate?: string, periodEndDate?: string,
 *   periodIncome?: Object, periodExpenses?: Object, periodDisallowableExpenses?: Object, hmrcAccount?: string,
 *   govTestScenario?: string, runFraudPreventionHeaderValidation?: boolean}} params
 */
export async function submitItsaQuarterlyUpdate(session, params = {}) {
  const nino = requireField("submit_itsa_quarterly_update", params, "nino");
  const businessId = requireField("submit_itsa_quarterly_update", params, "businessId");
  const taxYear = requireField("submit_itsa_quarterly_update", params, "taxYear");
  const { periodStartDate, periodEndDate, periodIncome, periodExpenses, periodDisallowableExpenses } = params;
  const { govTestScenario, runFraudPreventionHeaderValidation } = params;
  const { grantHeaders, hmrcAccount } = await hmrcGrantFor(session, "submit_itsa_quarterly_update", params.hmrcAccount);
  refuseLiveFilingFromSample(session, "submit_itsa_quarterly_update", hmrcAccount);

  return callSubmitApi(session, "/api/v1/hmrc/itsa/self-employment/period", {
    method: "POST",
    customAuthorizer: true,
    headers: { ...grantHeaders, ...(govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {}) },
    body: {
      nino,
      businessId,
      taxYear,
      ...(periodStartDate ? { periodStartDate } : {}),
      ...(periodEndDate ? { periodEndDate } : {}),
      ...(periodIncome ? { periodIncome } : {}),
      ...(periodExpenses ? { periodExpenses } : {}),
      ...(periodDisallowableExpenses ? { periodDisallowableExpenses } : {}),
      ...(runFraudPreventionHeaderValidation !== undefined ? { runFraudPreventionHeaderValidation } : {}),
    },
  });
}

/**
 * submit_itsa_annual_submission: files the year's allowances and adjustments over the deployed
 * Self Employment annual route, with the session's HMRC grant for the itsa service.
 * @param {Object} session
 * @param {{nino: string, businessId: string, taxYear: string, adjustments?: Object, allowances?: Object,
 *   nonFinancials?: Object, hmrcAccount?: string, govTestScenario?: string,
 *   runFraudPreventionHeaderValidation?: boolean}} params
 */
export async function submitItsaAnnualSubmission(session, params = {}) {
  const nino = requireField("submit_itsa_annual_submission", params, "nino");
  const businessId = requireField("submit_itsa_annual_submission", params, "businessId");
  const taxYear = requireField("submit_itsa_annual_submission", params, "taxYear");
  const { adjustments, allowances, nonFinancials, govTestScenario, runFraudPreventionHeaderValidation } = params;
  const { grantHeaders, hmrcAccount } = await hmrcGrantFor(session, "submit_itsa_annual_submission", params.hmrcAccount);
  refuseLiveFilingFromSample(session, "submit_itsa_annual_submission", hmrcAccount);

  return callSubmitApi(session, "/api/v1/hmrc/itsa/self-employment/annual", {
    method: "PUT",
    customAuthorizer: true,
    headers: { ...grantHeaders, ...(govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {}) },
    body: {
      nino,
      businessId,
      taxYear,
      ...(adjustments ? { adjustments } : {}),
      ...(allowances ? { allowances } : {}),
      ...(nonFinancials ? { nonFinancials } : {}),
      ...(runFraudPreventionHeaderValidation !== undefined ? { runFraudPreventionHeaderValidation } : {}),
    },
  });
}

/**
 * The ITSA tools keyed by MCP name, in the shape server.js's TOOLS table
 * uses; createServer registers them beside it.
 */
export const ITSA_TOOLS = {
  derive_itsa_quarterly_update: {
    title: "Derive an ITSA quarterly update",
    annotations: READS,
    description:
      "One period of HMRC's Self Employment Business API from the loaded self-employed book: the period's own figures " +
      "in a tax year filed as dated period summaries, a running total from 6 April in a year filed as cumulative period " +
      "summaries (2025-26 on). Picks the period by periodEndDate among the year's four (standard quarters by default); " +
      "with no periodEndDate answers every period that the book's dates cover in full, and notAnswered gives the reason for each " +
      "of the others. A field the book cannot source is omitted, never sent as zero.",
    inputSchema: {
      periodEndDate: z.string().optional().describe("The period's end date, YYYY-MM-DD, as HMRC's obligation names it"),
      quarterlyPeriodType: z.enum(QUARTERLY_PERIOD_TYPES).optional().describe("standard (6 April quarters, the default) or calendar"),
      taxYear: z.string().optional().describe("Override the tax year the book's dates imply, as 2025-26"),
    },
    handler: deriveItsaQuarterlyUpdate,
  },
  derive_itsa_annual_submission: {
    title: "Derive an ITSA annual submission",
    annotations: READS,
    description:
      "The year's allowances and adjustments for HMRC's Self Employment Business API annual submission from the loaded " +
      "self-employed book, restricted to the fields HMRC accepts for that tax year. With a path, also writes the answer " +
      "as the JSON file hmrc/itsa/annualSubmission.html imports.",
    inputSchema: {
      taxYear: z.string().optional().describe("Override the tax year the book's dates imply, as 2025-26"),
      path: z.string().optional().describe("Where to write the answer as JSON for the annual submission page's import"),
    },
    handler: deriveItsaAnnualSubmission,
  },
  derive_uk_property_period: {
    title: "Derive a UK property period",
    annotations: READS,
    description:
      "One period of HMRC's UK property income and expenses from the open DIYA-GL book's UK property accounts (the " +
      "chart tool lists them; a sole trader's book started with property has them): the period's own figures, both ends " +
      "inclusive; a cumulative year's running total is the same call with the period starting on 6 April. Answers the income, " +
      "with the rents of rent a room apart as income.rentARoom.rentsReceived; the expenses; heldToYearEnd, the expense lines " +
      "of a jointly let property that wait for the year's last update; oneTotal, whether the year's income is low enough to " +
      "send one total of expenses (offered); the slots the book did not fill; and the lines behind each figure. Refuses one " +
      "total of expenses beside any other expense but the residential finance costs. It does not change the book or file anything.",
    inputSchema: {
      periodStartDate: z.string().describe("The period's first day, YYYY-MM-DD"),
      periodEndDate: z.string().describe("The period's last day, YYYY-MM-DD"),
      residentialFinancialCostsCarriedForward: z
        .number()
        .nonnegative()
        .optional()
        .describe("Last year's unused residential finance costs in pounds, which the person gives; the book does not hold them"),
    },
    handler: deriveUkPropertyPeriod,
  },
  derive_uk_property_annual: {
    title: "Derive a UK property annual submission",
    annotations: READS,
    description:
      "The year's adjustments and allowances for HMRC's UK property annual submission from the open DIYA-GL book's UK " +
      "property accounts (the chart tool lists them; a sole trader's book started with property has them). The elections and the facts about " +
      "the landlord are left to the annual submission page and named in leftToPage. It does not change the book or file anything.",
    inputSchema: {
      taxYear: z.string().describe("The tax year, as 2025-26"),
    },
    handler: deriveUkPropertyAnnual,
  },
  derive_foreign_property_period: {
    title: "Derive a foreign property period",
    annotations: READS,
    description:
      "One period of HMRC's foreign property income and expenses from the open DIYA-GL book's foreign property accounts " +
      "(the chart tool lists them; a sole trader's book started with property has them): the period's own figures, " +
      "both ends inclusive; a running total is the same call with the period starting on 6 April. Answers an entry for each " +
      "country up to 2025-26, and for each property by its HMRC property ID from 2026-27; oneTotal, whether the " +
      "landlord can send one total of expenses (offered), at any income; the slots the book did not fill; what is left to the page; and the " +
      "lines behind each figure. Each line names its property, and the book lists each property with its country. A warning " +
      "names the expenses of a jointly let property that wait for the year's last update. It does not change the book or file anything.",
    inputSchema: {
      periodStartDate: z.string().describe("The period's first day, YYYY-MM-DD"),
      periodEndDate: z.string().describe("The period's last day, YYYY-MM-DD"),
      oneTotalOfExpenses: z
        .boolean()
        .optional()
        .describe("true to add each entry's expenses up to one total, at any foreign property income"),
      residentialFinancialCostsBroughtForward: z
        .record(z.string(), z.number().nonnegative())
        .optional()
        .describe(
          "Last year's unused residential finance costs in pounds, which the person gives: by country code (FRA) up to 2025-26, by HMRC property ID from 2026-27",
        ),
    },
    handler: deriveForeignPropertyPeriod,
  },
  derive_foreign_property_annual: {
    title: "Derive a foreign property annual submission",
    annotations: READS,
    description:
      "The year's allowances for HMRC's foreign property annual submission from the open DIYA-GL book's account for replacing " +
      "domestic items (the chart tool lists it; a sole trader's book started with foreign property has it), for each country up to 2025-26 and for each property " +
      "from 2026-27. The elections and the other figures that the book does not hold are left to the annual submission page and " +
      "named in leftToPage. It does not change the book or file anything.",
    inputSchema: {
      taxYear: z.string().describe("The tax year, as 2025-26"),
    },
    handler: deriveForeignPropertyAnnual,
  },
  submit_itsa_quarterly_update: {
    title: "Submit an ITSA quarterly update",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files one period of HMRC's Self Employment Business API (derive_itsa_quarterly_update's figures, once the user " +
      "has confirmed them) over the deployed API. In a tax year filed as cumulative period summaries (2025-26 on) the " +
      "figures are the running total from 6 April and the period dates are optional; in earlier years they are required. " +
      "Uses the session's HMRC authorisation for the itsa service: call request_hmrc_authorisation with services " +
      '["itsa"] first if this tool says none is held.',
    inputSchema: {
      nino: z.string().describe("The customer's National Insurance number"),
      businessId: z.string().describe("The self-employment business id HMRC holds, for example XAIS12345678901"),
      taxYear: z.string().describe("The tax year, as 2025-26"),
      periodStartDate: z.string().optional().describe("The period's start, YYYY-MM-DD"),
      periodEndDate: z.string().optional().describe("The period's end, YYYY-MM-DD"),
      periodIncome: moneySection.optional().describe("Income by field, as derive_itsa_quarterly_update answers it"),
      periodExpenses: moneySection.optional().describe("Expenses by field, as derive_itsa_quarterly_update answers it"),
      periodDisallowableExpenses: moneySection
        .optional()
        .describe("Disallowable expenses by field, as derive_itsa_quarterly_update answers it"),
      hmrcAccount: z
        .enum(HMRC_ACCOUNTS)
        .optional()
        .describe("Which HMRC environment to call; defaults to the session's HMRC authorisation's own"),
      govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
      runFraudPreventionHeaderValidation: z.boolean().optional(),
    },
    handler: submitItsaQuarterlyUpdate,
  },
  submit_itsa_annual_submission: {
    title: "Submit an ITSA annual submission",
    annotations: CHANGES_OUTSIDE,
    description:
      "Files the year's allowances and adjustments for HMRC's Self Employment Business API annual submission " +
      "(derive_itsa_annual_submission's figures, once the user has confirmed them) over the deployed API. Uses the " +
      'session\'s HMRC authorisation for the itsa service: call request_hmrc_authorisation with services ["itsa"] first if ' +
      "this tool says none is held.",
    inputSchema: {
      nino: z.string().describe("The customer's National Insurance number"),
      businessId: z.string().describe("The self-employment business id HMRC holds, for example XAIS12345678901"),
      taxYear: z.string().describe("The tax year, as 2025-26"),
      adjustments: moneySection.optional().describe("Adjustments by field, as derive_itsa_annual_submission answers them"),
      allowances: moneySection.optional().describe("Allowances by field, as derive_itsa_annual_submission answers them"),
      nonFinancials: z.record(z.string(), z.unknown()).optional().describe("The non-financial facts HMRC takes, when the year needs them"),
      hmrcAccount: z
        .enum(HMRC_ACCOUNTS)
        .optional()
        .describe("Which HMRC environment to call; defaults to the session's HMRC authorisation's own"),
      govTestScenario: z.string().optional().describe("HMRC sandbox test scenario"),
      runFraudPreventionHeaderValidation: z.boolean().optional(),
    },
    handler: submitItsaAnnualSubmission,
  },
};
