<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `mako`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. Mako is the third of five sets: `WAVE_SET_PULSAR.md`, `WAVE_SET_LEMUR.md`, mako, `WAVE_SET_NARWHAL.md`, `WAVE_SET_OLIVE.md`. Pulsar (2026-12-20) took DSH3, AL196, RPP2, DGC1, OWB1, DGU1 and DGU18 from mako. The operator's assertions and answers that define all four are in `WAVE_SET_LEMUR.md`.

## Status

defined 2026-12-19. Starts in a repository when lemur is on that repository's `main`.

## The goal

All the work that can be done locally, then one ci deployment and one prod deployment for each repository, in about 18 hours from the start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Mako finishes the growth tasks that lemur makes possible, then takes the ops tasks and the first DIYA-GL usability waves.

## The set

- **submit: 9 tasks.** Board: LIC1 (submit's fixes). `PLAN_GROWTH_YOUTUBE.md`: YT22, YT23. `PLAN_GROWTH_KNOWLEDGE_BASE.md`: AIP9. `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`: AMT7. `PLAN_OPS_SECURITY.md`: SEC13, SEC15. `PLAN_OPS_TECH_DEBT.md`: TD45 (submit's clusters). The look wave.
- **spreadsheets: 8 tasks.** Board: LIC1 (spreadsheets' fixes). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU3, DGU4, DGU5, DGU6, DGU8, DGU9, DGU21. `PLAN_OPS_TECH_DEBT.md`: TD45 (spreadsheets' clusters).
- **root: 1 task.** TD45 (the `test` cluster).
- **Beside the set:** KBA1 (after lemur's privacy-notice sentence is live on prod).

## Waves

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| course | YT22 | Opus | the new course `videos/*.json`, the course playlists in `infra/google/gcp/youtube.toml` |
| from-scratch | YT23 | Opus | the new "How to" `videos/*.json` |
| codeql | SEC13 | Sonnet | `.github/workflows/codeql.yml` |
| erasure | SEC15 | Sonnet | `scripts/delete-user-data.js`, `.github/workflows/restore-drill.yml`, their unit tests |
| workflows | TD45 | Sonnet | the workflow files of each failing cluster in submit, spreadsheets and root |

A TD45 fix in `codeql.yml` or `restore-drill.yml` rides the batch that owns the file, as its own commit. TD45 does not repeat CIS1. SEC13's triage of CodeQL's first result runs on the pull request's CodeQL check, and its fixes ride the round's one fix push. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| pin | AIP9 | Sonnet | `package.json` (the diya-gl pin), `mcp/package.json`, `web/public/mcp.html`, `i18n/cy.toml`, the reader tests of the form and the connector |
| listings | AMT7 | Sonnet | `mcp/server.json`, the listing sources |
| licence | LIC1 (submit's fixes) | Sonnet | `NOTICE`, `LICENSING.md`, the assets that LIC1's report replaces, `plugins/diya-submit/` |

AIP9 needs lemur's diya-gl release on npm, and AMT7 needs AMT3 on prod. The pin batch takes the Welsh strings of the wave (`mcp.html`'s count included). Check the files that LIC1's report names against the pin and listings batches before dispatch; a shared page moves its fix to narwhal. State: pending.

**W3 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the recordings of YT22 and YT23 on the simulator lane, their guide entries and frames, the guide and site screenshots, `visual-review` (the new frames) and `ui-ux-pro-max` | Sonnet | `web/public/videos/**`, `web/public/videos/publish.json`, `web/public/guide.page.js`, `web/public/guide.html` |

State: pending.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU4 | Sonnet | `web/diya-gl.co.uk/public/shell.js`, `public/autosave.js`, `public/index.html`, `public/company-book.js`, the `newBook` and `emptyState` parts of `public/products/*.js` |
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

- Each submit wave branch: `scripts/batch-check.sh claude/mako-w<nn>`, then the simulator suites that the wave reaches, one at a time under `/tmp/submit-simulator.lock`. W1: `./mvnw clean verify` (SEC15's workflow tests). W2: `cd mcp && npm test` (AIP9).
- Each spreadsheets wave branch: `npm test` through the router, the browser tests that each task names, the reconciliation of the Self Employed and Basic Sole Trader packages (DGU21), and `excel.sh --sweep` for DGU21.
- The set branches: the same, once, on `claude/mako-set`. Submit's also runs every simulator suite, then the VAT, Companies House and Income Tax proxy suites inside one SSO window.

## The push

1. Submit: assemble `claude/mako-set` from the tip of W3, run the generators that the waves touched, gate it, push it, one pull request, `/watch`. **ci proofs**: SEC13 (`codeql.yml` on the branch is green for the three languages, each alert fixed or dismissed with its reason); SEC15 (a `restore-drill.yml` dispatch's summary is true for each table); TD45 (each cluster's workflow is green in the round).
2. Merge through `/auto-merge`. **prod proofs**: AIP9 (`mcp.html` names the tool count of the package).
3. Spreadsheets: assemble from the tip of W4, gate, push `claude/mako-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: the merge starts the four package generators, and `generate-se.yml` and `generate-bst.yml` for DGU21; `publish-diya-gl.yml` releases diya-gl; the DGU browser tests pass on the deployed diya-gl.co.uk.
4. root: one pull request; proof: its `test` workflow is green on `main`.

## After the deploy

- The videos of YT22 and YT23: the `video-publish` skill, then the metadata sync as a dry run, applied on the operator's yes.
- AMT7's sweep of the listings, a week after the listing change.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. The waves after it go to narwhal, rebased on the new `main`.
