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

Defined 2026-12-08; grown by GAP17, GAP18, LOOK1, LOOK2, COST5b, COST7f and CT36 on 2026-12-09 (operator). Held: no row goes on `NEXT.md`, no label is written and no worker builds ahead until the operator says start. It starts after cascade is on `main` in both repositories.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment and one prod deployment for each repository. The cloud workers build and gate; the laptop coordinates, signs, records the videos and runs the proofs that need AWS, SSO or Excel.

## Before wave 1

1. `/plan-review-loop` on `PLAN_DIYA_GL_RECORDS_GAPS.md` and `PLAN_WORKBOOK_INTEGRITY.md`. Neither has had a review.
2. `/refine` boards every row below on `NEXT.md` with its `**Wave set**: crystal` label, checks each file list against `origin/main`, and fixes a batch whose files collide.
3. The design pass (below) starts on the first day, beside spreadsheets W1.

## The set

| Repository | Rows | From |
|---|---|---|
| spreadsheets | 44 | RG1 to RG22 (engine halves), GLP1, GLP2, GLP3, GLP6, WI0 to WI10 (spreadsheets parts), RG22's `link-hosts.js`, SSW1 to SSW5, SSW11, SSW12 (the diya-gl defects cascade's reviews found) |
| submit | 27 | COST5b, COST7f, LOOK1, LOOK2, GAP17, GAP18, CT38, AL45, VCAP1, SSW4's test expectation after the release, the hosted halves of the RG rows, RG19, RG15, RG21 and RG22 server parts, WI0 and WI11 (submit parts), AA17, AA18, AA21, AA24, AA32, AA33, AA34 |
| private, beside | 7 | WI0 and WI11 (private parts), WI6 (`excel.sh` sweep), WI12, WI13, OWB1; CT36 after the prod deploy |

Merged rows: GLP6 and RG17 are one statement importer (RG17's formats are GLP6's S1 and S4 plus Excel). RG18 builds on GLP1's stored match.

RG15 is the connectors the customer holds the keys for: a Stripe restricted key, the customer's own PayPal app, supplier bills from the customer's mailbox. A Stripe app needs Stripe's marketplace review, so it waits for a later set (test 4).

RG12 keeps the P11D figures for 2026-27 and the CIS figures. The P60 is `PLAN_MICRO_PAYROLL.md` PR5's, and from 6 April 2027 benefits in kind go through payroll.

Left out:

| Row | Test | Reason |
|---|---|---|
| AA12 | 4 | waits for the Companies House XML team's review of 000096 to 000099 |
| OAA3, OAA5 | 4 | the operator watches the two videos; the launches wait on them |
| AA20, AA35 | 1 | spreadsheets copy that says revised accounts and new books are on prod; it follows the prod deploy |
| GLP4, GLP5, LDG1 to LDG12, SUB1, SUB2 | — | not in the operator's scope |

## Design pass (docs on `main`, beside spreadsheets W1)

| Design | Model | Writes | Then |
|---|---|---|---|
| RG3 audit history: event log, `remove_line` as a reversal, period close and reopen, approval marks | Opus | a design section in `PLAN_DIYA_GL_RECORDS_GAPS.md` | `/plan-review-loop`; RG3b builds in W2 |
| RG8 partnership and LLP book types | Opus | a design section in `PLAN_DIYA_GL_RECORDS_GAPS.md` | `/plan-review-loop`; RG8 builds in W3 |
| WI3 recalculation and WI4 link graph | Opus | design sections in `PLAN_WORKBOOK_INTEGRITY.md` | `/plan-review-loop`; builds in W2 |

State: pending.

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

State: pending.

**W2**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s2-wi-fix | WI7, WI9, WI10, WI8 | Sonnet | `app/lib/cached-values.js`, `app/lib/product-workbook.js`, the regenerated packages last |
| s2-wi-recalc | WI3, WI4 | Sonnet | `scripts/recalc-set.sh`, the T3 and T4 tests, the `test.yml` jobs |
| s2-schema | RG3b | Sonnet, two agents | the schema, `diya-gl-edits.js`, every edit function's event, the migration |
| s2-import | GLP6 with RG17 | Opus | a new statement import module and the bank presets |
| s2-ageing | RG2, RG13 (the project cost report) | Sonnet | the ledger reports module of RG1 |

State: pending.

**W3**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s3-schema | RG4, RG14, GLP2, RG9, RG8 (its schema change) | Sonnet, Opus, Sonnet, Sonnet, Sonnet | the schema, `diya-gl-edits.js`, the import log, `documents/` |
| s3-llp | RG8 (book types, profit shares, SA800 figures) | Opus | `app/lib/diya-gl-new-book.js`, the calculators |
| s3-recon | RG5, RG7 | Sonnet | new reconciliation and management report modules |
| s3-history | RG20 | Sonnet | a new history module and the `diya-gl` CLI command |

State: pending.

**W4**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s4-match | RG18 | Opus | the match module of GLP1, the label file |
| s4-asat | RG16 | Sonnet | the report entry points, the workbook export date |
| s4-sources | RG15 (engine) | Opus | a new connectors module |
| s4-documents | RG19 (engine: folder import, invoice fields) | Opus | a new document intake module |
| s4-monthend | RG21 (engine) | Sonnet | a new month-end checks module |

State: pending.

**W5**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| s5-packs | RG11 | Opus | a new packs module |
| s5-release | WI6 (spreadsheets: the release waits for a clean `excel.sh` sweep) | Sonnet | `publish-diya-gl.yml` |

State: pending.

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
| u1-cost | COST5b, then COST7f | Sonnet | `EcrStack.java` and `EcrStackTest.java`; `AnalyticsStack.java`, `AnalyticsNames.java`, `SubmitApplication.java`, `scripts/copy-lake.sh`, the copy job in `deploy-environment.yml` |
| u1-walkthrough | LOOK2 | Sonnet | `scripts/video-walkthrough.js` and `app/unit-tests/scripts/videoWalkthrough.test.js`; the images are rebuilt in W5, not here |

COST7f builds only when POST1's COST7 line has passed (Cost Explorer from 2026-12-09); until then u1-cost carries COST5b alone and COST7f joins the next wave that starts after the proof.

State: pending. When W1 is gated, the laptop records AA17 and AA33 on the simulator and uploads both unlisted, so the operator can watch them (OAA3, OAA5) while the set builds.

**W2**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u2-read | hosted read tools for RG1, RG2, RG5, RG6, RG7, RG13, RG16, RG11; RG22's `open_book_link`; SSW4's `mcp/test/small-company-accounts.test.js` expectation | Sonnet | `mcp/lib/hosted-tools.js`, `web/public/mcp.html`, the tool counts, that test |
| u2-write | hosted write tools for RG3b (the event log on every hosted edit), RG10, RG8, RG17 `import_statement`, RG18 `match_lines` and `suggest_labels` | Sonnet | `mcp/lib/hosted-write-tools.js`, the books API's delete warning |
| u2-link | RG22 Submit route and signed URL | Sonnet | a new books link function, its API route, `app/bin/server.js` |
| u2-history | RG20 account versions to and from git or `.diya-gl-history/` | Sonnet | the book versions functions |
| u2-accounts | GAP17, then GAP18 | Sonnet | a new fixture book under `fixtures/diya-gl/` with a provision, a long-term debtor, deferred tax and an intangible asset, its rolled copy, the small company cases in `behaviour-tests/companiesHouse/`, `behaviour-tests/steps/behaviour-companies-house-accounts-steps.js` |
| u2-record | LOOK1 | Sonnet | `web/public/hmrc/vat/viewVatReturn.page.js`, its unit and browser tests, its `i18n/cy.toml` entries |

State: pending.

GAP17 and GAP18 come after the release pin, because GAP18's rolled book needs SSW11's openings (spreadsheets W1) and GAP17's book reads the lines SSW4 and SSW5 correct. LOOK1 is in W2 because u1-books-copy's text rows edit `i18n/cy.toml` in W1.

**W3**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u3-server | RG19 (inbound address per book, `attach_document`, `book_inbox_address`), RG15 (`connect_source`, `pull_source`, the consent store) | Opus | the new Lambdas, their CDK stacks, `hosted-write-tools.js` |
| u3-schedule | RG21 (server schedule, alert, `month_end_status`) | Sonnet | its Lambda and schedule; its CDK change rides in u3-server as its own commit |

State: pending.

**W4**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u4-guidance | the assistants paragraph in `PROD_HOSTED_INSTRUCTIONS`, `find_help` and `book_format` entries (after RG17 to RG22) | Sonnet | `mcp/lib/hosted-tools.js` instructions, the help index |
| u4-launch | AA18, AA21, AA34; AA32's two tools join the prod list | Sonnet | `web/public/submit.catalogue.toml`, `scripts/build-mtd-calendar.mjs`, `web/public/terms.html`, the landing page, `.pa11yci.prod.json` |

State: pending. u4-launch builds only on the operator's go after OAA3 and OAA5; without it, the launches start the next set.

**W5, the look wave**: AA17's publish entry and chapters; `npm run video:walkthrough` for every published video, with LOOK2's builder; the generators that copy `publish.json` (`build-mtd-calendar.mjs`, `build-filing-pages.mjs`, `build-static-content.mjs`, `build-marketing-site.mjs`, `build-welsh-pages.mjs`); the site screenshots; `visual-review`, with LOOK2's frames and LOOK1's record page; `ui-ux-pro-max` on the guide screenshots of the amend journey, the start-books journey and `mcp.html`; the public flip of both videos by `video-publish` after the launch.

State: pending.

## Beside (private repository)

WI0 (the `tools/books` tests), WI11 (`labels.toml` names the sign), WI12, WI13 and WI6's `excel.sh` sweep mode run at any time. OWB1 runs on the laptop once cascade's diya-gl release is on npm.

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
- RG19: a message to a ci test book's inbox address attaches its document;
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
- COST7f: the old lake bucket and its copy job are gone, and `verify-analytics-pipeline.yml` passes on prod.

## After the deploy

- CT36: the third screenshot, of the guide's `company-tax-return-scope` section that CT38 keeps, into `../private.diyaccounting.co.uk/hmrc/ct/evidence/CT36-scope/`, then the tick in `PLAN_HMRC_CT_APPROVAL.md`.
- AA20 and AA35, the spreadsheets copy, in the next spreadsheets PR.
- A `verify-snapshot` run on a new export of DIY Accounting Limited's book: every finding of `PLAN_WORKBOOK_INTEGRITY.md` reads `FIXED`.
- AA12's polls, when the XML team answers.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose rows need nothing after it. In spreadsheets, W1 and W2 stand alone. In submit, W1 stands alone, and W2 needs the spreadsheets release. The waves after the prefix start the next set from the new `main`.

## Row briefs: the SSW rows

The seven diya-gl defects that cascade's reviews found. They left `NEXT.md` when the operator planned them into this held set (2026-12-08); they go back on the board with the set's other rows when it starts. SSW1 and SSW2 change what the Self Employed writer puts in the workbooks, so the SE packages and the pinned example regenerate in their batch.

- [ ] **SSW1. The Self Employed writer pairs an in-year disposal with an asset row by declaration order.** Found by blizzard (roll-forward-fixes, 2026-12-08): a plant disposal can land on a motor row. Do: pair a disposal with its own asset (by asset id or class) in the SE writer, the engine and the exporter (`app/products/se/writes.js`, `app/lib/calculators/se.js`, `app/lib/xlsx-exporter.js` in `../spreadsheets.diyaccounting.co.uk`), with a LibreOffice test of a book that disposes of a plant asset beside a motor asset. Gate: the router's `npm test` with `PASS`. **Source**: blizzard's report on `claude/blizzard-roll-forward-fixes` (ca0ce712f); out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: spreadsheets.

- [ ] **SSW2. The Self Employed Employee sheet takes an employee's leaving date.** Found by blizzard (2026-12-08): the SE writer and engine put no leaving date on the Employee sheet, so an employee's payroll run never ends. Do: write the book's leaving date to the Employee sheet and stop the engine's payslips after it, with a test of an employee who leaves mid-year. Gate: the router's `npm test` with `PASS`. **Source**: blizzard's report (ca0ce712f); out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets.

- [ ] **SSW3. The intangible register check compares cost net of VAT for a VAT-registered company.** Found by cedar (ct-intangibles, 2026-12-08): `book-ltd-intangible-register-matches` compares the register cost with the gross 5802 purchase, while the package capitalises the net for a VAT-registered company, so goodwill costing 2,500.00 bought as a standard-rated 3,000.00 purchase raises a false warning. Do: compare against the net amount when the book is VAT registered, with a test of each VAT state. Gate: the router's `npm test` with `PASS`. **Source**: cedar's report on `claude/cedar-ct-intangibles` (3e2e99038); out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: spreadsheets.

- [ ] **SSW4. A bank loan's part due within one year files as other creditors.** Found by flint (GAP17, 2026-12-08): the engine's accountsFacts reads all of TrialBalance EJ41 as leases within one year, but roll forward also puts a bank loan's within-one-year part in EJ41, so Precision Code's 11350 loan part files as other creditors. Do: split EJ41 by its source (the lease register, the loan register) in accountsFacts (`app/lib/accounts-facts.js` in `../spreadsheets.diyaccounting.co.uk`), with a test of a book holding a lease and a loan; then submit's `mcp/test/small-company-accounts.test.js` expectation follows in the release pin change. Gate: the router's `npm test` with `PASS`. **Source**: flint's GAP17 report on `claude/flint-gap17` (a4fd1ec0f); out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets, submit.

- [ ] **SSW5. A micro-entity's provisions read from its filed iXBRL become long-term creditors.** Found by flint (GAP17, 2026-12-08): `readBookSource` (iXBRL to a summary book) files provisions as creditors after one year, so the book derives creditorsAfterOneYear 300 and no provisions. Do: map the provisions tag to the book's provisions (`app/lib/ixbrl-summary-book.js` in `../spreadsheets.diyaccounting.co.uk`), with a test from a micro-entity document holding a provision. Gate: the router's `npm test` with `PASS`. **Source**: flint's GAP17 report on `claude/flint-gap17` (a4fd1ec0f); out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: spreadsheets.

- [ ] **SSW11. Roll forward drops the opening balances GAP17's lines need.** Found by flint (look wave, 2026-12-08): `roll_forward` or the loader leaves out the openings for share capital not paid, long-term debtors, provisions, deferred tax, intangible cost and amortisation, so a rolled book fills none of them. Do: carry each into the new year's openings in `app/lib/diya-gl-roll-forward.js` and the loader (`../spreadsheets.diyaccounting.co.uk`), with a roll-forward test of a book holding all six. Gate: the router's `npm test` with `PASS`. **Source**: flint's look wave review, `docs-out/look-w03.md` on `claude/flint-look-w03` (411cf33db), with screenshot paths; out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: spreadsheets.

- [ ] **SSW12. A rolled book's prior-year creditors split disagrees with the old year's close.** Found by flint (look wave, 2026-12-08): micro creditors within and after one year read 49,137 / 58,000 against the old year's 60,487 / 46,650, and small prior other creditors read 0 against 11,350. Do: make the rolled `priorYear` creditors equal the closing year's split (the engine's roll forward and accountsFacts in `../spreadsheets.diyaccounting.co.uk`), with a test that rolls the Precision Code book and compares both columns. Related: SSW4. Gate: the router's `npm test` with `PASS`. **Source**: flint's look wave review, `docs-out/look-w03.md` on `claude/flint-look-w03` (411cf33db), with screenshot paths; out of cascade by the operator's rule, planned into crystal by the operator (2026-12-08). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets.

## Row briefs: CT38, AL45, VCAP1

Moved here from `NEXT.md` by the operator (2026-12-08); they go back on the board with the set's rows when it starts. CT36's third screenshot follows CT38 on prod. Alarm #931 stays open until AL45 is on prod.

- [ ] **VCAP1. A video capture records only on an environment its scene script lists.** Found 2026-12-08: `video-capture.yml` dispatched from `main` with `environment-name` left at `(auto)` resolves to prod whatever the script says (`normalise` step, line 143), so `file-micro-entity-accounts` (`environments: ["ci"]`) ran against prod (run 48154634296); it stopped at the company lookup because the test company is not on the live register, and filed nothing. Companies House videos record on ci or the simulator, never on prod. Do: `(auto)` takes the script's first listed environment, and the capture fails at once when the chosen environment is not in the script's `environments`, with a unit test of the resolution for a ci-only, a simulator-only and a prod script. Gate: the workflow tests and actionlint. **Source**: run 48154634296. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.

- [ ] **CT38. The guide drops its "Which Company Tax Returns Submit files" section when the page loads.** Found taking CT36's evidence (2026-12-08): `web/public/guide.html` serves the section `company-tax-return-scope` between the `generated:ct600-scope` markers, but after the guide's script runs, `document.getElementById("company-tax-return-scope")` is null on prod, so a reader never sees it and `guide.html#company-tax-return-scope` lands nowhere. Do: keep the generated section when `web/public/guide.page.js` renders the journeys (or render it from the same list), with a browser test that loads `guide.html#company-tax-return-scope` and reads the two lists; then CT36's third screenshot. Gate: the guide browser tests. **Source**: CT36's evidence run on prod-39ad5c9. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.

- [ ] **AL45. The prod ACM certificate's lifecycle entry alarms inside ACM's own renewal window (alarm #931).** `prod-env-lifecycle-days-remaining` fired on 2026-12-08 01:21Z: `lifecycle.toml` (line 37) holds `ACM Certificate (*.submit.diyaccounting.co.uk, prod)` with `end_date = "2027-02-06"` and the default `alarm_days` 60. Read 2026-12-08: the certificate is in use by the API's load balancers, `RenewalEligibility` ELIGIBLE, DNS validation SUCCESS for all three names, last renewal SUCCESS (2026-07-24), so ACM renews it on its own from 60 days out; the us-east-1 certificates end 2027-03-10 to 2027-05-17. No fault in the certificate: the alarm window overlaps ACM's renewal window. Do: give the ACM entry `alarm_days = 30` with a comment (inside ACM's 60-day managed renewal, so the alarm means a renewal failed), as the local certificate's entry does for certbot; and have `app/functions/security/securityLakeNightly.js` (line 364) read `NotAfter` from ACM for an entry whose `current` is an ACM ARN, so `end_date` never goes stale after a renewal. Tests: the nightly's unit test for an ACM entry. Alarm #931 clears on the next nightly after the change deploys. **Source**: alarm #931. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.

## Row briefs: COST5b, COST7f, LOOK1, LOOK2, GAP17, GAP18, CT36

Moved here from `NEXT.md` by the operator (2026-12-09); they go back on the board with the set's rows when it starts.

- [ ] **COST5b. The ECR lifecycle keeps at most 60 images in each repository.** `infra/main/java/co/uk/diyaccounting/submit/stacks/EcrStack.java` (line 128) has three rules: untagged after a day, the newest `ENVIRONMENT_IMAGES_KEPT` (50) `env-` images, then the newest `IMAGES_KEPT` (60) of any image. ECR never lets a lower-priority rule expire an image that a higher-priority rule selects, so rule 3 counts only the application images, and a repository holds up to 50 environment images plus 60 application images. Read at 2026-12-08 23:01Z: prod-env-ecr 56, prod-env-ecr-us-east-1 83 (51 `env-observability-ue1`, 32 commit tags), ci-env-ecr 70 and ci-env-ecr-us-east-1 90. Make rule 3 keep the application images the comment means (ten, so 50 + 10 = 60): rename `IMAGES_KEPT` to `APPLICATION_IMAGES_KEPT` at 10 with its comment, and change `infra/test/java/co/uk/diyaccounting/submit/stacks/EcrStackTest.java` (line 122) to hold the sum at 60. Gates: `./mvnw clean verify`. Proof: a day after the environment deploy of the merge, all four counts are 60 or less (`aws ecr describe-images --repository-name <repo> --query 'length(imageDetails)'`; prod with the SSO profile, ci with `diya-submit-ci`). **Source**: POST1's COST5 line, 2026-12-08. **Owner**: Claude Code. **Model**: Sonnet. **Size**: 2 files.

- [ ] **COST7f. The old lake bucket is retired after the proof.** Brief: `PLAN_LAKE_ACCOUNT_v4.md` COST7f (the old bucket emptied and removed by its stack, the copy job and script removed). The operator approved the removal on 2026-12-07: the session runs it when the proof holds. **Blocked on**: the plan's Proof section item 6, Cost Explorer from 2026-12-09 (POST1's COST7 line); item 3 passed (`verify-analytics-pipeline.yml` prod run 47807111139, 2026-12-07). **Source**: `PLAN_LAKE_ACCOUNT_v4.md` (COST7's plan after three review rounds, 2026-12-06; operator: "Move the lake to its own account"). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: submit.

- [ ] **LOOK1. The VAT return record shows no empty "Finalised" value.** HMRC's view-return response carries no `finalised`, so `web/public/hmrc/vat/viewVatReturn.page.js` (line 451) prints "Finalised: —" under Declaration on every return read back from HMRC (screenshot `web/public/videos/submit-return/record-12.webp`, the submit-return video at its "Your record" scene). Take the value from the stored submission receipt for the period when one exists, and leave out the "Finalised" sentence when none exists; keep `i18n/cy.toml` and `npm run build:welsh` in step. Gates: the page's unit and browser tests with a case for each source; `visual-review` on the record page. **Source**: `visual-review` of the re-published walkthroughs, 2026-12-08. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files.

- [ ] **LOOK2. Each walkthrough frame shows what its caption says.** `scripts/video-walkthrough.js` takes one frame per captioned step, and 32 of the 90 frames built on 2026-12-08 miss their caption. Some frames come before the step's action and repeat the page before it (`view-liabilities/liabilities-form-1.webp` and `-2`, the same in view-payments and view-penalties). Some come after the next step's result (`file-micro-entity-accounts/company-lookup-3.webp`, `result-0.webp`, the same in file-small-company-accounts; `submit-return/submit-form-0.webp`, `record-8.webp`, `authorise-submit.webp`, a spinner where the caption names HMRC's grant page). Some pairs are byte-identical (`submit-return/record-8` and `record-9`, `file-small-company-accounts/result-6` and `result-9`). The cursor covers the figure the caption names in `submit-return/submit-form-2` to `-8` and in each accounts video's `submit.webp`. Two frames clip at the crop edge (`file-micro-entity-accounts/result-7.webp`, `short-file-micro-entity-accounts/result.webp`). The short accounts frames show no period or company number where the caption names one (`short-file-micro-entity-accounts/accounts-form.webp`, `short-file-small-company-accounts/company-lookup.webp` and `profit-and-loss.webp`). Fix the frame choice in the builder (the frame at the end of the step's action, the cursor moved off the named field, duplicates dropped), or the scene script where the frame is right and the step is wrong. Then build again (`npm run video:walkthrough -- --id <entry id>`) and run `visual-review` on the result. All paths are under `web/public/videos/`. **Source**: `visual-review` of the re-published walkthroughs, 2026-12-08. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files and the rebuilt images.

- [ ] **GAP17. An accounts filing from a book carries a provision, a long-term debtor, deferred tax and an intangible asset.** The code is on prod (PR #934, 101145d28). No test files such a book: the behaviour suites file `fixtures/diya-gl/precision-code-ltd`, which has none of the four lines, and 101145d28 added only a provision typed into the form. Do: add a fixture book under `fixtures/diya-gl/` with the four lines, and a small company case in a `behaviour-tests/companiesHouse/` suite that fills from it (`fillAccountsFormFromBook`), checks the four fields and files to acceptance on the simulator lane. Then fill the small company page on prod from the same book, filing nothing, and check the four fields; the operator approved Cognito native sign-in on prod for it on 2026-12-09 (`npm run test:enableCognitoNative -- prod`, the check, then `npm run test:disableCognitoNative`). **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_CASCADE.md` "The push" steps 5 and 7. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files.

- [ ] **GAP18. A rolled book fills both prior-year columns, the profit and loss and the employee count included.** The code is on prod (PR #934, d75747396), with unit and browser tests only. The simulator suite fills the prior-year balance sheet from a book; nothing fills the prior-year profit and loss or the prior employee count. Do: roll a fixture book forward (`roll_forward`), and add a small company case that fills from the rolled book, checks both prior-year columns and the prior employee count, and files to acceptance on the simulator lane. Then fill the small company page on prod from that book, filing nothing, and check the same fields; the operator approved Cognito native sign-in on prod for it on 2026-12-09 (on for the check, off after). **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_CASCADE.md` "The push" steps 5 and 7. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files.

- [ ] **CT36. Record the evidence that the site says which Company Tax Returns Submit files.** The code is on `main` (cairn, PR #919): one list, `CT600_FILES` and `CT600_NOT_FILED` in `app/services/ct600Scope.js`, feeds the `ct600Scope` fold of `web/public/companies-house/fileCompanyTaxReturn.html` (line 40), the guide's `company-tax-return-scope` section (`web/public/guide.html`, between the `generated:ct600-scope` markers, line 5307) and the "Submit does not file" list of `web/public/hmrc-company-tax-return-service-closed.html` (line 150), all through `scripts/build-filing-pages.mjs`; `app/unit-tests/services/ct600Scope.test.js` ties the list to the refusals. What is open is the evidence `PLAN_HMRC_CT_APPROVAL.md` CT36 names: one screenshot of each of the three pages on prod (https://submit.diyaccounting.co.uk/companies-house/fileCompanyTaxReturn.html with the fold open, https://submit.diyaccounting.co.uk/guide.html#company-tax-return-scope, https://submit.diyaccounting.co.uk/hmrc-company-tax-return-service-closed.html), taken with Playwright at 1280 wide, saved in `../private.diyaccounting.co.uk/hmrc/ct/evidence/CT36-scope/` with a `README.md` naming the commit and the date; then tick CT36 in the plan. CT37's release record cites it. Model: Haiku. Repository: private. Two of the three screenshots are taken on prod-39ad5c9 (private 174ccae, `hmrc/ct/evidence/CT36-scope/`). **Blocked on**: CT38 (in wave set crystal, held), because the guide's own section is removed when the page loads. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_CASCADE.md` row briefs (boarded by the operator, 2026-12-07). **Owner**: Claude Code. **Model**: Haiku.
