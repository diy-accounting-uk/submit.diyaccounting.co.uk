<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: xeric

**The set changes no workbook.** The operator gave no yes to a workbook cell, so UKF39, UKF40, UKF46 and UKF54 are not in it.

## Operator assertions (verbatim)

> /wave-set LIC4a + LIC1's remainder + PLAN_PRODUCT_WORKBOOK_AND_BOOK_FIGURES.md + PLAN_PRODUCT_WEBSITE_FAULTS.md + PLAN_GROWTH_CONTENT_CORRECTIONS.md + PLAN_OPS_DEPLOYS_LOGS_AND_TESTS.md + suggest tasks currently on the board that would sit well with these. (operator, 2026-12-26)

"All, plus the five (Recommended)" (operator, 2026-12-26), to "Which tasks go in the new wave set?": UKF55, UKF63, UKF49, UKF64 and UKF19 come from the board.

"Correct the page (Recommended)" (operator, 2026-12-26), to what UKF57 changes: "The page says that commission is paid as credit on a subscription today and that cash payments are not open yet. No money moves."

> Re-read CLAUDE.md and make use of cloud sessions where possible for tasks and max the cloud session usage for the xeric wave set. (operator, 2026-12-26)

"3 months" (operator, 2026-12-26), to "UKF26: the CloudTrail audit logs on prod are never deleted. ... How long should they be kept?"

## Status

defined 2026-12-26, refined the same day against submit f6cfbb14a and spreadsheets 3f062d9ad. Approved 2026-12-26 (the operator's `/collab-loop xeric`). It builds since 13:50Z on `claude/xeric-w01` of both repositories. The task files are `target/xeric/tasks/`, the helpers `target/xeric/`.

## The goal

All the work and its tests run where they are already paid for: the laptop and the cloud workers. Then each repository has one ci deployment and one prod deployment.

## The set

35 tasks with a pull request, and 2 beside. UKF75 left the set on 2026-12-26 (operator: "no, drop UKF75").

| Where | Tasks |
|---|---|
| submit, one pull request (28) | UKF5, UKF6, UKF16, UKF19, UKF23, UKF26, UKF42, UKF44, UKF45, UKF47, UKF49, UKF51, UKF52, UKF53, UKF55, UKF56, UKF57, UKF58, UKF59, UKF60, UKF61, UKF62, UKF63, UKF64, UKF67, UKF68, UKF76, and part 1 of LIC1 |
| spreadsheets, one pull request (7) | UKF43, UKF48, UKF50, UKF70, UKF71, UKF73, UKF74 |
| Beside (2) | LIC4a; the study of UKF72, which ends in the exact cells for the operator |

The entries of the UKF tasks are in `PLAN_PRODUCT_WORKBOOK_AND_BOOK_FIGURES.md`, `PLAN_PRODUCT_WEBSITE_FAULTS.md`, `PLAN_GROWTH_CONTENT_CORRECTIONS.md` and `PLAN_OPS_DEPLOYS_LOGS_AND_TESTS.md`; of UKF19, UKF49, UKF55, UKF63 and UKF64 on `NEXT.md`; of LIC1 and LIC4a in `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`.

Not in the set:

- **UKF39, UKF40, UKF46, UKF54**: each changes a workbook and waits for the operator's yes to its cells ("Workbook cells" below). A yes before spreadsheets W1 is gated puts them in a batch of their own, `workbooks`.
- **UKF32, UKF33, UKF34, UKF36, UKF37, UKF38**: VID1 and VID2 of `NEXT.md` carry them.
- **UKF17**: closed by the refinement. Each deployment's MCP Lambda asks its own set's address (`DIYA_SUBMIT_BASE_URL` is `sharedNames.baseUrl`, the deployment's own domain; `McpStack.java` line 185), and a prod set is new for each commit, so no tool on prod asks an old API.
- **LIC1's last check, LIC2**: they follow BNI1b and IXL2.
- The other machine-only tasks of the board each wait for a date or an event.

## Briefs

Beside each task's own entry. A file under `target/` is on the operator's Mac alone, so the coordinator puts it in the worker's `.collab/ref/`. Every batch of submit that adds text adds its Welsh to `i18n/cy.toml` and runs `npm run build:welsh`; the integrator joins the entries.

### submit, W1

**tax-return** (`web/public/companies-house/fileCompanyTaxReturn.page.js`, called "the page" here)

- **UKF44** (Opus). The law first: CTA 2010 s.37 and CTM04505, each read at its source. The field is `lossAgainstTotalProfits` (`app/services/ct600Figures.js` lines 133 and 594 to 625; `lib/ct600-fields.js` line 206). When a part of a loss is not allowed, the form offers the claim as yes or no and works out the whole amount, and the server refuses a smaller one. When it is allowed, the task closes with the source in its commit, and nothing changes. Tests: `companyFormAllowances`, `fileCompanyTaxReturn.form` and the unit tests of `ct600Figures`.
- **UKF45** (Sonnet). `handleFormChange` calls `markTouched(event.target)` on each `change`, and a date input sends one for the year "0002". Leave the two date inputs of `datesGroup` to `handleFormLeave`, the `focusout` listener beside it (line 4591). "File" and "Preview" still show the message. Test: type the first digit of the year and see no message; leave the second field and see it.

**income-tax** (`web/public/hmrc/itsa/`)

- **UKF49** (Opus). The pattern is `isSentOnce` of `fileWithHmrc` (`lib/services/hmrc-write.js` line 118) with the request dropped before the send, as `ukPropertyAdjustments.page.js` has it (lines 250 and 260). The seven pages of the entry have none. Four more send and have none: `foreignPropertyAnnualSubmission`, `foreignPropertyAdjustments`, `foreignPropertyPeriod` and `foreignPropertyPeriodAmend`; read whether each keeps its request, and correct it in the same way. Then say, with the evidence, whether the server needs a lock for a second press by hand: HMRC refuses a second adjustment to one summary; read what it answers to a second final declaration.
- **UKF64** (Sonnet). Three corrections. (1) `ALWAYS_SENT_IDS` (`lib/uk-property-period-fields.js` lines 103 and 311) sends four boxes as 0 when they are blank; the one caller is `ukPropertyPeriod.page.js` (lines 325 and 488). Read HMRC's schema for which fields may be left out, then send a blank as absent; the simulator and `readFigures({ sendZeros })` lose the option. (2) `continueAfterOAuth` of `lossesAndClaims.page.js` (line 224) and `taxLiabilityAdjustments.page.js` answers "Failed" to HMRC's 404 and writes its "on file yet" line in English (lines 364 and 274). (3) The tax year follows the period end in `selfEmploymentPeriod.page.js` (lines 63 to 73): do the same in `ukPropertyPeriod` and `foreignPropertyPeriod`.
- **UKF19** (Sonnet). Two pages, not three: `ukPropertyAdjustments` and `taxLiabilityAdjustments`. `adjustments.page.js` has its check page through `lib/self-employment-check.js` (line 506). Use `openCheckPage` (`lib/itsa-check-page.js` line 322) through `lib/uk-property-check.js`; each page needs the `#checkPage` element that `adjustments.html` has at line 165.
- **UKF56** (Sonnet). Take `NOT_FOUND` out of `getErrorScenarios` in `app/http-simulator/scenarios/itsa-uk-property-annual.js` (line 52), so that it answers `RULE_INCORRECT_GOV_TEST_SCENARIO` as the foreign one does already; the create and amend list keeps it (HMRC lists it there). The option "Not Found" of the select in `ukPropertyAnnualSubmission.html` (line 97) and `foreignPropertyAnnualSubmission.html` (line 103) becomes one with an empty value; `behaviour-tests/itsaUkPropertyAnnualSubmission.behaviour.test.js` line 311 sends none. `videos/itsa-foreign-property-year.json` sends `NOT_FOUND` too.

**bundles** (Sonnet)

- **UKF55.** `submit.catalogue.toml` lines 192 to 194 and `resident-ltd-comp` at 372, `lib/bundle-description.js` lines 20 and 24, `terms.html` 127, 280 and 349, `index.html` 131, `about.html` 104, `get-started.html` 68, `marketing.toml` 257 and 2264. Test: `bundles.change`.
- **UKF58.** `bundles.totals-all` at line 1561 of `bundles.page.js`: one pass has its own sentence, in both languages.
- **UKF59.** The card is lines 1382 to 1440 of `bundles.page.js`; `app/functions/account/commissionMineGet.js` sums the lines with no regard to their form. The answer gives credit and cash apart, and the card shows a form only when it holds money.
- **UKF57.** `web/marketing/index.html`: "Approved affiliate: you are paid in cash after 120 days" and "You must be 18 or over to be paid cash". Section 22 of `terms.html` says "An approved affiliate earns cash": it gains one sentence, that cash payments are not open yet. `payCash` stays `false`.

**filing-pages** (Sonnet). **UKF63.** `scripts/filing-pages.toml` line 138 (`before`): add the company authentication code, and each director's personal code of 11 characters. The price is written at line 114 of `scripts/build-filing-pages.mjs` for every filing: for this one, say that the filing needs the bundle and the fee.

**vat** (Sonnet)

- **UKF62.** The words "Self Employed book" are made on the page and are not in the code as text: find them on the form after a `#book=` arrival, then use `entityInformation.organizationIdentifier`, as the DIYA-GL page does.
- **UKF47.** `activities/submitVatCallback.page.js` lines 11 to 17 write the title, the heading and the line once. The outcomes are at lines 94, 98, 159, 172 and 181: the heading follows each. No other HMRC callback page exists; `auth/` has the sign-in's own. Test: `submitVatCallback`. UKF60 follows it on the same file.

**logs** (Sonnet)

- **UKF26.** `TrailBucket` in `ObservabilityStack.java` (about line 307): one lifecycle rule, 90 days, current and non-current versions. `LakeStack.java` has the pattern; `ObservabilityStackTest.java` has the test. `privacy.html` line 826 says "Until we delete them, with no set end date". The bucket holds 17.4 GB since 2026-04-24.
- **UKF16.** Closed by the read, with no change: the server refuses a token after its 15 minutes, and our own roles alone read the raw log.

**licences** (Opus). LIC1 part 1, in its entry. "ship 'only the names our code writes' and drop the rest" (operator, 2026-12-26): both repositories, one batch each.

**pipeline** (Sonnet)

- **UKF6.** `test.yml` line 178. Take one release of actionlint by its version, check its SHA-256, and keep it with `actions/cache`.
- **UKF68.** `test-unit.yml` lines 169 to 176: the matrix, and "/3" in the job's name and in `SHARD`. `npm browser test` keeps its name, because the ruleset asks for it. `browserTestShard.test.js` and `videoChangeWorkflows.test.js` name the shards; write `browser-test-times.json` again with `--times`.
- **UKF76.** `.env.proxy` gets the line that `.env.simulator` has at 73. Proof: `paymentBehaviour-proxy`, on the laptop.
- **UKF23.** `environment-setup.sh` line 28. Adoptium's API (`v3/assets/latest/25/hotspot`) gives the release's `link` and `checksum`: write both into the script. A version of four numbers reads as an internet address to `scripts/content-scan.mjs`, so the line needs its entry in `.github/content-scan-allow.txt`. `/bin/bash -n` and `shellcheck` before the commit.

**journeys** (Sonnet)

- **UKF5.** The source is `target/venture/keep/later-format-proof/laterFormatProof.behaviour.test.js`. It joins the project `diyaGlBehaviour` in `playwright.config.js`, beside the two download checks of PR #1022. It needs a deployed set, so ci is its proof.
- **UKF61.** `highlight(rect, holdMs)` in `scripts/lib/video/overlay-runtime.js` (line 309) takes a fixed rectangle: follow the element while the ring shows.

### submit, W2 and W4

- **UKF51.** `fileCompanyTaxReturn.page.js` line 4310 and the row of a person with significant control in `fileConfirmationStatement.page.js` (line 1329) call `showHeldFiling`: use `showHeldFilingByButton` with the page's own button. The Welsh heading is in `i18n/cy.toml`.
- **UKF42.** The text of `rejectionText` in an element with `lang="en"`, as `lib/company-tax-error-line.js` line 22 does: `companies-house-held-filing.js` 150, `companies-house-form-page.js` 195, `fileCompanyTaxReturn.page.js` 3837, `fileConfirmationStatement.page.js` 1042 and 1207, `fileSmallCompanyAccounts.page.js` 876, `fileMicroEntityAccounts.page.js` 480; then the three other places of the entry. `fileConfirmationStatement.page.js` and `fileCompanyTaxReturn.page.js` belong to this batch in W2.
- **UKF60.** The list is `target/venture/keep/mks4-welsh-strings.md`: four places and two messages.
- **UKF53.** Nine scripts are left, because `itsa-uk-property-year`, `itsa-year` and `itsa-year-part` are corrected. On the simulator: `submit-return`, `vat-hmrc-assist`, `itsa-quarterly-update`. On ci: `vat-from-books`, `itsa-annual-from-book`, `itsa-carry-back-adjustments`, `itsa-foreign-property-losses`, `itsa-foreign-property-year`, `itsa-loss-claims`. The published descriptions of `itsa-year` and `itsa-year-part` still say "HMRC accepts". "Get a day pass" is in the five scripts of the entry. With them, UKF56's scenario in `itsa-foreign-property-year`.
- **UKF52, UKF67.** Their entries are the briefs. The course script is `videos/course-r-618-3580.json`, 470 steps, and `videos/lessons/parts.json` cuts it into lessons.

### spreadsheets, W1

- **UKF73** (Opus). `target/venture/ref/order.mjs <tree>` prints the smallest books that show it. A figure is the same for every order of the lines of one day: give the order one rule, by date and then by entry number, at the place where the lines are read, and test it with a shuffle of each fixture book. Any figure of a fixture that moves is named in the report.
- **UKF70** (Opus). `app/lib/calculators/taxi.js` line 213 and `single-file-derivations.js` lines 56 and 172 keep `other-business-income` alone out of the fares. The workbook has two rows only, Sales Turnover and Any Other Business Income: say where each of the four accounts goes, and make the report agree with the workbook. No cell changes.
- **UKF43** (Opus). `priorYearCreditorsOf` (`app/lib/accounts-facts.js` line 233) puts the directors' loan after one year. The filings register is `app/lib/diya-gl-filings.js` (`recordFiling`, line 325). Read what a rolled book keeps of last year's filing; when it keeps nothing that tells the rule, the roll-forward writes it. No book shows the fault before the accounts of a second year after 2026-12.
- **UKF71** (Opus). `undoLastChange` (`app/lib/diya-gl-history.js` line 326), `purchasePostings` (`app/lib/posting-rules.js` line 328) and the comparison of a restored version, each with a book that shows it first.
- **UKF74** (Sonnet). The engine has `clearMatch` (`app/lib/diya-gl-edits.js` line 1195), and the refusal is `takeItsMatchOffFirst` (`diya-gl-match.js` line 511). The page gets a button on a matched bank line, in `edits.js` and `shell.js`.
- **UKF50** (Sonnet). The label is `entry-forms.js` line 301; the notes and "Bought during the year" are in `products/`. Read each point on the live page first.
- **UKF48** (Sonnet). `courses/r-618-3580.html` line 293 and the lesson's sample. The same purchase in `y-618-3581.html` and `h-618-3583.html` is in another kind of book and stays. `app/bin/build-course-pages.js` makes the parts that are generated.

## Workbook cells

For the operator's yes, one by one. Each reaches the packages that customers download.

| Task | Workbook | Cells |
|---|---|---|
| UKF39 | `ltd/Fixedassets.xlsx`, `ltd/Financialaccounts.xlsx` | `Schedule` columns R, Y and Z on rows 14 to 54 and 67 to 107 count the proceeds (V) up to the cost (E); `CorporationTax!I101` does the same |
| UKF46 | `bst/bst-excel.xlsx` | `Fixed Assets`: a new marker column S on rows 38 to 54 and 91 to 107, where "S" is 6%; columns L and M on those rows read it; one `Admin` cell holds the rate |
| UKF40 | `bst/bst-excel.xlsx`, `se/Financialaccounts.xlsx`, `taxi/taxi-excel.xlsx` | 14 dates in column S move one day: Basic and Taxi `Business Details!S12`, `S18`, `SE Short!S17`, `S23`; Self Employed `Business Details!S16`, `S21`, `SE Short!S17`, `S23`, `SE Full!S19`, `S24` |
| UKF54 | `ltd/Financialaccounts.xlsx` | `CT600!C76`: "ono-trading" becomes "non-trading". The sheet says at X6 and X7 that it follows the 2008 form and that the guide has today's numbers, so the numbers stay |

UKF72 is not a wrong cell yet: `Profit & Loss Account!C44:N44` read the year's forecast (`Profit Forecast!C46`), which looks ahead during the year, and `Income Tax!E18` reads the figures to date. The study says which figure the health check should show, and which cells carry the transition profit.

## Waves

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| figures | UKF73, UKF70 | Opus | `app/lib/calculators/`, `app/lib/derivations/`, `app/products/taxi.js` |
| accounts | UKF43 | Opus | `app/lib/accounts-facts.js` |
| books | UKF71 | Opus | `app/lib/posting-rules.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/diya-gl-history.js`, the comparison of versions |
| pages | UKF74, UKF50 | Sonnet | `web/diya-gl.co.uk/public/` (`shell.js` and `edits.js` in series) |
| course | UKF48 | Sonnet | `web/spreadsheets.diyaccounting.co.uk/public/courses/` and its sample |

State: landed 2026-12-26 14:44Z: UKF73 (a6f4458ec), UKF70 (75356ae8b), UKF74 (fdd5a81be), UKF50 (45699d36f), UKF43 (03557978e), UKF71 (52460477b), UKF48 (45bafc44a), LIC1's names (ad54452ab). The gate of ad54452ab ran on 11 workers: calc 1,653 and browser 1,664 passed, unit 18,383 passed and 2 failed; 7d21a01a6 corrects the two. After it landed: iota's `writes-order` (cb0b1b72a), mistral's follow-up (764916e27), pinnacle's `compose-speed` for DLD2 (678705a1d) and the look at the pages (106f9673c). The final gate runs on 678705a1d since 16:22Z, on the same 11 workers. The study of UKF72 is done; its cells are with the operator.

**W2 (look wave)**: `visual-review` of the changed diya-gl.co.uk pages at 1440, 390 and 320 wide. State: pending.

### submit

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| tax-return | UKF44, UKF45 | Opus, then Sonnet | `fileCompanyTaxReturn.page.js`, `lib/ct600-fields.js`, `app/services/ct600Figures.js` |
| income-tax | UKF49, UKF64, UKF19, UKF56 | Opus, then Sonnet | `web/public/hmrc/itsa/`, `lib/uk-property-period-fields.js`, `lib/itsa-check-page.js`, the property scenarios of `app/http-simulator/`, the two annual behaviour suites |
| bundles | UKF55, UKF58, UKF59, UKF57 | Sonnet | `submit.catalogue.toml`, `bundles.page.js`, `commissionMineGet.js`, `lib/bundle-description.js`, `terms.html`, `index.html`, `about.html`, `get-started.html`, `web/marketing/` |
| filing-pages | UKF63 | Sonnet | `scripts/filing-pages.toml`, `scripts/build-filing-pages.mjs` |
| vat | UKF62, UKF47 | Sonnet | `lib/vat-fill.js`, `hmrc/vat/submitVat.*`, `activities/submitVatCallback.*` |
| logs | UKF26, UKF16 | Sonnet | `ObservabilityStack.java` and its test, `privacy.html` |
| licences | LIC1 part 1 | Opus | `NOTICE`, `LICENSING.md` |
| pipeline | UKF6, UKF68, UKF76, UKF23 | Sonnet | `test.yml`, `test-unit.yml`, `.env.proxy`, `environment-setup.sh`, `scripts/browser-test-times.json` |
| journeys | UKF5, UKF61 | Sonnet | a new behaviour test of `diyaGlBehaviour`, `playwright.config.js`, `scripts/lib/video/overlay-runtime.js` |

State: building since 2026-12-26 13:50Z: tax-return flint, income-tax kestrel (UKF56 epoch), bundles garnet (UKF55, UKF57) and lantern (UKF58, UKF59), filing-pages pebble, vat indigo, logs jasper, licences cyclone, pipeline bugle (UKF68 nimbus), journeys dusk (UKF5) and harbour (UKF61). Integrator: anvil. Landed: UKF68 (2b1b3b3d8), UKF6 (8114769e1), UKF58 (0d76f095b), UKF63 (348810b8e), LIC1's HMRC part and its names (405037dfe), UKF5 (86eae0c3c), UKF23 (451434297), UKF61 (d263e8cc6), UKF56 (2400d7d47), UKF55 (65c707d6b), UKF62 (19c11a934), UKF76 (e79deabef), UKF44 (ebf7539f8), UKF57 (5964884f5), UKF47 (423fce2c5), UKF49's eleven pages (7359b807e), UKF59 (b4baee4d0), UKF45 (052a73259), UKF60 (66b9b5daa), UKF42 (c21c64a11), UKF64 (1b6d8a203), UKF19 (95f0c3066), UKF51 (7adaee8bf), UKF26 (4baa37700), UKF44's neighbours (683686ab6). Early gates: lint, `npm test` (22,761) and mcp (1,140) passed on cfc1aec91, except the two file sizes that harbour splits; `./mvnw clean verify` (800) passed on 4baa37700; the 48 simulator suites passed on c21c64a11; the browser suite (5,555) passed on 5fd747231; the Docker build passed on b3b25deb9. The reviews are done. Open: flint's `second-accounts-filing`, bugle's `ukf49-no-press`, dusk's `ukf51-words`. Then every gate once more, split, on the last head.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| rejections | UKF51, UKF42 | Sonnet | the four filing pages, `lib/companies-house-held-filing.js`, `lib/companies-house-form-page.js`, `lib/filing-failure.js`, `lib/accounts-filing-failure.js`, `hmrc/itsa/taxCalculation.page.js` |
| pin | the new diya-gl from spreadsheets | Sonnet | `package.json`, `mcp/package.json`, `mcp/server.json`, both lockfiles |

It follows `tax-return` and `income-tax`, whose pages `rejections` changes. The pin is built on `npm pack` of spreadsheets W1 and moves to npm's version before the push. State: rejections landed. lantern proves submit on the packed engine 1.2.126 since 16:33Z (`engine-1.2.126`); the pin is one commit when npm has it.

**W3**: UKF60, with the Welsh of every text that W1 and W2 changed (Sonnet; `i18n/cy.toml`, `npm run build:welsh`). A batch of W1 or W2 adds its own Welsh entries, and the integrator joins them. State: landed; the Welsh proof read 77 pages with 0 findings.

**W4 (look wave)**: `visual-review` of the changed pages in English and Welsh, at 1440, 390 and 320 wide, light and dark; the guide's pictures that show one; then `videos`: UKF53, UKF52 and UKF67 (Sonnet; `videos/*.json`). `videos` starts after VID2's pull request is on `main`, because both change the scripts and `videos/publish.json`. State: the scripts of `videos` build since 13:57Z: pebble (UKF53, UKF67) and nimbus (UKF52), on `claude/venture-recordings`; the look at the changed pages is done in three rounds, and anvil's last one (the loss claims) and kestrel's site pictures run since 16:33Z.

## Gates

On each wave branch: `scripts/batch-check.sh`, then the simulator suites that the wave reaches. Each gate runs split across the idle cloud workers, on one head; the proxy suites run on a worker with ci credentials. On the set branch: every simulator suite, the Welsh proof, the docker build, and the proxy suites `submitVatBehaviour`, `itsaUkPropertyAnnualSubmissionBehaviour` and `paymentBehaviour` (UKF76). Spreadsheets: `npm test`, with the router's `PASS`.

## The push

1. VID2's pull request is merged and live.
2. Spreadsheets: one push, one pull request, ci, prod. npm's publish of 1.2.126 needs the commit status `excel-sweep` (`publish-diya-gl.yml`), also when no workbook changes: the sweep opens every package in Excel and closes any workbook that is open on the Mac, so the operator says when.
3. Submit takes npm's version, gates, one push, one pull request.
4. **ci proofs**: the storage journey with UKF5; the two annual Income Tax suites (UKF56); the trail bucket has its rule (UKF26); a rejected filing shows one button (UKF51); the Company Tax Return's dates and loss (UKF44, UKF45).
5. **Before the merge to `main`**: the operator's yes to the deletion of UKF26. Its rule deletes, soon after the deploy and for good, every audit log older than 90 days: about April to September 2026.
6. **prod proofs**: the bundles, marketing, terms, confirmation statement and privacy pages in both languages (UKF55, UKF57 to UKF59, UKF63); a first and a second order of one day's lines give one box 1 on diya-gl.co.uk (UKF73); the bucket's rule. No filing on prod.

## After the deploy

- **OUKF23**, the operator's: paste `.claude/skills/new-cloud-session/environment-setup.sh` into the setup script of the cloud environment.
- The recordings of UKF53, UKF52 and UKF67: about 16 videos, on the simulator and on ci, then their uploads (19 a day at most) and one pull request that shows them.
- Two video scripts send on one click where UKF19 now has a check page: `itsa-uk-property-year` (`#submitAdjustmentBtn`) and `itsa-carry-back-adjustments` (the second `#saveBtn`). They take the check-page steps of `itsa-year` before their next recording.

## When the set branch fails

- submit: W1 needs nothing of the spreadsheets release and can go alone, without `pin`.
- spreadsheets: each batch of W1 stands alone, so the one that fails leaves the set.
