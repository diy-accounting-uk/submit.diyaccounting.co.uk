<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `olive`

This plan tracks the tasks of the set and their state. Each task's brief is its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. Olive is the last of five sets: `WAVE_SET_PULSAR.md`, `WAVE_SET_LEMUR.md`, `WAVE_SET_MAKO.md`, `WAVE_SET_NARWHAL.md`, olive. The operator's assertions and answers that define all four are in `WAVE_SET_LEMUR.md`.

## Status

defined 2026-12-19. Held: it starts only when the operator says start.

## The goal

All the work that can be done locally, then one ci deployment and one prod deployment, in about 12 hours from the start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Olive is spreadsheets only: the last DIYA-GL usability task, the licence check over the final tree, and the look pass.

## The set

- **spreadsheets: 3 tasks.** `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU22, DGU20. `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`: LIC2.

## Waves

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU22 | Opus | `shell.js`, `public/edits.js`, `public/products/*.js`, the new `public/statement-import.js`, `web/browser-tests/diya-gl-entry-forms.browser.test.js` |

DGU22 uses lemur's `setOpeningBalances` (AIP4) from the tree. State: pending.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| licence-check | LIC2 | Sonnet | the licensing files of each of the three layers in `LICENSING.md`, the SPDX headers, a header check |

State: pending.

**W3 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | DGU20: the jobs walked again at 1440 and 390 in both schemes, `visual-review` of each view, the guide and site screenshots of diya-gl.co.uk | Sonnet | screenshots only |

State: pending.

## Gates

- Each wave branch: `npm test` through the router, `diya-gl-entry-forms` and the other browser tests that DGU22 names, and the reconciliation of each package that DGU22's entries reach.
- The set branch: the same, once, on `claude/olive-set`.

## The push

Assemble `claude/olive-set` from the tip of W3, gate, push, one pull request, `/watch`, `/auto-merge`. **Proofs**: the DGU browser tests pass on the deployed diya-gl.co.uk; one opening balance, one two-line journal and one 3-line CSV statement enter on the live site.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. The waves after it start the next set, rebased on the new `main`.
