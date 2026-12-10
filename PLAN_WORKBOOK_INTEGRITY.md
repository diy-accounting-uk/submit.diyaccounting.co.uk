<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: every written workbook opens, and its figures flow between workbooks

## Operator assertions (verbatim)

> create a plan to address the various re-occuring issues here including a test approach that checks every generated .xlxs file opens and calulations flow between workbooks

> Don't biard that plan yet, we'll probably do it after cascade.

(operator, 2026-12-07)

## Status

Defined 2026-12-07. WI0 to WI14 landed with wave set crystal (spreadsheets PR #241, diya-gl 1.2.114 released by `publish-diya-gl.yml` run 48448210093 after a clean `excel-sweep`; submit PR #935; private 6f28ae3, 2e0cba1). Open: OWB1 and the `verify-snapshot` proof, one `NEXT.md` row (OWB1). Reviewed by `/plan-review-loop` on 2026-12-09: clean at round 3. The WI3 and WI4 design sections below are clean at their review round 3 (2026-12-09); WI3 and WI4 build from them.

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

1. **The guards tested the wrong output.** `app/test/calc-chain-guard.test.js` checks the templates, the committed packages and a freshly generated package. Cascade's WB1 to WB3 tests (`workbook-calc-chain.test.js`, `workbook-vat-rate-link.test.js`, `workbook-absolute-paths.test.js`) now open workbooks that `saveWorkbookFiles` (`app/lib/product-workbook.js`) writes from a book, for G1 to G3 only.
2. **Nothing compares stored values with a recalculation of the whole set.** Each calculator has unit tests. No test recalculates the 13 workbooks together with their links and compares every stored value, so N1 shipped in 1.2.112.
3. **Nothing tests that a figure flows across a link.** The link caches are pinned (`app/test/link-cache.test.js`), but no test changes a source cell and watches the target move, so G2 passed every gate.
4. **Excel itself is checked only by hand.** `verify-snapshot`'s `excel.sh` (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh`) proves the failures, but nothing runs it before a release.
5. **A finding becomes a report, not a test.** `findings.py` checks each finding against the next export, but the check lives in the private plugin, so the repository that has the fault never runs it.

## The test approach

Six tiers. Each runs on two kinds of input: every package workbook (the 122 packages under `packages/`, 1,306 files), and the workbooks `saveWorkbookFiles` writes from a fixture book of each product (ltd, se, bst, taxi), which is the path customers and the operator's export take.

| Tier | Checks | Where it runs | Cost |
|---|---|---|---|
| T1 structure | the parts Excel repairs on open (below) | the router's `npm test`, every push | seconds per file |
| T2 formula keeping | each template formula cell is kept, or is in a declared list of cells the writer may turn into a value | the router | seconds |
| T3 recalculation | stored values equal a full LibreOffice recalculation of the set with its links | `test.yml` on a fixture export per product; the generate workflows on the packages they build | about 10 minutes per set |
| T4 flow | a change to a source cell moves every cell that links to it, in the other workbooks | `test.yml`, one fixture set per product | about 10 minutes per product |
| T5 trace | every book line is on its month sheet; the recalculated TrialBalance equals the book's own balances | the router on the fixture books | seconds |
| T6 Excel | Excel for Mac opens each workbook with alerts off and writes no repair log | a session on the operator's Mac, before each diya-gl npm release and in `verify-snapshot` | about 2 seconds per file |

**T1, the structure.** One module (`app/lib/workbook-integrity.js`) and one test that runs it over every input, the way `calc-chain-guard.test.js` walks every package. It fails a workbook when:

- a part in `[Content_Types].xml` is missing, or a part has no content type;
- a relationship target does not exist;
- `xl/calcChain.xml` names a cell with no formula (G1), or a sheet index past the last sheet (use `calcChainProblems` in `app/lib/calc-chain.js`);
- a shared string, style or number format index is out of range;
- any part holds `alternateUrls`, `file:///` or an absolute path (G3);
- an external link part's set of sheet names differs from the target workbook's (N2). Order is not compared: on a year end other than March, Vatreturns' links to Sales and Purchases keep the template's month order, and Excel finds a linked sheet by name;
- a defined name refers to a sheet that does not exist.

Each rule has its own case: a template copy with the fault put in by the test, the way `workbook-absolute-paths.test.js` puts in an alternate URL, so the rule is proven to catch the fault. A rule that fails on today's packages or written workbooks lands as `it.fails` for those workbooks, and the task that fixes the fault turns it into `it`. On `origin/main` the sheet-list rule fails on every Company package: each link to Financialaccounts lists 12 of its 13 sheets (no `Journals`), and Financialaccounts' link to Fixedassets lists 5 of its 6 (no `Loans`). Any other fault the sweep finds is a new finding (WI13).

**T2, formula keeping.** For each written workbook, list the template formula cells that now hold a value. The list must equal a declared allow-list per template (the code letter cells the writer fills, for example). Match sheets by position: a package with a year end other than March renames the month tabs (the Jul21 Company Sales starts at `Aug`). `Apr!G2` in Sales is not on the list, so G2 would fail.

**T3, the recalculation.** `recalc.sh`'s method (LibreOffice `soffice --convert-to` with a profile that recalculates on load and updates links), moved into the spreadsheets repository as `scripts/recalc-set.sh`, with `diff.py` as a test helper. It fails on any formula cell whose stored value differs from the recalculated value by more than 0.005. Volatile cells (`TODAY()`) are compared with the day the test runs. This catches N1, finding 5 and R1. Linux runners have LibreOffice already (the generate workflows install it).

**T4, the flow.** The test builds the link graph of a set from its external link parts and its formulas: each edge is a target cell that reads a source cell through `[n]Sheet!Cell`. For every edge, it changes the source cell in a copy, recalculates the set and asserts that the target changed. Then the named business flows, per product, each as its own case:

- the VAT rate in Financialaccounts `Admin!M19` reaches every Sales month's `G2` (G2's fault);
- a Sales line reaches the TrialBalance sales account and the VAT return's box 6;
- a Purchases line reaches its expense account and box 7;
- a bank line reaches the TrialBalance bank account, and the month's check cell clears;
- an opening reserve reaches TrialBalance row 43 and PubBalSht retained profit (N1's figure).

A changed edge that moves nothing names the edge, its source and its target.

**T5, the trace.** On the fixture books: each line is found on its month sheet by date, amount and code letter, and the recalculated TrialBalance equals the book's balances at each month end. The recalculation is the existing `runMultiFileSpreadsheet` (`app/lib/spreadsheet-runner.js`), which recalculates the set in LibreOffice with its links, so T5 does not wait for T3.

**T6, Excel.** `excel.sh` gains three things: a sweep mode over a folder tree (every package, or one export), a read of the newest repair log under `~/Library/Containers/com.microsoft.Excel/Data/tmp/` after each failure, and an exit code. A session runs it before each diya-gl npm release and the release waits for a clean run. GitHub's runners have no Excel, so this tier stays on the Mac. The other five tiers catch every known fault before Excel sees it. T6 is the proof that Excel agrees.

## Detection tests in spreadsheets

Every open workbook-side finding gets its own test in `../spreadsheets.diyaccounting.co.uk/app/test/` before any fix. Each test reads what a reader of the workbook would see, and fails on the writer at `origin/main`. Each test first lands as `it.fails`, so the router stays `PASS` and the fault is on record. The fix that cures the fault turns it into a plain `it` in the same commit. A test that passes before its fix has not caught the fault, and is rewritten.

G1, G2 and G3 are fixed, and their tests exist: `workbook-calc-chain.test.js`, `workbook-vat-rate-link.test.js` and `workbook-absolute-paths.test.js`. N2 is caught by T1's sheet-list rule (WI1). R1 is T3's own test (WI3). G2's flow is T4's first named flow (WI4).

| Finding | The test asserts | Test file | Tier |
|---|---|---|---|
| N1 | a Company book with an opening reserve stores TrialBalance row 91 as 0.00, O43 equal to D43, and PubBalSht net assets equal to shareholders' funds | `ltd-opening-reserve-stored.test.js` | stored values |
| 4 | every Sales and Purchases row of a `documentType = "receipt"` line has column K equal to column F | `written-workbook-receipts.test.js` | T5 |
| 5 | Sales and Purchases `M1` (`=TODAY()`) is stored as the day of the write, and each column M cell stores what its formula gives from the stored A, F, K and `M1` | `written-workbook-stored-today.test.js` | stored values |
| 6 | from a book that declares two directors in `[[directors]]` and has no director employees, OpenAccounts E5 and E6 hold the two directors' names, and PubBalSht C56 ("Name of Director", `=OpenAccounts!E5`) holds the first | `ltd-directors-stored.test.js` | T5 |
| 7 | PubBalSht C36 states the share count and nominal value from the book's register of members (100 shares of £1) | `ltd-share-capital-label.test.js` | T5 |
| 8 | a rolled-forward Company book fills OpenAccounts rows 43 to 85 with the previous year's profit and loss | `ltd-prior-year-pl.test.js` | T5 |

Findings 1, 2 and 3 are coding faults in the book itself, and the workbook shows the book faithfully, so a spreadsheets test cannot tell them from a real figure. Their detection tests go where the fault is:
- finding 1 in `mcp/test/paypal-statement-lines.test.js` (submit, vitest, `it.fails`): a payment out never takes a sales rule's journal;
- findings 2 and 3 in `../private.diyaccounting.co.uk/tools/books/test/` (node's test runner, which has no `it.fails`: the test lands with the `todo` option, and the fix removes it): a provisional payout posts `BD` and `BB`, and a reversed test purchase's receipt leg posts `DL`.

`verify-snapshot`'s `findings.py` keeps checking all twelve findings against each real export.

## Tasks

| # | Task | Repository | Model | Size | Needs |
|---|---|---|---|---|---|
| WI0 | The detection tests above, each as `it.fails` (`todo` in `tools/books`) on `main`, with the fixture books they need (one per product, a Company book with an opening reserve, two directors in `[[directors]]` and no director employees, 100 shares and a prior year) | spreadsheets, submit, private | Sonnet | ~10 files | — |
| WI1 | T1 module and test, with one fault case per rule; N2 and the missing `Loans` sheet land as `it.fails` on the Company packages | spreadsheets | Sonnet | ~4 files | — |
| WI2 | T2: the formula-keeping test and the per-template allow-lists | spreadsheets | Sonnet | ~3 files | — |
| WI3 | T3: `scripts/recalc-set.sh`, the stored-against-recalculated test, the `test.yml` job on fixture exports | spreadsheets | Opus (design), Sonnet (build) | ~5 files | its design section; the T3 test passes only with WI7 and WI9 merged |
| WI4 | T4: the link graph, the edge perturbation test and the five named flows per product | spreadsheets | Opus (design), Sonnet (build) | ~5 files | its design section |
| WI5 | T5: trace and TrialBalance tests on the fixture books, recalculated with `runMultiFileSpreadsheet` | spreadsheets | Sonnet | ~3 files | WI0's fixture books |
| WI6 | T6: `excel.sh` sweep mode, repair log read and exit code. The session sweeps main's head after the generate workflows' package commits land: its `packages/`, and the set its `savePackageZip` writes from each WI0 fixture book. When the sweep exits 0, the session runs `gh api repos/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/statuses/<sha> -f state=success -f context=excel-sweep`, then dispatches `publish-diya-gl.yml`. Its "Decide what this run still needs to do" step sets `publish`, `image` and `finish` to false, and says why, unless the commit it checked out carries that status, so no npm publish, image, tag or version roll happens without a clean sweep (`statuses: read` on the publish job and on `deploy.yml`'s `publish-diya-gl` job) | private, spreadsheets | Sonnet | ~4 files | spreadsheets part: the private sweep mode |
| WI7 | N1: evaluate `SUMIFS` (TrialBalance N43 reads `Journals`) in `app/lib/cached-values.js`, which has `SUMIF` only, so O43 keeps D43; turns WI0's N1 test into `it` | spreadsheets | Sonnet | ~2 files | WI0 |
| WI8 | N2: add `Journals` to the Financialaccounts link part of Sales, Purchases, Currentaccount, Savingaccount, Cashaccount, Creditcardaccount, Fixedassets and Vatreturns, and `Loans` to Financialaccounts' Fixedassets link part, in `app/templates/ltd/`; regenerate the Company packages; turns WI1's `it.fails` into `it` | spreadsheets | Sonnet | 9 templates, packages | WI1 |
| WI9 | Findings 4 and 5: write column K (K = F for a `receipt` line); store recalculated values for column M, the check cells and `TODAY()` | spreadsheets | Sonnet | ~3 files | WI0; WI3 proves the check cells |
| WI10 | Findings 6, 7 and 8: director names from `[[directors]]`, the share label from the register of members, the prior-year profit and loss | spreadsheets | Sonnet | ~3 files | WI0 |
| WI11 | Finding 1: a label rule's journal applies only to the sign it was written for (`mcp/lib/finance/paypal-statement-lines.js`), and the rule in `labels.toml` names the sign | submit, private | Sonnet | ~3 files | WI0 (submit and private parts) |
| WI12 | Findings 2 and 3: `tools/books/lib/provisional.mjs` (line 203) and `build.mjs` (lines 160 to 170) code the legs `BD`/`BB` and `DL`; the December check compares 1230 with Stripe's own balance | private | Sonnet | ~3 files | WI0 (private part) |
| WI13 | Every new finding becomes a failing test in the repository that has the fault, in the same change as its report; `verify-snapshot` step 6 says so | private | Haiku | 1 file | — |
| OWB1 | A session opens the six exported workbooks in Excel (below) | private, the operator's Mac | Sonnet | 1 file | — |

Order: WI0 first, so every open fault is on record as a failing test before any fix. Then WI1, WI2 and WI5, because they run in seconds and catch most faults. Then WI3 and WI4, which each need a design. The fixes (WI7 to WI12) each turn their WI0 or WI1 test from `it.fails` into `it`. WI6 and WI13 close the loop. Cascade's WB1 to WB3 fixed G1 to G3 in diya-gl 1.2.113, with their tests. WI1 and WI2 then hold those fixes for every written workbook and package, not only the cases those tests write.

**OWB1. A session opens the six exported workbooks in Excel.** Moved from wave set cascade by the operator (2026-12-07). The export comes from `tools/books`, which pins `@diy-accounting-uk/diya-gl` 1.2.112, before WB1 to WB3. So the session first raises that pin in `../private.diyaccounting.co.uk/tools/books/package.json` to 1.2.113 or later, runs `npm install` there and commits. Then it writes a new export of DIY Accounting Limited's book. It runs `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh` on that export from the operator's Mac, outside the tool sandbox. Sales, Purchases, Currentaccount, Savingaccount, Cashaccount and Creditcardaccount each open with alerts off and no repair log. Then, with the copies open (`excel-open.applescript`), the session sets Financialaccounts `Admin!M19` to another rate through Excel's AppleScript (`set value of range`), and reads Sales `Apr!G2` and a later month's `G2`, which must follow. It closes everything without saving. WI6 turns this check into a release step.

## Proof

- **Spreadsheets suite:** the router's `npm test` gives `PASS` with T1, T2 and T5 over every package and every fixture export.
- **CI:** `test.yml`'s T3 and T4 jobs pass for ltd, se, bst and taxi.
- **Excel:** `excel.sh` in sweep mode opens every workbook of every package, and a fresh export of DIY Accounting Limited's book, with no failure and no repair log.
- **Spreadsheets detection tests:** every WI0 and WI1 test is a plain `it` and passes, so none still carries `it.fails`.
- **OWB1:** the six workbooks open in Excel with no repair log, and Sales follows Financialaccounts' VAT rate.
- **`verify-snapshot`:** with the `tools/books` diya-gl pin raised to the release that carries WI7 to WI10, the next run finds every finding in the table above `FIXED`, and `diff.py` is empty.

## WI3 design: stored against recalculated

All paths are in `spreadsheets.diyaccounting.co.uk`. Line numbers are on `origin/main` at `ecedb8682`.

**Reuse.** `runMultiFileSpreadsheet` (`app/lib/spreadsheet-runner.js:717`) already recalculates a set with its links: an xls round trip per file, with each link cache refreshed from the recalculated siblings until the set settles. `runSpreadsheet` (`:233`) does one file. `report.js --mode recalculate` calls both with no writes (`app/bin/report.js:231`, `:239`). T3 uses them, not the private `recalc.sh` method. Under vitest the recalculated set is cached on disk (`:295`, `:454`), so T3 and T4 pay for the baseline once. `spreadsheet-runner.js`, `cached-values.js` and `product-workbook.js` do not change.

**Input.** The four books that the roundtrip jobs already use (`.github/workflows/test.yml:321`, `:379`, `:437`, `:495`):

ltd `examples/precision-code-ltd/full` (VAT, three directors, opening retained earnings 181,062); se `examples/precision-code-ltd/advanced` (VAT); bst `examples/precision-code-ltd/bst`; taxi `examples/sp-sixty-driving/taxi`.

The test writes the export as `app/bin/write-workbook.js:58-96` does: `loadDiyaGlData(dir)`, then `saveWorkbookFiles` (`app/lib/product-workbook.js:297`) or `saveWorkbook` (`:313`), into `target/workbook-recalc/<product>/<spec>/stored/`, where `<spec>` is `t3` or `t4`. This is the customer export path. Each spec file writes its own folder, because vitest runs the two files in two workers at once and a file one worker rewrites can be half written when the other reads it. T3 and T4 read only the export's `.xlsx` files: the ltd export also holds `Dividend Voucher.docx` (`app/templates/ltd/meta.toml`).

T3 and T4 run in `test.yml`, and as the spreadsheets wave and set gates (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_CRYSTAL.md`, Gates) with `npx vitest run --project workbook-recalc` on the integrator's head. The generate workflows do not run them; T1 and T2 cover every package.

**Files.**

| File | Change |
|---|---|
| `app/lib/workbook-recalc.js` | New. `writeExport(product, dir)`, `recalculateSet(files, dir)`, `formulaValues(bytes)`, `compareStoredToRecalculated(stored, recalculated, faults)`. WI4 adds to it. |
| `app/bin/recalc-set.js` | New CLI: `--in <dir> --out <dir> [--compare]`; main guard as `write-workbook.js:102`. |
| `scripts/recalc-set.sh` | New: `exec node "$(dirname "$0")/../app/bin/recalc-set.js" "$@"`, for `verify-snapshot` in place of `recalc.sh`. |
| `app/test/workbook-recalc-set.recalc.spec.js` | New. The T3 test. |
| `app/test/fixtures/workbook-recalc-known-faults.json` | New. The open faults T3 expects, with patterns. |
| `vitest.config.js:18-38` | Add a third project (below). |
| `.github/workflows/test.yml` | Add one matrix job (below). |

**`recalculateSet(files, dir)`.** If the set holds `Financialaccounts.xlsx`, call `runMultiFileSpreadsheet(files, {}, {}, "Financialaccounts.xlsx", { postHubRecalc, saveRecalculatedTo })`. `postHubRecalc` is `["Vatreturns.xlsx"]` or `["Vat.xlsx"]`, whichever is in the set (`app/products/ltd/reads.js:499`, `app/products/se/reads.js:96`). Otherwise call `runSpreadsheet(bytes, {}, {}, { saveRecalculatedTo })` for each file. The result goes to `target/workbook-recalc/<product>/<spec>/recalculated/`. `runMultiFileSpreadsheet` takes that folder; `runSpreadsheet` takes a file path (`recalculated/<name>.xlsx`), because it copies one file to it (`:242-245`).

**`formulaValues(bytes)`.** For each sheet (`buildSheetMap`), list every cell that has an `<f>` element, shared-formula children included (`parseCells`, `app/lib/template-formula-map.js:132`). Read its `<v>` and its `t`. Resolve `t="s"` through `loadSharedStrings` (`spreadsheet-runner.js:881`). The key is `<file>!<sheet>!<cell>`.

**The test.** One case per product. Assertion: every formula cell's stored value equals its recalculated value:

| Stored | Recalculated | Equal when |
|---|---|---|
| number | number | difference at most 0.005 |
| text | text | equal after trim; `""` equals `" "` |
| no `<v>` | absent, `""` or `" "` | always; any other value is a difference |
| boolean | boolean or 0/1 | same truth value |
| error | error | same text |
| any other pair | | never |

`TODAY()` and its dependants (Sales column M) take no special rule: the export and its recalculation happen on the same day. Excluded: the `volatile formula` cells of `app/data/volatile-cells.json`, and cells that match a known-faults entry.

**Known faults.** Each entry is `{ "finding": "N1", "product": "ltd", "pattern": "^Financialaccounts\\.xlsx!TrialBalance!O43$", "reason": "..." }`. The test fails on a difference no entry matches, and on an entry that matches no difference (its fault is fixed). The builder runs the spec on the W2 base and writes the entries (N1, 5 and R1 expected). An entry for any other difference is a new finding: the integrator boards its fix (WI13), and the fix deletes the entry. WI7 and WI9 are built beside WI3 in batch s2-wi-fix, so their commits cannot edit this file. When the integrator has merged both batches, the integrator runs the W2 gate on the wave head. T3 fails on each entry whose fault WI7 or WI9 fixed, and the integrator deletes those entries in the merge before the push. The proof is an empty file. This replaces `it.fails` for T3, so a new regression fails at once.

On failure the test writes `target/workbook-recalc/<product>/differences.json` (key, stored, recalculated, formula) and prints the first 40 differences.

**Vitest project.** Add to `projects` in `vitest.config.js`:

```js
{ test: { name: "workbook-recalc", environment: "node",
  include: ["app/test/**/*.recalc.spec.js"], testTimeout: 900000, hookTimeout: 900000 } },
```

The router does not run these files: its pattern is `.test.js` (`scripts/test-scope.mjs:559`), and the other projects do not match (`vitest.config.js:23`, `:35`). Local run: `npx vitest run --project workbook-recalc`. The spec runs `describe.each` over `WORKBOOK_PRODUCT` (default: all four). With no LibreOffice it fails, never skips.

**`test.yml` job.** Copy the step pins from `roundtrip-ltd` (`test.yml:463-492`). Add `workbook-recalc` to `green-record`'s `needs` (`test.yml:740-755`).

```yaml
  workbook-recalc:
    name: 'workbook recalculation and flow (${{ matrix.product }})'
    needs: [green-check]
    if: needs.green-check.outputs.green != 'true'
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    strategy:
      fail-fast: false
      matrix:
        product: [ltd, se, bst, taxi]
    steps:
      # Checkout, Install LibreOffice Calc, Setup Node, Node dependencies: as roundtrip-ltd
      - name: 'T3 stored against recalculated, T4 link graph and flows'
        run: npx vitest run --project workbook-recalc --reporter=tap-flat
        env:
          WORKBOOK_PRODUCT: ${{ matrix.product }}
      - name: Upload the differences
        if: failure()
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7
        with:
          name: workbook-recalc-${{ matrix.product }}
          path: target/workbook-recalc/${{ matrix.product }}
```

**Install and time.** The job installs only `libreoffice-calc`, through the cached `apt-install` action. In test run 48089163983 (8 December) the install took 21 to 38 seconds and `npm ci` 6 to 8; a full set recalculation (the EQ3 steps) took 74 seconds for ltd, 40 for se, 10 for bst, 8 for taxi. Every LibreOffice call is a blocking `execSync` (`:589`, `:597`), so the recalculations in one test file run one after another. T3 and T4 are two files and run in two vitest workers. Estimated job time with T4 (baseline, 18 or 12 reader round trips, five flows that each recalculate the set): ltd 11 minutes, se 6, bst and taxi 2 to 3 each, the four jobs in parallel.

## WI4 design: the link graph

T4 uses the same module, project and job as T3. New files: `app/test/workbook-flow.recalc.spec.js` and `app/test/fixtures/workbook-flow-masked.json` (starts as `[]`).

**The graph.** `linkGraph(files)` calls `linkAddressedCells` (`app/lib/link-caches.js:186`) on each workbook of the export. Each entry gives a source cell (`targetFile!sheet!cell`; `targetFile` is the linked workbook) and the reader's own cells that read it (`sources`). An edge is source cell to reader cell. The two range references (`Purchases` `OpeningCreditors!C1` and `ClosingCreditors!C1`, both a `SUM`) expand to their cells. Measured on the templates:

| Set | Edges | Reader cells | Reader cells with one source | Most sources on one cell |
|---|---|---|---|---|
| ltd | 3,072 | 2,107 | 1,489 | 7 |
| se | 872 | 719 | 614 | 6 |

The test fails if a link names a workbook missing from the set, or the graph is empty. bst and taxi have no external links and run the named flows only.

**The edge test (ltd, se).** One perturbation moves all sources at once; each reader workbook is recalculated one hop from them. Cost: two round trips per reader (18 for ltd, 12 for se), in place of a set recalculation per edge.

1. Baseline: the recalculated set from `recalculateSet` (the T3 cache).
2. Source cell `k` (sorted by key) gets delta `d(k) = 1000 + u(k)`, `u(k)` the k-th value of mulberry32 (seed 1) in [0, 1000), two decimals, so two sources in one formula cannot cancel.
3. Perturb each source workbook's recalculated bytes with `applyCellWrites(bytes, writes, { refreshFormulaResults: false })` (`spreadsheet-runner.js:177`): number `v` to `v + d(k)`; blank, boolean or error to `d(k)`; text to `text + "~" + k`.
4. For each reader `R`, a control folder (recalculated siblings, stored `R`) and a perturbed folder (perturbed siblings, stored `R`). In each: `refreshExternalLinkCaches(dir, R)` (`:658`, exported `:884`), then `xslRoundtrip(getLibreOffice(), "file://" + profileDir, dir, resolve(dir, R))` (`:585`). The second argument is a `file://` URL and the fourth a full path, as `recalculatePackage` passes them (`:797`, `:826`). `R` is the stored copy because LibreOffice ignores a cache injected into a file it wrote (excel skill).
5. Assertion: every reader cell differs between control and perturbed (numbers by more than 0.005). A masked entry `{ product, target, formula, reason }` exempts a cell and quotes the guard that hides the move.

The readers run one after another. A cell that does not move fails with one line per edge: `edge Sales.xlsx!Apr!O1 -> Financialaccounts.xlsx!TrialBalance!F53 moved nothing (control -12000, perturbed -12000)`. An edge that moves nothing on the W2 base for a cause other than a guard is a finding: it goes into the masked file with the finding as its reason, the integrator boards its fix, and the fix deletes the entry. N2 makes no edge fail: no template formula reads Financialaccounts `Journals` or Fixedassets `Loans` through a link. A reader cell with several sources passes when it moves; for the 1,489 ltd and 614 se cells with one source, this is a proof per edge.

**The named flows.** Each flow is one case: write its inputs into the stored export, recalculate the whole set (`runMultiFileSpreadsheet(stored, fileWrites, hubReads, "Financialaccounts.xlsx", { postHubRecalc, additionalReads })`, or `runSpreadsheet(bytes, cellWrites, reads)` for bst and taxi), and compare each target with the baseline. A baseline that is blank or `" "` counts as 0 for an expected rise (for example bst `'Debtors & Creditors'!C5`, which is `" "` when `SalesApr!H1` is 0).

Terms: "row r" is the first row with a blank amount cell (from row 5 on Sales and Purchases, 6 on bank sheets, 4 on bst `SalesApr`). "Date" is `toExcelSerial` (`app/lib/generator.js:167`) of `periodCoveredStart` plus 14 days; all four books start in April. "net" is gross × 100 / (100 + the tab's stored rate in `G2` (ltd) or `H2` (se)); "VAT" is gross − net. "VATQtr(q)" is the tab whose stored `G5` is the first quarter end on or after the date. Tolerance 0.005 throughout; "25 to 45" allows either mileage rate.

**ltd** (Financialaccounts `[n]` links; Sales is `[3]`, Purchases `[2]`, Currentaccount `[4]`; Vatreturns: `[2]` Sales, `[3]` Purchases)

| # | Input | Target | Expected | Evidence |
|---|---|---|---|---|
| L1 | Financialaccounts `Admin!M19` := 17.5 (20 if it holds 17.5) | Sales `Apr!G2` … `Mar!G2`; Purchases `Apr!G2` … `Mar!G2` | the new rate | Sales `Apr!G2 = [1]Admin!$M$19`, `May!G2 = Apr!G2`; Purchases `Apr!G2 = IF([2]Apr!$G$4>0,0,[2]Apr!$G$2)` |
| L2 | Sales `Apr` row r: A date, B "Flow test", E "a", F 1200 | Financialaccounts `TrialBalance!F53`; `TrialBalance!F33`; Vatreturns `VATQtr(q)!G21` (box 6); `VATQtr(q)!G9` (box 1) | −net; −VAT; +net; +VAT | `F53 = -[3]Apr!$O$1`, `F33 = -[3]Apr!$G$1`, `Vatinterface!D6 = [2]Apr!$H$1` |
| L3 | Purchases `Apr` row r: A date, B "Flow test", E "a", F 600 | `TrialBalance!G74`; `TrialBalance!G33`; `VATQtr(q)!G23` (box 7) | +net; +VAT; +net | `G74 = [2]Apr!$Z$1`, `G33 = [2]Apr!$G$1`, `Vatinterface!H6 = [3]Apr!$H$1` |
| L4 | Currentaccount `Apr` row r: A date, B "Flow test", E "DR", F 500 | `TrialBalance!H22`; `TrialBalance!H20`; Currentaccount `Apr!A2`; `Apr!E1`; `Apr!S2` | +500; −500; +500; unchanged; `" "` (the check clears) | `H22 = [4]Apr!$F$1-[4]Apr!$X$1`, `H20 = -[4]Apr!$J$1`, `S2 = IF(E1=0," ",…)` |
| L5 | Financialaccounts `OpenAccounts!E34` += 1000 | `TrialBalance!D43`; `TrialBalance!O43`; `PubBalSht!B37`; `PubBalSht!F37` | −1000; −1000; +1000; +1000 | `D43 = -OpenAccounts!E34`, `O43 = SUM(D43:N43)`, `B37 = -TrialBalance!D43`, `F37 = -TrialBalance!EJ43` |

**se** (Financialaccounts: `[2]` Sales, `[3]` Purchases, `[4]` Bank; Purchases `[1]` Sales; Vat: `[2]` Sales, `[3]` Purchases)

| # | Input | Target | Expected | Evidence |
|---|---|---|---|---|
| S1 | Sales `Apr!H2` := 17.5 | Sales `May!H2` … `Mar!H2`; Purchases `Apr!H2` … `Mar!H2` | the new rate | Sales `May!H2 = Apr!H2`; Purchases `Apr!H2 = IF([1]Apr!$H$4>0,0,[1]Apr!$H$2)` |
| S2 | Sales `Apr` row r: A date, F "a", G 1200 | `'Profit & Loss Account'!C5`; `!B9`; Vat `VATQtr(q)!G21` | +net each | `C5 = [2]Apr!$P$1`, `B9 = SUM(B5:B8)`, `Vatinterface!D6 = [2]Apr!$I$1` |
| S3 | Purchases `Apr` row r: A date, F "a", G 600 | `'Profit & Loss Account'!C27`; Vat `VATQtr(q)!G23` | +net each | `C27 = [3]Apr!$Y$1+[3]Apr!$AC$1`, `Vatinterface!H6 = [3]Apr!$I$1` |
| S4 | Bank `Apr` row r: A date, E "K", F 50 | `'Profit & Loss Account'!C38`; Bank `Apr!A2`; `Apr!O2` | +50; +50; `" "` | `C38 = [4]Apr!$J$1`, `J6 = IF(E6="K",F6," ")`, `O2 = IF(E1=0," ",…)` |
| S5 | Bank `Apr` row r: A date, E "DL", F 2000 | `'Profit & Loss Account'!C46` ("Capital introduced"); `!B46` | +2000 each | `C46 = [5]Apr!$J$1+[4]Apr!$L$1`, `L6 = IF(E6="DL",F6," ")` |

**bst** (one workbook)

| # | Input | Target | Expected | Evidence |
|---|---|---|---|---|
| B1 | `SalesApr` row r: A date, E 100 (mileage) | `PurchasesApr!C1`; `PurchasesApr!G4` | +100; rises by 25 to 45 | `C1 = F1+SalesApr!$E$1`; `G4` multiplies `C1` by `Admin!G21` or `G22` |
| B2 | `SalesApr` row r: A date, D "bank", F 1000 | `'Profit & Loss Acc'!D4`; `!C4`; `'SE Short'!D38` | +1000 each | `D4 = SalesApr!$F$1`, `D38 = 'Profit & Loss Acc'!C4` |
| B3 | `PurchasesApr` row r: A date, D "bank", E "p", G 300 | `'Profit & Loss Acc'!D12`; `!C22`; `!C24` | +300; +300; −300 | `D12 = PurchasesApr!$M$1`, `M5 = IF(E5="p",G5," ")` |
| B4 | `SalesApr` row r: A date, D blank, F 1000 | `SalesApr!H1`; `'Debtors & Creditors'!C5` | +1000 each | `H4 = IF(F4<>0,IF(D4>0," ",F4)," ")`, `C5 = IF(SalesApr!$H$1>0,…)` |
| B5 | `SalesApr` row r: A date, D "bank", G 400 | `'Profit & Loss Acc'!D30`; `'SE Short'!O99` | +400 each | `D30 = SalesApr!$G$1`, `O99 = 'Profit & Loss Acc'!C30` |

**taxi** (one workbook; `SalesApr` row 5 is day 1's takings and is pre-dated)

| # | Input | Target | Expected | Evidence |
|---|---|---|---|---|
| X1 | `SalesApr!D5` += 100 (mileage) | `PurchasesApr!A1`; `'Profit & Loss Acc'!B1` | +100; rises by 25 to 45 | `A1 = E1+SalesApr!$D$1`, `B1 = ROUND(PurchasesMar!$A$2,0)` |
| X2 | `SalesApr!E5` += 100 | `'Profit & Loss Acc'!C5`; `'SE Short'!D38`; `VitalTax!C5` | +100 each | `C5 = SalesApr!$E$1`, `D38 = 'Profit & Loss Acc'!B5`, `VitalTax!C5 = SUM('Profit & Loss Acc'!C5:E5)` |
| X3 | `PurchasesApr` row r: A date, D "a", F 60 | `'Profit & Loss Acc'!C17`; `!C22`; `'SE Short'!O64` | +60 each | `C17 = PurchasesApr!$N$1`, `N5 = IF(D5="a",F5," ")` |
| X4 | `SalesApr!F5` += 400 | `'Profit & Loss Acc'!C24`; `'SE Short'!O99` | +400 each | `C24 = SalesApr!$F$1`, `O99 = 'Profit & Loss Acc'!B24` |
| X5 | `PurchasesApr` row r: A date, D "d", F 60 | `PurchasesApr!G1`; `'Profit & Loss Acc'!C6` | +60; 0 if the recalculated `C1` reads `MILEAGE ALLOWANCE`, else the recalculated `PurchasesApr!G1` (the fuel line also raises `J1`, so `C1` can change) | `G5 = IF(D5="d",F5," ")`, `C6 = IF(C1="mileage allowance",0,PurchasesApr!$G$1)` |

A flow that fails on the W2 base is a finding: it lands as `it.fails` with its cells in the message, and the integrator boards its fix.
