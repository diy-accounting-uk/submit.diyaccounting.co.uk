<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: solstice

**The workbooks: a closed list** (operator, 2026-12-23: "I don't want you adding complexity to stable spreadsheets", then "keep all 14"). The set changes existing cells only: private use on every asset, the value carried forward after it, those assets kept apart from the pool, the sale of an asset with no tax value left, the six loss cells of `SE Full`, the Company's box 160, `Apr!N5` of the Self Employed Purchases, the rounding of the `TrialBalance` totals, the Basic Sole Trader's ceased-before date, and the labels. Out: DGU21, the reverse charge column (NMK22), the land depreciation column, the Flat Rate change inside a quarter, and the Help links in the workbooks. kelp proves the list cell by cell against `main` before the push.

## Operator assertions (verbatim)

> /wave-set PLAN_PRODUCT_USABILITY.md + PLAN_OPS_DMARC_REPORTS.md + TD69 + TD70 + TD71 + TD75 + TD72 + SEC18 + TD73 + TD62 + TD74 + TD66 (operator, 2026-12-23)

The operator's answers of 2026-12-23, each to a question of this set:

- DMARC check: "Daily (Recommended)".
- The filled example workbooks and the donation page: "No, download at once (Recommended)".
- A receipt's link, when the account and the browser both hold the book and the browser's copy has unsaved changes: "Ask each time".
- The course videos, after their recordings pass the review: "Yes, publish them to your YouTube channel without asking again".

## Status

defined 2026-12-23, approved 2026-12-23 (the operator's `/collab-loop solstice`), on two pull requests. Spreadsheets: pull request #268 merged 2026-12-23 18:28Z (7fa3b35aa); on prod since 18:44Z with every proof of step 2 passed (179 pages, 139 page tests, eight example zips, `diyaGlBehaviour-prod`). The corrected packages are on the download page since 20:22Z and diya-gl 1.2.122 is on npm since 20:12Z. Submit: pull request #1001 merged 2026-12-23 19:45Z (b2a9427f5) and on prod since 20:31Z as prod-b2a9427, with every job of its release and the proofs of step 5 passed. The second pull request, #1002 (TD73, BMN7, VPB1 to VPB4), merged 2026-12-23 22:28Z (d4b628276) with its ci proofs passed: `mcpHostedBehaviour-ci`, and TD66's poll, which answered 500 in 103 ms after a forced worker failure. It is on prod since 23:21Z as prod-d4b6282, with the proofs of step 7 passed: `find_help` answers from the ladder pages, every `/watch/` address answers, and 0.1.9 of the assistant server opens the current book. DMR2's email was proved by the ci run of 2026-12-24 07:00Z. The videos have their own track in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_OPS_VIDEO_PUBLISHING.md` ("Move the videos to their own track"), and the third Submit pull request, #1003 (EDG9, TD62, DGU20), is on prod since 2026-12-24 02:38Z as prod-fab6d84. Left: DMR2, whose correction the run of 2026-12-25 07:00Z proves. DMR3 follows on `NEXT.md` in no set, and the course videos are BMN9 there.

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment for each repository, and one more of each for Submit's second pull request. Only a set branch is pushed. Spreadsheets goes first, because Submit pins the diya-gl release that it makes, reads the help pages that it publishes, and serves its pages under `/accounting/`.

Estimate: 24 hours from the start to Submit on prod, then about 6 hours for the videos. The chain that sets it is the 19 tasks of the batches that own `public/shell.js`, one after another, then the two pushes in order.

## The set

The briefs are in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_USABILITY.md` and `PLAN_OPS_DMARC_REPORTS.md`; TD and SEC tasks are on `NEXT.md`.

- **spreadsheets, one pull request (33 tasks):** DGU3 to DGU15, DGU17, DGU20 to DGU23, NMK20, NMK22, NMK27, NMK28, BMN3, BMN4, BMN6, BMN12 to BMN16, LDF1, EDG5, TD72; and its parts of NMK23, NMK24, NMK29, BMN5, SEC18 and TD71.
- **submit, one pull request (11 tasks):** BMN7, BMN8, BMN17, NMK25, DMR1, DMR2, TD62, TD66, TD73, TD74, TD75; and its parts of NMK23, NMK24, NMK29, BMN5, SEC18 and TD71.
- **After the deploy:** EDG9, DMR3, and the runs of TD62 and TD75. BMN9 and BMN10 left the set on 2026-12-24 (operator): they are on `NEXT.md`, after BMN8.

Left out:

| Task | Reason |
|---|---|
| DGU19 | waits for GLP14 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md` |
| DGU27 | waits for AIP4 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` |
| NMK26 | waits for NMK11 of `PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md` |

## Waves

`public/` is `web/diya-gl.co.uk/public/` in spreadsheets. A browser test belongs to the batch whose task names it.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| steps | DGU9, DGU10 | Sonnet | `public/shell.js`, `public/data.js`, `public/products/bst.js`, `taxi.js`, `taxi-forms.js`, `taxi-takings.js`, `taxi-views.js`, `app/products/bst.js`, `app/products/taxi.js`, `app/products/ltd/checks/admin-filing.js` |
| styles | EDG5 | Sonnet | `public/diya-gl.css`, `bst.css`, `se.css`, `ltd.css`, `taxi.css`, `taxi-views.css`, `embedded.css`, `scripts/build-diya-gl-bundle.mjs` |
| settle | DGU3 | Opus | `app/lib/book-checks.js`, `public/products/ltd-ledger.js`, `public/products/se.js`, `app/test/settlement-helpers*.test.js` |
| templates | TD72, LDF1, NMK22 | Opus | `app/templates/` (every workbook), `app/lib/calculators/ltd.js`, `app/lib/xlsx-exporter.js`, `app/products/se*`, the rest of `app/products/ltd/`, `examples/` |
| manuals | BMN13 | Opus | the guides (`app/templates/*/*.md`), their `*.anchors.toml`, `guides/help-videos.json`, the reference registry |
| download | BMN14, items 1 to 4 | Sonnet | `download.html`, `lib/download-submit-step.js`, `lib/docs-download.js`, `docs/manifest.json`, `donate.template.html`, `lib/donate-page.js`, `scripts/build-donate-page.mjs`, `spreadsheets.css` |
| period | DGU23, NMK23's picture builder | Sonnet | `public/summary-entry.js`, `public/bundle-resources.js`, `app/bin/build-workbook-screenshots.js` |
| upkeep | SEC18, TD71 | Sonnet | `package.json`, `package-lock.json`, `web/browser-tests/diya-gl-embedded.browser.test.js` |

From 2026-12-23 04:10Z four workers change `public/shell.js` at the same time, each in its own functions, because one task of the chain takes about an hour: apex the entries grid (DGU5 to DGU8), linden the header and the save status (DGU12, DGU13), dynamo the figures and the checks list (NMK24, DGU11), husky the forms and the filing dialog (DGU15, DGU17). jetty joins them. DGU22 follows DGU8; the words batch follows all four, but for NMK28, NMK20 and items 7 to 9 of NMK29, which everest builds from 05:00Z. A workbook is a binary file and does not merge, so one batch owns all of them in a wave. A change that LDF1 needs in `app/products/bst.js` or `taxi.js` rides in steps. State: building since 2026-12-23 00:55Z from 66c7c0a45 (spreadsheets workers): steps apex, styles dynamo, settle husky, templates fusion, manuals kelp, download mistral, period linden, upkeep everest; integrator jetty. TD71 landed as 66c7c0a45, DGU23 as 0b6ab92d4, TD72 as e92f409ac, DGU9 as 38e5dbf84, NMK23's builder as 877d40577, LDF1 as 7e73bc9ce, BMN14 (items 1 to 4) as 95f0c1f0c, DGU10 as 889bc7d80, DGU3 as b87116f71, BMN13 as 2e011b6b6, DGU4 (W2) as f7747795c, the check messages as d24d3bad8, EDG5 as 04cae6ec4, BMN3 (W2) as 303a7bd85 (jetty's trees), the roll forward as 5683a3b05 with the held assets' allowance as bc6edf92c, SEC18 as 2a5f57298 and eb98541ef, DGU5 (W2) as a952db0dd, DGU12 (W3) as 51c3cdd71, NMK24's part (W3) as b5dce1518, NMK28 (W6) as 775f02ced, the figures' minus signs and money boxes as 596949ad5, DGU15 (W5) as d5a9cc01e, the articles' clean-up as a196d45fd, NMK20 (W6) as 2a66e2970, DGU6 (W2) and DGU7 (W3) as ff8b97054 and 0aa893f24, the quick entry's messages as 65e242e80, mistral's asset dates, whole pounds and land as a464980a9, BMN12 as ee0692afb, NMK22 as 2a9203e87, the Flat Rate Scheme's reader as 9031c58b8, LDF1's three leftovers as a964386ef, BMN15 as 087e5f417, the written workbooks' figures and dates as 376992c61, private use on every asset as 29ff6f970. Left for the next set from the loss review: box 73.4 of the full return, boxes 24.1, 25.1 and 25.2 of the short return, and a field for losses brought forward in the Basic Sole Trader, Taxi Driver and Company records. From the cash basis (DGU21): no stock adjustment, equipment as an expense when it is paid for, and a payment mark in the Taxi Driver workbook. From the journal form (DGU22): a new company book has no asset, liability or capital account, so no accrual or prepayment can be posted; a VAT filing locks no bank line and no journal; the form does not offer the day that a journal reverses on. From its review: a line taken out by a reversal cannot be imported again, an import has no undo of its own after a reload, the form does not say that a Company package takes 300 journal lines or that a journal on a sales account moves no VAT box. The whole gate passed on ff8b97054 (jetty: infra, unit, calc, 1,231 browser tests); what landed after it has its own tests, and the last head runs the gate again. Two integrators since 2026-12-23 04:50Z, because the two groups share only `playwright.config.js`: jetty merges the DIYA-GL pages (DGU13 and DGU17 next), and kelp the spreadsheets site (the share tags, landed as 9b30591fb). BMN4 (W2) is 388a8ec7b, BMN16 (W3) 232b5ab9c and DGU9's follow-on 01b74f9ab. A Basic Sole Trader line on diya-gl.co.uk cannot be changed to paid: the person removes it and enters it again. everest's `changeLinePayment` (c64eb6e9, on the dropped `everest-dgu21` branch) does it with no workbook change. The VAT form (garnet, 12eed8030): in Welsh at 320 px the period list cuts the end of the period; a refused link's panel says "filled nothing" and then "Nothing filled" to a visitor with no sign-in; the first card's refusal looks like the caption over it; no test proves that the receipt scrolls clear of the cookie banner. The privacy page does not name three stored things (dusk, 6d1b63b57): the mark of an accepted Company Tax Return, with its UTR and period, which has no end date; a Companies House filing in progress, 100 days; a message in a dead-letter queue, with the filing and its HMRC access token, up to 14 days. The workbooks, which change only on the operator's yes to a list of cells (fusion, 80c3dfa42): an asset sold in the year is relieved twice when the pool is under 1,000. Recalculated on Basic Sole Trader (fusion, 9bda09043): a value of 900, sold for 100, is a loss of 800; `SE Short!O80` claims 800 and `D85` a further 738. The cells are `SE Short!D85` of Basic Sole Trader, Taxi Driver and Self Employed, and `SE Full!O144`; the last three are read, not run. It is on `main` too. The note on the Company's `CorporationTax` sheet says that only the Small Profits Rate is applied and to work out Marginal Relief by hand; the sheet works it out, so a person who follows the note takes the relief twice (kelp, b81fa6709). The pages of diya-gl.co.uk (jetty, 9eb3d2afe): the Self Employed calculator leaves May's payslip blank when the first employee is not paid in May; a chart with 5301 and no 5900 finds no account for tools; `extract_book`, `report` and `packs` give the file system's text for a year with no rates; a new company book has no asset, liability or capital account, so a journal cannot accrue. The Self Employed asset schedule (jetty, 5eb13d53b): a written workbook takes 20% VAT out of every asset bought in the year, also a zero-rated or exempt one, and one under 2,000 on the Flat Rate Scheme (`app/products/se/writes.js`, `netOfVat`). Assets of 4,100 net are held as 3,916.67. It is a workbook figure, so it waits for the operator's yes. From the looks (DGU20; `../private.diyaccounting.co.uk/engineering/submit/evidence/solstice/look-pages-sole.md`, "Left"): paste refuses a plain sheet of date, detail and amount; the checks and a figure's lines print entry numbers such as `NEW-0002`; on a phone the add button floats over the last words.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| lines | DGU4, DGU5, then DGU6 | Sonnet, then Opus | `public/shell.js`, `index.html`, `edits.js`, `data.js`, `company-book.js`, `diya-gl.css`, the `newBook` and `emptyState` parts of `public/products/*.js` |
| packages | BMN15 | Sonnet | `app/templates/` with the Basic Sole Trader guides, `app/lib/calculators/se.js`, `se-derivations.js`, `bst.js`, `app/lib/diya-gl-new-book.js`, `app/lib/book-checks/se.js`, `app/lib/package-builder.js`, `app/lib/guide.js` |
| help | BMN3, BMN4 | Sonnet | `app/lib/manual.js`, `app/lib/help-page.js`, `app/lib/product-pages.js`, `app/bin/build-manuals.js`, `spreadsheets.css`, the new landing pages |

State: on prod (PR #268).

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| phone | DGU7, DGU12, then DGU8 | Sonnet, then Opus | `public/shell.js`, `headlines.js`, `edits.js`, `diya-gl.css`, `paste-lines.js` (new) |
| labels | NMK24's part | Sonnet | `public/summary-entry.js`, `public/filing-link.js`, `public/products/se.js`, `se-forms.js`, `ltd-forms.js` |
| search | BMN16, then BMN12 | Sonnet | `app/bin/build-knowledge-base.js`, `app/data/knowledge-base-search.toml`, `app/lib/knowledge-base.js`, `lib/kb-search.js`, the articles, `app/lib/help-page.js`, the guides, the deploy step that writes the example zips |

DGU12 also takes the rest of F11 (two slices named "Other", the ring of an empty book, the month chart's scale) and the hidden chart table that makes the taxi Summary 353 px wide at 320. State: on prod (PR #268).

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| frame | DGU11, then DGU13 with BMN14's item 5 | Opus | `public/shell.js`, the five pages, `public/products/*.js`, `cloud.js`, `diya-gl.css` |
| ladder | BMN5, then BMN6 | Sonnet | `guides/ladder/` (new), the guides' pictures and their links, `app/lib/help-page.js` |

BMN5 captures with Submit's tooling (`scripts/collabora-sheet-host.js`) from the ladder workbooks that this branch's engine writes: `npm pack` in `diya-gl/`, installed in a Submit worktree. Its scene scripts land in submit W2 course. State: building. The eight picture sets are taken from jetty's join 32a37fe93; kelp builds BMN6's pages and linden replaces the manuals' old pictures, both from 2026-12-23 13:25Z.

**W5**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| forms | DGU15, DGU17, then DGU22 | Sonnet, then Opus | `public/shell.js`, `public/products/*.js`, `edits.js`, `submit-handoff.js`, `app/lib/diya-gl-new-book.js`, `diya-gl.css` |

State: on prod (PR #268).

**W6**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| words | DGU14, NMK20, NMK27, NMK28, NMK29's DIYA-GL part | Sonnet; NMK20 Opus | `public/shell.js`, `public/products/*.js`, `cloud.js`, `autosave.js`, `summary-entry.js`, `filing-link.js`, `diya-gl.css`, the five pages, `scripts/example-books.json` |

Two faults of the VAT quick entry, which DGU23's worker found, ride in words: a period that does not end on a month end (`to=2020-04-06`) prints "The book carries no VAT period ending ..." in the boxes panel (`app/lib/derivations/vat-return.js`), and a year after the last tax file (`se-2027-2028`) still prints "cannot read resource". The batch also shows a filed line in the taxi's fare cards (`taxi-takings.js`) as words with no boxes, as the grid does, names the opening bank balance's code in words, puts 16 pixels between two cards that touch (Payroll has three), lets a company's "Brought into the year" card scroll its table alone at 390, as the sole trader's does, and gives the five pages of diya-gl.co.uk and `app/bin/build-diya-gl-spec.js` the five share tags of `app/lib/share-tags.js` (everest's 565febc03 gave them to the spreadsheets site). Not in this set: the 132 articles hold no `datePublished`, image or publisher logo in their Article record, so the structured data check exits 1 on them; the dates need a source (`git log` of the full spreadsheets and archive clones), and the site has no logo file. State: pending.

**W7 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | DGU20; `visual-review` of both modes, the manuals, the ladder and the download pages at 1440, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: on prod (PR #268). DGU20 is done (PR #1009).

### submit

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| upkeep | SEC18, TD71 | Sonnet | `package.json`, `package-lock.json`, `mcp/package.json`, `mcp/package-lock.json`, `web/public/accounting.page.js` |
| workers | TD66 | Sonnet | `app/services/asyncApiServices.js`, the 51 handlers of its brief, a new test |
| client | TD74 (a), then (b) | Opus | `IdentityStack.java`, `SubmitApplication.java`, `ApiRoutes.java`, `ApiRoutesStack.java`, `ApiStack.java`, `AccountStack.java`, `ActivityStack.java`, `DiyaGlStack.java`, `cdk.json`, `appClientResolver.js`, the lookup action and its five workflows, `toggle-cognito-native-auth.js`, `ensure-cognito-test-user.js`, `redeem-test-pass.js`, their tests |
| dmarc | DMR1, DMR2 | Sonnet | `app/lib/dmarcReport.js`, `app/functions/ops/dmarcWeeklyCheck.js`, `app/lib/customerEmailTemplates.js`, `EmailStack.java`, `EmailNames.java`, their tests and fixtures |
| youtube | TD75, item 1 | Sonnet | `scripts/youtube-upload.js`, its test |
| form | NMK23, NMK25 | Sonnet | `web/public/hmrc/vat/submitVat.html`, `submitVat.page.js`, `web/public/lib/vat-statement.js`, `vat-workbook-picture.js`, `web/public/css/forms.css`, `web/public/bundles.html`, `bundles.page.js` |
| pages | NMK29's Submit part | Sonnet | `web/public/css/navigation.css`, `header.css`, `web/public/lib/prior-year-fill.js`, the rates page's source and builder, `web/public/mcp.html`, `web/marketing/marketing.toml`, the videos pages' template |
| guides | BMN17 | Sonnet | `scripts/filing-pages.toml`, `web/public/guide.page.js`, `web/public/lib/guide-journeys.js`, `web/public/spreadsheets.html`, `web/public/faqs.toml` |
| server | TD62, items 3 and 4 | Sonnet | `videos/fixtures/mcp-inspector-config-*.json`, `videos/mcp-cli.json`, `videos/mcp-docker.json`, `videos/books/brickwork-pro-ltd-vat.json` and its writer test |

form, pages and guides append to `i18n/cy.toml`: the integrator joins them and rebuilds. client and dmarc both change counts in `infra/test/java`: each keeps a count in its own commit, named "from -> to". State: building since 2026-12-23 00:55Z from f06053c9a (submit workers): upkeep anvil, workers bugle, client cyclone, dmarc dusk, youtube flint, form garnet, pages harbour, guides indigo, server jasper; integrator kestrel. TD71 landed as f06053c9a, TD75 (item 1) as 7156ecdb0, TD62 (items 3 and 4) as f1e2cccf2, DMR1 as 68b168d14, SEC18 as 4d6369600, NMK23 as 442179465, TD66 as 040a55e8e, BMN17 as 98791b367 (kestrel's tree), NMK29 as 0b64cb93d, DMR2 as 51819d046, TD66's follow-on as 393b9da71, BMN17's links as d35dbbe87. NMK25 as acb1d9bf3 and fb444506e, NMK29's notes as 8c965d836. NMK29's leftovers as 5ae3ab93a, the analytics address as 7f0286291, the DMARC fixes of the review as b6fc7fe3e, NMK23's pictures as 299b2eb4c, TD74 as 1ae21154e and e026d6b7a, NMK24 as 235c576c6 and b8ef76734, the MCP client's lookup as 5cc2bef20, the synths that fail aloud as 4444e2931, two live test steps as f3d7e2493 (left for the next set: `test:all` in `package.json` ends in `|| true`; a ci environment synth with no AWS account stops with a NullPointerException, `IdentityStack.java:557`), NMK25's review fixes as 3b2d3589a. anvil's review of DMR1 and NMK23 found VPD1 (bugle) and the DMARC fixes (anvil); dusk's review of NMK25 and TD66 found FIL1 (dusk) and three faults of NMK25 (garnet). VPD1 and FIL1's VAT commits go to prod ahead of the set (operator, 2026-12-23): VPD2, which bugle builds from `main`; the set then takes the new `main`. Left for this set from VPD2's second review (`../private.diyaccounting.co.uk/engineering/submit/evidence/solstice/review-vat-early.md`, "Later"), after the set has the new `main`: another person's return that reads as this one's in two rare cases, a receipt that waits for its next try and reads as not stored, a missed charge, event or email that leaves no trace for the operator, and two English sentences on the Welsh form. And from the review of the flat-rate guard (`review-flat-rate-guard.md`, the same folder): text such as `n/a` in the rate cell refuses; a business that joined or left the scheme during the year is refused for its standard quarters; the own-spreadsheet card refuses a VAT tab whose box 5 is a penny from boxes 3 less 4, because the workbook does not round. The guard itself goes when Submit pins the library that reads the scheme (dynamo's `flat-rate-read`, TD73). From CT50 (bugle, d6acd713e): no alarm fires when the firewall refuses a filing. The smallest one is a metric filter on the firewall's log group for `OversizedBodyOutsideBookWrite` and a path that starts `/api/v1/`, with an alarm at 1 in 5 minutes. A list of 100 clients on the assistant's codes page is 79 bytes under the 8,192-byte block.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| labels | NMK24's part | Sonnet | `submitVat.html`, `web/public/lib/vat-return-record.js`, the receipt page, `i18n/cy.toml` |
| course | BMN5's scene scripts, then BMN8 | Sonnet | `videos/course-*.json` and the ladder scripts (new), their fixtures |

NMK24's two halves take their labels from one table that both briefs carry. BMN8 records on a worker with ci credentials for the narration, from the workbooks of spreadsheets W1's engine. State: flint writes BMN8's scripts and jasper BMN5's from 2026-12-23 01:00Z, ahead of the wave, because the files are new. Units H, R and Y are on the first wave's branch as 9e2b76760 and 064a9a5e3 (kestrel's tree). BMN5's scripts are 578860be9. Unit K is 6067c7ff4. Before the recordings, on the ladder workbooks that fusion corrects: unit K's journal lesson gains a last step that shows the journals in L7's trial balance, which then balances; and each script runs once whole without narration. The rest is pending.

**W3 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the guide and site screenshots, the marketing pictures; `visual-review` of the VAT form, Bundles, the VAT page, the Spreadsheets page and the header, English and Welsh; `ui-ux-pro-max` | Sonnet | the guide's pictures, the fixes that the review finds |

State: on prod (PR #1001 and PR #1005). The last 131 pictures are on prod since 2026-12-24 14:30Z (PR #1009).

**W4 (release wave, after spreadsheets is on prod and its diya-gl release is on npm)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| release | TD73, to the version that this set released; then BMN7 | Sonnet | `package.json`, `mcp/package.json`, both lock files, the bundle, `rates-data.js`, `mcp/lib/help-index.json`, `videos/fixtures/ladder/`, the tutor lesson |

BMN7 runs `build-mcp-help-index.mjs --fetch`, which reads the published help pages, so it cannot run before. State: on prod (PR #1002).

## Gates

- Each spreadsheets wave branch: `npm test` (the router) with a `PASS` verdict, split by tier, with the browser tier cut by Playwright's `--shard`. A later wave may branch before the gate ends, and takes the gate's fixes before it lands. A worker runs its own gate in parts too, each with its own log (gates and unit, calc, four browser shards, infra), and a part that passed on the same head stands after a container restart: restarts stopped the runs of husky and kelp near their end on 2026-12-23.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. TD66 reaches every suite that calls HMRC, so W1 runs them all.
- The submit set branch, on the laptop: the docker build; then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- The templates: `excel.sh --sweep` on each changed workbook before the spreadsheets push. It closes every open workbook, so the operator hears of it first. Run on 2026-12-23, 15:15Z to 15:29Z, on 49ad61da8: 56 workbooks opened clean (the 8 changed templates, the 24 changed example files, 24 written from the fixture books). It runs again only when a workbook changes.
- `app/lib/provenance-data.js` is stamped from git history, which a worker's shallow clone does not hold: before the spreadsheets push, run `node scripts/build-provenance-data.mjs` on the laptop on the set's head and commit what it changes.
- `diya-gl-embedded` runs against Submit's `main`, because spreadsheets reaches prod some hours before Submit does: every change must work with the Submit that is live then.

## The push

1. **Spreadsheets.** Push `claude/solstice-set` and open one pull request. ci proofs on ci.diya-gl.co.uk and the ci spreadsheets site: a book of each kind started, edited and downloaded; Back and reload; a statement imported; the eight example zips; the search; the ladder pages. No Submit ci set stands then, so `/accounting/` has its proof in `diya-gl-embedded`, and on prod in step 2.
2. `/auto-merge` with `--merge`. Prod proofs: the same list, and `/accounting/` on Submit with a test sign-in: a book opens in Submit's chrome, offline too, and its filing reaches the VAT form. The package generators then commit to `main`. Dispatch them at once: the guides that go live with the merge no longer give the 0.01 way round the sale of an asset with no tax value left, and until the packages are generated again their workbooks still show #VALUE! there. The Self Employed loss correction reaches people with the same run. Every Self Employed package from 2020-21 to 2026-27 has the loss fault, so all seven years are generated, and `SE Full!O179` of each starts with `MAX(` before the next step. The site serves the packages that stood in the repository at its last deploy, and a generator's commit starts no deploy: dispatch `deploy.yml` on `main` after the generators (done 2026-12-23, 20:29Z; `target/solstice/livese.sh` reads the live zips). No article and no entry on the recently updated page is written about a corrected fault (operator, 2026-12-23: "No don't write an article about an old bug."); the page's entry for this release names what is new.
3. **The release.** When all four generators have ended: `excel.sh --sweep` on each workbook that they changed, the commit status `excel-sweep` on the head of `main`, then a dispatch of `publish-diya-gl.yml`. Wait until npm serves the version.
4. **Submit, first pull request** (#1001), beside steps 1 to 3 and merged after step 2: W1 and W2. ci proofs, inside the set's self-destruct delay:
   - TD74: the native sign-in, the MCP and the DIYA-GL suites on ci, and no `ci-env-diya-gl-client`. The environment deploy of this branch removes the client from ci, and a deploy from a branch without TD74 then fails at its lookup: no other Submit branch deploys between that deploy and the merge.
   - TD66: a forced worker failure answers 500 on the first poll after it.
   - DMR1, DMR2: a run of the check with a failing and an unreadable fixture sends one email to the SES simulator. The run is also the first proof of the parser's child process in the Lambda image, so read its log: no `The parser stopped` line for a good report.
   - NMK23, NMK24, NMK25: `submitVatBehaviour-ci` and `bundleBehaviour-ci`.
5. `/auto-merge` with `--merge`. Prod proofs: TD74's client and role are gone; NMK23 to NMK25 and NMK29 read on prod.
6. **Submit, second pull request**, after step 3: W4 (TD73, then BMN7), with VPB1 to VPB4 of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_OPS_VIDEO_PUBLISHING.md` when they are ready. ci proof of TD73: `mcpHostedBehaviour-ci`. As soon as it is on `main`, push the tag `diya-submit-mcp-v0.1.9` (TD62, item 1), because the deploy records again each video whose script changed, and those two need 0.1.9 on npm. Then the registry dispatch (item 2).
7. Prod proofs: BMN7's `find_help` answers from the ladder pages; `npx @diy-accounting-uk/diya-submit@0.1.9` opens the current book.


## After the deploy

- **The analytics address:** one GA4 page view on prod, on each of the two sites, holds no parameter but the campaign tags and click ids. The data collected before holds one VAT number (4 events of one browser on 2026-10-22) and used sign-in and pass codes (`ga4_bq_events`, read 2026-12-23): they stay (operator, 2026-12-23).
- **DMR1, DMR2:** the first daily run on prod reads GoDaddy's report. Then **DMR3**, one pull request in root.
- **The videos** (TD75's item 2, TD62's item 5, EDG9, BMN8's recordings) are the video track of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_OPS_VIDEO_PUBLISHING.md`.
- **EDG5:** once Submit's `tokens.css` with the dark chart colours (a2fec30e7) is on `main`, `--refresh-submit-styles` moves the pin in spreadsheets `scripts/submit-styles.json`. Until then diya-gl.co.uk's charts keep the light colours when the page's switch is dark on a light device; they are 3.08:1 or better.
- **Dependabot:** alert 157 of spreadsheets opened on 2026-12-23 at 20:06Z, for a development tool: its next pull request takes the fixed version.

## When a set branch fails

Push a prefix: the tip of the last wave whose gates passed. In spreadsheets each wave's end is a whole product: W3 is enough for the entry work and the manuals, and W4 onward can start the next set. TD73 then pins whatever release the prefix made. In submit, W1 needs nothing from spreadsheets; NMK24 needs both halves, or neither.
