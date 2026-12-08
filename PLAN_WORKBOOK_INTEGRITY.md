<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: every written workbook opens, and its figures flow between workbooks

## Operator assertions (verbatim)

> create a plan to address the various re-occuring issues here including a test approach that checks every generated .xlxs file opens and calulations flow between workbooks

> Don't biard that plan yet, we'll probably do it after cascade.

(operator, 2026-12-07)

## Status

Defined 2026-12-07. Held off the board: no task goes on `NEXT.md` or into a wave set until the operator says so, probably after cascade. Not reviewed by `/plan-review-loop` yet. Carried by wave set crystal (`PLAN_WAVE_SET_CRYSTAL.md`, defined 2026-12-08, held until the operator says start).

## Why the issues come back

Two `verify-snapshot` runs (`../REPORT_WORKBOOK_EXPORT_2026-12-06.md` and `_2026-12-07.md`, with the two `REPORT_WORKBOOK_GENERATION_BREAKS_*` reports) found the same three breaks open on both days, plus a new regression on the second day:

| Finding | What | First seen | 7 Dec | Owner |
|---|---|---|---|---|
| G1 | Stale `xl/calcChain.xml`: Excel offers to repair six workbooks | 6 Dec | open | cascade WB1 |
| G2 | Sales `Apr!G2` link to Financialaccounts overwritten with 0 | 6 Dec | open | cascade WB2 |
| G3 (9) | `xxl21:alternateUrls` with the template author's local path | 6 Dec | open | cascade WB3 |
| N1 | Stored TrialBalance out by £30.09 (`SUM(D43:N43)` stored as 0) | 7 Dec | new, regression in diya-gl 1.2.112 | spreadsheets |
| N2 | Links to Financialaccounts list 12 of its 13 sheets | 7 Dec | new | spreadsheets |
| 4 | Sales and Purchases column K never written | 6 Dec | open | spreadsheets |
| 5, R1 | Stored values differ from a full recalculation (TODAY, column M, check warnings) | 6 Dec | open | spreadsheets |
| 6 | No director names reach OpenAccounts and PubBalSht | 6 Dec | open | spreadsheets |
| 7 | Share capital label says 2 shares; the register holds 100 | 6 Dec | open | spreadsheets |
| 8 | Prior-year profit and loss empty on OpenAccounts | 6 Dec | open | spreadsheets |
| 1 | PayPal payment out posted as a £7.00 sale | 6 Dec | open | submit, private |
| 2, 3 | Provisional Stripe payout and reversed test purchases coded `DR` | 6 Dec | open, 3 part fixed | private `tools/books` |

The causes of recurrence:

1. **The guards test the wrong output.** `app/test/calc-chain-guard.test.js` checks the templates, the committed packages and a freshly generated package. The workbooks that broke were written by `saveWorkbook` (`app/lib/product-workbook.js`) from a book, the export and `save_workbook` path, which no test opens.
2. **Nothing compares stored values with a recalculation of the whole set.** Each calculator has unit tests. No test recalculates the 13 workbooks together with their links and compares every stored value, so N1 shipped in 1.2.112.
3. **Nothing tests that a figure flows across a link.** The link caches are pinned (`app/test/link-cache.test.js`), but no test changes a source cell and watches the target move, so G2 passed every gate.
4. **Excel itself is checked only by hand.** `verify-snapshot`'s `excel.sh` (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh`) proves the failures, but nothing runs it before a release.
5. **A finding becomes a report, not a test.** `findings.py` checks each finding against the next export, but the check lives in the private plugin, so the repository that has the fault never runs it.

## The test approach

Six tiers. Each runs on two kinds of input: every package workbook (the 122 packages under `packages/`, about 1,600 files), and the workbooks `saveWorkbook` writes from a fixture book of each product (ltd, se, bst, taxi), which is the path customers and the operator's export take.

| Tier | Checks | Where it runs | Cost |
|---|---|---|---|
| T1 structure | the parts Excel repairs on open (below) | the router's `npm test`, every push | seconds per file |
| T2 formula keeping | each template formula cell is kept, or is in a declared list of cells the writer may turn into a value | the router | seconds |
| T3 recalculation | stored values equal a full LibreOffice recalculation of the set with its links | `test.yml` on a fixture export per product; the generate workflows on the packages they build | about 10 minutes per set |
| T4 flow | a change to a source cell moves every cell that links to it, in the other workbooks | `test.yml`, one fixture set per product | about 10 minutes per product |
| T5 trace | every book line is on its month sheet; the recalculated TrialBalance equals the book's own balances | the router on the fixture books | seconds |
| T6 Excel | Excel for Mac opens each workbook with alerts off and writes no repair log | a session on the operator's Mac, before each diya-gl npm release and in `verify-snapshot` | about 2 seconds per file |

**T1, the structure.** One module (`app/lib/workbook-integrity.js`) and one test that runs it over every input. It fails a workbook when:

- a part in `[Content_Types].xml` is missing, or a part has no content type;
- a relationship target does not exist;
- `xl/calcChain.xml` names a cell with no formula (G1), or a sheet index past the last sheet;
- a shared string, style or number format index is out of range;
- any part holds `alternateUrls`, `file:///` or an absolute path (G3);
- an external link part's sheet list differs from the target workbook's sheets, by name or position (N2);
- a defined name refers to a sheet that does not exist.

Each rule starts as a failing case from the reports' evidence, so the rule is proven to catch the fault before the fault is fixed.

**T2, formula keeping.** `fdiff.py`'s comparison, moved into the spreadsheets suite: for each written workbook, list the template formula cells that now hold a value. The list must equal a declared allow-list per template (the code letter cells the writer fills, for example). `Apr!G2` in Sales is not on it, so G2 fails.

**T3, the recalculation.** `recalc.sh`'s method (LibreOffice `soffice --convert-to` with a profile that recalculates on load and updates links), moved into the spreadsheets repository as `scripts/recalc-set.sh`, with `diff.py` as a test helper. It fails on any formula cell whose stored value differs from the recalculated value by more than 0.005. Volatile cells (`TODAY()`) are compared with the day the test runs. This catches N1, finding 5 and R1. Linux runners have LibreOffice already (the generate workflows install it).

**T4, the flow.** The test builds the link graph of a set from its external link parts and its formulas: each edge is a target cell that reads a source cell through `[n]Sheet!Cell`. For every edge, it changes the source cell in a copy, recalculates the set and asserts that the target changed. Then the named business flows, per product, each as its own case:

- the VAT rate in Financialaccounts `Admin!M19` reaches every Sales month's `G2` (G2's fault);
- a Sales line reaches the TrialBalance sales account and the VAT return's box 6;
- a Purchases line reaches its expense account and box 7;
- a bank line reaches the TrialBalance bank account, and the month's check cell clears;
- an opening reserve reaches TrialBalance row 43 and PubBalSht retained profit (N1's figure).

A changed edge that moves nothing names the edge, its source and its target.

**T5, the trace.** `trace.py` and `tb.py`, moved into the suite on the fixture books: each line is found on its month sheet by date, amount and code letter, and the recalculated TrialBalance equals the book's balances at each month end.

**T6, Excel.** `excel.sh` gains three things: a sweep mode over a folder tree (every package, or one export), a read of the newest repair log under `~/Library/Containers/com.microsoft.Excel/Data/tmp/` after each failure, and an exit code. A session runs it before each diya-gl npm release and the release waits for a clean run. GitHub's runners have no Excel, so this tier stays on the Mac. The other five tiers catch every known fault before Excel sees it. T6 is the proof that Excel agrees.

## Detection tests in spreadsheets

Every workbook-side finding gets its own test in `../spreadsheets.diyaccounting.co.uk/app/test/` before any fix. Each test reads what a reader of the workbook would see, and fails on the export of 7 December. Each test first lands as `it.fails`, so the router stays `PASS` and the fault is on record. The fix that cures the fault turns it into a plain `it` in the same commit. A test that passes before its fix has not caught the fault, and is rewritten.

| Finding | The test asserts | Test file | Tier |
|---|---|---|---|
| G1 | a workbook that `saveWorkbook` writes from each product's fixture book has no calc chain entry for a cell without a formula | `written-workbook-integrity.test.js` | T1 |
| G2 | Sales `Apr!G2` keeps `=[1]Admin!$M$19` after a write, and changing Financialaccounts `Admin!M19` moves `G2` on every Sales month | `written-workbook-formulas.test.js`, `workbook-flow.test.js` | T2, T4 |
| G3 | no part of a written or package workbook holds `alternateUrls`, `file:///` or an absolute path | `written-workbook-integrity.test.js` | T1 |
| N1 | a Company book with an opening reserve stores TrialBalance row 91 as 0.00, O43 equal to D43, and PubBalSht net assets equal to shareholders' funds | `ltd-opening-reserve-stored.test.js` | T3 |
| N2 | each external link part lists the target workbook's sheets, by name and in order | `written-workbook-integrity.test.js` | T1 |
| 4 | every Sales and Purchases receipt row has column K written | `written-workbook-receipts.test.js` | T5 |
| 5, R1 | every stored formula value equals the full recalculation of the set (`TODAY()` against the test's day) | `workbook-recalc-set.test.js` | T3 |
| 6 | OpenAccounts E5, E6, J5 and J6 and PubBalSht C62 and C63 hold the directors' names from a book with two directors | `ltd-directors-stored.test.js` | T5 |
| 7 | PubBalSht C36 states the share count and nominal value from the book's register of members (100 shares of £1) | `ltd-share-capital-label.test.js` | T5 |
| 8 | a rolled-forward Company book fills OpenAccounts rows 43 to 85 with the previous year's profit and loss | `ltd-prior-year-pl.test.js` | T5 |

Findings 1, 2 and 3 are coding faults in the book itself, and the workbook shows the book faithfully, so a spreadsheets test cannot tell them from a real figure. Their detection tests go where the fault is:
- finding 1 in `mcp/test/` or the unit tests of `mcp/lib/finance/paypal-statement-lines.js` (submit): a payment out never takes a sales rule's journal;
- findings 2 and 3 in the tests of `../private.diyaccounting.co.uk/tools/books`: a provisional payout posts `BD` and `BB`, and a reversed test purchase's receipt leg posts `DL`.

`verify-snapshot`'s `findings.py` keeps checking all twelve findings against each real export.

## Tasks

| # | Task | Repository | Model | Size |
|---|---|---|---|---|
| WI0 | The detection tests above, each as `it.fails` on `main`, with the fixture books they need (one per product, a Company book with an opening reserve, two directors, 100 shares and a prior year) | spreadsheets, submit, private | Sonnet | ~12 files |
| WI1 | T1 module and test, with one failing case per rule from the reports | spreadsheets | Sonnet | ~4 files |
| WI2 | T2: the formula-keeping test and the per-template allow-lists | spreadsheets | Sonnet | ~3 files |
| WI3 | T3: `scripts/recalc-set.sh`, the stored-against-recalculated test, the `test.yml` job on fixture exports | spreadsheets | Opus (design), Sonnet (build) | ~5 files |
| WI4 | T4: the link graph, the edge perturbation test and the five named flows per product | spreadsheets | Opus (design), Sonnet (build) | ~5 files |
| WI5 | T5: trace and TrialBalance tests on the fixture books | spreadsheets | Sonnet | ~3 files |
| WI6 | T6: `excel.sh` sweep mode, repair log read and exit code; a release step that waits for it | private, spreadsheets | Sonnet | ~3 files |
| WI7 | N1: evaluate the `Journals` `SUMIFS` in `app/lib/cached-values.js` so row 43 keeps D43; a test with an opening reserve | spreadsheets | Sonnet | ~2 files |
| WI8 | N2: regenerate the link parts of every package after a sheet is added; T1's sheet-list rule holds it | spreadsheets | Sonnet | packages |
| WI9 | Findings 4 and 5: write column K; store recalculated values for column M, the check cells and `TODAY()` | spreadsheets | Sonnet | ~3 files |
| WI10 | Findings 6, 7 and 8: director names, the share label from the register of members, the prior-year profit and loss | spreadsheets | Sonnet | ~3 files |
| WI11 | Finding 1: a label rule's journal applies only to the sign it was written for (`mcp/lib/finance/paypal-statement-lines.js`), and the rule in `labels.toml` names the sign | submit, private | Sonnet | ~3 files |
| WI12 | Findings 2 and 3: `tools/books/lib/provisional.mjs` (line 203) and `build.mjs` (lines 160 to 170) code the legs `BD`/`BB` and `DL`; the December check compares 1230 with Stripe's own balance | private | Sonnet | ~3 files |
| WI13 | Every new finding becomes a failing test in the repository that has the fault, in the same change as its report; `verify-snapshot` step 6 says so | private | Haiku | 1 file |
| OWB1 | A session opens the six exported workbooks in Excel (below) | private, the operator's Mac | Sonnet | 0 files |

Order: WI0 first, so every fault is on record as a failing test before any fix. Then WI1, WI2 and WI5, because they run in seconds and catch most faults. Then WI3 and WI4, which each need a design. The fixes (WI7 to WI12) each turn their WI0 test from `it.fails` into `it`. WI6 and WI13 close the loop. Cascade's WB1 to WB3 fix G1 to G3 before this plan starts, so their WI0 tests land as plain `it`. WI1 and WI2 then hold those fixes for every written workbook, not only the templates.

**OWB1. A session opens the six exported workbooks in Excel.** Moved from wave set cascade by the operator (2026-12-07). After cascade's WB1 to WB3 land and the package release is on npm, a session writes a new export of DIY Accounting Limited's book. It runs `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh` on that export from the operator's Mac, outside the tool sandbox. Sales, Purchases, Currentaccount, Savingaccount, Cashaccount and Creditcardaccount each open with alerts off and no repair log. Then, with the copies open (`excel-open.applescript`), the session sets Financialaccounts `Admin!M19` to another rate through Excel's AppleScript (`set value of range`), and reads Sales `Apr!G2` and a later month's `G2`, which must follow. It closes everything without saving. WI6 turns this check into a release step.

## Proof

- **Spreadsheets suite:** the router's `npm test` gives `PASS` with T1, T2 and T5 over every package and every fixture export.
- **CI:** `test.yml`'s T3 and T4 jobs pass for ltd, se, bst and taxi.
- **Excel:** `excel.sh` in sweep mode opens every workbook of every package, and a fresh export of DIY Accounting Limited's book, with no failure and no repair log.
- **Spreadsheets detection tests:** every WI0 test is a plain `it` and passes, so none still carries `it.fails`.
- **OWB1:** the six workbooks open in Excel with no repair log, and Sales follows Financialaccounts' VAT rate.
- **`verify-snapshot`:** the next run finds every finding in the table above `FIXED`, and `diff.py` is empty.
