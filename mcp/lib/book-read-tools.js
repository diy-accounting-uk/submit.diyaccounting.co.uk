// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// book-read-tools.js -- diya-gl's read tools over the session's open DIYA-GL book: the report, the
// trial balance, the book checks, the ledger lines, the chart of accounts, the book's profile, the
// ledger reports, the directors' loan account and the dividends against the reserves.
// Each calls the published @diy-accounting-uk/diya-gl tool's own handler with the session's book and
// lines; no engine code lives here. The titles and descriptions use Submit's customer wording.

import { z } from "zod";

import { checksWithEntries, LINE_GROUPINGS } from "@diy-accounting-uk/diya-gl/dist/app/lib/book-queries.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";

import { bookAnalysis, complianceFields } from "./book-tools.js";
import { READS } from "./tool-annotations.js";

// The open book alone, never a book or lines passed in a call: diya-gl's handlers take either.
function openBookOnly(session) {
  if (!session.book || !session.lines) throw new Error("No book is loaded. Call open_book first.");
  return { book: session.book, lines: session.lines };
}

function diyaGlRead(name) {
  return (session, params = {}) => DIYA_GL_TOOLS[name].handler(openBookOnly(session), params);
}

function undeclaredAccounts(book, ids) {
  const declared = new Set(Object.values(book.accounts ?? {}).flatMap(Object.keys));
  return [...new Set(ids.filter((id) => typeof id === "string"))].filter((id) => !declared.has(id));
}

function noAccountError(ids) {
  const named = ids.map((id) => `"${id}"`).join(", ");
  return new Error(
    `The open DIYA-GL book has no account ${named}. An account's id is a name such as current-account: call the chart tool, which ` +
      "lists the book's accounts, and give the id it answers.",
  );
}

/**
 * Refuses an account id that the open book does not declare, and names the tool that lists the ids. The engine answers nil
 * for such an id in a question, and takes it on a new sale or purchase.
 * @param {object} book
 * @param {string[]} ids
 */
export function requireDeclaredAccounts(book, ids) {
  const undeclared = undeclaredAccounts(book, ids);
  if (undeclared.length > 0) throw noAccountError(undeclared);
}

// The trial balance and a nominal ledger also have accounts that the engine works out and no chart declares, such as the
// Corporation Tax charge, so an id is unknown to them only when the answer does not hold it either.
async function trialBalance(session, params = {}) {
  const answer = await diyaGlRead("trial_balance")(session, params);
  const unknown = undeclaredAccounts(session.book, [params.account]).filter((id) => !answer.accounts.some(({ account }) => account === id));
  if (unknown.length > 0) throw noAccountError(unknown);
  return answer;
}

async function bookLines(session, params = {}) {
  requireDeclaredAccounts(openBookOnly(session).book, [params.accountMainID].flat());
  return diyaGlRead("lines")(session, params);
}

async function ledgerReport(session, params = {}) {
  requireDeclaredAccounts(openBookOnly(session).book, [params.bankAccountID]);
  const answer = await diyaGlRead("ledger")(session, params);
  if (params.report === "nominal" && answer.name === null) requireDeclaredAccounts(session.book, [params.account]);
  return answer;
}

const oneOrMany = (description) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe(description);

/**
 * The read tools keyed by MCP name, in the shape server.js's TOOLS table uses; createServer
 * registers them beside it.
 */
export const BOOK_READ_TOOLS = {
  report: {
    title: "Report a DIYA-GL book's figures",
    annotations: READS,
    description:
      "Works out the figures of the open DIYA-GL book (one business's sales, purchases and bank lines for a year): " +
      "the profit and loss account, the balance sheet, the tax and VAT figures and the compliance checks, each figure " +
      "with the label the spreadsheet prints for it, and the book checks. Use this when the person asks what their " +
      "profit, turnover, tax bill or VAT due is, which lines make up a figure (entryNumbers), or what the figures were " +
      "on a past day (asAt). It does not change the " +
      "book, file anything or contact HMRC.",
    inputSchema: {
      entryNumbers: z
        .union([z.boolean(), z.array(z.string())])
        .optional()
        .describe(
          "true gives every figure the entryNumbers of the lines behind it; a list of figure keys (for example " +
            "section/profit-loss-account/sales-turnover) gives them to those figures only",
        ),
      asAt: z
        .string()
        .optional()
        .describe(
          "A day, YYYY-MM-DD: the book as it stood that day, with only the lines dated on or before it and the provisional " +
            "lines among them (bank lines expected after the last statement) counted and marked",
        ),
    },
    handler: diyaGlRead("report"),
  },
  trial_balance: {
    title: "Trial balance of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers the trial balance of the open DIYA-GL book of a company: every account's balance in the debit or the credit " +
      "column and the two totals, over the year, one month, one VAT quarter or a date range, with the year-end postings " +
      "of the registers. Name an account to also get the lines and postings behind its balance. Use this when the " +
      "person asks whether their trial balance balances, what an account's balance is, what moved in a month, or what " +
      "the balances were on a past day (asAt). " +
      "Company DIYA-GL books only. It does not change the book or contact HMRC.",
    inputSchema: {
      period: z
        .enum(["year", "month", "vatQuarter", "custom"])
        .optional()
        .describe("year (the default), month, vatQuarter, or custom with from and to"),
      month: z.string().optional().describe("YYYY-MM of the month, or of the VAT quarter's last month; needed for month and vatQuarter"),
      from: z.string().optional().describe("First day, YYYY-MM-DD inclusive, for a custom range"),
      to: z.string().optional().describe("Last day, YYYY-MM-DD inclusive, for a custom range"),
      account: z
        .string()
        .optional()
        .describe("An account id (for example trade-debtors; the chart tool lists them); adds that account's postings"),
      asAt: z
        .string()
        .optional()
        .describe(
          "A day, YYYY-MM-DD: the book as it stood that day, with only the lines dated on or before it and the provisional " +
            "lines among them (bank lines expected after the last statement) counted and marked",
        ),
    },
    handler: trialBalance,
  },
  checks: {
    title: "Check a DIYA-GL book",
    annotations: READS,
    description:
      "Answers every book check and warning over the open DIYA-GL book, each with its verdict (pass, warn or fail), what it " +
      "means and the entryNumbers of the lines that fail it, with the pass, warn and fail counts; the engine's compliance " +
      "checks with their counts and the ones that do not pass; and the total of both, as the DIYA-GL app counts them. For a " +
      "book the engine cannot work out, complianceUnavailable says why, and there is no total. Use this when the " +
      "person asks whether anything is wrong with their records, which entries fall outside the year, which sales " +
      "have no invoice number, whether there are duplicates, or how near they are to the VAT threshold. It does not " +
      "change the book or contact HMRC.",
    inputSchema: {},
    handler: async (session) => {
      const { book, lines } = openBookOnly(session);
      const analysis = await bookAnalysis(book, lines);
      return { ...checksWithEntries(analysis.bookChecks), ...complianceFields(analysis) };
    },
  },
  lines: {
    title: "Read a DIYA-GL book's lines",
    annotations: READS,
    description:
      "Reads the lines of the open DIYA-GL book (every sale, purchase, bank movement, payslip and journal entry, with " +
      "its entryNumber, journal, account, date, amount, customer, supplier or payee, description, reference and VAT " +
      "fields), filtered and optionally grouped with a count and a total in pence. Filters combine: journal, account, " +
      "dates, text and reference. Use this when the person asks who their best customer is, which suppliers cost most, " +
      "what they spent on something in a month, or for their largest sales or purchases. It does not change the book.",
    inputSchema: {
      journal: oneOrMany("The journals to keep: sales, purchases, bank, payroll or journal"),
      accountMainID: oneOrMany("The account ids to keep, for example rent-and-rates (the chart tool lists them)"),
      from: z.string().optional().describe("The earliest date kept, YYYY-MM-DD inclusive"),
      to: z.string().optional().describe("The latest date kept, YYYY-MM-DD inclusive"),
      text: z.string().optional().describe("Text found in the customer, supplier or payee, or the description, ignoring case"),
      documentReference: z.string().optional().describe("Text found in the reference, ignoring case"),
      groupBy: z.enum(LINE_GROUPINGS).optional().describe("detailComment (customer or supplier), accountMainID or month (YYYY-MM)"),
      top: z.number().int().min(1).optional().describe("Keep at most this many groups, or without groupBy the largest lines"),
    },
    handler: bookLines,
  },
  chart: {
    title: "Chart of accounts of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers the chart of accounts of the open DIYA-GL book: each account's id, name, group, class and normal side, for a " +
      "company the accounts line it feeds, the spreadsheet column it lands in, how many lines post to it with their " +
      "total in pence, and the report rows it reaches. Use this when the person asks which account to use for " +
      "something, where a cost shows in their accounts, or which accounts have no activity. It does not change the book.",
    inputSchema: {},
    handler: diyaGlRead("chart"),
  },
  book: {
    title: "Profile of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers the profile of the open DIYA-GL book: the product, the accounting period, the business (name, trade, address, " +
      "VAT registration, cash or accruals basis), the tax settings, the bank accounts, the journals with their line " +
      "counts and dates, and the registers it carries (directors, employees, debtors, creditors, fixed assets, " +
      "dividends, members, opening balances, stock), and how long the law asks the business to keep it: the keep-until " +
      "date, and each record kind with its own date and source. Use this when the person asks what period their " +
      "records cover, whether they are VAT registered, who their directors or employees are, or how long to keep " +
      "their records before deleting the book. It does not change the book.",
    inputSchema: {},
    handler: diyaGlRead("book"),
  },
  ledger: {
    title: "Ledger reports of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers one ledger report of the open DIYA-GL book, chosen by report. nominal: an account's ledger with a running " +
      "balance (a company's book). dayBook: one journal's lines with totals. statement: one customer's or supplier's items " +
      "with a running balance; statements: all of them. top: the customers or suppliers with the most invoiced. spend: " +
      "purchases by account. aged: debtors or creditors at a day by days past due. project: what each project in the " +
      "book's register cost (purchases, staff time, income). cashFlow: bank receipts, payments and balance by month with " +
      "the cash runway. keyFigures (a company's book): gross margin, overheads, debtor and creditor days. budget (a " +
      "company's book): the budget or forecast against what was posted. Each answer lists in apart the lines it leaves " +
      "out. Use this when the person asks what a customer owes, their best customers, where money goes, who is late " +
      "paying, what a project cost, how long their cash will last or whether they are on budget. It does not change the " +
      "book.",
    inputSchema: {
      report: z
        .enum(["nominal", "dayBook", "statement", "statements", "top", "spend", "aged", "project", "cashFlow", "keyFigures", "budget"])
        .describe("Which report to run"),
      account: z.string().optional().describe("nominal: an account id (for example trade-debtors; the chart tool lists them)"),
      journal: z.enum(["sales", "purchases", "bank", "journal"]).optional().describe("dayBook: which journal"),
      bankAccountID: z
        .string()
        .optional()
        .describe(
          "dayBook of the bank journal and cashFlow: one bank account id (for example current-account); every bank account by default",
        ),
      side: z.enum(["customer", "supplier"]).optional().describe("statement, statements, top and aged: customers or suppliers"),
      projectID: z.string().optional().describe("project: one project from the book's register; every project when left out"),
      asOf: z.string().optional().describe("aged: the day to age the balances at, YYYY-MM-DD; the book's period end when left out"),
      counterparty: z.string().optional().describe("statement: the customer's or supplier's name as the lines carry it"),
      top: z.number().int().min(1).optional().describe("top and spend: at most this many rows"),
      months: z.number().int().min(1).optional().describe("cashFlow: the last months the runway's average is taken over, 3 by default"),
      kind: z.enum(["budget", "forecast"]).optional().describe("budget: the rows to read, budget by default"),
      from: z.string().optional().describe("First day, YYYY-MM-DD inclusive"),
      to: z.string().optional().describe("Last day, YYYY-MM-DD inclusive"),
    },
    handler: ledgerReport,
  },
  directors_loan: {
    title: "Directors' loan account of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers the directors' loan account statement of the open DIYA-GL book of a company: the balance " +
      "brought forward, every posting with the balance after it (negative when the account is overdrawn), the balance " +
      "carried forward, and the tax it exposes. s455: the loans made in the " +
      "year still owed at the year end, the CTA 2010 s455 charge at the rate for the day each was made, the day by which " +
      "repaying them stops the charge and the day the tax is due. bedAndBreakfast: repayments of £5,000 or more followed " +
      "within 30 days by new loans of £5,000 or more (s464C). beneficialLoan: for each tax year, the largest balance the " +
      "directors owed, whether it passed £10,000 (ITEPA 2003 s180), and the benefit at the official rate with its Class 1A " +
      "National Insurance. Use this when the person asks how much a director owes the company, whether the company will " +
      "pay s455 tax, by when a director must repay, or whether the loan is a taxable benefit. Company DIYA-GL books only. " +
      "It does not change the book.",
    inputSchema: {},
    handler: diyaGlRead("directors_loan"),
  },
  dividend_reserves: {
    title: "Dividends against the reserves of a DIYA-GL book",
    annotations: READS,
    description:
      "Answers each dividend in the open DIYA-GL book's dividends register set against the distributable reserves on the " +
      "day it was declared (CA 2006 s830, worked as interim accounts would show them): the retained profit brought " +
      "forward, the profit of the year to that day, the corporation tax on it, the dividends already declared, what is " +
      "available, and whether the dividend is within it, with any shortfall. Use this when the person asks whether the " +
      "company can afford a dividend, whether a dividend was lawful when declared, or what reserves it came from. Company " +
      "DIYA-GL books only. It does not change the book or contact HMRC.",
    inputSchema: {},
    handler: diyaGlRead("dividend_reserves"),
  },
};
