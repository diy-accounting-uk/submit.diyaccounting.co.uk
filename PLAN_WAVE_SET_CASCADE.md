<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_WAVE_SET_CASCADE: the part of cairn that had not started

## Operator assertions (verbatim)

> Please split wave set cairn into two parts. 1. The first is trimmed version of cairn which contains the work done so far on cairn and any items essential to be able to land what we have in production. And 2. containing cairn waves not not yet started and tasks from started waves where that task has not been started or done tasks but can't be landed without a wave or substantial task that hasn't started. name the second set as a new wave set with it's own PLAN_WAVE_SET doc.

> The tasks second part should be moved off the board but they remain in their original plans where applicable and in the new wave set plan doc

(operator, 2026-12-01)

> Please board tasks for these as party of cascade: /Users/antony/projects/diy-accounting-limited/REPORT_WORKBOOK_GENERATION_BREAKS_2026-12-06.md

(operator, 2026-12-06)

> Board these and add to the cascade wave set: "Move to p=reject now. Every legitimate sender passes, so p=reject costs nothing. It makes receivers refuse spoofed mail outright, where quarantine only sends it to spam. Add pct=100; fo=1. These keep p=reject applied to all mail and ask for reports when either SPF or DKIM fails. Where the change goes: DNS for the domain is code in root.diyaccounting.co.uk (Route53). The change is one TXT record value, through a PR in that repository and its deploy."

(operator, 2026-12-06)

> "Should cascade get a weekly DMARC report check that alerts only when Google or SES mail fails?" - yes. Also yes but explain it too "Should I board a row for the diya-gl engine fault, where a journal line that shares a document reference with a register-owned account drops from the trial balance with no error?"

(operator, 2026-12-06)

The operator decisions recorded in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_WAVE_SET_CAIRN.md` ("Operator decisions for the rest of the set") hold for this set too: follow-ons inside a row are built unasked, claims are reworded to what holds, the set PRs, the npm release and the prod deploy are approved ahead after every gate, the proofs' Cognito and SSO steps are approved ahead, changed videos are re-recorded and published, at most two ci sets stand, and machine Welsh ships.

## Status
Boarded on `NEXT.md` (operator, 2026-12-07): every row carries its `**Wave set**: cascade` label. ENG1 joins W2's gaap-finance batch after GAP11, because it changes the same engine files.

defined 2026-12-01 (split from cairn); not started. It starts when the operator asks, and not before (operator, 2026-12-01). Work done ahead before that word, kept on the workers' branches: GAP6 (blizzard f075c9e91), ERA1 with era1-rest and era1-fix (indigo fedb2bc5a); GAP7 (blizzard) and GAP9 (dynamo) stopped part-built as wip.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment and one prod deployment for each repository. Cairn lands first; when the operator starts this set, its waves branch from `main` in each repository.

## The set

Its rows are off `NEXT.md` (operator, 2026-12-01). Each row's brief is in "Row briefs" below, and the PII and GAP rows also keep their briefs in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` (sections 4.3, 6 and 8).

| Repository | Rows | Count |
|---|---|---|
| spreadsheets | GAP6, GAP7, GAP8, GAP9, GAP10, GAP11, WB1, WB2, WB3, ENG1 | 10 |
| submit | ERA1, PII21, GAP17, GAP18, PII10, LPL1, LPL2, LPL3, LPL4, LPL5, LPL6, LPL7, LPL8, LPL9, LPL10, LPL12 | 16 |
| root | DMARC1, DMARC2 (with its submit part) | 2 |

**Beside:** CT36 (three prod screenshots and the plan's tick; private repository only, no pull request); PII12c (the "to confirm" items of the private Article 30 record and the security governance set; private repository only); OLPL4 and OLPL11, the operator's steps of `PLAN_DIYA_SUBMIT_LOCAL_PLUGIN.md`.

The LPL rows were added on 2026-12-03 (operator); their briefs are in `PLAN_DIYA_SUBMIT_LOCAL_PLUGIN.md` "Task briefs".

Why each row is here and not in cairn:

| Row | Why |
|---|---|
| GAP6 to GAP8 | cairn's spreadsheets W7 had not started; GAP6 was building, GAP7 and GAP8 not started |
| GAP9 to GAP11 | cairn's spreadsheets W8 had not started; GAP9 was building, GAP10 and GAP11 not started |
| ERA1 | started after the split was asked; the privacy notice already says what a restore does (pii12-fix), so cairn lands without it |
| PII21 | not started; cairn's Submit records no revised filing today and loses nothing by waiting |
| GAP17 | not started; needs GAP8 (here); until it lands, Submit refuses a book with a line it cannot file, with a message |
| GAP18 | not started; needs GAP11 (here) |
| PII10 | not started; needs every GAP row and GAP17, GAP18 |
| PII12c | not started; no pull request |
| LPL1 to LPL12 | added 2026-12-03 (operator); not started |
| WB1 to WB3 | added 2026-12-06 (operator) from `../REPORT_WORKBOOK_GENERATION_BREAKS_2026-12-06.md`; not started; OWB1, their Excel check, moved to `PLAN_WORKBOOK_INTEGRITY.md` (operator, 2026-12-07) |
| CT36 | moved from `NEXT.md` by the operator (2026-12-07); its code is on `main` (cairn), only its evidence is open |

## Waves: spreadsheets

The wave branches live in `../spreadsheets.diyaccounting.co.uk` as `claude/cascade-w01` and `claude/cascade-w02`, the first from `origin/main` when the set starts. Each batch's gate is `npm test` there (the router) with a `PASS` verdict. The built-ahead branches on blizzard and dynamo sit on GAP5's chain, which is in cairn; each lands after a merge of the new `main`.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| gaap-assets | GAP6, then GAP7, then GAP8 | Sonnet | `app/lib/account-classes.js`, `app/lib/posting-rules.js`, `app/lib/calculators/ltd.js` (the asset schedule, the stock, the published notes), `app/lib/accounts-facts.js`, `app/lib/book-checks.js`, `app/lib/book-checks/ltd.js`, the book and lines schemas, `app/lib/diya-gl-roll-forward.js`, the Stock, Schedule, TrialBalance, PubBalSht and PubNotes sheets of `app/templates/ltd/Financialaccounts.xlsx` and the ltd package outputs, the example books and reconciliation tests |

| workbook-export | WB1, then WB2, then WB3 | Sonnet | `app/lib/product-workbook.js` (`saveWorkbook`, `savePackageZip`), `app/lib/calc-chain.js`, `app/lib/link-caches.js`, the Sales template's `Apr!G2` and the external link parts of the ltd templates under `app/templates/ltd/`, their tests |

The workbook-export batch owns no engine file, so it runs beside gaap-assets on another worker; a template change in it lands before GAP6 to GAP8 regenerate the ltd packages.

State: not started (GAP6 built ahead, blizzard f075c9e91, router GREEN; GAP7 stopped as wip)

**W2** (from W1's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| gaap-finance | GAP9, then GAP10, then GAP11, then ENG1 | Sonnet | the W1 list, with `buildHirePurchase` in `app/lib/calculators/ltd.js`, `hpAgreements` in the book schema, and the hire purchase sheet of `Financialaccounts.xlsx` |

The rows of W1 and W2 share every engine file, so each wave is one batch in sequence.

State: not started (GAP9 stopped as wip on dynamo)

## Waves: root

The wave branch lives in `../root.diyaccounting.co.uk` as `claude/cascade-w01`, from `origin/main` when the set starts.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| dmarc-reject | DMARC1, then DMARC2 | Haiku for DMARC1, Opus for DMARC2's design then Sonnet | `infra/main/java/co/uk/diyaccounting/root/stacks/RootDnsStack.java` (the `DmarcDiyaccounting` record, lines 246 to 252), `infra/test/java/co/uk/diyaccounting/root/stacks/RootDnsStackTest.java` (lines 93 to 106), `root-zone/manual-records.json` (lines 36 to 41) |

State: pending

## Waves: submit

The wave branches live in this checkout as `claude/cascade-w01` and on, the first from `origin/main` when the set starts.

**W1** (from `origin/main`; PII21 pins the diya-gl release that cairn's PII5 pinned or a newer one)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| erasure | ERA1 | Sonnet | the erasure record in `scripts/delete-user-data.js`, `scripts/dr-restore-from-backup-account.sh`, `scripts/restore-dynamodb-pitr.sh`, `web/public/privacy.html`, a table in `DataStack.java` and `DataNames.java` if it needs one |
| revisions-filed | PII21 | Sonnet | the filing record Submit writes to the book, the amend journeys' recording, `mcp/lib/book-tools.js` |
| local-tools | LPL1, then LPL3 | Sonnet | `mcp/lib/server.js`, `mcp/bin/diya-submit-mcp.js`, a new `mcp/lib/local-book-tools.js`, `mcp/test/local-book-tools.test.js`, a tool-list test per mode |
| hosted-adjust | LPL12 | Sonnet | `mcp/lib/hosted-write-tools.js`, `mcp/lib/hosted-tools.js` (`hostedToolNames`), `mcp/test/hosted-write-tools.test.js`, `mcp/test/hosted-tools.test.js` |

State: not started (ERA1 built ahead on indigo, 0bd3afcc8: an `{env}-env-erasures` record, outside the backup plan, of hashed sub and date; both restore scripts re-erase each subject erased after the recovery point before traffic returns; the privacy sentence held to the scripts by test; npm test 17491, `mvnw verify` 613. `era1-rest` (c0bbc8a06): the cross-account restore script runs the same step; BackupStack selects the record and `delete-user-data.yml` copies it to the cross-account vault after each erasure; the DR script reads the newest copy under the backup account's role; no new IAM grant; npm test 17492, `mvnw verify` 613. `era1-fix` (fedb2bc5a): the DR script's copy starts in the backup account under `backup-copy-role` from the stacks' vault names into `<table>-restored`, with a dry run; `delete-user-data.js --restored-table` skips the subscriptions lookup when the target has no analytics lake; a dry-run test of both scripts; npm test 17498)

**W2** (from W1's gated tip; starts when this set's spreadsheets release is on npm)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| local-history | LPL2 | Sonnet | `mcp/lib/local-book-tools.js`, the save path of `mcp/lib/book-tools.js` (after PII21), `mcp/test/local-book-tools.test.js` |
| gaap-filed | GAP17, then GAP18 | Sonnet | `package.json` and `mcp/package.json` pins, `app/services/microEntityAccountsFromResults.js`, `app/services/smallCompanyAccountsFromResults.js`, `app/services/microEntityAccountsIxbrl.js`, `app/services/smallCompanyAccountsIxbrl.js`, `app/services/accountsIxbrlCommon.js`, `app/services/companiesHouseLastAccounts.js`, `app/functions/companies-house/companiesHouseAccountsPost.js`, `app/services/smallCompanyAccountsRequest.js`, both accounts pages, `web/public/widgets/books-import.js`, `mcp/lib/accounts-tools.js`, their tests |

State: pending

**W3** (from W2's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| gaap-claim | PII10 | Sonnet | the accounts pages, `web/public/guide.html`, the MCP descriptions |
| plugin-skills | LPL5, then LPL6 | Opus | `plugins/diya-submit/skills/`, `plugins/diya-submit-chatgpt/skills/`, `mcp/test/plugin.test.js` (the skill's tools) |

State: pending

**W4** (from W3's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| plugins | LPL7, then LPL8, then LPL9, then LPL10 | Sonnet | `plugins/diya-submit/.mcp.json`, `plugins/diya-submit/.claude-plugin/plugin.json`, `plugins/diya-submit-chatgpt/mcp.json` and `plugin.json`, the plugin READMEs, `mcp/package.json` version, `mcp/README.md`, `web/public/mcp.html`, `mcp/test/plugin.test.js`, the install test |

State: pending

**W5, the look wave** (from W4's gated tip)

The guide and site screenshots (`npm run video:walkthrough`), `visual-review` on the changed pages (PII10's claim, both accounts forms and the documents GAP17 and GAP18 fill from a book, the privacy page's restore sentence, `mcp.html`'s local server section), `ui-ux-pro-max` on the guide's screenshots of those journeys, and each video whose page changed re-recorded, then published after the prod deploy.

State: pending

## Open decisions, asked when the operator starts cascade

The three open decisions of `PLAN_DIYA_SUBMIT_LOCAL_PLUGIN.md` (D1 the local filing tools in the plugin, D3 Node.js or a `.mcpb`, D4 the timing against OOS17's review; D2 is decided, ChatGPT stays hosted only), and:

- **DR copy into prod.** A real disaster-recovery copy from the backup account into prod, or into a new prod account, needs `backup-copy-role` granted CopyIntoBackupVault on that account's primary vault and keys, and that vault's access and key policies to admit it. Today only ci's are (`BackupAccountAccessStack`, `BackupStack` `isCi`), because the drill never touches prod's vault (BackupStack's comment). Alternatives: extend both sides to prod so `dr-restore-from-backup-account.sh` runs end to end; or keep prod's vault closed, and the copy fails with AccessDenied until a DR event, when the grant is made by hand. Found by indigo's era1-fix (fedb2bc5a).

## Gates

- **Each wave branch:** `scripts/batch-check.sh claude/cascade-w<nn>` (submit) in the background, or `npm test` with a `PASS` verdict (spreadsheets); in submit, the simulator behaviour suites the wave's rows reach, in series under `lockf -k /tmp/submit-simulator.lock`.
- **Spreadsheets set branch:** `npm test` (the router) with `PASS`; the ltd package regeneration and reconciliation.
- **Submit set branch:** `scripts/batch-check.sh claude/cascade-set`; every simulator behaviour suite; `./mvnw clean verify`; the docker build.
- **Root set branch:** `./mvnw clean verify` and the root repository's `test.yml` checks.

## The push

1. **Spreadsheets first.** Push `claude/cascade-set`, one pull request listing the rows by wave, `/watch`, `/auto-merge` with `--merge`; the release workflow publishes diya-gl to npm.
2. **Submit W2 to W5** build on that release; the submit set branch passes its gates.
3. **Root push**, beside the spreadsheets push: push `claude/cascade-set` in `../root.diyaccounting.co.uk`, one pull request, `/watch`, `/auto-merge` with `--merge`; its `deploy.yml` updates the record. Proof: `dig +short TXT _dmarc.diyaccounting.co.uk` answers the new value, and the next Google aggregate report shows Google Workspace and Amazon SES still passing.
4. **Submit push.** Read the ci slots, push `claude/cascade-set`, one pull request, `/watch`.
5. **ci proofs** on the one ci set: GAP17 and PII10 (an accounts filing from a book with a provision, a long-term debtor, deferred tax and an intangible asset on the simulator lane, and the claim on ci); GAP18 (a rolled book fills both prior-year columns); PII21 (the amend journey records a revision); ERA1 (`restore-drill.yml` on ci with one erased test user dated after the recovery point ends with that user absent).
6. **`/auto-merge`** with `--merge`; `main`'s deploy is the prod deploy. At once, push the tag `diya-submit-mcp-v<the version LPL7 pins>` on the merge commit, so `publish-mcp.yml` publishes the version that `sync-plugin-repo.yml` has just copied to `diy-accounting-uk/diya-submit-plugin`.
7. **prod proofs:** PII10's claim on prod; CT36's three screenshots of the live pages; the accounts pages fill the new lines from a book; OLPL4, the operator's sign-in from the installed plugin, then LPL4; then OLPL11.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. For submit, W1's tip carries ERA1, PII21, LPL1, LPL3 and LPL12; for spreadsheets, W1's tip carries GAP6 to GAP8.

## Row briefs

Moved from `NEXT.md` on 2026-12-01, as they stood.

- **GAP6. Closing stock is valued at the lower of cost and estimated selling price.** `buildStock` (`app/lib/calculators/ltd.js` line 1714) takes the counted cost; the book's `stock` holds `openingValue`, `closingValue`, `openingCount`, `closingCount` and `materialsPercent` and no selling price; the roll forward copies `book.stock` into the next year (`app/lib/diya-gl-roll-forward.js` lines 594 to 596). Per GAP1: the stock field for the estimated selling price; `buildStock` and the Stock sheet of `app/templates/ltd/Financialaccounts.xlsx` take the lower of cost and that price (the workbook part a commit in this batch by the `excel` skill's methods, with the ltd packages regenerated); the roll forward clears the field for the new year; the check GAP1 names. Meets M23 (Sch 1 paras 23 and 24; FRS 105 10.3), S25 (FRS 102 13.4) and M23's part of M4 (Sch 1 para 13). Tests: stock whose selling price is below its cost closes at the selling price and the write-down reaches cost of sales; the engine equals the workbook; every existing example's figures are unchanged. Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks PII10. GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. Building ahead on blizzard (`claude/blizzard-gap6`). **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G8, M23, S25, M4; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files. **Repository**: spreadsheets. **Wave set**: cascade W1 gaap-assets (spreadsheets).

- **GAP7. Fixed assets carry an impairment, and trade debtors a doubtful debt provision.** The only write-down is a specific bad debt on 4005 (`BAD_DEBTS_WRITTEN_OFF`, `app/lib/account-classes.js` line 263); the asset schedule (`buildSchedule`, `app/lib/calculators/ltd.js` line 638, with the charge it computes, posted by `yearEndPostings`, `app/lib/posting-rules.js` line 407) has no impairment. Per GAP1: an impairment per asset in the book's `fixedAssets` and in the schedule, posted at the year end and shown in the fixed asset note (`buildPublishedNotes`, ltd.js line 1911); a doubtful debt provision against trade debtors with its account, posting and placement inside debtors; `accountsFacts` net of both; the roll forward carries both; the checks; the workbook part a commit in this batch by the `excel` skill's methods. Meets M21 (Sch 1 paras 19 and 20; FRS 105 section 22) and M21's part of M4 (Sch 1 para 13). Tests: an impaired asset's net book value and charge; a doubtful debt provision reduces debtors and reaches the profit and loss account; the engine equals the workbook; every existing example's figures are unchanged; each new check flips when one input is corrupted. Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks PII10. GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. Queued ahead on blizzard after GAP6. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G6, M21, M4; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: spreadsheets. **Wave set**: cascade W1 gaap-assets (spreadsheets).

- **GAP8. Intangible assets have a schedule with a useful life, ten years by default, and amortisation.** Goodwill written off is an expense column only (TrialBalance row 85 from purchases column AH, read as `trialBalance.EJ85` at `app/lib/calculators/ltd.js` line 2259); no register or schedule holds an intangible asset, its cost or its life. Per GAP1: the intangible register in the book, the schedule that amortises each asset over its useful life (ten years when the life cannot be estimated), the year-end posting, the trial balance rows and the published fixed assets and notes cells, `accountsFacts` lines that fill Submit's intangible assets note (`INTANGIBLE_ASSET_FIELDS`, `submit:app/services/smallCompanyAccountsIxbrl.js` line 210), the roll forward and the checks; the workbook part a commit in this batch by the `excel` skill's methods. Meets M22 (Sch 1 paras 21 and 22; FRS 105 13.10 and 13.11) and S26 (FRS 102 18.20). Tests: goodwill bought with no stated life amortises over ten years; the note's movements hold; the engine equals the workbook; every existing example's figures are unchanged. Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks GAP17 and PII10. GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. Queued ahead on blizzard after GAP6. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G7, M22, S26; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: spreadsheets. **Wave set**: cascade W1 gaap-assets (spreadsheets).

- **GAP9. A finance lease is an asset and a liability.** Hire purchase moves the amount financed to 2600 (`buildHirePurchase`, `app/lib/calculators/ltd.js` line 1372; two agreement rows, `HP_AGREEMENT_ROWS` line 325), and the book's `hpAgreements` holds no lease. Per GAP1, which reads FRS 102 section 20 and states the lessee model: the lease in the book (its own table or a kind of `hpAgreements`), the asset on the fixed asset schedule and its depreciation, the liability split within and after one year, the finance charge, the postings, `accountsFacts`, the roll forward and the checks; the workbook part a commit in this batch by the `excel` skill's methods. Meets M27 (FRS 105 15.6) and S23 (FRS 102 section 20, the paragraph GAP1 reads). Tests: a lease's asset, liability and finance charge over two years; the engine equals the workbook; every existing example's figures are unchanged except the E19/E30 split of a Ltd example with a hire purchase agreement, whose current portion moves (net assets unchanged; section 8.5). Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks PII10. GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. Building ahead on dynamo (`claude/dynamo-gap9`). **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G9, M27, S23; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~9 files. **Repository**: spreadsheets. **Wave set**: cascade W2 gaap-finance (spreadsheets).

- **GAP10. An interest-bearing loan is held at amortised cost.** Loans are held at their balance, with no effective interest for an interest-bearing loan (the register, S24). Per GAP1: the loan's terms in the book, the effective interest charge and the carrying amount, the posting (a pounds journal reaches the workbook through PII3's Journals sheet with no other workbook change; any other workbook part is a commit in this batch), the check and the roll forward. Meets S24 (FRS 102 11.14). Tests: a loan with an arrangement fee: the carrying amount and the interest charge of each year; every existing example's figures are unchanged; the check flips when one input is corrupted. Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks PII10. It follows GAP9 on dynamo (2610 and TrialBalance row 41 are GAP9's). GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. Queued ahead on dynamo after GAP9. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G14, S24; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets. **Wave set**: cascade W2 gaap-finance (spreadsheets).

- **GAP11. The book carries the prior year's profit and loss lines and average number of employees.** No prior-year profit and loss is derived and the employees note has no prior figure (`submit:app/services/microEntityAccountsIxbrl.js` line 339, `submit:app/services/smallCompanyAccountsFromResults.js` line 302); `rollForward` (`app/lib/diya-gl-roll-forward.js` line 561) carries balances only. Per GAP1: the roll forward writes the old book's published profit and loss lines (both `accountsFacts` sets) and its employee count into the field GAP1 names; the book schema takes it; `rollForwardChecks` (line 808) checks that the carried figures equal the old book's; the engine returns them for Submit. Meets the book's part of M11 (Sch 1 para 7; FRS 105 3.7) and S4 (FRS 102 1A.10). Tests: a rolled book's prior-year lines equal the old book's `accountsFacts`; a book with no prior year has none; existing books validate unchanged. Code paths in the brief are in `../spreadsheets.diyaccounting.co.uk`; the row goes to a spreadsheets-pool worker, and its gate is `npm test` there (the router) with a `PASS` verdict. Unblocks GAP18. GAP1's design is the plan's section 8 (on `main` 2026-12-01): read its allocation table (8.2) and this row's part of 8.3 first; they fix the account numbers, workbook rows and schema fields. It has no workbook part: OpenAccounts rows 41 to 85 already hold a prior-year profit and loss that PubP&L column B reads. Queued ahead on dynamo after GAP9. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G3, M11, S4; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: spreadsheets. **Wave set**: cascade W2 gaap-finance (spreadsheets).

- **ERA1. A restore deletes again the data of customers erased since the recovery point.** The privacy notice now says a restore brings back what the backup holds and a person asks for it to be deleted again (cairn pii12-fix). Do: keep an erasure record outside the restored tables (each hashed sub `delete-user-data.yml` erased, with its date), and add a step to `scripts/dr-restore-from-backup-account.sh` and `scripts/restore-dynamodb-pitr.sh` that runs `scripts/delete-user-data.js` for each entry dated after the recovery point before traffic returns; then the privacy notice says so. The drill is `.github/workflows/restore-drill.yml` (restores the newest recovery point of one table into ci as `ci-restore-<table>`); the erasure record is written by `scripts/delete-user-data.js` (run by `.github/workflows/delete-user-data.yml`), holds a hashed sub and a date only, and is itself covered by the subject access export's table list (qy11-fix2). Tests: a unit test of the replay step's selection (entries after the recovery point, none before); a run of `restore-drill.yml` on ci with one erased test user dated after the recovery point ends with that user absent from the restored table. Building ahead on indigo (`claude/indigo-era1`, from its pii12-fix); it lands on cairn's `main`. **Source**: indigo's review of PII12 (finding 2); operator, 2026-12-01 (reword now, the mechanism a board row). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: submit. **Wave set**: cascade W1 erasure (submit). The privacy notice also states two lawful bases the Article 30 record now holds (private c30368a): legitimate interests for the filing-fee check that compares a card's fingerprint with other paying accounts (fraud prevention), and legitimate interests for backups, with the sentence that a backup keeps erased data until it expires.

- **PII21. Submit records a revised filing in the book.** Pin the diya-gl release carrying PII19; when Submit files revised accounts (`PLAN_AMENDED_ACCOUNTS.md`'s amend journeys) or an amended Company Tax Return, the filing it records in the book (the books page's filing link) names the filing it revises; the MCP book tools show the revision. The amend journey on the simulator lane records a revision. Brief: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 4.3 PII21. **Blocked on**: PII19 released to npm. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` PII21; operator, 2026-11-30 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit. **Wave set**: cascade W1 revisions-filed (submit).

- **GAP17. Submit files the engine's new balance sheet lines and notes: provisions, called up share capital not paid, long-term debtors, deferred tax and intangible assets.** Submit's micro-entity headings for provisions and called up share capital not paid are typed on the form only (`OPTIONAL_BALANCE_SHEET_HEADINGS`, `app/services/accountsIxbrlCommon.js` line 1702); the small company debtors split has no after-one-year line (`SMALL_COMPANY_DEBTORS_SPLIT_LINES`, `app/services/smallCompanyAccountsIxbrl.js` line 96); the tax note carries no deferred tax (line 825); the intangible assets note is typed (`INTANGIBLE_ASSET_FIELDS`, line 210); and both book paths refuse a book with a long-term debtor (`refuseLinesNotFiledFromABook`, `app/services/microEntityAccountsFromResults.js` line 46, called from `app/services/smallCompanyAccountsFromResults.js` line 97). Do, on the diya-gl release PII5 pins: read the `accountsFacts` lines that GAP2, GAP3, GAP5 and GAP8 add into both book paths and both opening-balance readers (`linesFromOpeningBalance`, microEntityAccountsFromResults.js line 115; `smallCompanyLinesFromOpeningBalance`, smallCompanyAccountsFromResults.js line 100); the debtors after one year line on the small company balance sheet and debtors note; deferred tax in the small company provisions line and tax note; the intangible assets note from the book; the long-term debtor refusal text goes; the MCP accounts tools (`mcp/lib/accounts-tools.js`) follow; Welsh in `i18n/cy.toml`. Meets the filing part of M8 (provisions, called up share capital not paid), M28 and S29 (G2), S5 (G10), S21 (G13), and M22 and S26 (G7). Tests: `app/unit-tests/services/smallCompanyAccountsFromResults.test.js` and the micro-entity book-path tests for a book with each line; `cd mcp && npm test`; the GAP accounts gates with a provision in the micro-entity behaviour suite. Unblocks PII10. **Blocked on**: GAP2, GAP3, GAP5 and GAP8 released to npm, and PII5. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G2, G7, G10, G13, M8, M22, M28, S5, S21, S26, S29; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~12 files. **Repository**: submit. **Wave set**: cascade W2 gaap-filed (submit).

- **GAP18. The accounts carry the prior year's profit and loss and average number of employees.** No prior-year profit and loss is derived from the book (`app/services/smallCompanyAccountsFromResults.js` line 302, and the micro-entity book path the same), and the employees note has no prior figure (`app/services/microEntityAccountsIxbrl.js` line 339, `app/services/smallCompanyAccountsIxbrl.js` line 1169). Do: both book paths take the prior year's profit and loss and employee count from the book (GAP11's field) and, when the book holds none, from the last filed accounts on the register (`app/services/companiesHouseLastAccounts.js`, which maps the newest filed iXBRL's profit and loss and gains the employee count), with a page note that names the source; the request readers take a prior employee count; both employees notes print it on the prior context; Welsh in `i18n/cy.toml`. Meets M11 (Sch 1 para 7; FRS 105 3.7) and S4 (FRS 102 1A.10). Tests: a rolled book fills both prior-year columns; a book with no prior year fills from the last filed accounts; `web/browser-tests/accountsPriorYearFill.browser.test.js` and `app/unit-tests/services/companiesHouseLastAccounts.test.js`; the GAP accounts gates. Unblocks PII10. **Blocked on**: GAP11 released to npm. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 6 G3, M11, S4; operator, 2026-12-01 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: submit. **Wave set**: cascade W2 gaap-filed (submit).

- **PII10. The product states its UK GAAP claim.** When the GAAP evidence register (the plan's section 6, on `main` 2026-12-01: micro-entity 16 of 34 met, small company 5 of 30 met) shows every requirement met, put the claim on the accounts pages, the guide and the MCP descriptions, in the wording of the plan's section 1, with a link to the evidence; Welsh text in `i18n/cy.toml` and `npm run build:welsh`. Tests: the page tests and the Welsh proof. Brief: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` section 4.3 PII10. **Blocked on**: the rows that close the register's not-met and met-in-part rows (section 6): PII2, PII3, PII4, PII5, PII6, PII7, PII14, PII19, PII20 and GAP2 to GAP18; S1 is met when every S row is. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` PII10; operator, 2026-11-30 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit. **Wave set**: cascade W3 gaap-claim (submit).

- **CT36. Record the evidence that the site says which Company Tax Returns Submit files.** The code is on `main` (cairn, PR #919): one list, `CT600_FILES` and `CT600_NOT_FILED` in `app/services/ct600Scope.js`, feeds the `ct600Scope` fold of `web/public/companies-house/fileCompanyTaxReturn.html` (line 40), the guide's `company-tax-return-scope` section (`web/public/guide.html`, between the `generated:ct600-scope` markers, line 5307) and the "Submit does not file" list of `web/public/hmrc-company-tax-return-service-closed.html` (line 150), all through `scripts/build-filing-pages.mjs`; `app/unit-tests/services/ct600Scope.test.js` ties the list to the refusals. What is open is the evidence `PLAN_HMRC_CT_APPROVAL.md` CT36 names: one screenshot of each of the three pages on prod (https://submit.diyaccounting.co.uk/companies-house/fileCompanyTaxReturn.html with the fold open, https://submit.diyaccounting.co.uk/guide.html#company-tax-return-scope, https://submit.diyaccounting.co.uk/hmrc-company-tax-return-service-closed.html), taken with Playwright at 1280 wide, saved in `../private.diyaccounting.co.uk/hmrc/ct/evidence/CT36-scope/` with a `README.md` naming the commit and the date; then tick CT36 in the plan. CT37's release record cites it. Model: Haiku. Repository: private. When: after the prod deploy, with the prod proofs ("The push", step 7).
- **PII12c. Confirm the items the private records mark "to confirm".** The Article 30 record (`../private.diyaccounting.co.uk/ico/RECORDS_OF_PROCESSING.md`, rows R1 to R12) and the security governance set (`engineering/security-governance/`, private fc84a35) mark what the code and the privacy notice do not show: the transfer mechanisms of Google, Microsoft, Stripe, GA4 and Microsoft UET; PayPal's role for donations; the lawful basis of the filing-fee card check and of backups; the whole Income Tax (MTD) row; the storage region of saved books and of the submit-backup account; the support mailbox provider, its region and retention; ipify.org and ipapi.co; the domain registrar and renewals; the IAM Identity Center users. Read each from the vendor's published terms, the AWS account (read-only) or the mail mirror, and write it in; a fact only the operator holds goes to OPII12. **Source**: PII12 (QY-02c, QY-04), 2026-12-01. **Owner**: Claude Code. **Model**: Sonnet. **Size**: 0 files here, 2 in private. **Repository**: private. **Wave set**: cascade beside.

- **WB1. A written workbook keeps no calc chain entry for a cell it turned into a value.** `save_workbook` (`saveWorkbook` in `app/lib/product-workbook.js`, called from `app/lib/mcp/diya-gl-tools.js`) replaces template formula cells with values and copies `xl/calcChain.xml` byte for byte, so Excel finds a chain entry with no formula and offers to repair: in the 2026-12-06 export (diya-gl 1.2.107) 1,235 cells across Sales 197, Purchases 349, Currentaccount 96, Savingaccount 11, Cashaccount 187 and Creditcardaccount 395, the six workbooks that did not open cleanly. `app/lib/calc-chain.js` already holds the rule and `removeCalcChain` (used by `app/lib/generator.js` line 1307). Do: when the writer turns a formula cell into a value, remove its entry (moving an `i` attribute to the next entry as `calc-chain.js` says), or remove the whole chain with its `[Content_Types].xml` override and workbook relationship, since `fullCalcOnLoad="1"` is set. Test: a written workbook from each of the six templates has no calc chain entry for a cell without a formula. Evidence: `../REPORT_WORKBOOK_GENERATION_BREAKS_2026-12-06.md` section 1; the export under `../staging/2026-2027/exports/DIY Accounting Limited 2026-2027 as at 2026-12-06/`.

- **WB2. Sales keeps its link to Financialaccounts for the VAT rate.** The export writes the value `0` over Sales `Apr!G2`, which was `=[1]Admin!$M$19` (the standard VAT rate in Financialaccounts Admin, 20); every other month and OpeningDebtors read `Apr!G2` in a chain, so a VAT rate or VAT status change in Financialaccounts no longer reaches Sales. Do: the writer leaves the link formula in place, and a not-VAT-registered book sets that state in Financialaccounts Admin, where the template expects it. Test: a written Sales workbook keeps the formula in `Apr!G2`, and a not-VAT-registered book gives Sales a zero rate through Financialaccounts. Evidence: the report, section 2.

- **WB3. External links carry no dead absolute path.** Each `xl/externalLinks/externalLinkN.xml` holds an `xxl21:alternateUrls` entry (relationship `rId2`) pointing at a folder on the template author's machine for the previous year (`/Users/antony/projects/diy-accounting/GB Accounts 2025-26/...`); the relative target `rId1` is right. The entries come from the templates (Financialaccounts 9 links, Vatreturns 3, Fixedassets 3, Purchases 2, Sales, Currentaccount, Savingaccount, Cashaccount and Creditcardaccount 1 each) and the writer passes them through. Do: remove them from the templates and strip any `xxl21:alternateUrls` and its relationship when a package or workbook is written, so a future template cannot bring one back. Test: no written workbook part contains `alternateUrls` or an absolute path. Evidence: the report, section 3.

- **ENG1. A journal line that shares a document reference with a register-owned account's entry is counted in the trial balance, or refused with a named error.** Found by anvil while building cairn's PII5 (reported twice, 2026-12-06): in the diya-gl engine, a journal entry whose `documentReference` equals that of an entry on an account the registers own (the accounts the engine posts from a register, not from the book's lines) is left out of the trial balance, and nothing reports it. Diagnose first: a failing test that builds a book with one register entry and one journal entry on another account under the same `documentReference`, and asserts the journal's lines reach the trial balance; then find where the engine matches lines to register entries by document reference (`app/lib/` and `diya-gl/`) and narrow the match to the register's own account, or refuse the book naming the line if the overlap cannot be resolved. Spreadsheets is stable, so the change stays inside this row (operator approved the row, 2026-12-06). Gate: the router's `npm test` with `PASS`, and the ltd reconciliation.
- **DMARC1. `diyaccounting.co.uk` rejects mail that fails DMARC.** The record is `v=DMARC1; p=quarantine; rua=mailto:support@diyaccounting.co.uk` (`RootDnsStack.java` lines 246 to 252, the `DmarcDiyaccounting` TxtRecord). The 22 Google aggregate reports from 2026-11-05 to 2026-12-05 show every legitimate sender passing with aligned DKIM and SPF: Google Workspace (40 messages) and Amazon SES through `bounce.diyaccounting.co.uk` (61). Only six spoofed messages from six other addresses failed. Change the value to `v=DMARC1; p=reject; pct=100; fo=1; rua=mailto:support@diyaccounting.co.uk`, keeping the TTL. Change the test in `RootDnsStackTest.java` (lines 93 to 106) to assert the new value, and rename it to what it now checks: the current name, `publishesADmarcRecordThatReportsToSupportAndRejectsNothing`, is wrong already. Change the record in `root-zone/manual-records.json` (lines 36 to 41) to match. The comment above the record says what `p=reject` does. Gates: `./mvnw clean verify`. Proof after the deploy: the `dig` answer and the next report, as "The push" says.
- **DMARC2. A weekly check of the DMARC reports alerts only when Google Workspace or Amazon SES mail fails.** Today Google and Seznam send the aggregate reports for `diyaccounting.co.uk` to support@ (the record's `rua`), as zipped XML no one reads. Every legitimate sender passes (22 Google reports, 2026-11-05 to 2026-12-05: Google Workspace 40 messages and SES through `bounce.diyaccounting.co.uk` 61, all aligned; six spoofed messages failed). Design first, then build: the likely shape sends the reports to an address on a subdomain whose MX is SES inbound (a new `rua` mailbox in `RootDnsStack.java` with an SES receipt rule in submit's EmailStack writing to S3), and a weekly Lambda parses the week's reports and sends the usual Telegram alert only when a row from Google's or SES's sending ranges fails SPF or DKIM alignment, or when a new sending source passes. Spoofed failures, which `p=reject` blocks, raise nothing. A fixture of real report XML (from the mail mirror) drives its tests. Follows DMARC1. **Repository**: root and submit.
