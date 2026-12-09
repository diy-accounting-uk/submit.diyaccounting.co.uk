<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl records and reports gaps

## Operator assertions (verbatim)

> From the accounting standards part II work, are there also standard reports that any good accounting system would have available to review, and what audit history would be maintained by a well run finance department? (we'll refine this into reports for PLAN_DIYA_GL_PRODUCT.md), and similarly what would an accounting firm expect from a customer handing over their business information for accounts to be prepared for various small business structures, and what would be needed for an HMRC tax audit?

> please create a separate gaps plan, and add a records and reports section to PLAN_DIYA_GL_PRODUCT.md with the full scope of reasonable reports a business might be asked to produce or a bookkeeper expected to produce or retain

(operator, 2026-12-01)

> For all of these please make sure we are retaining local read and write options including version control options with enough guidance for assistants to use what is available. Write diya-gl gaps to PLAN_DIYA_GL_RECORDS_GAPS.md and plugin gaps to PLAN_DIYA_SUBMIT_LOCAL_PLUGIN.md and have the later versions in PLAN_LOCAL_BOOKS_TOOLKIT.md reference these plance as depemdencies

(operator, 2026-12-03, about the backend features that RG15 and RG17 to RG22 hold)

## Status

Defined 2026-12-01. Its tasks are on `NEXT.md` in wave set crystal (`WAVE_SET_CRYSTAL.md`, boarded 2026-12-09). Not reviewed by `/plan-review-loop` yet; crystal's "Before wave 1" runs that review first.

## The goal

Every report and record in `PLAN_DIYA_GL_PRODUCT.md` section "Records and reports" (RR1 to RR64) comes out of the book, so that the owner, a bookkeeper, an accountant, HMRC or a lender gets it from the book and not from a separate workbook or by hand. This plan holds the work for the rows marked `part` or `gap` there. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## What the book has today

- Reports: `trial_balance` (year, month, VAT quarter, range); `report` (P&L, balance sheet, tax, VAT); `lines` (filtered, grouped); `checks`; `chart`; `book` (registers); the VAT return with its largest lines; the Schedule (fixed assets); PAYE due by tax month (PII8); payroll checks (PII15).
- History: book versions with `undo_book_change`; the filings register with revisions (PII19); prior period adjustments (PII20); `reverseEntry` (`app/lib/diya-gl-edits.js`).
- Documents: `documentReference`, a string (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v4.schema.json`). A book is written as `diya-gl/4` (`app/lib/diya-gl-v4.js`), so a schema change goes into the v4 schema files or a new version.
- Submit keeps the account activity (sign-ins, grants) and the filing receipts outside the book.

## Tasks

| # | Task | Covers | Follows | Model |
|---|---|---|---|---|
| RG1 | The ledger query layer: nominal ledger with running balances, day books, customer and supplier statements, spend by category and top-N | RR27, RR28, RR30, RR48 | — | Sonnet |
| RG2 | Aged debtors and aged creditors (30, 60, 90, over 90 days) | RR29 | RG1, GLP3 | Sonnet |
| RG3 | Audit history design: an append-only event log on every edit (who, when, why, before, after); `remove_line` becomes a reversal; period close and reopen with a reason; master data changes; an approval mark on large journals and payments; workings on a year-end adjustment | RR40, RR49 to RR52, RR55, RR56 | — | Opus |
| RG3b | Audit history build: the schema, every edit function and MCP tool, the migration of existing books | as RG3 | RG3 | Sonnet |
| RG4 | The import log: each statement or file imported, with its hash, row count, dates and the balance check | RR54 | GLP6 | Sonnet |
| RG5 | Reconciliations: the bank reconciliation for every book type with open items and a monthly sign-off; the VAT control account; the control accounts and suspense at zero | RR31 to RR33 | RG3b | Sonnet |
| RG6 | Director's loan account statement with s455 exposure and beneficial loan flags; dividends checked against distributable reserves at the declaration date | RR21, RR34, RR39 | — | Sonnet |
| RG7 | Management reports: cash flow and runway, a budget held in the book with budget against actual, key figures (gross margin, overheads, debtor and creditor days) | RR44 to RR46 | RG2 | Sonnet |
| RG8 | Partnership and LLP book types: profit shares, partners' or members' capital, current accounts and drawings, the SA800 figures | RR3, RR59 | — | Opus |
| RG9 | Source documents attached to an entry, kept as files in `documents/` beside the book, and listed by entry | RR12 to RR14, RR57 | GLP2 | Sonnet |
| RG10 | Retention: a "keep until" date per book and per record kind from the RR-B periods, and a warning before a book is deleted early | RR12 to RR25 | — | Haiku |
| RG11 | The packs: accountant handover by structure, the compliance check pack (each return figure to ledger accounts, entries and documents), lender, insurer, and buyer due diligence | RR59 to RR63 | RG1, RG3b, RG9 | Opus |
| RG12 | The P11D figures for 2026-27, and CIS deducted (monthly return figures, payment and deduction statements). The P60 is `PLAN_MICRO_PAYROLL.md` PR5's; from 6 April 2027 benefits in kind go through payroll | RR8, RR9 | — | Sonnet |
| RG13 | Project tags on lines and a project cost report for grants and R&D claims | RR64 | RG1 | Sonnet |
| RG14 | Provisional lines: a line state in the schema; lines made from recurring direct debits, known transfers (Stripe and PayPal payouts) and tax payments for the days after the last statement; the import matches each statement line to a provisional line and replaces it; reports and exports show the provisional total | — | RG4 | Opus |
| RG15 | Source connectors that the customer authorises and holds the credentials for: Stripe (a restricted key), PayPal (the customer's own app), supplier bills from the customer's mailbox. Each connector runs on the person's computer with credentials the person holds, and writes its source files and import log entries beside the book. The engine function `pull_source` takes no credential as input: on the person's computer it reads the credential from the environment or a file the person keeps outside the book; on the server the hosted tool gives the handler the account's stored credential. Hosted: `pull_source` (same name and input as the engine function); `connect_source` answers a link to a Submit page where the person gives the key or the app's credentials, so no credential is a tool input; the server holds the account's consents. On the server the mailbox source is the person's forwarding rule to the book's inbound address (RG19), because a hosted read of a Gmail mailbox needs Google's restricted-scope security assessment. The inbound address sends a forwarding confirmation message on to the account's email address, because Gmail confirms a forwarding address by a message to that address. | RR54 | RG4 | Opus |
| RG16 | A book as at a date: every report, the trial balance and the workbook export for the lines up to a date, with provisional lines included and marked | — | RG14 | Sonnet |
| RG17 | Statement import completed: GLP6's importer (S1 and S4) gains the Excel format and writes an RG4 import log entry for each import; the same function runs on the person's computer and in the Submit records page. Hosted: `import_statement` answers a link to the Submit records page, as `upload_book_link` does (`submit:mcp/lib/hosted-write-tools.js:569`); the page runs the importer on the person's file in the browser, as it reads a book today (`submit:web/public/records.page.js` with `submit:web/public/lib/books-bundle.js`), and saves the account's book as its next version. | RR54 | GLP6, RG4 | Opus |
| RG18 | Matching, on GLP1's stored match and saved rules: payouts to bank lines, invoices to payments, duplicates, and a suggested label with a confidence for each unlabelled line from the book's own history; one deterministic engine function, run locally or on the server; the rules it learns go into GLP1's saved rules in the book, which both runs read. RG14's import replaces a provisional line with its statement line. Hosted: `match_lines` and `suggest_labels` (same names and inputs as the engine functions). | RR31 | GLP1, RG4 | Opus |
| RG19 | Documents into the book: an inbound email address for each book on the server, and a folder import on the person's computer; each document is attached to its line (RG9), its invoice fields are read, and the document stays a file beside the book (`documents/`). Hosted: `attach_document` (same name and input as the engine function; the input names a file already in `documents/` and the line's entry number) and `book_inbox_address`. On the server each document is kept under the book's own key prefix in the account, outside the 2 MB limit on a stored book (`submit:app/functions/diyaGl/diyaGlPut.js:308`). | RR12 to RR14 | RG9, RG17 | Opus |
| RG20 | Portable history: the account's book versions (RG3b) export to and import from a git repository or a `.diya-gl-history/` folder, so a book moves between the account and a local repository with its history. The server gives and takes the versions as one file, which the person downloads and uploads on the Submit records page; the `diya-gl` CLI turns that file into the git repository or `.diya-gl-history/` and back, so the CLI needs no Submit sign-in. | RR49, RR50 | RG3b | Sonnet |
| RG21 | Scheduled checks: month-end readiness (a statement missing, a reconciliation difference, provisional lines to refresh) as engine functions that run locally, and a server schedule that runs them for a saved book and emails an alert only to an account whose setting for it is on, as the due reminders do (`submit:app/functions/account/accountSettingsPut.js:48`, `submit:app/functions/account/dueListReminders.js`). Hosted: `month_end_status` (same name and input as the engine function). | RR31 to RR33 | RG5, RG14 | Sonnet |
| RG22 | Book links from Submit: a Submit route serves a saved book at a short-lived signed URL on the Submit host, answered with `submit:app/lib/diyaGlCors.js`. diya-gl.co.uk's `web/diya-gl.co.uk/public/link-hosts.js` allows `submit.diyaccounting.co.uk` and the ci Submit hosts (`nonProdConnectSrc` in `infra/main/resources/diya-gl-security-headers.json`) for `?book=`; `localhost` stays allowed for a book served from the person's computer, and the `#book=` link stays. Hosted: `open_book_link` gives the Submit link. | — | — | Sonnet |

RG14 to RG22 come from `../PLAN_LOCAL_BOOKS_TOOLKIT.md` (workspace root, operator, 2026-12-03). That plan builds a local stand-in for each one, and for RG3, RG4, RG5 and RG9, in the private repository.

Hosted tools for assistants (follows RG15 and RG17 to RG22): a paragraph in `PROD_HOSTED_INSTRUCTIONS` (`submit:mcp/lib/hosted-tools.js`), and entries for `find_help` and `book_format`, name where a person's records live (a directory on disk, a git repository, the account) and which hosted tool reads or writes each.

RR10 (auto-enrolment declaration) and RR11 (EC Sales List and Intrastat for Northern Ireland goods) have no task yet; they go here when a customer needs them.

## Product tasks that wait on these

`PLAN_DIYA_GL_PRODUCT.md`'s task table names these in its Follows column: GLP2 follows RG3 (its Undo record is RG3's event log); LDG3 follows RG9; LDG4 follows RG4 and RG5; LDG6 follows RG6 and RG11; LDG9 follows RG10. Its "Records and reports" tables name the RG task each RR row depends on.

## Order

1. RG1, RG3, RG6, RG8, RG10, RG12 and RG22 can start together; RG3 and RG8 are designs that change the schema, so their builds follow their designs.
2. RG2 follows RG1 and GLP3. RG4 follows GLP6. RG9 follows GLP2. RG5 follows RG3b. RG7 follows RG2. RG13 follows RG1. RG14, RG15 and RG17 follow RG4. RG16 follows RG14. RG18 follows GLP1 and RG4. RG19 follows RG9 and RG17. RG20 follows RG3b. RG21 follows RG5 and RG14.
3. RG11 comes last: each pack is a view over the reports and the history that the tasks before it add.

## Rules for these tasks

- Each report is a function in the engine with a test against an example book, and it reaches the MCP and the product's pages through the same function.
- A change to the book schema states its version and migration, as the part II rows do.
- A report that a regulator receives cites its legal source in the plan row and in the page text.
- Each feature keeps a local path. The book files (`book.toml`, `lines.jsonl`, the import log, `documents/`) can be read and written on the person's computer, and the engine function behind a server feature also runs there.
- Each feature keeps a version control path: a git repository or `.diya-gl-history/` on the person's computer, and the account's versions on the server (RG20 moves a book between them).
- A new hosted tool that runs an engine function on the server calls that tool's handler from `app/lib/mcp/diya-gl-tools.js`, as `submit:mcp/lib/book-read-tools.js` does for a read and `submit:mcp/lib/hosted-write-tools.js` does for a write (saved as the book's next version). Each new hosted tool joins `HOSTED_TOOL_NAMES` and `PROD_HOSTED_TOOL_NAMES` in `submit:mcp/lib/hosted-tools.js` with its feature. Each input property key matches `^[a-zA-Z0-9_.-]{1,64}$` (`submit:mcp/test/tool-schema-keys.test.js`).
- Each feature is described for assistants: `book_format` and `find_help` name, for each client (local MCP server, hosted connector, CLI), which path exists and where the files go.
