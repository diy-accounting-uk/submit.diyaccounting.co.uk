<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET DUNE

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

## Status

defined 2026-12-12; the split into smaller sets below waits for the operator's choice; no row carries a `Wave set` label yet.

## The goal

Do all the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. More local waves are cheap; a second push is expensive.

## The set

| Repository | Rows in a pull request |
|---|---|
| spreadsheets | 35: DEP8, OAH1, AA20, AA35, LNK1, DON2, DON3, DON4, DON6c, GLP4, GLP5, GLP7, GLP9, DGS1 to DGS22; and the spreadsheets parts of DON1, DON6b, SBX1 and CPA2 |
| submit | 26: AL48, RTM1, CPR1, DSH1, DSH2, CPA1, CPA2, DSF4, COST7f, RG19, SBX1, SUB1, SUB3, DON1, DON6a, DON6b, VXL1 to VXL6, AA17, AA33, LOOK2 |
| diy-accounting-archive | 1: DEP9 |

- **Beside** (no pull request): CT36; MAN1 to MAN5, then MAN6 (the design into `PLAN_MANUALS_AND_TUTOR.md`, a docs commit); OWB1 (private); COST5b (a read); ERA1 (prod drill, approved 2026-12-09). The operator's own: CHL2 (December's revised-accounts filing), RG22 (the signed book link proof).
- **After the deploy** (test 1, its input is the set live): CT37, the release record on the set's release commit.
- **Out** (test 4, a third party): OCT7, CT25, CT26 wait on SDST. The rest of `PLAN_DIYA_LEDGER_PRODUCT.md` (OLDG2, GLP8, GLP10, SUB2, SUB4 to SUB8, LDG1 to LDG15) is out by the operator's word.

## Waves

Every row's brief is its row on `NEXT.md`. A batch owns its files for its wave.

### Spreadsheets

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| eng-ltd | DGS9, DGS11, DGS8 | Opus, Opus, Sonnet | `app/lib/calculators/ltd.js`, `app/lib/xlsx-exporter.js` |
| eng-checks | DGS10, DGS12 | Haiku, Sonnet | `app/lib/book-checks.js`, `app/products/ltd/checks/` |
| eng-ledger | GLP4, GLP7, GLP9 | Opus, Sonnet, Sonnet | new deadline, sample-book and payroll-import modules; the v4 schemas; `diya-gl-docs.md` |
| oah | OAH1 | Sonnet | the filled-workbook writer (joins eng-ltd if it is `xlsx-exporter.js`) |
| site-theme | DGS1, DGS5 | Sonnet | `theme.js`, the five page heads, `shell.js` (DON1's "Donate £12" button line rides here as its own commit) |
| site-small | DGS15, DGS16, DGS18 | Haiku, Sonnet, Sonnet | `products/ltd-ledger.js`, `ltd-forms.js`, `se-forms.js`, `taxi-takings.js`, `app/lib/book-checks/taxi.js` |
| cdk | DGS21, CPA2's read role | Sonnet | `cdk-spreadsheets` stacks |
| donate | DON1, DON2, DON4 | Sonnet | `scripts/stripe-spreadsheets-setup.js`, `donate-links.toml`, `scripts/build-donate-page.mjs`, `donate.template.html`, `spreadsheets.css` |
| deps | DEP8 | Sonnet | `package.json`, `package-lock.json` |
| kb | AA20 | Sonnet | its article and ref-additions file |

State: pending.

**W2**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| site-tabs | DGS2 | Opus | `shell.js` and the views (~20 files) |
| eng-checks2 | GLP5, DGS17 | Sonnet | `book-checks.js`, the v4 schema; `app/bin/extract-scenarios.js` and the examples |
| spec | DGS20 | Sonnet | `app/bin/build-diya-gl-spec.js`, `spec.html` |
| download | DON3, LNK1, SBX1's spreadsheets text, DON6b's spreadsheets part | Sonnet | `download-page.js`, `download.html`, `donate-page.js`, `generate-package.js`, the two articles |

State: pending.

**W3**: site-start (Sonnet chain): DGS3, AA35, DGS13, DGS14, DGS22, DGS6 — `shell.js`, `index.html`, `edits.js`, `products/ltd.js`'s new book form, `diya-gl.css`. State: pending.

**W4**: site-book (Sonnet): DGS4, DGS19, DON6c — `cloud.js`, `save.js`, `shell.js`'s Book tab, `submit-handoff.js`, the upsell lines. State: pending.

**W5, the look wave**: DGS7; `visual-review` of the donate page, the download page and the generate box; the knowledge-base articles. State: pending.

### Submit

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| storage | SBX1 (a two-agent chain) | Opus | `app/services/diyaGlEntitlement.js`, `diyaGlPut.js`, `billingWebhookPost.js`, `mcp/lib/hosted-*.js`, `book-read-tools.js`, `privacy.html`, `mcp.html`, the plugin skills |
| dash | DSH1, DSH2, CPA1 | Sonnet | `operatorSnapshotPublish.js`, `dataSection.js`, `dashboard.charts.js`, `integrationCalls.js`, the lake column |
| ops | AL48, RTM1, DSF4 | Sonnet | the async HMRC workers, `OpsStack.java`, `lifecycle.toml`, `ApiStack.java`, `activityTelegramForwarder.js` |
| api | SUB1 | Sonnet | the public Companies House routes and their CORS |
| lake | COST7f | Sonnet | from `claude/crystal-cost7f` |
| billing | DON1, DON6a | Sonnet, Opus | `infra/stripe/stripe.toml`, `donationFilters.js`, `submit.catalogue.toml`, `bundleManagement.js`, the account settings API |
| static | CPR1 | Sonnet | `compare/vendors.toml`, the compared pages |
| video-host | VXL1's host change | Sonnet | `scripts/collabora-sheet-host.js`, `scripts/lib/video/collabora.js` |

State: pending.

**W2**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| mcp | SUB3, RG19 | Sonnet, Opus | `hosted-write-tools.js`, `hosted-tools.js`, RG19's SES and MX infra |
| dash2 | CPA2 | Sonnet | the downloads pull Lambda, its view, the chart's new modes |
| pro-downloads | DON6b | Opus | `spreadsheets/download.html`, `EdgeStack.java`'s CSP, `server.js`, the catalogue's prod flip |

State: pending.

**W3, the look wave**: VXL1's recording, then VXL2 to VXL6; AA17, AA33, LOOK2 (one builder, one session); the guide screenshots for SBX1 and DON6b; `visual-review`, `ui-ux-pro-max`; `npm run build:welsh`. State: pending.

**Pin step** (after spreadsheets' diya-gl release): the `@diy-accounting-uk/diya-gl` pin to the release; `npm run bundle:books`, `npm run build:mcp-help-index`, `npm run build:rates-page` (the HIX1 and GAP17b lesson).

### Archive

DEP9 alone, its own pull request, at any time.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/dune-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock.
- Each set branch: `scripts/batch-check.sh claude/dune-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: assemble `claude/dune-set`, gate, run DON1's live Stripe setup (approved), push, one pull request, `/watch`, the ci proofs (DGS rows on `ci.diya-gl.co.uk`, DON1 to DON4, LNK1, DON6c), `/auto-merge --merge`, the prod proofs, the diya-gl publish.
2. Submit: the pin step on its set branch, gate, push, one pull request, `/watch`, the ci proofs (SBX1, DON6a, DON6b, SUB1, SUB3, DSH1, DSH2, CPA1, CPA2, AL48, DSF4, RTM1), `/auto-merge --merge`, the prod proofs (each row's own Proof line).
3. Archive: DEP9's pull request.

## After the deploy

CT37 on the release commit; the public flips of the videos (AA17, AA33, VXL1 to VXL6) after their check; RTM1's and DSF4's proofs on the next prod teardown.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves start the next set, rebased on the new `main`.

## Run time

Estimates from the last sets (crystal, cascade, cinder): a Sonnet row of 3 to 6 files takes about 1 hour, an Opus row of 10 to 30 files 3 to 5 hours, `batch-check.sh` about 1.5 hours, all simulator suites about 2 hours, the proxy suites 1 hour, a ci deploy and its proofs about 2.5 hours, a prod deploy and its proofs about 2 hours. The laptop runs one gate at a time.

| Part | Hours |
|---|---|
| Spreadsheets W1 to W5, with gates | 26 (W3's chain of six rows on `shell.js` alone is 7) |
| Spreadsheets set gate, push, ci, prod, publish | 8 |
| Submit W1 to W3, with gates (built while spreadsheets runs; gates queue behind spreadsheets') | 20, of which about 8 add to the critical path |
| Submit pin, set gate, push, ci, prod | 10 |
| **Dune as one set, start to the last prod proof** | **about 52** |

## Proposed split: three sets of about 18 hours

Dune's 62 rows take about 52 hours as one set. Cut into three, each set still ends with its own ci and prod deploys, so each carries about 4 to 5 hours of push, deploy and proof on top of its build; the three together take about 60 hours.

| Set | Rows | Repositories | Hours, start to the last prod proof |
|---|---|---|---|
| A: engine, diya-gl fixes, donate and download pages | GLP4, GLP5, GLP7, GLP9; DGS1, DGS5, DGS8 to DGS12, DGS15, DGS16, DGS18, DGS20, DGS21; OAH1, DEP8, AA20; DON1, DON2, DON3, DON4, LNK1; the spreadsheets parts of SBX1, DON6b and CPA2; the diya-gl release | spreadsheets | about 19 |
| B: Submit ops, dashboards, storage and Pro downloads | AL48, RTM1, DSF4, COST7f, CPR1, DSH1, DSH2, CPA1, CPA2, SUB1, SUB3, RG19, SBX1, DON1's submit part, DON6a, DON6b; set A's engine pin; DEP9 | submit, archive | about 21 |
| C: diya-gl redesign and the videos | DGS2, DGS3, AA35, DGS13, DGS14, DGS22, DGS6, DGS4, DGS19, DGS17, DGS7, DON6c; VXL1 to VXL6, AA17, AA33, LOOK2 | spreadsheets, submit | about 20 (the spreadsheets chain on `shell.js` and the recordings run side by side) |

Order: A first, because B pins A's diya-gl release and C's redesign follows DGS1. B and C start building while A's gates and deploys run, in different files; their gates queue behind A's. C's recordings run after A is on prod, so they show the new donate and download pages. The beside rows run during A. CT37 follows B's release commit.
