<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET GALILEO

## Operator assertions (verbatim)

> build build a /wave-set from the boarded tasks which are ready and include their chains of blocked tasks

> "Wave set galileo: which scope?" Largest, with RCF1 (Recommended) (operator, 2026-12-16).

> board and include 4 and 6 in galileo and for 1 update the guidance to your "batch the fix pushes" option and include in galileo but none of these three will need a pr so straight to main

## Status

approved 2026-12-16 (the operator's `/collab-loop galileo`); building wave 1.

## The goal

All the work that can run locally runs locally, in as many waves as it needs. Each repository then
pays for one ci deployment, destroyed after its proofs, and one prod deployment, whose outgoing
set is destroyed. More local waves are cheap; a second push is not.

## The set

| Repository | Rows | Count |
|---|---|---|
| submit | WAF4, ACT1, OFW1, RCF1, SUB6, ERA1 | 6 |
| spreadsheets | MAN28, DGS23, SUB6 | 3 |
| www | DEP10 | 1 |

Blocked chains: no blocked task on the board waits on a ready task, so none joins. SUB6b waits for
LDG15 (held off the board); PAY7 waits for OPAY1 (HMRC); CHL1, PORT2, DEP9 and RTM1 wait for
outside events.

Proved by the set's own deploys: OECR2 (it needs a ci set from `main` carrying PR #948, which the
submit ci deploy gives) and AL50 (it needs a prod deploy while two sets stand).

Beside (no pull request; run at any time):

| Row | Why |
|---|---|
| CWY1 | the rule and the hook are on `main`; its proof runs during the set |
| FPB1, ETA1 | the rules are on `main`; their proofs run during the set |
| AL54 | closes alarm #957 after 2026-12-17 02:20Z |
| ECR1 | a proof of what is on prod already |

Left out: the waiting rows (TEV1, AL48, DSH2, AL51, CHP1, RCP1, CPA2) wait for prod events, not
for code; the human-driven rows; the blocked rows above.

## Waves

### Submit W1 (`claude/galileo-w01`, from `origin/main`)

| Batch | Rows | Model | Files the batch owns |
|---|---|---|---|
| waf | WAF4 | Opus | `infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java` (`OversizedBodyOutsideBookWrite`), `infra/test/java/co/uk/diyaccounting/submit/stacks/EdgeStackTest.java`, `app/functions/mcp/mcpHttp.js` and its unit test |
| billing | ACT1 | Sonnet | `app/functions/mcp/mcpHmrcGrant.js`, `app/services/hmrcFraudPreventionFeedback.js`, their unit tests |
| plugin | OFW1 | Sonnet | `mcp/test/plugin.test.js` |
| results | RCF1 (Opus audit and panel design, then Sonnet page edits, on one worktree) | Opus, then Sonnet | the filing result panels under `web/public/hmrc/vat/`, `web/public/hmrc/itsa/`, `web/public/companies-house/` and the CT600 page; the simulator responses; the 9 scene scripts under `videos/`; the browser tests that assert each panel |
| sample | SUB6 (submit part), ERA1's drill change, ACT1's request context fix | Opus | `web/public/widgets/books-import.js` and its tests; `.github/workflows/restore-drill.yml`; `app/lib/httpResponseHelper.js` |

State: built, W1 and W2 on one branch, `claude/galileo-w01` (77380ab0d3); every row has landed, with its Welsh, and the filing results passed `visual-review` and `ui-ux-pro-max`. In its one gate on garnet since 2026-12-16 04:17Z, in two tasks: `gate-a-9278ebc` (Java, the connector tests, the simulator suites that the last landing cannot reach), then `gate-b-77380ab` (npm test, the browser tests, the lint gates, the Companies House and Company Tax Return suites). Then `claude/galileo-set` from the gated tree, one push, one PR. ETA, read 04:45Z: the push about 06:30Z, the merge about 08:15Z, prod about 09:15Z (70 minutes for ci, 60 for prod).

### Submit W2 (`claude/galileo-w02`, from W1's gated tip): the derived work

| Batch | Rows | Model | Files the batch owns |
|---|---|---|---|
| look | RCF1's Welsh strings (`npm run build:welsh`, `i18n/cy.toml`), `visual-review` of the result panels, `ui-ux-pro-max` on the filing journeys | Sonnet | `i18n/cy.toml`, the generated Welsh pages |

State: landed on `claude/galileo-w01`, so the set has no `claude/galileo-w02`.

### Spreadsheets W1 (`claude/galileo-w01` in `../spreadsheets.diyaccounting.co.uk`, from `origin/main`)

| Batch | Rows | Model | Files the batch owns |
|---|---|---|---|
| manuals | MAN28 | Sonnet | `app/bin/build-manuals.js`, `app/test/help-page.test.js` or a new manual test, the rebuilt `web/spreadsheets.diyaccounting.co.uk/public/guides/{bst,se,ltd,taxi,payslip}.html` |
| diyagl | DGS23 | Sonnet | `web/diya-gl.co.uk/public/` (`shell.js`, `diya-gl.css`, `products/*.js` for the Admin names, the toast), `web/browser-tests/diya-gl-*.browser.test.js` |
| sample | SUB6 (the button's link), FPB1's spreadsheets copy | Opus | `web/diya-gl.co.uk/public/submit-handoff.js` and its tests |

State: built on `claude/galileo-w01` (ebea207af): MAN28, SUB6's button and workbook marker, DGS23, and `main` at f1090e710 merged in. FPB1's copy is on `main`. husky's own run on bc8584b32 was red on 9 tests that expected a date in its stored form; they are fixed (e84064a64). In its one router gate on husky since 2026-12-16 04:50Z (`galileo-gate`, 60 to 75 minutes), with W2's look review in the same task. Then the pull request, about 06:25Z.

### Spreadsheets W2 (from W1's gated tip): the look wave

| Batch | Rows | Model | Files the batch owns |
|---|---|---|---|
| review | `visual-review` of the five manual pages and of diya-gl.co.uk at 1440, 390 and 320 | Sonnet | screenshots only; fixes go on W2 |

State: in husky's `galileo-gate` task.

### www W1 (`claude/galileo-w01` in `../www.diyaccounting.co.uk`, from `origin/main`)

| Batch | Rows | Model | Files the batch owns |
|---|---|---|---|
| deps | DEP10 | Sonnet | `package.json`, `package-lock.json` |

State: gated 5aea76c (`npm audit` 0, `npm test` 103 passed, structured data 3 passed); on prod as www PR #69, merged as 7023863, 2026-12-16.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/galileo-w<nn>`; the simulator suites
  the wave reaches, one at a time under the simulator lock: for RCF1 the VAT, Income Tax and
  Companies House filing suites and the Company Tax Return suite; `./mvnw clean verify` for WAF4.
- Spreadsheets: `npm test` (the router) on each wave branch.
- www: `npm test`, `npm run seo:structured-data-prod` (DEP10's own check).
- The set branch of each repository: the same gates again, then the push.

## The push

1. Submit: `claude/galileo-set` from W2's gated tip; one PR; `/watch`; the ci proofs; `/auto-merge`
   with `--merge`; `main`'s prod deploy; the prod proofs.
2. Spreadsheets and www: one PR each, after their gates; they follow no submit row.

ci proofs (submit): WAF4 (`prepare_vat_return` with the L3 cheese shop's full first quarter, about
33KB, answers its link through the hosted connector); ACT1 (the connector's feedback call for a test user on ci records actor `test-user` in
`v_integration_calls`); RCF1 (each result panel shows the
period and the reference on the simulator and sandbox lanes); OECR2 (approved by the operator on 2026-12-16: delete
the ci set's app image; `ci-env-live-image-missing` fires and reaches Telegram).

Prod proofs: WAF4 (the same call on prod); ACT1 (the next feedback call and the next test-mode Stripe calls
carry actor `test-user`); RCF1 (a filed result panel on prod); AL50 (each `prod-env-*` alarm change reaches
Telegram once while two sets stand); MAN28 (each live manual page links its own video); DGS23 (the
five items on https://diya-gl.co.uk); SUB6 (the button's link and a dropped sample file are refused); DEP10 (#155 reads fixed).

## After the deploy

- RCF1: record the 10 changed videos again, each on the lane its script names (the board's RCF1
  lists them; the three on ci before the ci set is destroyed), cut the guide screenshots from them
  (`npm run video:walkthrough`), `visual-review` those frames, and republish the videos in place of
  the old ids (the operator's yes of 2026-12-15 covers nine uploads, of 2026-12-16 the tenth).
- OECR2 last on the ci set, because the set has no app image after it. Then destroy the ci sets.

## When the set branch fails

Push a prefix: the last gated wave whose rows need nothing from the waves after it. Submit W1 alone
can go without W2 only if RCF1 is left out of it, because RCF1's Welsh strings are in W2. The rest
starts the next set, rebased on the new `main`.
