<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `kestrel`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the held plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built.

## Operator assertions (verbatim, 2026-12-19)

> trawl all the tasks on the board and in these plans for quick wins that are low risk, machine only, ready and prefer the ones that unblock other tasks [the 13 plans] but don't board them, just refine in the plans

> put those quick wins in a /wave-set

> "Leave them out" (AMT1 and AMT2)

> "An eighth entry" (BMN2: Help is an eighth entry of the spreadsheets site's menu)

The operator's words take tasks from held plans into this set, so the `wave-set` rule "never take a task from a plan" gives way here. Those tasks stay in their plans and do not go on `NEXT.md`: each carries its `**Wave set**` label in its plan.

## Status

approved 2026-12-19 (/collab-loop kestrel). Submit: PR #973 merged 14:40Z (a92cc744eb); TD49, SEC16 and TD46 proved; CIS1's proof failed, and its remainder is on `NEXT.md`. Spreadsheets: PR #257 merged (474ae362d); its generators and the deploy 50522621573 passed; the pinned SE example merged as PR #258 (a61c09ce). homebrew: PR #4 merged (ff2b46179), proof green (update-formula.yml 50497960299). Beside: VSP1 (PR #974) and the VAT form notice (PR #975) merged; TD47, TD48, IXL1, LIC3 and LKD1 done. SEC14 proved: the secret scan of 2026-12-19 lists none of the 9 accepted matches. Left: BMN11 part 8 on submit PR #976; DEP11's proof (the next spreadsheets nightly `update` green).

## The goal

Do all the work that can be done locally, in as many waves as it needs. Then pay for one ci deployment, destroyed after its proofs, and one prod deployment, which destroys the outgoing prod set, for each repository. More waves cost nothing. A second push costs a ci set.

## The set

- **submit: 9 tasks.** Board: CIS1, MKT2. `PLAN_OPS_TECH_DEBT.md`: TD46, TD49. `PLAN_OPS_SECURITY.md`: SEC14, SEC16. `PLAN_GROWTH_YOUTUBE.md`: LOOK2, AA17, AA33.
- **spreadsheets: 6 tasks.** Board: DGS25, BMN11. `PLAN_OPS_DEPS.md`: DEP11. `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU2. `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md`: LKS1, BMN2.
- **homebrew-diya-gl: 1 task.** `PLAN_OPS_TECH_DEBT.md`: TD43.
- **Beside the set (no pull request):** LIC3 (board; a report in the private repository), IXL1 (`PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`; the proposal is Markdown on submit's `main`), LKD1 (`PLAN_GROWTH_BORROWED_AUDIENCES.md`; a private draft), TD47 and TD48 (`PLAN_OPS_TECH_DEBT.md`; private images, and two submit plans cut on `main`), and SEC14's one private `.gitleaksignore` line.

What each one unblocks: DEP11 the nightly dependency updates of spreadsheets; DGU2 AIP5; LKS1 BMN3; BMN2 BMN14, BMN16 and BMN8; BMN11 BMN15 and LIC1's spreadsheets fixes; MKT2 the local full suite of every later submit set; LIC3 OLIC3 and then LIC4; IXL1 OIXL1 and then IXL2; LKD1 OLKD1; TD43 finding SO-2.

Left out, with the reason:

| Task | Reason |
|---|---|
| AMT1, AMT2 | the operator's answer, 2026-12-19 |
| AL196 | an Opus design before code; not a quick win |
| RPP2 | changes the retention of customers' books; not low risk |
| OWB1, LIC1 | causes still to find (OWB1); a large review (LIC1) |
| RCP1, AL48, CHP1, DSH2, CPA2, AL51 | each waits for a customer event on prod (test 4) |
| SEC13, SEC15 | an unknown count of CodeQL findings to triage; the erasure script's logic |
| BMN14, BMN16, BMN15, AIP5, BMN3 | they follow a task of this set; the next set |
| TD44, OPAY2, CHL2, the O-tasks | a person's step |

## Waves

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| ci | CIS1, TD46 | Haiku | `.github/workflows/test-unit.yml`; `.github/workflows/restore-drill.yml`, `app/unit-tests/restoreDrillWorkflow.test.js` |
| scan | SEC14 | Haiku | `.gitleaksignore`, `scripts/sso-check.sh` (`REPORT_CAPABILITIES.md` comes from the assembly's `capabilities:generate`) |
| exposure | SEC16 | Sonnet | `scripts/exposure-check.mjs`, `scripts/content-scan.mjs`, `app/unit-tests/scripts/exposureMatcher.test.js`, `app/unit-tests/scripts/contentScan.test.js` |
| size | TD49 | Sonnet | `scripts/check-file-sizes.mjs`, `.file-size-baseline.json`, `scripts/batch-check.sh`, `.github/workflows/test.yml`, its unit test |
| marketing | MKT2 | Sonnet | `web/marketing/brand/tokens.css` and the generated `diya-gl-*` social images |

State: building 2026-12-19, branch `claude/kestrel-w01` from 605c09e88c. ci: worker bugle (CIS1, then TD46). exposure: worker cyclone (SEC16). size: worker dusk (TD49). scan: local agent, worktree `.claude/worktrees/kestrel-scan` (SEC14). marketing: local agent, worktree `.claude/worktrees/kestrel-marketing` (MKT2). Landed on `claude/kestrel-w01`: SEC14 daf59e1269, MKT2 8aed0f6ee2, CIS1 714210618c, TD46 1f5f4c4f6c and 187ce5389c (restore-drill.sh's own `date -d`; 13 of 13 pass on macOS). TD49 6b1b48564a, SEC16 f21c4adc63, capabilities f6be9e0af1. Rows land on the laptop while they share no file; no integrator. gated f6be9e0af1 (bugle, 12:43Z): every gate PASS; npm test 19533, mcp 885, browser 3448 passed; maven verify (774 tests) and spotless pass with a VM mirror of Maven Central, which answers 429 to the workers.

**W2 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | LOOK2, AA17, AA33 | Sonnet | `web/public/videos/**` frames, `web/public/videos/publish.json`, `web/public/guide.html` (by `npm run build:static-content`) |

The look batch also runs the `visual-review` skill on MKT2's new social images. State: landed 2026-12-19 on `claude/kestrel-w02` (from W1 f6be9e0af1): LOOK2 53288ddab0, 25 of 68 videos rebuilt. AA17 and AA33 have no recording on disk (`sourceRun: null`), so their frames were judged as they are. 53 of about 60 frames pass; the 7 fails are LOOK3 and MKT3 on `NEXT.md`, for the next set. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/kestrel/LOOK.md`.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| deps | DEP11 | Haiku | the six `fast-check` test files under `app/test/`, `package.json`, `package-lock.json` |
| engine | DGS25, DGU2 | Sonnet | `app/lib/posting-rules.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-queries.js`, `app/lib/book-checks/se.js`, `app/lib/ltd-layout.js`, `web/diya-gl.co.uk/public/products/ltd.js`, the diya-gl bundle (both run `npm run build:diya-gl-bundle`, so one batch) |
| vat | BMN11 | Sonnet | `app/templates/se/Vat.xlsx`, `app/templates/ltd/Vatreturns.xlsx` |
| manual | LKS1 | Sonnet | `web/spreadsheets.diyaccounting.co.uk/public/spreadsheets.css`, `app/lib/guide.js`, the built manuals |

DEP11's `package.json` change is its own; no other batch of the wave edits `package.json`. State: building 2026-12-19, branch `claude/kestrel-w01` from 6c6438067. deps: worker jetty (DEP11). engine: worker linden (DGS25, then DGU2). vat: worker mistral (BMN11 parts 1, 2, 4, 5, 6). manual: worker kelp (LKS1, then BMN2 of W2 on its own branch). Landed on `claude/kestrel-w01`: DGS25 8a3f8a540, LKS1 6ebc81627, DGU2 7ef28c983, DEP11 c02c7cf3f. BMN11 done on mistral (ff88c9d53; router RED on infra only, Maven Central, retry green); its manuals conflict with LKS1's builder output, so worker jetty integrates it (integrate-bmn11, integrate-wave-1, gate-set).

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| nav | BMN2 | Sonnet | `app/lib/help-page.js`, `manual.js`, `course-pages.js`, `product-pages.js`, the article template, the home page, `app/lib/sitemap-builder.js`, `app/lib/llms-txt.js`, the new `courses/index.html` |

BMN2 follows LKS1 because both build the manual pages. Its menu adds "Help" as an eighth entry (the operator's answer). State: landed on `claude/kestrel-w02` (from W1 7ef28c983 plus DEP11) as 0f1d66c73; 855 browser tests pass.

**W3 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the screenshots and the `visual-review` skill for LKS1, BMN2, DGS25 and DGU2 at 1440, 768, 390 and 320 wide | Sonnet | screenshots only |

State: passed 2026-12-19 on `claude/kestrel-w02` 0f1d66c73: 36 screenshots, 36 pass. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/kestrel/spreadsheets/LOOK.md`.

### homebrew-diya-gl

**W1**: batch `pins`, TD43, Haiku: `.github/workflows/update-formula.yml`, `.github/dependabot.yml`. State: merged 2026-12-19 as ff2b46179 (PR #4); proof: `update-formula.yml` run 50497960299 green.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/kestrel-w<nn>`. W1 also runs `npx vitest run app/unit-tests/restoreDrillWorkflow.test.js` on the laptop, `node scripts/check-file-sizes.mjs`, and `web/unit-tests/marketing-site.test.js` with the sibling checkout. No submit task reaches a simulator behaviour suite.
- Each spreadsheets wave branch: that repository's `npm test` through its router (orient with `orient-spreadsheets`), and the browser tests `diya-gl-display`, the help and manual tests, and the sitemap and `llms.txt` tests.
- The set branches: the same, once, on `claude/kestrel-set` in each repository.

## The push

1. Assemble `claude/kestrel-set` in submit from the tip of W2; run the generators the waves touched (`npm run capabilities:generate`, `npm run build:static-content`, `npm run marketing:build`); gate it.
2. Push submit's set branch, open one pull request with the tasks by wave, and hand over to `/watch`. **ci proofs**: CIS1 (in that pull request's round, the slowest shard ends within 15 minutes of the fastest and before 40); TD46 (a `restore-drill.yml` dispatch on ci is green); TD49 (`test.yml` runs the size check); SEC16 (a run with `--no-values --limit 3` finishes).
3. Merge through `/auto-merge`. **prod proofs**: AA17 and AA33 (`AWS_PROFILE=diya-submit-prod npm run video:embed-check`); SEC14 (the next secret scan lists none of the 9).
4. Spreadsheets: assemble, gate, push `claude/kestrel-set`, one pull request, `/watch`, `/auto-merge`. **Proofs**: DGS25 (every account of the company Trial balance has a name on diya-gl.co.uk); BMN11 (the merge starts `generate-se.yml` and `generate-ltd.yml`, and a regenerated package shows the GOV.UK details); LKS1 and BMN2 (their browser tests, and every link resolves on the deployed site); DEP11 (the next nightly `update` is green).
5. homebrew-diya-gl: one pull request; proof: one `workflow_dispatch` run of `update-formula.yml` is green.

## After the deploy

- BMN11's packages are generated by the workflows its merge starts; check the counts (7 Self Employed, 95 Company).
- Submit's `trial_balance` tool shows DGS25's names when Submit's diya-gl pin next moves (outside this set).
- The next set takes the tasks that follow this one: BMN15 (after BMN11), BMN3 (after LKS1), BMN14 and BMN16 (after BMN2), AIP5 (after DGU2).

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. Each repository falls back on its own. The waves after it start the next set, rebased on the new `main`.
