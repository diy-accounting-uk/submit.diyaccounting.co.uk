<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl records and reports gaps

## Operator assertions (verbatim)

> From the accounting standards part II work, are there also standard reports that any good accounting system would have available to review, and what audit history would be maintained by a well run finance department? (we'll refine this into reports for PLAN_DIYA_GL_PRODUCT.md), and similarly what would an accounting firm expect from a customer handing over their business information for accounts to be prepared for various small business structures, and what would be needed for an HMRC tax audit?

> please create a separate gaps plan, and add a records and reports section to PLAN_DIYA_GL_PRODUCT.md with the full scope of reasonable reports a business might be asked to produce or a bookkeeper expected to produce or retain

(operator, 2026-12-01)

## Status

Defined 2026-12-01. Held off the board: no task goes on `NEXT.md` or into a wave set until the operator says so. Not reviewed by `/plan-review-loop` yet.

## The goal

Every report and record in `PLAN_DIYA_GL_PRODUCT.md` section "Records and reports" (RR1 to RR64) comes out of the book, so that the owner, a bookkeeper, an accountant, HMRC or a lender gets it from the book and not from a separate workbook or by hand. This plan holds the work for the rows marked `part` or `gap` there. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## What the book has today

- Reports: `trial_balance` (year, month, VAT quarter, range); `report` (P&L, balance sheet, tax, VAT); `lines` (filtered, grouped); `checks`; `chart`; `book` (registers); the VAT return with its largest lines; the Schedule (fixed assets); PAYE due by tax month (PII8); payroll checks (PII15).
- History: book versions with `undo_book_change`; the filings register with revisions (PII19); prior period adjustments (PII20); `reverseEntry` (`app/lib/diya-gl-edits.js`).
- Documents: `documentReference`, a string (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json`).
- Submit keeps the account activity (sign-ins, grants) and the filing receipts outside the book.

## Tasks

| # | Task | Covers | Follows | Model |
|---|---|---|---|---|
| RG1 | The ledger query layer: nominal ledger with running balances, day books, customer and supplier statements, spend by category and top-N | RR27, RR28, RR30, RR48 | — | Sonnet |
| RG2 | Aged debtors and aged creditors (30, 60, 90, over 90 days) | RR29 | RG1, GLP3 | Sonnet |
| RG3 | Audit history design: an append-only event log on every edit (who, when, why, before, after); `remove_line` becomes a reversal; period close and reopen with a reason; master data changes; an approval mark on large journals and payments; workings on a year-end adjustment | RR40, RR49 to RR52, RR55, RR56 | — | Opus |
| RG3b | Audit history build: the schema, every edit function and MCP tool, the migration of existing books | as RG3 | RG3 | Sonnet |
| RG4 | The import log: each statement or file imported, with its hash, row count, dates and the balance check | RR54 | GLP6 | Sonnet |
| RG5 | Reconciliations: the bank reconciliation for every book type with open items and a monthly sign-off; the VAT control account; the control accounts and suspense at zero | RR31 to RR33 | RG3 | Sonnet |
| RG6 | Director's loan account statement with s455 exposure and beneficial loan flags; dividends checked against distributable reserves at the declaration date | RR21, RR34, RR39 | — | Sonnet |
| RG7 | Management reports: cash flow and runway, a budget held in the book with budget against actual, key figures (gross margin, overheads, debtor and creditor days) | RR44 to RR46 | RG2 | Sonnet |
| RG8 | Partnership and LLP book types: profit shares, partners' or members' capital, current accounts and drawings, the SA800 figures | RR3, RR59 | — | Opus |
| RG9 | Source documents attached to an entry, stored with the saved book, and listed by entry | RR12 to RR14, RR57 | GLP2 | Sonnet |
| RG10 | Retention: a "keep until" date per book and per record kind from the RR-B periods, and a warning before a book is deleted early | RR12 to RR25 | — | Haiku |
| RG11 | The packs: accountant handover by structure, the compliance check pack (each return figure to ledger accounts, entries and documents), lender, insurer, and buyer due diligence | RR59 to RR63 | RG1, RG3b, RG9 | Opus |
| RG12 | Payroll year-end outputs (P60, P11D figures) and CIS deducted (monthly return figures, payment and deduction statements), with `PLAN_MICRO_PAYROLL.md` taking any part it owns | RR8, RR9 | — | Sonnet |
| RG13 | Project tags on lines and a project cost report for grants and R&D claims | RR64 | RG1 | Sonnet |
| RG14 | Provisional lines: a line state in the schema; lines made from recurring direct debits, known transfers (Stripe and PayPal payouts) and tax payments for the days after the last statement; the import matches each statement line to a provisional line and replaces it; reports and exports show the provisional total | — | RG4 | Opus |
| RG15 | Source connectors that the customer authorises and the customer keeps the credentials for: Stripe (a restricted key or a Stripe app), PayPal (the customer's own app), bank feeds through an Open Banking provider with the customer's consent, supplier bills from the customer's mailbox or from the supplier's billing service with the customer's own sign-in; each import goes in the import log | RR54 | RG4 | Opus |
| RG16 | A book as at a date: every report, the trial balance and the workbook export for the lines up to a date, with provisional lines included and marked | — | RG14 | Sonnet |

RG14 to RG16 come from `../PLAN_LOCAL_BOOKS_TOOLKIT.md` (workspace root, operator, 2026-12-03). That plan builds a local stand-in for each one, and for RG3, RG4, RG5 and RG9, in the private repository.

RR10 (auto-enrolment declaration) and RR11 (EC Sales List and Intrastat for Northern Ireland goods) have no task yet; they go here when a customer needs them.

## Product tasks that wait on these

`PLAN_DIYA_GL_PRODUCT.md`'s task table names these in its Follows column: GLP2 follows RG3 (its Undo record is RG3's event log); LDG3 follows RG9; LDG4 follows RG4 and RG5; LDG6 follows RG6 and RG11; LDG9 follows RG10. Its "Records and reports" tables name the RG task each RR row depends on.

## Order

1. RG1, RG3, RG6, RG8, RG10 can start together; RG3 and RG8 are designs that change the schema, so their builds follow their designs.
2. RG2 follows RG1 and GLP3. RG4 follows GLP6. RG9 follows GLP2. RG5 follows RG3. RG7 follows RG2. RG13 follows RG1. RG14 and RG15 follow RG4. RG16 follows RG14.
3. RG11 comes last: each pack is a view over the reports and the history that the tasks before it add.

## Rules for these tasks

- Each report is a function in the engine with a test against an example book, and it reaches the MCP and the product's pages through the same function.
- A change to the book schema states its version and migration, as the part II rows do.
- A report that a regulator receives cites its legal source in the plan row and in the page text.
