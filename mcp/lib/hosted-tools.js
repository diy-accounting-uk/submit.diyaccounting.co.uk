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
import { ACCOUNTS_FILING_SENTENCE, COMPANY_TAX_RETURN_FILING_SENTENCE, VAT_FILING_SENTENCE } from "./handoff-tools.js";
import { HOSTED_WRITE_OVERRIDES, LINE_EDIT_TOOL_NAMES } from "./hosted-write-tools.js";
import { HOSTED_REGISTER_BOOK_OVERRIDES } from "./hosted-register-book.js";
import { HOSTED_SOURCE_OVERRIDES, HOSTED_SOURCE_TOOL_NAMES } from "./hosted-source-tools.js";
import { HOSTED_DOCUMENT_OVERRIDES, HOSTED_DOCUMENT_TOOL_NAMES } from "./hosted-document-tools.js";
import { HOSTED_BANK_LINES_OVERRIDES, HOSTED_BANK_LINES_TOOL_NAMES } from "./hosted-bank-lines-tools.js";
import { HOSTED_TUTORIAL_OVERRIDES, HOSTED_TUTORIAL_TOOL_NAMES } from "./hosted-tutorial-tools.js";
import { callSubmitApi } from "./submit-tools.js";
import { guardKeepingABook, HOSTED_ATTACHED_RECORDS_OVERRIDES, KEEPS_A_BOOK_TOOL_NAMES } from "./hosted-storage-tools.js";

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

// When an assistant reaches for the reports, the month-end check, imports, documents, connected sources, the
// history, the packs, the partners register and the accounts Companies House holds, kept as one paragraph so each
// new tool's sentence joins it here.
const RECORDS_GUIDANCE =
  "When the person asks how the business is doing, who owes them or what they owe, use ledger's reports before " +
  "reading lines one by one. Before a month or a VAT quarter closes, call month_end_status; when it names a " +
  "difference, reconciliation sets the book's bank balance against the statement. Each bank statement or file read " +
  "into the book is kept in its import log, with how many rows were new and whether the balances agree. A bank line " +
  "the book expects after the last statement is provisional and reaches no figure; say so when a figure leaves it " +
  "out. Invoices, receipts and statements are kept beside the book in documents/ and listed on their lines. " +
  "A connected Stripe or PayPal account is read with pull_source, and each pull is logged as an " +
  "import. Every change to the book is in its history with who made it, when and why: history answers what " +
  "changed, and the person can download the book's saved versions from the Submit records page to keep on their " +
  "computer. pack builds the packs a business hands to others, such as the records behind a VAT return. When a " +
  "partnership's or LLP's partners or profit shares change, set_partners records them. ledger's aged report answers " +
  "who is late paying, project what a grant or R&D project cost, cashFlow how long the cash will last, keyFigures a " +
  "company's margin and debtor and creditor days, and budget whether it is on budget. When a company has filed " +
  "accounts before, get_filed_accounts reads what Companies House holds and new_book_from_companies_house starts " +
  "next year's DIYA-GL book from them. find_help with source book-format finds the section that explains each, and " +
  "book_format gives their fields. ";

// What an assistant connected to prod's tool set needs to know beyond each tool's description: what
// the connector cannot do, how a return gets filed, and what to show from a derived return.
const PROD_HOSTED_INSTRUCTIONS =
  "A book is one DIYA-GL file: one business's sales, purchases and bank lines for a year. " +
  'Say "your DIYA-GL book" or "your records" to the person, never "your books". ' +
  "This connector keeps and reads the person's records and works out figures: it opens a DIYA-GL book and derives " +
  "from it a VAT return, a company's micro-entity or small company accounts and a Company Tax Return; it prepares the " +
  "links that open the VAT return, accounts and Company Tax Return forms with the figures filled in; it looks up a " +
  "company's filing deadlines on the Companies House register; and it reads stored VAT receipts and accounts filings. " +
  "Keeping a DIYA-GL book in the account comes with Resident Pro: without it, a tool that would save a book answers with " +
  "the subscriptions page and saves nothing. To file without keeping a book, attach the records to derive_vat_return, " +
  "prepare_vat_return, prepare_micro_entity_accounts or prepare_small_company_accounts (bookToml with linesJsonl, or a " +
  "DIYA-GL book zip, a package zip or a workbook as base64): they are worked out in memory and nothing is saved. " +
  "No tool files a return or accounts, or pays HMRC or anyone else. When asked to pay, say that this connector cannot " +
  "do it. To file a VAT return, call prepare_vat_return, give the person its link and " +
  `tell them: "${VAT_FILING_SENTENCE}" After derive_vat_return, show the nine boxes and the largest lines behind ` +
  "boxes 1 and 4. When list_books answers no DIYA-GL book, say that no DIYA-GL book is saved in the account and give " +
  "the link https://submit.diyaccounting.co.uk/mcp.html#what-you-need. " +
  "report gives the book's profit and loss account, balance sheet, tax and VAT figures, each with the label the " +
  "spreadsheet prints. trial_balance gives a company's trial balance for the year, a month, a VAT quarter or a date " +
  "range. Both take asAt for the book as it stood on a past day, with its provisional lines marked. checks gives every book check with its verdict and the lines that fail it. lines reads the book's lines, " +
  "filtered and grouped, to answer who the best customer is or what was spent on something. chart gives the chart of " +
  "accounts and where each account lands in the accounts. book gives the book's period, business, tax settings and " +
  "registers. ledger gives one ledger report: an account's nominal ledger with its running balance, a day book (the " +
  "bank day book is the cash book), a customer's or supplier's statement, every customer's or supplier's statement, " +
  "the top customers or suppliers, spend by account, aged debtors or creditors in buckets of days past due, what " +
  "each project in the book's register cost for a grant or an R&D claim, the cash flow by month with the cash runway, " +
  "a company's key figures (gross margin, overheads, debtor and creditor days), or a company's budget or forecast " +
  "against what was posted. directors_loan gives a company's directors' loan account " +
  "statement with its s455 charge, bed and breakfasting and beneficial loan flags. dividend_reserves sets each " +
  "dividend against the distributable reserves on the day it was declared. month_end_status says whether the book is " +
  "ready to close a month, bank account by bank account, and what is in the way. pack builds a pack the business " +
  "hands on: compliance (each VAT and CT600 box traced to its entries and documents), accountant (the year-end " +
  "handover), lender, insurer or dueDiligence. add_sale_line, add_purchase_line, add_bank_line and add_payroll_line record a line; add_journal_entry " +
  "records a journal entry, and one marked as an accrual or a prepayment reverses on the day after the period end; " +
  "change_line and change_payroll_line correct one; remove_line removes one with a reason; reverse_entry reverses one with a reason " +
  "and keeps it; set_statement_balance records a bank statement's balance; import_statement reads a bank statement " +
  "file (CSV, OFX, QIF, MT940, camt.053 or Excel) into the book as proposed lines when its balances agree, logging " +
  "each import; add_bank_lines adds the lines of a statement read from a screenshot or a page, as plain fields with " +
  "its opening and closing balances, only when the balances agree and no line is already in the book; set_dividend, set_members and set_charges set a company's " +
  "dividend and registers; set_partners sets a partnership's or LLP's partners and profit shares. Each saves the book as its next version; say what changed, and use undo_book_change when " +
  "the person says a change was wrong. new_book starts an empty " +
  "DIYA-GL book for a new business. roll_forward starts next year's DIYA-GL book from the open one. " +
  "new_book_from_register starts a company's next DIYA-GL book from the Companies House register and its last filed " +
  "accounts. get_filed_accounts lists the sets of accounts Companies House holds for a company, newest first, with " +
  "the figures of one set. new_book_from_companies_house starts a company's next DIYA-GL book from the figures of its " +
  "last accounts filed at Companies House and gives the link that opens it. upload_book_link gives the link where " +
  "the person uploads a spreadsheet or package zip as a DIYA-GL book. " +
  "download_book_link gives the link that downloads the open book as a spreadsheet or a file. When the person asks " +
  "to open, see or show a DIYA-GL book, call open_book_link and give them its openUrl, which opens the book in the " +
  "DIYA-GL app for fifteen minutes; open_book loads a book for this conversation's tools and answers the same openUrl, " +
  "which you give the person first. connect_source checks the Stripe or " +
  "PayPal account the person connected on the Submit settings page, or gives the link where they connect it; never ask " +
  "for a key in the chat. pull_source reads its records for a period into the open DIYA-GL book. " +
  RECORDS_GUIDANCE +
  "book_inbox_address gives the open book's own email address, where forwarded bills and receipts land beside the " +
  "book; attach_document attaches one of them, or a document given as base64, to a line. look_up_rule answers a tax " +
  "rule, rate or deadline with its gov.uk source; quote the source and send the person to HMRC or Companies House for " +
  "a ruling. find_help finds the Submit guide, the MCP page or the knowledge base article that answers a question; " +
  "give its link. book_format describes the DIYA-GL book's files and fields, or the CT600 box map. " +
  "When the person wants to learn or practise bookkeeping, start a tutorial with start_tutorial, read its steps with " +
  "tutorial_step and check each step with check_tutorial_step. A tutorial's sample DIYA-GL book holds a made-up " +
  "business's records and files nothing live. Without Resident Pro, start_tutorial saves nothing and answers the " +
  "records as bookToml and linesJsonl, which are attached to the next call. " +
  "prepare_micro_entity_accounts and prepare_small_company_accounts give the link to the accounts form with the " +
  `figures filled in; tell the person: "${ACCOUNTS_FILING_SENTENCE}" prepare_company_tax_return gives the link to the ` +
  `Company Tax Return form with the figures filled in; tell the person: "${COMPANY_TAX_RETURN_FILING_SENTENCE}"`;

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
 * @returns {Promise<{url: string, openUrl: string, expiresAt: string, version: number, product: string, instruction: string}>}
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
    handler: (session, { name } = {}) => {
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
  ...HOSTED_REGISTER_BOOK_OVERRIDES,
  ...HOSTED_ACCOUNTS_OVERRIDES,
  ...HOSTED_SOURCE_OVERRIDES,
  ...HOSTED_DOCUMENT_OVERRIDES,
  ...HOSTED_BANK_LINES_OVERRIDES,
  ...HOSTED_TUTORIAL_OVERRIDES,
  ...HOSTED_ATTACHED_RECORDS_OVERRIDES,
};

// A tool that keeps a book refuses a caller without Resident Pro before it runs.
export const HOSTED_OVERRIDES = guardKeepingABook(HOSTED_TOOL_DEFINITIONS, [...LINE_EDIT_TOOL_NAMES, ...KEEPS_A_BOOK_TOOL_NAMES]);
