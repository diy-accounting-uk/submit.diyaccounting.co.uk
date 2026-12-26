<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: walrus

## Operator assertions (verbatim)

> I'd like a proposal for an 8 hour wave set (operator, 2026-12-26)

> a wave set called walrus: 17 tasks, one pull request in each repository, live in about 8 hours. It fixes every bug customers can meet now that needs no workbook change, plus AFJ8, the fault I hit tonight. (operator, 2026-12-26, with the two tables of its batches: spreadsheets AFJ8; UKF29, then UKF3; UKF18; UKF2, then UKF1; JNL15 and half of UKF41; submit UKF7; UKF15; UKF12, UKF13, UKF14 and UKF10; AFJ7 and half of UKF41; UKF31 and UKF4)

> Add this to walrus: "one wrong figure from venture's notes. On diya-gl.co.uk, the Self Employed page can't record that an asset is a car. A £10,000 car then claims the full £10,000 instead of £1,800, or £600 for a higher-emission car." (operator, 2026-12-26)

## Status

approved 2026-12-26 (the operator's `/collab-loop walrus`, 02:55Z). Spreadsheets is on prod since 07:16Z (PR #274). All 60 workbooks of the Excel sweep opened clean at 08:29Z, and diya-gl 1.2.125 is on npm since 08:35Z. Submit is on prod since 11:24Z (PR #1019, 661bd1cfd, `prod-661bd1c`). Two proofs wait for the operator: JNL15's signed-in download and AFJ7's question in ChatGPT, both under Machine-ask on `NEXT.md`.

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first, because Submit pins the diya-gl release that it makes. **No workbook template and no package changes.**

**The Excel sweep waits for the operator** (operator, 2026-12-26 02:30Z: the Mac is not free about 4 hours after the start; it is in about 8 hours, at about 10:30Z). Only the npm publish needs the sweep, and only submit needs npm. So the spreadsheets site goes live first, submit is built and gated on a packed build of the engine, and its push follows the sweep. Submit is on prod about 2½ hours after the sweep.

The basis is `venture` on 2026-12-25: about an hour for each task of a chain; in spreadsheets 27 minutes for the pull request's tests, 14 for the prod deploy and 5 for the npm publish; in submit 56 minutes for the ci deploy with its suites and 54 for prod.

| When | Work |
|---|---|
| hours 0 to 3 from the start | W1 of both repositories, then spreadsheets W2. Submit's W2 starts on a packed build of the engine |
| hours 3 to 5 | review, gate, spreadsheets' pull request, prod with its proofs |
| hours 4 to 7 | submit's W2 and W3, and its whole gate, on the packed build of spreadsheets `main` |
| about 10:30Z, the operator back | the Excel sweep (5 minutes), the npm publish, the pin on npm's version |
| the next 2½ hours | submit's push, ci proofs, merge, prod, prod proofs |

When submit is not gated at the sweep, UKF1 and then UKF10 leave the set and go back to their plan. CAR1 does not leave it.

## The set

18 tasks. CAR1's brief is below. The entries of the UKF tasks are in `PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md`, of AFJ7 and AFJ8 in `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`, and of JNL15 in `PLAN_PRODUCT_JOURNAL_CODES.md`. "Briefs" below adds what the code says today.

| Where | Tasks |
|---|---|
| spreadsheets, one pull request | CAR1, AFJ8, JNL15, UKF29, UKF18, UKF2, UKF1, UKF41, UKF3 |
| submit, one pull request | UKF14, UKF7, UKF15, UKF12, UKF13, UKF10, AFJ7, UKF41, UKF31, UKF4, and the submit halves of CAR1, UKF18, UKF1, UKF29 and UKF3 |

Submit's pull request also carries the two commits of `claude/venture-recordings` (the recorder's correction and the Excel picture), and the publish of `venture`'s recordings when it is ready at the push. When it is not, the publish has its own pull request.

Not in the set:

- **UKF39, UKF40**: each changes a workbook and needs the operator's yes to the exact cells (test 4).
- **UKF8, UKF9, UKF19, UKF27, UKF28, UKF30, UKF35**: Income Tax and practice pages, which prod does not list.
- **UKF11, UKF20, UKF21, UKF22, UKF24, UKF25**: new abilities, not corrections. The part of UKF29 on VAT that has no value is UKF20's.
- **UKF5, UKF6, UKF16, UKF17, UKF23, UKF26**: tests, workflows and logs that no customer meets.
- **UKF32, UKF33, UKF34, UKF36, UKF37, UKF38**: `venture`'s CAP1 carries them.

## Briefs

- **CAR1. A bought asset can be a car on diya-gl.co.uk** (spreadsheets, then submit; Opus). The loader takes the statement from a `fixedAssets` entry that the purchase line names by `diya-gl:assetID` (`markStatedPurchases`, `app/lib/diya-gl-loader.js` line 147): `car`, `van` or `purposeBuiltTaxi`, `class` `motorVehicles` (required for Self Employed and Company, `assertStatedAssetKinds`), `capitalAllowancePool` `special`, and `privateUseProportion` with `singleAssetPool: true` (refused for a Company). The add row of the open month makes a line and no entry: `addLine` in `shell.js` (line 6913) and `addEntry` in `edits.js` (line 415). So a car is on a Plant row and claims the annual investment allowance. When the account is the fixed asset one (`FIXED_ASSET_PURCHASE_CODE`, `products/se.js` line 113), the row asks: a car, a van or lorry, or other equipment; for a car, CO2 emissions over 50g/km or not; and the share of private use where the product carries it. The book and the line change in one step, as a payslip with a new employee does (`bookWithEmployee` in `entry-forms.js`, `commitBookAndLines`). The rates are at `https://www.gov.uk/capital-allowances/business-cars`; a new zero-emission car has a first-year allowance of its own, so read what the workbook gives it (`SE Full!D152`) and say it on the row. For a book that holds such a purchase with no entry, a warning with a helper that registers it, as `book-taxi-vehicle-register` does (`app/lib/book-checks/taxi.js` lines 109 to 180); the Company one goes in a new file beside `ltd-directors-loan.js`, because the `loan` batch owns `ltd.js`. Look at the Self Employed, Company and Basic Sole Trader pages; a Taxi Driver book sends each purchase to the main rate, which is right for a car, so there it is the purpose-built taxi that is asked. Add no script to the pages: the `links` batch owns the HTML. A book with a car joins `SWEEP_BOOKS` in `app/bin/write-sweep-set.js`. In submit, `add_purchase_line` (`mcp/lib/hosted-write-tools.js` line 420) takes the same answers and writes the entry, and asks the assistant for them when the account is a fixed asset. Proof, year to 31 March 2026, one £10,000 asset, no private use: a car claims £1,800, a car over 50g/km £600, a van £10,000, on the page and in the saved workbook.
- **AFJ8** (spreadsheets, Opus). `web/diya-gl.co.uk/public/sw.js` takes a navigation from the network and everything else from its saved copy (`cacheFirst`), so the first load after a release runs the new page with the old scripts and engine. Browsers in use hold today's worker, so a change of `sw.js` alone does not help their next visit: the new page must do it. Each page names 38 to 41 scripts and styles, and nine modules import the engine by a relative path, so stamped addresses touch every one. The smaller way, to try first: the first script of each page, when a worker controls it, reads the live build stamp past the worker (`build-stamp.js` with a query that the worker has not saved, `cache: "no-store"`), and when a `diya-gl-` cache has another stamp, deletes those caches and loads the same address again, before any other script reads the fragment. `caches.match` then finds nothing and the old worker goes to the network. Three traps: the old worker writes its cache again under its old name, so keep a mark for each stamp in `sessionStorage` or the page loads for ever; with no network the page must open from the saved copy as today; and a page with no worker must not wait. The site's CSP allows an inline script. The same files serve Submit's `/accounting/` and the offline runner (`scripts/build-runner.mjs`), which has no worker. Then `sw.js` itself, for the releases after this one. Do not change `shell.js`: the `car` batch owns it. Proof: a browser with the worker and cache of `main` today opens a `#book=` link of a `diya-gl/5` book on the new build, first time, and the address keeps its fragment; `diya-gl-pwa.browser.test.js` passes offline.
- **JNL15** (spreadsheets, Haiku). `app/templates-1/` (2 files), `PUBLISHED_ENGINE_TEMPLATES_DIR` and `writePublishedEngineTemplates` in `scripts/build-diya-gl-bundle.mjs` (line 334), `app/test/template-trees.test.js`, and the path in `.github/workflows/deploy.yml` (line 42). Submit on prod runs release C since 2026-12-26 01:10Z, which is its condition.
- **UKF29** (spreadsheets, then submit; Opus). `vatReturnFromResults` in `app/lib/derivations/vat-return.js` refuses a start before `expectedStart`. A first VAT period can be longer than three months: take it, with its lines and the reconciliation over its own months, and refuse one that starts before the book's year. `pounds` and `pence` use `Math.round`, which takes a negative half up: round half away from zero. Boxes 6 to 9 of two files are the sum of rounded figures: `together` in submit's `web/public/lib/vat-whole-return.js` (line 70) adds `hmrc` as it is. The return gives the exact figures beside the rounded, and `together` rounds their sum. `tax.vat.flatRateScheme` is a field of every published book schema (v2 to v5), and no code reads it: a book that sets it alone opens, and its return is worked out as a standard one with no word about the scheme. An assistant that writes a book from `book_format` can set it. Read it with its `flatRatePercentage`, which is a part of one and not a percentage, in `flatRateSchemeOf`, and refuse it as `flatRateSchemeToFile` does when the percentage is absent. This is the first part of the task, because it is a wrong VAT return.
- **UKF18, with UKF31** (spreadsheets, then submit; Opus). The rule, read in the FRC's September 2024 editions on 2026-12-26: a creditor is due within one year when the company has no unconditional right, at the end of the period, to defer its settlement for at least 12 months after the reporting date (FRS 102 paragraph 4.7, FRS 105 paragraph 4.4). A loan with no term is repayable on demand, so it is due within one year, and a book holds no term for the directors' loan account. The workbook has the loan in `PubBalSht!E29`, after one year, and it stays there. Change what is filed: in `app/lib/accounts-facts.js` a loan from the director joins `creditorsWithinOneYear`, and `amountsOwedToDirectors` takes the within-one-year member; `account-classes.js` line 210; the words of `book-ltd-directors-loan-always-long-term` in `book-checks/ltd.js` line 1211, which then say that the filed accounts and the workbook place it differently. In submit, `app/services/microEntityAccountsFromResults.js` line 203 does the same for the opening year, and the two `fixme` tests of `web/browser-tests/companyFormEntries.browser.test.js` run. The person can still move the figure on the form. The previous year's column keeps what was filed.
- **UKF2** (spreadsheets, Opus). `chargeOf` in `app/lib/derivations/company-tax.js` (line 180) multiplies the limits by `period.ofYear`, which is 1 for twelve months. Submit's return divides by the days of the financial year (`limitsScaledToPeriod` in `app/services/ct600Figures.js`), so a year of 365 days that touches FY2023, of 366 days, differs. Pass each year's limit times the days of the period over the days of that financial year (365 or 366), because `apportionCorporationTax` then takes the share of each year; add the relation to a period under twelve months to the test. On a profit of £60,000 the difference of £7.69 goes to nil. `resultsWithCompanyTax` in submit then moves the accounts. `apportionCorporationTax` and `calculators/ltd.js` do not change, because the workbook's own cells follow them.
- **UKF1** (spreadsheets, then submit; Opus). `companyTaxFromResults` takes one number of associated companies and an all or nothing loss claim. A long period can have two numbers and a part claim: take a number for each accounting period and an amount of the claim. In submit, `companyBookResults.js` and `web/public/lib/company-books-fill.js` send what the return's form holds.
- **UKF3** (spreadsheets, then submit; Sonnet, after UKF29 and CAR1). `shell.js` reads `?to=` at line 559. Add `?from=`, and `filing-view.js` shows the period's lines. In submit, `startsInsideQuarter` of `mcp/lib/hosted-filing-link.js` (lines 81, 108 and 142) then gives the view with `from`, in place of the VAT form.
- **UKF41** (both repositories, Sonnet). The spreadsheets site already puts the source on each link to Submit when the page is ready (`decorateSubmitLink`, `lib/analytics.js` line 270). The company lookup makes its links later, so they have none (`newBookFromCompanyLink`, `lib/company-register.js` line 201, and the links that `lib/company-lookup.js` writes): decorate a link when it is made, or on the click. `companyFromLinkParams` reads `company` alone, so more parameters do no harm. Both `lib/analytics.js` files leave `googsrc` out: where no `utm_*` is present, read `googsrc=ai-uk` as `utm_source=google` and `utm_medium=ai-answer`, so no field and no view changes. The first Resident Pro customer refused consent at 18:46Z, and nothing is stored without consent (`captureLandingAttribution`): that stays.
- **UKF7** (submit, Opus). The server takes a lock for each filing before its fee and its tokens (`refuseWhileFilingInProgress`, `app/services/companiesHouseSubmissionInProgress.js`), and the accounts, Company Tax Return and confirmation statement pages and the 11 forms on `companies-house-form-page.js` (line 246) read its 409 with `isFilingInProgress`. So a second filing is refused while the first waits. What is not tested is the page after a reload. Test each at the two moments, before the first answer and during the wait, as `submitVatOnce.browser.test.js` does for VAT (2c22e78f5): the page that comes back shows the filing that is on its way, or the next press shows it; no fee and no token is taken twice; and no text says that a filing failed when it did not. Also the moment before the lock names a submission (the 409 then has no number). `waitWhilePageIsLeft` in `submitVat.detail.js` (line 139) is the VAT form's correction. A form that passes gets the test and no change. The seven Income Tax pages that send (`adjustments`, `foreignPropertyDetails`, `selfEmploymentPeriod`, `selfEmploymentPeriodAmend`, `ukPropertyAdjustments`, `ukPropertyPeriod`, `ukPropertyPeriodAmend`) come last: prod does not list them, so they leave the set when the company forms take the time.
- **UKF14** (submit, Sonnet; rides in UKF7's batch, because both change `fileConfirmationStatement.page.js`). The preview says when no fee is due (`feeMessageText`, lines 112, 633 and 935).
- **UKF15** (submit, Sonnet). `web/public/hmrc/receipt/receipts.page.js`. The words differ already ("Rejected by Companies House", "Rejected by HMRC", "Pending"), and the look does not: both rows have the class `filing-in-progress`, so style them by `data-status`, with a mark that does not depend on colour. The route answers what a filing was for (`whatItWasFor` in `dynamoDbCompaniesHouseFilingStateRepository.js`, from `periodEnd` and `madeUpDate`), and the page drops it: give the row its period, so that `compareReceiptRows` in `lib/receipt-kind.js` sorts it with the others. HMRC's and Companies House's reasons get `lang="en"` on the Welsh page.
- **UKF12, UKF13, UKF10** (submit, Sonnet). Home: `tokenCostLabel` in `catalog-service.js` line 228 says "(1 or 2 tokens)" for the one activity with `maxTokenCost`, "File Company Tax Return and Accounts" (catalogue line 806), and does not say that the second token is for the accounts sent to Companies House; `index.page.js` line 329 writes "Insufficient tokens" in the button and again in its note, with no link to Bundles. Bundles: `resident-ltd`'s description (catalogue line 194) does not name the confirmation statement's fee; the monthly link of `bundles.page.js` line 626 needs a target of 24 px; a Welsh button says "Day pass" where the catalogue has "Tocyn diwrnod". Stripe holds the same description (`infra/stripe/lib/stripeCatalogue.js` line 38): do not sync it in this set. Welsh: the 69 `differenceNote` texts of `ct600-fields.js` and the one of `accounts-page-lines.js` go through `siteText`, as `vat-fields.js` line 47 does.
- **AFJ7** (submit, Sonnet). `bookFormat` in `scripts/build-mcp-help-index.mjs` (line 339) and `mcp/lib/help-tools.js`: one valid `book.toml` and `lines.jsonl`, a sole trader with one sale and one purchase with VAT, checked by the package's own validator in the build. The operator's ChatGPT proves it at "Instant" after the deploy.
- **UKF4** (submit, Sonnet, after UKF3). `behaviour-tests/mcpPrepareVatReturn.behaviour.test.js` line 79: the filing view is the way that the test goes, and the variable goes away.

**For every brief.** A spreadsheets worker runs `git fetch --unshallow` before `npm test`. A submit worker runs `npm run bundle` first, and `npm ci` in `mcp/`. No test of today's behaviour is changed to pass without its reason in the commit body. Line numbers are of spreadsheets cdfae42b9 and submit b6cd01777.

## Waves

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| links | AFJ8, JNL15 | Opus | `web/diya-gl.co.uk/public/sw.js`, `pwa.js`, a new first script, the five pages, `scripts/build-diya-gl-bundle.mjs`, `app/templates-1/`, `template-trees.test.js`, `deploy.yml` |
| car | CAR1 | Opus | `web/diya-gl.co.uk/public/shell.js`, `entry-forms.js`, `edits.js`, `products/`, `app/lib/book-checks.js`, `book-checks/se.js`, `taxi.js` and a new Company file, `app/bin/write-sweep-set.js` |
| vat | UKF29 | Opus | `app/lib/derivations/vat-return.js`, `app/lib/flat-rate-scheme.js` |
| loan | UKF18 | Opus | `app/lib/accounts-facts.js`, `account-classes.js`, `book-checks/ltd.js` |
| tax | UKF2, UKF1 | Opus | `app/lib/derivations/company-tax.js` |
| source | UKF41 | Sonnet | the spreadsheets site's `lib/analytics.js`, `company-lookup.js`, `company-register.js` |

State: on prod since 2026-12-26 07:16Z (PR #274, `838df0553`).

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| view | UKF3, then `visual-review` of the filing view with a first period and of the forms that CAR1 changes, at 1440, 390 and 320, light and dark | Sonnet | `web/diya-gl.co.uk/public/shell.js`, `filing-view.js` |

State: on prod since 2026-12-26 07:16Z (PR 274, `838df0553`). The browser proofs pass on ci and prod: a returning browser opens a `#book=` link on 1.2.125, a first VAT period of four months opens with its lines, a £10,000 car claims £1,800 or £600, the old template address gives 403 and the 24 templates at `/assets/2/` are the repository's. The four generators on the branch built 1,639 files, all as committed. Next: the Excel sweep of the 60 workbooks in the spreadsheets checkout's `target/excel-sweep-838df0553` (`excel.sh --sweep`), then npm 1.2.125.

### submit

**W1** (starts with spreadsheets W1, from `main` with the two commits of `claude/venture-recordings`)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| filing | UKF14, UKF7 | Opus | `web/public/companies-house/file*.page.js`, `companies-house-form-page.js`, `companies-house-held-filing.js`, `companies-house-gateway-poll.js`, the seven Income Tax pages |
| receipts | UKF15 | Sonnet | `receipts.page.js`, `receipts.html`, `receipt-kind.js` |
| wording | UKF12, UKF13, UKF10 | Sonnet | `index.html`, `index.page.js`, `catalog-service.js`, `submit.catalogue.toml`, `bundles.page.js`, `ct600-fields.js`, `accounts-page-lines.js` |
| assistant | AFJ7 | Sonnet | `scripts/build-mcp-help-index.mjs`, `mcp/lib/help-tools.js`, `help-index.json` |
| source | UKF41 | Sonnet | `web/public/lib/analytics.js` |

State: landed on `claude/walrus-w01`; UKF7 is 245f46ee7.

**W2** (starts on `npm pack` of spreadsheets W1; the pin moves to npm before the push)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| accounts | the pin, UKF31 with UKF18's half, UKF1's half | Opus | `package.json`, `mcp/package.json`, `mcp/server.json`, `microEntityAccountsFromResults.js`, `companyBookResults.js`, `company-books-fill.js`, `companyFormEntries.browser.test.js` |
| vat-link | UKF29's half, UKF3's half, UKF4, CAR1's half | Sonnet | `mcp/lib/hosted-filing-link.js`, `mcp/lib/hosted-write-tools.js`, `web/public/lib/vat-whole-return.js`, `mcpPrepareVatReturn.behaviour.test.js` |

State: landed. The rehearsal of the pin on the packed engine passed every test (22,661 unit and system, 1,140 mcp, 276 browser files), and the pin changes 17 files, named in `target/walrus/pin-files.md`. The full test run on 9aa5438bf passed, but for stale tests, ten lint errors and two files over the size limit; all are corrected. `ct600-fields.js` and `company-accounts-fields.js` now share the fields, and the pin is 7d2fbeb9f. The last full run passed: 22,673 unit and system, 1,140 mcp, 5,327 browser, 60 in ten simulator suites, 799 Java, the Docker build and two proxy suites. The ci proofs passed on `ci-set2`: `submitVat`, `mcpHosted` (5 of 5), `mcpPrepareVatReturn` (2 of 2), and accounts on the Companies House test service with a reload while they waited: submission 0000BO went once, and the second press got a 409 that names it. Merged as 661bd1cfd. The prod proofs passed at 11:25Z to 11:30Z: a director's loan with no term fills both company forms within one year, and an arrival with `googsrc=ai-uk` stores nothing before consent and `google` and `ai-answer` after it (the released pages, with stand-ins for the API); the assistant's connection on prod answers a first VAT period of 1 June to 30 September with £700 in box 1, £80 in box 4 and £620 to pay, its link opens the VAT form with that return, and the filing view on diya-gl.co.uk shows the nine boxes with their lines. Nothing was filed. Open: JNL15, AFJ7. The guide's pictures follow with the videos of `claude/venture-recordings`.

**W3 (look wave)**: `visual-review` of the receipts, home, bundles and confirmation statement pages, English and Welsh, at 1440, 390 and 320, light and dark; the guide's pictures that show a changed page. State: landed (bd80e3fd1, 432f8bcca, 8f50a2bae). The guide's pictures follow the pin.

`i18n/cy.toml`, `web/public/lib/books-bundle.js`, the help index, the Welsh pages and `web/public/submit.bundle.js` are registry or generated files: each batch adds its own entries, and the integrator joins and builds them.

## Gates

- The gates run split across the idle workers, one part to a worker, on the integrator's newest head, so that both repositories are ready before the sweep.
- spreadsheets: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`; `diya-gl/parity.sh`. **No file of `app/templates/` and no package differs from `main`.** A task that would change one stops and leaves the set. A change in `app/lib/` starts the four package generators on `main`, so each runs first on the branch with `skip-commit`, and its log names no changed workbook. `app/lib/provenance-data.js` is stamped on the laptop before the push.
- submit, each wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches: VAT, the company suites, `diyaGlBehaviour`, `mcpPrepareVatReturnBehaviour`, and the Income Tax suites of the pages that UKF7 changes.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour` and `fileMicroEntityAccountsBehaviour`, one at a time.

## The push

1. **spreadsheets.** One pull request. ci proofs: the four `generate-` runs above; a browser that visited ci.diya-gl.co.uk before the push opens a `#book=` link first time after it; a first VAT period of four months opens in the filing view with its lines; a £10,000 car typed on the Self Employed page claims £1,800, and £600 over 50g/km; `/assets/templates/ltd/Financialaccounts.xlsx` gives 404 and `/assets/2/` gives 200. `/auto-merge`. Prod proofs: the same.
2. **The Excel sweep** opens the 37 workbooks that the engine writes and those of a book with a car, because no package changed. It needs the operator's Mac unlocked for about five minutes and closes every open workbook, so it runs when the operator says that the Mac is free, at about 10:30Z. The workbooks are written and ready before that. Its `excel-sweep` mark publishes diya-gl 1.2.125. Wait until npm serves the version.
3. **submit**, gated before the sweep on the packed build of the same commit, then with the pin on npm's 1.2.125: the package's files are compared with the packed build, and `npm test` runs once more before the push. ci proofs: `mcpHostedBehaviour-ci`, `submitVatBehaviour-ci`, `mcpPrepareVatReturnBehaviour-ci`, and one company filing on the test service with a reload while it waits.
4. `/auto-merge`. Prod proofs: a director's loan in a book fills the micro-entity form within one year, with nothing filed; the filing view opens from an assistant's link; a page opened with `googsrc=ai-uk` and consent stores `google` and `ai-answer`; Submit's prod download of a Company book as a package works (JNL15).

## After the deploy

- AFJ7's proof: the VAT question of `target/venture/afj/NOTES.md` in ChatGPT at "Instant" (operator's yes of 2026-12-26 for chatgpt.com).
- The assistant directories scan `add_purchase_line` again: CAR1 gives it three optional inputs. After the answer to OAMT7, because an edit can close that appeal.
- TD79's read: `month` and `fbclid` are gone from diya-gl.co.uk's page addresses, which AFJ8 explains.

## When the set branch fails

- spreadsheets: a batch of W1 needs no other, so the one that fails leaves the set. W2 needs `vat` and `car`.
- submit: W1 needs nothing of the spreadsheets release, and goes alone.
