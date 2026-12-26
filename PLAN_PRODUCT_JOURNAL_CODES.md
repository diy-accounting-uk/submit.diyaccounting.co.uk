<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_PRODUCT_JOURNAL_CODES

Status: JNL3 is on prod with `@diy-accounting-uk/diya-gl` 1.2.123 (spreadsheets PR #271, 2026-12-24), and JNL4 pins it on submit's `main` (PR #1016, 69b726af7, 2026-12-25). The other tasks are in wave set `venture` (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_VENTURE.md`), which the operator started on 2026-12-25: JNL1, JNL2 and JNL5 to JNL11 are on spreadsheets `main` (PR #273, a6032f19a, 2026-12-25), JNL12 and JNL13 are on prod since 2026-12-26 (PR #1018, prod-2bf96dc), and the recording of `manual-company` goes up with VID1 of `NEXT.md`. JNL14 is done (private 778307c, 2026-12-26). JNL15 is on prod in spreadsheets since 2026-12-26 07:16Z (PR #274). Submit on prod runs release A since 2026-12-25 07:07Z. They need one release of each repository ("The journal set"). The operator agreed the codes in "The codes". Refined on 2026-12-17 against submit 3cbb0b3974 and spreadsheets 76bf8a473 (diya-gl 1.2.120 in the repository, 1.2.119 pinned in Submit). The questions are answered ("Answers"). JNL1 and JNL2 are on prod since 2026-12-25 (spreadsheets PR #273): the packages on the site, the engine at diya-gl.co.uk and on npm as 1.2.124.

## Operator assertions (verbatim)

> I want you to work with me on a new design and then board a task for it but don't start it yet. Instead of entering a number I want to pick from a drop like in the same way that the sale category works and this populates a category specific column which is totalled at the top, then the trial balance needs to use that code to locate the values it need to apply rather than journals carrying the row number of trial balance. (operator, 2026-12-15)

> short codes, For the journal redesign task we shall change diya-gl to read and write the human meaninful journal codes. I also want you to propose human meaningful long codes for another task which we'll use to update diya-gl. (operator, 2026-12-15)

> yes and actually for both these journal tasks, keep them off the board  and in PLAN_PRODUCT_JOURNAL_CODES (operator, 2026-12-15)

> "Twelve month rows" (operator, 2026-12-15), to "How should the journal category totals reach the trial balance's twelve months?"

> Check for and add tasks where necessary for downstream changes in diya-gl and submit for PLAN_PRODUCT_JOURNAL_CODES.md and then run /refine on the tasks in that plan but don't board them. (operator, 2026-12-17)

## Today

`Financialaccounts.xlsx` > `Journals` (Company package): rows 5 to 304 take A date, B reference, C account number, D debit, E credit, F reason, G reverse on. H5 is `=IF(C5="","",VLOOKUP(C5,$L$5:$M$60,2,FALSE))`, the trial balance row from the table in L5:M51 (47 accounts, no names). I is the month, J debit less credit, K the "Outside the year" mark. The sheet has no dropdown. Each month block of `TrialBalance` sums `Journals!J` by that row and the month in I (`TrialBalance!N85 = SUMIFS(Journals!$J$5:$J$304,Journals!$H$5:$H$304,85,Journals!$I$5:$I$304,1)`). All 95 committed Company packages carry this sheet.

The numbers are DIYA-GL's chart (`app/lib/posting-rules.js`, `app/lib/journal-accounts.js`, `journalTrialBalanceRow` in `app/lib/calculators/ltd.js` line 184). One number means different accounts in different products. 5801 is charitable donations in the Company chart, other expenses in the Self Employed chart (`SE_ACCOUNTS`, `app/lib/cheese-shop.js` line 338) and bad debts in the Basic Sole Trader chart. 5100 is directors' wages in the Company chart and fuel in the Taxi Driver chart. A Basic Sole Trader book can use either of two charts (`resolveBstPurchaseCodeMap`, `app/lib/scenario-extractor.js`).

Paths in this plan are in `../spreadsheets.diyaccounting.co.uk` unless a task names another repository.

The Sales sheet's pattern: E5:E300 is a dropdown of the code row `$O$4:$U$4`; each category column holds `=IF(E5="a",H5," ")`; row 3 names the category; row 1 totals the column; `TrialBalance` reads the total.

## What opens, release by release

Three releases of spreadsheets carry the work. Submit moves its pin after the first and after the last.

- **Release A** reads both forms and writes the old one.
- **Release B** ships the new Journals sheet.
- **Release C** writes long codes.

| File | Engine before A | Engine A or B | Engine C |
|---|---|---|---|
| Company workbook with account numbers | reads | reads | reads |
| Company workbook with short codes | refuses: the header row of the new sheet falls inside rows 5 to 304 and has no date (`app/lib/xlsx-exporter.js` line 1860) | reads | reads |
| DIYA-GL book with numbers (`diya-gl/1` to `diya-gl/4`) | reads | reads | reads, and writes `diya-gl/5` on the next save |
| DIYA-GL book with long codes (`diya-gl/5`) | refuses: `schemaVersionOf` takes an unknown marker as v2 (`app/lib/app-resources.js` line 193) | reads, and writes `diya-gl/4` | reads |

Why three releases. `publish-diya-gl.yml` publishes to npm from `main` after a prod deploy of spreadsheets, so diya-gl.co.uk always runs a release before Submit can pin it. diya-gl.co.uk and Submit share each customer's saved books. With one release, a book saved at diya-gl.co.uk would not open in Submit until the pin moved.

**The readers of the old numbers.** Customer files are data, so two readers stay in the engine, and no code path outside them accepts a number:

1. Books: `migrateToV5` in `app/lib/diya-gl-v5.js` (new), called where `migrateToV4` is called today: `diya-gl-loader.js` line 330, `diya-gl-interchange.js` (`validated`), `diya-gl-roll-forward.js` line 770.
2. Workbooks: the Journals part of `extractJournalEntries` in `app/lib/xlsx-exporter.js` (line 1846). A number in the code column reads through the Company number table; a text reads through the short code table.

Answer 3 says how long they stay. No stored book is converted in bulk: Submit's saved versions stay as they were saved, and a book changes form on its next save.

**Old engines fetch the live template.** The npm package holds no workbook templates. It fetches them from `https://diya-gl.co.uk/assets/` (`DEFAULT_TEMPLATE_SOURCE`, `app/lib/app-resources.js` line 46). An engine before release B writes numbers into rows 5 and down, so with the new template it would write over the month total rows and give a wrong workbook with no error. Submit's downloads (`app/functions/diyaGl/diyaGlDownloadGet.js` line 90) and the CLI both do this. JNL5 gives the new template an address of its own.

## Findings in the agreed codes

The findings are on the codes of 2026-12-15. "The codes" holds the operator's answers of 2026-12-23.

| # | Finding | Evidence |
|---|---|---|
| F1 | Three accounts that the sheet takes today have no code: 1310 (doubtful debts provision, row 20), 2610 (loans due within one year, row 41) and `bank-interest-paid` (row 82). The loan register's year-end journals post to the last two. | `Journals!L49:M51`; `LOAN_JOURNAL_ACCOUNTS`, `app/lib/loans.js` line 19 |
| F2 | Two accounts that a book's journals can post to are in neither the sheet's table nor the codes: 2170 (pension contributions due, row 30) and 4900 (exchange gains and losses, row 63). The engine counts such a line. The written workbook gives `#N/A` in column H and leaves the amount out of the trial balance. Row 63 is the "EXPENSES" heading and has no formulas. | `BALANCE_SHEET_JOURNAL_ROWS`, `app/lib/calculators/ltd.js` line 150; `TrialBalance!N63` |
| F3 | LP stands for 5800 and 5803, and a read of LP gives 5800. Today 5803 reads back as 5803. After the change a loan interest journal loses its account in a workbook round trip, and the check "No line is coded as loan interest (5803)" no longer warns. No fixture has such a journal. | `app/lib/book-checks/ltd.js` line 1221 |
| F4 | BD is bad debts written off in Journals and a transfer to the credit card in the bank workbooks. | `BANK_TRANSFER_CODES`, `app/lib/ltd-layout.js` line 41; `app/templates/ltd/ltd-guide.md` line 318 |
| F5 | Net wages due is NW in Journals and W in the bank workbooks. The rule above the table keeps a bank code where one exists. | `BANK_CODE_ACCOUNTS`, `app/lib/posting-rules.js` |

No other short code repeats, and no long code repeats.

## The codes

Short codes are JNL1's (unique within Journals; the bank codes kept where a bank code exists). Long codes are JNL2's, agreed by the operator.

| TB row | Account | Name | Short | Long |
|---|---|---|---|---|
| 20 | 1300 | Trade debtors | DR | trade-debtors |
| 20 | 1310 | Doubtful debts provision | DDP | doubtful-debts-provision |
| 21 | 1350 | Prepayments and accrued income | PA | prepayments-and-accrued-income |
| 27 | 2350 | Accruals and deferred income | AC | accruals-and-deferred-income |
| 28 | 2100 | Trade creditors | CR | trade-creditors |
| 29 | 2150 | Net wages due | NW | net-wages-due |
| 30 | 2160 | Deductions from wages due | WD | wage-deductions-due |
| 30 | 2170 | Pension contributions due | PN | pension-contributions-due |
| 31 | 3200 | Dividends | DV | dividends |
| 32 | 2410 | CIS liability | RC | cis-liability |
| 33 | 2200 | VAT liability | RV | vat-liability |
| 34 | 2400 | PAYE and NI liability | RP | paye-and-ni-liability |
| 37 | 1400 | Long term debtors | LDR | long-term-debtors |
| 38 | 2700 | Provisions for liabilities | PRV | provisions-for-liabilities |
| 39 | 2500 | Directors loan account | DL | directors-loan-account |
| 40 | 2600 | Long term creditors | LCR | long-term-creditors |
| 41 | 2610 | Loans due within one year | LN | loans-due-within-one-year |
| 43 | 3100 | Retained earnings | RE | retained-earnings |
| 44 | 3300 | Capital reserves | CAP | capital-reserves |
| 53 | 4000 | Sales product A | SA | sales-product-a |
| 54 | 4001 | Sales product B | SB | sales-product-b |
| 55 | 4002 | Sales product C | SC | sales-product-c |
| 56 | 4003 | Other income | OI | other-income |
| 57 | 4004 | Investment grants received | IG | investment-grants-received |
| 60 | 5000 | Purchases of stock and materials | STK | stock-and-materials |
| 61 | 5001 | Subcontractors | SUB | subcontractors |
| 62 | 5002 | Other direct costs | ODC | other-direct-costs |
| 63 | 4900 | Exchange gains and losses | FX | exchange-differences |
| 65 | 5101 | Casual wages (non-PAYE) | CW | casual-wages |
| 66 | 5100 | Directors wages | DW | directors-wages |
| 68 | 5200 | Rent and rates | RR | rent-and-rates |
| 69 | 5201 | Light and heat | LH | light-and-heat |
| 70 | 5300 | Distribution and transport | TR | distribution-and-transport |
| 71 | 5301 | Equipment, tools and plant hire | EH | equipment-hire |
| 72 | 5400 | Repairs and maintenance | RM | repairs-and-maintenance |
| 73 | 5401 | Consumable materials | CM | consumable-materials |
| 74 | 5500 | Advertising and promotion | AD | advertising |
| 75 | 5501 | Telephone, postage and stationery | TPS | telephone-postage-and-stationery |
| 76 | 5600 | Travel and hotels | TH | travel-and-hotels |
| 77 | 5601 | Motor vehicle expenses | MV | motor-expenses |
| 78 | 5700 | Insurance | IN | insurance |
| 79 | 5701 | Leasing charges | LE | leasing-charges |
| 80 | 5800 | Legal and professional fees | LP | legal-and-professional |
| 80 | 5803 | Interest payable (shown with legal and professional) | INT | interest-payable |
| 81 | 4005 | Bad debts written off | BW | bad-debts-written-off |
| 82 | `bank-interest-paid` | Bank interest paid | J | bank-interest-paid |
| 84 | 5801 | Charitable donations | DON | charitable-donations |
| 85 | 5802 | Goodwill written off | GW | goodwill-written-off |
| 90 | 5502 | Business entertainment | ENT | business-entertainment |

### Long codes for the rest (JNL2's rule)

JNL3 holds these in code. The code names the account; `accountMainDescription` keeps the person's own name for it, such as "Cheese" or "Rent received".

| Account | Long code |
|---|---|
| Company 0000, 0010, 0020, 0030, 0040 | `land-and-buildings`, `plant-and-machinery`, `fixtures-and-fittings`, `computer-equipment`, `motor-vehicles` |
| `0000-depreciation` to `0040-depreciation` | the class's code with `-depreciation` |
| 0050, `0050-amortisation` | `intangible-assets`, `intangible-assets-amortisation` |
| 1100, 1310, 1500 | `stock`, `doubtful-debts-provision`, `share-capital-not-paid` |
| 1200, 1210, 1220, 1230 | `current-account`, `savings-account`, `cash-account`, `credit-card-account` |
| 2170, 2300, 2610, 2620, 2710 | `pension-contributions-due`, `corporation-tax-liability`, `loans-due-within-one-year`, `finance-lease-liabilities`, `deferred-tax` |
| 3000, 4006, 4900, 5900 | `share-capital`, `fixed-asset-sales`, `exchange-differences`, `fixed-asset-purchases` |
| Self Employed, where it differs from the Company: 5101, 5201, 5501, 5801 | `wages-and-salaries`, `premises-costs`, `general-admin`, `other-expenses` |
| Basic Sole Trader, where it differs: 5001, 5002, 5101, 5200, 5501, 5801 | `direct-costs`, `other-expenses`, `employee-costs`, `premises-costs`, `general-admin`, `bad-debts-expense` (4005 is also in this chart) |
| Taxi Driver, and a Basic Sole Trader book on the taxi chart: 4000, 4001 | `fares`, `other-business-income` |
| the same chart: 5100, 5200, 5300, 5400, 5500, 5600 | `fuel`, `car-hire`, `repairs-and-maintenance`, `road-tax-and-insurance`, `employee-costs`, `premises-costs` |
| the same chart: 5700, 5800, 5900, 6000, 6100, 6200, 7000 | `general-admin`, `advertising`, `legal-and-professional`, `interest-payable`, `bank-charges`, `other-expenses`, `fixed-asset-purchases` |

## Tasks

| Task | Repository, release | What | Follows | Model | Size (files) |
|---|---|---|---|---|---|
| JNL3 | spreadsheets, A | The code tables, the `diya-gl/5` schemas, and a reader for both forms | — | Opus | ~17 |
| JNL4 | submit | Pin release A | JNL3 published | Sonnet | ~9 |
| JNL5 | spreadsheets, B | A second address for the workbook templates | JNL3 | Sonnet | ~8 and one workbook |
| JNL1 | spreadsheets, B | Journals by short code | JNL5, JNL4 on prod | Opus | ~22, and the packages that CI generates |
| JNL6 | spreadsheets, B | The Company manual and documents show short codes | JNL1 | Sonnet | ~6, and the generated pages |
| JNL7 | spreadsheets, C | Account numbers become names: tables and calculators | JNL1 merged | Sonnet | ~21 |
| JNL8 | spreadsheets, C | Account numbers become names: checks, products and pages | JNL7 | Sonnet | ~23 |
| JNL2 | spreadsheets, C | Long codes in memory and in files | JNL8 | Opus | ~18 |
| JNL9 | spreadsheets, C | The fixtures, the samples and their generators in long codes | JNL2 | Sonnet | ~10 source, ~60 generated |
| JNL10 | spreadsheets, C | The tests in long codes | JNL9 | Sonnet | ~220, by a script, then two agents |
| JNL11 | spreadsheets, C | The pages, the messages and the format document show names and long codes | JNL2 | Sonnet | ~16 |
| JNL12 | submit | Pin release C; the MCP and the finance parsers use long codes | JNL2 to JNL11 published | Opus, then Sonnet | ~45 |
| JNL13 | submit | The sample workbooks, the video books and the Company manual video | JNL12 | Sonnet | ~14 |
| JNL14 | private | The books toolkit's configuration and the snapshot checks | JNL12 on `main` | Sonnet | ~12 |
| JNL15 | spreadsheets | Remove the old template address | JNL12 on prod | Haiku | ~4 |

Every task: **Owner** Claude Code.

### Dependency order

```
JNL3 -> release A -> JNL4 (Submit prod)
                                     |
              JNL5 -> JNL1 -> JNL6 -> release B
                                     |
        JNL7 -> JNL8 -> JNL2 -> JNL9 -> JNL10 -> release C -> JNL12 (Submit prod) -> JNL13, JNL15
                            \-> JNL11 ----------^                   \-> JNL14
```

JNL5 can be built while JNL4 deploys. Each release is one pull request; the tasks of a release are commits on its branch. JNL2, JNL9, JNL10 and JNL11 are green only together, so release C merges after the last of them. JNL15 and JNL13 can run at the same time.

A release reaches npm only when its commit on `main` has the commit status `excel-sweep` at success (`publish-diya-gl.yml` line 127). Run `node app/bin/write-sweep-set.js --out target/excel-sweep` and `excel.sh --sweep` on it (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh`). The Homebrew formula follows npm by itself (`update-formula.yml` in `homebrew-diya-gl`).

### What every brief carries

- spreadsheets: a worktree from `scripts/worktree-add.sh`; the `orient-spreadsheets` and `excel` skills first; proof is `npm test`, whose verdict line is in the report. Facts about a cell come from the workbook's XML.
- submit: a worktree from `scripts/worktree-add.sh`, then `npm run bundle`, then `npm ci` in `mcp/`; proof is `npm test` and `npm test` in `mcp/`; `npm run linting` and `prettier --check` on the changed files.
- No alias, no second name for an account and no code path that accepts a number outside the two readers. No reference to this plan, a task label or a date in code, comments or test names.
- Commit before a long verification; `git add` only the task's files; push nothing; report the branch, the commits, the files, the proof lines and what is undone.

## JNL1: Journals by short code (spreadsheets, release B)

1. Column C is a dropdown (a list data validation) of the short codes in the code row. The L:M table and the formulas of column H go. Columns I (month), J (debit less credit) and K (year) keep their letters. The category columns start at L.
2. One category column per journal code. Above the entries: row 1 title, row 2 note, rows 3 to 14 the twelve month totals, one per month of the year from `Admin`'s year start, row 15 the year total, row 16 the check, row 17 the name, row 18 the headings of A to K and the codes. The entries are rows 19 to 318, 300 as now. A month total is `=SUMIFS(L$19:L$318,$I$19:$I$318,<month>)`; an entry cell is `=IF($C19=L$18,$J19," ")`. Rows 3 to 14 are an outline group, shown closed, so that the frozen rows leave room for entries.
3. `TrialBalance` takes the journal code in column A, which is empty today, so no column moves. The engine, Submit and the snapshot checks read `TrialBalance` by fixed column (`EJ`, the month closing columns). Each month's journal cell is `=INDEX(Journals!<month total rows>,<month>,MATCH($A<row>,Journals!<code row>,0))`. Where two codes land on one row, the cell adds the two, with the second code in the formula. No journal line carries a trial balance row. (Monthly totals: twelve month rows, the operator's choice of 2026-12-15, over a year total summed by date.)
4. Checks: each column's year total equals its twelve month rows and equals the twelve month journal cells of its `TrialBalance` row. One more cell compares the total of J with the total of all columns, because a pasted code that the list does not hold lands in no column.
5. The writer is `app/products/ltd/writes.js` (line 373, "In-year journal lines"): it writes the short code in C, and it throws for an account with no code. `journalTrialBalanceRow` stays the calculator's map from account to row and reads the row from JNL3's table. `app/products/ltd/layout.js` (lines 197 to 209) takes the new rows and loses `JOURNALS_TABLE_COLUMNS`; `app/lib/anchors/ltd.js` line 600 follows it. JNL3's reader already reads both sheets.
6. The codes of the five accounts of F1 and F2 have their columns. Row 63 of `TrialBalance` gains the journal cells, the closing cells and `EJ63`, and `MnthP&L` row 36 adds row 63, as the engine does.
7. `CONTEXT_LIMITED_COMPANY.md` (line 270) describes the new sheet.

**Tests that change**: `ltd-journals-sheet`, `ltd-journals-recalc`, `ltd-journals-recalc-june`, `ltd-loans-recalc`, `ltd-provisions-recalc`, `ltd-package-read-back`, `xlsx-exporter`, `provisions-share-capital`, `accrual-opening-roundtrip`, `posting-rules`, `exchange-differences` (all `app/test/*.test.js`).

**Proof**: a book with one journal on every code goes to a workbook and back with the same lines, LP and INT apart. Two Company fixtures have in-year journals that post (`examples/brickwork-pro-accruals/ltd`, `examples/cheese-shop/l7`), and they hold 1350, 2350, 5100, 5101, 5700 and 5800 only, so the test builds the rest. The trial balance and the published accounts of every Company fixture are unchanged. Each new check fails when one cached value is corrupted. `SWEEP_BOOKS` (`app/bin/write-sweep-set.js`) gains the accruals book, because its Company book has no journal on the sheet. `generate-ltd.yml` with `skip-commit` is green on the branch. **Size**: ~22 files and the template; CI commits the 95 packages after the merge.

## JNL2: long codes in diya-gl (spreadsheets, release C)

DIYA-GL books name an account by number (`accountMainID`) today, and some accounts already have long ids (`paye-wages`, `loss-on-disposal`, `depreciation`, `bank-charges` in `app/lib/account-classes.js`). JNL2 gives every account of every product chart its long code from the tables above. One long code means one account in every product, which removes the clash of 5801 and of the numbers like it.

JNL7 and JNL8 leave each account number in one place, JNL3's `app/lib/account-codes.js`. JNL2 then:

1. Sets the value of each account name to its long code. The number stays only in the table that the two readers use. `LTD_SALES_CODE_MAP`, `LTD_PURCHASE_CODE_MAP`, `SE_PURCHASE_CODE_MAP`, `BST_PURCHASE_CODE_MAP` and `TAXI_PURCHASE_CODE_MAP` are keyed by long code. `TAXI_BST_PURCHASE_CODE_MAP` folds into the Basic Sole Trader map and `resolveBstPurchaseCodeMap` goes, because the codes no longer clash; the choice of chart moves into the book reader.
2. Adds `migrateToV5` to `app/lib/diya-gl-v5.js`: it runs `migrateToV4`, then changes every field that names an account. In a line: `accountMainID` and `diya-gl:bankAccountID`. In the book: the keys of each `accounts` table, of `openingBalances.bankAccounts` and of `diya-gl:statementBalances`; `budget[].accountMainID`; `diya-gl:matchRules[].accountMainID`; `diya-gl:importLog[].bankAccountID`; `diya-gl:bankReconciliations[].account`. The word `bank`, where a field allows it, stays.
3. Changes the same values inside `diya-gl:history[]`: the `before` and `after` of `lines`, and the pointers and values of `book`. `undoLastChange` (`app/lib/diya-gl-history.js` line 312) writes them back, and it refuses when they differ from the book.
4. Passes an account outside the product's chart through as it is. The check that names it today still names it.
5. Removes release A's reader that turned `diya-gl/5` into numbers. Every writer writes `diya-gl/5`: `stampV4` and `bookAsV4` become `stampV5` and `bookAsV5` in their six importers (`app/bin/export.js`, `diya-gl-interchange.js`, `diya-gl-new-book.js`, `ixbrl-summary-book.js`, `mcp/diya-gl-tools.js`, `xlsx-exporter.js`), and `FORMAT_VERSION` in `scripts/build-provenance-data.mjs` line 53 moves.
6. Keeps the order that people see. Accounts sort by id in `book-queries.js` line 308, `ledger-reports.js` lines 287, 1282 and 1289, `diya-gl-canonical.js` line 317, `scenario-extractor.js` line 1294, and `web/diya-gl.co.uk/public/` (`data.js` 405, `products/ltd.js` 598 and 620, `products/se.js` 585). A sort of long codes is alphabetical. Each takes the order of the chart in `account-codes.js`; a JavaScript object also stops putting its keys in number order.
7. `app/products/ltd/writes.js` line 389 and the reader at `xlsx-exporter.js` line 1864 take the long code through JNL3's short code table.
8. The browser's saved working book: `loadFromBookAndLines` (`web/diya-gl.co.uk/public/data.js` line 637) opens the IndexedDB record with no migration. It calls `migrateToV5`, which `app/lib/diya-gl-engine.js` exports.

One effect to state in the release note: a saved answer to a check (`diya-gl:checkAnswers`) holds a digest of its lines (`linesBehindDigest`, `app/lib/check-answers.js` line 54). The account ids are in those lines, so the answers of a converted book clear and the checks ask again.

**Proof**, with JNL9 and JNL10: every fixture and ladder book reads, converts and round-trips. The published accounts and the tax figures of every fixture are unchanged (`diya-gl/parity.sh`, and `examples/parity/` differs in ids and order only). A number-form copy of one book per chart (Company, Self Employed, Basic Sole Trader, Basic Sole Trader on the taxi chart, Taxi Driver) with a history, a budget, a match rule, an import log and a reconciliation opens, undoes its last change and saves. `git grep` finds an account number in `account-codes.js` and the number-form fixtures only. **Size**: ~18 files.

## JNL3: the code tables and a reader for both forms (spreadsheets, release A)

1. `app/lib/account-codes.js` (new): per product chart, each account's name in code, its number, its long code and its place in the chart. The charts are Company, Self Employed, Basic Sole Trader and Taxi Driver; a Basic Sole Trader book on the taxi chart takes the taxi one. It covers every account that `accountClasses` gives (`app/lib/account-classes.js`) and every number in the five purchase and sales code maps. A test holds each chart one to one both ways, and holds that one long code has one accounting meaning over all charts.
2. `app/lib/journal-codes.js` (new): each short code with its Company account, its trial balance row and its name, from "The codes". A test holds it equal to `journalTrialBalanceRow` and to the accounts that take journals (`REGISTER_OWNED_ACCOUNTS`, `app/lib/journal-accounts.js`).
3. `diya-gl-book-v5.schema.json` and `diya-gl-lines-v5.schema.json`, beside v4 in `web/spreadsheets.diyaccounting.co.uk/public/schema/`. They are v4 with one change: an account id is `^[a-z0-9]+(-[a-z0-9]+)*$` in place of `^[0-9]{4}$` (nine patterns: the six `accounts` tables, `openingBalances.bankAccounts`, `diya-gl:statementBalances`, which reads `^([0-9]{4}|bank)$` today, and `diya-gl:importLog[].bankAccountID`). PRA1's accounts and its new fields are in v4 first, and v5 is made from that. `app/lib/diya-gl-canonical.js` line 316 reads the pattern by its text, so it takes the section's one pattern in place of the literal.
4. `SCHEMA_VERSIONS` and `SCHEMA_VERSION_OF_FORMAT` (`app/lib/app-resources.js` lines 196 and 210) gain v5. A marker later than the engine knows gets its own refusal: the format that the file states, the latest that this version reads, and "update diya-gl". Today `schemaVersionOf` (line 223) takes an unknown marker as v2, and `InvalidDiyaGlBookError` (`app/lib/diya-gl-interchange.js:114`) says that the book is newer, names no format and lists v2 schema errors.
5. A `diya-gl/5` book becomes numbers in memory and is marked `diya-gl/4`, at the three `migrateToV4` call sites (`diya-gl-loader.js` 382, `diya-gl-roll-forward.js` 785, `diya-gl-interchange.js` 388). This reader goes in JNL2.
6. `extractJournalEntries` (`app/lib/xlsx-exporter.js` line 1875) finds the Journals heading row by its text ("Date" in A) and reads the rows under it. A number in C is an account number; a text is a short code.

**Proof**: `npm test`; a `diya-gl/5` copy of each chart's fixture gives the same report as the original; a sheet in JNL1's layout and the sheet of today give the same lines; every file that this release writes is byte for byte what the release before wrote, the version stamp apart. **Size**: ~17 files.

## JNL4: Submit pins release A (submit)

`package.json` line 460 and `mcp/package.json` line 37 move from 1.2.122 to the published version, with both lockfiles. When that version takes the Class 2 rate from the book's year (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_UKULELE.md`, "The Class 2 rate"), remove `bookWithRates` and `withoutAddedRates` with every use. Rebuild `web/public/lib/books-bundle.js` (`npm run bundle:books`; it takes every schema version from `SCHEMA_VERSIONS`), `mcp/lib/help-index.json` (`npm run build:mcp-help-index -- --fetch`) and `web/public/lib/rates/rates-data.js` (`npm run build:rates-page`). Add one `diya-gl/5` book to `mcp/test/fixtures/`, and test that the MCP opens it, saves it and gives the VAT figures of its number form. The refusal in `mcp/lib/book-tools.js` (line 496) does not fire, because release A holds the book as `diya-gl/4`.

**Proof**: `npm test`, `npm test` in `mcp/`, `npx playwright test --project=browser-tests web/browser-tests/booksImport.browser.test.js`, then the deploy to prod. Release C waits for this deploy, because from then on a book saved at diya-gl.co.uk is `diya-gl/5`. **Size**: ~9 files, as 7c165c7b19.

## JNL5: a second address for the workbook templates (spreadsheets, release B)

1. The current templates are served at `https://diya-gl.co.uk/assets/2/templates/`. `DEFAULT_TEMPLATE_SOURCE` moves to `https://diya-gl.co.uk/assets/2/` in `app/lib/app-resources.js` line 46 and `app/lib/diya-gl-view-server.js` line 22. The site's own loader (`web/diya-gl.co.uk/public/bundle-resources.js`) and the offline runner (`scripts/build-runner.mjs` lines 326 to 332) read the same tree.
2. The old address `assets/templates/` serves the same files, with two exceptions: `ltd/Financialaccounts.xlsx` and `ltd/Fixedassets.xlsx` are the files from before JNL1 and WCT1 (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_VENTURE.md`). Keep those copies in `app/templates-1/ltd/`. `scripts/build-diya-gl-bundle.mjs` (line 268) writes both trees. `DiyaGlSiteStack.java` deploys with `prune(true)` (line 389), so the build has to write the old tree on every deploy.
3. `GENERATE_DIR` (the download page's copy, line 345) ships with its own engine and needs no second tree.

**Proof**: `app/test/app-resources-template-fetch.test.js` covers the new address. On ci, engine A from npm writes the accruals book with `DIYA_GL_TEMPLATE_SOURCE=https://ci.diya-gl.co.uk/assets/`, and the recalculated `TrialBalance!EJ91` is 0 with `EJ27` at the accruals. **Size**: ~8 files and one 209 KB workbook.

## JNL6: the Company manual and documents show short codes (spreadsheets, release B)

`app/templates/ltd/ltd-guide.md`, "Journals" (line 502): pick a code from the list; PA for a prepayment, AC for an accrual; the L7 table in codes (LP, AC, DW, PA, IN) from `Journals!A19`; the codes with their names in place of "The table at the right lists every account". Add a screenshot of the sheet to `app/templates/ltd/screenshots/`. The build writes `guides/ltd.html` and `guides/ltd.index.json` (`node app/bin/build-manuals.js`). Change `diya-gl/README.md` (line 428) and `diya-gl-docs.md` (line 1452), which describe the sheet. The help page and the knowledge base articles name no account number.

**Proof**: `npm test`; the `visual-review` skill on the screenshot and the section at 1440 and 390. **Size**: ~6 files and the generated pages.

## JNL7: account numbers become names, tables and calculators (spreadsheets, release C)

Replace each account number literal with the name from `account-codes.js`. No value changes, so no test changes. Files, all in `app/lib/`: `account-classes.js`, `scenario-extractor.js`, `posting-rules.js` (the `POSTING_RULES` words too), `journal-accounts.js`, `calculators/ltd.js`, `calculators/se.js`, `calculators/se-derivations.js`, `ltd-layout.js`, `xlsx-exporter.js`, `diya-gl-roll-forward.js`, `diya-gl-new-book.js`, `loans.js`, `directors-loan.js`, `provisional-lines.js`, `payroll-journal-import.js`, `paye-report.js`, `diya-gl-loader.js`, `diya-gl-edits.js`, `diya-gl-cost-kinds.js`, `diya-gl-reconcile.js`, `diya-gl-match.js`. The Welsh names in `account-classes.js` take the same keys. `account-codes.js` imports none of these files: `account-classes.js` and `scenario-extractor.js` already load in a circle.

**Proof**: `npm test`, and `examples/parity/` unchanged. **Size**: ~21 files.

## JNL8: account numbers become names, checks, products and pages (spreadsheets, release C)

As JNL7, for `app/lib/book-checks.js`, `app/lib/book-checks/{ltd,se,taxi,ltd-filings}.js`, `app/lib/ixbrl-accounts.js`, `app/lib/ixbrl-summary-book.js`, `app/products/{bst,taxi}.js`, `app/products/ltd/{cell-map,writes}.js`, `app/products/ltd/checks/{ledgers,index,statement-ties,company-registers}.js`, `app/products/se/{cell-map,writes}.js`, `app/products/se/checks/ledgers.js` and `app/data/hmrc/sa103-single-file-mapping.json` with its reader. The pages take the names from the engine, which exports them: `web/diya-gl.co.uk/public/products/ltd.js` (line 129), `se.js` (117, 581), `taxi.js` (128) and `taxi-takings.js` (29).

**Proof**: as JNL7, and `npm run test:browser`. **Size**: ~23 files.

## JNL9: fixtures, samples and their generators in long codes (spreadsheets, release C)

The generators take the names: `app/lib/cheese-shop.js`, `cheese-shop-company.js`, `cheese-shop-driver.js`, `diya-gl-sample-book.js`, `app/bin/extract-scenarios.js`, `scripts/generate-precision-code-data.cjs`. Then run `npm run extract-scenarios`, `app/bin/build-cheese-shop.js` and `scripts/build-sample-ladder.mjs`, and write `examples/parity/` again. That changes the 29 `examples/**/book.toml` and their lines, and `app/lib/diya-gl-sample-ladder.js`. `app/lib/diya-gl-tutorial-definitions.js` says the account's name in its words: "to Joinery work", "to Materials", in place of "(4000)" and "account 5000". Keep five books in number form as `app/test/fixtures/number-form/`, for JNL2's proof.

**Proof**: `npm run gate:fixtures`; every report figure equals the one before. **Size**: ~10 source files, ~60 generated.

## JNL10: the tests in long codes (spreadsheets, release C)

About 220 files in `app/test/` and `web/browser-tests/` hold account numbers in quotes or as keys. Write a one-off script that replaces them through `account-codes.js` by the product of the fixture that each test loads, then read each file that loads more than one product or the Basic Sole Trader book on the taxi chart. Leave the script out of the commit. A test that proves the old form keeps its numbers: `diya-gl-v3`, `diya-gl-v3-validation`, `diya-gl-schema-v3` and the number-form tests.

**Proof**: `npm test -- --all`. **Size**: ~220 files, one kind of change. The first agent writes and runs the script. Then two agents read the files at the same time: one takes `app/test/` (191), the other `web/browser-tests/` (28) and the number-form tests.

## JNL11: pages, messages and the format document (spreadsheets, release C)

1. diya-gl.co.uk shows the account's name first. The pickers read "Cheese" and give the code in brackets only when two accounts have one name (`shell.js` lines 2389 to 2428 and 2785). The trial balance shows the name, with the code under it in the muted style (`products/ltd-ledger.js` lines 348 to 380), and fits at 320 wide. An account with no name shows its code (`data.js` lines 392 and 408, `products/ltd.js` 601, `products/se.js` 592). The trace list (`shell.js` line 3831) shows the name.
2. Messages that print a number give the name: "long-term creditors (2600)" (`app/lib/book-checks/ltd.js` line 1090), "loan interest (5803)" (line 1221), and the MCP descriptions in `app/lib/mcp/diya-gl-tools.js` (lines 979, 1143, 1167, 1169, 1302).
3. The format document `diya-gl-docs.md` (about 45 lines name a number; section 9, Versioning, gains `diya-gl/5` and the table of old numbers), `spec.html` (`app/bin/build-diya-gl-spec.js` reads v5) and `diya-gl/README.md` (lines 402, 421, 504 and 563).

**Proof**: `npm test`; axe-core; the `visual-review` and `ui-ux-pro-max` skills on the pages at 1440, 390 and 320. **Size**: ~16 files.

## JNL12: Submit pins release C, and its tools use long codes (submit)

1. The pin, as JNL4. `scripts/build-mcp-help-index.mjs` reads the v5 schemas (lines 300, 365 and 366). `mcp/test/book-tools.test.js` (lines 138 to 165) takes `diya-gl/6` as the later format and `diya-gl/5` as the written one; `app/unit-tests/services/accrualBookAccounts.test.js` line 44 and `web/unit-tests/books-bundle.test.js` (lines 154 to 180) follow.
2. `mcp/lib/finance/book-from-workbook.js`: `OPENING_JOURNAL_ACCOUNTS` (16 accounts), `OPENING_JOURNAL_BANK_ACCOUNTS` and `CLOSING_BANK_ROW` take the names from diya-gl's `account-codes.js`. The other parsers in `mcp/lib/finance/` take their accounts as parameters and need no change.
3. Tool descriptions: `book-read-tools.js` line 125, `hosted-bank-lines-tools.js` line 169, `hosted-write-tools.js` lines 368, 407, 408, 561 and 815 (all in `mcp/lib/`). Make the error for an undeclared id name the `chart` tool. A chat that still holds a number from before gets that error, and the next call reads the chart. The descriptions reach OpenAI's scan of the connector.
4. `web/public/mcp-harness/tutor-lesson.json`, `web/developer/mcp-api.html` (`scripts/build-developer-site.mjs`), `.claude/skills/company-book/SKILL.md`.
5. **Submit's own readers of an account number.** `app/services/selfEmploymentAdjustments.js` holds `TURNOVER_ACCOUNTS`, `BAD_DEBT_ACCOUNTS` and `LOAN_INTEREST_ACCOUNTS` as numbers (lines 67 to 71), and `summaryFieldOf` serves the year-end adjustments and `selfEmploymentSources.js`. With a book in long codes they match nothing and give no error. They take the names from diya-gl's `account-codes.js`, as `OPENING_JOURNAL_ACCOUNTS` does. The same for the two lines that `web/public/lib/test-data-generator.js` makes (147 and 148) and the words of `hosted-write-tools.js` that name 2350 and 1350 (436 and 437). `git grep` for a four-digit account in quotes over `app/`, `web/public/lib/`, `web/public/widgets/` and `mcp/lib/` then finds none.
6. Tests: `selfEmploymentAdjustments`, `selfEmploymentSources`, `companyBookResults`, `propertyMarks` (`app/unit-tests/services/`), `hosted-property-tools`, `itsa-tools`, `attached-records`, `labels` (`mcp/test/`), the browser tests that hold `"4000"`, and `bank-lines`, `book-from-workbook`, `book-read-tools`, `book-tools`, `hosted-bank-lines-tools`, `hosted-source-tools`, `hosted-write-tools`, `mail-invoices`, `paypal-lines`, `paypal-statement-lines`, `stripe-lines` (`mcp/test/`), `app/unit-tests/services/ct600Figures.test.js` (line 346, the pattern `/^400\d$/`), `behaviour-tests/mcpHosted.behaviour.test.js` (lines 370 and 493) and `behaviour-tests/steps/behaviour-companies-house-accounts-steps.js` (line 606).

The books in `fixtures/diya-gl/` and `mcp/test/fixtures/` stay in number form: they are the proof that a customer's stored book still opens. The VAT, accounts and Company Tax Return derivations read the engine's results by workbook cell, not by account, so they do not change (`app/services/microEntityAccountsFromResults.js` line 101). The Income Tax ones of step 5 read accounts. `app/functions/diyaGl/diyaGlPut.js` stores the file as sent. `app/lib/bookHistory.js` reads each saved version through the engine, so a versions file mixes no forms. No web page, help text or plugin file names an account number.

**Proof**: `npm test`, `npm test` in `mcp/`, the books import browser tests; on ci, `npm run test:mcpHostedBehaviour-ci` on a book saved in number form before the deploy. Every figure in `accrualBookAccounts`, `ct600Figures` and `ctComputationsIxbrl` is unchanged. A book in numbers and the same book in long codes give the same year-end adjustments and the same sources of each quarter, for the Self Employed, Basic Sole Trader and Taxi Driver charts. **Size**: ~45 files, two agents: the code, then the tests.

## JNL13: sample workbooks, video books and the Company manual video (submit)

1. `node videos/fixtures/ladder/write-ladder-workbooks.mjs` writes L1 to L8 again with release C's engine; only L5 to L7 change in substance.
2. `node scripts/write-video-books.js` writes the books of `videos/books/` (11 files on 2026-12-25) in long codes, which is the form that a customer downloads. The script holds account numbers of its own (lines 33, 47, 66, 67 and 107 to 114): they take the names. `writeVideoBooks.test.js` holds the files to the script.
3. `videos/manual-company.json`, scene `year-end` (line 567): the first entry is `Journals!A19` and the crop shows rows 17 to 24. The caption says to pick a code. Record it on the simulator (`video-capture.yml` with `environment-name=simulator`), review it with the `visual-review` skill, and publish it with the `video-publish` skill.

**Proof**: the year-end still shows the dropdown codes and the category columns; `npm test` passes. **Size**: ~14 files, 8 of them workbooks.

## JNL14: the books toolkit and the snapshot checks (private)

The toolkit loads Submit's parsers from the pinned worktree, so nothing changes until that worktree moves past JNL12. In the same session: move the worktree (`git -C ../submit-worktrees/books-toolkit checkout --detach origin/main`, then `npm ci` in its `mcp/`); change the account ids in `finance/books/<entity>/` (`labels.toml`, `toolkit.toml`, `recurring.toml`, `expected.toml`, `adjustments.toml`, `manual.jsonl`); build the open year's book again. `tools/books/lib/` takes every id from that configuration; its tests hold ids of their own. `tools/plugin/skills/verify-snapshot/scripts/` reads a book by number: `findings.py` (lines 79 to 98), `trace.py` (lines 30 and 32), `tb.py` (line 11).

**Proof**: `npm test` in `tools/books/`; the rebuilt book has the same lines, balances and VAT figures as the one before; `verify-snapshot` gives the same findings. **Size**: ~12 files.

## JNL15: remove the old template address (spreadsheets)

In wave set `walrus` (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_WALRUS.md`, defined 2026-12-26).

When Submit's prod runs release C, take the old tree out of `scripts/build-diya-gl-bundle.mjs` and delete `app/templates-1/`. An engine from before release B then gets a 404 that names the address (`ResourceUnavailableError`, `app/lib/app-resources.js`), in place of a wrong workbook. An engine that has its templates in its cache still works.

**Proof**: after the deploy, `curl -sI https://diya-gl.co.uk/assets/templates/ltd/Financialaccounts.xlsx` gives 404 and the `/assets/2/` address gives 200; Submit's prod download of a Company book as a package works. **Size**: ~4 files.

## Effect on other plans

- `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md`: Ledger shares saved books with Submit, so it needs release A or later before release C reaches prod. Its browser copy of a book needs the same `migrateToV5` call as JNL2's step 8.
- `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_USABILITY.md`: a walkthrough picture of the Journals sheet (BMN5) is taken after release B.

## Answers

1. **The five accounts of F1 and F2** take codes: DDP for 1310, LN for 2610, J for `bank-interest-paid`, PN for 2170 and FX for 4900. Each has its own column; two columns add into rows 20 and 30 (operator, 2026-12-23).
2. **F3 to F5:** INT for 5803 and BW for 4005; NW stays. INT and LP have a column each and add into row 80 (operator, 2026-12-23).
3. **The two readers of the old numbers stay.** The next review of them is six years after the last accounting period that was written in numbers, the time that a company keeps its records.
4. **The workbook change of JNL1** is approved as a closed list (operator, 2026-12-23): in the Company `Financialaccounts.xlsx` alone, the `Journals` tab (a list of short codes in column C; the table in L:M and the formulas of column H go; one column per code from L; rows 1 to 18 hold the month totals, the year total, the check, the names and the headings; the entries are rows 19 to 318), the `TrialBalance` tab (the codes in column A, the month journal cells that look up the code, and the journal, closing and `EJ` cells of row 63) row 36 of the `MnthP&L` tab, which adds row 63, and `PubP&L!E39`, which adds `TrialBalance!EJ63` (operator, 2026-12-25). A cell outside the list is not changed. A worker who finds that one must change stops and reports it.

## The journal set

- **Releases B and C go out as one spreadsheets push.** Both wait only for Submit on release A. Three conditions: JNL5's old address ships in the same push; the cell comparison of JNL1 runs before JNL2 changes the ids, so that a difference has one cause; DIYA Ledger reads no book yet (its repository held no code on 2026-12-23), or runs release A.
- **Order.** `sheet` (JNL5, JNL1, JNL6), then `names` (JNL7, JNL8), then `codes` (JNL2, JNL9, JNL10, JNL11, green only together; JNL11 comes after JNL10, because the tests that JNL10 changes hold the words that JNL11 changes). Then JNL12, with the version of `mcp/server.json`, and JNL13 in one Submit push. JNL14 and JNL15 follow.
- **JNL1 also changes `PubP&L!E39`** (operator, 2026-12-25). The published profit and loss reads the trial balance itself: E39 is `TrialBalance!EJ83+TrialBalance!EJ88+TrialBalance!EJ89`, and it gains `+TrialBalance!EJ63`, so that a journal on FX reaches the published accounts. The engine's months and its published row 39 (`calculators/ltd.js`) take row 63 in the same task, and the proof has one FX journal whose published accounts are read.
- **The company's own book.** Before the spreadsheets push, move `../submit-worktrees/books-toolkit` to a commit that pins release A, because its engine refuses `diya-gl/5` until then. JNL14 moves it again, to JNL12's commit.
- JNL7 and JNL8 make their file lists again when they start: `figure-lines.js`, `summary-entry.js`, `entry-forms.js`, `products/bst.js` and `products/taxi-views.js` also hold account numbers, and wave sets thistle and ukulele add more.
- anvil's review of 2026-12-23 is in `../private.diyaccounting.co.uk/engineering/submit/evidence/solstice/review-thistle.md`.
- **Find each place by its name.** The line numbers in the briefs are of December 2026 and have moved. These are the present ones (submit cc7a64429, spreadsheets 5dad049b2, 2026-12-25):

| Brief | Place | Now |
|---|---|---|
| JNL1 | `writes.js` journal lines; `layout.js` `JOURNALS_TABLE_COLUMNS`; `anchors/ltd.js` | 396; 209; 600 |
| JNL2 | `migrateToV4` calls: `diya-gl-loader.js`, `diya-gl-interchange.js`, `diya-gl-roll-forward.js` | 395; 388; 789 |
| JNL2 | `undoLastChange`; `loadFromBookAndLines` in `data.js`; `linesBehindDigest` | 313; 663; 54 |
| JNL2 | the sorts by account id: `book-queries.js`, `ledger-reports.js`, `diya-gl-canonical.js`, `scenario-extractor.js` | 312; 288, 1283, 1290; 317; 1413 |
| JNL2 | the same on the site: `data.js`, `products/ltd.js`, `products/se.js` | 437; 610, 638; 574, 594 |
| JNL2 | the Journals part of `extractJournalEntries` in `xlsx-exporter.js` | 1899, 1988 to 2000 |
| JNL5 | `DEFAULT_TEMPLATE_SOURCE` in `app-resources.js`; in `diya-gl-view-server.js`, with `TEMPLATE_URL_PREFIX` | 54; 25, 26 |
| JNL5 | `build-diya-gl-bundle.mjs` writes the templates in two places | 335 to 364; 412 to 418 |
| JNL5 | `build-runner.mjs`; `prune(true)` in `DiyaGlSiteStack.java` | 283, 336 to 338; 390 |
| JNL6 | `ltd-guide.md` "Journals" | 541 |
| JNL6, JNL11 | `diya-gl-docs.md` | `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-docs.md` |
| JNL10 | the test files with an account number in quotes | 219: 191 in `app/test/`, 28 in `web/browser-tests/` |
| JNL11 | `book-checks/ltd.js`; `diya-gl-tools.js` | 1098, 1229; 1002, 1166, 1190, 1192 |
| JNL12 | `build-mcp-help-index.mjs`; `hosted-write-tools.js`; `hosted-bank-lines-tools.js`; `book-read-tools.js` | 352, 418; 436, 457, 496, 929; 171; 125, 183 |
