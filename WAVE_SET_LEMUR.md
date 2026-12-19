<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `lemur`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built.

## Operator assertions (verbatim, 2026-12-19)

> /wave-set PLAN_GROWTH_BORROWED_AUDIENCES.md and PLAN_GROWTH_YOUTUBE.md and PLAN_GROWTH_KNOWLEDGE_BASE.md and PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md and PLAN_OPS_SECURITY.md and PLAN_PRODUCT_DIYA_GL_USABILITY.md and TD44 + TD45 + TD50 from PLAN_OPS_TECH_DEBT.md and LIC1 + OLIC3 + LIC2 + OLIC4 + from PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md and these from the board: CIS1 DGC1 MKT3 DSH3 AL196 OWB1 RPP2 LOOK3

The answers to the set's questions:

> "LIC4 runbook, beside" (of: LIC4 runbook, the KBA and BA ideas, AIP9 in submit's PR)

> "All four recommended" (OKBA1: cases CC BY 4.0; support mail counted by topic only, a privacy-notice sentence live before KBA1; address `spreadsheets.diyaccounting.co.uk/cases/`; a case quotes gov.uk and gives no advice)

> "All four" (OSEC12: root, ledger, private and diya-submit-plugin get a ruleset on `main`)

> "Now, again later" (LIC2: submit's LIC2 runs over today's tree in lemur and checks again when BNI1b and IXL2 land)

The operator's words take the tasks of the named plans into this set. Those tasks stay in their plans and do not go on `NEXT.md` until their batch is dispatched; each plan's Status names the set.

## Status

defined 2026-12-19.

## The goal

Do all the work that can be done locally, in as many waves as it needs. Then pay for one ci deployment, destroyed after its proofs, and one prod deployment, which destroys the outgoing prod set, for each repository. More waves cost nothing. A second push costs a ci set.

## The set

- **submit: 32 tasks.** Board: CIS1, MKT3, DSH3, AL196, RPP2, LOOK3, LIC1 (submit's fixes). `PLAN_OPS_TECH_DEBT.md`: TD45 (submit's clusters), TD50. `PLAN_OPS_SECURITY.md`: SEC13, SEC15. `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`: AMT1 to AMT6. `PLAN_GROWTH_YOUTUBE.md`: YT3, YT4, YT8, YT10, YT11, YT13, YT19 to YT24, VMF1. `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU18. `PLAN_GROWTH_KNOWLEDGE_BASE.md`: the privacy-notice sentence of OKBA1 decision 2. `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`: LIC2 (submit, over today's tree).
- **spreadsheets: 36 tasks.** Board: DGC1, OWB1 (the writer's part), LIC1 (fixes). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU1, DGU3 to DGU17, DGU20 to DGU22. `PLAN_GROWTH_KNOWLEDGE_BASE.md`: AIP1 to AIP8, KBA6, KBA11, KBA12. `PLAN_GROWTH_YOUTUBE.md`: YT11 (the download pages). `PLAN_OPS_TECH_DEBT.md`: TD45 (spreadsheets' clusters). LIC2.
- **root: 3 tasks.** TD45 (the `test` cluster), LIC1 (fixes), LIC2.
- **www, ledger, diy-accounting-archive, homebrew-diya-gl: 2 tasks each.** LIC1 (fixes), LIC2. `diya-submit-plugin` is written from submit's `plugins/diya-submit/` by `sync-plugin-repo.yml`, so its fixes ride submit's pull request.
- **Beside the set (no pull request):** LIC1's inventory and report (`../private.diyaccounting.co.uk/engineering/licensing/REVIEW_MATERIAL_<date>.md`), LIC4's runbook (`../private.diyaccounting.co.uk/engineering/licensing/RUNBOOK_REPOSITORY_CUTOVER.md`, after LIC1's report), SEC12 (rulesets on `main` of root, ledger, private and diya-submit-plugin by `gh api`), OWB1's private parts (`findings.py`, `tools/books/lib/open-year.mjs`, the DIYA book's directors and prior year), KBA19 (the baseline, before KBA11's pages go live), YT14 (the Keyword Planner read), YT16 (the first weekly sweep of draft answers).
- **Operator steps in the set:** OLIC3 (mark LIC3's list), OLIC4 (approve LIC4's runbook when it is written), TD44 (`git gc --prune=now`, after the set; see "After the deploy"), OYT7, OYT16, OYT17, OLKD1, OBA1, OBA2, OBA6.

The decisions recorded: OKBA1's four answers in `PLAN_GROWTH_KNOWLEDGE_BASE.md`; OSEC12's answer in SEC12 of `PLAN_OPS_SECURITY.md`; LIC2's run over today's submit tree in `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`.

Left out, with the reason:

| Task | Reason |
|---|---|
| AMT7, AIP9, AIP10, KBA1, OAIP1 | each needs a change of this set live first (test 1); see "After the deploy" |
| YT6, YT12, YT18, YTQ1's remainder | YouTube Studio through Claude in Chrome in a session the operator starts, after the uploads (test 1 and machine-ask) |
| DGU19 | blocked on GLP14 of `PLAN_PRODUCT_DIYA_LEDGER.md`, which is not in the set |
| KBA2 to KBA5, KBA7 to KBA10, KBA13 to KBA18, KBA20; BA3 to BA13 | one-line ideas; the operator's answer keeps them held |
| BNI1a to BNI1c, IXL2, LIC4's build | held in their plan; LIC4's runbook only is beside |
| DEP11, DEP9, RTM1, RCP1, AL48, CHP1, DSH2, CPA2, AL51 | board rows the operator did not name; each waits on a run, a release or a customer event |

## Waves

Each wave branch of a repository branches from the gated tip of the wave before it in the same repository. The repositories' waves run side by side; a wave number names a step in one repository only.

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| ci | CIS1 | Haiku | `.github/workflows/test-unit.yml` |
| codeql | SEC13 | Sonnet | `.github/workflows/codeql.yml` |
| erasure | SEC15 | Sonnet | `scripts/delete-user-data.js`, `.github/workflows/restore-drill.yml`, their unit tests |
| dash | DSH3 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js`, `web/public/operator/dashboard.charts.js`, `web/browser-tests/operatorDashboard.browser.test.js`, the snapshot test |
| image-check | AL196 | Opus | `app/functions/infra/liveImageCheck.js`, `ObservabilityStack.java`, their tests |
| books-lapse | RPP2 | Sonnet | `app/functions/diyaGl/diyaGlBundleLapse.js`, `app/services/diyaGlLapse.js`, `app/functions/billing/billingWebhookPost.js`, `BillingWebhookStack.java`, their tests |
| lookup | AMT1, AMT2 | Sonnet | the new deadlines service under `app/services/`, `companiesHousePublicDeadlinesGet.js`, `app/services/companiesHouseLookupLimit.js`, `mcp/lib/submit-tools.js`, `McpStack.java`, their tests |
| mtd-date | AMT4 | Opus | the new tax-source files, the rules generator under `scripts/`, the generated module and the tool under `mcp/lib/`, the tool's entry in `mcp/lib/server.js` |
| waf | AMT5 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java` |
| marketing | MKT3 | Sonnet | `scripts/build-marketing-site.mjs`, the generated images under `web/marketing/images/` |
| shorts | YT4 | Sonnet | `videos/short-*.json`, `scripts/site-video-capture.js`, `videos/scene-script.schema.json`, `app/unit-tests/video/scriptSchema.test.js` |
| thumbs | YT10 | Sonnet | `scripts/youtube-upload.js` and its test, the thumbnail images |
| embeds | YT11 | Sonnet | the task pages (`confirmation-statement.html`, the accounts pages under `web/public/companies-house/`, `company-filing-deadlines.html`), `scripts/build-mtd-calendar.mjs`, `web/public/widgets/video-walkthrough.js`; in spreadsheets, the download pages |
| itsa-faults | VMF1 (the code) | Sonnet | `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `ukPropertyPeriod.html`, `app/http-simulator/scenarios/`, `videos/itsa-quarterly-from-excel-taxi.json`, the basic sole trader manual video script |
| workflows | TD45 | Sonnet | the workflow files of each failing cluster in submit, spreadsheets and root |

A TD45 fix in `test-unit.yml`, `codeql.yml` or `restore-drill.yml` rides the batch that owns the file, as its own commit. SEC13's triage of CodeQL's first result runs on the pull request's CodeQL check, and its fixes ride the round's one fix push. Every batch reads `cy.toml` only; a W1 task that adds site text gives its Welsh strings to the handoff batch of W2. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| mcp-anon | AMT3 | Opus | `mcp/lib/hosted-tools.js`, `mcp/lib/server.js`, `app/functions/mcp/mcpHttp.js`, `mcp/test/hosted-tools.test.js`, the system test |
| engage | YT19, YT20, YT21 | Sonnet | every `videos/*.json` scene script, `web/public/videos/publish.json`, the `/go/<id>` redirects, `infra/google/gcp/youtube.toml` |
| handoff | DGU18, then the privacy-notice sentence | Sonnet | `web/public/widgets/books-import.js`, `web/public/lib/auth-url-builder.js`, the hand-off parts of the filing pages under `web/public/hmrc/` and `web/public/companies-house/`, `web/public/privacy.html`, `i18n/cy.toml` |
| licence | LIC1 (submit's fixes) | Sonnet | `NOTICE`, `LICENSING.md`, the assets that LIC1's report replaces, `plugins/diya-submit/` |

The licence batch starts when LIC1's report is written. Check the files that the report names against the handoff batch before dispatch; a shared page moves its fix to W3. State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| counts | AMT6 | Sonnet | `mcpHttp.js`, `app/lib/requestSource.js`, `app/data/dynamoDbMcpSessionRepository.js`, the new view under `infra/main/resources/analytics/views/`, `BusinessViews.java`, `operatorSnapshotPublish.js`, the count tests (`SubmitEnvironmentCdkResourceTest.java`, `AnalyticsStackTest.java`, `BusinessViewsTest.java`) |
| ch-videos | YT3, YT13 | Sonnet | the new Companies House and VAT `videos/*.json` |
| course | YT22 | Opus | the new course `videos/*.json`, the course playlists in `youtube.toml` |
| from-scratch | YT23 | Opus | the new "How to" `videos/*.json` |

New scripts get their `guide.page.js` and `publish.json` entries in the look wave. State: pending.

**W4**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| dead-code | TD50 (two agents: the check and half the exports, then the other half) | Sonnet | `package.json` (the `dead-code` script), the baseline file, `scripts/batch-check.sh`, the files with unused exports and their callers |

TD50 runs after every code wave, so its count covers the exports that W1 to W3 add. State: pending.

**W5**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| licence-check | LIC2 (submit, today's tree) | Sonnet | `LICENSE`, `LICENSING.md`, `NOTICE`, `TRADEMARKS.md`, the licence fields of `package.json`, `mcp/package.json` and `pom.xml`, the SPDX headers, `app/unit-tests/licenceHeaders.test.js` |

State: pending.

**W6 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | LOOK3 (`amend-company-accounts`, `start-company-books`), the recordings of YT3, YT13, YT22, YT23, YT4's portrait shorts and VMF1's videos on the simulator lane, YT8's chapters, YT24's translated text, the guide entries, the walkthrough frames, the guide and site screenshots, `visual-review` and `ui-ux-pro-max` | Sonnet | `web/public/videos/**`, `web/public/videos/publish.json`, `web/public/guide.page.js`, `web/public/guide.html` |

Recordings run one at a time under the simulator lock. `visual-review` also judges MKT3's images, DSH3's chart, YT11's pages and DGU18's arrivals. YT24's text follows a lake read of `v_campaign_channels_daily` by CloudFront country. State: pending.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU1, DGU4 | Sonnet | `web/diya-gl.co.uk/public/shell.js`, `public/autosave.js`, `public/index.html`, `public/company-book.js`, the `newBook` and `emptyState` parts of `public/products/*.js` |
| reader | AIP1, AIP2 | Sonnet | `app/lib/xlsx-exporter.js`, `app/lib/book-checks.js`, `app/lib/book-checks/se.js`, `app/lib/anchors/ltd.js`, `app/lib/diya-gl-schema.js`, `app/lib/mcp/diya-gl-tools.js` (`extract_book`), `app/bin/export.js` |
| cache | AIP3 | Opus | `app/lib/cached-values.js`, `app/bin/write-workbook.js` |
| mcpb | AIP7 | Sonnet | `.github/workflows/publish-diya-gl.yml`, the `.mcpb` build script and its `manifest.json` (the tool descriptions in the customer's words go there, not in `diya-gl-tools.js`), the file's address on the site |
| templates | DGC1 | Sonnet | `app/lib/app-resources.js` and its test |
| export | OWB1 (the writer's part) | Opus | `app/lib/diya-gl-loader.js` when the writer is the cause |
| embeds | YT11 (the download pages) | Sonnet | the download pages of the spreadsheets site |
| workflows | TD45 (spreadsheets' clusters) | Sonnet | the workflow files of each failing cluster |

AIP1's answer on diya-gl.co.uk comes from the library through the bundle; a `shell.js` change it needs rides the shell batch as its own commit. A TD45 fix in `publish-diya-gl.yml` rides the mcpb batch. The diya-gl bundle is generated: on a conflict take either side and run `node scripts/build-diya-gl-bundle.mjs`. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU5, DGU9 | Sonnet | `shell.js`, `diya-gl.css` |
| edits | AIP4 | Sonnet | the library's list of named edits, the history and undo, `app/bin/edit.js`, `app/lib/mcp/diya-gl-tools.js` (`edit_lines`) |
| checks | DGU3 | Opus | `app/lib/book-checks.js`, `public/products/ltd-ledger.js`, `public/products/se.js`, the two settlement-helper tests |
| licence | LIC1 (spreadsheets' fixes) | Sonnet | the files that LIC1's report names, never `calc-chain.js` or `diya-gl-loader.js` |

State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU6, DGU8 | Opus | `shell.js`, `public/edits.js`, `public/data.js`, the new `public/paste-lines.js` |
| checks | AIP5 | Sonnet | `app/lib/book-checks.js`, `app/lib/book-checks/ltd.js` |
| save | AIP6 | Opus | `cell_changes`, `save_workbook` and `set_cells` in the library, `app/lib/mcp/diya-gl-tools.js`, `app/lib/mcp/server.js` |
| cash | DGU21 | Opus | `app/lib/book-checks/se.js`, `app/lib/diya-gl-new-book.js`, `app/lib/calculators/se.js`, `app/lib/calculators/se-derivations.js`, `app/lib/calculators/bst.js`, `app/templates/se/`, `app/templates/bst/` |

State: pending.

**W4**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU7, DGU10, DGU12, DGU14, DGU15 | Sonnet | `shell.js`, `diya-gl.css`, `public/headlines.js`, `public/data.js`, `public/products/*.js`, `app/lib/diya-gl-new-book.js`, `scripts/example-books.json`, `app/products/bst.js`, `app/products/taxi.js`, `app/products/ltd/checks/admin-filing.js` |
| skill | AIP8 | Opus | the skill ZIP's build and `SKILL.md`, the file's address beside AIP7's |
| cases | KBA6 | Sonnet | `app/data/cases/**`, `app/data/cases/case.schema.json`, its test |

State: pending.

**W5**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU11, DGU13 | Opus | `shell.js`, `public/products/ltd-ledger.js`, `public/products/*-forms.js`, the headers of the five pages, `public/cloud.js`, `diya-gl.css` |
| pages | KBA11, KBA12 | Sonnet | `app/lib/case-pages.js`, the built `public/cases/**`, `app/lib/llms-txt.js`, `app/lib/sitemap-builder.js` |

KBA11's pages carry CC BY 4.0, quote gov.uk and give no advice (OKBA1). State: pending.

**W6**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU16, DGU17 | Sonnet | `public/cloud.js`, `public/cloud-config.js` and its generator, `shell.js`, `public/submit-handoff.js`, `public/products/ltd-forms.js` |

State: pending.

**W7**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU22 | Opus | `shell.js`, `public/edits.js`, `public/products/*.js`, the new `public/statement-import.js`, `web/browser-tests/diya-gl-entry-forms.browser.test.js` |

DGU22 uses AIP4's `setOpeningBalances` from the tree, so it needs no diya-gl release. State: pending.

**W8**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| licence-check | LIC2 | Sonnet | the licensing files of each of the three layers in `LICENSING.md`, the SPDX headers, a header check |

State: pending.

**W9 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | DGU20, then the screenshots of KBA11's pages, AIP7's and AIP8's download, and YT11's download pages; `visual-review` | Sonnet | screenshots only |

State: pending.

### root

**W1**: batch `workflows`, TD45 (the `test` cluster), Sonnet, the same agent as submit's. **W2**: batch `licence`, LIC1's fixes then LIC2, Sonnet, after LIC1's report. State: pending.

### www, ledger, diy-accounting-archive, homebrew-diya-gl

**W1** in each: batch `licence`, LIC1's fixes then LIC2, Sonnet, after LIC1's report. One agent may take all four repositories, one commit per task in each. State: pending.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/lemur-w<nn>`, then the simulator suites that the wave reaches, one at a time under `/tmp/submit-simulator.lock`. W1: the Income Tax suites (VMF1) and the Companies House deadline suite (AMT1). W2: every VAT, Companies House and Income Tax filing suite (DGU18 changes each hand-off), and the MCP system test (AMT3). W3: the `mcp/` tests and `./mvnw clean verify` (AMT6's view counts). W4: `npm test`, `cd mcp && npm test` and `npm run dead-code` at 0.
- Each spreadsheets wave branch: `npm test` through the router (orient with `orient-spreadsheets`), the browser tests that each task names, the reconciliation of every package that a task touches, and `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep` for AIP3, AIP6 and DGU21.
- The other repositories: each one's own test command and `scripts/validate-workflows.sh` where it has one.
- The set branches: the same, once, on `claude/lemur-set` in each repository. Submit's also runs every simulator suite, then the VAT, Companies House and Income Tax proxy suites inside one SSO window.

## The push

1. Submit: assemble `claude/lemur-set` from the tip of W6. Run the generators that the waves touched (`npm run build:static-content`, `build:filing-pages`, `build:mtd-calendar`, `build:welsh`, `marketing:build`, `capabilities:generate`, `scripts:table`), then gate it.
2. Push submit's set branch, open one pull request with the tasks by wave, and hand over to `/watch`. **ci proofs**: CIS1 (in that pull request's round, the slowest shard ends within 15 minutes of the fastest and before 40); SEC13 (`codeql.yml` on the branch is green for the three languages, each alert fixed or dismissed with its reason); SEC15 (a `restore-drill.yml` dispatch's summary is true for each table); RPP2 (a `resident-pro-test-pass` on an account with a `sandbox` book makes its tags `resident`, and its removal makes them `sandbox`); AMT3 (`tools/call` with no `Authorization` header answers for both tools and gives 401 for `report`, on the ci host); AMT6 (the view runs as `SELECT * FROM (<view sql>) LIMIT 0` in `ci-env-analytics`); TD45 (each cluster's workflow is green in the round); DGU18 (a signed-out arrival with figures shows them above the sign-in on the ci host).
3. Merge through `/auto-merge`. **prod proofs**: DSH3 (the dashboard opens "Conversion to paid" on Contribution and "14 days, by day"); AL196 (`LiveImageCheckThrottled` 0 in the deploy's hour); AMT1 and AMT5 (70 `company_filing_deadlines` calls in 5 minutes through the hosted connector all answer); AMT6 (the lake view shows the calls the next day); MKT3 and YT11 (the pages and images are live); the privacy-notice sentence is live; LOOK3 (`AWS_PROFILE=diya-submit-prod npm run video:embed-check`).
4. Spreadsheets: assemble from the tip of W9, gate, push `claude/lemur-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: the merge starts the four package generators and `generate-se.yml` and `generate-bst.yml` for DGU21; `publish-diya-gl.yml` releases diya-gl; AIP7's and AIP8's files answer at their fixed addresses; DGC1 (a run with a cached old template takes the new one); KBA11 and KBA12 (the case pages, `cases.json`, `llms.txt` and the sitemap are live); the DGU browser tests pass on the deployed diya-gl.co.uk.
5. root, www, ledger, diy-accounting-archive, homebrew-diya-gl: one pull request each, `/watch`, `/auto-merge`. Proof: each one's workflows are green on `main`.

## After the deploy

- AIP9 (submit takes the diya-gl release; corrects `mcp.html`'s tool count) starts the next set.
- AMT7: the listings name the two tools after AMT3 is on prod, and the sweep runs a week later. The Claude and ChatGPT client proofs of AMT3 run in the operator's own sessions.
- KBA1, after the privacy-notice sentence is live on prod.
- OAIP1 (the operator installs AIP7's and AIP8's files), then AIP10.
- The videos: `video-capture.yml` for the scripts that record on ci, then the `video-publish` skill for every new and re-recorded video, then `node scripts/youtube-upload.js --sync-metadata` and YT10's thumbnails as dry runs, applied on the operator's yes. LOOK3's `submit-return` frames come from a new prod recording, as RCF1's did.
- YT6, YT12, YT18 and YTQ1's remainder in YouTube Studio, in a session the operator starts, a yes for each save.
- OWB1's proof: move the `tools/books` pin to the new diya-gl release, export again, and read `FIXED` for every finding with `diff.py` empty.
- TD44: when the collab loop has stopped, delete the `refs/remotes/cloud-*` refs, then print the operator's `git gc --prune=now`.
- LIC2 on submit again when BNI1b and IXL2 land.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. The waves after it start the next set, rebased on the new `main`.
