// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mcp/lib/hosted-bank-lines-tools.js
// add_bank_lines on the hosted connector: the lines of a bank statement the person's assistant has
// read (from a screenshot, a PDF or a pasted page), given as plain fields with the statement's
// opening and closing balances. They go through the engine's importStatement as a statement of the
// book's bank account, so the balance check and the overlap check run before any line is added.
// When the balances do not agree, or a line is already in the book, nothing is added and nothing is
// saved; otherwise the new lines come in proposed, the import is logged and recorded in the book's
// history, and the book is saved as its next version.

import { z } from "zod";

import { recordChange } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-history.js";
import { importStatement } from "@diy-accounting-uk/diya-gl/dist/app/lib/statement-import.js";

import { requireDeclaredAccounts } from "./book-read-tools.js";
import { adopt, candidateSession, possiblyInBookSchema, requireCloudBook, saveCandidate, summaryOf } from "./hosted-write-tools.js";
import { CHANGES_OUTSIDE_UNDOABLE } from "./tool-annotations.js";

const BANK_LINES_AUTHOR = "DIY Accounting Submit MCP";
const BANK_LINES_VIA = "hosted-mcp";
const BANK_LINES_SOURCE = "add_bank_lines";

export const MAX_BANK_LINES = 500;

// Header words the engine's CSV reader knows and no bank preset uses, so the rows are read by the
// generic columns and the import log names no bank.
const COLUMNS = ["Transaction date", "Details", "Money in", "Money out", "Running balance", "Transaction id"];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function csvCell(value) {
  const text = String(value ?? "").replace(/[\r\n]+/g, " ");
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const money = (value) => (value === undefined ? "" : Number(value).toFixed(2));

// True when a figure in pounds has at most two decimals.
function isPoundsAndPence(value) {
  return value === undefined || Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

const pounds = (pence) => `${pence < 0 ? "-" : ""}£${(Math.abs(pence) / 100).toFixed(2)}`;

// Each line checked before the engine sees it: a real day, money either in or out, and amounts in
// pounds and pence.
function checkedLine(line, index) {
  const at = `Line ${index + 1}`;
  const day = String(line.date ?? "");
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!ISO_DAY.test(day) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new Error(`${at}: date must be a day as YYYY-MM-DD`);
  }
  const paidIn = line.paidIn ?? 0;
  const paidOut = line.paidOut ?? 0;
  const directions = [paidIn > 0, paidOut > 0].filter(Boolean).length;
  if (directions !== 1) throw new Error(`${at}: give the amount as paidIn or as paidOut, one of the two`);
  if (![line.paidIn, line.paidOut, line.balance].every(isPoundsAndPence)) {
    throw new Error(`${at}: amounts are in pounds and pence, at most two decimals`);
  }
  return line;
}

// The lines as the text of a CSV statement, in the order the person gave them.
export function bankLinesCsv(lines) {
  const rows = lines.map((line) =>
    [line.date, line.description, money(line.paidIn), money(line.paidOut), money(line.balance), line.reference ?? ""]
      .map(csvCell)
      .join(","),
  );
  return [COLUMNS.join(","), ...rows].join("\n") + "\n";
}

// What to do about lines the book already holds: leave them out and move the opening balance by
// their total, so the lines that remain come to the closing balance. When they lead the statement
// that is the balance after the last of them; when one sits later, the running balances shown
// before it no longer follow from the opening balance.
function overlapRefusal(imported) {
  const { rows } = imported.statement;
  const heldRows = imported.overlap.alreadyInBook.map(({ row }) => row).sort((a, b) => a - b);
  const held = imported.overlap.alreadyInBook.map(
    ({ row, entryNumber }) => `${rows[row].date} ${rows[row].description} (the book's ${entryNumber})`,
  );
  const count = held.length === 1 ? "One line is" : `${held.length} lines are`;
  const heldPence = heldRows.reduce((sum, row) => sum + Math.round(rows[row].amount * 100), 0);
  const opening = pounds(Math.round(imported.balanceCheck.openingBalance * 100) + heldPence);
  const leading = heldRows.every((row, index) => row === index);
  const advice = leading
    ? `Leave them out, and give as openingBalance ${opening}, the balance after the last of them.`
    : `Leave them out, and give as openingBalance ${opening}, so the lines that remain come to the closing balance; ` +
      "leave out the running balance of each remaining line before the last of them.";
  return `No lines were added. ${count} already in the DIYA-GL book: ${held.join("; ")}. ${advice}`;
}

async function addBankLines(session, params = {}) {
  const { bookId, clientId } = requireCloudBook(session);
  const { bankAccountID, openingBalance, closingBalance, possiblyInBook } = params;
  const lines = params.lines ?? [];
  if (lines.length === 0) throw new Error("add_bank_lines needs at least one line");
  if (lines.length > MAX_BANK_LINES) throw new Error(`add_bank_lines takes at most ${MAX_BANK_LINES} lines in one call`);
  if (![openingBalance, closingBalance].every(isPoundsAndPence)) {
    throw new Error("openingBalance and closingBalance are in pounds and pence, at most two decimals");
  }
  lines.forEach(checkedLine);
  requireDeclaredAccounts(session.book, [bankAccountID]);

  const imported = importStatement(
    session.book,
    session.lines,
    { text: bankLinesCsv(lines), format: "csv", fileName: BANK_LINES_SOURCE },
    { bankAccountID, dateOrder: "ymd", openingBalance, closingBalance, possiblyInBook },
  );
  const checks = {
    balanceCheck: imported.balanceCheck,
    overlap: imported.overlap,
    proposedLines: imported.proposedLines,
    questions: imported.questions,
  };
  if (!imported.accepted) return { accepted: false, refusal: imported.refusal, ...checks, added: 0 };
  if (imported.overlap.alreadyInBook.length > 0) return { accepted: false, refusal: overlapRefusal(imported), ...checks, added: 0 };

  const recorded = recordChange({
    before: { book: session.book, lines: session.lines },
    after: { book: imported.book, lines: imported.bookLines },
    op: "importStatement",
    by: BANK_LINES_AUTHOR,
    via: BANK_LINES_VIA,
    tool: BANK_LINES_SOURCE,
  });
  const candidate = candidateSession(session, recorded.book, recorded.lines);
  const saved = await saveCandidate(candidate, { bookId, clientId, change: { tool: BANK_LINES_SOURCE } });
  adopt(session, candidate);
  return {
    accepted: true,
    added: imported.lines.length,
    lines: imported.lines,
    balanceCheck: imported.balanceCheck,
    replacedProvisional: imported.replacedProvisional,
    ruleSuggestions: imported.ruleSuggestions,
    statementBalance: imported.statementBalance,
    importLogEntry: imported.importLogEntry,
    lineCount: recorded.lines.length,
    ...(await summaryOf(session, saved.version)),
  };
}

const bankLineSchema = z.object({
  date: z.string().describe("The day the statement shows for the line, YYYY-MM-DD"),
  description: z.string().describe("The line's description as the statement shows it"),
  paidIn: z.number().positive().optional().describe("Money in, in pounds; give this or paidOut"),
  paidOut: z.number().positive().optional().describe("Money out, in pounds; give this or paidIn"),
  balance: z.number().optional().describe("The running balance in pounds after the line, where the statement shows it"),
  reference: z.string().optional().describe("The bank's own reference or transaction id for the line, where the statement shows it"),
});

export const HOSTED_BANK_LINES_OVERRIDES = {
  add_bank_lines: {
    title: "Add bank statement lines to a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Adds the lines of a bank statement to the open DIYA-GL book as the statement of a bank account the book declares " +
      "(bankAccountID), from plain fields: each line's date, description, money in or out and, where the statement shows " +
      "it, the running balance, with the statement's opening and closing balances. Before any line is added it checks " +
      "that the opening balance and the lines come to the closing balance, and that no line is already in the book. A line " +
      "close to one of the book comes back as a question, which possiblyInBook answers in a further call. When either " +
      "check fails it adds nothing and answers why. Otherwise the lines come in proposed, the import is logged in " +
      "the book and its history, and the book is saved as its next version, which undo_book_change takes back. Use this " +
      "when you have read a statement, a screenshot or a pasted page of one. It does not file anything.",
    inputSchema: {
      bankAccountID: z
        .string()
        .describe("The id of the book's bank account the statement is of, such as current-account (the chart tool lists them)"),
      openingBalance: z.number().describe("The statement's balance in pounds before its first line"),
      closingBalance: z.number().describe("The statement's balance in pounds after its last line"),
      lines: z.array(bankLineSchema).min(1).max(MAX_BANK_LINES).describe("The statement's lines, in the order it shows them"),
      possiblyInBook: possiblyInBookSchema,
    },
    handler: addBankLines,
  },
};

export const HOSTED_BANK_LINES_TOOL_NAMES = Object.keys(HOSTED_BANK_LINES_OVERRIDES);
