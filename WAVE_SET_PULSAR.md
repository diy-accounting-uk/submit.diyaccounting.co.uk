<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `pulsar`

This plan tracks the tasks of the set and their state. Each task's brief is its row on `NEXT.md`, or its entry in the plan that this plan names. The `wave-set` skill, section "How a set is delivered", says how the set is built. After pulsar the operator plans the next wave sets (operator, 2026-12-20).

## Operator assertions (verbatim, 2026-12-20)

> /wave-set PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md PLAN_PRODUCT_DIYA_GL_USABILITY.md and these from the board: CIS1 DGC1 MKT3 DSH3 AL196 OWB1 RPP2 LOOK3 and advise if there is anything else from the board we should include?

The answers to the set's questions:

> "Pulsar first (Recommended)"

> "OPAY2 path only": DGU1 and DGU18 with the VAT tasks of the no-manual-keying plan and the eight board tasks. The other DGU tasks stay in their plan.

> "AL197 beside, LIC1 inventory beside" (DEP11 stays out of the set).

> "Keep both as drawn": decisions 10 and 11 of `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md` as the walkthroughs draw them.

Decision 7 of the no-manual-keying plan puts NMK10 to NMK15 in the set after this one. The plan tasks of pulsar stay in their plans and go on `NEXT.md` when their batch is dispatched.

## Status

on main 2026-12-21 (submit PR #980 d1523731f, spreadsheets PR #259 2dd01884b), prod prod-d152373; ci proofs and prod proofs passed (DSH3 on the 2026-12-21 02:19Z snapshot: `conversion-to-paid` carries defaultMode contribution and defaultRange hourly) except CIS1 (failed, moved to fennel); "After the deploy" open. Its remaining "After the deploy" tasks NMK1, DGC1, OWB1 and LOOK3 move to wave set quasar (`WAVE_SET_QUASAR.md`, operator 2026-12-21).

## The goal

All the work that can be done locally, then one ci deployment and one prod deployment for each repository, in about 22 hours from the start to prod, with the cloud workers of `/collab-loop` doing the builds and gates. Pulsar makes the nine VAT boxes fill only from records, so that Questionnaire 1's "No" on manual keying is true and OPAY2 can go to HMRC.

## The set

- **submit: 15 tasks.** Board: CIS1, MKT3, DSH3, AL196, RPP2, LOOK3 (`amend-company-accounts`, `start-company-books`). `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`: NMK1, NMK2, NMK4, NMK5, NMK6 (Submit's part), NMK7 (Submit's part), NMK9 (Submit's part), NMK16 (Submit's part). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU18.
- **spreadsheets: 7 tasks.** Board: DGC1, OWB1 (the writer's part). `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: DGU1. `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`: NMK3, NMK6 (the spreadsheets part), NMK7 (the screenshots and the VAT tab wording of decision 8), NMK16 (the page for a book that the browser no longer holds).
- **Beside the set (no pull request):** AL197 (the trails and the trust policies, into `../private.diyaccounting.co.uk/security/AL197_OIDC_ATTEMPTS_2026-12-20.md`); LIC1's inventory and report (its fixes stay in `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`); OWB1's private parts (`findings.py`, `tools/books/lib/open-year.mjs`, the DIYA book's directors and prior year); NMK9's private part (Q1's comment cites NMK4's lines, after the submit set branch is gated).

Decisions 10 and 11 of the no-manual-keying plan apply to NMK3, NMK4 and NMK16: diya-gl.co.uk says "Saved in this browser"; a book route's receipt offers "Download as a spreadsheet package"; the receipts list says the browser-deletion sentence once above the table; the spreadsheet route corrects a line in place; a book that the browser no longer holds opens Submit's own copy from the same browser, then the download and Resident Pro.

Left out of pulsar, with the reason:

| Task | Reason |
|---|---|
| NMK8 | needs NMK4 on prod (test 1); its recordings run on prod. The set after pulsar, with LOOK3's `submit-return` frames |
| NMK7's Income Tax forms' picture and the profit and loss crop | low value for OPAY2 and about 3 hours on the critical path; it goes with NMK10 to NMK15, which change those forms (operator, 2026-12-20) |
| NMK10 to NMK15 | decision 7: the set after pulsar. NMK10 uses AIP4 (`../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md`) and DGU22 |
| DGU3 to DGU17, DGU20 to DGU22 | the operator's scope answer; they stay in `PLAN_PRODUCT_DIYA_GL_USABILITY.md` |
| DGU19 | blocked on GLP14 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md` |
| DEP11 | the operator's answer; in no set |
| RCP1, AL48, CHP1, DSH2, CPA2, AL51 | each waits on a customer event on prod, with no file to change |
| DEP9, RTM1 | each waits on a third-party release, checked again on 2027-01-11 |
| CHL2, OPAY2 | human-driven and blocked; OPAY2 goes when pulsar is on prod |

## Waves

Each wave branch of a repository branches from the gated tip of the wave before it in the same repository. The repositories' waves run side by side; a wave number names a step in one repository only.

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| ci | CIS1 | Haiku | `.github/workflows/test-unit.yml` |
| marketing | MKT3 | Sonnet | `web/marketing/cards/card.css`, `web/marketing/cards/card.js`, the generated images under `web/marketing/images/` |
| dash | DSH3 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js`, `web/public/operator/dashboard.charts.js`, `web/browser-tests/operatorDashboard.browser.test.js`, the snapshot test |
| image-check | AL196 | Opus | `app/functions/infra/liveImageCheck.js`, `ObservabilityStack.java`, their tests |
| books-lapse | RPP2 | Sonnet | `app/functions/diyaGl/diyaGlBundleLapse.js`, `app/services/diyaGlLapse.js`, `app/functions/billing/billingWebhookPost.js`, `BillingWebhookStack.java`, their tests |
| vat-sources | NMK1, NMK2 | Sonnet | `web/public/widgets/books-import.js`, `web/public/hmrc/vat/submitVat.page.js`, `app/functions/hmrc/hmrcVatReturnPost.js`, `web/public/hmrc/receipt/receipts.page.js`, `i18n/cy.toml`, `web/unit-tests/vat-return-record.test.js`, `web/browser-tests/booksImport.browser.test.js` |

CIS1 sets its weights from each test file's own time in the Playwright report of the last round, as its row says. State: gated 4218ceaf97 (2026-12-20 09:05Z). dusk's gate on 35ffd3cc2d passed every gate of batch-check.sh and 15 simulator suites (diyaGl skips on the local server by design); four files over their size baseline were split (4218ceaf97); the docker build passed on the laptop. Landed: CIS1 (1d2c0445e1), MKT3 (7272b4ca64), DSH3 (7e34609762), AL196 (f016546aed, 57b6860ed5), NMK1 (3b5663b8b7), NMK2 (aeb0e7659f), NMK5 (dfb6255f24, 1e32a05c85), NMK9 (8ed16caa12), RPP2 (2d5c83a076, f16a044311, 35ffd3cc2d). The waves share the branch `claude/pulsar-w01`.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| handoff | DGU18 | Sonnet | `books-import.js`, `web/public/lib/auth-url-builder.js`, the hand-off parts of the filing pages under `web/public/hmrc/` and `web/public/companies-house/`, `i18n/cy.toml`, the hand-off browser tests |
| calendar | NMK9 (Submit's part) | Sonnet | `scripts/build-mtd-calendar.mjs` (`AVAILABILITY`), the generated `web/public/mtd-calendar.html`, the guide's VAT page |

The calendar batch gives its Welsh strings to the handoff batch. State: landed on `claude/pulsar-w01`: DGU18 (7314dd3759), NMK9 (in W1, 8ed16caa12). State: gated 4218ceaf97 (2026-12-20 10:20Z): dusk's gate passed every gate of batch-check.sh but docker (passed on the laptop) and the VAT, Income Tax, Corporation Tax, accounts and pass-redemption simulator suites.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| keying | NMK4, then NMK6 (Submit's part) | Opus | `web/public/hmrc/vat/submitVat.html`, `submitVat.page.js`, `books-import.js`, `web/public/submit.css`, `hmrcVatReturnPost.js`, `web/public/lib/diya-gl-link.js`, the new `web/public/lib/book-store.js`, `auth-url-builder.js`, `i18n/cy.toml`, NMK4's new browser test |
| vat-tests | NMK5 (two agents: the three step files and the seven behaviour tests, then the browser tests that name `vatDueSales`) | Sonnet | `behaviour-tests/steps/behaviour-hmrc-vat-steps.js`, `behaviour-tests/steps/behaviour-hmrc-assist-steps.js`, the VAT behaviour tests, the browser tests that set box values, the fixture DIYA-GL books |

One Opus agent builds NMK6 in both repositories, one commit in each: this wave's keying batch and spreadsheets W3's shell batch. It defines the `#book=` address and the hand-off's `bookId` and `product` fields once. The vat-tests batch fills through today's `#books=` hand-off, and its gate runs on the wave branch after the keying batch lands. State: landed on `claude/pulsar-w01`: NMK4 (e5f145bec6, 649ace22ac, 505adbc4d7), NMK5 (in W1), NMK6 (3a45e0bc4d); gated with W4 at 24d618159e.

**W4**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| receipts | NMK16 (Submit's part) | Sonnet | `receipts.page.js`, the receipts list page, the receipt email in `hmrcVatReturnPost.js`, the "no longer in this browser" page, their tests |
| picture | NMK7 (Submit's part) | Sonnet | `web/public/images/spreadsheets/*.webp`, `submitVat.html`, `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `annualSubmission.html`, `i18n/cy.toml` |

The picture batch takes the WebP files that spreadsheets W1's picture batch writes, and the receipts batch gives its Welsh strings to the picture batch. State: landed on `claude/pulsar-w01` at e83fdd1a06: NMK16 (e83fdd1a06), NMK7's VAT picture (9b3fcf8e06), with NMK6's compression (8a582adbc4) and LIC1's S1 and S2 (fa77c9273e). State: gated 24d618159e (2026-12-20 16:05Z): dusk's gate on e83fdd1a06 passed batch-check.sh but docker (passed on the laptop) and all 48 simulator suites; its one fix serves the receipt modules to the receipts browser tests (24d618159e).

**W5 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | LOOK3 (`amend-company-accounts`, `start-company-books`) on the simulator lane, their walkthrough frames, the guide and site screenshots, `visual-review` (the VAT form in each state, DGU18's arrivals, NMK7's picture, NMK16's receipt and list, DSH3's chart, MKT3's images) and `ui-ux-pro-max` | Sonnet | `web/public/videos/**`, `web/public/videos/publish.json`, `web/public/guide.page.js`, `web/public/guide.html` |

Recordings run one at a time under the simulator lock. Landed: LOOK3 (e4970f9b5c, 4c41a67041, 6676424894); garnet's `look-submit` (274e4cbcb, 2026-12-20 17:30Z): 539 screenshots judged, 10 fixes, 529 pass. Its 10 fails are the `submit-return` guide frames, which show the typed nine-box form; they and the ui-ux-pro-max review of that guide ride NMK8's new recording. The Income Tax forms' picture and mistral's crop leave pulsar for the set with NMK10 to NMK15 (operator, 2026-12-20). W5 gated 274e4cbcb (2026-12-20 19:57Z): dusk's gate passed with no fix commit (batch-check but docker, npm test 19656, mcp 892, browser 3546; 48 of 48 simulator suites, 118 passed, 10 skipped by design); docker passed on the laptop (18:33Z). The set gate, 13 proxy suites one at a time on the laptop (20:23Z to 21:09Z): 10 passed; hmrcAssist (3 of 6) and fileMicroEntityAccounts (5 of 20) failed the same tests on `main` (1607918d1), so they are not pulsar's (TD56, TD57 in `PLAN_OPS_UPKEEP.md`); fileConfirmationStatement needs `TEST_COMPANIES_HOUSE_CONFIRMATION_STATEMENT_AUTH_CODE`, which the laptop lane has not, so its proof is CI's. The set branch `claude/pulsar-set` is `274e4cbcb`, pushed 2026-12-20 21:30Z as PR #980 (deploy 50682350870); it merges after spreadsheets' NMK3 is live.

### spreadsheets

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | DGU1 | Sonnet | `web/diya-gl.co.uk/public/shell.js`, `public/autosave.js`, `web/browser-tests/diya-gl-save.browser.test.js`, `diya-gl-empty-state.browser.test.js` |
| templates | DGC1 | Sonnet | `app/lib/app-resources.js` and its test |
| export | OWB1 (the writer's part) | Opus | `app/lib/diya-gl-loader.js` when the writer is the cause |
| picture | NMK7 (the spreadsheets part) | Sonnet | `app/bin/build-workbook-screenshots.js`, the VAT tab text (E3 and B25) of `app/templates/ltd/` `Vatreturns.xlsx` and of `app/templates/se/` `Vat.xlsx`, the generated WebP |

The picture batch's template change regenerates the Self Employed and Company packages; W4's `nmk3d` regenerates them again for box 7. State: landed. Landed: DGC1 (0412edf1b, a6bbfe185), NMK7 (081ca6e75, c126ae57c, 55fd5cc6d), DGU1 (775ca43e5), NMK3 (3bc92319a, W2), OWB1's writer part (22e5dfdf4; its private part is private PR #172). Integrator: kelp.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | NMK3 | Opus | `shell.js`, the new `public/summary-entry.js`, `public/products/se.js`, `public/products/ltd.js`, `autosave.js`, `app/lib/book-checks.js`, `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v4.schema.json`, `public/cloud.js`, the new `diya-gl-summary-entry` browser test |

NMK3's four rows and their box rules follow decision 4 (VAT Notice 700/12 and the postponed VAT accounting guidance, read again at the build). State: landed (3bc92319a, a182d4e0d, 2ac894e10).

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shell | NMK6 (the spreadsheets part, Opus), then NMK16 (the spreadsheets part, Sonnet) | Opus, then Sonnet | `public/submit-handoff.js`, `shell.js`, `autosave.js`, `cloud.js`, their browser tests |

A chain of two agents on one worktree; the NMK6 agent is the one of submit W3. State: landed on `claude/pulsar-w01` at 57091bbdc: NMK3 (3bc92319a, a182d4e0d, 2ac894e10), NMK6 (87b6d4f4f, 63b82499a), NMK16 (57091bbdc).

**W4 (look wave)**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| look | the screenshots of diya-gl.co.uk after DGU1, NMK3, NMK6 and NMK16 at 1440, 390 and 320 wide in both schemes, NMK7's WebP at 480 and 980, and `visual-review` | Sonnet | screenshots only |

State: landed at 03cdaf441 (2026-12-20 20:05Z): jetty's `look-ss` (410a215ab, 114 screenshots, 8 fixes), mistral's `nmk3d` (6d9ebecf9: box 7 under the Flat Rate Scheme; packages regenerated, the Company pin 2028-02-29) and jetty's `look-ss-b` (03cdaf441: the read-only fields' accessible names, box 7's note). kelp's set gate (`gate-set-03cdaf4`) passed every tier of the router on 03cdaf441 (one Maven Central transfer failed in the full run's infra tier and passed alone). The set branch `claude/pulsar-set` is `03cdaf441`, pushed 2026-12-20 21:45Z as spreadsheets PR #259; it merges first.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/pulsar-w<nn>`, then the simulator suites that the wave reaches, one at a time under `/tmp/submit-simulator.lock`. W1: `./mvnw clean verify` (AL196, RPP2) and the VAT suites (NMK1). W2: every VAT, Companies House and Income Tax filing suite (DGU18). W3: every VAT suite, and a summary DIYA-GL book from spreadsheets W2 read through Submit's pinned diya-gl. W4: the receipts browser tests and the calendar unit tests.
- Each spreadsheets wave branch: `npm test` through the router (orient with `orient-spreadsheets`), the browser tests that each task names with axe-core, the reconciliation of the Self Employed and Company packages (NMK7), and `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep` for NMK7's templates.
- The set branches: the same, once, on `claude/pulsar-set` in each repository. Submit's runs the VAT, Companies House and Income Tax proxy suites inside one SSO window; every simulator suite runs again only when the set branch differs from W5's gated tip (operator, 2026-12-20) (`npm run test:submitVatBehaviour-proxy` is NMK5's proof).

## The push

NMK4 sends a person to NMK3's summary entry, so spreadsheets merges first and submit merges when NMK3 is live on diya-gl.co.uk.

1. Spreadsheets: assemble `claude/pulsar-set` from the tip of W4, gate, push, one pull request, `/watch`, `/auto-merge`. **Proofs**: the merge starts the package generators for the Self Employed and Company packages (NMK7's wording); `publish-diya-gl.yml` releases diya-gl; DGC1 (a run with a cached old template takes the new one); the DGU1, NMK3, NMK6 and NMK16 browser tests pass in the pull request's `test.yml`; after the merge, `deploy.yml`'s spreadsheets behaviour tests pass against https://diya-gl.co.uk, and the live site serves `summary-entry.js` (NMK3 live, which submit's merge waits on).
2. Submit: assemble `claude/pulsar-set` from the tip of W5. The W3 and W4 gates passed on diya-gl 1.2.119, so the pins stay; when a gate needs the new library, move both diya-gl pins (`package.json`, `mcp/package.json`) to step 1's release on the set branch. Run the generators that the waves touched (`npm run build:static-content`, `build:mtd-calendar`, `build:welsh`, `marketing:build`, `capabilities:generate`, `scripts:table`), then gate it.
3. Push submit's set branch, open one pull request with the tasks by wave, and hand over to `/watch`. **ci proofs**: CIS1 (in that pull request's round, the slowest shard ends within 15 minutes of the fastest and before 40); RPP2 (a `resident-pro-test-pass` on an account with a `sandbox` book makes its tags `resident`, and its removal makes them `sandbox`); DGU18 (a signed-out arrival with figures shows them above the sign-in on the ci host); NMK4 (typing into a box is refused on the ci host, and the API refuses a filing with no provenance); NMK1 and NMK16 (`npm run test:submitVatBehaviour-ci`: the receipt shows the fill route and links the DIYA-GL book).
4. Merge through `/auto-merge`. **prod proofs**: DSH3 (the dashboard opens "Conversion to paid" on Contribution and "14 days, by day"); AL196 (`LiveImageCheckThrottled` 0 in the deploy's hour); MKT3 (the images are live); NMK4 and NMK7 (the prod VAT form shows read-only boxes and the workbook picture, read with no filing); NMK9 (the calendar's VAT row is live); LOOK3 (`AWS_PROFILE=diya-submit-prod npm run video:embed-check`).

## After the deploy

- OPAY2: its condition is met; it moves to human-driven, and the operator sends the reply.
- NMK9's private part: Q1's comment cites NMK4's lines on `main`.
- Decision 2(c): NMK1's count of typed filings, then the `email-draft` skill drafts the operator's email to the subscribers who typed their boxes.
- OWB1's proof: move the `tools/books` pin to pulsar's diya-gl release, export again, and read `FIXED` for every finding with `diff.py` empty.
- LOOK3: `gh workflow run video-capture.yml -f script=amend-company-accounts -f environment-name=simulator`, and the same for `start-company-books`, on `main`, so `publish.json` gets a `sourceRun`; then the video-publish skill puts both on YouTube.
- NMK8, LOOK3's `submit-return` frames from a new prod recording, and the ui-ux-pro-max review of that guide go to the set after pulsar.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose tasks need nothing from the waves after it. Each repository falls back on its own. A submit prefix that holds NMK4 needs spreadsheets' NMK3 live. The waves after it go to the next set, rebased on the new `main`.
