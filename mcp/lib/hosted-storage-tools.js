// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-storage-tools.js -- who keeps a DIYA-GL book through the hosted connector, and the path that
// keeps none. A tool that saves a book asks the storage route for the caller's entitlement first and
// answers a caller without Resident Pro with the upsell, saving nothing. The VAT return and the two
// accounts tools also take the person's records in the call and work them out in memory, so a
// person without Resident Pro can still file: nothing is saved and the conversation opens no book.

import { z } from "zod";

import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";

import { flatRateWorkbookOf, withFlatRateScheme } from "../../app/services/vatFlatRate.js";
import { baseUrl } from "./book-tools.js";
import { publicBaseUrl } from "./handoff-tools.js";
import { TOOLS } from "./server.js";

// The hosted tools that save a DIYA-GL book in the account, or leave something kept beside one.
export const KEEPS_A_BOOK_TOOL_NAMES = [
  "new_book",
  "roll_forward",
  "undo_book_change",
  "import_statement",
  "upload_book_link",
  "new_book_from_register",
  "new_book_from_companies_house",
  "book_inbox_address",
  "attach_document",
  "pull_source",
  "add_bank_lines",
];

// A Lambda answers no request over 6 MB, so records over this go to the website's drop instead.
export const ATTACHED_RECORDS_MAX_CHARACTERS = 6 * 1024 * 1024;

/**
 * The caller's storage entitlement from the storage route (GET /api/v1/books?only=entitlement), which
 * answers it without listing the books: the retention a save would get and, when that is not
 * resident, the route's own refusal.
 * @param {Object} session
 * @param {{clientId?: string}} params
 * @returns {Promise<{retention: string, refusal: {code: string, message: string, subscribeUrl: string}|null}>}
 */
export async function storageEntitlement(session, { clientId } = {}) {
  const query = new URLSearchParams({ only: "entitlement", ...(clientId ? { clientId } : {}) });
  const response = await fetch(`${baseUrl()}/api/v1/books?${query}`, {
    headers: { Authorization: `Bearer ${await session.credentials.accessToken()}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.message || `Reading the account's storage failed with HTTP ${response.status}`);
  return { retention: body.entitlement?.retention, refusal: body.entitlement?.refusal ?? null };
}

/**
 * Throws the upsell when the caller cannot keep a book: the route's refusal, its subscriptions page
 * in full, and the path that keeps nothing.
 * @param {Object} session
 * @param {{clientId?: string}} params
 */
export async function requireResidentPro(session, { clientId } = {}) {
  const { retention, refusal } = await storageEntitlement(session, { clientId });
  if (retention === "resident") return;
  if (!refusal) throw new Error(`The storage route answered retention ${retention} with no refusal`);
  const error = new Error(
    `${refusal.message} Subscribe at ${publicBaseUrl()}${refusal.subscribeUrl}. Nothing was saved. ` +
      "To file without keeping a book, attach the records to derive_vat_return, prepare_vat_return, " +
      "prepare_micro_entity_accounts or prepare_small_company_accounts.",
  );
  error.code = refusal.code;
  throw error;
}

/**
 * The overrides of the tools that keep a book, each refusing a caller without Resident Pro before
 * its own handler runs. A tool that takes clientId keeps the book in the set it names; any other
 * keeps it in the set of the book open in the conversation, a practice client's book included.
 * @param {Object} overrides - the hosted overrides, keyed by tool name
 * @param {string[]} names - the tools among them that keep a book
 * @returns {Object} the same overrides with those handlers guarded
 */
export function guardKeepingABook(overrides, names) {
  return Object.fromEntries(
    Object.entries(overrides).map(([name, tool]) => {
      if (!names.includes(name)) return [name, tool];
      return [
        name,
        {
          ...tool,
          handler: async (session, params = {}) => {
            const clientId = "clientId" in (tool.inputSchema ?? {}) ? params.clientId : (session.cloud?.clientId ?? undefined);
            await requireResidentPro(session, { clientId });
            return tool.handler(session, params);
          },
        },
      ];
    }),
  );
}

export const ATTACHED_RECORDS_INPUT = {
  bookToml: z.string().optional().describe("The records' book.toml, as text; give it with linesJsonl"),
  linesJsonl: z.string().optional().describe("The records' lines.jsonl, as text; give it with bookToml"),
  base64: z.string().optional().describe("The records as a file in base64: a DIYA-GL book zip, a package zip or a spreadsheet workbook"),
  fileName: z.string().optional().describe("The file's name, such as accounts.xlsx; it helps tell the format"),
};

function attachedRecordsGiven(params) {
  return Boolean(params.bookToml || params.linesJsonl || params.base64);
}

function refuseOverTheLimit(params) {
  const characters = [params.bookToml, params.linesJsonl, params.base64].reduce((sum, text) => sum + (text?.length ?? 0), 0);
  if (characters <= ATTACHED_RECORDS_MAX_CHARACTERS) return;
  throw new Error(
    "These records are over 6 MB, more than one call can carry. Drop the file on the VAT return page " +
      `(${publicBaseUrl()}/hmrc/vat/submitVat.html) or the accounts page ` +
      `(${publicBaseUrl()}/companies-house/fileMicroEntityAccounts.html) instead.`,
  );
}

// The fields that hold the records given in the call; every other field a handler sets (an HMRC
// grant) belongs to the conversation.
const IN_MEMORY_BOOK_FIELDS = ["book", "lines", "product", "cloud", "sourcePath"];

/**
 * The book and lines of records given in the call, read in memory.
 * @param {{bookToml?: string, linesJsonl?: string, base64?: string, fileName?: string}} params
 * @returns {Promise<{book: Object, lines: Object[]}>}
 */
export async function readAttachedRecords(params) {
  refuseOverTheLimit(params);
  if (params.base64) {
    const bytes = new Uint8Array(Buffer.from(params.base64, "base64"));
    const read = await readBookSource(bytes, params.fileName || "records.zip", { products: PRODUCTS });
    const usesFlatRate = await flatRateWorkbookOf(bytes);
    return { book: usesFlatRate ? withFlatRateScheme(read.book) : read.book, lines: read.lines };
  }
  if (!params.bookToml || !params.linesJsonl) throw new Error("Attach the records as bookToml with linesJsonl, or as base64.");
  return parseDiyaGlData(params.bookToml, params.linesJsonl);
}

/**
 * A handler that works on the records given in the call when there are any, on a copy of the
 * session that holds them, so the conversation's own session gains no open book; on the open book
 * otherwise.
 * @param {Function} handler - (session, params) => answer
 * @returns {Function}
 */
export function withAttachedRecords(handler) {
  return async (session, params = {}) => {
    const { bookToml, linesJsonl, base64, fileName, ...rest } = params;
    if (!attachedRecordsGiven(params)) return handler(session, rest);
    const { book, lines } = await readAttachedRecords({ bookToml, linesJsonl, base64, fileName });
    const inMemory = { ...session, book, lines, cloud: null, sourcePath: fileName || undefined };
    try {
      return await handler(inMemory, rest);
    } finally {
      for (const [field, value] of Object.entries(inMemory)) {
        if (!IN_MEMORY_BOOK_FIELDS.includes(field)) session[field] = value;
      }
    }
  };
}

const ATTACHED_RECORDS_SENTENCE =
  " The records can come in the call instead of the open book (bookToml with linesJsonl, or base64 of a DIYA-GL " +
  "book zip, a package zip or a workbook): they are worked out in memory and nothing is saved.";

function withRecordsInTheCall(name) {
  const tool = TOOLS[name];
  return {
    ...tool,
    description: tool.description + ATTACHED_RECORDS_SENTENCE,
    inputSchema: { ...tool.inputSchema, ...ATTACHED_RECORDS_INPUT },
    handler: withAttachedRecords(tool.handler),
  };
}

// The four tools that file from records, each taking the records in the call too.
export const ATTACHED_RECORDS_TOOL_NAMES = [
  "derive_vat_return",
  "prepare_vat_return",
  "prepare_micro_entity_accounts",
  "prepare_small_company_accounts",
];

export const HOSTED_ATTACHED_RECORDS_OVERRIDES = Object.fromEntries(
  ATTACHED_RECORDS_TOOL_NAMES.map((name) => [name, withRecordsInTheCall(name)]),
);
