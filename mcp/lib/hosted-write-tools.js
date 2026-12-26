// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-write-tools.js -- the tools that change a DIYA-GL book on the hosted connector. The hosted
// server keeps no book between calls (it reopens the session's cloud book from its stored bookId and
// etag on every call), so each write saves the book to the person's DIY Accounting Submit account
// before it answers, as the next version of the book, and only then takes the result into the
// session. undo_book_change saves a kept earlier version as the next one. upload_book_link and
// download_book_link change nothing: they answer the link to the page where the person uploads or
// downloads a file. Each line edit is a tool of its own with a typed input, built from the line
// format's own schema; every book change comes from the published diya-gl tools' own handlers.

import { readFileSync } from "node:fs";

import { z } from "zod";

import { settleLineSide } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-edits.js";
import { recordChange } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-history.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { TOOLS as DIYA_GL_TOOLS, runEdit } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { PRODUCTS, productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { BANK_STATEMENT_PRESETS, importStatement, xlsxStatementRows } from "@diy-accounting-uk/diya-gl/dist/app/lib/statement-import.js";

import { reportOfBook } from "../../app/services/bookReport.js";
import { declaresFlatRateScheme, withFlatRateScheme } from "../../app/services/vatFlatRate.js";
import { requireDeclaredAccounts } from "./book-read-tools.js";
import { assetAnswersOf, BOUGHT_ASSET_INPUTS, boughtAssetOf, withAsset, withRegisterInStep } from "./hosted-bought-asset.js";
import { listBookMetadata, loadedBookSummary, newCloudBookId, putCloudZip, readCloudVersion, saveBook } from "./book-tools.js";
import { publicBaseUrl } from "./handoff-tools.js";
import { ADDS_OUTSIDE, CHANGES_OUTSIDE, CHANGES_OUTSIDE_UNDOABLE, READS, REMOVES_OUTSIDE } from "./tool-annotations.js";

// The line format's own schema: each field's type, its allowed values and what it holds.
export const LINE_SCHEMA = JSON.parse(
  readFileSync(
    new URL(
      import.meta
        .resolve("@diy-accounting-uk/diya-gl/dist/web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json"),
    ),
    "utf8",
  ),
);

export const DOWNLOAD_FORMATS = ["xlsx", "zip", "diya-gl-zip", "json"];

// Who makes a change that the connector records itself, and the route, as the book's history names them.
export const CONNECTOR_AUTHOR = "DIY Accounting Submit MCP";
export const CONNECTOR_VIA = "hosted-mcp";

export const STALE_BOOK_MESSAGE =
  "The DIYA-GL book changed in your account since it was opened. Open it again with open_book and make the change again.";

export function requireCloudBook(session) {
  if (!session.book || !session.lines || !session.cloud) {
    throw new Error("No saved DIYA-GL book is open. Call list_books, then open_book with its bookId.");
  }
  return session.cloud;
}

// The words a person reads for a save the storage route refused.
function saveRefusal(error) {
  if (error.status === 412) return new Error(STALE_BOOK_MESSAGE);
  if (error.code === "book-limit-reached") {
    return new Error(
      `The account already holds 20 DIYA-GL books. Open one from ${publicBaseUrl()}/accounting/ and delete it there, then try again.`,
    );
  }
  if (error.status === 413 || error.code === "book-too-large") {
    return new Error("The DIYA-GL book would be larger than the 2 MB an account stores for one book, so it was not saved.");
  }
  return error;
}

// A copy of the session holding another book, so a save that fails leaves the session as it was.
export function candidateSession(session, book, lines) {
  return { ...session, book, lines, product: productOf(book), sourcePath: null };
}

export function adopt(session, candidate) {
  session.book = candidate.book;
  session.lines = candidate.lines;
  session.product = candidate.product;
  session.sourcePath = null;
  session.cloud = candidate.cloud;
}

export async function saveCandidate(candidate, params) {
  try {
    return await saveBook(candidate, { cloud: true, ...params });
  } catch (error) {
    throw saveRefusal(error);
  }
}

export async function summaryOf(session, version) {
  return { bookId: session.cloud.bookId, version, ...(await loadedBookSummary(session)) };
}

// Every figure whose value differs between two reports, with the change where both are numbers.
function movedFigures(before, after) {
  const beforeValues = new Map(before.values.map((entry) => [entry.key, entry.value]));
  const afterValues = new Map(after.values.map((entry) => [entry.key, entry.value]));
  const moved = [];
  for (const key of new Set([...beforeValues.keys(), ...afterValues.keys()])) {
    const from = beforeValues.get(key) ?? null;
    const to = afterValues.get(key) ?? null;
    if (from === to) continue;
    const delta =
      Number.isFinite(Number(from)) && Number.isFinite(Number(to)) && from !== null && to !== null
        ? Number((Number(to) - Number(from)).toFixed(6))
        : null;
    moved.push({ key, before: from, after: to, delta });
  }
  return moved.sort((a, b) => a.key.localeCompare(b.key));
}

function versionList(metadata) {
  return (metadata.versions ?? []).map(({ version, createdAt, change }) => ({
    version,
    createdAt,
    tool: change?.tool ?? null,
    editCount: change?.editCount ?? null,
  }));
}

const ACCOUNT_FIELDS = new Set(["accountMainID", "newAccountMainID", "diya-gl:bankAccountID", "newBankAccountID"]);

// Every account id that the edits' parameters name, on a line of an entry too.
function accountsNamedIn(value) {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, inner]) => (ACCOUNT_FIELDS.has(key) ? [inner] : accountsNamedIn(inner)));
}

// Runs named edits in order on a book and its lines, each recorded in the book's history under the tool's name. An asset is
// an entry for the fixed asset register, which goes on before the line that names it.
function editsRun(start, edits, tool, asset) {
  const by = { by: CONNECTOR_AUTHOR, via: CONNECTOR_VIA, tool };
  const registered = asset
    ? recordChange({ before: start, after: { book: withAsset(start.book, asset), lines: start.lines }, op: "registerFixedAsset", ...by })
    : start;
  const { book, lines } = edits.reduce(
    (held, { edit, params }) => withRegisterInStep(held, runEdit(edit, held.book, held.lines, params, by)),
    registered,
  );
  return { book, lines, movedFigures: movedFigures(reportOfBook(start.book, start.lines), reportOfBook(book, lines)) };
}

// Applies named edits through the published library's runEdit, saves the result as the book's next
// version under the tool's name, and answers the summary, the version and the figures that moved. further, when
// given, takes the edited book and lines before the save, and refuses them or answers a further change of them, with the
// figures that moved when the change moves any. asset is editsRun's own.
export async function applyEdits(session, tool, edits, further, asset) {
  const { bookId, clientId } = requireCloudBook(session);
  requireDeclaredAccounts(session.book, accountsNamedIn(edits));
  const start = { book: session.book, lines: session.lines };
  const edited = edits.length > 0 ? editsRun(start, edits, tool, asset) : { ...start, movedFigures: [] };
  const changed = further ? further(edited) : edited;
  const { book, lines } = changed;
  const candidate = candidateSession(session, book, lines);
  const saved = await saveCandidate(candidate, { bookId, clientId, change: { tool, editCount: Math.max(edits.length, 1) } });
  adopt(session, candidate);
  return {
    ...(await summaryOf(session, saved.version)),
    previousVersion: saved.version - 1,
    movedFigures: changed.movedFigures ?? edited.movedFigures,
  };
}

// The words for the two fields that take an account. The format's own words point at the book's file, which an assistant
// does not see.
const ACCOUNT_FIELD_WORDS = {
  "accountMainID": "The id of the account that the line posts to, as the chart tool lists it",
  "diya-gl:bankAccountID":
    "The id of the book's bank account that the line belongs to, such as current-account (the chart tool lists them)",
};

// A field of the line format as a typed input, described in the format's own words.
function lineField(name) {
  const property = LINE_SCHEMA.properties[name];
  if (!property) throw new Error(`The DIYA-GL line format has no field ${name}`);
  let field;
  if (Array.isArray(property.enum)) field = z.enum(property.enum);
  else if (property.type === "string") field = z.string();
  else if (property.type === "number") field = z.number();
  else if (property.type === "integer") field = z.number().int();
  else throw new Error(`The DIYA-GL line field ${name} has a type this connector does not offer: ${property.type}`);
  return field.describe(ACCOUNT_FIELD_WORDS[name] ?? property.description);
}

// The line format names its own fields with a "diya-gl:" prefix. A tool's input property key must
// match ^[a-zA-Z0-9_.-]{1,64}$ for the Anthropic API to accept the tool, so the tools take each such
// field by its name without the prefix, and the line is built with the format's own names.
const FORMAT_PREFIX = "diya-gl:";

/** The input property key of a field of the line format. */
export function inputKeyOf(name) {
  return name.startsWith(FORMAT_PREFIX) ? name.slice(FORMAT_PREFIX.length) : name;
}

const FIELD_OF_INPUT_KEY = new Map(Object.keys(LINE_SCHEMA.properties).map((name) => [inputKeyOf(name), name]));

/** A tool's input as a line of the format: each input key back to the field it stands for. */
export function lineOfInput(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [FIELD_OF_INPUT_KEY.get(key) ?? key, value]));
}

const PAYROLL_FIELDS = [
  "diya-gl:employeeID",
  "diya-gl:grossPay",
  "diya-gl:incomeTax",
  "diya-gl:employeeNI",
  "diya-gl:employerNI",
  "diya-gl:netPay",
];

/**
 * The typed input of a tool that adds a line to one journal: every field of the line format except
 * the journal, which the tool sets, and the fields the tool leaves out; the required ones required.
 * Each property is keyed by inputKeyOf its field.
 * @param {{required: string[], leaveOut: string[]}} fields - named as the line format names them
 */
export function lineInputSchema({ required, leaveOut }) {
  const shape = {};
  for (const name of Object.keys(LINE_SCHEMA.properties)) {
    if (name === "sourceJournalID" || leaveOut.includes(name)) continue;
    shape[inputKeyOf(name)] = required.includes(name) ? lineField(name) : lineField(name).optional();
  }
  return shape;
}

const LINE_REQUIRED = LINE_SCHEMA.required.filter((name) => name !== "sourceJournalID");

const ENTRY_NUMBER = /^TXN-(\d+)$/;

/** The entry number after the highest TXN- number the lines use, as wide as the widest of them and at least four digits. */
export function nextEntryNumber(lines = []) {
  let highest = 0;
  let width = 4;
  for (const line of lines) {
    const match = ENTRY_NUMBER.exec(String(line.entryNumber ?? ""));
    if (!match) continue;
    highest = Math.max(highest, Number(match[1]));
    width = Math.max(width, match[1].length);
  }
  return `TXN-${String(highest + 1).padStart(width, "0")}`;
}

// The side of each journal's own entries. The books read a refund by its documentType alone, so an entry on the other side that
// is no credit note would count as one more sale or purchase.
const OWN_SIDE = { sales: "C", purchases: "D" };

function withPlainSide(line) {
  const own = OWN_SIDE[line.sourceJournalID];
  if (!own || line.debitCreditCode === undefined) return line;
  const { debitCreditCode, ...rest } = line;
  if (debitCreditCode === own) return rest;
  if (line.documentType === "credit-note") return line;
  const entry = line.sourceJournalID === "sales" ? "sale" : "purchase";
  throw new Error(
    `This ${entry} is on ${debitCreditCode}, the side of a refund, and it is no credit note. A refund is a credit note: give ` +
      `documentType credit-note and leave debitCreditCode out. For an ordinary ${entry}, leave debitCreditCode out. Nothing was saved.`,
  );
}

/**
 * Adds one line, in the format's own field names, to a journal of the open book. A bought asset goes on the fixed asset
 * register in the same change, and while the person's answers about it are missing the answer is the questions.
 */
export async function addLine(session, { journal, edit, tool }, fields) {
  requireCloudBook(session);
  const { line: given, answers } = assetAnswersOf(fields);
  const line = withPlainSide({ ...given, sourceJournalID: journal });
  const bought = boughtAssetOf(session.book, line, answers);
  if (bought?.instruction) return bought;
  line.entryNumber ||= nextEntryNumber(session.lines);
  if (bought) line[`${FORMAT_PREFIX}assetID`] = bought.asset.assetID;
  const answer = await applyEdits(session, tool, [{ edit, params: { line } }], undefined, bought?.asset);
  return { entryNumber: line.entryNumber, ...answer, ...bought };
}

// A tool that adds one line to a journal of the open book. A line the caller gives no entry number takes the
// next free one, so change_line, remove_line and reverse_entry can find it; the answer names the number.
function addLineTool({ journal, edit, tool, title, description, required = LINE_REQUIRED, leaveOut, further = {} }) {
  return {
    title,
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description: `${description} A line given no entryNumber takes the next free one, which the answer names.`,
    inputSchema: { ...lineInputSchema({ required, leaveOut }), ...further },
    handler: (session, fields = {}) => addLine(session, { journal, edit, tool }, lineOfInput(fields)),
  };
}

export const SAVED_AS_NEXT_VERSION =
  "It saves the DIYA-GL book in the person's DIY Accounting Submit account as its next version and answers the book's " +
  "summary, the version and the figures that moved; undo_book_change takes the change back. A refused change saves " +
  "nothing. It does not file anything.";

const entryNumberSchema = z.string().describe("The entryNumber of the line, as the lines tool gives it");

// change_line's fields, each with the edit that applies it, in the order they are applied.
const LINE_CHANGES = [
  { field: "amount", edit: "changeLineAmount", params: ({ amount }) => ({ newAmount: amount }) },
  { field: "postingDate", edit: "changeLinePostingDate", params: ({ postingDate }) => ({ newPostingDate: postingDate }) },
  { field: "accountMainID", edit: "changeLineAccount", params: ({ accountMainID }) => ({ newAccountMainID: accountMainID }) },
  { field: "bankAccountID", edit: "changeLineBankAccount", params: ({ bankAccountID }) => ({ newBankAccountID: bankAccountID }) },
  { field: "detailComment", edit: "changeLineDetail", params: ({ detailComment }) => ({ detailComment }) },
  {
    field: "quantity",
    edit: "changeLineQuantity",
    params: ({ quantity, unit, quantityDescription }) => ({ quantity, unit, description: quantityDescription }),
  },
  { field: "documentReference", edit: "setLineReference", params: ({ documentReference }) => ({ documentReference }) },
];

// Settles a sale entered as a debit, or a purchase entered as a credit, by what the person says it is.
function withSettledSide(session, { book, lines }, { entryNumber, isRefund }, further = (settled) => settled) {
  const settled = further(
    recordChange({
      before: { book, lines },
      after: { book, lines: settleLineSide(book, lines, { entryNumber, isRefund }) },
      op: "settleLineSide",
      by: CONNECTOR_AUTHOR,
      via: CONNECTOR_VIA,
      tool: "change_line",
    }),
  );
  return { ...settled, movedFigures: movedFigures(reportOfBook(session.book, session.lines), reportOfBook(settled.book, settled.lines)) };
}

/** Changes one line of the open book. further is applyEdits' own, and stands alone when no field of LINE_CHANGES is given. */
export async function changeLine(session, fields = {}, further) {
  const { entryNumber } = fields;
  if (!entryNumber) throw new Error("change_line requires entryNumber");
  const chosen = LINE_CHANGES.filter(({ field }) => fields[field] !== undefined);
  const settlesSide = fields.isRefund !== undefined;
  if (chosen.length === 0 && !settlesSide && !further) {
    const names = [...LINE_CHANGES.map(({ field }) => field), "isRefund"];
    throw new Error(`change_line needs at least one field to change: ${names.join(", ")}`);
  }
  if (fields.quantity && !fields.unit) throw new Error("change_line needs unit with a quantity above nil");
  return applyEdits(
    session,
    "change_line",
    chosen.map(({ edit, params }) => ({ edit, params: { entryNumber, ...params(fields) } })),
    settlesSide ? (edited) => withSettledSide(session, edited, fields, further) : further,
  );
}

/** The day after an ISO date, YYYY-MM-DD. */
export function dayAfter(isoDay) {
  return new Date(Date.parse(`${isoDay}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

// add_journal_entry: one balanced journal entry, its lines sharing the reference, the reason, the
// kind and the date. A marked accrual or prepayment reverses on the day after the period end.
async function addJournalEntry(session, { documentReference, reason, entryType, postingDate, accrual = false, lines = [] } = {}) {
  const periodCoveredEnd = session.book?.documentInfo?.periodCoveredEnd;
  if (accrual && !periodCoveredEnd) throw new Error("add_journal_entry needs the DIYA-GL book's period end to mark an accrual");
  const periodEnd = periodCoveredEnd ? new Date(periodCoveredEnd).toISOString().slice(0, 10) : null;
  const params = {
    documentReference,
    reason,
    entryType,
    lines: lines.map(({ entryNumber, accountMainID, debitCreditCode, amount, lineItemComment }) => ({
      entryNumber,
      postingDate,
      accountMainID,
      debitCreditCode,
      amount,
      ...(lineItemComment ? { lineItemComment } : {}),
    })),
    ...(accrual ? { reverseOn: dayAfter(periodEnd) } : {}),
  };
  return applyEdits(session, "add_journal_entry", [{ edit: "addJournalEntry", params }]);
}

// A tool that applies one named edit with its typed parameters.
function editTool({
  edit,
  tool,
  title,
  annotations = CHANGES_OUTSIDE_UNDOABLE,
  description,
  inputSchema,
  paramsOf = (_session, params) => params,
  answerOf = (answer) => answer,
}) {
  return {
    title,
    annotations,
    description,
    inputSchema,
    handler: async (session, params = {}) => answerOf(await applyEdits(session, tool, [{ edit, params: paramsOf(session, params) }])),
  };
}

// A removed partner's utr and nino reach the moved figures as cells of the Partnership Statement; the
// answer leaves them out, because the tool takes and shows no personal tax detail.
function isTaxDetailFigure(key) {
  const statementCell = key.match(/^cell\/[^!]*!Partnership Statement![^:]*:(\d+)$/);
  if (statementCell) return statementCell[1] === "8" || statementCell[1] === "10";
  const section = key.split("/").pop().replace(/#\d+$/, "");
  return section === "box-8-utr" || section === "box-10-national-insurance-number";
}

function withoutTaxDetailFigures(answer) {
  return { ...answer, movedFigures: answer.movedFigures.filter(({ key }) => !isTaxDetailFigure(key)) };
}

// The engine's setPartners replaces the whole register, and the tool takes no personal tax detail, so
// each partner keeps the utr and nino the book already holds under the same partnerID; a partner
// the book does not hold has none, and any value the caller sent for either is dropped.
function keepStoredTaxDetails(session, params) {
  const stored = new Map((session.book?.partners ?? []).map((partner) => [partner.partnerID, partner]));
  const partners = (params.partners ?? []).map((given) => {
    const rest = Object.fromEntries(Object.entries(given).filter(([name]) => name !== "utr" && name !== "nino"));
    const { utr, nino } = stored.get(given.partnerID) ?? {};
    return { ...rest, ...(utr === undefined ? {} : { utr }), ...(nino === undefined ? {} : { nino }) };
  });
  return { ...params, partners };
}

const LINE_EDIT_TOOLS = {
  add_sale_line: addLineTool({
    journal: "sales",
    edit: "addSaleLine",
    tool: "add_sale_line",
    title: "Add a sale to a DIYA-GL book",
    description:
      "Adds one sales line (an invoice or a takings entry) to the open DIYA-GL book: the date, the amount, the sales " +
      `account from the book's chart and any VAT, customer and reference. Use this when the person records a sale. ${SAVED_AS_NEXT_VERSION}`,
    leaveOut: PAYROLL_FIELDS,
  }),
  add_purchase_line: addLineTool({
    journal: "purchases",
    edit: "addPurchaseLine",
    tool: "add_purchase_line",
    title: "Add a purchase to a DIYA-GL book",
    description:
      "Adds one purchases line (a bill, a receipt or an expense) to the open DIYA-GL book: the date, the amount, the " +
      "expense account from the book's chart and any VAT, supplier and reference. Use this when the person records a " +
      `purchase or an expense. ${SAVED_AS_NEXT_VERSION} An asset that the business keeps, such as a car or a machine, goes on ` +
      "the account fixed-asset-purchases: ask what it is and give assetBought, carOver50gPerKm for a car and " +
      "privateUsePercent, because a car claims only a part of its cost a year. Without them the tool saves nothing and " +
      "answers with the questions for the person.",
    leaveOut: PAYROLL_FIELDS,
    further: BOUGHT_ASSET_INPUTS,
  }),
  add_bank_line: addLineTool({
    journal: "bank",
    edit: "addBankLine",
    tool: "add_bank_line",
    title: "Add a bank line to a DIYA-GL book",
    description:
      "Adds one bank line (money in or out of a bank account) to the open DIYA-GL book: the date, the amount, D for " +
      "money in or C for money out, the bank account the book declares and the bank code of the column it is analysed " +
      `under. Use this when the person records a payment or a receipt through the bank. ${SAVED_AS_NEXT_VERSION}`,
    required: [...LINE_REQUIRED, "debitCreditCode", "diya-gl:bankAccountID", "diya-gl:bankCode"],
    leaveOut: PAYROLL_FIELDS,
  }),
  add_payroll_line: addLineTool({
    journal: "payroll",
    edit: "addPayrollLine",
    tool: "add_payroll_line",
    title: "Add a payslip to a DIYA-GL book",
    description:
      "Adds one payroll line (a payslip) to the open DIYA-GL book of a company: the date, the employee the book " +
      "declares, the wage account, the gross pay, the income tax and the employee and employer National Insurance. " +
      `The net pay and the amount are worked out from the gross. Use this when the person records a payslip. ${SAVED_AS_NEXT_VERSION}`,
    required: ["postingDate", "accountMainID", "diya-gl:employeeID", "diya-gl:grossPay", "diya-gl:incomeTax", "diya-gl:employeeNI"],
    leaveOut: ["amount", "diya-gl:netPay", "diya-gl:bankCode", "diya-gl:bankAccountID"],
  }),
  add_journal_entry: {
    title: "Add a journal entry to a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Adds one balanced journal entry to the open DIYA-GL book: two or more lines on accounts the book's chart " +
      "declares, the debits equal to the credits, with one reference, date and reason. Mark it as an accrual when it " +
      "is an accrual or a prepayment: a marked entry reverses on the day after the period end, so the next year's " +
      "invoice is counted in full. A company's year-end accrual credits accruals-and-deferred-income, and a " +
      "prepayment debits prepayments-and-accrued-income; the chart tool lists the accounts. A journal cannot post to an account a register gives " +
      "its figure: the fixed assets, stock, the bank accounts, corporation tax or share capital. Use this when the " +
      `person records an accrual, a prepayment or another adjustment. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      documentReference: z
        .string()
        .describe("The entry's reference, shared by its lines, such as JNL-101; one no other entry of the book uses, and not OB-"),
      reason: z.string().describe("Why the entry is made, such as March electricity, invoiced in April"),
      entryType: z
        .enum(["standard", "adjusting", "recurring", "reclassifying", "other"])
        .describe("The kind of entry: adjusting for an accrual or a prepayment"),
      postingDate: z.string().describe("The entry's date, YYYY-MM-DD; a year-end accrual is dated the period end"),
      accrual: z
        .boolean()
        .optional()
        .describe("true marks the entry as an accrual or a prepayment, which reverses on the day after the period end"),
      lines: z
        .array(
          z.object({
            entryNumber: entryNumberSchema.describe("The line's entryNumber, one no other line of the book uses"),
            accountMainID: z.string().describe("The account's id, as the chart tool lists it"),
            debitCreditCode: z.enum(["D", "C"]).describe("D for a debit, C for a credit"),
            amount: z.number().positive().describe("The amount, positive, to the penny"),
            lineItemComment: z.string().optional().describe("A note for this line"),
          }),
        )
        .min(2)
        .describe("The entry's lines; the debits equal the credits"),
    },
    handler: addJournalEntry,
  },
  reverse_entry: editTool({
    edit: "reverseEntry",
    tool: "reverse_entry",
    title: "Reverse an entry in a DIYA-GL book",
    description:
      "Reverses one entry of the open DIYA-GL book, found by the entryNumber of one of its lines: each line gets a " +
      "mirror line with the opposite effect, linked to it and carrying the reason, and the original line stays. A " +
      "journal line reverses with every line of its journal entry; a sale or a purchase reverses as a credit note. " +
      "The mirror keeps the original's date unless postingDate is given; a line in a filed period is reversed on a day " +
      "in a period still open. An opening balance line, a fixed asset purchase or an entry already reversed is refused. " +
      `Use this when the person says an entry was wrong but should stay in their records with its correction. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      entryNumber: entryNumberSchema,
      reason: z.string().describe("Why the entry is reversed, such as Invoice 1042 raised twice"),
      postingDate: z.string().optional().describe("The mirror lines' date, YYYY-MM-DD; defaults to each original line's date"),
    },
  }),
  change_line: {
    title: "Change a line in a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Changes one line of the open DIYA-GL book, found by its entryNumber: any of its amount, date, account, bank " +
      "account, detail, measured quantity and reference, all in one change. Fields left out stay as they are. Use this " +
      `when the person corrects a line. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      entryNumber: entryNumberSchema,
      amount: z.number().positive().optional().describe("The line's new amount, positive, to the penny"),
      postingDate: z.string().optional().describe("The line's new date, YYYY-MM-DD"),
      accountMainID: z.string().optional().describe("The new account's id, as the chart tool lists it"),
      bankAccountID: z.string().optional().describe("A bank line's new bank account id, as the chart tool lists it"),
      detailComment: z.string().optional().describe("The new customer or supplier name, or narrative"),
      quantity: z.number().min(0).nullable().optional().describe("The new measured quantity, such as miles; 0 or null removes it"),
      unit: lineField("measurableUnitOfMeasure").optional(),
      quantityDescription: z.string().optional().describe("What the quantity measures; miles take the book's own words"),
      documentReference: z.string().optional().describe("The new invoice or receipt number"),
      isRefund: z
        .boolean()
        .optional()
        .describe(
          "For an entry that derive_vat_return lists in sideUnclear, or that the check book-sale-or-purchase-side names, after the " +
            "person has said what it is: true makes it a credit note, false keeps it as an ordinary sale or purchase",
        ),
    },
    handler: (session, fields) => changeLine(session, fields),
  },
  remove_line: editTool({
    edit: "removeLine",
    tool: "remove_line",
    title: "Remove a line from a DIYA-GL book",
    annotations: REMOVES_OUTSIDE,
    description:
      "Removes one line from the open DIYA-GL book, found by its entryNumber, with the reason, which the book's history " +
      "keeps. A posted line is reversed: a mirror line with the opposite effect cancels it and the original stays. A " +
      "proposed line, or one with no opposite form, is taken out. An opening balance line cannot be removed alone. Use " +
      `this when the person says a line should not be in their records. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      entryNumber: entryNumberSchema,
      reason: z.string().describe("Why the line is removed, such as Purchase entered twice"),
    },
  }),
  change_payroll_line: editTool({
    edit: "changePayrollLine",
    tool: "change_payroll_line",
    title: "Change a payslip in a DIYA-GL book",
    description:
      "Changes one payroll line of the open DIYA-GL book of a company, found by its entryNumber: its gross pay, income " +
      "tax, employee or employer National Insurance, or the employee it is posted to. The net pay is worked out again. " +
      `Use this when the person corrects a payslip. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      entryNumber: entryNumberSchema,
      grossPay: z.number().min(0).optional().describe("The new gross pay"),
      incomeTax: z.number().min(0).optional().describe("The new PAYE income tax deducted"),
      employeeNI: z.number().min(0).optional().describe("The new employee National Insurance deducted"),
      employerNI: z.number().min(0).optional().describe("The new employer National Insurance"),
      employeeID: z.string().optional().describe("The employee to post the line to, which the book declares"),
    },
  }),
  set_dividend: editTool({
    edit: "setDividend",
    tool: "set_dividend",
    title: "Set the dividend in a DIYA-GL book",
    description:
      "Sets the dividend the board declared in the open DIYA-GL book of a company: the board meeting date and the " +
      `amount; an amount of nil takes the dividend off. Use this when the person records a dividend. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      boardMeetingDate: z.string().describe("The date of the board meeting that declared the dividend, YYYY-MM-DD"),
      amount: z.number().min(0).describe("The dividend declared; 0 takes it off"),
    },
  }),
  set_members: editTool({
    edit: "setMembers",
    tool: "set_members",
    title: "Set the members in a DIYA-GL book",
    description:
      "Replaces the register of members (the shareholders) in the open DIYA-GL book of a company. A member a line " +
      `names must stay on it. Use this when the person records who holds the company's shares. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      members: z
        .array(
          z.object({
            memberID: z.string().describe("The member's id, which lines name"),
            name: z.string().describe("The member's name"),
            shares: z.number().describe("The shares the member holds"),
            acquiredDate: z.string().optional().describe("The date the member acquired the shares, YYYY-MM-DD"),
          }),
        )
        .describe("The whole register of members"),
    },
  }),
  set_charges: editTool({
    edit: "setCharges",
    tool: "set_charges",
    title: "Set the charges in a DIYA-GL book",
    description:
      "Replaces the register of charges and debentures in the open DIYA-GL book of a company. Use this when the person " +
      `records a charge over the company's assets. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      charges: z
        .array(
          z.object({
            chargeDate: z.string().optional().describe("The date the charge was created, YYYY-MM-DD"),
            description: z.string().optional().describe("What the charge is over"),
            valuation: z.number().describe("The amount the charge secures"),
            holder: z.string().optional().describe("Who holds the charge"),
            terms: z.string().optional().describe("The charge's terms"),
            boardMeetingDate: z.string().optional().describe("The date of the board meeting that approved it, YYYY-MM-DD"),
          }),
        )
        .describe("The whole register of charges"),
    },
  }),
  set_partners: editTool({
    edit: "setPartners",
    tool: "set_partners",
    title: "Set the partners in a DIYA-GL book",
    description:
      "Replaces the partners register in the open DIYA-GL book of a partnership or an LLP: each partner's or member's " +
      "profit share, salary, interest on capital and opening capital and current accounts. A partner a line names must " +
      "stay on it. A partner's personal tax details in the book stay as they are; the person enters them outside the " +
      "chat. Use this when the person records who the partners are or how they share the profit. " +
      SAVED_AS_NEXT_VERSION,
    paramsOf: keepStoredTaxDetails,
    answerOf: withoutTaxDetailFigures,
    inputSchema: {
      partners: z
        .array(
          z.object({
            partnerID: z.string().min(1).describe("The partner's id, which drawings and capital lines name"),
            name: z.string().min(1).describe("The partner's name"),
            profitShare: z
              .number()
              .min(0)
              .max(100)
              .describe("The partner's percentage of the profit left after salaries and interest on capital"),
            salary: z.number().min(0).optional().describe("The partner's prior share of the profit for the whole period, in pounds"),
            interestOnCapitalRate: z
              .number()
              .min(0)
              .optional()
              .describe("Percent a year paid on the opening capital as a prior share of the profit"),
            capitalOpening: z.number().optional().describe("The capital account at the start of the period, in pounds"),
            currentOpening: z
              .number()
              .optional()
              .describe("The current account at the start of the period, in pounds; negative when the partner owes the business"),
            appointedDate: z.string().optional().describe("The day the partner joined, when inside the period, YYYY-MM-DD"),
            ceasedDate: z.string().optional().describe("The day the partner left, when inside the period, YYYY-MM-DD"),
            addressLine: z.string().optional().describe("The partner's address, for the Partnership Statement"),
            postcode: z.string().optional().describe("The partner's postcode, for the Partnership Statement"),
            designatedMember: z.boolean().optional().describe("Whether the member is an LLP's designated member"),
            capitalClass: z
              .enum(["debt", "equity"])
              .optional()
              .describe("An LLP member's capital: debt (loans and other debts due to members, the default) or equity"),
          }),
        )
        .describe("The whole partners register"),
    },
  }),
  set_statement_balance: editTool({
    edit: "setStatementBalance",
    tool: "set_statement_balance",
    title: "Record a bank statement balance in a DIYA-GL book",
    description:
      "Records the balance a bank statement shows for one bank account of the open DIYA-GL book at the end of a day, " +
      "replacing any balance already recorded for that account and day. Every DIYA-GL book stores the balance; a " +
      "company's book also checks its bank lines against it and warns when the two differ. The account is one the " +
      "book's chart declares as a bank account. It changes no line. Use this when " +
      `the person gives the closing balance on a bank statement. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      account: z.string().describe("The bank account's id, such as current-account (the chart tool lists them)"),
      date: z.string().describe("The statement date the balance is at the end of, YYYY-MM-DD"),
      balance: z.number().describe("The balance the statement shows, to the penny; negative when overdrawn"),
    },
    // A book with no bank accounts of its own keeps the balance under "bank".
    paramsOf: (session, params) => {
      if (params.account !== "bank") requireDeclaredAccounts(session.book, [params.account]);
      return params;
    },
  }),
};

export const LINE_EDIT_TOOL_NAMES = Object.keys(LINE_EDIT_TOOLS);

/**
 * Saves a book as a new DIYA-GL book in the person's account under a new bookId and opens it in the
 * session once saved. Answers the open book's summary.
 * @param {Object} session
 * @param {Object} book
 * @param {Array} lines
 * @param {{clientId?: string|null, change: {tool: string}}} options
 */
export async function saveNewBook(session, book, lines, { clientId, change }) {
  const candidate = { ...candidateSession(session, book, lines), cloud: null };
  const saved = await saveCandidate(candidate, { bookId: newCloudBookId(), clientId, newBook: true, change });
  adopt(session, candidate);
  return summaryOf(session, saved.version);
}

export async function newBook(session, { product, businessName, yearEnd, vatRegistered, property = [], clientId } = {}) {
  const started = await DIYA_GL_TOOLS.new_book.handler(
    { book: null, lines: null },
    { product, businessName, yearEnd, vatRegistered, property },
  );
  return saveNewBook(session, started.book, started.lines, { clientId, change: { tool: "new_book" } });
}

// The library's next year has the tax tables of its own year and drops what the book's VAT table says of the scheme.
function onSchemeOf(book, nextBook) {
  const next = withFlatRateScheme(nextBook);
  const { flatRatePercentage } = book.tax.vat;
  if (flatRatePercentage === undefined) return next;
  return { ...next, tax: { ...next.tax, vat: { ...next.tax.vat, flatRatePercentage } } };
}

async function rollForward(session) {
  const { bookId: priorBookId, clientId } = requireCloudBook(session);
  const rolled = await DIYA_GL_TOOLS.roll_forward.handler({ book: null, lines: null }, { book: session.book, lines: session.lines });
  const book = declaresFlatRateScheme(session.book) ? onSchemeOf(session.book, rolled.book) : rolled.book;
  return {
    ...(await saveNewBook(session, book, rolled.lines, { clientId, change: { tool: "roll_forward" } })),
    priorBookId,
    failedRollChecks: rolled.rollChecks.filter((check) => check.result !== "pass"),
  };
}

async function undoBookChange(session, { toVersion } = {}) {
  const { bookId, clientId, etag } = requireCloudBook(session);
  const metadata = (await listBookMetadata(session, { clientId: clientId ?? undefined })).find((book) => book.bookId === bookId);
  if (!metadata) throw new Error("The open DIYA-GL book is no longer in the account.");
  if (metadata.latestETag !== etag) throw new Error(STALE_BOOK_MESSAGE);
  const kept = (metadata.versions ?? []).map((entry) => entry.version);
  const target = toVersion ?? Math.max(...kept.filter((version) => version < metadata.latestVersion), -Infinity);
  if (!kept.includes(target) || target === metadata.latestVersion) {
    const oldest = kept.length ? Math.min(...kept) : null;
    throw new Error(
      `No earlier version ${toVersion ?? ""} is kept to go back to; the oldest kept is ${oldest}. ` +
        `The kept versions: ${JSON.stringify(versionList(metadata))}`,
    );
  }

  const { bytes } = await readCloudVersion(session, { bookId, clientId, version: target });
  const { book, lines } = await readBookSource(bytes, `${bookId}.zip`, { products: PRODUCTS });
  const info = book.documentInfo ?? {};
  let written;
  try {
    written = await putCloudZip(session, {
      bookId,
      clientId,
      zipBytes: bytes,
      title: metadata.title,
      product: productOf(book),
      periodCoveredStart: metadata.periodCoveredStart ?? (info.periodCoveredStart ? String(info.periodCoveredStart).slice(0, 10) : null),
      periodCoveredEnd: metadata.periodCoveredEnd ?? (info.periodCoveredEnd ? String(info.periodCoveredEnd).slice(0, 10) : null),
      ifMatch: metadata.latestETag,
      change: { tool: "undo_book_change", restoredVersion: target },
    });
  } catch (error) {
    throw saveRefusal(error);
  }

  const moved = movedFigures(reportOfBook(session.book, session.lines), reportOfBook(book, lines));
  const candidate = candidateSession(session, book, lines);
  candidate.cloud = { bookId, clientId: clientId ?? null, etag: written.latestETag };
  adopt(session, candidate);
  return {
    ...(await summaryOf(session, written.latestVersion)),
    restoredVersion: target,
    previousVersion: metadata.latestVersion,
    movedFigures: moved,
  };
}

// The statement formats the hosted connector reads from a file: a PDF or a photo needs pdf.js or OCR in
// the person's browser or on their computer, which the hosted server does not run.
export const HOSTED_STATEMENT_FORMATS = ["csv", "xlsx", "ofx", "qif", "camt053", "mt940"];

export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;

// A link to the statement file: https, to a named host, never an address on the server's own network.
function statementLink(fileUrl) {
  let url;
  try {
    url = new URL(fileUrl);
  } catch {
    throw new Error("fileUrl is not a link: give the https link to the statement file, or the file as base64");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const ipLiteral = /^[\d.]+$/.test(host) || host.includes(":");
  if (url.protocol !== "https:" || ipLiteral || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new Error("fileUrl must be an https link to a named host");
  }
  return url;
}

async function statementBytes({ base64, fileUrl }) {
  if ((base64 === undefined) === (fileUrl === undefined)) {
    throw new Error("import_statement takes the statement file as base64 or as fileUrl, one of the two");
  }
  let bytes;
  if (base64 !== undefined) {
    bytes = Buffer.from(base64, "base64");
  } else {
    const response = await fetch(statementLink(fileUrl), { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`The statement file's link answered ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (bytes.length === 0) throw new Error("The statement file is empty");
  if (bytes.length > MAX_STATEMENT_BYTES) throw new Error("The statement file is larger than the 5 MB the hosted connector reads");
  return bytes;
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

// The engine's input for a statement file: an Excel workbook as its sheet's rows, any other format as its
// text; the file's own bytes name it in the import log either way.
async function statementInput(bytes, { fileName, format, sheet }) {
  const excel = format === "xlsx" || (format === undefined && ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte));
  if (excel) return { rows: await xlsxStatementRows(bytes, { sheet }), bytes, fileName, format: "xlsx" };
  return { text: bytes.toString("utf8"), bytes, fileName, ...(format ? { format } : {}) };
}

// import_statement: a bank statement file read into the open book through the engine's importStatement,
// with the balance and overlap checks, logged in the book's import log and recorded in its history,
// and the book saved as its next version. An answer that asks for the date order logs no import and
// changes nothing, so it saves nothing.
async function importStatementHosted(session, params = {}) {
  const { bookId, clientId } = requireCloudBook(session);
  const { base64, fileUrl, fileName, format, sheet, bankAccountID, preset, dateOrder, openingBalance, closingBalance, possiblyInBook } =
    params;
  requireDeclaredAccounts(session.book, [bankAccountID]);
  const bytes = await statementBytes({ base64, fileUrl });
  const input = await statementInput(bytes, { fileName, format, sheet });
  const imported = importStatement(session.book, session.lines, input, {
    bankAccountID,
    preset,
    dateOrder,
    openingBalance,
    closingBalance,
    possiblyInBook,
  });
  // The book and its lines are the session's; the answer carries the rest of the import.
  const rest = Object.fromEntries(Object.entries(imported).filter(([key]) => !["book", "bookLines"].includes(key)));
  if (!imported.importLogEntry) return { ...rest, lineCount: session.lines.length };
  const nextLines = imported.accepted ? imported.bookLines : session.lines;
  const recorded = recordChange({
    before: { book: session.book, lines: session.lines },
    after: { book: imported.book, lines: nextLines },
    op: "importStatement",
    by: CONNECTOR_AUTHOR,
    via: CONNECTOR_VIA,
    tool: "import_statement",
  });
  const candidate = candidateSession(session, recorded.book, recorded.lines);
  const saved = await saveCandidate(candidate, { bookId, clientId, change: { tool: "import_statement" } });
  adopt(session, candidate);
  return { ...rest, lineCount: recorded.lines.length, ...(await summaryOf(session, saved.version)) };
}

function uploadLink(session, { clientId } = {}) {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  return {
    uploadLink: `${publicBaseUrl()}/records.html${query}#upload`,
    instruction:
      "Open this link, sign in and upload the spreadsheet, package zip, DIYA-GL zip or DIYA-GL book as JSON there. " +
      "The file is read in your browser and saved in your DIY Accounting Submit account as a new DIYA-GL book. " +
      "Then ask me to list your DIYA-GL books and open it.",
  };
}

function downloadLink(session, { format = "xlsx" } = {}) {
  const { bookId, clientId } = requireCloudBook(session);
  if (!DOWNLOAD_FORMATS.includes(format)) throw new Error(`Unknown format "${format}". Known formats: ${DOWNLOAD_FORMATS.join(", ")}`);
  if (format === "xlsx" && productModule(session.product).MULTI_FILE) {
    throw new Error("This DIYA-GL book's spreadsheet is a set of workbooks, so it downloads as a package zip: ask for format zip.");
  }
  const query = new URLSearchParams({ bookId, format, ...(clientId ? { clientId } : {}) });
  return {
    downloadLink: `${publicBaseUrl()}/records.html?${query}`,
    format,
    instruction: "Open this link and sign in: the page downloads the latest version of the DIYA-GL book in that format.",
  };
}

// The person's answers to the engine's question about a row close to a line of the book.
export const possiblyInBookSchema = z
  .record(z.string().regex(/^\d+$/), z.enum(["new", "held"]))
  .optional()
  .describe(
    "The person's answers to the questions named possiblyInBook that an earlier call returned, by each question's row: " +
      "new for a payment the book does not hold, held for one it does. Ask the person; never guess.",
  );

const clientIdSchema = z.string().optional().describe("A practice client's id, to keep the DIYA-GL book in that client's set");

export const HOSTED_WRITE_OVERRIDES = {
  ...LINE_EDIT_TOOLS,
  new_book: {
    title: "Start a new DIYA-GL book",
    annotations: ADDS_OUTSIDE,
    description:
      "Starts an empty DIYA-GL book for a new business (the product's starting accounts, the twelve months to the year " +
      "end and that year's tax rates) and saves it in the person's DIY Accounting Submit account as a new book, which " +
      "becomes the open one. Use this when the person starts keeping their records for a new business. It changes no " +
      "other DIYA-GL book and does not file anything.",
    inputSchema: {
      product: z
        .enum(["bst", "taxi", "se", "ltd"])
        .describe("bst (Basic Sole Trader), taxi (Taxi Driver), se (Self Employed) or ltd (Limited Company)"),
      businessName: z.string().describe("The business or company name"),
      yearEnd: z.string().describe("The last day of the first accounting year, YYYY-MM-DD"),
      vatRegistered: z.boolean().optional().describe("se and ltd only: the business is VAT registered"),
      clientId: clientIdSchema,
    },
    handler: newBook,
  },
  roll_forward: {
    title: "Start next year's DIYA-GL book",
    annotations: ADDS_OUTSIDE,
    description:
      "Starts the next year from the open DIYA-GL book: the year end moves on a year with that year's tax rates and the " +
      "closing balances become the opening ones. Saves it in the person's DIY Accounting Submit account as a new book, " +
      "which becomes the open one; last year's book is left as it was. Answers the new book's summary and any opening " +
      "figure that does not agree with last year's closing one. Use this when the person starts a new year. It files nothing.",
    inputSchema: {},
    handler: rollForward,
  },
  undo_book_change: {
    title: "Undo the last change to a DIYA-GL book",
    annotations: CHANGES_OUTSIDE,
    description:
      "Takes back a change to the open DIYA-GL book by saving an earlier version as the next version: by default the " +
      "version before the latest, or toVersion. Answers the book's summary, the version restored and the figures that " +
      "moved. Use this when the person says a change was wrong. The undo is a version too, so another undo takes it " +
      "back. It does not file anything.",
    inputSchema: {
      toVersion: z.number().int().min(1).optional().describe("The version to go back to; defaults to the one before the latest"),
    },
    handler: undoBookChange,
  },
  import_statement: {
    title: "Read a bank statement into a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Reads a bank statement file (CSV, OFX, QIF, MT940, camt.053 or Excel) into the open DIYA-GL book as the statement " +
      "of a bank account the book declares (bankAccountID). Rows the book holds already are left out. A row close to a " +
      "line of the book, or a date that reads two ways, comes back as a question, and no line is added until a further " +
      "call answers it. The new lines are added, proposed, only when the opening balance, the rows and the closing " +
      "balance agree; otherwise the answer says why. A row that stands for an expected payment takes that provisional " +
      "line's place. Each import, added or refused, is logged in the book, which is saved as its next version; " +
      "undo_book_change takes it back. The file comes as base64, or as fileUrl, an https link to it. A PDF or a photo " +
      "is read on the DIYA-GL site or the person's computer. Use this when the person gives a bank statement or an " +
      "export from their bank. It does not file anything.",
    inputSchema: {
      bankAccountID: z
        .string()
        .describe("The id of the book's bank account the statement is of, such as current-account (the chart tool lists them)"),
      base64: z.string().optional().describe("The statement file's bytes as base64; give this or fileUrl"),
      fileUrl: z
        .string()
        .optional()
        .describe("An https link to the statement file, such as an uploaded file's download link; give this or base64"),
      fileName: z
        .string()
        .optional()
        .describe("The file's name, such as lloyds-march.csv; it helps tell the format and is kept in the import log"),
      format: z
        .enum(HOSTED_STATEMENT_FORMATS)
        .optional()
        .describe("csv, xlsx, ofx, qif, camt053 or mt940; told from the file when left out"),
      sheet: z.string().optional().describe("Excel only: the sheet to read; the first sheet when left out"),
      preset: z
        .enum(BANK_STATEMENT_PRESETS.map((one) => one.id))
        .optional()
        .describe("The bank whose CSV or Excel export it is; the columns are told from the header row when left out"),
      dateOrder: z
        .enum(["dmy", "mdy", "ymd"])
        .optional()
        .describe("CSV, Excel or QIF: the order of the day, month and year; dmy for a UK bank"),
      openingBalance: z.number().optional().describe("The balance in pounds before the first row, when the statement does not state it"),
      closingBalance: z.number().optional().describe("The balance in pounds after the last row, when the statement does not state it"),
      possiblyInBook: possiblyInBookSchema,
    },
    handler: importStatementHosted,
  },
  upload_book_link: {
    title: "Get the link to upload a spreadsheet as a DIYA-GL book",
    annotations: READS,
    description:
      "Returns a link to the DIY Accounting Submit page where the person uploads a spreadsheet, a package zip, a " +
      "DIYA-GL zip or a DIYA-GL book as JSON; that page reads the file in their browser and saves it in their account " +
      "as a new DIYA-GL book. Use this when the person wants to bring in records they keep in a spreadsheet. The tool " +
      "itself changes nothing and does not upload or save a file.",
    inputSchema: { clientId: clientIdSchema },
    handler: uploadLink,
  },
  download_book_link: {
    title: "Get the link to download a DIYA-GL book",
    annotations: READS,
    description:
      "Returns a link to the DIY Accounting Submit page that downloads the open DIYA-GL book as a workbook (xlsx), a " +
      "package zip, a DIYA-GL zip or a DIYA-GL book as JSON. A product whose spreadsheet is a set of workbooks " +
      "downloads as a package zip. Use this when the person wants their records as a spreadsheet or a file. The tool " +
      "itself changes nothing and does not save a file or change the book.",
    inputSchema: {
      format: z.enum(DOWNLOAD_FORMATS).optional().describe("xlsx (the default), zip, diya-gl-zip or json"),
    },
    handler: downloadLink,
  },
};

export const HOSTED_WRITE_TOOL_NAMES = Object.keys(HOSTED_WRITE_OVERRIDES);
