<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET FENNEL

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

> This split is obviously total shit because submit stands idle in the first step and spreadsheets is idle in the second. propose time efficient splits of dune

> Now show this as a reduced WAVE_SET_DUNE.md plus 2 new wave sets

## Status

defined 2026-12-12 (set 3 of 3, after equinox); no row carries a `Wave set` label yet.

## The goal

Do the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. Both repositories build in every set, so neither stands idle; the gates take turns on the laptop.

The three sets, in order: dune (`WAVE_SET_DUNE.md`), then equinox (`WAVE_SET_EQUINOX.md`), then fennel (`WAVE_SET_FENNEL.md`). About 60 hours in all, against 52 as one set: each set adds a ci and a prod deploy per repository.

## The set

| Repository | Rows |
|---|---|
| spreadsheets | DGS14, DGS22, DGS6, DGS4, DGS19, DON6c, DGS7 |
| submit | VXL1 to VXL6, AA17, AA33, LOOK2 |

Starts when equinox is on prod: DGS6 needs DGS2 and DGS8, DON6c follows DON6b, and the recordings show the donate and download pages equinox puts live.

## Waves

### Spreadsheets

**W1**: site (Sonnet): DGS14, DGS22, DGS6 — `shell.js`, `edits.js`, `index.html`, `diya-gl.css`. State: pending.

**W2**: book (Sonnet): DGS4, DGS19, DON6c — `cloud.js`, `save.js`, `shell.js`'s Book tab, `submit-handoff.js`, the upsell lines. State: pending.

**Look wave**: DGS7 over every view at 1440, 390 and 320, light and dark.

### Submit

**W1**: video-host (Sonnet): VXL1's host change — `scripts/collabora-sheet-host.js`, `scripts/lib/video/collabora.js`. State: pending.

**Look wave**: the recordings VXL1 to VXL6 on the local lane; AA17, AA33 and LOOK2's frames with one builder; `visual-review`; uploads unlisted by the `video-publish` skill.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/fennel-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock. The last wave's gate is the set gate.
- Each set branch: `scripts/batch-check.sh claude/fennel-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: gate, push, one pull request, `/watch`, ci proofs (DGS4, DGS6, DGS14, DGS19, DGS22, DGS7's look pass on `ci.diya-gl.co.uk`), `/auto-merge --merge`, prod proofs.
2. Submit: gate, push, one pull request, `/watch`, ci proofs (`npm run video:embed-check`), `/auto-merge --merge`, prod proofs; then the videos' public flips.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves join the next set, rebased on the new `main`.

## Run time

| Part | Spreadsheets | Submit |
|---|---|---|
| W1 | 3.5 | 1.5 |
| W1 gate | 1.5 | — |
| W2, look wave | 3.5 + 2 | 8 |
| Set gate | 2 | 4.5 |
| ci, then prod | 2.5 + 2 | 2.5 + 2 |
| Hours | 17 | 18.5 |
