<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `mako`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. Mako is the second of four sets: `WAVE_SET_LEMUR.md`, mako, `WAVE_SET_NARWHAL.md`, `WAVE_SET_OLIVE.md`. The operator's assertions and answers that define all four are in `WAVE_SET_LEMUR.md`.

## Status

defined 2026-12-19. Starts in a repository when lemur is on that repository's `main`.

## The goal

All the work that can be done locally, then one ci deployment and one prod deployment for each repository, in about 18 hours from the start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Mako finishes the growth tasks that lemur makes possible, then takes the ops tasks and the first DIYA-GL usability waves.

## The set

- **submit: 13 tasks.** Board: DSH3, AL196, RPP2, LIC1 (submit's fixes). `PLAN_GROWTH_YOUTUBE.md`: YT22, YT23. `PLAN_GROWTH_KNOWLEDGE_BASE.md`: AIP9. `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`: AMT7. `PLAN_OPS_SECURITY.md`: SEC13, SEC15. `PLAN_OPS_TECH_DEBT.md`: TD45 (submit's clusters). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU18. The look wave.
- **spreadsheets: 11 tasks.** Board: DGC1, OWB1 (the writer's part), LIC1 (spreadsheets' fixes). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU1, DGU3, DGU4, DGU5, DGU6, DGU8, DGU9, DGU21. `PLAN_OPS_TECH_DEBT.md`: TD45 (spreadsheets' clusters).
- **root: 1 task.** TD45 (the `test` cluster).
- **Beside the set:** OWB1's private parts (`findings.py`, `tools/books/lib/open-year.mjs`, the DIYA book's directors and prior year); KBA1 (after lemur's privacy-notice sentence is live on prod).

## Waves

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| course | YT22 | Opus | the new course `videos/*.json`, the course playlists in `infra/google/gcp/youtube.toml` |
| from-scratch | YT23 | Opus | the new "How to" `videos/*.json` |
| dash | DSH3 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js`, `web/public/operator/dashboard.charts.js`, `web/browser-tests/operatorDashboard.browser.test.js`, the snapshot test |
| image-check | AL196 | Opus | `app/functions/infra/liveImageCheck.js`, `ObservabilityStack.java`, their tests |
| books-lapse | RPP2 | Sonnet | `app/functions/diyaGl/diyaGlBundleLapse.js`, `app/services/diyaGlLapse.js`, `app/functions/billing/billingWebhookPost.js`, `BillingWebhookStack.java`, their tests |
| codeql | SEC13 | Sonnet | `.github/workflows/codeql.yml` |
| erasure | SEC15 | Sonnet | `scripts/delete-user-data.js`, `.github/workflows/restore-drill.yml`, their unit tests |
| workflows | TD45 | Sonnet | the workflow files of each failing cluster in submit, spreadsheets and root |

A TD45 fix in `codeql.yml` or `restore-drill.yml` rides the batch that owns the file, as its own commit. TD45 does not repeat CIS1. SEC13's triage of CodeQL's first result runs on the pull request's CodeQL check, and its fixes ride the round's one fix push. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| handoff | DGU18 | Sonnet | `web/public/widgets/books-import.js`, `web/public/lib/auth-url-builder.js`, the hand-off parts of the filing pages under `web/public/hmrc/` and `web/public/companies-house/`, `i18n/cy.toml` |
| pin | AIP9 | Sonnet | `package.json` (the diya-gl pin), `mcp/package.json`, `web/public/mcp.html`, the reader tests of the form and the connector |
| listings | AMT7 | Sonnet | `mcp/server.json`, the listing sources |
| licence | LIC1 (submit's fixes) | Sonnet | `NOTICE`, `LICENSING.md`, the assets that LIC1's report replaces, `plugins/diya-submit/` |

AIP9 needs lemur's diya-gl release on npm, and AMT7 needs AMT3 on prod. The handoff batch takes the Welsh strings of the wave (`mcp.html`'s count included). Check the files that LIC1's report names against the handoff batch before dispatch; a shared page moves its fix to narwhal. State: pending.

**W3 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the recordings of YT22 and YT23 on the simulator lane, their guide entries and frames, the guide and site screenshots, `visual-review` (DSH3's chart, DGU18's arrivals, the new frames) and `ui-ux-pro-max` | Sonnet | `web/public/videos/**`, `web/public/videos/publish.json`, `web/public/guide.page.js`, `web/public/guide.html` |

State: pending.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU1, DGU4 | Sonnet | `web/diya-gl.co.uk/public/shell.js`, `public/autosave.js`, `public/index.html`, `public/company-book.js`, the `newBook` and `emptyState` parts of `public/products/*.js` |
| templates | DGC1 | Sonnet | `app/lib/app-resources.js` and its test |
| export | OWB1 (the writer's part) | Opus | `app/lib/diya-gl-loader.js` when the writer is the cause |
| workflows | TD45 (spreadsheets' clusters) | Sonnet | the workflow files of each failing cluster |

State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU5, DGU9 | Sonnet | `shell.js`, `diya-gl.css` |
| checks | DGU3 | Opus | `app/lib/book-checks.js`, `public/products/ltd-ledger.js`, `public/products/se.js`, the two settlement-helper tests |
| licence | LIC1 (spreadsheets' fixes) | Sonnet | the files that LIC1's report names, never `calc-chain.js` or `diya-gl-loader.js` |

State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU6, DGU8 | Opus | `shell.js`, `public/edits.js`, `public/data.js`, the new `public/paste-lines.js` |
| cash | DGU21 | Opus | `app/lib/book-checks/se.js`, `app/lib/diya-gl-new-book.js`, `app/lib/calculators/se.js`, `app/lib/calculators/se-derivations.js`, `app/lib/calculators/bst.js`, `app/templates/se/`, `app/templates/bst/` |

State: pending.

**W4 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the screenshots of diya-gl.co.uk after DGU1, DGU3 to DGU6, DGU8, DGU9 and DGU21 at 1440, 390 and 320 wide in both schemes, and `visual-review` | Sonnet | screenshots only |

State: pending.

### root

**W1**: batch `workflows`, TD45 (the `test` cluster), Sonnet, the same agent as submit's. State: pending.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/mako-w<nn>`, then the simulator suites that the wave reaches, one at a time under `/tmp/submit-simulator.lock`. W1: `./mvnw clean verify` (AL196, RPP2). W2: every VAT, Companies House and Income Tax filing suite (DGU18 changes each hand-off), and `cd mcp && npm test` (AIP9).
- Each spreadsheets wave branch: `npm test` through the router, the browser tests that each task names, the reconciliation of the Self Employed and Basic Sole Trader packages (DGU21), and `excel.sh --sweep` for DGU21.
- The set branches: the same, once, on `claude/mako-set`. Submit's also runs every simulator suite, then the VAT, Companies House and Income Tax proxy suites inside one SSO window.

## The push

1. Submit: assemble `claude/mako-set` from the tip of W3, run the generators that the waves touched, gate it, push it, one pull request, `/watch`. **ci proofs**: SEC13 (`codeql.yml` on the branch is green for the three languages, each alert fixed or dismissed with its reason); SEC15 (a `restore-drill.yml` dispatch's summary is true for each table); RPP2 (a `resident-pro-test-pass` on an account with a `sandbox` book makes its tags `resident`, and its removal makes them `sandbox`); TD45 (each cluster's workflow is green in the round); DGU18 (a signed-out arrival with figures shows them above the sign-in on the ci host).
2. Merge through `/auto-merge`. **prod proofs**: DSH3 (the dashboard opens "Conversion to paid" on Contribution and "14 days, by day"); AL196 (`LiveImageCheckThrottled` 0 in the deploy's hour); AIP9 (`mcp.html` names the tool count of the package).
3. Spreadsheets: assemble from the tip of W4, gate, push `claude/mako-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: the merge starts the four package generators, and `generate-se.yml` and `generate-bst.yml` for DGU21; `publish-diya-gl.yml` releases diya-gl; DGC1 (a run with a cached old template takes the new one); the DGU browser tests pass on the deployed diya-gl.co.uk.
4. root: one pull request; proof: its `test` workflow is green on `main`.

## After the deploy

- OWB1's proof: move the `tools/books` pin to mako's diya-gl release, export again, and read `FIXED` for every finding with `diff.py` empty.
- The videos of YT22 and YT23: the `video-publish` skill, then the metadata sync as a dry run, applied on the operator's yes.
- AMT7's sweep of the listings, a week after the listing change.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. The waves after it go to narwhal, rebased on the new `main`.
