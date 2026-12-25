<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: venture

**The set changes two workbooks of the Company package**, `Financialaccounts.xlsx` and `Fixedassets.xlsx`: the cells that the operator approved for JNL1 and WCT1 ("Operator assertions"), and no other.

## Operator assertions (verbatim)

> Would these three maye a cood wave set to run concurrently with each other and what is useful to join them from ukulele straglers or board tasks: PLAN_GROWTH_YOUTUBE.md PLAN_GROWTH_MARKETING_SCREENSHOTS.md PLAN_PRODUCT_JOURNAL_CODES.md (operator, 2026-12-25)

The operator then ran `/wave-set` with the session's answer as its text (2026-12-25). That answer proposed the three lanes and the additions below.

"Yes, change E39 (Recommended)" (operator, 2026-12-25), to "May PubP&L!E39 change from TrialBalance!EJ83+EJ88+EJ89 to the same sum plus TrialBalance!EJ63?"

"Yes, but don't stop to show me the cells first" (operator, 2026-12-25), to "Should this set correct the sheet too?", on the four wrong figures of the CorporationTax sheet that WCT1 names.

"Yes, change Schedule too as part of WAVE_SET_VENTURE.md" (operator, 2026-12-25), to "May the set change that sheet too?", on the `Schedule` sheet of `Fixedassets.xlsx`: "Schedule gains one marker column for a special rate asset, like the "S" column the Self Employed workbook already has, and a sold asset's remaining value stays in the pool for next year."

## Status

approved 2026-12-25 (the operator's `/collab-loop venture`). Building wave 1 in both repositories.

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first, because Submit pins the diya-gl release that it makes.

Estimate: about 20 to 22 hours from the start to Submit on prod. The basis is solstice's measured hour for each task of a chain, and the hours that ukulele took for its two pushes. The chain that sets it is JNL5, JNL1, WCT1, RYT1, JNL6, JNL7, JNL2, JNL9, JNL10, JNL11, then Submit's JNL12 and JNL13 and the look wave. Submit's first wave runs beside that chain. The recordings come after it.

## The set

26 tasks. The briefs of the JNL tasks are in `PLAN_PRODUCT_JOURNAL_CODES.md`, of YT23, VMF1 and VMF2 in `PLAN_GROWTH_YOUTUBE.md`, of MKS2 to MKS6 in `PLAN_GROWTH_MARKETING_SCREENSHOTS.md`, and of the others in "The tasks from ukulele's follow-ups".

| Where | Tasks |
|---|---|
| spreadsheets, one pull request (13) | JNL5, JNL1, JNL6, JNL7, JNL8, JNL2, JNL9, JNL10, JNL11, RYT1, WCT1, SPF1, SPF2 |
| submit, one pull request (12) | JNL12, JNL13, CIB1, CAP1, VMF1, VMF2, YT23, MKS2, MKS3, MKS4, MKS5, MKS6 |
| Beside, private (1) | JNL14, when JNL12 is on `main` |

**One sitting with the operator**, on a day that they choose, after the deploy. No task of the set waits for it: AFJ3 and AFJ4 (on `NEXT.md`), then AFJ5; two pictures of "Hard to get" (the VAT return worked out in a chat app, a workbook open in Microsoft Excel); and the YouTube Studio steps of YT6, YT12, YT18, YT20 and YT21.

Not in the set:

- **JNL15** (test 1): it removes the old template address when Submit on prod runs release C. It rides the next spreadsheets push.
- **YT22**: the four course videos and their 23 lesson parts are on YouTube. What its text asks beyond them, a live filing at the end of each lesson, waits for the operator's word.
- **YT23's Self Assessment video** (its other four are in): the plan holds Income Tax videos while they show the sandbox.
- **YT16, YT17** (test 2): forum answers and a directory listing.
- **DGU27** (test 4): blocked on AIP4.
- **The register screenshot** (test 4): it waits for CHL2.

## The tasks from ukulele's follow-ups

- **WCT1. The Company workbook's Corporation Tax is right in four cases** (spreadsheets, Opus). The operator approved both sheets, with no stop to show the cells.
  1. **A gain or a loss on a disposal comes out of the profit.** `CorporationTax` adds back `TrialBalance` rows 85, 87 and 90 (I7, I8, I9), and never row 86, "Loss on disposal of assets". A leased asset with no allowances and an intangible keep their result, as `isTangibleSale` in `app/lib/derivations/company-tax.js` has it.
  2. **A sold asset leaves its remaining value in the pool while the trade goes on.** I101 takes `Schedule!Z1` less `Schedule!Y1`, so the whole remainder is an allowance in the year of the sale, and `Schedule` column S is nil for a sold asset, so next year's pool opens without it.
  3. **An asset in the special rate pool gets the special rate.** `Schedule!R4` is the main rate for every row, and the Company package has no mark for the pool. Give it one marker column, as the Self Employed `Schedule` has in AB (`SPECIAL_RATE_POOL_MARKER_COLUMN`, `app/products/se/layout.js` line 244). `app/products/ltd/` holds no `capitalAllowancePool`, so a round trip through the workbook loses the mark today: the writer and the reader take it.
  4. **A period under 12 months gets its share of the marginal relief limits.** G33, G34, L33 and L34 scale the limits by the days of the period (A35), and not by a year.

  The engine's `app/lib/calculators/ltd.js` follows the sheets. Add no other column, row or rule. Write each changed cell with its formula before and after to `docs-out/WCT1.md`; the coordinator puts it in `../private.diyaccounting.co.uk/engineering/submit/evidence/venture/` and in the report. Proof: one book for each case, recalculated in LibreOffice, gives the tax that `deriveCompanyTax` gives; Precision Code's workbook gives £31,282 in place of £28,738; every fixture with none of the four cases keeps its figures. `workbookDifferencesOf` in `company-tax.js` then names fewer differences, and `derivations-company-tax.test.js` follows.
- **RYT1. A rolled year opens on the tax and the pools that the accounts have** (spreadsheets, Opus, after WCT1 in one batch). `rollForward` sets the opening tax from `tb.EJ35`, the deferred tax from `tb.EJ45` and the reserves from the workbook's results (`app/lib/diya-gl-roll-forward.js` lines 412 and 432), and Submit's accounts charge `deriveCompanyTax`. For Precision Code the next year opens with reserves of 306,627, and the filed accounts say 304,083. Take the tax, the deferred tax and the reserves from `companyTaxFromResults` (`company-tax.js` line 601): it takes the results that the roll already holds, and its `accounts` names the three. `ltdPairs` (line 821) compares the opening with the year before and takes the same figures. The register of assets drops a sold asset (line 159), so the remainder that WCT1 leaves in the pool has no row in the next year: carry it, for each pool, in the rolled book and in the `Schedule` opening. A field of the book's schema is the last choice. Proof: a rolled Precision Code opens with a tax of £31,282 and reserves of 304,083; a book with a sale, rolled, opens its pool at `carriedForward` of `deriveCompanyTax`. The `test.todo` in Submit's `app/unit-tests/services/rolledBookPriorYear.test.js` (line 49) becomes a test in JNL12, with the pin.
- **SPF1. A Self Employed book that buys a car passes its pool checks** (spreadsheets, Sonnet). Such a book fails three pool checks of `app/products/se/checks/fixed-assets.js`, with or without a sale. An asset bought on two purchase lines has two rows, and its sale goes on the first. No template changes.
- **SPF2. Two checks of the repository that fail with no fault** (spreadsheets, Haiku). `app/test/written-workbook-stored-today.test.js` fails when a run crosses midnight UTC, because it reads the day after the workbook is written. `.githooks/secret-scan.sh` exits before it reads its input where gitleaks is absent, so `.githooks/pre-push` refuses a push at random.
- **CAP1. Captions that say what the video shows** (submit, Sonnet). Twelve videos say "HMRC's test service", in the first caption and in later ones ("Submit the return to HMRC's test service", "HMRC's test service loads an example claim"); they are recorded on a local simulator. Find each with `git grep "test service" -- videos`. A caption that quotes a notice of the page keeps the page's words. The twelve are the four `file-company-tax-return-` ones, `itsa-quarterly-from-books`, the two `itsa-quarterly-from-excel-` ones, `itsa-quarterly-update`, `itsa-self-employment-amend`, `itsa-year-from-excel-self-employed` and the two `vat-from-excel-` ones. Then: "both businesses" in `itsa-year` and `itsa-year-part`, where the list has three; one business name through `itsa-quarterly-update`; "the quarter's" figures in `itsa-quarterly-from-books`, which are the year so far; "DIYA-GL book" in `file-company-tax-return-book`; and a caption in `itsa-uk-property-year` that HMRC's sandbox answers with sample figures. `WAVE_SET_UKULELE.md` holds each one's detail.

- **CIB1. GitHub runs four browser tests at once** (submit, Sonnet; added on 2026-12-25, because it shortens this set's own pull request). `test.yml` never sets `PW_BROWSER_WORKERS`, so each of the three shards runs one test at a time and takes over 60 minutes. A cloud worker with four CPUs, as GitHub's runner has, runs a seventh of the tests in 6 minutes. Playwright caps a run at half the CPUs, so the job needs `--workers=4` too. No timeout and no retry changes. Proof: the time of the shards on the set's pull request.

**The reconciliation pages** of the spreadsheets site hold figures of September and November. `npm run build:reconciliation-pages` runs in the look wave, after the last change of a figure.

## Facts for the briefs

- Submit on prod runs release A since 2026-12-25 07:07Z, so releases B and C can go out as one push. "The journal set" in the journal plan holds the three conditions.
- **The order inside the Company templates.** JNL5 first copies `Financialaccounts.xlsx` and `Fixedassets.xlsx` of today to `app/templates-1/ltd/`: an engine of an earlier release works out the old tax, so it keeps both old files. JNL1 changes the journals, and its cell comparison runs. WCT1 is a commit of its own after that, so each difference has one cause.
- `PubP&L!E39` is `TrialBalance!EJ83+TrialBalance!EJ88+TrialBalance!EJ89` today (read from the workbook's XML, 2026-12-25), and `TrialBalance` row 63 has no formula.
- **JNL7 and JNL8 run side by side.** Each replaces numbers with names that JNL3's `account-codes.js` already exports, no value changes, and their file lists share no file. JNL8 adds the names to `diya-gl-engine.js`. Files that also hold account numbers (read on 2026-12-25 at spreadsheets 5dad049b2) and that neither brief names: `calculators/itsa-records.js`, `calculators/single-file-derivations.js`, `figure-lines.js` and `property-accounts.js` go to JNL7; `entry-forms.js`, `summary-entry.js`, `summary-entry-itsa.js`, `products/bst.js` and `products/ltd-ledger.js` of the site go to JNL8. Each makes its list again at its start.
- **Submit reads accounts by number in more places than JNL12's brief said**, and each fails with no error when a book holds long codes. `summaryFieldOf` in `app/services/selfEmploymentAdjustments.js` (lines 67 to 90) holds the numbers of the turnover, bad debt and loan interest accounts, so a year-end adjustment or a quarter's list of sources would be empty. JNL12's brief now names them.
- **`videos/publish.json` is a registry file.** The batches `captions` and `new-videos` both change it, in different entries, and the integrator joins them. `videos/manual-company.json` belongs to JNL13.
- **VMF2 is a caption.** The dormant accounts video says why the heading reads micro-entity: a dormant company files through that form. The form does not change.
- **YT23 is four long videos, with no Shorts.** The confirmation statement starts from the company number, because no DIYA-GL book holds one; the other three start from records typed into a DIYA-GL book. The scripts are written in W1 and recorded after the deploy. The DIYA-GL pages show names and long codes from JNL11 on, so a script finds a field by its name and never by a code.
- **The five pictures.** The capture script fixes the locale to `en-GB` and takes a viewport from the script. A Welsh page is an address under `/cy/`, so MKS4 needs no other locale if the page keeps its language through sign-in: try that first. The simulator holds two clients with an authority already given (`practiceLicence.behaviour.test.js` line 13); the third client of MKS5 shows as invited, or takes a third registration number. The affiliates are in `simulatorCommissionRoutes.js`. MKS3 gives the simulator a named case with dates of this year, and changes no default answer, because the VAT suites read those. Every picture shows made-up data.
- **JNL12's list is `target/venture/keep/jnl12-list.md`** (pebble): every place in Submit that reads an account by number, with the ones that fail with no error. The wrong HMRC fields of a Basic Sole Trader book on the taxi chart are corrected in W1 (jasper's review): `summaryFieldOf(product, account)` is `summaryFieldOf(book, account)` now.
- **JNL1's review (pinnacle, 2026-12-25; `target/venture/keep/review-jnl1.md`)** found three wrong entries that no check showed. `J16` counts by sign now, so that a balanced journal on codes outside the list shows (linden). The engine takes a journal on LN, as the sheet does (pinnacle). **A journal on J cannot be read back while books are `diya-gl/4`**, because the v4 schema refuses `bank-interest-paid` as an account: JNL2 reads it in `diya-gl/5`, with a test. When only W1 can ship, J leaves the list first. In LibreOffice the frozen rows end at row 14: look at the sheet in Excel at the sweep.
- **SEC1. A marked car bought in the year takes the special rate** (mistral, Sonnet; a wrong figure found by SPF1, so it is in this set). The Self Employed workbook is right. Our engine and writer leave the mark out, so a £10,000 car over 50g/km claims £1,800 in place of £600. Seven lines, no template (`target/venture/keep/special-rate-car.md`).
- **A sale above cost, asked of the operator on 2026-12-25.** The Company workbook takes all the proceeds of a sale off the pool, where CAA 2001 s.62 takes no more than the cost: a tax of £23,545 where £23,280 is right. The filed return has the cap. The cells are `Schedule!Z14:Z107` on the asset rows (`MIN(V,E)` in place of `V`), and the proceeds in R and `CorporationTax!I101`. With a yes, linden adds it after WCT1 as a commit of its own; with none, it stays out.
- **VMF1, last part, before the recordings** (cyclone, on the head of wave 1). The simulator notice of `itsa-quarterly-from-excel-taxi` and `accounts-and-tax-from-excel-company` is still in a fast-forward scene, too short to read. Give it a scene of its own at full pace with `"walkthrough": false`. A headline's key word is not in the headline in 101 places of 40 scripts, so no word lights: correct those of the scripts that are recorded again, and hold it with a test. `.claude/skills/site-video-capture/SKILL.md` names the new option.
- **JNL12's proof script exists.** `target/venture/keep/later-format-proof/` holds a behaviour test, with its Playwright config, that opens a `diya-gl/5` book in Submit by a link, saves it, opens it again and fills the VAT form. JNL12 takes it as its proof on the proxy.
- **Submit's wave 1 is landed and gated: `claude/venture-w01` at dd12d28ac**, with `main` at 031ee23dd in it. Browser 5,173 passed, simulator suites 107 passed, unit 22,448 passed, Java 799 passed, 0 failed. The proxy suites and the docker build run on the set's last head.
- **Pictures that a new recording must settle, because the published words no longer agree with them:** `itsa-quarterly-update` business-details-0, `manual-basic-sole-trader` open, `itsa-year-from-excel-self-employed` annual step 8, `itsa-quarterly-from-books` import-book-1, `itsa-year` and `itsa-year-part` business-details-0, `itsa-quarterly-from-excel-taxi` submit-6. All seven are recorded again after the deploy.
- **Submit's W2 starts before the engine is on npm** (operator, 2026-12-25: use every cloud session). A build of it comes from `npm pack` in `diya-gl/` of the spreadsheets tree (3 seconds), and goes to a worker's `.collab/ref/ukulele/` with `target/venture/put-binary.py`. No worker commits it. When fusion's engine changes, make the build again before the integrator joins the four parts.
- **Two rows of the workbook maps name a wrong account** (osprey), for the integrator of the long codes. "Bank Interest Paid" is on leasing charges (`app/products/se/cell-map.js` line 64 and `app/products/ltd/cell-map.js` line 70), and "Bank Charges" is on 5702, which no chart has (lines 65 and 71). The column only describes the row: no figure reads it.
- **The order in which the long codes come together** (spreadsheets). fusion's engine is `claude/venture-jnl2-core` (7a68577bb). blizzard puts W1's last rows on it (`integrate-w3a`). Then blizzard joins fusion's last head, husky (JNL9), iota and jetty (JNL10), nadir and granite (JNL11). husky's comparison of every book runs once more on that head: the first run, over 1,006,237 figures, found one lost turnover.
- **What the reviews of older data found, and who corrects it.** pinnacle (companies) and mistral (sole traders, taxi) opened 800 older files with 4.3 million figures, and no figure is wrong but by faults around the engine. Corrected or in work, all before the push: a question on an old number answered nil (fusion, `unknown-account`); "I have checked this" cleared by the change of format, an older book given to an MCP tool not converted, and an edit by an old number that leaves a book which does not open (fusion, `older-book-answers`); rents among the trade's lines in the Income Tax quick entry (nadir, 175d72726); **a quick entry that the browser stored reads as blank and doubles the return when it is typed again** (nadir, `stored-book-in-browser`; kestrel looks at Submit's own store for the same).
- **A figure that its owner will see change, and that is right now.** A Basic Sole Trader book on the taxi chart, read from its workbook or with an account of the owner's own, gave wrong boxes in the engine on npm (a net profit of 1,000 for 850 in mistral's case). The new engine gives the right ones.
- **Two marks on the Company workbook: the operator said yes on 2026-12-25** (linden, seen in the reconciliation picture). `TrialBalance` column A holds the 46 journal codes of JNL1 and is one character wide, so a cut letter stands before 46 names ("CTrade Creditors"): the number format `;;;` on those cells hides the text and keeps the lookup. `CorporationTax!C10` reads "Add back depreciation, goodwill and business entertainment" over a sum that has the result of disposals in it since WCT1: "Add back disposals, depreciation, goodwill and business entertainment". linden makes both before the last gate, and nothing more.
- **The browser's store has version 3** (nadir, `autosave.js`). A tab of the older site then finds no store, in place of a book that it reads as nil. After a rollback of the spreadsheets site the list of saved books is empty until the new site is back; the records stay. Submit's `/accounting/` is the same site through CloudFront, so both move in one deploy.
- **A taxi driver's Basic Sole Trader book reports bank charges as bad debts, and road tax as other expenses, in the quarterly update** (nadir; live today). husky corrects the boxes in the set (`taxi-chart-boxes`). The totals do not move.
- **Between the two releases, Submit on prod refuses 21 of 456 taxi-chart books that the new site writes** (pebble): a Basic Sole Trader book on the taxi chart with an account of the owner's own. Submit's engine, 1.2.123, says so with an error and gives no figure. The window ends when Submit's push of this set is on prod.
- **pebble's review of Submit: 10.8 million figures of 1,328 older files, 2,636 calls of the assistant's tools and 1,086 filled forms.** One wrong figure of this tree, the chart of a book whose numbers fit both charts (mistral, `chart-by-names`).
- **The set's joined head is blizzard's `integrate-w3b`** (20d099296). It takes `unknown-account`, `jnl11-pages` at 175d72726, `older-book-answers` and `stored-book-in-browser`; the last gate (`target/venture/ss-gate.sh <head>`) runs on the head that holds all four.
- **JNL9 never runs `scripts/generate-precision-code-data.cjs`.** `examples/precision-code-ltd/lines.jsonl` is kept by hand, and the script writes an old book over it (blizzard, 2026-12-25). Its master takes the long codes by `migrateToV5`.
- **A spreadsheets worker runs `git fetch --unshallow` before `npm test`.** Its clone is shallow, so the router sees no merge base and runs the full set: over two hours in place of 44 minutes for JNL8's checks. After the set, the line goes in the `collaborate` skill of both repositories; a change of that skill now would ask for a setup of every worker.
- diya-gl goes to npm with no stored token, by GitHub's identity token. The notice about npm tokens in its log needs no work here.
- Before the spreadsheets push, `../submit-worktrees/books-toolkit` moves to 69b726af7 or later. Its engine refuses `diya-gl/5` before release A. JNL14 moves it again.

## Waves

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| sheet | JNL5, JNL1, WCT1, RYT1, JNL6 | Opus; JNL5 and JNL6 Sonnet | `app/templates/ltd/`, `app/lib/diya-gl-roll-forward.js`, `app/lib/derivations/company-tax.js`, `app/templates-1/` (new), `app/products/ltd/`, `app/lib/calculators/ltd.js`, `app/lib/anchors/ltd.js`, `app/lib/app-resources.js`, `app/lib/diya-gl-view-server.js`, `scripts/build-diya-gl-bundle.mjs`, `scripts/build-runner.mjs`, `app/bin/write-sweep-set.js`, `diya-gl/README.md`, `diya-gl-docs.md` |
| faults | SPF1, SPF2 | Sonnet; SPF2 Haiku | `app/products/se/`, `.githooks/`, `app/test/written-workbook-stored-today.test.js` |

State: building since 2026-12-25 on `claude/venture-w01`, from 5dad049b2. sheet: linden (JNL1, then WCT1), pinnacle (WCT1's proof books), everest (RYT1's library part), dynamo (JNL5) and granite (JNL6's text). faults: mistral (SPF1) and dynamo (SPF2). Integrator: apex. The parts of W2 and W3 that share no file with W1 run beside it (operator, 2026-12-25: use every cloud session): jetty and kelp (JNL7), osprey and nadir (JNL8), fusion (JNL2's converter), husky (JNL9's generators), iota (JNL10's script). They land on W2's branch, after W1. The wave branch moved to 6769ecbbd (BMN10). A row is merged when its gates, unit and calc tiers pass; its browser tier runs on beside, and the wave's gate runs it again by shards. apex merges SPF1 and RYT1; blizzard merges W2's rows. Merged and in their long tests: SPF1, RYT1 and SPF2 (apex, then JNL5); both parts of JNL7, JNL8's checks and pages, JNL2's converter (blizzard, then JNL9's generators). Landed on `claude/venture-w01`: SPF1, RYT1, SPF2, JNL5 (02291ef3c). apex merges JNL1 (649db3416) with pinnacle's correction of its loans journal, and tests them once. WCT1 is down to 81 cells, each group tied to one of the four corrections. blizzard makes the tree for JNL2 (`claude/blizzard-integrate-jnl2-base`): W1, JNL1 and every row of JNL7, JNL8 and JNL2's order. Then fusion switches the ids (`target/venture/tasks/w3b-fusion.md`), and from its first push JNL9, JNL10 (two workers) and JNL11 run side by side. JNL1's workbook cells are all inside the operator's list (checked cell by cell).

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| names-library | JNL7 | Sonnet | the files of its brief, all in `app/lib/` |
| names-pages | JNL8 | Sonnet | the files of its brief: the checks, `app/products/`, the iXBRL files, `web/diya-gl.co.uk/public/products/`, `diya-gl-engine.js` |

State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| codes | JNL2, JNL9, JNL10 (two agents after its script, one for `app/test/` and one for `web/browser-tests/`), JNL11 | Opus for JNL2, then Sonnet | the whole repository, alone in its wave |

State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the reconciliation pages; `visual-review` of the Journals sheet's picture, the manual's section, the pickers and the trial balance, at 1440, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the pages and pictures, the fixes that the review finds |

State: pending.

### submit

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| captions | CAP1, VMF1, VMF2 | Sonnet | the scene scripts that they name, `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `ukPropertyPeriod.html` and its script, the Income Tax files of `app/http-simulator/scenarios/`, `scripts/lib/video/stepStill.js` |
| new-videos | YT23's four scripts: a VAT return, a confirmation statement, micro-entity accounts, a Company Tax Return | Opus | the four new `videos/*.json`, their entries in `videos/publish.json`, the option list of `video-capture.yml` |
| pictures | what MKS2 to MKS6 need: a phone width, a Welsh locale, obligations dated this year, a practice with three clients, an affiliate with referrals | Sonnet | `scripts/site-video-capture.js`, `videos/scene-script.schema.json`, `scripts/lib/video/browserLocale.js`, `app/http-simulator/routes/vat-obligations.js`, `vat-liabilities.js`, `agent-authorisation.js`, the VAT files of `app/http-simulator/scenarios/`, `app/bin/simulatorCommissionRoutes.js` |

State: building since 2026-12-25 on `claude/venture-w01`, from c95483745 (the tip of PR #1017). captions: bugle (CAP1), lantern (the scripts of VMF1 and VMF2), dusk (VMF1's pages and simulator) and nimbus (VMF1's recorder). new-videos: epoch (VAT return, done: `claude/venture-yt23-vat`), garnet (confirmation statement, done: `claude/venture-yt23-confirmation`), flint (micro-entity accounts, done: `claude/venture-yt23-micro`) and harbour (Company Tax Return, done but for its share capital). pictures: jasper (MKS2), indigo (MKS4), kestrel (MKS3, MKS5), onyx (MKS6, then the pictures) and bugle (the posts, done: the practice post is a draft until the catalogue lists the practice on prod). CAP1 is landed (06e9169a2, 7a718971b): cyclone plays its scripts. Beside W1: pebble (JNL12's list and test books). Landed to 8340707c3 (CAP1, MKS2 to MKS6, JNL12's test books, VMF1's pages and recorder, three of YT23's scripts). anvil has jasper's review and the recorder's last part next; then harbour's Company Tax Return, lantern's scripts, cyclone's captions, indigo's VAT scripts, onyx's correction of the practice's numbers and CIB1. The early gate on f10c3daeb: 5,171 browser tests passed; the content scan refuses three made-up VAT numbers (onyx corrects it); the unit, Java, Welsh and simulator parts run. The last gate runs on the wave's final head. Integrator: anvil. The task files are in `target/venture/tasks/`.

**W2** (after spreadsheets W3; the pin is a packed diya-gl of that wave until npm has the release)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| pin | JNL12 with RYT1's test (two agents: the code, then the tests), then JNL13 | Opus for JNL12's code, then Sonnet | both `package.json` files and lock files, the bundles, `mcp/`, `app/services/selfEmploymentAdjustments.js`, `web/public/lib/test-data-generator.js`, `scripts/write-video-books.js`, `videos/fixtures/ladder/`, `videos/books/`, `videos/manual-company.json`, `rolledBookPriorYear.test.js` and the tests of JNL12's brief |

State: pending.

**W3 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | MKS2 to MKS6: the five pictures and a post for each on the marketing site; `visual-review`, English and Welsh; `ui-ux-pro-max` | Sonnet | `web/marketing/`, the fixes that the review finds |

State: pending.

## Gates

- The gates run split across the idle workers, one part to a worker, on the integrator's newest head.
- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`. W1 also runs JNL1's cell comparison before WCT1's commit, and WCT1's four books after it. W3 runs `npm test -- --all`, `diya-gl/parity.sh` and the number-form books.
- **The workbooks that differ from `main` are the Company `Financialaccounts.xlsx` and `Fixedassets.xlsx`**, by a comparison of every file of `app/templates/`. Their changed cells are JNL1's list, `PubP&L!E39` and WCT1's list.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W1 runs the VAT, practice, commission and quarterly Income Tax suites. W2 runs the mcp tests, the books import browser tests, `diyaGlBehaviour`, the company suites and the 14 Income Tax suites, because the year-end adjustments and the quarter's sources read a book's accounts.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped on the laptop before the spreadsheets push.

## The push

1. **spreadsheets.** One pull request. ci proofs: `generate-ltd.yml` with `skip-commit` on the branch; JNL5's proof, release A (npm 1.2.123) writes a right workbook from the old address; a book in numbers opens on ci.diya-gl.co.uk, saves as `diya-gl/5` and opens again. `/auto-merge`. Prod proofs: the last two.
2. All four generators run, then a `deploy.yml` dispatch. **The Excel sweep** opens the Company packages, because their workbook changes. It needs the operator's Mac unlocked for about 25 minutes and closes every open workbook, so the operator hears of it at the start of the push. Then `publish-diya-gl.yml`. Wait until npm serves the version.
3. **submit**, with the pin moved from the packed file to npm. ci proofs: `mcpHostedBehaviour-ci` on a book saved in number form before the deploy, `diyaGlBehaviour-ci`, `submitVatBehaviour-ci`.
4. `/auto-merge`. Prod proofs: a `diya-gl/5` book opens in Submit; the marketing site shows the five pictures.

**Between the two pushes** a book saved at diya-gl.co.uk is `diya-gl/5`, and Submit reads it with release A.

## After the deploy

- **26 recordings**: CAP1's 15, and `accounts-and-tax-from-excel-company` and `mcp-harness`, whose captions named a test service too, VMF1's `manual-basic-sole-trader`, `short-file-small-company-accounts` and `vat-return-due-date`, VMF2's `file-dormant-accounts`, YT23's four and JNL13's `manual-company`. They run one after another. Before the set's push, `PIPELINE_VERSION` in `scripts/lib/video/pipelineVersion.js` goes from 11 to 12, because the recorder draws a headline in another place; `video:stale` then lists the older recordings, and records nothing by itself. Then `visual-review`, the publish and the guide's pictures.
- **YouTube takes at most 19 uploads with captions in a day** (500 of the day's 10,000 units each), so the uploads take two days.
- **JNL14** in the private repository.
- The sitting with the operator, on the day that they choose.

## When the set branch fails

- spreadsheets: W1 is a whole product, release B: the new Journals sheet, the Corporation Tax and the rolled year. It needs nothing of W2 and W3.
- submit: W1 needs nothing of the spreadsheets release.

## For the next set

- The marketing page says that an affiliate is paid in cash, and `referrals.toml` has `payCash = false`: no job on prod moves cash.
- Bundles page: the totals card of one pass is headed "All 1 passes" (`bundles.page.js`).
- The affiliate's page adds credit and cash into one Held, Payable and Paid.
- English on the signed-in Welsh VAT journey: "Day pass" in the bundles and the pass, "Toggle Developer Mode", and three messages of `submitVatCallback.page.js`. The list is `target/venture/keep/mks4-welsh-strings.md`.
- The recorder's highlight stays where it was drawn when the page moves under it: on the VAT form the ring sits 16 px low for about a second after the ninth digit of the VAT number.
- The VAT form calls a book "Self Employed book" where the DIYA-GL page has the name of the business.
- `confirmation-statement.html`: "What you need before you start" names neither the company authentication code nor each director's personal code, and "Price" reads "£9.99 a year ... or £61.35 for one filing" where the filing needs the bundle and the fee.
- Income Tax, not listed on prod: the UK property update sends four boxes as 0 when they are blank (`ALWAYS_SENT_IDS` in `uk-property-period-fields.js`); the losses and the tax liability pages show "Failed" to a person back from HMRC's sign-in when HMRC holds nothing (`continueAfterOAuth`), and say "HMRC has no ... on file yet" in English on the Welsh page; the UK and foreign property updates do not take the tax year from the period end, as the self-employment one does.
- **A Company book started on diya-gl.co.uk has no line for its share capital or an opening balance**, so the accounts that it makes show called up share capital of 0. Submit's micro-entity form takes the shares by hand. The page sends the person to the workbook.
- The UTR typed in Business details on diya-gl.co.uk does not reach the Company Tax Return form.
- A confirmed payroll line in a Basic Sole Trader or a Taxi Driver book counts in no figure and in no cell of the workbook. No page, command or tool can import one into such a book today.
- **The sole trader workbook's boxes 5 and 6 are each one day out.** They say "started after 6 April 2026" and "ceased before 5 April 2027", where HMRC's SA103S for 2025-26 says after 5 April and before 6 April. It is a change of a workbook, so it needs the operator's yes.
- A headline can stay over the page after HMRC's permission step in five more scripts, and the Save headline has no target in five (lantern's report on `claude/venture-vmf-scripts` names them). Look at them when each is recorded.
- **The Self Employed page cannot say that a bought asset is a car.** A car recorded with a purchase line lands on a Plant row and claims the annual investment allowance: £10,000 for a £10,000 car, where £1,800 is right, or £600 over 50g/km. The page does not ask for the CO2 emissions either. The first task for the next set.
- **Browser shards in CI.** With the two longest files split, the three shards take about 21 minutes each, because the total is 242 minutes of tests on 12 workers. A fourth shard gives about 15 minutes.
- **A payroll line in a sole trader's or a taxi driver's book counts in no cost** (kelp). No page and no tool makes one: the tool that adds a payslip is for a company's book and needs a declared employee, and only code that calls the engine's import reaches it. Either the calculators and the workbook writer count it in employee costs, or the engine refuses it in those books.
- **A sale in a Taxi Driver book on another account than fares** (fusion): the workbook holds it as a fare and reads it back so, while the report leaves it out of turnover (sales-product-c, other-income, investment-grants-received, bad-debts-written-off). It was so before the long codes.
- **Three points of pinnacle on a Company book, the same before the long codes.** Undo of an added account is refused once the book is saved, because the save writes the account's class. A book with a purchase on the owner's own account cannot be rolled ("no Purchases analysis column takes"). A restored version reads as about 30 changes on a book whose accounts gained their class.
- **The Self Employed workbook shows two tax figures for one year** (linden, on se-latest). `Profit & Loss Account!B44` "Income Tax & NI Liability" is 41,708.80 and `Income Tax!E18` is 46,165.42. B44 reads `Profit Forecast!C46`, whose taxable profit is 117,774.52 for 122,252.94, and the forecast has no line for the transition profit. A change of a workbook, so it needs the operator's yes. Two headings beside it: the Basic Sole Trader's short pages say "below £90000" at a turnover of 409,180, and "PAYMENTS ON ACCOUNT" is cut on the Taxi Driver's draft tax calculation.
- **Box 1 and the tax on an asset sale can turn on the order of a book's lines** (pebble, `target/venture/ref/order.mjs`; the same before the long codes). Find which sale takes which asset, and the rounding of box 1, when two lines of one day change places.
- **The browser page has no control that takes a payment's match off** (fusion). The refusal of an edit under a match says to take the match off first; the command and the assistant's tools can, the page cannot.
- **Two boxes of a taxi driver, by HMRC's notes** (husky, SA103F Notes 2026). A taxi or minicab driver's fuel goes in box 17, cost of goods; the Taxi Driver workbook and both products put it in box 20, car, van and travel expenses. `other-business-income` is turnover in a Basic Sole Trader book and other business income in a Taxi Driver book. No total and no tax moves. The workbook's Profit & Loss row moves with it, so it needs the operator's yes to that exact change.
