// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-05 Derive VAT figures via MCP tools
// - **Use when:** a VAT return's nine HMRC boxes must be computed from a loaded book before filing or review.
// - **Does:** deriveVatReturn in mcp/lib/vat-tools.js reads the engine's Vatinterface sheet for one obligation quarter: Vatreturns.xlsx for a Company book, Vat.xlsx for a Self Employed book; it refuses a book of any other product. It cross-checks the sheet totals against the sales and purchases journal lines and throws on disagreement. It returns every line behind boxes 1, 4, 6 and 7.
// - **Run:** no command; see Does and Entry
// - **Entry:** `mcp/lib/vat-tools.js:deriveVatReturn`; `mcp/lib/vat-tools.js:interfaceRows`
// - **Files:** mcp/lib/vat-tools.js, mcp/test/vat-tools.test.js
// - **Keywords:** derive_vat_return, vat boxes, vatinterface, hmrc vat, vat return, reconcile, mtd vat
// - **Related:** MCP-03, MCP-07
// @end-capability

// vat-tools.js -- derive_vat_return: the nine VAT boxes for one obligation
// period from the session's loaded book. The derivation is the diya-gl
// package's own; this module adds the session's "no book loaded" check and
// keeps of each journal line only what a person checks a box against.

import { deriveVatReturn as deriveVatReturnFromBook } from "@diy-accounting-uk/diya-gl";

import { businessOf } from "./book-tools.js";
import { questionFields } from "./vat-questions.js";
import { vatPaymentDatesNote, vatRatesNote } from "../../app/services/vatFlatRate.js";

// The fields of a journal line behind a box. The engine also answers the line's entry and line
// numbers, which are the book's own keys (a bank or Stripe transaction id among them), so the
// tool leaves them out: the date, reference, counterparty and amount find the line in the book.
const LINE_FIELDS = ["date", "account", "reference", "counterparty", "gross", "contributes"];

// What a line in leftOut or sideUnclear says of itself, without the entry number, as above.
const LISTED_FIELDS = ["date", "account", "counterparty", "amount", "reason"];

function listedLineForPerson(line) {
  return Object.fromEntries(LISTED_FIELDS.map((field) => [field, line[field] ?? null]));
}

function lineForPerson(line) {
  return Object.fromEntries(LINE_FIELDS.map((field) => [field, line[field] ?? null]));
}

// The library's note on the VAT Cash Accounting Scheme, which paymentDatesNote says beside the boxes.
const isPaymentDatesNote = (note) => note.includes("VAT Cash Accounting Scheme");

/**
 * The VAT return of the session's loaded book, with the business it belongs to: a person can have the books of several
 * businesses open in several chats. It covers the quarter ending on periodEnd, or the days from periodStart to it.
 * @param {Object} session
 * @param {{periodEnd: string, periodStart?: string, periodKey?: string}} params
 */
export async function vatReturnOfSession(session, params = {}) {
  if (!session.book || !session.lines) {
    throw new Error("No book is loaded. Call open_book first.");
  }
  // The workbook's due date is a month after the period ends, not HMRC's deadline, so the answer leaves it out.
  const derived = await deriveVatReturnFromBook(session.book, session.lines, params);
  delete derived.dueDate;
  const lines = Object.fromEntries(Object.entries(derived.lines).map(([box, boxLines]) => [box, boxLines.map(lineForPerson)]));
  const leftOut = derived.leftOut.map(listedLineForPerson);
  const sideUnclear = derived.sideUnclear.map(listedLineForPerson);
  return {
    entity: businessOf(session.book),
    ...questionFields(derived),
    ...derived,
    lines,
    leftOut,
    sideUnclear,
    ratesNote: vatRatesNote(derived.scheme),
    paymentDatesNote: vatPaymentDatesNote(),
    notes: derived.notes.filter((note) => !isPaymentDatesNote(note)),
  };
}

/** derive_vat_return: vatReturnOfSession without the exact pounds, which are for adding returns and are not the boxes. */
export async function deriveVatReturn(session, params) {
  const answer = { ...(await vatReturnOfSession(session, params)) };
  delete answer.hmrcExact;
  return answer;
}
