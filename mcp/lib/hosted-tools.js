// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-tools.js -- the tools the hosted MCP endpoint registers, and the four
// that change shape there: open_book reads the DIY Accounting Submit account only,
// derive_itsa_annual_submission and derive_company_tax_return answer without
// writing a file, and run_for_clients cannot run the book tools. The tools
// left out are the sign-in pair (the connector owns sign-in) and the filesystem
// tools. The DIYA-GL book's write tools (hosted-write-tools.js) save each change
// to the person's account, because the hosted server keeps no book between calls.
// The practice tools (invite_client, client_authorisation_status, run_for_clients)
// read the session's HMRC grant and take no token argument.

import { z } from "zod";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";

import { deriveCompanyTaxReturn, HOSTED_ACCOUNTS_OVERRIDES } from "./accounts-tools.js";
import { openBook } from "./book-tools.js";
import { deriveItsaAnnualSubmission } from "./itsa-tools.js";
import { CHANGES_OUTSIDE, READS } from "./tool-annotations.js";
import { runForClients, RUN_FOR_CLIENTS_TOOLS } from "./batch-tools.js";
import { HOSTED_WRITE_OVERRIDES, LINE_EDIT_TOOL_NAMES } from "./hosted-write-tools.js";
import { HOSTED_REGISTER_BOOK_OVERRIDES } from "./hosted-register-book.js";
import { HOSTED_SOURCE_OVERRIDES, HOSTED_SOURCE_TOOL_NAMES } from "./hosted-source-tools.js";
import { HOSTED_PROPERTY_OVERRIDES, HOSTED_PROPERTY_TOOL_NAMES, withPropertyTools } from "./hosted-property-tools.js";
import { HOSTED_DOCUMENT_OVERRIDES, HOSTED_DOCUMENT_TOOL_NAMES } from "./hosted-document-tools.js";
import { HOSTED_BANK_LINES_OVERRIDES, HOSTED_BANK_LINES_TOOL_NAMES } from "./hosted-bank-lines-tools.js";
import { HOSTED_TUTORIAL_OVERRIDES, HOSTED_TUTORIAL_TOOL_NAMES } from "./hosted-tutorial-tools.js";
import { callSubmitApi } from "./submit-tools.js";
import { prepareVatFilingLink } from "./hosted-filing-link.js";
import {
  guardKeepingABook,
  HOSTED_ATTACHED_RECORDS_OVERRIDES,
  KEEPS_A_BOOK_TOOL_NAMES,
  withAttachedRecords,
} from "./hosted-storage-tools.js";

// The book tools read and write the server's filesystem, which a hosted caller never reaches.
const HOSTED_RUN_FOR_CLIENTS_TOOLS = RUN_FOR_CLIENTS_TOOLS.filter((tool) => tool !== "open_book" && tool !== "save_book");

export const HOSTED_TOOL_NAMES = [
  "list_books",
  "open_book",
  "derive_vat_return",
  "prepare_vat_return",
  "prepare_vat_payment",
  "derive_micro_entity_accounts",
  "derive_small_company_accounts",
  "derive_itsa_quarterly_update",
  "derive_itsa_annual_submission",
  "submit_itsa_quarterly_update",
  "submit_itsa_annual_submission",
  "derive_uk_property_period",
  "derive_uk_property_annual",
  "derive_foreign_property_period",
  "derive_foreign_property_annual",
  ...HOSTED_PROPERTY_TOOL_NAMES,
  "derive_company_tax_return",
  "company_filing_deadlines",
  "request_hmrc_authorisation",
  "list_vat_obligations",
  "list_vat_liabilities",
  "list_vat_payments",
  "list_vat_penalties",
  "get_vat_return",
  "submit_vat_return",
  "get_vat_receipt",
  "list_vat_receipts",
  "list_accounts_receipts",
  "get_filed_accounts",
  "new_book_from_companies_house",
  "render_micro_entity_accounts_sandbox",
  "render_small_company_accounts_sandbox",
  "request_companies_house_codes",
  "submit_micro_entity_accounts_sandbox",
  "submit_small_company_accounts_sandbox",
  "poll_submission",
  "get_confirmation_statement_data_sandbox",
  "render_confirmation_statement_sandbox",
  "submit_confirmation_statement_sandbox",
  "list_clients",
  "add_client",
  "move_book_to_client",
  "invite_client",
  "client_authorisation_status",
  "run_for_clients",
  "report",
  "trial_balance",
  "checks",
  "lines",
  "chart",
  "book",
  "ledger",
  "directors_loan",
  "dividend_reserves",
  "month_end_status",
  "pack",
  "look_up_rule",
  "mtd_start_date",
  "prepare_micro_entity_accounts",
  "prepare_small_company_accounts",
  "prepare_company_tax_return",
  ...LINE_EDIT_TOOL_NAMES,
  "new_book",
  "roll_forward",
  "undo_book_change",
  "import_statement",
  "upload_book_link",
  "download_book_link",
  "open_book_link",
  "new_book_from_register",
  "find_help",
  "book_format",
  ...HOSTED_SOURCE_TOOL_NAMES,
  ...HOSTED_DOCUMENT_TOOL_NAMES,
  ...HOSTED_BANK_LINES_TOOL_NAMES,
  ...HOSTED_TUTORIAL_TOOL_NAMES,
];

// Prod offers the DIYA-GL book tools (reading a book, changing it with an undo, starting new ones), the
// VAT, accounts and Company Tax Return derivations, the links that open the VAT, accounts and CT600 forms
// with the figures filled in, the rules and rates with their sources, the site's help, a company's filing
// deadlines from the public register, the stored receipts, the Stripe and PayPal records the person connects on the
// settings page, the documents a book receives at its inbound address, and the tutorials over the sample DIYA-GL
// books, whose made-up records file nothing live. No hosted tool on prod files or reaches
// HMRC, because an AI client cannot give the fraud prevention headers a call needs. The HMRC tools, the
// sandbox filing tools and the practice tools register in every other environment.
const PROD_HOSTED_TOOL_NAMES = [
  "list_books",
  "open_book",
  "derive_vat_return",
  "prepare_vat_return",
  "get_vat_receipt",
  "list_vat_receipts",
  "company_filing_deadlines",
  "derive_micro_entity_accounts",
  "derive_small_company_accounts",
  "derive_company_tax_return",
  "list_accounts_receipts",
  "report",
  "trial_balance",
  "checks",
  "lines",
  "chart",
  "book",
  "ledger",
  "directors_loan",
  "dividend_reserves",
  "month_end_status",
  "pack",
  "look_up_rule",
  "mtd_start_date",
  "prepare_micro_entity_accounts",
  "prepare_small_company_accounts",
  "prepare_company_tax_return",
  ...LINE_EDIT_TOOL_NAMES,
  "new_book",
  "roll_forward",
  "undo_book_change",
  "import_statement",
  "upload_book_link",
  "download_book_link",
  "open_book_link",
  "new_book_from_register",
  "get_filed_accounts",
  "new_book_from_companies_house",
  "find_help",
  "book_format",
  ...HOSTED_SOURCE_TOOL_NAMES,
  ...HOSTED_DOCUMENT_TOOL_NAMES,
  ...HOSTED_BANK_LINES_TOOL_NAMES,
  ...HOSTED_TUTORIAL_TOOL_NAMES,
];

// The tools a caller may use with no sign-in: each reads public facts and no account. The security
// schemes below and the endpoint's gate both read this list.
export const ANONYMOUS_TOOL_NAMES = ["company_filing_deadlines", "mtd_start_date"];

// The scopes the sign-in asks for, which the 401 challenge names too.
export const OAUTH_SCOPES = ["openid", "email", "profile"];

/**
 * How a hosted tool may be called: by anyone or with a sign-in, or with a sign-in alone.
 * @param {string} name
 * @returns {Array<{type: string, scopes?: string[]}>}
 */
export function securitySchemesOf(name) {
  const signedIn = { type: "oauth2", scopes: OAUTH_SCOPES };
  return ANONYMOUS_TOOL_NAMES.includes(name) ? [{ type: "noauth" }, signedIn] : [signedIn];
}

// The demo user that directory reviewers sign in as belongs to this Cognito group. Its token sees
// the prod tool set in every environment, so a reviewer on ci sees what a reviewer on prod sees.
export const REVIEWER_GROUP = "mcp-reviewer";

/**
 * The tool names the hosted endpoint registers in an environment, for a caller in these groups.
 * @param {string|undefined} environmentName
 * @param {string[]} [groups] - the token's `cognito:groups`
 * @returns {string[]}
 */
export function hostedToolNames(environmentName, groups = []) {
  const prod = (environmentName || "").toLowerCase() === "prod";
  return prod || groups.includes(REVIEWER_GROUP) ? PROD_HOSTED_TOOL_NAMES : HOSTED_TOOL_NAMES;
}

// What an assistant connected to prod's tool set needs to know that no tool's own description says:
// what a book is, who files, and what to say after a figure, a link or a change. Directories review
// this text whole, and some assistants cut a long one short, so a tool's own use stays in its description.
const PROD_HOSTED_INSTRUCTIONS =
  "A book is one DIYA-GL file: one business's sales, purchases and bank lines for a year. " +
  'Call it "your DIYA-GL book" or "your records". ' +
  "This connector keeps and reads the person's records, works out figures from them, and answers links to the forms on " +
  "submit.diyaccounting.co.uk with the figures filled in and to the VAT return on diya-gl.co.uk. company_filing_deadlines and mtd_start_date need no sign-in; " +
  "every other tool does. No tool files a return or accounts, or pays HMRC or anyone " +
  "else: the person checks the figures and files in their browser, so after a link to file, say that nothing has been " +
  "filed. After derive_vat_return, show the nine boxes and the largest lines behind boxes 1 and 4. Records attached to a " +
  "tool that takes them are worked out and not saved; a saved DIYA-GL book needs Resident Pro. When list_books answers " +
  "no DIYA-GL book, say that no DIYA-GL book is saved in the account and give the link " +
  "https://submit.diyaccounting.co.uk/mcp.html#what-you-need. After a change to a book, say what changed; " +
  "undo_book_change takes it back. Give the gov.uk source with a rule from look_up_rule.";

/**
 * The server instructions the hosted endpoint sends in an environment, for a caller in these groups:
 * prod's tool set carries them, the wider tool set carries none.
 * @param {string|undefined} environmentName
 * @param {string[]} [groups] - the token's `cognito:groups`
 * @returns {string|undefined}
 */
export function hostedInstructions(environmentName, groups = []) {
  return hostedToolNames(environmentName, groups) === PROD_HOSTED_TOOL_NAMES ? PROD_HOSTED_INSTRUCTIONS : undefined;
}

/**
 * A link that opens one saved version of a DIYA-GL book in the DIYA-GL app: Submit seals the book's place in a
 * token that expires, and the app fetches the book from the link on the Submit host.
 * @returns {Promise<{url: string, openUrl: string, expiresAt: string, version: number, etag: string, product: string, instruction: string}>}
 */
export async function openBookLink(session, { bookId, version, clientId } = {}) {
  if (clientId && !bookId) throw new Error("open_book_link takes clientId only with bookId, the client's book to link");
  const target = bookId ? { bookId, clientId: clientId ?? null } : session.cloud;
  if (!target) throw new Error("open_book_link requires bookId, or a DIYA-GL book opened with open_book");
  const versionPath = version === undefined ? "latest" : String(version);
  const query = target.clientId ? `?${new URLSearchParams({ clientId: target.clientId })}` : "";
  const answer = await callSubmitApi(
    session,
    `/api/v1/books/${encodeURIComponent(target.bookId)}/versions/${encodeURIComponent(versionPath)}/link${query}`,
    { method: "POST" },
  );
  return {
    url: answer.url,
    openUrl: answer.openUrl,
    expiresAt: answer.expiresAt,
    version: answer.version,
    etag: answer.etag,
    product: answer.product,
    instruction: "Open openUrl: the DIYA-GL app loads this version of the DIYA-GL book. The link stops working at expiresAt.",
  };
}

const HOSTED_TOOL_DEFINITIONS = {
  month_end_status: {
    title: "Month-end status of a DIYA-GL book",
    annotations: READS,
    description:
      "Says whether the open DIYA-GL book is ready to close a month, bank account by bank account, and what is in the " +
      "way: statement-missing (no statement imported or balance recorded reaches the month's last day), " +
      "reconciliation-difference (at the latest statement balance on or before the month's end, the book with its open " +
      "items differs from it), provisional-stale (provisional lines dated on or before the statement's last day, which " +
      "its lines should have replaced) and provisional-refresh (the provisional lines after the statement differ from what " +
      "the book's history now expects). Each account also says whether that month's reconciliation is signed off, and " +
      "ready is true when nothing is in the way. Use this when the person asks whether they can close a month, which " +
      "statement is missing or why the bank does not agree. It does not change the book.",
    inputSchema: {
      month: z.string().optional().describe("The month, YYYY-MM; by default the month before today"),
      today: z.string().optional().describe("The day the check runs, YYYY-MM-DD; by default today"),
    },
    handler: (session, { month, today } = {}) => {
      if (!session.book || !session.lines) throw new Error("No book is loaded. Call open_book first.");
      return DIYA_GL_TOOLS.month_end_status.handler({ book: session.book, lines: session.lines }, { month, today });
    },
  },
  pack: {
    title: "Build a pack from a DIYA-GL book",
    annotations: READS,
    description:
      "Builds one pack the business hands to someone from the open DIYA-GL book's figures, ledger, history and documents, " +
      "chosen by name. compliance: each VAT return box traced to the entries and accounts behind it and their documents, " +
      "set against the return as filed, and each Company Tax Return box with the working sheet behind it. accountant: " +
      "the year-end handover, each item found in the book or named as missing. lender: the accounts, the management " +
      "profit and loss, who owes the business, cash flow and the tax overviews. insurer: turnover, wage roll and asset " +
      "values. dueDiligence: for a buyer or investor, the accounts, filings, history, checks, documents, directors' loan " +
      "and dividends. Use this when the person asks what HMRC would want behind a return, what their accountant needs " +
      "at the year end, or what a bank, an insurer or a buyer will ask for. It does not change the book or send the pack " +
      "to anyone.",
    inputSchema: {
      name: z.enum(["accountant", "compliance", "lender", "insurer", "dueDiligence"]).describe("The pack"),
    },
    handler: async (session, { name } = {}) => {
      if (!session.book || !session.lines) throw new Error("No book is loaded. Call open_book first.");
      return DIYA_GL_TOOLS.pack.handler({ book: session.book, lines: session.lines }, { name });
    },
  },
  open_book_link: {
    title: "Get a link that opens a DIYA-GL book in the DIYA-GL app",
    annotations: READS,
    description:
      "Returns a link that opens a DIYA-GL book saved in the person's DIY Accounting Submit account in the DIYA-GL app " +
      "(openUrl), and the short-lived link on DIY Accounting Submit the app reads it from (url), with the time both stop " +
      "working (expiresAt, fifteen minutes on). With no bookId it links the DIYA-GL book open in this conversation; with " +
      "no version, the latest version. Use this when the person asks to open, see or show a DIYA-GL book, every time, or to work " +
      "on their records in the DIYA-GL app, and give them openUrl. It does not change the book or file anything.",
    inputSchema: {
      bookId: z.string().optional().describe("The saved book's id, which list_books gives; the open book when left out"),
      version: z.number().int().positive().optional().describe("The version to open; the latest when left out"),
      clientId: z.string().optional().describe("A practice client's id, to link that client's book instead of the practice's own"),
    },
    handler: openBookLink,
  },
  open_book: {
    title: "Open a DIYA-GL book",
    annotations: READS,
    description:
      "Opens a DIYA-GL book saved in the person's DIY Accounting Submit account by its bookId, which list_books gives " +
      "(a practice client's own DIYA-GL book with clientId). Answers openUrl, the link that opens the book in the " +
      "DIYA-GL app for fifteen minutes, then the product, the business, the period covered, the line count and the " +
      "book's checks, and replaces any DIYA-GL book already open in this conversation. Give the person openUrl first. " +
      "Use this when this conversation's tools need the book, before working out figures or preparing a return, or " +
      "when the person asks to open it. It does not change the book, file anything or contact HMRC.",
    inputSchema: {
      bookId: z.string().describe("The cloud book's id"),
      clientId: z.string().optional().describe("A practice client's id, to open that client's book instead of the practice's own"),
    },
    handler: async (session, { bookId, clientId } = {}) => {
      if (!bookId) throw new Error("open_book requires bookId");
      const summary = await openBook(session, { cloud: true, bookId, clientId });
      const link = await openBookLink(session, { bookId, clientId });
      return {
        openUrl: link.openUrl,
        expiresAt: link.expiresAt,
        instruction:
          "Give the person openUrl first: it opens this DIYA-GL book in the DIYA-GL app and stops working at expiresAt. " +
          "The book is also open for this conversation's tools.",
        ...summary,
      };
    },
  },
  derive_itsa_annual_submission: {
    title: "Derive an ITSA annual submission",
    annotations: READS,
    description:
      "The year's allowances and adjustments for HMRC's Self Employment Business API annual submission from the loaded " +
      "self-employed DIYA-GL book, restricted to the fields HMRC accepts for that tax year.",
    inputSchema: {
      taxYear: z.string().optional().describe("Override the tax year the book's dates imply, as 2025-26"),
    },
    handler: (session, { taxYear } = {}) => deriveItsaAnnualSubmission(session, { taxYear }),
  },
  run_for_clients: {
    title: "Run a tool for every client",
    annotations: CHANGES_OUTSIDE,
    description:
      "Runs one client-scoped tool once per client in the practice's own list (list_clients), passing each client's " +
      "clientId in turn. Returns one row per client -- {clientId, displayName, ok, result or error} -- plus a summary " +
      `count; one client's failure never stops the rest. tool is one of ${HOSTED_RUN_FOR_CLIENTS_TOOLS.join(", ")}. ` +
      "For submit_micro_entity_accounts_sandbox or submit_small_company_accounts_sandbox, put in args a codesEntryId that request_companies_house_codes answered " +
      "for these clients' clientIds; each client's call takes its own codes from it.",
    inputSchema: {
      tool: z.enum(HOSTED_RUN_FOR_CLIENTS_TOOLS).describe("The client-scoped tool to run for every client"),
      args: z
        .record(z.string(), z.any())
        .optional()
        .describe("That tool's other arguments; clientId is added per client and overrides any given here"),
    },
    handler: async (session, { tool, args } = {}) => {
      if (!HOSTED_RUN_FOR_CLIENTS_TOOLS.includes(tool)) {
        throw new Error(`run_for_clients does not support tool "${tool}" here; must be one of ${HOSTED_RUN_FOR_CLIENTS_TOOLS.join(", ")}`);
      }
      return runForClients(session, { tool, args });
    },
  },
  derive_company_tax_return: {
    title: "Derive a Company Tax Return",
    annotations: READS,
    description:
      "Works out the figures a Company Tax Return (CT600) takes, from the open DIYA-GL book of a company: the accounting " +
      "period, the computation figures, the profit and loss account, and the book's own trading profit and Corporation " +
      "Tax as a check. Use this when the person asks what their Corporation Tax will be, for their CT600 figures, or how " +
      "their taxable profit is worked out. It refuses a book that is not a company's, makes a trading loss or carries net " +
      "non-trading loan relationship debits, and it does not file the return or contact HMRC.",
    inputSchema: {},
    handler: (session) => deriveCompanyTaxReturn(session, {}),
  },
  ...HOSTED_WRITE_OVERRIDES,
  set_properties: HOSTED_PROPERTY_OVERRIDES.set_properties,
  ...HOSTED_REGISTER_BOOK_OVERRIDES,
  ...HOSTED_ACCOUNTS_OVERRIDES,
  ...HOSTED_SOURCE_OVERRIDES,
  ...HOSTED_DOCUMENT_OVERRIDES,
  ...HOSTED_BANK_LINES_OVERRIDES,
  ...HOSTED_TUTORIAL_OVERRIDES,
  ...HOSTED_ATTACHED_RECORDS_OVERRIDES,
  prepare_vat_return: {
    ...HOSTED_ATTACHED_RECORDS_OVERRIDES.prepare_vat_return,
    description:
      "Works out the VAT return for the quarter ending on periodEnd from the open DIYA-GL book, as derive_vat_return " +
      "does, and answers the link to give the person. For a DIYA-GL book saved in the account the link opens the return " +
      "on diya-gl.co.uk, with the lines behind each box and a button on to the VAT form; it stops working at expiresAt, " +
      "fifteen minutes on. For records given in the call it opens the VAT form with the figures; the VAT return card, " +
      "where one shows, opens the records on diya-gl.co.uk. For days that the book does not hold (notCovered) it asks " +
      "the person and gives no link until they answer: never answer for them. Say what instruction says, and name " +
      "each line in leftOut. Use this when the person asks to file, submit or send their VAT return or MTD " +
      "VAT. It files nothing and does not contact HMRC: the person checks and files in their browser. The records can " +
      "come in the call (bookToml with linesJsonl, or base64 of a DIYA-GL zip, a package zip or a workbook): " +
      "nothing is saved in the account.",
    handler: withAttachedRecords(prepareVatFilingLink((session) => openBookLink(session))),
  },
};

// A tool that keeps a book refuses a caller without Resident Pro before it runs.
const KEEPS_A_BOOK = [...LINE_EDIT_TOOL_NAMES, ...KEEPS_A_BOOK_TOOL_NAMES, ...HOSTED_PROPERTY_TOOL_NAMES];
export const HOSTED_OVERRIDES = guardKeepingABook(HOSTED_TOOL_DEFINITIONS, KEEPS_A_BOOK);
const GUARDED_PROPERTY_OVERRIDES = guardKeepingABook(HOSTED_PROPERTY_OVERRIDES, KEEPS_A_BOOK);

/**
 * The hosted tools as a connector that lists these names offers them.
 * @param {string[]} toolNames
 * @returns {Object}
 */
export const hostedOverrides = (toolNames) => withPropertyTools(toolNames, HOSTED_OVERRIDES, GUARDED_PROPERTY_OVERRIDES);
