<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_WAVE_SET_CRYSTAL: records and reports, workbook integrity, amended accounts

## Operator assertions (verbatim)

> Please create a new /wave-set but don't board it yet, consisting of PLAN_DIYA_GL_RECORDS_GAPS.md PLAN_WORKBOOK_INTEGRITY.md and PLAN_AMENDED_ACCOUNTS.md

> Drop the open banking provider contract and elements that depend upon it from the product plan then ask again.

(operator, 2026-12-08)

Answers that define the set (operator, 2026-12-08):

| Question | Answer |
|---|---|
| Scope | All three plans, with GLP1, GLP2, GLP3 and GLP6 pulled from `PLAN_DIYA_GL_PRODUCT.md` so every RG task can build |
| AA18 and AA34, the prod launches | In the set: both videos are recorded early, the operator watches them while the set builds, and the launches ride the last submit wave if the operator says go before the push |
| New hosted connector tools | Each joins `PROD_HOSTED_TOOL_NAMES` with its feature; AA32's two join at AA34 |
| RG3 and RG8 designs | `/plan-review-loop` on each design, then its build starts in the next wave with no stop for the operator |

## Status

Defined 2026-12-08. Held: no row goes on `NEXT.md`, no label is written and no worker builds ahead until the operator says start. It starts after cascade is on `main` in both repositories.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment and one prod deployment for each repository. The cloud workers build and gate; the laptop coordinates, signs, records the videos and runs the proofs that need AWS, SSO or Excel.

## Before wave 1

1. `/plan-review-loop` on `PLAN_DIYA_GL_RECORDS_GAPS.md` and `PLAN_WORKBOOK_INTEGRITY.md`. Neither has had a review.
2. `/refine` boards every row below on `NEXT.md` with its `**Wave set**: crystal` label, checks each file list against `origin/main`, and fixes a batch whose files collide.
3. The design pass (below) starts on the first day, beside spreadsheets W1.

## The set

| Repository | Rows | From |
|---|---|---|
| spreadsheets | 37 | RG1 to RG22 (engine halves), GLP1, GLP2, GLP3, GLP6, WI0 to WI10 (spreadsheets parts), RG22's `link-hosts.js` |
| submit | 17 | the hosted halves of the RG rows, RG19, RG15, RG21 and RG22 server parts, WI0 and WI11 (submit parts), AA17, AA18, AA21, AA24, AA32, AA33, AA34 |
| private, beside | 6 | WI0 and WI11 (private parts), WI6 (`excel.sh` sweep), WI12, WI13, OWB1 |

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
| s1-payroll | RG12 | Sonnet | `app/lib/paye-report.js`, `app/lib/payslips-*.js` |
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
| u1-books-copy | AA33 (FAQ, scene script, guide), AA24's FAQ sentence | Sonnet | `web/public/faqs.toml`, `videos/start-company-books.json`, `web/public/guide.page.js` |

State: pending. When W1 is gated, the laptop records AA17 and AA33 on the simulator and uploads both unlisted, so the operator can watch them (OAA3, OAA5) while the set builds.

**W2**

| Batch | Rows in order | Model | Files owned |
|---|---|---|---|
| u2-read | hosted read tools for RG1, RG2, RG5, RG6, RG7, RG13, RG16, RG11; RG22's `open_book_link` | Sonnet | `mcp/lib/hosted-tools.js`, `web/public/mcp.html`, the tool counts |
| u2-write | hosted write tools for RG3b (the event log on every hosted edit), RG10, RG8, RG17 `import_statement`, RG18 `match_lines` and `suggest_labels` | Sonnet | `mcp/lib/hosted-write-tools.js`, the books API's delete warning |
| u2-link | RG22 Submit route and signed URL | Sonnet | a new books link function, its API route, `app/bin/server.js` |
| u2-history | RG20 account versions to and from git or `.diya-gl-history/` | Sonnet | the book versions functions |

State: pending.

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

**W5, the look wave**: AA17's publish entry and chapters; `npm run video:walkthrough`; the site screenshots; `visual-review`; `ui-ux-pro-max` on the guide screenshots of the amend journey, the start-books journey and `mcp.html`; the public flip of both videos by `video-publish` after the launch.

State: pending.

## Beside (private repository)

WI0 (the `tools/books` tests), WI11 (`labels.toml` names the sign), WI12, WI13 and WI6's `excel.sh` sweep mode run at any time. OWB1 runs on the laptop once cascade's diya-gl release is on npm.

## Gates

| Branch | Gates |
|---|---|
| spreadsheets wave | the router's `npm test` on the integrator's head; T3 and T4 on the fixture exports from W2 |
| spreadsheets set | the router's full suite, T3 and T4 for ltd, se, bst and taxi, then `excel.sh` sweep mode over every package and a fresh export on the laptop |
| submit wave | the gates split across workers (`gate-unit`, `gate-java`, `gate-browser`, `gate-lint`, `gate-sim` for the suites the wave reaches); the docker build on the laptop |
| submit set | the same, with all 42 simulator suites split across every free worker, and the Welsh proof |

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

## After the deploy

- AA20 and AA35, the spreadsheets copy, in the next spreadsheets PR.
- A `verify-snapshot` run on a new export of DIY Accounting Limited's book: every finding of `PLAN_WORKBOOK_INTEGRITY.md` reads `FIXED`.
- AA12's polls, when the XML team answers.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose rows need nothing after it. In spreadsheets, W1 and W2 stand alone. In submit, W1 stands alone, and W2 needs the spreadsheets release. The waves after the prefix start the next set from the new `main`.
