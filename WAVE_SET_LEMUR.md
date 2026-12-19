<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `lemur`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. Lemur is the first of four sets: lemur, then `WAVE_SET_MAKO.md`, `WAVE_SET_NARWHAL.md` and `WAVE_SET_OLIVE.md`.

## Operator assertions (verbatim, 2026-12-19)

> /wave-set PLAN_GROWTH_BORROWED_AUDIENCES.md and PLAN_GROWTH_YOUTUBE.md and PLAN_GROWTH_KNOWLEDGE_BASE.md and PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md and PLAN_OPS_SECURITY.md and PLAN_PRODUCT_DIYA_GL_USABILITY.md and TD44 + TD45 + TD50 from PLAN_OPS_TECH_DEBT.md and LIC1 + OLIC3 + LIC2 + OLIC4 + from PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md and these from the board: CIS1 DGC1 MKT3 DSH3 AL196 OWB1 RPP2 LOOK3

> What we break this into smaller wave sets prioritising the growth related plans? aim for 18 hours each.

> I plan to run using /collab-loop

The answers to the set's questions:

> "LIC4 runbook, beside" (of: LIC4 runbook, the KBA and BA ideas, AIP9 in submit's PR)

> "All four recommended" (OKBA1: cases CC BY 4.0; support mail counted by topic only, a privacy-notice sentence live before KBA1; address `spreadsheets.diyaccounting.co.uk/cases/`; a case quotes gov.uk and gives no advice)

> "All four" (OSEC12: root, ledger, private and diya-submit-plugin get a ruleset on `main`)

> "Now, again later" (LIC2: submit's LIC2 runs over today's tree and checks again when BNI1b and IXL2 land)

The operator's words take the tasks of the named plans into the four sets. Those tasks stay in their plans and do not go on `NEXT.md` until their batch is dispatched; each plan's Status names the set.

## Status

defined 2026-12-19.

## The goal

Do all the work that can be done locally, in as many waves as it needs. Then pay for one ci deployment, destroyed after its proofs, and one prod deployment, which destroys the outgoing prod set, for each repository. More waves cost nothing. A second push costs a ci set. Each of the four sets aims at 18 hours from its start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Lemur carries the growth tasks.

## The four sets

| Set | Theme | Submit | Spreadsheets | Other repositories |
|---|---|---|---|---|
| lemur | growth: the anonymous connector tools, YouTube, the knowledge base tools | 21 tasks, W1 to W4 | 12 tasks, W1 to W4 | none |
| mako | growth remainder, then ops and the first DIYA-GL usability waves | 13 tasks, W1 to W3 | 11 tasks, W1 to W4 | root: TD45 |
| narwhal | DIYA-GL usability, dead code, licences | TD50, LIC2 | 9 tasks, W1 to W4 | root, www, ledger, archive, homebrew: LIC1's fixes and LIC2 |
| olive | the last DIYA-GL usability task and the licence check | none | DGU22, LIC2, DGU20 | none |

A set starts in a repository when the set before it is on that repository's `main`, so its W1 branches from `origin/main`.

## The set

- **submit: 21 tasks.** Board: CIS1, MKT3, LOOK3. `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`: AMT1 to AMT6. `PLAN_GROWTH_YOUTUBE.md`: YT3, YT4, YT8, YT10, YT11, YT13, YT19, YT20, YT21, YT24, VMF1. `PLAN_GROWTH_KNOWLEDGE_BASE.md`: the privacy-notice sentence of OKBA1 decision 2.
- **spreadsheets: 12 tasks.** `PLAN_GROWTH_KNOWLEDGE_BASE.md`: AIP1 to AIP8, KBA6, KBA11, KBA12. `PLAN_GROWTH_YOUTUBE.md`: YT11 (the download pages).
- **Beside the set (no pull request):** LIC1's inventory and report (`../private.diyaccounting.co.uk/engineering/licensing/REVIEW_MATERIAL_<date>.md`; mako and narwhal apply its fixes), LIC4's runbook (`../private.diyaccounting.co.uk/engineering/licensing/RUNBOOK_REPOSITORY_CUTOVER.md`, after LIC1's report), SEC12 (rulesets on `main` of root, ledger, private and diya-submit-plugin by `gh api`), KBA19 (the baseline, before KBA11's pages go live), YT14 (the Keyword Planner read), YT16 (the first weekly sweep of draft answers).
- **Operator steps:** OLIC3 (mark LIC3's list), OLIC4 (approve LIC4's runbook when it is written), OYT7, OYT16, OYT17, OLKD1, OBA1, OBA2, OBA6. `PLAN_GROWTH_BORROWED_AUDIENCES.md` has no build task: its open tasks are these posts.

The decisions recorded: OKBA1's four answers in `PLAN_GROWTH_KNOWLEDGE_BASE.md`; OSEC12's answer in SEC12 of `PLAN_OPS_SECURITY.md`; LIC2's run over today's submit tree in `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`.

Left out of lemur, with the reason:

| Task | Reason |
|---|---|
| YT22, YT23 | about 13 new videos and their recordings; mako, to keep lemur at 18 hours |
| AMT7, AIP9, KBA1, OAIP1, AIP10 | each needs a change of lemur live first (test 1); mako, or after it |
| DSH3, AL196, RPP2, SEC13, SEC15, TD45, DGC1, OWB1, DGU1 to DGU22, TD50, LIC1's fixes, LIC2 | not growth; mako, narwhal and olive |
| YT6, YT12, YT18, YTQ1's remainder | YouTube Studio through Claude in Chrome in a session the operator starts, after the uploads |
| DGU19 | blocked on GLP14 of `PLAN_PRODUCT_DIYA_LEDGER.md`, which is in no set |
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
| lookup | AMT1, AMT2 | Sonnet | the new deadlines service under `app/services/`, `companiesHousePublicDeadlinesGet.js`, `app/services/companiesHouseLookupLimit.js`, `mcp/lib/submit-tools.js`, `McpStack.java`, their tests |
| mtd-date | AMT4 | Opus | the new tax-source files, the rules generator under `scripts/`, the generated module and the tool under `mcp/lib/`, the tool's entry in `mcp/lib/server.js` |
| waf | AMT5 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java` |
| marketing | MKT3 | Sonnet | `scripts/build-marketing-site.mjs`, the generated images under `web/marketing/images/` |
| shorts | YT4 | Sonnet | `videos/short-*.json`, `scripts/site-video-capture.js`, `videos/scene-script.schema.json`, `app/unit-tests/video/scriptSchema.test.js` |
| thumbs | YT10 | Sonnet | `scripts/youtube-upload.js` and its test, the thumbnail images |
| embeds | YT11 | Sonnet | the task pages (`confirmation-statement.html`, the accounts pages under `web/public/companies-house/`, `company-filing-deadlines.html`), `scripts/build-mtd-calendar.mjs`, `web/public/widgets/video-walkthrough.js`; in spreadsheets, the download pages |
| itsa-faults | VMF1 (the code) | Sonnet | `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `ukPropertyPeriod.html`, `app/http-simulator/scenarios/`, `videos/itsa-quarterly-from-excel-taxi.json`, the basic sole trader manual video script |
| notice | the privacy-notice sentence | Haiku | `web/public/privacy.html`, `i18n/cy.toml` |

The notice batch owns `i18n/cy.toml` for the wave: a W1 task that adds site text gives its Welsh strings to that batch. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| mcp-anon | AMT3 | Opus | `mcp/lib/hosted-tools.js`, `mcp/lib/server.js`, `app/functions/mcp/mcpHttp.js`, `mcp/test/hosted-tools.test.js`, the system test |
| engage | YT19, YT20, YT21 | Sonnet | every `videos/*.json` scene script, `web/public/videos/publish.json`, the `/go/<id>` redirects, `infra/google/gcp/youtube.toml` |

State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| counts | AMT6 | Sonnet | `mcpHttp.js`, `app/lib/requestSource.js`, `app/data/dynamoDbMcpSessionRepository.js`, the new view under `infra/main/resources/analytics/views/`, `BusinessViews.java`, `app/functions/analytics/operatorSnapshotPublish.js`, the count tests (`SubmitEnvironmentCdkResourceTest.java`, `AnalyticsStackTest.java`, `BusinessViewsTest.java`) |
| ch-videos | YT3, YT13 | Sonnet | the new Companies House and VAT `videos/*.json` |

DSH3 (mako) lands on AMT6's `operatorSnapshotPublish.js`. New scripts get their `guide.page.js` and `publish.json` entries in the look wave. State: pending.

**W4 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | LOOK3 (`amend-company-accounts`, `start-company-books`), the recordings of YT3, YT13, YT4's portrait shorts and VMF1's videos on the simulator lane, YT8's chapters, YT24's translated text, the guide entries, the walkthrough frames, the guide and site screenshots, `visual-review` and `ui-ux-pro-max` | Sonnet | `web/public/videos/**`, `web/public/videos/publish.json`, `web/public/guide.page.js`, `web/public/guide.html` |

Recordings run one at a time under the simulator lock. `visual-review` also judges MKT3's images and YT11's pages. YT24's text follows a lake read of `v_campaign_channels_daily` by CloudFront country. State: pending.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| reader | AIP1, AIP2 | Sonnet | `app/lib/xlsx-exporter.js`, `app/lib/book-checks.js`, `app/lib/book-checks/se.js`, `app/lib/anchors/ltd.js`, `app/lib/diya-gl-schema.js`, `app/lib/mcp/diya-gl-tools.js` (`extract_book`), `app/bin/export.js` |
| cache | AIP3 | Opus | `app/lib/cached-values.js`, `app/bin/write-workbook.js` |
| mcpb | AIP7 | Sonnet | `.github/workflows/publish-diya-gl.yml`, the `.mcpb` build script and its `manifest.json` (the tool descriptions in the customer's words go there, not in `diya-gl-tools.js`), the file's address on the site |
| cases | KBA6 | Sonnet | `app/data/cases/**`, `app/data/cases/case.schema.json`, its test |
| embeds | YT11 (the download pages) | Sonnet | the download pages of the spreadsheets site |

AIP1's answer on diya-gl.co.uk comes from the library through the bundle. KBA6's three cases quote the messages that AIP1, AIP2 and AIP5 specify; the pages batch of W2 checks them against the built messages. The diya-gl bundle is generated: on a conflict take either side and run `node scripts/build-diya-gl-bundle.mjs`. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| edits | AIP4 | Sonnet | the library's list of named edits, the history and undo, `app/bin/edit.js`, `app/lib/mcp/diya-gl-tools.js` (`edit_lines`) |
| checks | AIP5 | Sonnet | `app/lib/book-checks.js`, `app/lib/book-checks/ltd.js` |
| pages | KBA11, KBA12 | Sonnet | `app/lib/case-pages.js`, the built `public/cases/**`, `app/lib/llms-txt.js`, `app/lib/sitemap-builder.js`, `app/data/cases/**` |

AIP5 no longer waits for DGU3: DGU2 is on `main` (PR #257), and DGU3 runs in mako on AIP5's `book-checks.js`. KBA11's pages carry CC BY 4.0, quote gov.uk and give no advice (OKBA1). State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| save | AIP6 | Opus | `cell_changes`, `save_workbook` and `set_cells` in the library, `app/lib/mcp/diya-gl-tools.js`, `app/lib/mcp/server.js` |

State: pending.

**W4**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| skill, then look | AIP8 (Opus), then the screenshots of KBA11's pages, AIP7's and AIP8's download and YT11's download pages, and `visual-review` (Sonnet) | Opus, then Sonnet | the skill ZIP's build and `SKILL.md`, the file's address beside AIP7's; screenshots |

A chain of two agents on one worktree. State: pending.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/lemur-w<nn>`, then the simulator suites that the wave reaches, one at a time under `/tmp/submit-simulator.lock`. W1: the Income Tax suites (VMF1) and the Companies House deadline suite (AMT1). W2: the MCP system test (AMT3). W3: the `mcp/` tests and `./mvnw clean verify` (AMT6's view counts). A worker that `./mvnw` cannot reach Maven Central from uses the VM mirror of kestrel, or the gate runs on the laptop.
- Each spreadsheets wave branch: `npm test` through the router (orient with `orient-spreadsheets`), the browser tests that each task names, the reconciliation of every package that a task touches, and `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep` for AIP3 and AIP6.
- The set branches: the same, once, on `claude/lemur-set` in each repository, and every submit simulator suite.

## The push

1. Submit: assemble `claude/lemur-set` from the tip of W4. Run the generators that the waves touched (`npm run build:static-content`, `build:mtd-calendar`, `build:welsh`, `marketing:build`, `capabilities:generate`, `scripts:table`), then gate it.
2. Push submit's set branch, open one pull request with the tasks by wave, and hand over to `/watch`. **ci proofs**: CIS1 (in that pull request's round, the slowest shard ends within 15 minutes of the fastest and before 40); AMT3 (`tools/call` with no `Authorization` header answers for both tools and gives 401 for `report`, on the ci host); AMT6 (the view runs as `SELECT * FROM (<view sql>) LIMIT 0` in `ci-env-analytics`).
3. Merge through `/auto-merge`. **prod proofs**: AMT1 and AMT5 (70 `company_filing_deadlines` calls in 5 minutes through the hosted connector all answer); AMT6 (the lake view shows the calls the next day); MKT3 and YT11 (the pages and images are live); the privacy-notice sentence is live; LOOK3 (`AWS_PROFILE=diya-submit-prod npm run video:embed-check`).
4. Spreadsheets: assemble from the tip of W4, gate, push `claude/lemur-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: the merge starts the four package generators; `publish-diya-gl.yml` releases diya-gl; AIP7's and AIP8's files answer at their fixed addresses; KBA11 and KBA12 (the case pages, `cases.json`, `llms.txt` and the sitemap are live).

## After the deploy

- Mako carries AMT7 (after AMT3 on prod), AIP9 (after lemur's diya-gl release) and YT22 and YT23.
- KBA1 runs beside mako, after the privacy-notice sentence is live on prod.
- OAIP1 (the operator installs AIP7's and AIP8's files), then AIP10.
- The videos: `video-capture.yml` for the scripts that record on ci, then the `video-publish` skill for every new and re-recorded video, then `node scripts/youtube-upload.js --sync-metadata` and YT10's thumbnails as dry runs, applied on the operator's yes. LOOK3's `submit-return` frames come from a new prod recording, as RCF1's did.
- YT6, YT12, YT18 and YTQ1's remainder in YouTube Studio, in a session the operator starts, a yes for each save.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. The waves after it go to mako, rebased on the new `main`.
