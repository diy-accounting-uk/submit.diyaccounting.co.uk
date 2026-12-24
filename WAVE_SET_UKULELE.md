<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: ukulele

**The set changes no workbook.** The one workbook change that the operator approved on 2026-12-23, JNL1, is in `PLAN_PRODUCT_JOURNAL_CODES.md` and outside this set.

## Operator assertions (verbatim)

> cut into to with the 12 hour thistle wave set and put the remainder in a new wave set. (operator, 2026-12-24)

> /wave-set PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md PLAN_PRODUCT_JOURNAL_CODES.md PLAN_GROWTH_ASSISTANT_JOURNEYS.md PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md (operator, 2026-12-23)

The operator's yes to "Shall I add CSF1, CTB1 and BMN10 to ukulele's plan and label them on the board, leaving the set held until you start it?" (2026-12-24).

The operator's answer on property income (2026-12-23): "Yes, add the four (Recommended)". PRA1, PRA2, PRA3 and PRA6 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` are in the set, with that plan's recommended decisions.

## Status

defined 2026-12-24, from the part that left `thistle`; anvil's review and the refine of 2026-12-24 covered its first 18 tasks. CSF1, CTB1 and BMN10 joined on 2026-12-24 (operator), refined the same day. Held until the operator starts it. Its order is after `thistle`, whose files it changes further.

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first, because Submit pins the diya-gl release that it makes.

Estimate: about 20 to 22 hours from the start to Submit on prod. The basis is solstice's measured hour for each task of a chain. The chain that sets it is PRA1, JNL3, PRA2, PRA3, NMK10, NMK13, then Submit's Income Tax chain, NMK26, the look wave and the Submit push. The spreadsheets push, the package generators and the npm release run beside Submit's chain.

## The set

21 tasks. The briefs are in `PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md` (NMK), `PLAN_PRODUCT_JOURNAL_CODES.md` (JNL3, JNL4), `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` (AFJ) and the private property accounts plan (PRA); NMK26, CSF1, CTB1 and BMN10 have theirs on `NEXT.md`.

| Where | Whole tasks | Parts of tasks |
|---|---|---|
| spreadsheets, one pull request | PRA1, PRA2, PRA3, JNL3, BMN10 (5) | NMK10, NMK13, AFJ2 |
| submit, one pull request | JNL4, PRA6, NMK10, NMK11, NMK12, NMK13, NMK15, NMK21, NMK26, AFJ2, CSF1, CTB1 (12) | none |
| After the deploy | NMK14, AFJ3, AFJ4, AFJ5 (4) | none |

CSF1, CTB1 and BMN10 run beside the chain that sets the time. BMN10 starts when BMN9 has put the video ids in `courses/bookkeeping.index.json`; when BMN9 is still open at the start, BMN10 leaves the set and holds nothing.

Not in the set: PRA4, PRA5, PRA7 and PRA8 (held in their plan). Without PRA4 the package leaves property lines out and does not name them; without PRA5 a landlord starts from the quick entry. JNL1, JNL2 and JNL5 to JNL15 are the later journal set.

## The pages ask Submit what it takes

`thistle` builds the public file and its reader (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_THISTLE.md`, ACW4 and ACW3). This set adds the kinds `uk-property` and `foreign-property` and the field `handoffMaxCharacters`. Property quick entry and its new-book option show only when the file names them, so spreadsheets can reach prod first: Submit's engine refuses the new schema fields until its own push. Prod names no Income Tax kind, because prod does not list those forms.

## Facts for the briefs

- **The local server refuses a page when the checkout is under a folder whose name starts with a dot.** `res.sendFile` in `app/bin/server.js` (the company page and the page router) gives 500 in `.claude/worktrees/`, so two tests of `localServerLoggedPath.test.js` fail there. Give both calls the `{ dotfiles: "allow" }` that `login-mock-addon.js` has. It rides the first Submit batch.
- **AFJ1 is done** (2026-12-24, ahead of the set). Submit holds no copy of a book (operator, 2026-12-24). A saved book opens by the sealed link that `open_book_link` makes now. A book of the chat goes in the link's `#book=` part, which diya-gl.co.uk reads now, and the review card's button opens it. Whether claude.ai keeps the link of a tool result's `_meta` from the model is read on ci after the push: if the model sees it, nothing breaks and the answer is longer. Income Tax is not in AFJ2: it is AFJ6 of `PLAN_PRODUCT_ITSA_APPROVAL.md`.
- `public/` is `web/diya-gl.co.uk/public/` in spreadsheets. "Where the briefs' lines are now" has the current lines, before thistle.
- **One long code, one meaning, for property too.** JNL3's tables cover PRA1's accounts. Their long codes take the prefix `uk-property-` or `foreign-property-` and the account's name, such as `uk-property-repairs-and-maintenance`.
- PRA1 changes the v4 schemas, and JNL3 makes the v5 schemas from them. PRA1 is therefore first, in the same batch.
- JNL3 and JNL4 are here so that the journal set needs one release for each repository. JNL3's readers take both forms, and every writer keeps the old one: nobody sees a change.
- **A `diya-gl/5` book** goes through ACW4's link and ACW8's save in a test of each, after JNL4: both read it with `readBookSource` first (thistle).
- NMK21's picture builder exists (`itsa-se`, `itsa-bst` and `itsa-taxi` in spreadsheets `build-workbook-screenshots.js`): run it. JNL3's message for a later book exists too (`diya-gl-interchange.js:114`): what is left is that `schemaVersionOf` takes an unknown marker as v2, and that the message names the format.
- **NMK10, checked 2026-12-24.** The library never sends one total of expenses: `deriveItsaQuarterlyUpdate` calls it "a customer election ... never derived from the book" (`se-derivations.js:437`). No line and no account can mark a disallowable part; the library works out box 44 (depreciation) alone. So two fields are new in the v4 and v5 schemas, and batch `library` adds them with PRA1: one on the book, that its expenses go as one total (allowed up to the VAT threshold), and one on a purchase line, the amount that is not allowable. NMK10 then derives `consolidatedExpenses` and each `periodDisallowableExpenses` field from them, and the quick entry asks for both.
- **PRA2 and PRA3, checked 2026-12-24** in HMRC's Property Business (MTD) 6.0 definition and with 74 requests to its sandbox (`../private.diyaccounting.co.uk/engineering/submit/evidence/thistle/hmrc-property-facts.md`). HMRC takes one total of expenses beside the residential finance costs, and beside the ones brought forward, for UK and foreign property, by country for 2025-26 and by property from 2026-27. It refuses the total only beside another single expense (`RULE_BOTH_EXPENSES_SUPPLIED`). All foreign properties use one kind, a total or single expenses. The API has no turnover limit, and HMRC's service guide has one: under £90,000. So: PRA2 stops refusing the pair (`derivations/uk-property.js` 159 to 161) and gains the cost brought forward; PRA3 gives the total with both costs apart, one kind for every entry; both offer the total only under £90,000.
- **Three places in Submit refuse or drop what HMRC takes**, and NMK11 and NMK13 correct them: `app/lib/foreignPropertyBody.js:59` refuses a foreign total beside a residential cost; `web/public/lib/foreign-property-fields.js:240` and `uk-property-period-fields.js:223` leave the residential cost out when the total is chosen. The adjustments and the annual submission share `foreignPropertyBody.js`: check HMRC's definition of each before the shared function changes. None of these pages is listed on prod.
- A spreadsheets worker cannot read Submit's plans or the private one. The brief of PRA1 to PRA3 carries, from the property accounts plan, "The accounts and tags", "The derivations", "Tests" and the task's entry; it holds no customer data. PRA1 leaves the Submit fixtures to PRA6. PRA2 drops the check against DGU21, because the operator took DGU21 out on 2026-12-23.
- AFJ2 carries a person through sign-in and the purchase with `web/public/lib/next-form.js`, as thistle's ACW10 leaves it.
- NMK11 also takes the form hints that NMK14 names, so that NMK14 changes video files alone.
- **In the diya-gl library, not in a task yet:** `buildFileReportDocument` asks the book for the Class 2 rate, and takes each other rate from the book's year. A new sole trader's or taxi driver's book states none, so diya-gl's own command line and MCP server fail on it. Submit gives the rates itself (`app/services/bookReport.js`). The library's correction rides on this set's release of it.
- **From thistle's look review, not in a task yet:** Submit keeps HMRC's reasons for a refused Company Tax Return for 1 hour, and `filings.html` then says "no longer waiting". To keep and show them for 30 days, as for a return with no answer, changes the privacy page too.

## Waves

A browser test belongs to the batch whose task names it. Batches that append to `i18n/cy.toml` run side by side: the integrator joins them.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| library | PRA1, then JNL3 | Opus | `app/lib/property-accounts.js`, `account-codes.js`, `journal-codes.js` (all new), `account-classes.js`, `app-resources.js`, `diya-gl-canonical.js`, `diya-gl-loader.js`, `diya-gl-interchange.js`, `diya-gl-roll-forward.js`, `diya-gl-new-book.js`, `xlsx-exporter.js`, `book-checks.js`, the v4 and v5 schemas |
| journey | AFJ2's DIYA-GL half | Opus | `public/filing-view.js` (new), `shell.js`, `submit-handoff.js`, `diya-gl.css`, `ltd.html`, `se.html` |
| courses | BMN10 | Sonnet | `app/bin/build-course-pages.js`, the pages of `web/spreadsheets.diyaccounting.co.uk/public/courses/`, the Courses section of the help page |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| derivations | PRA2, PRA3 | Opus | `app/lib/derivations/`, `diya-gl/README.md`, the property tests |

State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| entry | NMK10's DIYA-GL half, then NMK13's summary view and hand-off kind | Opus | `public/summary-entry.js`, `submit-handoff.js`, `shell.js`, `bst.html`, `taxi.html`, `public/products/se.js`, `bst.js`, `taxi.js`, `app/lib/diya-gl-new-book.js`, `app/lib/derivations/itsa.js`, `app/lib/calculators/se-derivations.js` |

State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of the quick entries, the filing view and the course pages, at 1440, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: pending.

### submit

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's Submit half: the connector, then the form | Opus | the Submit half of "AFJ2's file list" in `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` |
| buttons | CSF1, then CTB1 | Sonnet | `index.page.js`, `lib/services/catalog-service.js`, `submit.catalogue.toml`, `scripts/publish-content.mjs`, `companies-house/fileConfirmationStatement.page.js`, the steps of the Company Tax Return suite, the five scene scripts and `videos/publish.json`, `guide.html` |

Both batches change the text that `mcp/lib/help-index.json` is built from: the integrator builds it again (`npm run build:mcp-help-index`).

State: pending.

**W2** (after spreadsheets W3; the pin is a packed diya-gl of that wave until npm has the release)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| income-tax | JNL4, PRA6, NMK10's Submit half, NMK11 with NMK12 and NMK21, NMK13's pages, then NMK15 | Opus; NMK12, NMK15 and NMK21 Sonnet | both `package.json` files and lock files, the bundles, `mcp/test/fixtures/`, `widgets/books-import.js`, `widgets/handoff-arrival.js`, `web/public/hmrc/itsa/`, the Income Tax field modules, the Income Tax tests and steps, `scripts/build-mtd-calendar.mjs` |

income-tax is a chain of agents on one branch. NMK15's private half, the questionnaire pass, needs no pull request. State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| check-page | NMK26 | Sonnet | the period, amend and annual pages of `web/public/hmrc/itsa/`, `css/check-your-answers.css` |

State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the guide and site screenshots of the changed pages; `visual-review` of the home page's buttons, the VAT form's arrival, the Income Tax forms and the check page, English and Welsh; `ui-ux-pro-max` | Sonnet | the pictures, the fixes that the review finds |

State: pending.

## Gates

- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`.
- **No workbook differs from `main`**, by a comparison of every file of `app/templates/`. JNL3 writes byte for byte what the release before wrote, the version stamp apart.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W1 also runs `companyTaxReturnBehaviour` and the confirmation statement suite. W2 and W3 run the 14 Income Tax suites.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped on the laptop before the spreadsheets push.

## The push

1. **spreadsheets.** One pull request. ci proofs: the filing view from a link; each quick entry; a lesson's video plays on each course page. `/auto-merge`. Prod proofs: the same, and that no property or Income Tax entry shows.
2. All four generators run, because the set changes `app/lib/`. Then a `deploy.yml` dispatch. **The Excel sweep:** first compare each workbook inside the new packages with the one that the last sweep opened (`main` at 0b0ce70bf). The set changes no template, so the workbooks can be the same bytes, and the `excel-sweep` status then names that comparison. A workbook that differs is swept: that needs the operator's Mac unlocked for about 25 minutes and closes every open workbook, so the operator hears of it at the start of the push. Then `publish-diya-gl.yml`. Wait until npm serves the version.
3. **submit**, with the pin moved from the packed file to npm. ci proofs: `submitVatBehaviour-ci`, `mcpHostedBehaviour-ci`, `diyaGlBehaviour-ci`; the assistant's link from the tool to the receipt; a `diya-gl/5` book opened, saved, handed over by a link and saved from the browser's copy.
4. `/auto-merge`. Prod proofs: the assistant's link opens the filing view and the filled VAT form; the public file names no Income Tax kind.

## After the deploy

- **NMK14**: the Income Tax scripts and their 14 recordings on the simulator and ci, `visual-review`, and the light publish of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_OPS_VIDEO_PUBLISHING.md`.
- **CTB1's videos**: `video-capture-on-deploy.yml` records the five Company Tax Return scripts again; `visual-review`, then the same light publish and the guide's pictures.
- **AFJ3, AFJ4** with the operator, who signs in to claude.ai and chatgpt.com. Then **AFJ5**. In the same sitting: "Allowed link URIs" of the Claude directory listing gets https://diya-gl.co.uk and Submit's address, so that Claude opens the card's link with no question.
- The journal set can be defined: Submit on prod reads both forms.

## When the set branch fails

- spreadsheets: W1 is a whole product (the filing view, and a library that reads both forms).
- submit: W1 needs spreadsheets on prod and nothing of its npm release. JNL4 alone is enough for the journal set.

## Where the briefs' lines are now

Read by anvil on submit a71e96d9b and spreadsheets 57c9bbe70, before thistle. A brief's other lines are right. Line numbers move with each push: find a function by its name.

| Brief | Says | Now |
|---|---|---|
| JNL3 | `app-resources.js` 46, 165, 179, 193 | 54, 196, 210, 223 |
| JNL3 | `migrateToV4` at `diya-gl-loader.js` 330, `diya-gl-roll-forward.js` 770 | 382, 785; `diya-gl-interchange.js` 388 |
| JNL3 | `xlsx-exporter.js` 1846 and after | 1865 and after |
| JNL4 | `package.json` 454; `book-tools.js` 494 | 459; 496 |
| NMK10 | `products/se.js` 1800; hand-off list 39 to 43 | 1890; 65 to 69 |
| NMK10 | `books-import.js` 1328 to 1443 | `handoff-arrival.js` 102 to 228, and `FILLERS` in `books-import.js` |
| NMK11 | `books-import.js` 312, 380, 424, 480, 490 | 260, 328, 372, 428, 438 |
| NMK11 | The Income Tax pages | Two lines further down |
| AFJ2 | `vat-fill.js` 134; `vat-return-record.js` 148 | 246; 141 |
