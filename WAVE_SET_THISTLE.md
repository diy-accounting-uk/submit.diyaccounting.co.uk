<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: thistle

**The workbooks: one named change** (operator, 2026-12-23). JNL1 changes the Company `Financialaccounts.xlsx` and nothing else in any workbook: the `Journals` tab (a list of short codes in column C; the table in L:M and the formulas of column H go; one column per code from L; rows 1 to 18 hold the month totals, the year total, the check, the names and the headings; the entries are rows 19 to 318), the `TrialBalance` tab (the codes in column A, the month journal cells that look up the code, and the journal, closing and `EJ` cells of row 63) and row 36 of the `MnthP&L` tab, which adds row 63. A cell outside this list is not changed. A worker who finds that one must change stops and reports it.

## Operator assertions (verbatim)

> /wave-set PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md PLAN_PRODUCT_JOURNAL_CODES.md PLAN_GROWTH_ASSISTANT_JOURNEYS.md PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md (operator, 2026-12-23)

> "I recommend A to H" - agreed, just board tasks for this for now, I want solstice to land before widening scope (operator, 2026-12-23, on the Accounting tasks)

The operator's answers of 2026-12-23, each to a question of this set:

- The Journals tab, with the exact change above: "Yes, build it (Recommended)".
- The short codes: "Add five, change two (Recommended)". New: DDP for 1310, LN for 2610, J for `bank-interest-paid`, PN for 2170, FX for 4900. Changed: INT for 5803, BW for 4005.
- Property income: "Yes, add the four (Recommended)": PRA1, PRA2, PRA3 and PRA6 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` join the set, with that plan's recommended decisions.

## Status

defined 2026-12-23, and corrected the same day from anvil's review (four musts, twelve laters; submit a71e96d9b, spreadsheets 57c9bbe70). Held until the operator starts it. JNL1 waits for one more yes: the cell `PubP&L!E39` ("Facts for the briefs").

## The goal

Build and test in the cloud workers and on the laptop, and push only set branches. This set pays for two ci deployments and two prod deployments in each repository, not one, because the journal codes need it: Submit on prod must read a `diya-gl/5` book before diya-gl.co.uk writes one, and Submit can pin a diya-gl release only after spreadsheets has put it on npm. The rest of the set rides in those four pushes and adds none.

| Push | Carries | Waits for |
|---|---|---|
| 1. spreadsheets A | A library that reads both forms and writes the old one, the property accounts in the library, the app's frame, the self-employment quick entry, the assistant's filing view | nothing |
| 2. submit A | The pin of release A, the Income Tax forms, the list and its storage, billing, the connector's tools | push 1 on npm |
| 3. spreadsheets B | The new Journals tab, the long codes, the property quick entry, the File buttons, the automatic save | push 2 on prod |
| 4. submit B | The pin of release B, the samples, the whole storage journey tested, the videos and the listings | push 3 on npm |

`PLAN_PRODUCT_JOURNAL_CODES.md` has three spreadsheets releases, A, B and C. Its releases B and C are one push here: both wait only for Submit's pin of release A, which reads the new sheet and the new book. ACW3 and ACW11's app part are in push 3, because their buttons and saves need ACW4 and ACW11's API part on prod. The property entry is in push 3 too: Submit's engine refuses the new schema fields, and its forms refuse the new kinds, until push 2 is on prod.

Estimate: about 36 hours from the start to push 4 on prod. The basis is solstice's measured hour for each task of a chain. The chain that sets it is PRA1, JNL3, PRA2, PRA3, NMK10, AFJ2, push 1, JNL4, PRA6, NMK11, push 2, push 3, JNL12, push 4. Pushes 3 and 4 are built while the pushes before them run.

## The set

49 tasks. The briefs are in the plans.

| Push | Whole tasks | Parts of tasks |
|---|---|---|
| 1 | PRA1, PRA2, PRA3, JNL3, ACW7, ACW1, ACW2 (7) | NMK10 (self-employment), AFJ2 |
| 2 | JNL4, PRA6, NMK10, NMK11, NMK12, NMK13, NMK15, NMK21, ACW4, ACW5, ACW8, ACW9, ACW10, AFJ1, AFJ2, AMT1 to AMT6 (21) | ACW11 |
| 3 | JNL1, JNL2, JNL5 to JNL11, ACW3, ACW11 (11) | NMK10 (property), NMK13's DIYA-GL half |
| 4 | JNL12, JNL13, ACW12, NMK14, AMT7 (5) | none |
| After | JNL14, JNL15, AFJ3, AFJ4, AFJ5 (5) | none |

Beside the set, with no pull request: NMK15's private half (the questionnaire pass) and JNL14.

After the deploy, and why:

| Task | Reason |
|---|---|
| JNL15 | It removes the old template address, which engines use until push 4 is on prod. It rides the next spreadsheets pull request. |
| AFJ3, AFJ4 | A recording in claude.ai and one in chatgpt.com need the operator's sign-in and AFJ2 on prod |
| AFJ5 | It takes its pictures from AFJ3 and AFJ4 |

Not in the set: PRA4, PRA5, PRA7 and PRA8 (held in their plan), NMK26 of `PLAN_PRODUCT_USABILITY.md` (it can start when NMK11 lands), and the follow-ups of the storage proposal (D7, D11). Without PRA4 the package leaves property lines out by the loader's filter and does not name them; without PRA5 a landlord starts from the quick entry.

## Facts for the briefs

- `public/` is `web/diya-gl.co.uk/public/` in spreadsheets. The plans' line numbers date from before solstice: "Where the briefs' lines are now" has the current ones.
- **One long code, one meaning, for property too.** JNL3's tables cover PRA1's accounts. Their long codes take the prefix `uk-property-` or `foreign-property-` and the account's name, such as `uk-property-repairs-and-maintenance`.
- PRA1 changes the v4 schemas, and JNL3 makes the v5 schemas from them. PRA1 is therefore first, in the same batch.
- **The readers of the old numbers stay** (question 3 of the journal plan, its recommended answer). No task of this set removes them.
- The Income Tax pages are not listed on Submit's prod. The DIYA-GL pages do not know that: a Self Employed book on prod shows two Income Tax buttons now (`products/se.js:1890`). NMK10 adds the list of the kinds that prod files to `public/cloud-config.js` (all kinds for any other Submit), `activitiesFor` in `submit-handoff.js` reads it, and ACW3 reads the same list.
- **A book that comes from a link or from the browser is read before it is used.** ACW4 and ACW8 pass it through the bundle's `readBookSource` before a figure or a file is made from it. Without that, a `diya-gl/5` book gives 0 in all nine VAT boxes and no error (tried on 1.2.122). Each has a test with a `diya-gl/5` book, run after JNL4.
- **One link for a company's accounts.** ACW3 always sends `micro-entity-accounts`. Submit's form works out the size and sends the person on to the small company form, with the book, when the micro-entity form does not fit. The company parsers of `widgets/handoff-arrival.js` take a link with no figures (ACW4).
- **`PubP&L!E39` (JNL1).** The published profit and loss reads the trial balance itself: E39 is `TrialBalance!EJ83+TrialBalance!EJ88+TrialBalance!EJ89`. Without `+TrialBalance!EJ63` there, a journal on FX is in the management profit and not in the published accounts, and the published balance sheet does not balance. The cell is not on the closed list until the operator says yes. If the answer is no, FX is refused in a workbook and row 63 stays as it is. The engine's months and its published row 39 (`calculators/ltd.js`) take row 63 in the same task, and the proof has one FX journal whose published accounts are read.
- DIYA Ledger's repository holds no code yet (read 2026-12-23), so no Ledger release has to come before push 3.
- JNL7 and JNL8 make their file lists again when W7 starts: `figure-lines.js`, `summary-entry.js`, `entry-forms.js`, `products/bst.js` and `products/taxi-views.js` also hold account numbers, and push 1 adds more.
- NMK21's picture builder exists (`itsa-se`, `itsa-bst` and `itsa-taxi` in `build-workbook-screenshots.js`): run it. JNL3's message for a later book exists too (`diya-gl-interchange.js:114`): what is left is that `schemaVersionOf` takes an unknown marker as v2, and that the message names the format.
- A spreadsheets worker cannot read Submit's plans: its brief carries the task's own text.
- ACW10 and AFJ2 both carry a person through sign-in and the purchase with `web/public/lib/next-form.js`. ACW10 is first, and AFJ2 uses what it leaves.

## Waves

A browser test belongs to the batch whose task names it. Batches that append to `i18n/cy.toml` or change a count in `infra/test/java` run side by side: the integrator joins them.

### spreadsheets, push 1

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| library | PRA1, then JNL3 | Opus | `app/lib/property-accounts.js`, `account-codes.js`, `journal-codes.js` (all new), `account-classes.js`, `app-resources.js`, `diya-gl-canonical.js`, `diya-gl-loader.js`, `diya-gl-interchange.js`, `diya-gl-roll-forward.js`, `diya-gl-new-book.js`, `xlsx-exporter.js`, `book-checks.js`, the v4 and v5 schemas |
| frame | ACW7, ACW1, ACW2 | Opus | `public/autosave.js`, `cloud.js`, `shell.js`, `mode.js`, `frame.js`, `embedded.css`, `diya-gl.css`, `ltd.css`, `se.css`, `taxi.css`, `taxi-views.css`, `public/products/taxi-takings.js` |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| derivations | PRA2, PRA3 | Opus | `app/lib/derivations/`, `diya-gl/README.md`, the property tests |

PRA2 first sends one UK property period to the HMRC sandbox (consolidated expenses beside residential finance costs), from a worker with ci credentials. State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| entry | NMK10's DIYA-GL half for self-employment | Opus | `public/summary-entry.js`, `submit-handoff.js`, `cloud-config.js`, `shell.js`, `bst.html`, `taxi.html`, `public/products/se.js`, `bst.js`, `taxi.js`, `app/lib/diya-gl-new-book.js`, `app/lib/derivations/itsa.js` |

State: pending.

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's DIYA-GL half, after AFJ1 of submit W1 | Opus | the files that AFJ1 lists; `public/shell.js`, `filing-dialog.js`, `filing-link.js`, `company-book.js`, `submit-handoff.js` are free for it |

State: pending.

**W5 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of the app in its column and expanded, the quick entry and the filing view, at 1440, 935, 801, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: pending.

### submit, push 2

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| design | AFJ1 | Opus | `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: the worker reports the design, and the coordinator writes it in. A choice that only the operator can make is asked then, before AFJ2 starts |
| tools | AMT1, AMT2, AMT4, then AMT3 | Opus | `app/functions/companies-house/companiesHousePublicDeadlinesGet.js` and its new service, `app/services/companiesHouseLookupLimit.js`, `mcp/lib/submit-tools.js`, `hosted-tools.js`, `server.js`, `app/functions/mcp/mcpHttp.js`, `McpStack.java`, the tax-source files and their module |
| edge | AMT5 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java` |
| billing | ACW9 | Opus | `app/functions/billing/`, `web/public/bundles.page.js` |
| list | ACW5, then ACW11's API part | Opus | `web/public/accounting.page.js`, `accounting/index.html`, `lib/book-store.js`, `lib/books-bundle.js`, `app/functions/diyaGl/diyaGlPut.js` |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| counts | AMT6 | Sonnet | `mcpHttp.js`, `app/lib/requestSource.js`, `app/data/dynamoDbMcpSessionRepository.js`, the lake view, `BusinessViews.java`, `app/lib/operatorSnapshot/` |
| forms | ACW4 | Opus | `widgets/handoff-arrival.js`, `widgets/books-import.js`, the accounts and Company Tax Return pages of `companies-house/`, `lib/book-store.js`, `lib/company-books.js`, `bundles.page.js` |
| places | ACW8 | Opus | `accounting.page.js`, `accounting/index.html`, `css/accounting.css`, `lib/book-places.js`, `lib/account-save.js` (both new) |

ACW8 reads what ACW7 writes through `/accounting/autosave.js`, which the DIYA-GL site serves, so push 1 is on prod before push 2. State: pending.

**W3** (after spreadsheets W3; the pin is a packed diya-gl of that wave until npm has release A)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| income-tax | JNL4, PRA6, NMK10's Submit half, NMK11 with NMK12 and NMK21, NMK13's pages, then NMK15 | Opus; NMK12, NMK15 and NMK21 Sonnet | both `package.json` files and lock files, the bundles, `mcp/test/fixtures/`, `widgets/books-import.js`, `widgets/handoff-arrival.js`, `web/public/hmrc/itsa/`, the Income Tax field modules, the Income Tax tests and steps, `scripts/build-mtd-calendar.mjs` |
| offer | ACW10 | Opus | `widgets/save-to-account-dialog.js` (new), `bundles.page.js`, `lib/next-form.js`, `submit.catalogue.toml`, `widgets/signed-out-panel.js`, `accounting.page.js` |

income-tax is a chain of agents on one branch. State: pending.

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's Submit half | Opus | the files that AFJ1 lists; `mcp/lib/handoff-tools.js`, `lib/vat-fill.js`, `lib/vat-return-record.js`, `lib/next-form.js` are free for it |

State: pending.

**W5 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the guide and site screenshots of the changed pages; `visual-review` of the list, Bundles, the filled accounts forms and the Income Tax forms, English and Welsh; `ui-ux-pro-max` | Sonnet | the pictures, the fixes that the review finds |

State: pending.

### spreadsheets, push 3

The base is the head of push 1, so these waves start while pushes 1 and 2 run.

**W6**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| sheet | JNL5, JNL1, then JNL6 | JNL1 Opus, the others Sonnet | `app/templates/ltd/`, `app/templates-1/ltd/` (new), `app/products/ltd/writes.js`, `layout.js`, `app/lib/anchors/ltd.js`, `app-resources.js`, `scripts/build-diya-gl-bundle.mjs`, `public/bundle-resources.js`, the Company guide |
| buttons | NMK10's property rows with NMK13's summary view and kind, ACW3, then ACW11's app part | Opus | `public/summary-entry.js`, `submit-handoff.js`, `shell.js`, `cloud.js`, `frame.js`, `diya-gl.css`, `public/products/*.js` |

State: pending.

**W7**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| names | JNL7, then JNL8 | Sonnet | the files that the two briefs list: `app/lib/`, `app/products/`, `public/products/` |

State: pending.

**W8**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| codes | JNL2, JNL9, JNL10 (two agents), then JNL11 | Opus; JNL9 to JNL11 Sonnet | the whole library, the fixtures, the tests; JNL11 owns `diya-gl-docs.md`, `diya-gl/README.md`, `app/lib/mcp/diya-gl-tools.js` and the pages' words |

These four are green only together. JNL11 comes after JNL10 because the tests that JNL10 changes hold the words that JNL11 changes. State: pending.

**W9 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of the Journals tab, its manual section, the account pickers, the trial balance and the File buttons at 1440, 390 and 320 | Sonnet | the fixes that the review finds |

State: pending.

### submit, push 4

**W6** (after spreadsheets W8; a packed diya-gl until npm has release B)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| pin | JNL12, then JNL13's files | Sonnet | both `package.json` files and lock files, the version in `mcp/server.json`, `mcp/lib/`, `scripts/build-mcp-help-index.mjs`, `videos/fixtures/ladder/`, `videos/books/`, `videos/manual-company.json` |
| copies | ACW12 | Opus | `lib/account-save.js`, `accounting.page.js`, the behaviour tests of the storage journey |
| income-videos | NMK14's scripts and hints | Sonnet | the Income Tax scripts of `videos/`, the hints of the Income Tax forms |
| listings | AMT7 | Sonnet | the text of `mcp/server.json`, the listing sources |

State: pending.

**W7 (look wave)**: the guide's pictures of the storage journey, and `visual-review` of the recordings. State: pending.

## Gates

- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W3 runs the 14 Income Tax suites.
- Push 1 writes byte for byte what the release before wrote, the version stamp apart (JNL3's proof), and no workbook differs from `main`.
- **Push 3, the workbooks:** a cell by cell comparison with `main` finds changes in the Company `Financialaccounts.xlsx` only, and only in the cells of the list at the top. It runs at the end of W6, before JNL2 changes the ids, so that a difference has one cause, and again on the set branch. Then `excel.sh --sweep` on the new template and on `SWEEP_BOOKS` with the accruals book. The sweep closes every open workbook, so the operator hears of it first.
- Push 3, the figures: the published accounts and the tax figures of every fixture are unchanged (`diya-gl/parity.sh`; `examples/parity/` differs in ids and order only).
- The submit set branches, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped on the laptop before each spreadsheets push.

## The push

1. **spreadsheets A.** One pull request. ci proofs: a book started, edited and saved in the column and expanded; each quick entry; the filing view. `/auto-merge`. Prod proofs: the same, and `/accounting/` on Submit.
2. The generators, a `deploy.yml` dispatch after them, the Excel sweep of what they changed, the `excel-sweep` status, `publish-diya-gl.yml`. Wait until npm serves the version.
3. **submit A**, with the pin moved from the packed file to npm. ci proofs: `submitVatBehaviour-ci`, `bundleBehaviour-ci`, `paymentBehaviour-ci` (ACW9, Stripe's test mode), `mcpHostedBehaviour-ci`, `diyaGlBehaviour-ci`, a `diya-gl/5` book opened, saved, handed over by a link (ACW4) and saved from the browser's copy (ACW8), and Claude's connector calling the two open tools with no sign-in. Prod proofs: 70 `company_filing_deadlines` calls in five minutes all answer (AMT5, and the shared-address fault gone); a list with a book in each place.
4. First move `../submit-worktrees/books-toolkit` to push 2's commit, because its engine reads the company's own book and refuses `diya-gl/5` until then. Then **spreadsheets B**, only after step 3's `diya-gl/5` proof holds on prod. ci proof of JNL5: release A's engine from npm writes the accruals book from the old template address, and its trial balance is 0. After the merge: `generate-ltd.yml` for all years, then step 2 again. Read the live zip of one Company package.
5. **submit B.** ci proofs: `mcpHostedBehaviour-ci` on a book saved in number form before the deploy; the storage journey. Prod proofs: a saved number-form book opens; a Company package downloads.

## After the deploy

- JNL14 in the private repository, with the second move of `../submit-worktrees/books-toolkit`, to push 4's commit.
- NMK14's 14 recordings and JNL13's `manual-company`, by `video-capture.yml`, then `visual-review` and the light publish of `PLAN_OPS_VIDEO_PUBLISHING.md`.
- AMT7's sweep of the listings, a week after they change.
- AFJ3 and AFJ4 with the operator, then AFJ5. JNL15 with the next spreadsheets pull request.

## When a set branch fails

- Push 1: PRA1, JNL3 and the frame (W1) are a whole product and are enough for push 2 without the Income Tax forms.
- Push 2: W1 and W2 need push 1 on prod, and nothing from npm but JNL4. JNL4 alone lets push 3 go.
- Push 3: `sheet` and `buttons` (W6) are a whole release without the long codes, which is release B of the journal plan. The long codes then start the next set.
- Push 4 falls back to JNL12 alone.

## Where the briefs' lines are now

Read by anvil on submit a71e96d9b and spreadsheets 57c9bbe70. A brief's other lines are right. Line numbers move with each push: find a function by its name.

| Brief | Says | Now |
|---|---|---|
| JNL3 | `app-resources.js` 46, 165, 179, 193 | 54, 196, 210, 223 |
| JNL3 | `migrateToV4` at `diya-gl-loader.js` 330, `diya-gl-roll-forward.js` 770 | 382, 785; `diya-gl-interchange.js` 388 |
| JNL3 | `xlsx-exporter.js` 1846 and after | 1865 and after |
| JNL3 | Nine patterns `^[0-9]{4}$` in the v4 book schema | Eight: the six `accounts` tables, `openingBalances.bankAccounts`, `importLog[].bankAccountID`. `diya-gl:statementBalances` has none |
| JNL1 | `writes.js` 373, 389 | 396 to 401 |
| JNL1 | `layout.js` 197 to 209; `anchors/ltd.js` 600 | 203 to 209; 600 |
| JNL2 | `data.js` 405, 637 | 433, 666 |
| JNL2 | `products/ltd.js` 598, 620; `se.js` 585 | 607, 635; 594 |
| JNL2 | `scenario-extractor.js` 1294; `diya-gl-history.js` 312 | 1367; 313 |
| JNL5 | `diya-gl-view-server.js` 22 | 25, and `TEMPLATE_URL_PREFIX` at 26 needs the new address too |
| JNL5 | `build-diya-gl-bundle.mjs` 268, `build-runner.mjs` 326 to 332 | 281 and 335; 336 to 338 |
| JNL6 | `ltd-guide.md` 502; `diya-gl/README.md` 428 | 541; 446 |
| JNL6, JNL11 | `diya-gl-docs.md` | `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-docs.md` |
| JNL8 | `products/se.js` 117, 581; `taxi.js` 128 | 34 and 590; 152 |
| JNL10 | About 160 test files | 190 by my pattern |
| JNL11 | `book-checks/ltd.js` 1090, 1221; `diya-gl-tools.js` 979, 1143 | 1093, 1224; 1002, 1192 |
| JNL4 | `package.json` 454; `book-tools.js` 494 | 459; 496 |
| JNL12 | `build-mcp-help-index.mjs` 300, 365 | 352, 418 |
| JNL12 | `hosted-write-tools.js` 815; `hosted-bank-lines-tools.js` 169 | 874; 171 |
| NMK10 | `products/se.js` 1800; hand-off list 39 to 43 | 1890; 65 to 69 |
| NMK10 | `books-import.js` 1328 to 1443 | `handoff-arrival.js` 102 to 228, and `FILLERS` in `books-import.js` |
| NMK11 | `books-import.js` 312, 380, 424, 480, 490 | 260, 328, 372, 428, 438 |
| NMK11 | The Income Tax pages | Two lines further down |
| AFJ2 | `vat-fill.js` 134; `vat-return-record.js` 148 | 246; 141 |
| AMT5 | `EdgeStackTest.java` 957 | 983 |
