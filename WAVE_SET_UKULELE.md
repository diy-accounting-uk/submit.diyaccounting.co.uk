<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: ukulele

**The set changes no workbook.** The one workbook change that the operator approved on 2026-12-23, JNL1, is in `PLAN_PRODUCT_JOURNAL_CODES.md` and outside this set.

## Operator assertions (verbatim)

> cut into to with the 12 hour thistle wave set and put the remainder in a new wave set. (operator, 2026-12-24)

> /wave-set PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md PLAN_PRODUCT_JOURNAL_CODES.md PLAN_GROWTH_ASSISTANT_JOURNEYS.md PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md (operator, 2026-12-23)

The operator's yes to "Shall I add CSF1, CTB1 and BMN10 to ukulele's plan and label them on the board, leaving the set held until you start it?" (2026-12-24).

The operator's yes to "Shall I add this to ukulele as a new task, with refusal reasons kept for 30 days and the privacy page updated to say so?" (2026-12-24; CT55).

The operator's answer on property income (2026-12-23): "Yes, add the four (Recommended)". PRA1, PRA2, PRA3 and PRA6 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` are in the set, with that plan's recommended decisions.

> are we maxxing usage of cloud sessions? - we should be. (operator, 2026-12-24)

## Status

defined 2026-12-24, from the part that left `thistle`; anvil's review and the refine of 2026-12-24 covered its first 18 tasks. CSF1, CTB1, BMN10 and CT55 joined on 2026-12-24 (operator), refined the same day. The whole set was refined again on 2026-12-24, after thistle, against submit 80f3e9ce5 and spreadsheets 77cfba73b. approved 2026-12-24 (operator, `/collab-loop ukulele`); building wave 1 of each repository since 17:20Z. Its order is after `thistle`, whose files it changes further. BMN10 left the set at the start, because BMN9 waits for YouTube's quota (2026-12-25 08:00Z).

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first, because Submit pins the diya-gl release that it makes.

Estimate: about 20 to 22 hours from the start to Submit on prod. The basis is solstice's measured hour for each task of a chain. The chain that sets it is PRA1, JNL3, PRA2, PRA3, NMK10, NMK13, then Submit's Income Tax chain, NMK26, the look wave and the Submit push. The spreadsheets push, the package generators and the npm release run beside Submit's chain.

## The set

21 tasks. The briefs are in `PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md` (NMK), `PLAN_PRODUCT_JOURNAL_CODES.md` (JNL3, JNL4), `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` (AFJ) and the private property accounts plan (PRA); NMK26, CSF1, CTB1 and CT55 have theirs on `NEXT.md`.

| Where | Whole tasks | Parts of tasks |
|---|---|---|
| spreadsheets, one pull request | PRA1, PRA2, PRA3, JNL3 (4) | NMK10, NMK13, AFJ2 |
| submit, one pull request | JNL4, PRA6, NMK10, NMK11, NMK12, NMK13, NMK15, NMK21, NMK26, AFJ2, CSF1, CTB1, CT55 (13) | none |
| After the deploy | NMK14 (1) | none |

CSF1, CTB1 and CT55 run beside the chain that sets the time.

Not in the set: BMN10 (it waits for BMN9, on `NEXT.md`); PRA4, PRA5, PRA7 and PRA8 (held in their plan). Without PRA4 the package leaves property lines out and does not name them; without PRA5 a landlord starts from the quick entry. JNL1, JNL2 and JNL5 to JNL15 are the later journal set.

## The pages ask Submit what it takes

`thistle` builds the public file and its reader (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_THISTLE.md`, ACW4 and ACW3). This set adds the kinds `uk-property` and `foreign-property` and the field `handoffMaxCharacters`. Property quick entry and its new-book option show only when the file names them, so spreadsheets can reach prod first: Submit's engine refuses the new schema fields until its own push. Prod names no Income Tax kind, because prod does not list those forms.

## Facts for the briefs

- **The local server refuses a page when the checkout is under a folder whose name starts with a dot.** `res.sendFile` in `app/bin/server.js` (the company page and the page router) gives 500 in `.claude/worktrees/`, so two tests of `localServerLoggedPath.test.js` fail there. Give both calls the `{ dotfiles: "allow" }` that `login-mock-addon.js` has. The calls are at lines 461 and 466. Batch `buttons` takes it.
- **AFJ1 is done** (2026-12-24, ahead of the set). Submit holds no copy of a book (operator, 2026-12-24). A saved book opens by the sealed link that `open_book_link` makes now. A book of the chat goes in the link's `#book=` part, which diya-gl.co.uk reads now, and the review card's button opens it. Whether claude.ai keeps the link of a tool result's `_meta` from the model is read on ci after the push: if the model sees it, nothing breaks and the answer is longer. Income Tax is not in AFJ2: it is AFJ6 of `PLAN_PRODUCT_ITSA_APPROVAL.md`.
- `public/` is `web/diya-gl.co.uk/public/` in spreadsheets. The briefs hold the lines of submit 80f3e9ce5 and spreadsheets 77cfba73b. Line numbers move with each push: find a function by its name.
- **One long code, one meaning, for property too.** JNL3's tables cover PRA1's accounts. Their long codes take the prefix `uk-property-` or `foreign-property-` and the account's name, such as `uk-property-repairs-and-maintenance`.
- PRA1 changes the v4 schemas, and JNL3 makes the v5 schemas from them. PRA1 is therefore first, in the same batch.
- JNL3 and JNL4 are here so that the journal set needs one release for each repository. JNL3's readers take both forms, and every writer keeps the old one: nobody sees a change.
- **A `diya-gl/5` book** goes through ACW4's link and ACW8's save in a test of each, after JNL4: both read it with `readBookSource` first (thistle).
- NMK21's picture builder exists (`itsa-se`, `itsa-bst` and `itsa-taxi` in spreadsheets `build-workbook-screenshots.js`): run it. JNL3's message for a later book exists too (`diya-gl-interchange.js:114`): what is left is that `schemaVersionOf` takes an unknown marker as v2, and that the message names the format.
- **NMK10: one new field, and not two (checked 2026-12-24).** The library never sends one total of expenses: `deriveItsaQuarterlyUpdate` calls it "a customer election ... never derived from the book" (`se-derivations.js:437`, `single-file-derivations.js:153`). So batch `library` adds one field to the v4 and v5 book schemas with PRA1: that the business sends its expenses as one total (allowed up to the VAT threshold). A workbook has no cell for it, so `app/data/roundtrip-unrepresentable.json` names it. The part that is not allowable needs no field: `tax.selfEmployment` in the v4 schema holds the share of each expense category that is not allowable, and `calculators/se.js` (line 1345) applies it to each quarter for the workbook's VitalTax sheet. `buildSelfEmploymentQuarterlyUpdates` (`se-derivations.js:351`) leaves these out and fills box 44 alone. NMK10 fills them.
- **How a filing kind gets its button.** Four places name a kind, and a kind missing from one shows no button: `ACTIVITIES` in `public/submit-handoff.js` (line 68; `submit-filings.js` drops a kind that is not in it), the product's `submitActivities`, `BOOK_FILING_KINDS` in Submit's `web/public/lib/book-filing-kinds.js`, and `HANDOFF_PARSERS` in `widgets/handoff-arrival.js` (line 191). `scripts/diya-gl-filings.mjs` makes the public file from the last two and the catalogue, and refuses a kind with no parser. NMK10 adds `uk-property` and NMK13 adds `foreign-property` in all four.
- **PRA2 and PRA3, checked 2026-12-24** in HMRC's Property Business (MTD) 6.0 definition and with 74 requests to its sandbox (`../private.diyaccounting.co.uk/engineering/submit/evidence/thistle/hmrc-property-facts.md`). HMRC takes one total of expenses beside the residential finance costs, and beside the ones brought forward, for UK and foreign property, by country for 2025-26 and by property from 2026-27. It refuses the total only beside another single expense (`RULE_BOTH_EXPENSES_SUPPLIED`). All foreign properties use one kind, a total or single expenses. The API has no turnover limit, and HMRC's service guide has one: under £90,000. So: PRA2 stops refusing the pair (`derivations/uk-property.js` 159 to 161) and gains the cost brought forward; PRA3 gives the total with both costs apart, one kind for every entry; both offer the total only under £90,000.
- **Three places in Submit refuse or drop what HMRC takes**, and NMK11 and NMK13 correct them: `checkExpenses` in `app/lib/foreignPropertyBody.js` (line 56) refuses a foreign total beside a residential cost; `web/public/lib/foreign-property-fields.js` (line 241) and `uk-property-period-fields.js` (line 223) leave the residential cost out when the total is chosen. The adjustments and the annual submission share `foreignPropertyBody.js`: check HMRC's definition of each before the shared function changes. `buildForeignFhlEeaSection` in the same file is for 2024-25 and earlier and does not change. None of these pages is listed on prod.
- A spreadsheets worker cannot read Submit's plans or the private one. The brief of PRA1 to PRA3 carries, from the property accounts plan, "The accounts and tags", "The derivations", "Tests" and the task's entry; it holds no customer data. PRA1 leaves the Submit fixtures to PRA6. PRA2 drops the check against DGU21, because the operator took DGU21 out on 2026-12-23.
- AFJ2 carries a person through sign-in and the purchase with `web/public/lib/next-form.js`, as thistle's ACW10 leaves it.
- NMK11 also takes the form hints that NMK14 names, so that NMK14 changes video files alone.
- **The Class 2 rate.** `extractTaxDataFromBook` (`app/lib/diya-gl-loader.js:1243`) takes each rate that a book does not state from the book's year, and throws for Class 2 (line 1252). A new sole trader's or taxi driver's book states none, so `buildFileReportDocument` fails in diya-gl's own command line and MCP server. Batch `library` corrects it, with a test on a new book of each product. Submit works round it in `app/services/bookReport.js` (`bookWithRates`, `withoutAddedRates`): JNL4 removes both, and their use in `mcp/lib/hosted-write-tools.js`, `book-read-tools.js` and `hosted-tools.js`, when the release holds the correction.
- **Scripts that thistle left in `target/thistle/`**, for this set to use again: `dispatch.sh` (it takes the task file by its full path), `land.sh` (it adds the trailers), `run-diyagl-ci.sh`, `autosave-ci.sh` and `ciproof/`. `/clean` can remove them. `ciproof/proof.mjs` makes about 550 requests, and three runs in five minutes on prod pass the web ACL's limit and block this network: on prod use `prod-light.sh`, `link-run.mjs prod` and `site-buttons.mjs prod`.

## Waves

A browser test belongs to the batch whose task names it. Batches that append to `i18n/cy.toml` run side by side: the integrator joins them.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| library | PRA1 with NMK10's field and the Class 2 correction, then JNL3 | Opus | `app/lib/property-accounts.js`, `account-codes.js`, `journal-codes.js` (all new), `account-classes.js`, `app-resources.js`, `diya-gl-canonical.js`, `diya-gl-loader.js`, `diya-gl-interchange.js`, `diya-gl-roll-forward.js`, `diya-gl-new-book.js`, `xlsx-exporter.js`, `book-checks.js`, the v4 and v5 schemas |
| journey | AFJ2's DIYA-GL half | Opus | `public/filing-view.js` (new), `shell.js`, `submit-handoff.js`, `submit-filings.js`, `diya-gl.css`, `ltd.html`, `se.html` |

State: on prod since 2026-12-24 23:41Z, pull request 271, merge b9acc6a24. The filing view from a chat's link, the question on uncovered days and the site suite pass on prod, and prod shows no Income Tax or property entry. The four generators ended and committed no package. The Excel check: 24 of 24 of the library's own workbooks clean at 00:43Z, and the 1,319 package files are the bytes of the sweep at 0b0ce70bf. npm accepted diya-gl 1.2.123 at 00:47Z.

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
| look | `visual-review` of the quick entries and the filing view, at 1440, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: pending.

### submit

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's Submit half: the connector, then the form | Opus | the Submit half of "AFJ2's file list" in `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` |
| buttons | CSF1, then CTB1 | Sonnet | `index.page.js`, `lib/services/catalog-service.js`, `submit.catalogue.toml`, `scripts/publish-content.mjs`, `companies-house/fileConfirmationStatement.page.js`, the steps of the Company Tax Return suite, the five scene scripts and `videos/publish.json`, `guide.html` |
| refusals | CT55 | Sonnet | `app/services/hmrcCtSubmissionStatus.js`, `app/data/dynamoDbCompaniesHouseFilingStateRepository.js`, `companies-house/filings.page.js`, `hmrc/receipt/receipts.page.js`, `privacy.html` |

The batches `journey` and `buttons` change the text that `mcp/lib/help-index.json` is built from: the integrator builds it again (`npm run build:mcp-help-index`).

State: on `main` since 2026-12-25 06:12Z (PR #1016, 69b726af7), with every ci proof passed. It is on prod since 07:07Z (`deploy.yml` run 51737593871), and AFJ2's proofs on prod passed with no filing. The recordings of NMK14 and CTB1 run since 06:34Z (run 51740413450). Next: the fixes on `claude/ukulele-fixes` after the recordings, `visual-review` of the recordings, the light publish and the guide's pictures. AFJ3 to AFJ5 left the set on 2026-12-25 (operator).

**W2** (after spreadsheets W3; the pin is a packed diya-gl of that wave until npm has the release)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| income-tax | JNL4, PRA6, NMK10's Submit half, NMK11 with NMK12 and NMK21, NMK13's pages, then NMK15 | Opus; NMK12, NMK15 and NMK21 Sonnet | both `package.json` files and lock files, the bundles, `mcp/test/fixtures/`, `widgets/books-import.js`, `widgets/handoff-arrival.js`, `web/public/hmrc/itsa/`, the Income Tax field modules, `lib/book-filing-kinds.js`, `app/lib/foreignPropertyBody.js`, `app/services/bookReport.js`, the Income Tax tests and steps, `scripts/build-mtd-calendar.mjs` |

income-tax is a chain of agents on one branch. NMK15's private half, the questionnaire pass, needs no pull request. State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| check-page | NMK26 | Sonnet | the period, amend and annual pages of `web/public/hmrc/itsa/`, `css/check-your-answers.css` |

State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the guide and site screenshots of the changed pages; `visual-review` of the home page's buttons, a refused Company Tax Return, the VAT form's arrival, the Income Tax forms and the check page, English and Welsh; `ui-ux-pro-max` | Sonnet | the pictures, the fixes that the review finds |

State: pending.

## Gates

- **The gates run split across the idle workers** (operator, 2026-12-24: use the cloud sessions to the full), one part to a worker, on the integrator's newest head.
- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`.
- **No workbook differs from `main`**, by a comparison of every file of `app/templates/`. JNL3 writes byte for byte what the release before wrote, the version stamp apart.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W1 also runs `companyTaxReturnBehaviour` and the confirmation statement suite. W2 and W3 run the 14 Income Tax suites.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped on the laptop before the spreadsheets push.

## The push

1. **spreadsheets.** One pull request. ci proofs: the filing view from a link; each quick entry. `/auto-merge`. Prod proofs: the same, and that no property or Income Tax entry shows.
2. All four generators run, because the set changes `app/lib/`. Then a `deploy.yml` dispatch. **The Excel sweep:** first compare each workbook inside the new packages with the one that the last sweep opened (`main` at 0b0ce70bf). The set changes no template, so the workbooks can be the same bytes, and the `excel-sweep` status then names that comparison. A workbook that differs is swept: that needs the operator's Mac unlocked for about 25 minutes and closes every open workbook, so the operator hears of it at the start of the push. Then `publish-diya-gl.yml`. Wait until npm serves the version.
3. **submit**, with the pin moved from the packed file to npm. ci proofs: `submitVatBehaviour-ci`, `mcpHostedBehaviour-ci`, `diyaGlBehaviour-ci`; the assistant's link from the tool to the receipt; a `diya-gl/5` book opened, saved, handed over by a link and saved from the browser's copy.
4. `/auto-merge`. Prod proofs: the assistant's link opens the filing view and the filled VAT form; the public file names no Income Tax kind.

## After the deploy

- **NMK14**: the Income Tax scripts and their 14 recordings on the simulator and ci, `visual-review`, and the light publish of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_OPS_VIDEO_PUBLISHING.md`.
- **CTB1's videos**: `video-capture-on-deploy.yml` records the five Company Tax Return scripts again; `visual-review`, then the same light publish and the guide's pictures.
- **AFJ3, AFJ4** left the set on 2026-12-25 (operator) and stay on `NEXT.md`: the operator signs in to claude.ai and chatgpt.com on another day. **AFJ5** follows them, in its plan. In the same sitting: "Allowed link URIs" of the Claude directory listing gets https://diya-gl.co.uk and Submit's address, so that Claude opens the card's link with no question.
- The journal set can be defined: Submit on prod reads both forms.

## When the set branch fails

- spreadsheets: W1 is a whole product (the filing view, and a library that reads both forms).
- submit: W1 needs spreadsheets on prod and nothing of its npm release. JNL4 alone is enough for the journal set.

## For the next set

- **First: the next year opens on the tax that the accounts charge.** `diya-gl-roll-forward.js` takes last year's tax and reserves from the workbook's Corporation Tax, and Submit's accounts now charge `deriveCompanyTax`. For the example Precision Code the next year opens with reserves of 306,627, and the filed accounts say 304,083. A `test.todo` in `rolledBookPriorYear.test.js` holds it. It must be live before accounts are filed from a rolled year.
- **A long period with two numbers of associated companies, or a claim for part of a loss,** changes the return's tax and not the accounts'.
- **The marginal relief limits of a year of 365 days that spans 1 April 2023.** The return scales them by 365/366, as HMRC's calculator does; the library gives the full limits. Box 440 and the accounts' charge differ by £7.69 on a profit of £60,000. No later year up to 2027 differs.
- **The filing view takes a start date.** The view on diya-gl.co.uk reads whole quarters, so a first VAT period opens the VAT form and is not checked there with its lines. It needs `?from=` in the spreadsheets repository.
- **`mcpPrepareVatReturnBehaviour` goes through the filing view by default.** It jumps over the view's File button unless `TEST_DIYA_GL_FILING_VIEW=run` is set, from before the view was live. With it set, its last check must read `/From your (.+ )?DIYA-GL book/`, because the receipt names the business and the period. Passed on ci with both, 2026-12-25.
- **A `diya-gl/5` book as a journey of `diyaGlBehaviour`.** The ci proof was a script of one use: open by `#book=`, save from the browser's copy, open from the list, "File this VAT return", the dialog, the VAT form.
- **`validate workflow syntax` runs a script that it downloads** from `raw.githubusercontent.com`, and an error page there fails the deploy run. Keep the tool's version in the repository's own cache, and check its hash.
- **A reload while a filing is on its way, on the company and the Income Tax forms.** The VAT form forgot the return, because a reload drops the request and the page took that for a failure; `waitWhilePageIsLeft` in `submitVat.detail.js` corrects it there. Test the other forms at the same two moments, before the first answer and during the wait.
- **The annual receipts of self-employment and UK property** show field names on the receipts page; the quarterly ones and the foreign property ones read as the person's copy.
- **The period view of a 2024-25 UK quarter with both kinds of property** shows the holiday lettings alone (`periodGroups` in `itsa-submission-record.js`).
- **About 50 `differenceNote` texts** in `ct600-fields.js` and `accounts-page-lines.js` are English on the Welsh pages.
- A tool that adds property accounts to a DIYA-GL book that has none: today only `new_book` gives them.
- Home page: "1 or 2 tokens" names no filing that takes 2; a disabled button says "Insufficient tokens" twice, with no link to Bundles.
- Bundles page: Resident Ltd does not name the confirmation statement's fee; the Welsh button says "Day pass" where the catalogue says "Tocyn diwrnod"; "or £0.99/month" is a 21 px target.
- Confirmation statement: the preview with no fee due does not say so.
- Receipts: a rejected accounts filing has no period and sorts last; a refused row looks like a pending one; the Welsh page does not mark HMRC's English reasons.
- The edge access log keeps the path of a sealed book link, which ends after 15 minutes (`CloudFrontAccessLogs.java:81`).
- `deploy-mcp` runs before `deploy-api`, so for a few minutes of a deploy that changes both, a tool can ask the old API.
- **The Company workbook's Corporation Tax sheet** has four wrong figures, which the forms correct for the return and the accounts and name to the person: a loss or a gain on a disposal is not taken out of the profit; a balancing allowance is given while the trade goes on; an asset in the special rate pool gets the main rate; a period under 12 months gets the limits of a full year. A change of the template needs the operator's yes to that exact change.
- A director's loan to the company with no term stands as due after more than one year; one that is repayable on demand is due within one year (FRS 102 and FRS 105: read the paragraph first).
- The three Income Tax adjustment pages send with no check page; the quarterly, amend and annual pages have one.
- VAT that has no value of its own has no way into a DIYA-GL book: bad debt relief, an import VAT certificate, a correction of an earlier return. A purchase claimed on a later return of the same year is refused, and a VAT period of one month or a year is not worked out.
- The VAT Cash Accounting Scheme: the library counts each invoice on its date and says so; it does not count by payment.
- A DIYA-GL book holds no day of VAT registration, so a first return takes its first day from the person.
- The cloud environment's setup script gets the JDK from api.adoptium.net, which is offline after an incident of 2026-12-24. Take it from another source with a checksum, and paste the script into the environment again. Until then a worker whose machine is rebuilt cannot start (`maple`; `onyx`, `nimbus` and `pebble` are left asleep).
- A company may write off a capital allowances pool of £1,000 or less in full (CAA 2001 s.56A). The computation claims the pool's rate, as the workbook does.
- A Self Employed book that buys a car fails three pool checks, with or without a sale. An asset bought on two purchase lines has two rows, and its sale goes on the first.
- Losses brought forward against interest (box 285): the computation has no claim for it.
- Nothing deletes the CloudTrail audit logs on prod; the privacy page says so.
- The reconciliation pages of the spreadsheets site hold figures of September and November; `npm run build:reconciliation-pages` makes them again.
- `.githooks/pre-push` of spreadsheets refuses a push at random where gitleaks is absent: `secret-scan.sh` exits before it reads its input.
- The annual submission and the property answers name no `sideUnclear`; the book check does.
- The hand-off of a practice client's book does not name the client; Submit's form could open that client's account from it.
- VAT, the library: a first VAT period of more than three months is refused. An old `tax.vat.flatRateScheme` is not read. VAT with no value (relief of a bad debt, a C79 certificate, a correction) has no way in. `Math.round` takes a negative half pound up. Boxes 6 to 9 of two files are the sum of rounded figures, so each can be £1 from the exact total.
- `app/test/written-workbook-stored-today.test.js` of spreadsheets fails when a run crosses midnight UTC: it reads the day after the workbook is written.
- npm restricts the tokens that bypass two-factor sign-in, for direct publishing too (the notice in the publish log of 1.2.123, https://gh.io/npm-gat-bypass2fa-deprecation). `publish-diya-gl.yml` needs npm's trusted publishing, or the next release can be refused.
- The assistant's tools for a quarterly Income Tax update do not ask about an entry on the side of a refund before they file, as the VAT ones do. `notRefunds` and the VAT form's `fillSource` are not in the OpenAPI page.
- A director's loan within one year in the company accounts: two cases are `fixme` in the companyForm browser files, with the figure that each needs.
- **One business name through `itsa-quarterly-update`.** The video picks "Hill Street Builders" from HMRC's list, and its check page names "BrickWork Pro Trading", the business of the book it drops. Give the simulator's business and the book one name when the video is next recorded.
- **The sandbox's own figures in `itsa-uk-property-year`.** HMRC's sandbox answers with sample figures, so the total it "holds" (£747.45 of rent) is not the £2,000 that the video files, and the annual submission carries its sample building claims. Add a caption that says so when the video is next recorded.
- **"Both businesses" in `itsa-year` and `itsa-year-part`.** The captions name a self-employment and a property business. HMRC's sandbox now lists a foreign property business too, so the list on the page has three. Change the two captions when the video is next recorded.
- **The words of a year-end summary with nothing to adjust.** The check page says "These figures are not sent yet", "Confirm the changes" and "File adjustment", and the result says "Adjustment submitted", where the person confirms HMRC's summary with no change. `WORDS.adjustment` of `web/public/lib/itsa-check-page.js` takes `nothingToAdjust` for the tick alone. With it: the last scene of `itsa-foreign-property-year` starts two frames through the middle of a line; a `scrollTo` on the heading "Submit an adjustment" and one on `#checkPage` start them at a gap.
- **The first caption of the simulator videos.** Twelve videos are recorded on the simulator and open with "This is a sandbox preview against HMRC's test service, not a live filing": the four `file-company-tax-return-` ones, `itsa-quarterly-from-books`, the two `itsa-quarterly-from-excel-` ones, `itsa-quarterly-update`, `itsa-self-employment-amend`, `itsa-year-from-excel-self-employed` and the two `vat-from-excel-` ones. Their descriptions say a local simulator, which is right. Change the caption when each is next recorded.
- **"The quarter's" figures in `itsa-quarterly-from-books`.** Three captions say that the quarter's figures fill and that turnover is the quarter's sales. The update for 5 October holds the year so far, £55,950 from 6 April, as the form says. Change the captions when the video is next recorded.
- **"diya-gl book" in `file-company-tax-return-book`.** One caption and its instruction write the name in small letters; the site writes "DIYA-GL book". Change both when the video is next recorded.
