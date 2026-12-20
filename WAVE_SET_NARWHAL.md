<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `narwhal`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. Narwhal is the fourth of five sets: `WAVE_SET_PULSAR.md`, `WAVE_SET_LEMUR.md`, `WAVE_SET_MAKO.md`, narwhal, `WAVE_SET_OLIVE.md`. The operator's assertions and answers that define all four are in `WAVE_SET_LEMUR.md`.

## Status

defined 2026-12-19. Starts in a repository when mako is on that repository's `main`.

## The goal

All the work that can be done locally, then one ci deployment and one prod deployment for each repository, in about 18 hours from the start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Narwhal carries the middle DIYA-GL usability waves, submit's dead code and licence check, and the licence work of the small repositories.

## The set

- **spreadsheets: 9 tasks.** `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU7, DGU10, DGU11, DGU12, DGU13, DGU14, DGU15, DGU16, DGU17.
- **submit: 2 tasks.** `PLAN_OPS_TECH_DEBT.md`: TD50. `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`: LIC2 (submit, over today's tree).
- **root, www, ledger, diy-accounting-archive, homebrew-diya-gl: 2 tasks each.** LIC1's fixes, then LIC2. `diya-submit-plugin` is written from submit's `plugins/diya-submit/`, so its fixes ride submit.

## Waves

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU7, DGU10, DGU12, DGU14, DGU15 | Sonnet | `shell.js`, `diya-gl.css`, `public/headlines.js`, `public/data.js`, `public/products/*.js`, `app/lib/diya-gl-new-book.js`, `scripts/example-books.json`, `app/products/bst.js`, `app/products/taxi.js`, `app/products/ltd/checks/admin-filing.js` |

DGU15's opening balance sheet names lemur's `setOpeningBalances` (AIP4). State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU11, DGU13 | Opus | `shell.js`, `public/products/ltd-ledger.js`, `public/products/*-forms.js`, the headers of the five pages, `public/cloud.js`, `diya-gl.css` |

State: pending.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU16, DGU17 | Sonnet | `public/cloud.js`, `public/cloud-config.js` and its generator, `shell.js`, `public/submit-handoff.js`, `public/products/ltd-forms.js` |

State: pending.

**W4 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the screenshots of diya-gl.co.uk after DGU7 and DGU10 to DGU17 at 1440, 390 and 320 wide in both schemes, and `visual-review` | Sonnet | screenshots only |

State: pending.

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| dead-code | TD50 (two agents: the check and half the exports, then the other half) | Sonnet | `package.json` (the `dead-code` script), the baseline file, `scripts/batch-check.sh`, the files with unused exports and their callers |

State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| licence-check | LIC2 (submit, today's tree) | Sonnet | `LICENSE`, `LICENSING.md`, `NOTICE`, `TRADEMARKS.md`, the licence fields of `package.json`, `mcp/package.json` and `pom.xml`, the SPDX headers, `app/unit-tests/licenceHeaders.test.js` |

State: pending.

### root, www, ledger, diy-accounting-archive, homebrew-diya-gl

**W1** in each: batch `licence`, LIC1's fixes then LIC2, Sonnet. One agent may take all five repositories, one commit per task in each. State: pending.

## Gates

- Spreadsheets wave branches: `npm test` through the router and the browser tests that each task names (`diya-gl-layouts`, `diya-gl-display`, `diya-gl-view-headings`, `diya-gl-shell`, `diya-gl-cloud`, `diya-gl-submit-handoff`, `diya-gl-filing-link`, `diya-gl-warnings`, `diya-gl-headlines`), each with axe-core.
- Submit wave branches: `scripts/batch-check.sh claude/narwhal-w<nn>`; W1 also `npm test`, `cd mcp && npm test` and `npm run dead-code` at 0.
- The other repositories: each one's own test command and `scripts/validate-workflows.sh` where it has one.
- The set branches: the same, once, on `claude/narwhal-set`; submit's also runs every simulator suite.

## The push

1. Submit: assemble `claude/narwhal-set` from the tip of W2, gate, push, one pull request, `/watch`, `/auto-merge`. **ci proof**: the round is green with `npm run dead-code` in `batch-check.sh`. **prod proof**: the deploy is green.
2. Spreadsheets: assemble from the tip of W4, gate, push `claude/narwhal-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: the DGU browser tests pass on the deployed diya-gl.co.uk; DGU16's sign-in addresses go to each provider's own page.
3. root, www, ledger, diy-accounting-archive, homebrew-diya-gl: one pull request each, `/watch`, `/auto-merge`. Proof: each one's workflows are green on `main`.

## After the deploy

- LIC2 on submit again when BNI1b and IXL2 land.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. The waves after it go to olive, rebased on the new `main`.
