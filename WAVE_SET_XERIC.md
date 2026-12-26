<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: xeric

**The set changes no workbook.** The operator gave no yes to a workbook cell, so UKF39, UKF40, UKF46 and UKF54 are not in it.

## Operator assertions (verbatim)

> /wave-set LIC4a + LIC1's remainder + PLAN_PRODUCT_WORKBOOK_AND_BOOK_FIGURES.md + PLAN_PRODUCT_WEBSITE_FAULTS.md + PLAN_GROWTH_CONTENT_CORRECTIONS.md + PLAN_OPS_DEPLOYS_LOGS_AND_TESTS.md + suggest tasks currently on the board that would sit well with these. (operator, 2026-12-26)

"All, plus the five (Recommended)" (operator, 2026-12-26), to "Which tasks go in the new wave set?": UKF55, UKF63, UKF49, UKF64 and UKF19 come from the board.

"Correct the page (Recommended)" (operator, 2026-12-26), to what UKF57 changes: "The page says that commission is paid as credit on a subscription today and that cash payments are not open yet. No money moves."

"3 months" (operator, 2026-12-26), to "UKF26: the CloudTrail audit logs on prod are never deleted. ... How long should they be kept?"

## Status

defined 2026-12-26. Held until the operator starts it.

## The goal

All the work and its tests run where they are already paid for: the laptop and the cloud workers. Then each repository has one ci deployment and one prod deployment.

## The set

36 tasks with a pull request, and 3 beside.

| Where | Tasks |
|---|---|
| submit, one pull request (29) | UKF5, UKF6, UKF16, UKF17, UKF19, UKF23, UKF26, UKF42, UKF44, UKF45, UKF47, UKF49, UKF51, UKF52, UKF53, UKF55, UKF56, UKF57, UKF58, UKF59, UKF60, UKF61, UKF62, UKF63, UKF64, UKF67, UKF68, UKF76, and part 1 of LIC1 |
| spreadsheets, one pull request (7) | UKF43, UKF48, UKF50, UKF70, UKF71, UKF73, UKF74 |
| Beside (3) | LIC4a; the study of UKF72 and of UKF75, which ends in the exact cells for the operator |

The entries of the UKF tasks are in `PLAN_PRODUCT_WORKBOOK_AND_BOOK_FIGURES.md`, `PLAN_PRODUCT_WEBSITE_FAULTS.md`, `PLAN_GROWTH_CONTENT_CORRECTIONS.md` and `PLAN_OPS_DEPLOYS_LOGS_AND_TESTS.md`; of UKF19, UKF49, UKF55, UKF63 and UKF64 on `NEXT.md`; of LIC1 and LIC4a in `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md`.

Not in the set:

- **UKF39, UKF40, UKF46, UKF54**: each changes a workbook and waits for the operator's yes to its cells ("Workbook cells" below). A yes before spreadsheets W1 is gated puts them in a batch of their own, `workbooks`.
- **UKF32, UKF33, UKF34, UKF36, UKF37, UKF38**: VID1 and VID2 of `NEXT.md` carry them.
- **LIC1's last check, LIC2**: they follow BNI1b and IXL2.
- The other machine-only tasks of the board each wait for a date or an event.

## Facts for the briefs

Read on 2026-12-26, submit 6583dcd7f and spreadsheets 838df0553.

- **UKF16.** The path is in CloudFront's own access log, whose delivery is in `LakeLogsStack.java`; `CloudFrontAccessLogs.java` is the lake's table over it. The token of a sealed link is dead after 15 minutes. Read first which fields the delivery can leave out for one path; the other way is to carry the token outside the path.
- **UKF17.** `deploy-api` needs `deploy-mcp` in `deploy-stacks.yml`, because the API stack takes the MCP Lambda, so the two jobs cannot change places. Read which API the new MCP Lambda asks before the new set is live. When it asks its own set's, the task closes with that reason.
- **UKF19.** `foreignPropertyAdjustments` uses `itsa-check-page.js`, and `adjustments.html` has a check page. `ukPropertyAdjustments` and `taxLiabilityAdjustments` show none in their files. Read the four before the build.
- **UKF23.** The script is the machine's part. The operator pastes it into the cloud environment after the merge.
- **UKF26.** The trail's bucket is in `ObservabilityStack.java` (`TrailBucket`), 17.4 GB since 2026-04-24, with no lifecycle rule. 90 days, for the current and the non-current versions. The privacy page and its Welsh copy give the period.
- **UKF44.** The answer of the law comes first: CTA 2010 s.37 and CTM04505. The form changes only when a part of a loss is not allowed.
- **UKF55.** The words are in `submit.catalogue.toml`, `lib/bundle-description.js`, `terms.html`, `index.html`, `about.html`, `get-started.html` and `web/marketing/marketing.toml`.
- **UKF57.** `web/marketing/index.html`, lines 490 to 505 and "You must be 18 or over to be paid cash". The terms page must agree. `payCash` stays `false`.
- **UKF59.** The card is in `bundles.page.js` (line 1382), from `commissionMineGet.js`.
- **UKF63.** `confirmation-statement.html` is generated: change `scripts/filing-pages.toml` and `scripts/build-filing-pages.mjs`.
- **UKF73.** The smallest books that show it are in `target/venture/ref/order.mjs`. A figure must be the same for every order of the lines of one day: the order needs a rule, and the rule a test.

## Workbook cells

For the operator's yes, one by one. Each reaches the packages that customers download.

| Task | Workbook | Cells |
|---|---|---|
| UKF39 | `ltd/Fixedassets.xlsx`, `ltd/Financialaccounts.xlsx` | `Schedule` columns R, Y and Z on rows 14 to 54 and 67 to 107 count the proceeds (V) up to the cost (E); `CorporationTax!I101` does the same |
| UKF46 | `bst/bst-excel.xlsx` | `Fixed Assets`: a new marker column S on rows 38 to 54 and 91 to 107, where "S" is 6%; columns L and M on those rows read it; one `Admin` cell holds the rate |
| UKF40 | `bst/bst-excel.xlsx`, `se/Financialaccounts.xlsx`, `taxi/taxi-excel.xlsx` | 14 dates in column S move one day: Basic and Taxi `Business Details!S12`, `S18`, `SE Short!S17`, `S23`; Self Employed `Business Details!S16`, `S21`, `SE Short!S17`, `S23`, `SE Full!S19`, `S24` |
| UKF54 | `ltd/Financialaccounts.xlsx` | `CT600!C76`: "ono-trading" becomes "non-trading". The sheet says at X6 and X7 that it follows the 2008 form and that the guide has today's numbers, so the numbers stay |

UKF72 is not a wrong cell yet: `Profit & Loss Account!C44:N44` read the year's forecast (`Profit Forecast!C46`), which looks ahead during the year, and `Income Tax!E18` reads the figures to date. The study says which figure the health check should show, and which cells carry the transition profit. UKF75's study starts from `SE Short!D46`, which already puts every vehicle cost in cost of goods.

## Waves

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| figures | UKF73, UKF70 | Opus | `app/lib/calculators/`, `app/lib/derivations/vat-return.js`, `app/products/taxi.js` |
| accounts | UKF43 | Opus | `app/lib/accounts-facts.js` |
| books | UKF71 | Opus | `app/lib/posting-rules.js`, `app/lib/diya-gl-roll-forward.js`, the undo and history modules |
| pages | UKF74, UKF50 | Sonnet | `web/diya-gl.co.uk/public/` |
| course | UKF48 | Sonnet | `web/spreadsheets.diyaccounting.co.uk/public/courses/` and its sample |

State: pending.

**W2 (look wave)**: `visual-review` of the changed diya-gl.co.uk pages at 1440, 390 and 320 wide. State: pending.

### submit

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| tax-return | UKF44, UKF45 | Opus, then Sonnet | `fileCompanyTaxReturn.page.js`, `lib/ct600-fields.js`, `app/services/ct600Figures.js` |
| income-tax | UKF49, UKF64, UKF19, UKF56 | Opus, then Sonnet | `web/public/hmrc/itsa/`, `lib/uk-property-period-fields.js`, `lib/itsa-check-page.js`, the property scenarios of `app/http-simulator/`, the two annual behaviour suites |
| bundles | UKF55, UKF58, UKF59, UKF57 | Sonnet | `submit.catalogue.toml`, `bundles.page.js`, `lib/bundle-description.js`, `terms.html`, `index.html`, `about.html`, `get-started.html`, `web/marketing/` |
| filing-pages | UKF63 | Sonnet | `scripts/filing-pages.toml`, `scripts/build-filing-pages.mjs` |
| vat | UKF62, UKF47 | Sonnet | `lib/vat-fill.js`, `hmrc/vat/submitVat.*`, `activities/submitVatCallback.*` |
| logs | UKF26, UKF16 | Sonnet | `ObservabilityStack.java`, `LakeLogsStack.java`, `CloudFrontAccessLogs.java`, their tests, `privacy.html` |
| licences | LIC1 part 1 | Opus | `NOTICE`, `LICENSING.md` |
| pipeline | UKF6, UKF68, UKF76, UKF23, UKF17 | Sonnet | `test.yml`, `test-unit.yml`, `deploy-stacks.yml`, `.env.proxy`, `environment-setup.sh` |
| journeys | UKF5, UKF61 | Sonnet | a new behaviour test of `diyaGlBehaviour`, `playwright.config.js`, `scripts/lib/video/overlay-runtime.js` |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| rejections | UKF51, UKF42 | Sonnet | the four filing pages, `lib/companies-house-held-filing.js`, `lib/companies-house-form-page.js`, `lib/filing-failure.js`, `lib/accounts-filing-failure.js`, `hmrc/itsa/taxCalculation.page.js` |
| pin | the new diya-gl from spreadsheets | Sonnet | `package.json`, `mcp/package.json`, `mcp/server.json`, both lockfiles |

It follows `tax-return` and `income-tax`, whose pages `rejections` changes. The pin is built on `npm pack` of spreadsheets W1 and moves to npm's version before the push. State: pending.

**W3**: UKF60, with the Welsh of every text that W1 and W2 changed (Sonnet; `i18n/cy.toml`, `npm run build:welsh`). A batch of W1 or W2 adds its own Welsh entries, and the integrator joins them. State: pending.

**W4 (look wave)**: `visual-review` of the changed pages in English and Welsh, at 1440, 390 and 320 wide, light and dark; the guide's pictures that show one; then `videos`: UKF53, UKF52 and UKF67 (Sonnet; `videos/*.json`). `videos` starts after VID2's pull request is on `main`, because both change the scripts and `videos/publish.json`. State: pending.

## Gates

On each wave branch: `scripts/batch-check.sh`, then the simulator suites that the wave reaches. On the set branch: every simulator suite, the Welsh proof, the docker build, and the proxy suites `submitVatBehaviour`, `itsaUkPropertyAnnualSubmissionBehaviour` and `paymentBehaviour` (UKF76). Spreadsheets: `npm test`, with the router's `PASS`.

## The push

1. VID2's pull request is merged and live.
2. Spreadsheets: one push, one pull request, ci, prod. npm's publish needs the commit status `excel-sweep`: the sweep opens every package in Excel and closes any workbook that is open on the Mac, so the operator says when.
3. Submit takes npm's version, gates, one push, one pull request.
4. **ci proofs**: the storage journey with UKF5; the two annual Income Tax suites (UKF56); the trail bucket has its rule (UKF26); a rejected filing shows one button (UKF51); the Company Tax Return's dates and loss (UKF44, UKF45).
5. **Before the merge to `main`**: the operator's yes to the deletion of UKF26. Its rule deletes, soon after the deploy and for good, every audit log older than 90 days: about April to September 2026.
6. **prod proofs**: the bundles, marketing, terms, confirmation statement and privacy pages in both languages (UKF55, UKF57 to UKF59, UKF63); a first and a second order of one day's lines give one box 1 on diya-gl.co.uk (UKF73); the bucket's rule. No filing on prod.

## After the deploy

- UKF23: the operator pastes the script into the cloud environment.
- The recordings of UKF53, UKF52 and UKF67: about 18 videos, on the simulator and on ci, then their uploads (19 a day at most) and one pull request that shows them.
- The study's answers for UKF72 and UKF75 go to the operator with their cells.

## When the set branch fails

- submit: W1 needs nothing of the spreadsheets release and can go alone, without `pin`.
- spreadsheets: each batch of W1 stands alone, so the one that fails leaves the set.
