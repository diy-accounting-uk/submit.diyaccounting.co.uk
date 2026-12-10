<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE_SET_CRYSTAL: records and reports, workbook integrity, amended accounts

## Operator assertions (verbatim)

> Please create a new /wave-set but don't board it yet, consisting of PLAN_DIYA_GL_RECORDS_GAPS.md PLAN_WORKBOOK_INTEGRITY.md and PLAN_AMENDED_ACCOUNTS.md

> Drop the open banking provider contract and elements that depend upon it from the product plan then ask again.

> Please plan all remaining 7 SSWn tasks into the crystal wave set.

> Add these to crystal: CT38 AL45 VCAP1

(operator, 2026-12-08)

> Add the good fits and COST7f to crystal and re-run /wave-set against its own tasks to organise the waves with these new additions.

(operator, 2026-12-09; the good fits: GAP17, GAP18, LOOK1, LOOK2, COST5b, CT36)

Answers that define the set (operator, 2026-12-08):

| Question | Answer |
|---|---|
| Scope | All three plans, with GLP1, GLP2, GLP3 and GLP6 pulled from `PLAN_DIYA_GL_PRODUCT.md` so every RG task can build |
| AA18 and AA34, the prod launches | In the set: both videos are recorded early, the operator watches them while the set builds, and the launches ride the last submit wave if the operator says go before the push |
| New hosted connector tools | Each joins `PROD_HOSTED_TOOL_NAMES` with its feature; AA32's two join at AA34 |
| RG3 and RG8 designs | `/plan-review-loop` on each design, then its build starts in the next wave with no stop for the operator |

## Status

On prod (2026-12-10). Spreadsheets: PR #241 merged as 8e76f7bed (00:41Z); diya-gl 1.2.114 published by `publish-diya-gl.yml` run 48448210093 on main 2a1cdfca0 after the `excel-sweep` status (1306 workbooks clean, private cae684e). Submit: PR #935 merged as 42ca648af (07:22Z); prod deploy run 48494975781; prod runs prod-42ca648. The ci proofs passed on ci-set1 and ci-set2, and the prod proofs passed: 54 hosted tools, equal to `hostedToolNames('prod')`; AA18's FAQ, availability and Amend; AA34's link and the routes of AA23 and AA29; GAP17's and GAP18's fills with nothing filed. Left, each a `NEXT.md` row: RG22's prod proof (the operator's), COST5b's proof (2026-12-11), DSF3's destroy of a ci set, CT36's third screenshot, OWB1 with `verify-snapshot`, and the look wave (AA17, AA33, LOOK2). Parked to the next set by the operator (2026-12-10): RG19's Submit part and COST7f. AA20 and AA35 are ready in `PLAN_AMENDED_ACCOUNTS.md`; AA12 waits for the XML team.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment and one prod deployment for each repository. The cloud workers build and gate; the laptop coordinates, signs, records the videos and runs the proofs that need AWS, SSO or Excel.

## Before wave 1

1. `/plan-review-loop` on `PLAN_DIYA_GL_RECORDS_GAPS.md` and `PLAN_WORKBOOK_INTEGRITY.md`. Neither has had a review.
2. `/refine` checks each boarded row's file list against `origin/main` and fixes a batch whose files collide.
3. The design pass (below) starts on the first day, beside spreadsheets W1.

## The set

| Repository | Rows | From |
|---|---|---|
| spreadsheets | 44 | RG1 to RG22 (engine halves), GLP1, GLP2, GLP3, GLP6, WI0 to WI10 (spreadsheets parts), RG22's `link-hosts.js`, SSW1 to SSW5, SSW11, SSW12 (the diya-gl defects cascade's reviews found) |
| submit | 27 | COST5b, COST7f, LOOK1, LOOK2, GAP17, GAP18, CT38, AL45, VCAP1, SSW4's test expectation after the release, the hosted halves of the RG rows, RG19, RG15, RG21 and RG22 server parts, WI0 and WI11 (submit parts), AA17, AA18, AA21, AA24, AA32, AA33, AA34 |
| private, beside | 7 | WI0 and WI11 (private parts), WI6 (`excel.sh` sweep), WI12, WI13, OWB1; CT36 after the prod deploy |

GLP6 builds the statement importer (S1 and S4) in W2; RG4's import log follows it in W3; RG17 adds the Excel format and the import log entry in W4. They were one row; the split breaks the cycle GLP6, RG4, RG17 (refine, 2026-12-09). RG18 builds on GLP1's stored match.

RG15 is the connectors the customer holds the keys for: a Stripe restricted key, the customer's own PayPal app, supplier bills from the customer's mailbox. A Stripe app needs Stripe's marketplace review, so it waits for a later set (test 4).

RG12 keeps the P11D figures for 2026-27 and the CIS figures. The P60 is `PLAN_MICRO_PAYROLL.md` PR5's, and from 6 April 2027 benefits in kind go through payroll.

Left out:

| Row | Test | Reason |
|---|---|---|
| AA12 | 4 | waits for the Companies House XML team's review of 000096 to 000099 |
| AA20, AA35 | 1 | spreadsheets copy that says revised accounts and new books are on prod; it follows the prod deploy |
| GLP4, GLP5, LDG1 to LDG12, SUB1, SUB2 | — | not in the operator's scope |

## Design pass (docs on `main`, beside spreadsheets W1)

| Design | Model | Writes | Then |
|---|---|---|---|
| RG3 audit history: event log, `remove_line` as a reversal, period close and reopen, approval marks | Opus | a design section in `PLAN_DIYA_GL_RECORDS_GAPS.md` | `/plan-review-loop`; RG3b builds in W2 |
| RG8 partnership and LLP book types | Opus | a design section in `PLAN_DIYA_GL_RECORDS_GAPS.md` | `/plan-review-loop`; RG8 builds in W3 |
| WI3 recalculation and WI4 link graph | Opus | design sections in `PLAN_WORKBOOK_INTEGRITY.md` | `/plan-review-loop`; builds in W2 |

State: done. RG3 and RG8 are reviewed sections of `PLAN_DIYA_GL_RECORDS_GAPS.md` (`5ce55955e`); WI3 and WI4 are reviewed sections of `PLAN_WORKBOOK_INTEGRITY.md`.

## Waves: spreadsheets

The book schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/`, `app/lib/diya-gl-schema.js`) and the edit functions (`app/lib/diya-gl-edits.js`) belong to one schema batch in each wave. A schema change of a row in another batch rides in that wave's schema batch as its own commit. The integrator merges the rows, the laptop signs.

**W1** (base: `origin/main` after cascade)

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s1-wi-tests | WI0 (spreadsheets), WI1, WI2, WI5 | Sonnet | `app/lib/workbook-integrity.js`, the new detection and T1, T2, T5 tests, the fixture books |
| s1-schema | GLP1, GLP3, RG10, RG13 (the project tag field) | Opus, then Sonnet, Sonnet, Haiku | the schema, `diya-gl-schema.js`, `diya-gl-edits.js`, the new match module |
| s1-ledger | RG1 | Sonnet | `app/lib/book-queries.js`, a new ledger reports module |
| s1-dla | RG6 | Sonnet | `app/lib/diya-gl-edits-ltd.js`, a new director's loan module |
| s1-payroll | SSW2, RG12 | Sonnet | `app/lib/paye-report.js`, `app/lib/payslips-*.js`, the SE Employee sheet writer |
| s1-se | SSW1 | Sonnet | `app/products/se/writes.js`, `app/lib/calculators/se.js`; its `app/lib/xlsx-exporter.js` change rides here (W2's WI rows own `cached-values.js` and `product-workbook.js`, not the exporter) |
| s1-roll | SSW11, SSW12, SSW4 | Sonnet | `app/lib/diya-gl-roll-forward.js`, `app/lib/diya-gl-loader.js`, `app/lib/accounts-facts.js`; a loader change of s1-schema rides here as its own commit |
| s1-checks | SSW3, SSW5 | Sonnet | `app/lib/book-checks/ltd.js`, `app/lib/ixbrl-summary-book.js` |
| s1-link | RG22 (spreadsheets half) | Haiku | the diya-gl.co.uk `link-hosts.js` and its test |

State: gated 09f5e5e (router GREEN on the same tree: unit 193, calc, browser 53; the bare smoke.sh engine stamp mismatch is on main). diya-gl 1.2.114 packed from 09f5e5e is on the submit branch `claude/crystal-pin-09f5e5e` for submit W2.

**W2**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s2-wi-fix | WI7, WI9, WI10, WI8, WI14 (the faults WI3 found) | Sonnet | `app/lib/cached-values.js`, `app/lib/product-workbook.js`, the regenerated packages last |
| s2-wi-recalc | WI3, WI4 | Sonnet | `scripts/recalc-set.sh`, the T3 and T4 tests, the `test.yml` jobs |
| s2-schema | RG3b | Sonnet, two agents | the schema, `diya-gl-edits.js`, every edit function's event, the migration |
| s2-import | GLP6 | Opus | a new statement import module and the bank presets |
| s2-ageing | RG2, RG13 (the project cost report) | Sonnet | the ledger reports module of RG1 |

State: landed on `claude/crystal-w01`: RG2, RG13, GLP6 and cedar's chain at 198250a4f (gated f70462d); the WI chain WI7, WI9, WI10, WI8, WI3, WI4, WI14 at 3d027d4b0 (router GREEN on that tree). The rest of W2 comes with the combined head below.

**W3**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s3-schema | RG8 (its schema change, first: s3-llp merges it before its tests), RG4, RG14, GLP2, RG9 | Sonnet, Sonnet, Opus, Sonnet, Sonnet | the schema, `diya-gl-edits.js`, the import log, `documents/` |
| s3-llp | RG8 (book types, profit shares, SA800 figures) | Opus | `app/lib/diya-gl-new-book.js`, the calculators |
| s3-recon | RG5, RG7 | Sonnet | new reconciliation and management report modules |
| s3-history | RG20 | Sonnet | a new history module and the `diya-gl` CLI command |

State: built. Every row of W3 to W5 is on blizzard's combined head b82490cbf (W1, W2, cedar's chain, blizzard's chain with RG7, dynamo's chain with RG15, RG18, RG21 and its cash fix; router GREEN 8cd0a65cc). apex merges it with the review fixes of mistral, nadir, pinnacle, granite, fusion, husky, linden and iota and SSW13, then runs the set's router.

**W4**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s4-match | RG18 | Opus | the match module of GLP1, the label file |
| s4-asat | RG16 | Sonnet | the report entry points, the workbook export date |
| s4-sources | RG15 (engine) | Opus | a new connectors module |
| s4-import | RG17 (the Excel format and the import log entry) | Opus | the W2 statement import module and its tests |
| s4-monthend | RG21 (engine) | Sonnet | a new month-end checks module |

State: built; see W3.

**W5**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s5-packs | RG11 | Opus | a new packs module |
| s5-documents | RG19 (engine: folder import, invoice fields) | Opus | a new document intake module |
| s5-deferred-tax | SSW13 (the operator's choice, 2026-12-09) | Sonnet | `app/lib/calculators/ltd.js`, its tests, the Company examples |
| s5-release | WI6 (spreadsheets: the release waits for a clean `excel.sh` sweep) | Sonnet | `publish-diya-gl.yml` |

State: built; see W3.

## Waves: submit

Submit W1 builds on `origin/main`; W2 onwards needs the diya-gl release of this set. Until the release, a worker pins a package packed from the spreadsheets set branch, as cascade did, and the pin is replaced by the npm version when the row lands.

**W1**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u1-revise | AA24 | Sonnet | `web/public/lib/accounts-revision.js`, the two accounts forms' browser tests |
| u1-mcp | AA32 | Sonnet | `mcp/lib/accounts-tools.js`, `mcp/lib/server.js`, `mcp/README.md` |
| u1-paypal | WI0 (submit), WI11 | Sonnet | `mcp/lib/finance/paypal-statement-lines.js` and its tests |
| u1-books-copy | AA33 (FAQ, scene script, guide), AA24's FAQ sentence, CT38 | Sonnet | `web/public/faqs.toml`, `videos/start-company-books.json`, `web/public/guide.page.js`, the guide browser test |
| u1-ops | AL45, VCAP1 | Sonnet | `lifecycle.toml`, `app/functions/security/securityLakeNightly.js`, `.github/workflows/video-capture.yml` and their tests |
| u1-cost | COST5b (COST7f parked to the next set, operator 2026-12-10) | Sonnet | `EcrStack.java` and `EcrStackTest.java`; `AnalyticsStack.java`, `AnalyticsNames.java`, `SubmitApplication.java`, `scripts/copy-lake.sh`, the copy job in `deploy-environment.yml` |
| u1-walkthrough | LOOK2 | Sonnet | `scripts/video-walkthrough.js` and `app/unit-tests/scripts/videoWalkthrough.test.js`; the images are rebuilt in the next set's look wave |

State: gated fddd58b (the commits after eb2167d: unit 18639, mcp 696, lint with its one fix on fddd58b; browser 3388, the Companies House and VAT simulator suites on aa8e85d). Before that, gated eb2167d. Gates on 9c881ad: unit (npm test 18637, mcp 696), java-lint (maven 732, ESLint ratchets), browser (3376 passed), the VAT, Companies House and MCP simulator suites, and the Welsh proof; the two faults they found (the hidden-content locator after CT38, one Spotless hunk) are fixed on eb2167d. RG22's Submit route (u2-link) and LOOK1 (u2-record) were built early and landed here. After the gate, on the wave (head aa8e85de6): AA17's and AA33's videos, uploaded unlisted (ids in `publish.json`; the operator said go on 2026-12-09), and two fixes the recordings found (the Companies House pages say simulator on the simulator; an accounts receipt names its period).

**W2**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u2-read | hosted read tools for RG1, RG2, RG5, RG6, RG7, RG13, RG16, RG11; SSW4's `mcp/test/small-company-accounts.test.js` expectation | Sonnet | `mcp/lib/hosted-tools.js`, `web/public/mcp.html`, the tool counts, that test |
| u2-write | hosted write tools for RG3b (the event log on every hosted edit), RG10, RG8, RG17 `import_statement`, RG18 `match_lines` and `suggest_labels` | Sonnet | `mcp/lib/hosted-write-tools.js`, the books API's delete warning |
| u2-link | RG22 Submit route and signed URL, then `open_book_link` as its own commit (it needs the signing function) | Sonnet | a new books link function, its API route, `app/bin/server.js`; the `open_book_link` entry rides as a commit the integrator merges after u2-read |
| u2-accounts | GAP17, then GAP18 | Sonnet | a new fixture book under `fixtures/diya-gl/` with a provision, a long-term debtor, deferred tax and an intangible asset, its rolled copy, the small company cases in `behaviour-tests/companiesHouse/`, `behaviour-tests/steps/behaviour-companies-house-accounts-steps.js` |
| u2-record | LOOK1 | Sonnet | `web/public/hmrc/vat/viewVatReturn.page.js`, its unit and browser tests, its `i18n/cy.toml` entries |

State: every submit row of W2 to W4 is merged on anvil's integration on pin4 (`claude/crystal-pin4-b82490c`, diya-gl packed from b82490cbf): u2-link, u2-read (RG1, RG2, RG6, RG7, RG13, RG16, RG11), u2-write (RG3b, RG8, RG10, RG17, RG18), GAP17, GAP18, LOOK1, u3-server (RG15, RG19), u3-schedule (RG21), u3-history (RG20), u4-guidance, u4-launch. Early gate on 7a6cb786c: unit 18686 and mcp 753, Java 734, all 47 simulator suites, browser 3391 with one test fix, lint fixed. Gated 6f47589cb (anvil's head after RG17, RG20, RG19, the lint fixes and the browser test fix): unit 18726 and mcp 771, browser 3393, lint clean, the MCP hosted, DIYA-GL, micro-entity, Companies House and due list simulator suites, ./mvnw clean verify 736. Gated 9e8656780 (RG19's ci inbox integrated): unit 18726, mcp 771, browser 3393, Java 736, lint, all 47 simulator suites. Left before the push: anvil's revert of RG19's submit part and COST7f, then the pin swap to the released diya-gl 1.2.114 and a gate.

GAP17 and GAP18 come after the release pin, because GAP18's rolled book needs SSW11's openings (spreadsheets W1) and GAP17's book reads the lines SSW4 and SSW5 correct. LOOK1 is in W2 because u1-books-copy's text rows edit `i18n/cy.toml` in W1.

**W3**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u3-server | RG15 (`connect_source`, `pull_source`, the consent store); RG19's submit part parked to the next set (operator 2026-12-10) | Opus | the new Lambdas, their CDK stacks, `hosted-write-tools.js` |
| u3-schedule | RG21 (server schedule, alert, `month_end_status`) | Sonnet | its Lambda and schedule; its CDK change rides in u3-server as its own commit |
| u3-history | RG20 account versions to and from git or `.diya-gl-history/` | Sonnet | the book versions functions |

ApiRoutesStack holds about 495 of its 500 CloudFormation resources (garnet, RG22, 2026-12-09); RG22's routes went to ApiStack. W3's new routes go to ApiStack or a new routes stack, never ApiRoutesStack.

State: merged on anvil; see W2.

**W4**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u4-guidance | the assistants paragraph in `PROD_HOSTED_INSTRUCTIONS`, `find_help` and `book_format` entries (after RG17 to RG22) | Sonnet | `mcp/lib/hosted-tools.js` instructions, the help index |
| u4-launch | AA18, AA21, AA34; AA32's two tools join the prod list | Sonnet | `web/public/submit.catalogue.toml`, `scripts/build-mtd-calendar.mjs`, `web/public/terms.html`, the landing page, `.pa11yci.prod.json` |

State: merged on anvil (AA18, AA34, AA21, the guide heading test); see W2. Both videos stay unlisted.

**W5, the look wave, moves to the next set** (operator, 2026-12-09, to save about 3 to 4 hours before the push). It holds AA17's publish entry and chapters; `npm run video:walkthrough` for every published video, with LOOK2's builder; the generators that copy `publish.json`; the site screenshots; `visual-review`, with LOOK2's frames and LOOK1's record page; `ui-ux-pro-max` on the guide screenshots of the amend journey, the start-books journey and `mcp.html`; the public flip of AA17's and AA33's videos after the launch. Until then the guide images and site screenshots stay as they are and both videos stay unlisted.

State: not in crystal.

## Beside (private repository)

WI0 (the `tools/books` tests), WI11 (`labels.toml` names the sign), WI12, WI13 and WI6's `excel.sh` sweep mode run at any time. OWB1 runs on the laptop once cascade's diya-gl release is on npm.

State: WI0 and WI11 (private parts), WI12 and WI13 landed on the private repository's `main` (6f28ae3); WI6's sweep mode landed (2e0cba1) and its sweep of every package ran clean (cae684e); OWB1 is left.

## Gates

| Branch | Gates |
|---|---|
| spreadsheets wave | the router's `npm test` on the integrator's head; T3 and T4 on the fixture exports from W2 |
| spreadsheets set | the router's full suite, T3 and T4 for ltd, se, bst and taxi, then `excel.sh` sweep mode over every package and a fresh export on the laptop |
| submit wave | the gates split across workers (`gate-unit`, `gate-java`, `gate-browser`, `gate-lint`, `gate-sim` for the suites the wave reaches); the docker build on the laptop |
| submit set | the same, with all 42 simulator suites split across every free worker (GAP17's and GAP18's cases among them), and the Welsh proof |

## The push

1. **Spreadsheets.** Push `claude/crystal-set` with `SKIP_PUSH_TESTS=1`, one PR, `/watch`, `/auto-merge`. `publish-diya-gl.yml` releases the package once `excel.sh` sweeps clean (WI6). The diya-gl.co.uk site deploy carries RG22's link host.
2. **Submit pins the release**, replacing the packed package of each row.
3. **Submit.** Push `claude/crystal-set`, one PR, `/watch`, the ci proofs, `/auto-merge`, the prod deploy, the prod proofs.

ci proofs (run without asking; the set's start approves them):
- `npm run test:mcpHostedBehaviour-ci` lists the new tools and runs one read and one write of each kind;
- RG22: a signed link opens a ci test book on diya-gl.co.uk and fails after it expires;
- RG15: a Stripe sandbox restricted key pulls payouts into a ci test book, and the import log records it;
- RG21: the schedule runs on a ci test book and raises its alert;
- AA24 and AA32: the register list and the book from the register for a known company on ci.

prod proofs:
- the prod connector lists the new tools, with AA32's two only if AA34 launched;
- AA18: the FAQ entry shows, `filings.html` offers Amend on an accepted receipt, the availability table says production;
- AA34: the activity is listed, the page opens, the routes of AA23 and AA29 answer;
- RG22: a signed link opens a book from the operator's own account.
- GAP17 and GAP18: the small company page on prod fills the four new lines, both prior-year columns and the prior employee count from the fixture books, filing nothing (Cognito native on, then off; approved by the operator, 2026-12-09).
- COST5b: a day after the environment deploy, the four ECR repositories hold 60 images or fewer.

## After the deploy

- CT36: the third screenshot, of the guide's `company-tax-return-scope` section that CT38 keeps, into `../private.diyaccounting.co.uk/hmrc/ct/evidence/CT36-scope/`, then the tick in `PLAN_HMRC_CT_APPROVAL.md`.
- AA20 and AA35, the spreadsheets copy, in the next spreadsheets PR.
- A `verify-snapshot` run on a new export of DIY Accounting Limited's book: every finding of `PLAN_WORKBOOK_INTEGRITY.md` reads `FIXED`.
- AA12's polls, when the XML team answers.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose rows need nothing after it. In spreadsheets, W1 and W2 stand alone. In submit, W1 stands alone, and W2 needs the spreadsheets release. The waves after the prefix start the next set from the new `main`.
