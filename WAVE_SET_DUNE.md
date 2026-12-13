<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET DUNE

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

> This split is obviously total shit because submit stands idle in the first step and spreadsheets is idle in the second. propose time efficient splits of dune

> Now show this as a reduced WAVE_SET_DUNE.md plus 2 new wave sets

## Status

approved 2026-12-13 (the operator's `/collab-loop dune`); building wave 1 and wave 2 on the cloud workers; integrating on pebble and pinnacle.

## The goal

Do the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. Both repositories build in every set, so neither stands idle; the gates take turns on the laptop.

The three sets: dune (`WAVE_SET_DUNE.md`), then equinox (`WAVE_SET_EQUINOX.md`), then fennel (`WAVE_SET_FENNEL.md`). About 60 hours in all, against 52 as one set: each set adds a ci and a prod deploy per repository.

## The set

| Repository | Rows |
|---|---|
| spreadsheets | 22: GLP4, GLP5, GLP7, GLP9, GLP10, DGS1, DGS5, DGS8, DGS9, DGS10, DGS11, DGS12, DGS15, DGS16, DGS17, DGS18, DGS20, DGS21, OAH1, DEP8, AA20; CPA2's read role |
| submit | 15: AL48, RTM1, DSF4, COST7f, CPR1, DSH1, DSH2, CPA1, CPA2, SUB1, SUB2, SUB3, RG19, ECR1, ECR2 |
| diy-accounting-archive | 1: DEP9 |

- **Beside** (no pull request): CT36; MAN1 to MAN5 (MAN1 and MAN2 on the laptop, for the Drive mirror), then MAN6 (a docs commit); OWB1; ERA1 (approved 2026-12-09). The operator's own: CHL2, RG22.
- **After the deploy**: CT37 on this set's release commit.
- **Out**: OCT7, CT25, CT26 (they wait on SDST); the rest of `PLAN_DIYA_LEDGER_PRODUCT.md` by the operator's word.

## Waves

### Spreadsheets

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| eng-ltd | DGS9, DGS8 | Opus, Sonnet | `app/lib/calculators/ltd.js` |
| eng-pkg | DGS11 | Opus | `app/lib/xlsx-exporter.js` |
| eng-deadlines | GLP4 | Opus | the deadline module; the v4 schemas and `diya-gl-docs.md` (GLP7's and GLP9's schema lines ride here as their own commits) |
| eng-new | GLP7, GLP9 | Sonnet | the sample-book and payroll-import modules, the provider presets |
| eng-checks | DGS10, DGS12 | Haiku, Sonnet | `app/lib/book-checks.js`, `app/products/ltd/checks/` |
| oah | OAH1 | Sonnet | the filled-workbook writer (joins eng-pkg if it is `xlsx-exporter.js`) |
| theme | DGS1 | Sonnet | `theme.js`, the five page heads, `shell.js` |
| site-small | DGS15, DGS16, DGS18 | Haiku, Sonnet, Sonnet | `products/ltd-ledger.js`, `ltd-forms.js`, `se-forms.js`, `taxi-takings.js`, `app/lib/book-checks/taxi.js` |
| cdk | DGS21, CPA2's read role | Sonnet | `cdk-spreadsheets` stacks |
| deps | DEP8, GLP10 | Sonnet | `package.json`, `package-lock.json`, `scripts/build-diya-gl-bundle.mjs`'s engine step |
| kb | AA20 | Sonnet | its article and ref-additions file |

State (2026-12-13 04:45Z): integrating on pinnacle (`claude/pinnacle-int` in spreadsheets-cloud-pinnacle; each row is pushed there as `claude/dune-<row>`). Done and merged or queued: DGS18, GLP7, OAH1, DGS21, DEP8, AA20, GLP4, DGS1, DGS11, CPA2's read role, DGS20, GLP9, DGS15, DGS16, GLP10, and the review fixes of DGS18, OAH1, DGS21 and GLP7. Building: apex DGS9 then DGS8; fusion DGS10, DGS12, GLP5, DGS17 (one router run on DGS17); iota DGS5; nadir the AA20 fix. The router runs on pinnacle's newest head when its queue is empty; then the coordinator signs the merges onto `claude/dune-w01`.

**W2**: checks2 (Sonnet): GLP5, DGS17 — `book-checks.js`, the v4 schema, `app/bin/extract-scenarios.js` and the examples; tb (Sonnet): DGS5 — `shell.js`'s trial balance; spec (Sonnet): DGS20 — `app/bin/build-diya-gl-spec.js`, `spec.html`. State: pending.

**Look wave**: `visual-review` of the theme, the trial balance and the fixed views.

### Submit

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| ops | AL48, RTM1, DSF4 | Sonnet | the async HMRC workers, `OpsStack.java`, `lifecycle.toml`, `ApiStack.java`, `activityTelegramForwarder.js` |
| dash | DSH1, DSH2 | Sonnet | `operatorSnapshotPublish.js`, `dataSection.js`, `dashboard.charts.js`, `integrationCalls.js`, the lake column |
| api | SUB1 | Sonnet | the public Companies House routes and their CORS |
| hosts | SUB2 | Sonnet | `booksAllowedOrigins` in `SubmitApplication.java`, `buildBooksUrls` in `IdentityStack.java`, `infra/google/gcp/oauth.toml`, `api-keys.toml` |
| lake | COST7f | Sonnet | from `claude/crystal-cost7f` |
| static | CPR1 | Sonnet | `compare/vendors.toml`, the compared pages |
| mcp | SUB3, RG19 | Sonnet, Opus | `hosted-write-tools.js`, `hosted-tools.js`, RG19's SES and MX infra |
| ecr | ECR1 | Opus | `EcrStack.java`, `EcrStackTest.java`, the image push steps of `deploy-build.yml`, `scripts/deploy-app.js`, `baseImageTag` in `SubmitEnvironment.java`, the live tag in `delete-deployment-stacks.sh` and `selfDestruct.js` |

State (2026-12-13 04:45Z): integrating on pebble (`claude/pebble-int` in submit-cloud-pebble; each row is pushed there as `claude/dune-<row>`). Done and merged: all twelve W1 rows (AL48, RTM1, DSF4, DSH1, DSH2, SUB1, SUB2, COST7f, CPR1, SUB3, RG19, ECR1) and W2's ECR2 and CPA1, with every W1 review fix. Building: epoch CPA2; bugle the ECR2 review fix; maple reviews CPA1. The rolling gate runs on pebble's newest head when its queue is empty; then the coordinator signs the merges onto `claude/dune-w01` (one branch carries W1 and W2: the integrator merged W2 rows on top).

**W2**: dash2 (Sonnet): CPA1, CPA2 — the same dashboard files, the downloads pull Lambda and its view; ecr2 (Sonnet): ECR2 — the live image check and its alarm in `OpsStack.java` (after ops's W1 edits and ECR1's live tag). State: pending.

### Archive

DEP9, its own pull request, beside the submit push.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/dune-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock. The last wave's gate is the set gate.
- Each set branch: `scripts/batch-check.sh claude/dune-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: gate `claude/dune-set`, push, one pull request, `/watch`, ci proofs (the DGS rows on `ci.diya-gl.co.uk`, OAH1, the GLP unit proofs), `/auto-merge --merge`, prod proofs, then the diya-gl publish.
2. Submit: gate `claude/dune-set`, push, one pull request, `/watch`, ci proofs (AL48, DSF4, RTM1, DSH1, DSH2, CPA1, CPA2, SUB1, SUB3, RG19, ECR1's rules on the ci repositories, ECR2's deleted-digest alarm), `/auto-merge --merge`, prod proofs (ECR1's rules and live tag on the prod repositories).
3. Archive: DEP9's pull request.

## After the deploy

CT37 on the release commit; RTM1's and DSF4's proofs on the next prod teardown; AL48's on the next HMRC 5xx.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves join the next set, rebased on the new `main`.

## Run time

| Part | Spreadsheets | Submit |
|---|---|---|
| W1 | 4 | 4.5 |
| W1 gate | 1.5 | 2.5 |
| W2 | 2 | 4 |
| Look wave, set gate | 1.5 + 2 | 4.5 |
| ci, then prod | 2.5 + 2.5 (with the publish) | 2.5 + 2 |
| Hours | 17.5 | 20 |
