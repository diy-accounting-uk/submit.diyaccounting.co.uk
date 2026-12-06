<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_WAVE_SET_CAIRN: the ready board rows and the chains they unlock

## Operator assertions (verbatim)

> Build build a /wave-set out of the ready board tasks and the chains of tasks they unlock

> Scope: "Largest: one submit PR" — submit builds its waves while spreadsheets builds; spreadsheets pushes, merges and releases first; submit then adds PII5, PII21, PII10 as its last waves and pushes once.

> "Add it and anything else open the board, all the open tasks and their chains" (2026-11-30, after /clean): DRV1, SYN1 and DSF1 join submit W1.

> Gates: "Proxy before push" — simulator suites on every wave; on the set branch also the proxy suites against HMRC sandbox.

> DRV1: "Prod SSO for W1" — the batch renders the prod snapshot locally under `diya-submit-prod` and reads Bedrock's message before its fix.

> IP1: "Approve test and live" — the Stripe prices.

> 2026-12-01: AL42 "Raise to 25" (the MCP function's reserved concurrency) joins W2. PII14 "Fold both into PII14" (the Payslips recovery and a bank code for 2160); CT35's open requirements "a, b, c and d join cairn"; PII9's gaps "Board the gaps into cairn"; SDST feedback "Draft it now".

> 2026-12-01: "Please split wave set cairn into two parts. 1. The first is trimmed version of cairn which contains the work done so far on cairn and any items essential to be able to land what we have in production. And 2. containing cairn waves not not yet started and tasks from started waves where that task has not been started or done tasks but can't be landed without a wave or substantial task that hasn't started." The second part is `PLAN_WAVE_SET_CASCADE.md`; its rows are off `NEXT.md`.

> 2026-12-04: "Include these in cairn": COST5, COST6, VDUP1 to VDUP5 (machine-only); OQY05, OMCPCC1, OPII12 (beside).

> 2026-12-06: "Please add a task to the board and to the cairn wave set to do: Move the lake to its own account": COST7 (machine-only), COST8 (beside).

> 2026-12-06: "It does sound like the nature of ai-vendor-ranges.json is reference data and \" a scheduled Lambda that reads the vendors' published lists itself\" feels right, the queries and related reports need to be resiliant of sparse (missing) data ... and these schedules should be timed so dependencies are updated before later steps use them (check that too so we don't get 1 day delayed because we are out of step)." AIR1 and AIR2 join W5.

> 2026-12-06: "Board tasks for savings 1, 2 and 3, (don't proceed with 4 or 5) and with any consolidation, I would also like representations in data for the granularity  we lost in the consolidation ..." CWS1 to CWS3 join W5.

(operator, 2026-11-30)

## Operator decisions for the rest of the set (2026-12-01)

- Leftovers, adjacent bugs and review findings inside a row's purpose are built as tasks without asking, in submit and spreadsheets.
- A page claim the code does not bear out is reworded to what holds; a mechanism becomes a board row.
- Approved ahead, each after every gate and proof passes, through `/auto-merge --merge`: the spreadsheets set PR and its npm release; the submit set PR to `main` (the prod deploy); a small archive or www PR a row needs.
- Approved ahead for the proofs, each reversed in the same session: Cognito native auth on ci; the SSO login to `diya-submit-prod` with Cognito native auth on prod (the prod proofs and the Welsh proof); `npm run deploy:app-ci` of a candidate fix to the standing ci set.
- W7 (the look wave) re-records each video whose page changed, and after the prod deploy publishes them public, deleting the old ones.
- At most two ci sets stand at once (7 response headers policies a deployment against the default 20); the raise to 50 is requested and tracked on `NEXT.md` CFQ1.
- Machine-written Welsh ships as it is.
- QY-11's history also records HMRC access removed, Companies House grants and the sign-in country.

## Status

Resumed 2026-12-06 (operator: lift cool-down, resume cairn). Paused 2026-12-01 22:35 UTC (operator). Defined 2026-11-30; approved 2026-12-01; trimmed 2026-12-01 (the rest is `PLAN_WAVE_SET_CASCADE.md`). Every worker pushed its work as wip and stopped; every head is on origin as a `claude/park-cairn-*` branch whose tip is an empty commit carrying `[skip ci]`, so the pushes started no workflow.

| Parked branch | Repository | Holds | Resume step |
|---|---|---|---|
| `claude/park-cairn-w03-signed` | submit | W1 to W3, signed and gated (ee0d39ac0) | the wave base |
| `claude/park-cairn-w04-harbour` | submit | W4 on W3 with gap12-fix and w1-fix2 (b2ecbea20) | fix the 73 browser failures (hmrcAssist 33, accountsTokenCost 14, submissionCost 9, bundles subscription 5, the VAT read and 403 pages; w1-fix2's bundle read through `fetchWithIdToken` is the likely cause), then integrate isa4-fix, then sign W4 |
| `claude/park-cairn-isa4-fix` | submit | ISA4's review fixes (c17b519c5) | harbour merges it after the fix above |
| `claude/park-cairn-w05-int` | submit | W4 and W5 merged ahead by garnet (85bdb400f, rolling gate green) | merge onto signed W4, sign W5 |
| `claude/park-cairn-pii5` | submit | PII5 built ahead (f6b67739e) | rerun npm test after the tool count 39 -> 40, run companyTaxReturnBehaviour-simulator, regenerate both locks once diya-gl 1.2.108 is on npm |
| `claude/park-cairn-w03-signed` | spreadsheets | W1 to W3, signed and gated (a9ee44764) | the wave base |
| `claude/park-cairn-w04-cedar` | spreadsheets | W4, every row merged (0d2f38414, router GREEN: W4's gate) | sign W4 from this tree after the content proof |
| `claude/park-cairn-w56-int` | spreadsheets | W5 and W6 merged ahead by blizzard (8614fdd66, router GREEN) | cedar merges it onto W4 (integrate-w56), router, sign W5 and W6 |
| `claude/park-cairn-cascade-era1` | submit | cascade's ERA1 chain (fedb2bc5a) | cascade, when the operator starts it |
| `claude/park-cairn-cascade-gap7`, `-gap9` | spreadsheets | cascade's GAP6 done, GAP7 and GAP9 part-built | cascade, when the operator starts it |

To resume: `/collab-loop cairn`; it reads this table, the workers' branches and the wave state lines below.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment (destroyed after its proofs) and one prod deployment (the outgoing prod set destroyed) for each repository. More local waves are cheap; a second push is expensive.

## The set

| Repository | Rows | Count |
|---|---|---|
| spreadsheets | PII6, PII8, PII18, PII19, PII2, PII14, PII16, PII3, PII4, PII7, PII20, PII17, PII15, GAP2 to GAP5 | 17 |
| diy-accounting-archive | ARC1 | 1 |
| submit | SYN1, DRV1, DSF1, SES1, CT36, CT34, ISA1, IP1, IP2, ISA2, IAX2, AL42, MKEY1, CT35a, CT35d, CT35b, GAP12, ISA3, ISA4, IAX3, GAP13, GAP14, ISA6, ISA5, IAX4, GAP15, ISA7, IAX5, GAP16, IAX6, PII12, CT35c, DEP1, HAS1, AL43, AL44, COST5, COST6, COST7, AIR1, AIR2, CWS1, CWS2, CWS3, VDUP1, VDUP2, VDUP3, VDUP4, VDUP5, PII5 | 50 |

**Beside**: COST8 (the lake account; its AWS writes approved ahead by the operator on 2026-12-06), OQY05 (the GitHub settings of QY-05, with the operator present), OMCPCC1 (the operator's sign-in to the plugin's hosted server), OPII12 (the operator's QY-01 and QY-03a). None of them has a pull request; each runs when the operator is there.

**Moved to `PLAN_WAVE_SET_CASCADE.md`** (2026-12-01): GAP6 to GAP11 (spreadsheets W7 and W8, not started), ERA1, PII21, GAP17, GAP18, PII10 and PII12c.

**Kept because landing needs it:** PII5. Submit pins diya-gl 1.2.107 exactly and computes every filing with it, and cairn's spreadsheets release moves books to diya-gl/4 (PII2) and makes PubP&L F50 the total tax charge (GAP5). Until Submit pins that release and reads CorporationTax K35, a new book does not open in Submit, or its CT600 tax figure is wrong. GAP2 to GAP4 add balance sheet lines Submit does not file until GAP17 (cascade); Submit's book paths refuse such a book with a message (`app/services/microEntityAccountsFromResults.js` line 64), so nothing is filed wrong.

**Left out:**

| Row | Test | Why |
|---|---|---|
| CT37 | 1 | the release record runs on the release commit, after CT34, CT36 and CT35a to CT35d are on `main` |
| ISA8, IAX7 | 1 | the application evidence cites the ISA7 and IAX ci runs; they run after the deploy, beside |
| OCT7, CT25, CT26 | 4 | wait on CT37 and on SDST |
| OOS17, OPAY1, CHL1, PAY7, ODSC2, CHL2 | 4 | wait on a third party or the operator |

## Waves: spreadsheets

All spreadsheets rows go to a spreadsheets-pool cloud worker (the `collab-loop` skill); each batch's gate is `npm test` there (the router) with a `PASS` verdict. The wave branches live in `../spreadsheets.diyaccounting.co.uk` as `claude/cairn-w01` and on.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| currency | PII6, then PII8 | Sonnet | `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json`, `app/lib/diya-gl-schema.js`, `app/lib/book-checks.js`, the PAYE report module PII8 adds |
| filings | PII19, then PII18 | Sonnet | `app/lib/diya-gl-filings.js`, `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-book-v3.schema.json`, `app/lib/calculators/se.js`, `app/lib/diya-gl-roll-forward.js` |

PII19 and PII18 both change the book schema (PII18 adds `lossesBroughtForward` to `tax.selfEmployment`), so they run in one batch and bump the schema version in that order.

State: gated d6582ba94. PII6 and PII8 (f9c79f9b2) and PII19 and PII18 (d6582ba94) landed and signed on `claude/cairn-w01` in `../spreadsheets.diyaccounting.co.uk`; its tree equals cedar's 84a6584cc, on which the full router gave VERDICT GREEN (unit 13312, browser 595, calc, infra; 2026-12-01).

**W2** (from W1's gated tip; PII1's design is on `main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| journals | PII2 | Sonnet | `app/lib/posting-rules.js`, `app/lib/account-classes.js`, `app/lib/calculators/ltd.js`, `app/lib/accounts-facts.js`, `app/lib/book-checks.js`, `app/lib/book-queries.js` |

State: gated ce21fcfda. PII2 (dynamo 43fe51e84, cedar's merge 4f4ea125c) landed and signed on spreadsheets `claude/cairn-w02` (worktree `.claude/worktrees/cairn-w02` there); the full router on its tree gave VERDICT GREEN (unit 13340, browser 595; 2026-12-01).

**W3** (from W2's gated tip; PII13's design is on `main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| payroll | PII14, then PII16 | Sonnet | `app/lib/posting-rules.js`, `app/lib/account-classes.js`, both v3 schemas, the payroll results in `app/lib/calculators/ltd.js` and `se.js`, `app/lib/diya-gl-edits-ltd.js`, `app/lib/book-checks.js` (PII16's RTI check) |
| workbook | PII3, then PII14's workbook commit | Sonnet | `app/templates/ltd/Financialaccounts.xlsx`, the bank and Payslips workbooks, the ltd package outputs and their reconciliation tests |

PII14 and PII16 each bump a schema version; they land in that order inside the batch. PII4 moved to W5: its check is in `book-checks.js` and its reversal mark may change the lines schema, both owned by the payroll batch here.

State: gated a9ee44764. On spreadsheets `claude/cairn-w03` (worktree `.claude/worktrees/cairn-w03` there): PII14's engine part f70358351, PII16 463659bc7, PII3 8e6bf0c0b, reversal-penny 7d4bfba19, PII14's workbook part a9ee44764; cedar's full router on that tree GREEN (unit 13403, browser 595, calc, infra; 2026-12-01).

**W4** (from W3's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| retranslation | PII7 | Opus | the year-end retranslation module and its posting into `app/lib/posting-rules.js` |
| revisions | PII20 | Opus | `app/lib/diya-gl-filings.js`, the revised-period corrections in `app/lib/diya-gl-edits.js` |
| site | PII17 | Sonnet | `web/diya-gl.co.uk/public/products/ltd-forms.js`, the spec page and the example pay run |

PII7 and PII20 are one tier (Opus) but separate batches: they share no source file once PII7 keeps its posting to a new function in `posting-rules.js` that PII20 does not touch.

State: building. Wave branch `claude/cairn-w04` (worktree `.claude/worktrees/cairn-w04` there, from a9ee44764). Cedar merged PII7, PII20 and PII17 ahead on the earlier W3 tip, then W3 into that chain (ed4f6d8d7), then pii17-rest (f53702649, router GREEN: unit 199, browser 53); then pii3-rest (3de4453df; 339c25c68, no conflicts, router GREEN: unit 201, calc, browser 53, infra), then pii17-rest2 (879b127ab with cis-docs; 1d39a2dc0, no conflicts, router GREEN), now pii14-rest (1b13cc0c8). The router on the last head is W4's gate; the laptop then signs W4 as one landing. Built ahead: PII15, PII4, pii4-rest, GAP2 to GAP5, gap16-reader, rolled-book-export (W5, W6), which blizzard merged ahead on its GAP5 chain (`claude/cairn-w56-int` 8614fdd66: conflicts by union, packages regenerated, five books reconcile, check rules 40 -> 47, router GREEN); cedar merges it onto W4's last head as integrate-w56, whose router is W5 and W6's gate; GAP6 to GAP11 are cascade's, which starts only when the operator asks.

**W5** (from W4's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| gaap-statements | GAP2 | Sonnet | `app/lib/calculators/ltd.js` (the published balance sheet and its attribution twin), `app/lib/accounts-facts.js`, `app/lib/account-classes.js`, `app/lib/book-checks/ltd.js`, `app/templates/ltd/Financialaccounts.xlsx` (PubBalSht) and the ltd package outputs, the long-term debtor example and the reconciliation tests |
| payroll-checks | PII15, then PII4, then pii4-rest | Sonnet | `app/lib/book-checks.js` and the payroll check tests; `app/lib/diya-gl-edits.js`, `app/lib/diya-gl-roll-forward.js` and the lines schema (PII4) |
| reader | gap16-reader (GAP16's spreadsheets part) | Sonnet | `ixbrl-accounts.js` (`profitAndLossAt`, `checkProfitAndLoss`) and its tests |

PII15 and PII4 both add checks to `book-checks.js`; PII4 follows PII20 (W4), which also edits `diya-gl-edits.js`.

State: pending (every row built ahead: PII15 on dynamo ef65ec673, gap16-reader on dynamo 917a7e805; PII4 72142af1c and pii4-rest 77983274f, GAP2 1e4e6e6c4 on blizzard)

**W6** (from W5's gated tip; GAP1's design is section 8 of the part II plan, on `main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| gaap-provisions | GAP3, then rolled-book-export, then GAP4, then GAP5 | Sonnet | `app/lib/account-classes.js`, `app/lib/posting-rules.js`, `app/lib/scenario-extractor.js`, `app/lib/calculators/ltd.js`, `app/lib/accounts-facts.js`, `app/lib/book-checks.js`, `app/lib/book-checks/ltd.js`, the book and lines schemas, `app/lib/diya-gl-roll-forward.js`, `app/lib/diya-gl-edits.js` (the accounts a journal may not post to), `app/templates/ltd/Financialaccounts.xlsx` and the ltd package outputs, the example books and reconciliation tests |

State of W6: pending (every row built ahead on blizzard: GAP3 acd663729, rolled-book-export, GAP4 767238d75, GAP5 d6cfb72c2).

The spreadsheets set branch takes W1 to W6, then pushes; its release carries PII2 and GAP2 to GAP5, and submit W6 (PII5) pins it. GAP6 to GAP11, the former W7 and W8, are `PLAN_WAVE_SET_CASCADE.md`'s spreadsheets waves.

## Waves: diy-accounting-archive

**W1** (from `origin/main`; the branch `claude/deps-basic-ftp` and its worktree `.claude/worktrees/deps-basic-ftp` already hold the lockfile refresh, 8607dec)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| archive-deps | ARC1 | Haiku | `package.json`, `package-lock.json` |

Its pull request is independent of the other two and can merge any time its checks pass.

State: on main. PR #45 merged 2026-12-01 (8bc002fd6); Dependabot alert #161 closes on GitHub's next scan.

## Waves: submit

The wave branches live in this checkout as `claude/cairn-w01` and on. Code rows go to submit-pool cloud workers, the coordinator lands them, and the docker gate runs on the laptop.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| session | SES1 | Sonnet | `web/public/lib/services/api-client.js`, `web/public/lib/services/auth-service.js`, `web/unit-tests/api-client-403.test.js` |
| ct-scope | CT36 | Sonnet | `web/public/companies-house/fileCompanyTaxReturn.html`, `web/public/guide.html`, `scripts/build-filing-pages.mjs`, the scope list beside `app/services/ct600Figures.js` |
| ets | CT34 | Sonnet | `.github/workflows/hmrc-ets-ct600.yml`, `.github/workflows/hmrc-ets-ct600-page.yml`, `scripts/hmrc-tpvs-ct600.js`, `scripts/lib/etsCt600.js` |
| account-sim | ISA1 | Sonnet | `app/http-simulator/routes/itsa-accounts.js`, `app/http-simulator/scenarios/itsa-accounts.js` |
| passes | IP1, then IP2 | Sonnet | `web/public/submit.catalogue.toml`, the bundles page, `web/public/privacy.html`, the terms page, the catalogue tests |
| canary | SYN1 | Sonnet | `infra/main/java/co/uk/diyaccounting/submit/stacks/OpsStack.java`, `infra/test/java/co/uk/diyaccounting/submit/stacks/OpsStackTest.java` |
| dash-review | DRV1 | Sonnet | `scripts/dashboard-review-nightly.mjs`, `scripts/dashboard-review-request.mjs`, their tests; the local run under `diya-submit-prod` |
| destroy | DSF1 | Sonnet | `scripts/delete-deployment-stacks.sh`, `app/functions/infra/selfDestruct.js`, their tests; `infra/main/java/co/uk/diyaccounting/submit/stacks/SelfDestructStack.java` when the role needs `apigateway:DELETE` |

`i18n/cy.toml`, `app/http-simulator/server.js`, `app/bin/server.js` (the Express routes) and `web/public/submit.catalogue.toml` are registries in every wave: each batch appends, and the wave's assembly merges by union and runs `npm run build:welsh`. When W1 starts, the coordinator asks the operator for the `diya-submit-prod` yes that DRV1's batch needs.

State: gated a11452589. All nine rows landed and signed on `claude/cairn-w01` (DRV1, DSF1, CT34, SYN1, SES1, CT36, ISA1, IP1 with IP2, and IP1's live price ids); its tree equals harbour's e22a24019. Gates on dd2c08c9b (the same tree apart from `.env.prod`): harbour's npm test (17409 passed), `./mvnw clean verify` (609 tests) and Prettier; gate-browser on anvil (3104 passed); gate-sim1 to gate-sim8 on bugle to jasper, every suite passed; the docker build on the laptop on a11452589 (2026-12-01). DRV1 ran on the laptop under `diya-submit-prod`; the beside rows PII1, PII13, IAX1, PII9, CT35 and PII11 are on `main` or in the private repository.

**W2** (from W1's gated tip; IAX1's design is on `main`)

IAX1's design names the files: IAX2 and IAX3 build `HmrcItsaAddOnsStack`, IAX4 and IAX5 `HmrcItsaReliefsStack`, each in its own wave. In W3, IAX3 appends to `DataStack.java`, `DataNames.java` and `web/public/hmrc/itsa/dashboard.html`, which ISA3 and ISA4 also change: in W3 those three files are registries, merged by union. The full API inventory is `docs-out/iax1.md` on maple's `claude/maple-iax1` (9daa90b3c); each IAX task gets it as `claude/cairn-iax1`.

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| account-reads | ISA2, then ISA3 | Sonnet | the six `app/functions/hmrc/hmrcItsaAccount*` and `hmrcItsaCodingOut*`, `hmrcItsaPenaltiesGet.js` handlers, their Express routes; `HmrcItsaAccountsStack.java`, `names/HmrcItsaAccountsNames.java`, its tables in `DataStack.java` and `DataNames.java`, the stack tests |
| cis | IAX2 | Sonnet | the CIS client, its simulator routes, its page section, its behaviour suite, `HmrcItsaAddOnsStack.java` and its names and test, its routes in `ApiRoutesStack.java`, its tables in `DataStack.java` and `DataNames.java`, the resource counts in `infra/test/java`, `playwright.config.js`, `package.json` scripts |
| ct-journey | CT35a, then CT35d, then CT35b | Sonnet | `web/public/lib/ct600-fields.js`, `web/public/companies-house/fileCompanyTaxReturn.page.js`, `web/unit-tests/ct600-fields.test.js`, `app/unit-tests/services/ct600Figures.test.js`, `app/unit-tests/services/ct600Xml.test.js`, `web/browser-tests/fileCompanyTaxReturn.browser.test.js`, the practice browser test |
| gaap-going-concern | GAP12 | Sonnet | `web/public/companies-house/fileMicroEntityAccounts.html` and `.page.js`, `fileSmallCompanyAccounts.html` and `.page.js`, `app/functions/companies-house/companiesHouseAccountsPost.js`, `app/services/smallCompanyAccountsRequest.js`, `app/services/microEntityAccountsIxbrl.js`, `app/services/smallCompanyAccountsIxbrl.js`, `app/services/accountsIxbrlCommon.js`, `web/public/lib/standard-wording.js`, `app/test-helpers/accountsDocumentCases.js`, their unit and browser tests |
| mcp-capacity | AL42 | Haiku | `infra/main/java/co/uk/diyaccounting/submit/stacks/McpStack.java`, `infra/test/java/co/uk/diyaccounting/submit/stacks/McpStackTest.java` |
| mcp-keys | MKEY1 | Sonnet | `mcp/lib/hosted-write-tools.js`, a schema test in `mcp/test/`, the golden prompts, the developer page and the plugin skill where they name the keys |

Built ahead of their waves on the W1 tip, landing in their own wave: GAP13 and GAP14 (W3) queued on indigo after GAP12; IAX3 (W3) queued on maple after IAX2; IAX4 (W4) then IAX5 (W5) on bugle; PII12 with CT35c (W5) on anvil. harbour integrates W2 from W1's gated tip, starting with CT35a.

ISA3 moved from W3 into account-reads: ISA2's handlers fail `hmrcFunctionsCdkRegistration.test.js` until ISA3's stack constructs them (flint, 2026-12-01). `DataStack.java`, `DataNames.java` and the counts in `infra/test/java` are registries in W2 (ISA3 and IAX2), merged by union.

State: gated 27244ddea. Thirteen rows landed and signed on `claude/cairn-w02` (worktree `.claude/worktrees/cairn-w02`): CT35a a60fe4aae, CT35d 9cb67ded1, AL42 09cd8cc3c, CT35b 3e3a6f8b3, IAX2 846bafb86, SES1's review tests 76b5360b0, ISA2 and ISA3 f1fa873b8, GAP12 28154967a, the IP2 fix a18f60acb, IAX2's rest c204684a3, GAP12b 87625dd85, MKEY1 c2656e478; gate fixes 36f050825 and 27244ddea; its tree equals harbour's e7c625cd4. Gates: harbour's rolling gate (content scan, bundle, `mvnw verify`, npm test 17575, mcp 652, `npm run test:browser` 3128 passed, Prettier, Spotless, the ESLint ratchets, the Welsh proof, the fileMicroEntityAccounts, itsaCisDeductions, itsaSelfEmploymentPeriod, passRedemption and companyTaxReturn suites); the docker build on the laptop (36f050825; the last fix changes only web/public scripts) (2026-12-01).

**W3** (from W2's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| account-page | ISA4 | Sonnet | `web/public/hmrc/itsa/account.html`, `account.page.js`, `web/public/hmrc/itsa/dashboard.html` |
| income | IAX3 | Sonnet | the dividends, savings, employments and pensions clients, simulator routes, page sections, behaviour suite, `playwright.config.js`, `package.json` scripts |
| gaap-director-notes | GAP13, then GAP14 | Sonnet | the W2 list, with `app/services/microEntityAccountsFromResults.js` |

State: gated ee0d39ac0. One signed landing on `claude/cairn-w03` (worktree `.claude/worktrees/cairn-w03`) from harbour's integrate-w3 (314462297): ISA4, IAX3 with iax3-rest, iax3-rest2 and iax3-fix, GAP13 and GAP14 with gap13b, gap14b and gap13c, merged by garnet (dc39446e7) and then onto the gated W2 by harbour. Gates on that tree: content scan, bundle, `mvnw verify`, npm test 17724, mcp 652, `npm run test:browser` 3167 passed, Prettier, Spotless, the ESLint ratchets, the Welsh proof, six simulator suites; the docker build on the laptop (ee0d39ac0) (2026-12-01). W4's wave branch `claude/cairn-w04` (worktree `.claude/worktrees/cairn-w04`) is made from it. The simulator sweep on W3's tree: all 45 suites passed: bugle's first 22 (2f31c1c52) and anvil's 23 (5e8b3761e); the skips are environment-gated (diyaGl storage and subscription, three mcpHosted cases that need Cognito native auth, the CT ETS journeys).

**W4** (from W3's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| sa-pay | ISA6, then ISA5 | Sonnet | PAY1's client and PAY3's widget, the two payment routes in ISA3's stack, `web/public/lib/carried-identifiers.js`, `web/public/hmrc/itsa/account.html` and `account.page.js` (ISA6's panel, then ISA5's client view), `web/public/practice.js` and its browser test |
| reliefs | IAX4 | Sonnet | the reliefs and other-income clients, simulator routes, page sections, behaviour suite, `playwright.config.js`, `package.json` scripts |
| gaap-small-notes | GAP15 | Sonnet | `web/public/companies-house/fileSmallCompanyAccounts.html` and `.page.js`, `app/services/smallCompanyAccountsRequest.js`, `app/services/smallCompanyAccountsIxbrl.js`, `app/services/accountsIxbrlCommon.js`, `app/services/smallCompanyAccountsFromResults.js`, their tests |

ISA5 rides after ISA6 in sa-pay: both change `account.page.js`. IAX4 is the only W4 batch that adds tables to `DataStack.java` and `DataNames.java`; the resource counts in `infra/test/java` are a registry (IAX4 and ISA6).

State: building. Garnet's integration is done on `claude/cairn-w04-int` (e97fdf0d1): IAX4, IAX5, iax4-rest, iax4-fix, GAP15, GAP16, gap16b, gap15-fix, ISA6, ISA5, ISA7, isa5-fix, IAX6, iax2-fix, ct36-fix and iax6-fix; its rolling gate passed on c04efa773, and on the head npm test 18036 passed and `mvnw verify` passed. Harbour merged it onto its gated W3 head (integrate-w4, 3e4a4153c: two test conflicts settled; batch-check passed apart from docker: npm test 18036, mcp 654, browser 3254, `mvnw verify` with no count change); now gap12-fix and w1-fix2 (integrate-w2-fixes), then isa4-fix, each with gates. The laptop then signs W4 as one landing onto `claude/cairn-w04` (ee0d39ac0), and runs the docker build. IAX5, GAP16, ISA7 and IAX6 ride in W4 because their chains carry them.

**W5** (from W4's gated tip)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| account-proof | ISA7 | Sonnet | `behaviour-tests/itsaAccount.behaviour.test.js`, `playwright.config.js`, `package.json` scripts |
| biss | IAX5 | Sonnet | the Business Income Source Summary client, route and page section |
| gaap-format1 | GAP16 | Sonnet | the W4 list, with `app/services/companiesHouseLastAccounts.js` |
| final-declaration | IAX6 | Sonnet | `scripts/itsa-sandbox-year.js` and the calculation reads |
| deps | DEP1 | Sonnet | `package.json` overrides, `package-lock.json` |
| hmrc-assert | HAS1 | Sonnet | `infra/hmrc/hmrc-assert.js`, `infra/hmrc/hmrc.toml`, `app/unit-tests/scripts/hmrcAssert.test.js` |
| al43-obligation | AL43 | Haiku | `app/functions/hmrc/hmrcVatReturnGet.js`, `hmrcVatReturnPost.js` and their unit tests |
| al44-probe | AL44 | Sonnet | `GithubProbeAlarm` in `ObservabilityStack.java`, `ObservabilityStackTest.java` |
| security | PII12, with CT35c as its own commit | Opus | `web/public/security.html` and the fixes PII11 ranks first: the chain `claude/cairn-qy11-extras3` with indigo's pii12-fix (609a53233) |

| cost | COST5, then COST6 (Sonnet); then COST7's plan and its review loop (Opus), then its build tasks COST7a and on, after COST8 | Sonnet, Opus for COST7 | `infra/main/java/co/uk/diyaccounting/submit/stacks/EcrStack.java` and its test; `NightlyIngestionWorkflow.java` and its test, `scripts/dashboard-review-checks.mjs` and its test, the comment in `app/functions/analytics/operatorSnapshotPublish.js`, the cadence sentence in `web/public/operator/dashboard.html`, the shared-facts sentence in `NEXT.md`; for COST7, `PLAN_LAKE_ACCOUNT_v1.md` and the files its tasks name |
| lake-schedules | AIR1, then AIR2 (after COST6) | Sonnet, Opus for AIR2 | the AI ranges Lambda, its table and `v_ai_fetches_daily.sql`, the removal of `ai-vendor-ranges.yml` and its generator; for AIR2 the lake schedules in `NightlyIngestionWorkflow.java`, `CostFocusIngestion.java`, `SecurityLakeStack.java`, `IngestionStack.java`, `dashboard-review-nightly.yml` and an order test |
| cloudwatch | CWS2, then CWS1 (both change the trail in `ObservabilityStack.java`); CWS3 beside them | Sonnet for CWS2, Opus for CWS1 and CWS3 | `ObservabilityStack.java`, `SecurityDetectionStack.java` and their tests (CWS2, CWS1); `constructs/Lambda.java`, the alarm handler and evidence files, the operator snapshot alarm panels and the skills that read alarm names (CWS3) |
| double-submit | VDUP1 | Sonnet | the new `guardOnce` helper in `web/public/lib/`, `web/public/widgets/loading-spinner.js`, `web/public/hmrc/vat/submitVat.page.js`, `web/public/activities/submitVatCallback.page.js`, the lock in `app/functions/hmrc/hmrcVatReturnPost.js` (on AL43's change), their unit and browser tests |
| double-submit-itsa | VDUP2 (two agents: the filings, then the PUTs and the calculation) | Sonnet | the `web/public/hmrc/itsa/*.page.js` files the row names and their browser tests |
| double-submit-filings | VDUP3, then VDUP4 | Sonnet | `web/public/companies-house/fileCompanyTaxReturn.page.js` and `app/functions/hmrc/hmrcCtReturnPost.js`; the Companies House filing pages, `companiesHouseAccountsPost.js`, `companiesHouseConfirmationStatementPost.js`, `app/services/companiesHouseFormFiling.js`, `app/services/companiesHouseSubmissionInProgress.js`; their tests |
| double-submit-practice | VDUP5 | Sonnet | `web/public/practice.js`, `web/public/bundles.page.js`, `web/public/records.page.js`, `practiceClientAuthorisationInvitePost.js`, `billingCheckoutPost.js`, `billingActivityCheckoutPost.js`; their tests |

IAX5 adds no behaviour suite, so it does not touch `playwright.config.js` or `package.json`. The cost and double-submit batches build from `claude/cairn-w05-int` (parked as `claude/park-cairn-w05-int`, 85bdb400f). double-submit-itsa, double-submit-filings and double-submit-practice start from VDUP1's commit, because they use its `guardOnce` helper. GAP15 and GAP16 already changed `fileSmallCompanyAccounts.page.js`, and IP1 changed the bundles page, so VDUP4 and VDUP5 build on those changes.

State: merged ahead. Every row is built: DEP1 with dep1-rest (garnet 3954ac305), AL43 (garnet 4969885fe), AL44 (anvil b43089868), HAS1 (bugle f6c1ecc62), the PII12 chain with CT35c (`claude/cairn-qy11-extras3` bf75542ee) and pii12-fix (609a53233). Garnet merged them onto its W4 head (`claude/cairn-w05-int` 85bdb400f: no conflicts apart from `i18n/cy.toml` by union; counts from the run, API routes 301 -> 303, Custom::AWS 240 -> 242, Custom::EnsurePitr 110 -> 111; rolling gate passed: npm test 18142, mcp 654, `mvnw verify`, Prettier, Spotless, the ESLint ratchet, the content scan, the Welsh proof, the micro-entity simulator suite 16). After W4 is signed, that head merges onto it and the laptop signs W5 as one landing. COST5, COST6 and VDUP1 to VDUP5 (added 2026-12-04) and COST7 (added 2026-12-06) are not started.

**W6** (from W5's gated tip; starts when cairn's spreadsheets set is on `main` and its diya-gl release is on npm)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| journals-filed | PII5 | Sonnet | `package.json` and `mcp/package.json` pins, `app/services/microEntityAccountsFromResults.js`, `app/services/smallCompanyAccountsFromResults.js`, the iXBRL concepts, `mcp/lib/book-tools.js`; its own commit moves the CT600 readers from PubP&L F50 to CorporationTax K35 (`app/services/ct600Figures.js` line 287, `web/public/lib/ct600-fields.js` lines 1584 and 1750) |

State: building ahead on anvil from `claude/cairn-w05-int`, tested against a diya-gl 1.2.108 tarball packed from the spreadsheets GAP5 chain (`claude/cairn-pii5-pkg`); the lock is regenerated against the published 1.2.108 before W6 lands.

**W7, the look wave** (from W6's gated tip)

The guide and site screenshots (`npm run video:walkthrough`), `visual-review` on the changed pages (CT36's scope text, IP1's bundles page, ISA4's account page, the IAX page sections, ISA6's panel, PII12's security page and the account activity page, both accounts forms with GAP12's question and the GAP13 to GAP16 sections, the CT600 page with CT35's question and dates), and `ui-ux-pro-max` on the guide's screenshots of those journeys. The pages behind UH3 are reviewed on the simulator lane.

State: pending

## Gates

- **Each wave branch:** `scripts/batch-check.sh claude/cairn-w<nn>` in the background (submit), or `npm test` with a `PASS` verdict (spreadsheets); then, in submit, the simulator behaviour suites the wave's rows reach, in series under `lockf -k /tmp/submit-simulator.lock`. A long gate reports every 15 minutes.
- **Spreadsheets set branch:** `npm test` (the router) with `PASS`, the package regeneration and reconciliation for the ltd workbook (PII3).
- **Submit set branch:** `scripts/batch-check.sh claude/cairn-set`; every simulator behaviour suite; `./mvnw clean verify`; the docker build; and the proxy suites against HMRC's sandbox for ISA7 and the IAX suites (`scripts/proxy-secrets.sh`, inside one session profile hour; operator, 2026-11-30).

## The push

1. **Spreadsheets first.** Push `claude/cairn-set`, open one pull request listing the rows by wave, `/watch`, `/auto-merge` with `--merge`. The release workflow publishes the new diya-gl to npm.
2. **Submit W6 and W7** then build on the published release (PII5 pins it), and the submit set branch passes its gates.
3. **Submit push.** Read the ci slots, push `claude/cairn-set`, one pull request listing the rows by wave, `/watch`.
4. **ci proofs** on the one ci set, inside its self-destruct delay: SYN1 (the ci set's canaries pass on Puppeteer 13.0, and after destroy-ci.yml no cwsyn-<set>-* function or layer remains), DSF1 (the ci set's destroy logs no ApiStack DELETE_FAILED), SES1 (`test:authBehaviour-ci`'s openPageOnExpiredSession: a page opened with expired tokens refreshes and loads with no "You cannot use this yet"), CT36 (the three pages show the scope), IP1 and IP2 (the bundle and the day pass on ci, not on prod), ISA7 (`test:itsaAccountBehaviour-ci`), the IAX suites' `-ci` variants, IAX6 (a sandbox year), PII5 (an accounts filing from a book with an accrual on the simulator lane, and a CT600 from a book with deferred tax reading K35), PII12 (the security page; `verify-analytics-pipeline.yml` on ci, qy11-fix3's pipeline check), COST5 (after the ci environment deploy, each ci ECR repository holds at most the rule's count and the ci set starts), VDUP1 to VDUP5 (a double press on each guarded page sends one request on the ci set).
5. **`/auto-merge`** with `--merge`. `main`'s deploy is the one prod deploy; `deploy-finish.yml` destroys the outgoing set.
6. **prod proofs:** SYN1's canaries pass on prod; DRV1's next nightly review passes on `main`; DSF1's destroy of the outgoing prod set sends no DELETE_FAILED alert; SES1 on prod; CT36's pages on prod; IP1 and IP2 not listed on prod (UH3 holds them); the ISA and IAX pages not listed on prod; AL44's two alarms in OK; a book saved by the new diya-gl opens on prod (PII5); each prod ECR repository holds at most COST5's count and the probes pass; the ingestion schedule reads `cron(15 2 * * ? *)` and, from the third day, Cost Explorer shows prod's S3 data events and GET requests a day at about a quarter of 4.3 and 4.1 million (COST6); the lake is in its own account, the operator dashboard and `verify-analytics-pipeline.yml` pass, and from the third day prod's `EUW2-PaidS3DataEventsAnalyzed` is near zero (COST7).

## After the deploy

- CT34's External Test Service matrix runs from `main` on three separate days (operator approval, 2026-11-23), then CT37 records the release commit.
- ISA8 and IAX7 write the application evidence from the ISA7 and IAX ci runs (beside, private).

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose rows need nothing from the waves after it. For submit, W5's tip carries everything except PII5, and it can go only before cairn's spreadsheets release is published; for spreadsheets, W1's tip carries PII6, PII8, PII18 and PII19. The waves after the prefix start the next set, rebased on the new `main`.
