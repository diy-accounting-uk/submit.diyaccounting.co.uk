<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: thistle

**The set changes no workbook.** The one workbook change that the operator approved on 2026-12-23, JNL1, is outside this set, in `PLAN_PRODUCT_JOURNAL_CODES.md`.

## Operator assertions (verbatim)

> /wave-set PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md PLAN_PRODUCT_JOURNAL_CODES.md PLAN_GROWTH_ASSISTANT_JOURNEYS.md PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md (operator, 2026-12-23)

> yes, and do the split by just leaving the "Journal set" 9 tasks in PLAN_PRODUCT_JOURNAL_CODES.md and defining the one release thistle wave set. (operator, 2026-12-23, to the split into this set and a later journal set)

> "I recommend A to H" - agreed, just board tasks for this for now, I want solstice to land before widening scope (operator, 2026-12-23, on the Accounting tasks)

> also yes to  shall I add AL198, CT54, CT53 and NMK26 to thistle (operator, 2026-12-24)

The operator's answer on property income (2026-12-23): "Yes, add the four (Recommended)". PRA1, PRA2, PRA3 and PRA6 of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` join the set, with that plan's recommended decisions.

## Status

defined 2026-12-23, corrected from anvil's review and cut to one release for each repository the same day. Refined on 2026-12-24 against submit 096eee1cf and spreadsheets ee64e1975. Held until the operator starts it.

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first: Submit pins the diya-gl release that it makes, and serves its pages under `/accounting/`.

Estimate: about 24 hours from the start to Submit on prod. The basis is solstice's measured hour for each task of a chain. The chain that sets it is PRA1, JNL3, PRA2, PRA3, NMK10, NMK13, AFJ2, the spreadsheets push, the npm release, the Submit push.

## The set

39 tasks to do; AFJ1 is done. The briefs are in the plans; AL198, CT54 and CT53 have theirs on `NEXT.md`, and NMK26 in `PLAN_PRODUCT_USABILITY.md`. JNL1, JNL2 and JNL5 to JNL15 stay in `PLAN_PRODUCT_JOURNAL_CODES.md`.

| Where | Whole tasks | Parts of tasks |
|---|---|---|
| spreadsheets, one pull request | PRA1, PRA2, PRA3, JNL3, ACW7, ACW1, ACW2, ACW3 (8) | NMK10, NMK13, ACW11, AFJ2 |
| submit, one pull request | JNL4, PRA6, NMK10, NMK11, NMK12, NMK13, NMK15, NMK21, ACW4, ACW5, ACW8 to ACW12, AFJ2, AMT1 to AMT6, AL198, CT53, CT54, NMK26 (26) | none |
| After the deploy | NMK14, AMT7, AFJ3, AFJ4, AFJ5 (5) | none |

Not in the set: PRA4, PRA5, PRA7 and PRA8 (held in their plan), and the follow-ups of the storage proposal (D7, D11). Without PRA4 the package leaves property lines out and does not name them; without PRA5 a landlord starts from the quick entry.

## The pages ask Submit what it takes

Spreadsheets is on prod some hours before Submit, and Submit on prod then has no form for a company book, no reader for a property book and no hour rule for automatic saves. So the DIYA-GL pages ask.

- Submit serves one small public file. It names the kinds of filing that this environment lists and takes from a book (`vat`, `micro-entity-accounts`, `ct600`, `itsa-quarterly`, `itsa-annual`, `uk-property`, `foreign-property`), and whether an account copy can save by itself. A build makes it from the catalogue and the hand-off parsers, so it cannot say more than the forms do. ACW4 builds it.
- The pages read it once for each visit. With no file, no answer or a file that does not read, they offer VAT alone. ACW3 builds the reader; NMK10, NMK13 and ACW11 use it. Property quick entry, its new-book option and the automatic save show only when the file names them.
- **How it is served.** A static file of the web bucket with `max-age=300`, set as `PublishStack.java:56` does for the video list, and its own CloudFront behaviour with `publicDeadlinesResponseHeadersPolicy` (`EdgeStack.java:610`), which gives GET to the DIYA-GL origins for each request, cached or not. The distribution has 17 behaviours of 75. `EdgeStackTest` asserts the behaviour. diya-gl.co.uk's content security policy names https://submit.diyaccounting.co.uk in `connect-src` already, and `DiyaGlSiteStack.java:140` adds ci's Submit hosts outside prod. The local server (`app/bin/server.js`) serves it with the same header.
- This also corrects a fault of today: a Self Employed book on prod shows two Income Tax buttons (`products/se.js:1890`), and prod does not list those forms.

## Facts for the briefs

- **AFJ1 is done** (2026-12-24, ahead of the set). Submit holds no copy of a book (operator, 2026-12-24). A saved book opens by the sealed link that `open_book_link` makes now. A book of the chat goes in the link's `#book=` part, which diya-gl.co.uk reads now, and the review card's button opens it. Whether claude.ai keeps the link of a tool result's `_meta` from the model is read on ci after the push: if the model sees it, nothing breaks and the answer is longer. Income Tax is not in AFJ2: it is AFJ6 of `PLAN_PRODUCT_ITSA_APPROVAL.md`.
- `public/` is `web/diya-gl.co.uk/public/` in spreadsheets. The plans' line numbers date from before solstice: "Where the briefs' lines are now" has the current ones.
- **One long code, one meaning, for property too.** JNL3's tables cover PRA1's accounts. Their long codes take the prefix `uk-property-` or `foreign-property-` and the account's name, such as `uk-property-repairs-and-maintenance`.
- PRA1 changes the v4 schemas, and JNL3 makes the v5 schemas from them. PRA1 is therefore first, in the same batch.
- JNL3 and JNL4 are here so that the journal set needs one release for each repository. JNL3's readers take both forms, and every writer keeps the old one: nobody sees a change.
- **A book that comes from a link or from the browser is read before it is used.** ACW4 and ACW8 pass it through the bundle's `readBookSource` before a figure or a file is made from it. Without that, a `diya-gl/5` book gives 0 in all nine VAT boxes and no error (tried on 1.2.122). Each has a test with a `diya-gl/5` book, run after JNL4.
- **One link for a company's accounts.** ACW3 always sends `micro-entity-accounts`. Submit's form works out the size and sends the person on to the small company form, with the book, when the micro-entity form does not fit. The company parsers of `widgets/handoff-arrival.js` take a link with no figures (ACW4).
- NMK21's picture builder exists (`itsa-se`, `itsa-bst` and `itsa-taxi` in spreadsheets `build-workbook-screenshots.js`): run it. JNL3's message for a later book exists too (`diya-gl-interchange.js:114`): what is left is that `schemaVersionOf` takes an unknown marker as v2, and that the message names the format.
- **NMK10, checked 2026-12-24.** The library never sends one total of expenses: `deriveItsaQuarterlyUpdate` calls it "a customer election ... never derived from the book" (`se-derivations.js:437`). No line and no account can mark a disallowable part; the library works out box 44 (depreciation) alone. So two fields are new in the v4 and v5 schemas, and batch `library` adds them with PRA1: one on the book, that its expenses go as one total (allowed up to the VAT threshold), and one on a purchase line, the amount that is not allowable. NMK10 then derives `consolidatedExpenses` and each `periodDisallowableExpenses` field from them, and the quick entry asks for both.
- **PRA2 and PRA3, checked 2026-12-24** in HMRC's Property Business (MTD) 6.0 definition and with 74 requests to its sandbox (`../private.diyaccounting.co.uk/engineering/submit/evidence/thistle/hmrc-property-facts.md`). HMRC takes one total of expenses beside the residential finance costs, and beside the ones brought forward, for UK and foreign property, by country for 2025-26 and by property from 2026-27. It refuses the total only beside another single expense (`RULE_BOTH_EXPENSES_SUPPLIED`). All foreign properties use one kind, a total or single expenses. The API has no turnover limit, and HMRC's service guide has one: under £90,000. So: PRA2 stops refusing the pair (`derivations/uk-property.js` 159 to 161) and gains the cost brought forward; PRA3 gives the total with both costs apart, one kind for every entry; both offer the total only under £90,000.
- **Three places in Submit refuse or drop what HMRC takes**, and NMK11 and NMK13 correct them: `app/lib/foreignPropertyBody.js:59` refuses a foreign total beside a residential cost; `web/public/lib/foreign-property-fields.js:240` and `uk-property-period-fields.js:223` leave the residential cost out when the total is chosen. The adjustments and the annual submission share `foreignPropertyBody.js`: check HMRC's definition of each before the shared function changes. None of these pages is listed on prod.
- **ACW9, what the code lacks.** (1) `handleSubscriptionUpdated` (`billingWebhookPost.js:722`) reads the bundle from its own record and never from the subscription, so a change of price today would leave the person on the old bundle: it must read the new price's bundle from the catalogue, grant that bundle with its tokens, end the old one, and change the record and the metadata, once for a repeated event. (2) `billingCheckoutPost.js:194` always starts a new subscription: a holder of an included bundle goes to the portal link instead. (3) `billingPortalGet.js` opens the portal with no flow and with the first bundle that has a customer id: the flow needs the subscription's own customer and item. (4) No script or stack holds the portal's configuration, and Stripe refuses an update to a price that its configuration does not list. A script makes it, for test and for live, as the `stripe-catalogue-sync` skill does for prices, and its id goes with the prices. **The live run is a write to Stripe and needs the operator's yes before the Submit push.**
- **ACW9, checked 2026-12-24 in Stripe's documentation.** The change is an update of the subscription that the person has, not a second purchase. The customer portal's `subscription_update_confirm` link "display[s] update details, including the upcoming invoice and prorations, and handle[s] payment failures and 3D Secure" (https://docs.stripe.com/customer-management/portal-deep-links), takes one item, and returns to our address. Use it. A change from a month to a year moves the billing date to the day of the change. The page does not say that a failed payment leaves the old subscription as it was: prove it in Stripe's test mode first. If it does not, update through the API with `proration_behavior=always_invoice` and `payment_behavior=pending_if_incomplete`, after a preview (`/v1/invoices/create_preview`) with the same `proration_date`. A cancel of the old subscription after a new purchase is not used: its credit is not refunded by itself.
- A spreadsheets worker cannot read Submit's plans or the private one. The brief of PRA1 to PRA3 carries, from the property accounts plan, "The accounts and tags", "The derivations", "Tests" and the task's entry; it holds no customer data. PRA1 leaves the Submit fixtures to PRA6. PRA2 drops the check against DGU21, because the operator took DGU21 out on 2026-12-23.
- **ACW2** decides by the width of the app, so the CSS uses a container query on the app's root, and `isMobilePortrait` (`shell.js:5611`) reads the same width through one function. The window query is in six files: `shell.js`, `diya-gl.css` (seven blocks from 1895), `ltd.css:177`, `se.css:60`, `taxi.css:261` and `taxi-views.css:167`.
- **AMT4** adds two tax sources: that self-employment and property income are added together, and HMRC's exemptions. Their `retrieved` date is the day of the read. `itsa-qualifying-income.json` holds the threshold's basis and not the addition.
- **AL198, CT54 and CT53 on the board, ACW9 and the emails.** Batch `ct-wait` owns the email files. ACW9 sends the existing `subscription-started` email and adds no kind.
- ACW10 and AFJ2 both carry a person through sign-in and the purchase with `web/public/lib/next-form.js`. ACW10 is first, and AFJ2 uses what it leaves.
- NMK11 also takes the form hints that NMK14 names, so that NMK14 changes video files alone.

## Waves

A browser test belongs to the batch whose task names it. Batches that append to `i18n/cy.toml` or change a count in `infra/test/java` run side by side: the integrator joins them.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| library | PRA1, then JNL3 | Opus | `app/lib/property-accounts.js`, `account-codes.js`, `journal-codes.js` (all new), `account-classes.js`, `app-resources.js`, `diya-gl-canonical.js`, `diya-gl-loader.js`, `diya-gl-interchange.js`, `diya-gl-roll-forward.js`, `diya-gl-new-book.js`, `xlsx-exporter.js`, `book-checks.js`, the v4 and v5 schemas |
| frame | ACW7, ACW1, ACW2 | Opus | `public/autosave.js`, `cloud.js`, `shell.js`, `mode.js`, `frame.js`, `embedded.css`, `diya-gl.css`, `ltd.css`, `se.css`, `taxi.css`, `taxi-views.css`, `public/products/taxi-takings.js` |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| derivations | PRA2, PRA3 | Opus | `app/lib/derivations/`, `diya-gl/README.md`, the property tests |
| buttons | ACW3, then ACW11's app part | Opus | `public/submit-handoff.js`, `cloud-config.js`, `shell.js`, `cloud.js`, `frame.js`, `diya-gl.css`, `public/products/*.js` |

State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| entry | NMK10's DIYA-GL half, then NMK13's summary view and hand-off kind | Opus | `public/summary-entry.js`, `submit-handoff.js`, `shell.js`, `bst.html`, `taxi.html`, `public/products/se.js`, `bst.js`, `taxi.js`, `app/lib/diya-gl-new-book.js`, `app/lib/derivations/itsa.js`, `app/lib/calculators/se-derivations.js` |

State: pending.

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's DIYA-GL half | Opus | `public/filing-view.js` (new), `shell.js`, `submit-handoff.js`, `diya-gl.css`, `ltd.html`, `se.html` |

State: pending.

**W5 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of the app in its column and expanded, the File buttons, the quick entry and the filing view, at 1440, 935, 801, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: pending.

### submit

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| tools | AMT1, AMT2, AMT4, then AMT3 | Opus | `app/functions/companies-house/companiesHousePublicDeadlinesGet.js` and its new service, `app/services/companiesHouseLookupLimit.js`, `mcp/lib/submit-tools.js`, `hosted-tools.js`, `server.js`, `app/functions/mcp/mcpHttp.js`, `McpStack.java`, the tax-source files and their module |
| edge | AMT5 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java` |
| billing | ACW9 | Opus | `app/functions/billing/`, `web/public/bundles.page.js`, the Stripe scripts, `submit.catalogue.toml` for the portal's id |
| ct-wait | AL198, CT54, then CT53 | Opus; AL198 and CT53 Sonnet | `app/functions/hmrc/hmrcCtReturnPost.js`, `app/services/hmrcCtSubmissionStatus.js`, `hmrcCtPendingReturnCheck.js`, `companiesHousePresenterPoll.js`, `app/lib/customerEmailRequest.js`, `customerEmailTemplates.js`, `app/functions/email/customerEmailSend.js`, `companies-house/fileCompanyTaxReturn.page.js` |
| list | ACW5, then ACW11's API part | Opus | `web/public/accounting.page.js`, `accounting/index.html`, `lib/book-store.js`, `lib/books-bundle.js`, `app/functions/diyaGl/diyaGlPut.js` |

State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| counts | AMT6 | Sonnet | `mcpHttp.js`, `app/lib/requestSource.js`, `app/data/dynamoDbMcpSessionRepository.js`, the lake view, `BusinessViews.java`, `app/lib/operatorSnapshot/` |
| forms | ACW4, with the file that the pages ask | Opus | `widgets/handoff-arrival.js`, `widgets/books-import.js`, the accounts and Company Tax Return pages of `companies-house/`, `lib/book-store.js`, `lib/company-books.js`, `bundles.page.js`, the new file and its builder, `EdgeStack.java`, `EdgeStackTest.java`, `PublishStack.java` |
| places | ACW8 | Opus | `accounting.page.js`, `accounting/index.html`, `css/accounting.css`, `lib/book-places.js`, `lib/account-save.js` (both new) |

`forms` starts after `ct-wait` lands, because both change the Company Tax Return page. ACW8 reads what ACW7 writes, through `/accounting/autosave.js`, which the DIYA-GL site serves. State: pending.

**W3** (after spreadsheets W3; the pin is a packed diya-gl of that wave until npm has the release)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| income-tax | JNL4, PRA6, NMK10's Submit half, NMK11 with NMK12 and NMK21, NMK13's pages, then NMK15 | Opus; NMK12, NMK15 and NMK21 Sonnet | both `package.json` files and lock files, the bundles, `mcp/test/fixtures/`, `widgets/books-import.js`, `widgets/handoff-arrival.js`, `web/public/hmrc/itsa/`, the Income Tax field modules, the Income Tax tests and steps, `scripts/build-mtd-calendar.mjs` |
| offer | ACW10 | Opus | `widgets/save-to-account-dialog.js` (new), `bundles.page.js`, `lib/next-form.js`, `submit.catalogue.toml`, `widgets/signed-out-panel.js`, `accounting.page.js` |

income-tax is a chain of agents on one branch. NMK15's private half, the questionnaire pass, needs no pull request. State: pending.

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| journey | AFJ2's Submit half: the connector, then the form | Opus | the Submit half of "AFJ2's file list" in `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` |
| copies | ACW12 | Opus | `lib/account-save.js`, `accounting.page.js`, the behaviour tests of the storage journey |
| check-page | NMK26 | Sonnet | the period, amend and annual pages of `web/public/hmrc/itsa/`, `css/check-your-answers.css` |

State: pending.

**W5 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the Company Tax Return page's wait and the Income Tax check page; the guide and site screenshots of the changed pages, and the 386 guide pictures of 52 other videos that show the old menu (listed in bugle's 1ed90f166); `visual-review` of the list, Bundles, the filled accounts forms and the Income Tax forms, English and Welsh; `ui-ux-pro-max` | Sonnet | the pictures, the fixes that the review finds |

State: pending.

## Gates

- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`.
- **No workbook differs from `main`**, by a comparison of every file of `app/templates/`. JNL3 writes byte for byte what the release before wrote, the version stamp apart.
- `diya-gl-embedded` runs against the Submit that is live, which has no file for the pages to ask: VAT alone is offered, no automatic save starts, and nothing else changes. It runs again against submit W2's head, with the file.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W3 runs the 14 Income Tax suites.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped on the laptop before the spreadsheets push.

## The push

1. **spreadsheets.** One pull request. ci proofs: a book started, edited and saved in the column and expanded; a year table at each width; the filing view; the self-employment quick entry. `/auto-merge`. Prod proofs: the same, and `/accounting/` on Submit, where a company book offers no new button yet.
2. All four generators run, because the set changes `app/lib/`. Then a `deploy.yml` dispatch. **The Excel sweep:** first compare each workbook inside the new packages with the one that the last sweep opened (`main` at 0b0ce70bf). The set changes no template, so the workbooks can be the same bytes, and the `excel-sweep` status then names that comparison. A workbook that differs is swept: that needs the operator's Mac unlocked for about 25 minutes and closes every open workbook, so the operator hears of it at the start of the push. Then `publish-diya-gl.yml`. Wait until npm serves the version.
3. **submit**, with the pin moved from the packed file to npm. Before the push: the operator's yes to the live run of ACW9's portal script. ci proofs: `submitVatBehaviour-ci`, `bundleBehaviour-ci`, `paymentBehaviour-ci` (ACW9, Stripe's test mode), `mcpHostedBehaviour-ci`, `diyaGlBehaviour-ci`; a `diya-gl/5` book opened, saved, handed over by a link (ACW4) and saved from the browser's copy (ACW8); Claude's connector calls the two open tools with no sign-in.
4. `/auto-merge`. Prod proofs: the file names what prod lists, and no Income Tax kind; the File buttons then show on both sites and open filled forms; an account copy saves by itself; 70 `company_filing_deadlines` calls in five minutes all answer (AMT5, and the shared-address fault gone).

## After the deploy

- **NMK14**: the Income Tax scripts and their 14 recordings on the simulator and ci, `visual-review`, and the light publish of `PLAN_OPS_VIDEO_PUBLISHING.md`.
- **AMT7**: the listings name the two open tools. Its `mcp/server.json` rides the next Submit pull request. The sweep of the listings runs a week later.
- **AFJ3, AFJ4** with the operator, who signs in to claude.ai and chatgpt.com. Then **AFJ5**. In the same sitting: "Allowed link URIs" of the Claude directory listing gets https://diya-gl.co.uk and Submit's address, so that Claude opens the card's link with no question.
- The journal set can be defined: Submit on prod reads both forms.

## When the set branch fails

- spreadsheets: W1 is a whole product (the frame and a library that reads both forms). W2 adds the buttons.
- submit: W1 and W2 need spreadsheets on prod and nothing of its npm release. JNL4 alone is enough for the journal set.

## Where the briefs' lines are now

Read by anvil on submit a71e96d9b and spreadsheets 57c9bbe70. A brief's other lines are right. Line numbers move with each push: find a function by its name.

| Brief | Says | Now |
|---|---|---|
| JNL3 | `app-resources.js` 46, 165, 179, 193 | 54, 196, 210, 223 |
| JNL3 | `migrateToV4` at `diya-gl-loader.js` 330, `diya-gl-roll-forward.js` 770 | 382, 785; `diya-gl-interchange.js` 388 |
| JNL3 | `xlsx-exporter.js` 1846 and after | 1865 and after |
| JNL3 | Nine patterns `^[0-9]{4}$` in the v4 book schema | Eight: the six `accounts` tables, `openingBalances.bankAccounts`, `importLog[].bankAccountID`. `diya-gl:statementBalances` has none |
| JNL4 | `package.json` 454; `book-tools.js` 494 | 459; 496 |
| NMK10 | `products/se.js` 1800; hand-off list 39 to 43 | 1890; 65 to 69 |
| NMK10 | `books-import.js` 1328 to 1443 | `handoff-arrival.js` 102 to 228, and `FILLERS` in `books-import.js` |
| NMK11 | `books-import.js` 312, 380, 424, 480, 490 | 260, 328, 372, 428, 438 |
| NMK11 | The Income Tax pages | Two lines further down |
| AFJ2 | `vat-fill.js` 134; `vat-return-record.js` 148 | 246; 141 |
| AMT5 | `EdgeStackTest.java` 957 | 983 |
