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

Defined 2026-12-01. RG3, the design, is done (the RG3 design section below). Its other tasks landed with wave set crystal: the engine halves in diya-gl 1.2.114 (spreadsheets PR #241), the Submit halves on prod (PR #935, prod-42ca648, 2026-12-10). Open: RG19's Submit part, parked by the operator to the next set (2026-12-10), and RG22's prod proof from the operator's own account; both are on `NEXT.md`. Reviewed by `/plan-review-loop` on 2026-12-09: clean at round 3. The RG3 design section below closed its review loop at round 3 with four defect fixes applied (2026-12-09); the RG8 design section is clean at its round 2. RG3b and RG8 build from them.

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

## RG3 design: audit history

The history is a list of events in `book.toml`, written by one engine function. Every reader, writer, store and version already carries `book.toml`. The account keeps 30 versions and deletes the oldest (`submit:app/functions/diyaGl/diyaGlPut.js:226`), so the log goes in the book. Paths are in spreadsheets unless they start `submit:`; lines are `origin/main` on 2026-12-09.

### What exists to reuse

| Mechanism | Where | Use in RG3 |
|---|---|---|
| `enteredEdit` stamps `enteredBy` and `enteredDate` | `app/lib/diya-gl-edits.js:743` | Stays; `recordedEdit` calls it for a line edit |
| `reverseEntry` with a reason | `app/lib/diya-gl-edits.js:687` | `removeLine` calls it for a posted line |
| The filing lock | `app/lib/diya-gl-filings.js:162` (`lockingFiling`), `:220`, `:249`, `:269` | A period close locks the same way |
| `edit_lines`, the one edit path of the local and hosted MCP | `app/lib/mcp/diya-gl-tools.js:308`; `submit:mcp/lib/hosted-write-tools.js:121` | Calls `recordedEdit` for line edits and book edits |
| The books page commit points: `commit`, `commitBook`, `undoLastEdit` | `web/diya-gl.co.uk/public/shell.js:1616`, `:1679`, `:1703` | Each calls `recordChange` |

### Schema additions

RG3b's fields go into the v4 schema files (`diya-gl-book-v4.schema.json`, `diya-gl-lines-v4.schema.json`), as optional fields. W1's GLP1 adds its fields to the same v4 files (branch `claude/apex-glp1`), so W1 opens no new version. The format stays `diya-gl/4`, so `SCHEMA_VERSIONS`, the stamped marker and the migrations do not change.

| File | Field | Type | Holds |
|---|---|---|---|
| book | `diya-gl:history` | array of events, last in property order (after `tax`) | The log; an event appends at the file end, so a git diff is clean |
| book | `diya-gl:periodCloses` | array of `{periodStart, periodEnd, closedDate, reason}` | The closes that are current |
| book | `diya-gl:controls.approvalThreshold` | number, optional | The amount at and above which a journal or a payment needs an approval |
| lines | `diya-gl:approvedBy`, `diya-gl:approvedDate` | string, date | The approval mark |
| lines | `diya-gl:workings` | string | The calculation behind a journal line, for example a year-end adjustment |

`canonicalBookToml` (`app/lib/diya-gl-canonical.js:411`) writes each event as a `[["diya-gl:history"]]` block. Today an object inside an array prints as `"[object Object]"` (`tomlScalar`, `:261`), a number with no schema type prints to two decimals (`formatNumber`, `:123`), and a Date prints as its day (`formatDate`, `:136`). So the event's `lines` and `book` arrays print inline: an object as an inline table with its keys sorted, a number as `String(n)`, a Date as a date, a string quoted. `tomlString` (`:257`) escapes newlines, tabs and the other control characters, because a reason or workings can hold them.

### The event record

| Field | Type | Holds |
|---|---|---|
| `seq` | integer ≥ 1 | The last `seq` + 1 |
| `at` | string, ISO 8601 UTC date-time | When; a quoted string, so the canonical writer keeps the time |
| `by` | string | Who (see "Who" below) |
| `via` | string | `books-page`, `mcp`, `cli`, `hosted:<client kind>` |
| `op` | string | The engine edit name (`addSaleLine`, `setDividend`, `closePeriod`, …), `restore` for an undo, or on the books page the undo label |
| `tool` | string, optional | The MCP tool name |
| `reason` | string | Why; required for the ops named below the table, optional for the others |
| `lines` | array of `{entryNumber, change, before?, after?}` | `change`: `added` (no before or after; the line is in `lines.jsonl`), `changed` (the changed fields only), `removed` (the whole line in `before`) |
| `book` | array of `{path, before?, after?}` | JSON Pointer to the changed object key; arrays and scalars compare whole; an absent value is omitted (TOML has no null) |
| `restoredVersion` | integer, optional | The account version that an undo restored |

The book diff leaves out `diya-gl:history` and the provenance stamps that `stampBook` writes (`app/lib/provenance.js:69`). The line diff leaves out `enteredBy` and `enteredDate`, because `at` and `by` record them.

The engine refuses `reverseEntry`, `removeLine` (RR51), `closePeriod` and `reopenPeriod` (RR52) without a reason. Master data changes (RR55) are book changes, so each writes an event with its before and after: the chart and the VAT settings on the books page (`commitBook`), a counterparty register's edits that GLP3 adds, and a hand edit through git or `.diya-gl-history/`.

### Engine API (new `app/lib/diya-gl-history.js`)

- `recordChange({ before: {book, lines}, after: {book, lines}, op, by, via, reason?, tool?, at?, restoredVersion? })` returns `{book, lines}`. `after.book` gets the event appended to the history of `before.book`. It removes the approval mark from a line that is added or whose figure changed, except when the op is `approveEntry` or `restore`. An added line is included because a reversal copies the whole line (`mirrorOf`, `diya-gl-edits.js:659`) and each add tool takes every line field. If the diff is empty, it writes no event.
- `recordedEdit(edit, book, lines, params, { by, via, reason?, tool?, at? })` returns `{book, lines}`. It runs the edit: an array returned is the new lines, stamped through `enteredEdit`; an object returned is the new book. Then it calls `recordChange`. The event's `reason` is the option's, else `params.reason`.
- `historyOf(book, { from?, to?, entryNumber?, op? })` returns the events.
- `yearEndAdjustments(book, lines)` (RR40) returns each journal entry that is `adjusting` or has `diya-gl:reverseOn`, with its date, reason, accounts, amount, workings, reverse date and approval.

### Edit changes

| Function | File | Change |
|---|---|---|
| `removeLine` | `diya-gl-edits.js:232` | It needs a `reason`. A posted line (`postingStatus` absent or `posted`) is reversed through `reverseEntry`. Any other line (`proposed`, `cancelled`), and a line that `mirrorOf` (`:641`) cannot mirror, is removed, and the event keeps the whole line. The lock check and the opening-line refusal stay |
| `addJournalEntry` | `:529` | Optional `workings`, written to each line as `diya-gl:workings` |
| `approveEntry` (new, line edit) | `diya-gl-edits.js` | `{entryNumber, approver}` marks the line, or every line of its journal entry. It refuses a line that has an approval. It changes no figure, so a lock does not refuse it |
| `setEntryWorkings` (new, line edit) | `diya-gl-edits.js` | `{documentReference, workings}`; a lock does not refuse it |
| `closePeriod`, `reopenPeriod` (new, book edits) | `diya-gl-filings.js` | A close is inside the book's period and overlaps no current close; a reopen removes it; the history keeps both |
| Lock | `diya-gl-filings.js:162`, `:220` | `lockingFiling` and `firstOpenDayFor` read a new `locksOf(book)`: the filings plus the closes as kind `close`. Add `close` to `KIND_NAMES` (`:36`) and to `COVERS` (`:142`) with `accountsPeriodCovers` |

### Who

| Path | `by` | `via` |
|---|---|---|
| Hosted connector | `account owner`, or `practice` when the session has a `clientId` | `hosted:<session.client>` (`submit:mcp/lib/book-tools.js:71`) |
| Books page | `signedInName()`, else `books page` (`edits.js:144`) | `books-page` |
| Local MCP `edit_lines` | its `author` input, default `diya-gl MCP server` (`diya-gl-tools.js:306`) | `mcp`, or the `via` input |
| CLI `diya-gl edit` | `--by`, which is required | `cli` |

The activity record keeps the hashed user of a hosted save (`submit:app/functions/diyaGl/diyaGlPut.js:422`).

### How each path writes the event

- **Hosted edit (submit u2-write).** `applyEdits` (`hosted-write-tools.js:121`) passes `author`, `via`, `tool` and each edit's `reason` to `edit_lines`, whose book carries the event into the saved zip. `undoBookChange` (`:522`) reads the target version and calls `recordChange` with the open book as `before`, the target as `after`, op `restore` and `restoredVersion`, so the current history stays. It saves the result through `diyaGlZipOf` (`book-tools.js:372`) and no longer puts the old bytes (`:545`).
- **Local edit.** The local MCP `edit_lines` calls `recordedEdit` for every edit, line or book (`diya-gl-tools.js:327`). A new CLI subcommand, `diya-gl edit <bookDir> --edit <name> --params <json> --by <name> [--reason <text>]` (`app/bin/edit.js`, added to `SUBCOMMANDS` in `diya-gl/bin/diya-gl.js:15`, to `bin` in `diya-gl/package.json:14` and to `ENTRY_POINTS` in `diya-gl/scripts/engine-closure.mjs:14`, which decides what the package ships), loads the folder with `loadDiyaGlData`, runs `recordedEdit` and writes both files back canonically. The README tells an assistant to commit a git folder with the event's reason as the message. A hand edit writes no event; git or `.diya-gl-history/` (RG20) records it.
- **Books page.** `commit` and `commitBook` (`shell.js:1616`, `:1679`) call `recordChange` with the state they replace, the undo label as `op` and the edit's reason: the reason a delete asks for, or the reason a reversal carries (`edits.js:191`). `undoLastEdit` (`:1703`) calls it with the current state as `before` and op `restore`, so the history stays. Every page change, a helper's plan and a business detail included, takes one of these three paths. `edits.js` keeps `entered` (`:148`) for the stamps.
- **New book, roll forward.** The history starts empty; the prior year's stays in its own book.

### Tools

| Tool | Where | Notes |
|---|---|---|
| `edit_lines` gets `approveEntry`, `setEntryWorkings`, `closePeriod` and `reopenPeriod`, an optional `reason` per edit, `via` and `tool` | `diya-gl-tools.js:66-87`, `:526` | `BOOK_EDIT_NAMES` (`:87`) and its one reader (`:326`) go, because `recordedEdit` tells a book edit by its return type. RG8's `setPartners` (s3-schema, after s2-schema) then joins `EDITS` only |
| `history` (local, read) | `diya-gl-tools.js` | Its `kind` is `events` or `adjustments` |
| `remove_line` needs `reason` and reverses | `hosted-write-tools.js:391` | Change the description and the annotation to `CHANGES_OUTSIDE_UNDOABLE`. `REMOVES_OUTSIDE` then has no user: remove its import here (`:25`) and in `prod-tool-answers.test.js:18` |
| Optional `reason` on each other hosted write tool | `hosted-write-tools.js:264` (`editTool`), `:187` (`addLineTool`, which takes `reason` out of the fields before `lineOfInput`), `:220`, `:242` | `add_journal_entry` also gets `workings`. `addLineTool` adds `diya-gl:approvedBy` and `diya-gl:approvedDate` to `leaveOut` (`lineInputSchema`, `:175`), because `recordChange` removes them from an added line |
| `close_period`, `reopen_period`, `approve_entry` | `LINE_EDIT_TOOLS` in `hosted-write-tools.js:268` | Each joins `HOSTED_TOOL_NAMES` and `PROD_HOSTED_TOOL_NAMES` through `LINE_EDIT_TOOL_NAMES` (`hosted-tools.js:79`, `:118`) and joins `CHANGE_TOOLS` (`diyaGlPut.js:60`) |
| `book_history` (hosted, read) | `submit:mcp/lib/book-read-tools.js`, as `diyaGlRead("history")` | A commit of its own in u2-read, which owns `hosted-tools.js` and the tool counts. Add it to `HOSTED_TOOL_NAMES` (`:28`) and `PROD_HOSTED_TOOL_NAMES` (`:96`) |

Each of the four new prod tools also needs these, or the submit tests fail:
- its name in the prod tool lists of `mcp/test/hosted-tools.test.js:163`, `mcp/test/server-json.test.js:51`, `mcp/test/prod-tool-answers.test.js:320` (its annotation at `:361`) and `app/system-tests/mcpHosted.system.test.js:153`, and the count at `app/unit-tests/functions/mcpHttpAnonymous.test.js:101`;
- its name on `web/public/mcp.html` (`app/unit-tests/functions/mcpServerCard.test.js:46`);
- two prompts that expect it in `mcp/test/fixtures/golden-prompts.json` (`mcp/test/tool-descriptions.test.js:43`);
- a description that passes `mcp/test/tool-descriptions.test.js:53`.

u2-read owns these files and the counts. u2-write puts its three names in them as a commit of its own, which the integrator merges after u2-read.

### Migration

None. The new fields are optional in v4. A book without them has an empty history and no closes, and no figure changes. Stored versions stay as they are. RG20 brings earlier versions into git or `.diya-gl-history/`.

### Checks (`app/lib/book-checks.js:938`)

- `history-sequence` fails when `seq` has a gap or the order is wrong, or when `at` goes back in time.
- `large-unapproved` warns about a journal entry (its total debits) or a bank payment (`C`) at or above `approvalThreshold` that has no approval mark. It passes when the book sets no threshold.

### Tests RG3b writes

| Test | Proves |
|---|---|
| `app/test/diya-gl-history.test.js` | The diff for add, change, remove and a book path; `seq`, `at`; no event for no change; the required reasons; the reason from `params`; approval cleared by a figure change; `yearEndAdjustments` |
| `app/test/diya-gl-edits-remove.test.js` | A posted line reverses; a proposed or unmirrorable line goes with the whole line in the event; a locked line is refused |
| `app/test/diya-gl-filings-close.test.js` | A close locks; a reopen unlocks; an overlap is refused; `firstOpenDayFor` reads closes |
| `app/test/diya-gl-schema-history.test.js` | A v4 fixture without the fields loads with an empty history and an equal `report.json`; the canonical TOML round trip with history (a reason with a newline, a rate, a date) is exact |
| `app/test/mcp-edit-lines-history.test.js` | `edit_lines` writes one event per edit, `via`, `tool` and `author` included |
| `app/test/diya-gl-edit-bin.test.js` | `diya-gl edit` on a temporary directory writes both files and the event |
| The book checks tests | `history-sequence`, `large-unapproved` |
| `submit:mcp/test/hosted-write-tools.test.js` (`:83`, `:84`, `:97`, `:146`, `:246`, `:486`) | The new names; `remove_line` needs `reason`, reverses and has the new annotation; undo keeps the history and adds `restore` |
| `submit:mcp/test/prod-tool-answers.test.js:363` | `remove_line`'s new annotation |
| `submit:behaviour-tests/mcpHosted.behaviour.test.js:466` | `remove_line` sends a reason, and the line count rises by the reversal's lines |
| `submit:app/unit-tests/functions/diyaGlPut.test.js` | The three new change tools are accepted |

### The split of s2-schema between two agents

| Agent | Owns | Gate |
|---|---|---|
| A: engine | The v4 schemas and `diya-gl-docs.md`, `diya-gl-schema.js`, `diya-gl-canonical.js`, `diya-gl-history.js`, `diya-gl-edits.js`, `diya-gl-filings.js`, `diya-gl-engine.js` exports, the first four tests, and the existing tests that call an engine edit directly (`diya-gl-edits-*.test.js`, `diya-gl-edit-recalc.test.js`, `diya-gl-filings.test.js`, `app/test/support/book-generators.js`) | These tests |
| B: callers | `app/lib/mcp/diya-gl-tools.js`, `app/bin/edit.js`, `diya-gl/bin/diya-gl.js`, `diya-gl/bin/diya-gl-edit.js`, `diya-gl/package.json`, `diya-gl/scripts/engine-closure.mjs`, `web/diya-gl.co.uk/public/edits.js` and `shell.js` (a reason input on delete at `:2818`; the three commit points), `app/lib/book-checks.js`, `app/bin/build-diya-gl-spec.js` (the two checks join `CHECK_DESCRIPTIONS` at `:236`, because the build refuses an undescribed check at `:370`), `web/diya-gl.co.uk/public/spec.html` (rebuilt with `npm run build:diya-gl-spec` after it merges A, `app/test/diya-gl-spec-page.test.js:37`), `examples/parity/*/bookchecks.json` (refreshed with `npm run parity:refresh` for the parity gate, `.github/workflows/test.yml:698`), `diya-gl/README.md` (`:316`, and the guidance for git and local files), the other tests, `app/test/diya-gl-package.test.js` (`:56`, `:72`), and the existing tests that reach an edit through `edit_lines` or the books page (`diya-gl-mcp.test.js`, the `web/browser-tests/diya-gl-*-edits` and `diya-gl-ltd-warnings` browser tests) | Its tests after it merges A's branch |

B codes against the API above at once and merges A's branch before its gates.

### Open assumptions

1. The history goes in `book.toml`, so the 2 MB limit for a stored book (`diyaGlPut.js:308`) applies to the compressed zip, history included.
2. A hosted event names the role (`account owner`, `practice`), and does not name the person.
3. u2-write builds against a diya-gl release that carries s2-schema.
4. A period close is a lock that the owner sets. It does not change the filing lock or the revision path.

## RG8 design: partnership and LLP book types

Paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`; line numbers are `origin/main`, 2026-12-09.

### The shape

A partnership book and an LLP book are Self Employed (`se`) books with one new entity field, `diya-gl:businessStructure`. The product stays `SelfEmployed`, so `calculateSeCells` (`app/lib/calculators/se.js:1067`), VAT and the export run unchanged. A book without the field is a sole trader's, so no migration. A new product would need a package: `SCHEMA_PRODUCT_NAMES` (`app/lib/xlsx-exporter.js:2228`) and `calculateFromDiyaGl` (`app/lib/diya-gl-calculator.js:34`) use the four packaged products.

| `businessStructure` | Adds | Basis |
|---|---|---|
| absent or `soleTrader` | nothing | cash by default |
| `partnership` | partners register, allocation, SA800 figures, partners' accounts | cash or accrual |
| `llp` | the same, plus designated members and the members' interests statement | accrual only, because ITTOIA 2005 s25B Condition B makes an LLP's trade an excluded trade for the cash basis |

### Tax year

The SA800 figures are for the accounting period that ends in the tax year. A book whose period ends from 6 April 2025 to 5 April 2026 fills the SA800 2026 boxes (tax year 2025-26). Sources: SA800(TP) 2026 and SA800(PS) 2026 on gov.uk. Since 2024-25 each partner's SA104F apportions to the tax year.

### Schema additions (s3-schema)

All fields are optional and go into the current schemas in place, as the loan register did (`fdbb82599`).

| Where | Field | Rule |
|---|---|---|
| `entityInformation`, after `diya-gl:product` (book-v4:143) | `diya-gl:businessStructure` | enum `soleTrader`, `partnership`, `llp` |
| top level, beside `members` (book-v4:1180) | `partners[]` | partnership and LLP books only |
| `partners[]` | `partnerID`, `name` | required; lines name `partnerID` |
| | `profitShare` | required, 0 to 100, the share of the residual profit |
| | `salary` | the prior share for the whole period, 0 or more |
| | `interestOnCapitalRate` | percent a year on `capitalOpening` |
| | `capitalOpening`, `currentOpening` | numbers; `currentOpening` can be negative |
| | `appointedDate`, `ceasedDate` | dates |
| | `utr`, `nino`, `addressLine`, `postcode` | `^[0-9]{10}$`; the existing NINO pattern; for SA800(PS) boxes 6, 8 and 10 |
| | `designatedMember` | boolean, LLP only |
| | `capitalClass` | enum `debt`, `equity`, default `debt`, LLP only |

The lines schema gets `diya-gl:partnerID` beside `diya-gl:memberID` (lines-v4:427). It names the partner of a `DL` bank line: money out (`C`) is drawings, money in (`D`) is capital introduced. `DL` already holds a sole trader's drawings (`app/lib/scenario-extractor.js:712`).

`app/lib/diya-gl-schema.js`:
- `validateLines` (277): a `partnerID` names an entry in `partners[]`, with the same pattern as `memberIDs` (284, 304).
- `validateBook` (206): a `partners` register needs `businessStructure` set to `partnership` or `llp`.

The edit is `setPartners(book, lines, { partners })` in a new `app/lib/diya-gl-edits-partnership.js`, with the same shape as `setMembers` (`app/lib/diya-gl-edits-ltd.js:155`). It replaces the register, refuses a sole trader's book, and validates the book and lines. The module exports `PARTNERSHIP_BOOK_EDITS`. `app/lib/mcp/diya-gl-tools.js` adds it to `EDITS` (68; RG3b removes `BOOK_EDIT_NAMES` in W2, and `recordedEdit` tells a book edit by its return type), and adds `businessStructure` to the local `new_book` input schema (451). `newBook` (211) already passes its params to `buildNewBook`.

### Engine (s3-llp)

**New book.** `buildNewBook` (`app/lib/diya-gl-new-book.js:168`) takes `businessStructure`. Only `se` takes it. An LLP gets accrual; the book starts with `partners: []`.

**Calculator.** A new `app/lib/calculators/partnership.js` exports `partnershipSheets(book, lines, cells)`. It reads the full cells of `calculateSeCells`, as `se-derivations.js` does. `calculateSeResults` (`se.js:1882`) adds its sheets for a partnership or an LLP; a sole trader's results keep their shape.

| Sheet | Keys |
|---|---|
| `SA800 Trading` | box ids `3.1` to `3.115` |
| `Partnership Statement` | `1`, `2`, `3`, `11`, `11A`, `12`, `24`, `24A`; `<partnerID>:6` to `:10` and `<partnerID>:11`, `:11A`, `:12`, `:24`, `:24A` |
| `Partners' Accounts` | `<partnerID>:` opening capital, opening current, salary, interest, share, introduced, drawings, closing capital, closing current |
| `Members' Interests` (LLP) | the rows below |

The box map is a new `app/data/hmrc/sa800-boxes.json`, keyed by tax year. SA103F cells come from `app/data/hmrc/sa103-mtd-mapping.json`, except boxes 32 to 45: the mapping file lists only 44, so they are `SE Full` O66 to O118, on the rows of boxes 17 to 30 (D66 to D118). Box numbers are from SA800 2026 and the SA850 notes 2026 (gov.uk, "Partnership Tax Return (SA800)").

| SA800 | Source |
|---|---|
| 3.1, 3.2, 3.4, 3.5, 3.9 | name, description, period start and end, accrual basis |
| 3.13A, 3.14, 3.14A, 3.16, 3.16A, 3.18, 3.18A, 3.18B, 3.20 | SA103F 49, 52, 50, 51, 52.1, 54, 53, 53.1, 55 + 56 |
| 3.15A, 3.17, 3.21; 3.22, 3.23 | box 59 split by the Schedule's pool totals; 57, 59 |
| 3.29, 3.50 | 15; 16 + 75 (75 is the grants, `Profit & Loss Account` B11) |
| 3.46, 3.47, 3.51 to 3.55, 3.57 to 3.63 | 17, 18, 19, 21, 22, 23, 20, 24, 28, 27, 25, 26, 29, 30 |
| 3.30, 3.31, 3.33 to 3.37, 3.39 to 3.45 | 32, 33, 34, 36, 37, 38, 35, 39, 43, 42, 40, 41, 44, 45 |
| 3.48, 3.56, 3.32, 3.38 | 0 |
| 3.49 | 3.29 − 3.46 − 3.47 − 3.48 |
| 3.64, 3.65, 3.66 | 3.51 to 3.63 (31 − 17 − 18); 3.49 + 3.50 − 3.64, which equals B39; 46 |
| 3.67 to 3.72 | 60, 59, 61, 57, 62, 63 |
| 3.73, 3.82 | 3.65 + 3.69 − 3.72; 71 |
| 3.24, 3.25, 3.26 | 3.29 + 3.50 + 3.67 + 3.68 − 3.71; 3.46 + 3.47 + 3.48 + 3.64 − 3.66 + 3.70; 3.24 − 3.25, which equals 3.73 |
| 3.83, 3.84 | 3.73 when it is a profit, else 0; the loss, else 0 |
| 3.97 | the CIS deducted on the sales lines dated in the tax year (6 April to 5 April) that the period ends in, as a positive figure (SA850: 3.97 is for the tax year) |
| 3.111 to 3.115 | the `Partners' Accounts` totals |

The person fills 3.7, 3.8, 3.98, 3.117 and the balance sheet boxes 3.99 to 3.110; a later task can fill those from an SE trial balance. When the period does not cover the whole tax year, the person adds to 3.97 the CIS deducted on lines in the other book.

**Allocation** (ITTOIA 2005 s850):
1. Split the period at each `appointedDate` and the day after each `ceasedDate` in it; each part takes the profit by days.
2. In each part, the partners present take salary and interest on `capitalOpening`, prorated by days, then the remainder in their `profitShare` ratios.
3. Round each share to the penny. The difference goes to the first partner in register order with the largest share.
4. Run it two times. The accounting profit (`Profit & Loss Account` B39) goes to the partners' accounts and 3.112. Boxes 3.83, 3.82 and 3.84 go to boxes 11, 11A and 12.
5. For the statement only (s850A, and s850B for a loss): when the total is a profit and a partner's share is a loss, that partner gets nil. The others' profits go down in proportion; the mirror rule applies to a loss.
6. Boxes 24 and 24A use the ratios of the box 11 or box 12 shares.

**Partners' accounts.** Closing current = opening current + accounting share − drawings. Closing capital = opening capital + capital introduced. 3.111 is the sum of the openings, 3.112 the accounting profit, 3.113 the capital introduced, 3.114 the drawings, and 3.115 = 3.111 + 3.112 + 3.113 − 3.114.

**LLP members' interests** (the LLP SORP; FRS 102 Section 1A or FRS 105 as applied to LLPs by SI 2008/1913). The members' agreement divides the profit automatically, so all of it is members' remuneration charged as an expense. The statement gives each member and the total:
- profit before members' remuneration and profit shares; remuneration charged as an expense; profit available for discretionary division (nil);
- loans and other debts due to members: `debt` capital plus a current account in credit;
- members' other interests: `equity` capital;
- amounts due from members: a current account in debit, shown in debtors;
- total members' interests = the first two less amounts due from members, with the opening, remuneration, introduced, drawings and closing figures;
- the designated members.

**Report.** `reportSections` (`app/products/se/report.js:34`) sees the `SA800 Trading` sheet. It then drops the SA103S, SA103F and Income Tax Calculation sections, because personal tax is on each partner's return. It adds SA800 trading, the statement (a block for each partner), the partners' accounts and the LLP's members' interests. `report` shows them, so RG8 needs no new read tool.

**Checks** in `SE_PRODUCT_RULES` (`app/lib/book-checks/se.js:688`): two or more partners on every day; the shares of the partners present total 100; each `DL` line names a partner; a UTR for each partner (warning); an LLP has two designated members (LLP Act 2000 s8) and accrual; a warning when `sa800-boxes.json` lacks the book's tax year.

**Roll forward.** `rollForward` (`app/lib/diya-gl-roll-forward.js:657`) writes each partner's closing balances as the next openings and drops partners who left. `rollForwardChecks` (954) compares the two.

### Hosted tools (submit u2-write)

- `submit:mcp/lib/hosted-write-tools.js`: add `set_partners` to `LINE_EDIT_TOOLS` (268) beside `set_members` (430), with a zod input that has the register's fields. It joins `HOSTED_TOOL_NAMES` and `PROD_HOSTED_TOOL_NAMES` through `...LINE_EDIT_TOOL_NAMES` (`submit:mcp/lib/hosted-tools.js:79` and `:118`).
- The same file: `new_book` gets an optional `businessStructure` enum (input 598), and `newBook` (507) passes it on.
- `submit:app/functions/diyaGl/diyaGlPut.js` `CHANGE_TOOLS` (60): add `set_partners`.
- `submit:web/public/records.page.js` `changeText` (64): `set_partners` shows `records.change-partners`, "The partners or members changed by an assistant".
- The diya-gl package that u2-write pins needs `setPartners` (s3-schema) and `buildNewBook`'s `businessStructure` (s3-llp), so u2-write packs the spreadsheets set branch after W3 merges. Submit W2 already waits for spreadsheets W4, because u2-write also wraps RG17 and RG18.
- Riders: the Welsh string in u2-record (owner of `i18n/cy.toml`); the `PROD_HOSTED_INSTRUCTIONS` sentence (`hosted-tools.js:166`) and `mcp.html` (241) in u2-read.

### Tests

| Batch | File | Proves |
|---|---|---|
| s3-schema | `app/test/diya-gl-schema.test.js` | the register and the field validate; an unknown `partnerID` fails; a register on a sole trader's book fails |
| s3-schema | new `app/test/diya-gl-edits-partnership.test.js` | replace; refuse a sole trader's book and a dropped partner a line names |
| s3-schema | new `app/test/mcp-partnership.test.js`, like `mcp-ltd.test.js` | `edit_lines` runs `setPartners` as a book edit; `new_book`'s input lists `businessStructure` (`buildNewBook` takes it in s3-llp) |
| s3-llp | `app/test/diya-gl-new-book.test.js` | partnership and LLP books, also through `new_book`; the LLP uses accrual; `bst`, `taxi` and `ltd` refuse |
| s3-llp | new `app/test/partnership-calculator.test.js`; fixture `app/test/fixtures/partnership/` (60/40 with a salary, a third partner who joins in the year, drawings, capital lines, a grant and a CIS line) | each box follows the map; 3.65 equals B39; 3.26 equals 3.73; the partners' box 11 total is box 11; s850A; 3.115; the LLP totals |
| s3-llp | `app/test/book-checks-se.test.js`, roll forward and report tests | each rule; the roll; the sections, a sole trader's report unchanged |
| u2-write | `mcp/test/hosted-write-tools.test.js`, `prod-tool-answers.test.js`, `fixtures/golden-prompts.json`, `app/system-tests/mcpHosted.system.test.js` | input, annotation, a prompt that picks it, a saved version |
| u2-read | `mcp/test/hosted-tools.test.js`, `server-json.test.js` | the tool counts |

### Batches

| Batch | Model | Files |
|---|---|---|
| s3-schema | Sonnet | `diya-gl-book-v4` and `diya-gl-lines-v4` schemas, `diya-gl-docs.md`, `diya-gl-schema.js`, new `diya-gl-edits-partnership.js`, `app/lib/mcp/diya-gl-tools.js`, their tests |
| s3-llp | Opus | `diya-gl-new-book.js`, new `calculators/partnership.js`, `calculators/se.js` (`calculateSeResults` only), new `app/data/hmrc/sa800-boxes.json`, `products/se/report.js`, `book-checks/se.js`, `diya-gl-roll-forward.js`, the fixture, their tests |
| u2-write | Sonnet | `hosted-write-tools.js`, `diyaGlPut.js`, `records.page.js`, their tests |

s3-schema and s3-llp share no file. RG8 moves to first in s3-schema, so s3-llp merges its schema commit before its tests run.

### Assumptions

- One `profitShare` for each partner for the period; a ratio change within it is a later field.
- An LLP divides profit automatically; discretionary division is a later field.
- The export stays the Self Employed package, with its SA103 sheets.
- The person fills statement boxes 13 and 29.
- Every partner is an individual. A partner that is a company needs Corporation Tax rules on the statement and takes the trade off the cash basis (s25B).
