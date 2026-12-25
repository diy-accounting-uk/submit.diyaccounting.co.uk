// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// accounts-tools.js -- derive_micro_entity_accounts: the FRS 105
// balance-sheet lines the accounts filing takes. The derivation lives in
// app/services/microEntityAccounts.js, shared with the nightly company
// book pull; this file re-exports it for the MCP tool registration.
// derive_company_tax_return: the Company Tax Return figures from the loaded
// Company book, the file the web "Fill from your records" card reads.
// get_filed_accounts and new_book_from_companies_house: a company's filed
// accounts and the book of its next period, read through DIY Accounting
// Submit's Companies House routes and loaded as the session's book, with the
// link that opens the book in the DIYA-GL app.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";

import { z } from "zod";

import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { encodeBookFragment, FRAGMENT_KEY } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-link.js";
import { buildBookFromRegister } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-register-book.js";
import { stampV4 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v4.js";
import { packageVersion } from "@diy-accounting-uk/diya-gl/dist/app/lib/package-version.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { companyBookResults } from "../../app/services/companyBookResults.js";
import { ct600FiguresFromResults } from "../../app/services/ct600Figures.js";
import { businessOf, loadedBookSummary } from "./book-tools.js";
import { registerInput } from "./register-input.js";
import { bookSourceName, callSubmitApi, getConfirmationStatementData } from "./submit-tools.js";
import { READS_OUTSIDE } from "./tool-annotations.js";

export {
  BALANCE_SHEET_LINES,
  linesFromPublishedBalanceSheet,
  linesFromOpeningBalance,
  roundForFiling,
  profitAndLossFromPublishedAccount,
} from "../../app/services/microEntityAccountsFromResults.js";

export { deriveMicroEntityAccounts } from "../../app/services/microEntityAccounts.js";

export { deriveSmallCompanyAccounts } from "../../app/services/smallCompanyAccounts.js";

/**
 * derive_company_tax_return: the figures the Company Tax Return form takes, from the session's
 * loaded Company book, wrapped as the file the web card's Company Tax Return kind reads:
 * { kind: "ct600", sourceFileName, packageVersion, period, figures, workbookDifferences, sideUnclear }. The profit and loss account
 * is the book's published one; the balance sheet and the rest of the accounts stay with the form.
 * The answer names the business as entity. With a path, the file is also written there as JSON.
 * @param {Object} session
 * @param {{path?: string}} params
 */
export async function deriveCompanyTaxReturn(session, { path } = {}) {
  if (!session.book || !session.lines) throw new Error("No book is loaded. Call open_book first.");
  const { book, lines } = session;
  const { results, companyTax } = await companyBookResults(book, lines);
  // The form fills for the company it is open on, so the figures say whose book they come from.
  const companyNumber = book.entityInformation?.["diya-gl:companyNumber"];
  const companyName = businessOf(book);
  const figures = {
    ...ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax),
    ...(companyNumber ? { companyNumber } : {}),
    ...(companyName ? { companyName } : {}),
  };
  const file = {
    kind: "ct600",
    sourceFileName: bookSourceName(session),
    packageVersion: await packageVersion(),
    period: { periodStart: figures.periodStart, periodEnd: figures.periodEnd },
    figures,
    workbookDifferences: companyTax.workbookDifferences,
    sideUnclear: companyTax.sideUnclear,
  };
  const answer = { entity: businessOf(book), ...file };
  if (path) {
    const resolved = resolvePath(path);
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(resolved, JSON.stringify(file, null, 2) + "\n");
    answer.path = resolved;
  }
  return answer;
}

// The DIYA-GL app's site, which opens a book carried in its address. The hosted connector names
// its environment's site in DIYA_GL_BASE_URL; the local connector runs without it and links to the
// public site, as it does for the guide.
const DIYA_GL_SITE = "https://diya-gl.co.uk/";

export function diyaGlBaseUrl() {
  const value = process.env.DIYA_GL_BASE_URL || DIYA_GL_SITE;
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

/**
 * The DIYA-GL app address that opens a whole book: the book's book.toml and lines.jsonl text,
 * compressed into the address's fragment, which the browser keeps and no server receives.
 * @param {Object} book
 * @param {Object[]} lines
 * @returns {{bookLink: string, bookLinkLength: number, bookLinkWarning?: string}}
 */
export function diyaGlBookLink(book, lines) {
  const stamped = stampV4(book);
  const { fragment, length, warning } = encodeBookFragment({
    toml: canonicalBookToml(stamped),
    lines: canonicalLinesJsonl(lines, stamped),
  });
  return {
    bookLink: `${diyaGlBaseUrl()}/${productOf(book)}.html#${FRAGMENT_KEY}=${fragment}`,
    bookLinkLength: length,
    ...(warning ? { bookLinkWarning: warning } : {}),
  };
}

function companyNumberOf(toolName, value) {
  const number = String(value ?? "")
    .trim()
    .toUpperCase();
  if (!number) throw new Error(`${toolName} requires companyNumber`);
  return number;
}

const companyRoute = (companyNumber) => `/api/v1/companies-house/company/${encodeURIComponent(companyNumber)}`;

function loadIntoSession(session, book, lines) {
  session.book = book;
  session.lines = lines;
  session.product = productOf(book);
  session.sourcePath = null;
  session.cloud = null;
}

// One filed set's iXBRL document, read as the DIYA-GL book of the year it covers.
async function readFiledDocument(session, companyNumber, transactionId) {
  const filed = await callSubmitApi(session, `${companyRoute(companyNumber)}/filed-accounts/${encodeURIComponent(transactionId)}/document`);
  const read = await readBookSource(new TextEncoder().encode(filed.document), `${transactionId}.xhtml`, { products: PRODUCTS });
  return { filed, read };
}

/**
 * get_filed_accounts: the sets of accounts Companies House holds for a company, newest first; with
 * transactionId, that set's iXBRL document read as the DIYA-GL book of the year it covers and loaded
 * as the session's book.
 * @param {Object} session
 * @param {{companyNumber: string, transactionId?: string}} params
 */
export async function getFiledAccounts(session, { companyNumber, transactionId } = {}) {
  const number = companyNumberOf("get_filed_accounts", companyNumber);
  if (!transactionId) {
    const { filedAccounts, truncated } = await callSubmitApi(session, `${companyRoute(number)}/filed-accounts`);
    return { companyNumber: number, filedAccounts, truncated: Boolean(truncated) };
  }
  const { filed, read } = await readFiledDocument(session, number, transactionId);
  if (!read.book) throw new Error(`The iXBRL document of set ${transactionId} could not be read as a DIYA-GL book`);
  loadIntoSession(session, read.book, read.lines);
  return {
    companyNumber: number,
    transactionId,
    madeUpDate: filed.madeUpDate ?? null,
    filedOn: filed.filedOn ?? null,
    accountsType: filed.accountsType ?? null,
    amended: Boolean(filed.amended),
    balanceSheet: read.accounts?.balanceSheet?.currentYear ?? null,
    ...(await loadedBookSummary(session)),
    ...diyaGlBookLink(read.book, read.lines),
  };
}

// The newest filed set's accounts as the register book builder takes them, or why they were not read.
async function lastFiledAccounts(session, companyNumber, filedAccounts) {
  const newest = filedAccounts?.[0];
  if (!newest) return { lastAccounts: null, notRead: "none" };
  if (newest.paperFiled) return { lastAccounts: null, notRead: "paper" };
  if (newest.ixbrl !== true) return { lastAccounts: null, notRead: "no-ixbrl" };
  // A document that cannot be fetched or mapped leaves the book without opening balances, and says why.
  try {
    const { read } = await readFiledDocument(session, companyNumber, newest.transactionId);
    return read.accounts ? { lastAccounts: read.accounts, notRead: null } : { lastAccounts: null, notRead: "unreadable" };
  } catch (error) {
    return { lastAccounts: null, notRead: error.message };
  }
}

/**
 * new_book_from_companies_house: the DIYA-GL book of a company's next accounting period from its
 * profile, its officers and its newest filed accounts, read through DIY Accounting Submit's Companies
 * House routes and built by the diya-gl package's buildBookFromRegister; with codesEntryId, also the
 * statement of capital and the shareholders. Loads it as the session's book.
 * @param {Object} session
 * @param {{companyNumber: string, periodEnd?: string, codesEntryId?: string, madeUpDate?: string}} params
 */
export async function newBookFromCompaniesHouse(session, { companyNumber, periodEnd, codesEntryId, madeUpDate } = {}) {
  const number = companyNumberOf("new_book_from_companies_house", companyNumber);
  const route = companyRoute(number);
  const profile = await callSubmitApi(session, route);
  const { officers } = await callSubmitApi(session, `${route}/officers`);
  const { filedAccounts } = await callSubmitApi(session, `${route}/filed-accounts`);
  const filingData = codesEntryId
    ? await getConfirmationStatementData(session, {
        companyNumber: number,
        codesEntryId,
        madeUpDate: madeUpDate ?? new Date().toISOString().slice(0, 10),
      })
    : null;
  const { lastAccounts, notRead } = await lastFiledAccounts(session, number, filedAccounts);
  const input = {
    ...registerInput({ profile, officers }, filingData),
    ...(lastAccounts ? { lastAccounts } : {}),
    ...(periodEnd ? { periodEnd } : {}),
  };
  const { book, lines, differences } = await buildBookFromRegister(input);
  loadIntoSession(session, book, lines);
  return {
    companyNumber: number,
    companyName: profile.companyName ?? null,
    fromFiledAccounts: Boolean(lastAccounts),
    ...(lastAccounts ? {} : { filedAccountsNotRead: notRead }),
    withCapital: Boolean(input.capital),
    openingBalances: book.openingBalances ?? null,
    differences,
    ...(await loadedBookSummary(session)),
    ...diyaGlBookLink(book, lines),
  };
}

const companyNumberSchema = z.string().describe("The company number, 8 characters, such as 00006400 or SC123456");

// The hosted connector keeps no book between calls and has no save_book, so there each tool answers
// the link that opens the DIYA-GL book in the DIYA-GL app.
export const HOSTED_ACCOUNTS_OVERRIDES = {
  get_filed_accounts: {
    title: "Read a company's filed accounts",
    annotations: READS_OUTSIDE,
    description:
      "Lists the sets of accounts Companies House holds for a company, newest first: each set's transactionId, the " +
      "date it was made up to, when it was filed, its accounts type, whether it is amended accounts, whether it was " +
      "filed on paper and whether Companies House holds it as iXBRL. With transactionId, it reads that set's iXBRL " +
      "document as the DIYA-GL book of the year it covers and answers its period, the filed balance sheet and a link " +
      "that opens the DIYA-GL book in the DIYA-GL app. Use this when the person asks which accounts a company has " +
      "filed, or wants to work from a set already filed. It does not file anything with Companies House and does not " +
      "save a DIYA-GL book in the person's account.",
    inputSchema: {
      companyNumber: companyNumberSchema,
      transactionId: z.string().optional().describe("One set's transactionId from the list, to read its document as a DIYA-GL book"),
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
      "writes in the statement of capital and the shareholders by name. Answers its period, the opening balance sheet, the " +
      "differences between the register and the DIYA-GL book, and a link that opens it in the DIYA-GL app, where the " +
      "person saves it or downloads it as a spreadsheet package. Use this when the person starts a company's records " +
      "for its next year. It does not file anything and does not save the DIYA-GL book in the person's account.",
    inputSchema: {
      companyNumber: companyNumberSchema,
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
};
