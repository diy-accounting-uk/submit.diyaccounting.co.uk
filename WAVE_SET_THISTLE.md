<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: thistle

**The set changes no workbook and nothing of the diya-gl library.** In spreadsheets it changes `web/diya-gl.co.uk/public/` and its tests alone, so no package is generated, no Excel sweep runs and no npm release is made. A worker who finds that `app/` must change stops and reports it.

## Operator assertions (verbatim)

> /wave-set PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md PLAN_PRODUCT_JOURNAL_CODES.md PLAN_GROWTH_ASSISTANT_JOURNEYS.md PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md (operator, 2026-12-23)

> cut into to with the 12 hour thistle wave set and put the remainder in a new wave set. (operator, 2026-12-24)

> "I recommend A to H" - agreed, just board tasks for this for now, I want solstice to land before widening scope (operator, 2026-12-23, on the Accounting tasks)

> also yes to  shall I add AL198, CT54, CT53 and NMK26 to thistle (operator, 2026-12-24; NMK26 went to the new set with the Income Tax forms)

## Status

defined 2026-12-23, corrected from anvil's review, refined and cut to 21 tasks on 2026-12-24, approved 2026-12-24 (the operator's `/collab-loop thistle`). Spreadsheets is on prod (PR #270). Submit's part (PR #1008, 796742c6e) is on prod since 2026-12-24 12:51Z as prod-796742c, with its ci proofs passed. Proved on prod: the filings file names VAT, accounts and the Company Tax Return and no Income Tax; the File buttons on both sites, and both forms filled from a company book; both open tools for a real Claude client with no sign-in; 70 deadline calls in four minutes, all answered. An open account copy saved itself 62 seconds after its last change on ci, on the same code. Stripe has the new description of Resident Pro, in test and in live mode (ACW10). PR #1009 (fa8eb76c6) put AMT7's listings on prod at 14:30Z, and version 0.1.10 is on npm and in the MCP registry. The ChatGPT listing 0.1.10 is published too. Left on `NEXT.md`: the sweep of the listings on 2026-12-31 (AMT7), and two things to see on prod (AMT6, CT54). Submit's wave branch starts from pull request #1003's head (1c7f2e34f), which is solstice's last. The other 18 tasks are wave set `ukulele` (`WAVE_SET_UKULELE.md`).

## The goal

Build and test in the cloud workers and on the laptop, then pay for one ci deployment and one prod deployment in each repository. Only a set branch is pushed. Spreadsheets goes first, because Submit serves its pages under `/accounting/` and ACW8 reads what ACW7 writes there.

Estimate: about 12 hours from the start to Submit on prod, and 10 to 15 as the range. The basis is solstice's measured hour for each task of a chain. The chain that sets it is ACW5, ACW11's API part, ACW8, ACW10, ACW12, the look wave, the Submit push. The spreadsheets push has to be on prod before the Submit push, and its chain is shorter.

## The set

21 tasks. The briefs are in `PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md` (ACW) and `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` (AMT); AL198, CT54 and CT53 have theirs on `NEXT.md`.

| Where | Whole tasks | Parts of tasks |
|---|---|---|
| spreadsheets, one pull request | ACW7, ACW1, ACW2, ACW3 (4) | ACW11 |
| submit, one pull request | ACW4, ACW5, ACW8 to ACW12, AMT1 to AMT6, AL198, CT53, CT54 (16) | none |
| After the deploy | AMT7 (1) | none |

Not in the set: the follow-ups of the storage proposal (D7, D11).

## The pages ask Submit what it takes

Spreadsheets is on prod some hours before Submit, and Submit on prod then has no accounts form that takes a book from a link and no hour rule for automatic saves. So the DIYA-GL pages ask.

- Submit serves one small public file. It names the kinds of filing that this environment lists and takes from a book (`vat`, `micro-entity-accounts`, `ct600`, and off prod `itsa-quarterly` and `itsa-annual`), and whether an account copy can save by itself. A build makes it from the catalogue and the hand-off parsers, so it cannot say more than the forms do. ACW4 builds it. `ukulele` adds its kinds and one field.
- The pages read it once for each visit. With no file, no answer or a file that does not read, they offer VAT alone. ACW3 builds the reader, and ACW11 uses it.
- **How it is served.** A static file of the web bucket with `max-age=300`, set as `PublishStack.java:56` does for the video list, and its own CloudFront behaviour with `publicDeadlinesResponseHeadersPolicy` (`EdgeStack.java:610`), which gives GET to the DIYA-GL origins for each request, cached or not. The distribution has 17 behaviours of 75. `EdgeStackTest` asserts the behaviour. diya-gl.co.uk's content security policy names https://submit.diyaccounting.co.uk in `connect-src` already, and `DiyaGlSiteStack.java:140` adds ci's Submit hosts outside prod. The local server (`app/bin/server.js`) serves it with the same header.
- This also corrects a fault of today: a Self Employed book on prod shows two Income Tax buttons (`products/se.js:1890`), and prod does not list those forms.

## The contracts between the two repositories

Both halves are built at the same time, so these are fixed here.

- **What Submit takes: `/diya-gl-filings.json`** on Submit's origin (`submitOrigin` in `cloud-config.js`): `{ "formatVersion": 1, "kinds": ["vat", "micro-entity-accounts", "ct600"], "accountSavesItself": true }`. `kinds` holds the names of `HANDOFF_PARSERS`. The pages ignore a name or a field that they do not know, and read any other `formatVersion` as no answer.
- **An automatic save: `PUT /api/v1/diya-gl/<bookId>`** with `"automatic": true` in the body and an `If-Match` header; the API refuses one with no `If-Match` (400). The version entry in the book's metadata then holds `"automatic": true`. When the newest version is automatic and was made in the same clock hour (UTC), the new version takes its place: it gets the next number, and the older one is deleted after the new metadata is written. A version that a person or an assistant saved is never replaced. A 412 writes nothing, and the app shows "Two copies differ". A save with no `automatic` field works as it does now.
- **The app's notes: `/accounting/autosave.js`** exports the reader of the notes (the account's version and its time beside the fingerprint, and each download) and `fingerprintOf`. ACW7's report gives the names and the fields, and ACW8 reads those.

## Facts for the briefs

- `public/` is `web/diya-gl.co.uk/public/` in spreadsheets.
- **A book that comes from a link or from the browser is read before it is used.** ACW4 and ACW8 pass it through the bundle's `readBookSource` before a figure or a file is made from it. A later format would otherwise give 0 in all nine VAT boxes with no error (tried on 1.2.122).
- **One link for a company's accounts.** ACW3 always sends `micro-entity-accounts`. Submit's form works out the size and sends the person on to the small company form, with the book, when the micro-entity form does not fit. The company parsers of `widgets/handoff-arrival.js` take a link with no figures (ACW4).
- **ACW9, what the code lacks.** (1) `handleSubscriptionUpdated` (`billingWebhookPost.js:722`) reads the bundle from its own record and never from the subscription, so a change of price today would leave the person on the old bundle: it must read the new price's bundle from the catalogue, grant that bundle with its tokens, end the old one, and change the record and the metadata, once for a repeated event. (2) `billingCheckoutPost.js:194` always starts a new subscription: a holder of an included bundle goes to the portal link instead. (3) `billingPortalGet.js` opens the portal with no flow and with the first bundle that has a customer id: the flow needs the subscription's own customer and item. (4) No script or stack holds the portal's configuration, and Stripe refuses an update to a price that its configuration does not list. A script makes it, for test and for live, as the `stripe-catalogue-sync` skill does for prices, and its id goes with the prices.
- **ACW9, checked 2026-12-24 in Stripe's documentation.** The change is an update of the subscription that the person has, not a second purchase. The customer portal's `subscription_update_confirm` link "display[s] update details, including the upcoming invoice and prorations, and handle[s] payment failures and 3D Secure" (https://docs.stripe.com/customer-management/portal-deep-links), takes one item, and returns to our address. Use it. A change from a month to a year moves the billing date to the day of the change. The page does not say that a failed payment leaves the old subscription as it was: prove it in Stripe's test mode first. If it does not, update through the API with `proration_behavior=always_invoice` and `payment_behavior=pending_if_incomplete`, after a preview (`/v1/invoices/create_preview`) with the same `proration_date`. A cancel of the old subscription after a new purchase is not used: its credit is not refunded by itself.
- **ACW2** decides by the width of the app, so the CSS uses a container query on the app's root, and `isMobilePortrait` (`shell.js:5611`) reads the same width through one function. The window query is in six files: `shell.js`, `diya-gl.css` (seven blocks from 1895), `ltd.css:177`, `se.css:60`, `taxi.css:261` and `taxi-views.css:167`.
- **AMT4** adds two tax sources: that self-employment and property income are added together, and HMRC's exemptions. Their `retrieved` date is the day of the read. `itsa-qualifying-income.json` holds the threshold's basis and not the addition.
- **AL198, CT54 and CT53 on the board, ACW9 and the emails.** Batch `ct-wait` owns the email files. ACW9 sends the existing `subscription-started` email and adds no kind.
- A spreadsheets worker cannot read Submit's plans: its brief carries the task's own text.

## Waves

A browser test belongs to the batch whose task names it. Batches that append to `i18n/cy.toml` or change a count in `infra/test/java` run side by side: the integrator joins them.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| frame | ACW7, ACW1, ACW2 | Opus | `public/autosave.js`, `cloud.js`, `shell.js`, `mode.js`, `frame.js`, `embedded.css`, `diya-gl.css`, `ltd.css`, `se.css`, `taxi.css`, `taxi-views.css`, `public/products/taxi-takings.js` |

State: landed 2026-12-24 (7c25c7af9). Its browser gate passed in four shards, and its other tiers passed with 4ae87631e.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| buttons | ACW3, then ACW11's app part | Opus | `public/submit-handoff.js`, `cloud-config.js`, `shell.js`, `cloud.js`, `frame.js`, `diya-gl.css`, `public/products/*.js` |

State: landed 2026-12-24 (956a4992e, a061407b9, da27413b0). The set merged as spreadsheets PR #270 (77cfba73b) and is on prod since 2026-12-24 07:27Z. Its pages are proved there: a book started, edited, kept and opened again in the column, expanded and on diya-gl.co.uk, the year at five widths, and the words of a filing view with no answer from Submit. The signed-in save, list, open and delete passed on ci (`diyaGlBehaviour-ci`); `diyaGlBehaviour-prod` has not run on it.

**W3 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of the app in its column and expanded, the table at each width and the File buttons, at 1440, 935, 801, 390 and 320, light and dark; `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: landed 2026-12-24 (41157a7d6, 69155f6b1).

### submit

**W1** (starts with spreadsheets W1)

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| tools | AMT1, AMT2, AMT4, then AMT3 | Opus | `app/functions/companies-house/companiesHousePublicDeadlinesGet.js` and its new service, `app/services/companiesHouseLookupLimit.js`, `mcp/lib/submit-tools.js`, `hosted-tools.js`, `server.js`, `app/functions/mcp/mcpHttp.js`, `McpStack.java`, the tax-source files and their module |
| edge | AMT5 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java` |
| billing | ACW9 | Opus | `app/functions/billing/`, `web/public/bundles.page.js`, the Stripe scripts, `submit.catalogue.toml` for the portal's id |
| ct-wait | AL198, CT54, then CT53 | Opus; AL198 and CT53 Sonnet | `app/functions/hmrc/hmrcCtReturnPost.js`, `app/services/hmrcCtSubmissionStatus.js`, `hmrcCtPendingReturnCheck.js`, `companiesHousePresenterPoll.js`, `app/lib/customerEmailRequest.js`, `customerEmailTemplates.js`, `app/functions/email/customerEmailSend.js`, `companies-house/fileCompanyTaxReturn.page.js` |
| list | ACW5, then ACW11's API part | Opus | `web/public/accounting.page.js`, `accounting/index.html`, `lib/book-store.js`, `lib/books-bundle.js`, `app/functions/diyaGl/diyaGlPut.js` |

State: landed 2026-12-24 (0b4a988c8), with W2's `counts` and `places`. The Java build, the unit, mcp and lint gates passed on that head. The rolling gate passed on 7e49cfd44 (kestrel), with its two test faults corrected. The whole gate passed on 20b366e1a too, and the docker build, the Java build and the three proxy suites on d197e297c. It passed on 876eb35f4, which holds `main` (4,531 browser tests), and the three corrections after it passed their own tests on e258ae4e5.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| counts | AMT6 | Sonnet | `mcpHttp.js`, `app/lib/requestSource.js`, `app/data/dynamoDbMcpSessionRepository.js`, the lake view, `BusinessViews.java`, `app/lib/operatorSnapshot/` |
| forms | ACW4, with the file that the pages ask | Opus | `widgets/handoff-arrival.js`, `widgets/books-import.js`, the accounts and Company Tax Return pages of `companies-house/`, `lib/book-store.js`, `lib/company-books.js`, `bundles.page.js`, the new file and its builder, `EdgeStack.java`, `EdgeStackTest.java`, `PublishStack.java` |
| places | ACW8 | Opus | `accounting.page.js`, `accounting/index.html`, `css/accounting.css`, `lib/book-places.js`, `lib/account-save.js` (both new) |

Each batch starts when the W1 batches whose files it takes have landed, and not when the whole wave has: `places` after `list`; `counts` after `tools`; `forms` after `edge`, `billing`, `ct-wait` and `list`. State: landed 2026-12-24 (ACW4: 63370a9e0, c785333bb, 78601bd00, 20b366e1a). indigo corrects the last points of `forms`.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| offer | ACW10 | Opus | `widgets/save-to-account-dialog.js` (new), `bundles.page.js`, `lib/next-form.js`, `submit.catalogue.toml`, `widgets/signed-out-panel.js`, `accounting.page.js` |

It starts after `places` and the accounts half of `forms`. State: landed 2026-12-24 (5e7c712a4).

**W4**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| copies | ACW12 | Opus | `lib/account-save.js`, `accounting.page.js`, the behaviour tests of the storage journey |

State: landed 2026-12-24 (fcb15f074, 4d5a8596c, 50ec75251).

**W5 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | the DIYA-GL brand in the blue of its live pages (`npm run marketing:build` on the laptop, then `-- images`: `tokens.css` aliases Submit's `--c-` tokens, which the cards must load; `marketing-site.test.js` fails two tests beside the sibling checkout until then); the guide and site screenshots of the changed pages, and the 386 guide pictures of 52 other videos that show the old menu (listed in bugle's 1ed90f166); `visual-review` of the list, Bundles, the filled accounts forms and the Company Tax Return page's wait, English and Welsh; `ui-ux-pro-max` | Sonnet | the pictures, the fixes that the review finds |

The 386 pictures ride a light publish of their own when they are not ready with the set. State: Bundles, the Resident Pro dialog and the filing emails are reviewed and corrected (bd409c935, 51109dd61); so are the accounts forms (339c69bfd), the list (92961b3cb) and the Company Tax Return page (815426a5e). bugle takes the last 86 pictures again.

## Gates

- Each spreadsheets wave branch: `npm test` with a `PASS` verdict, split by tier, and the browser tier by `--shard`.
- `git diff --name-only origin/main` on the spreadsheets set branch names no file of `app/` but tests, and no workbook.
- `diya-gl-embedded` runs against the Submit that is live, which has no file for the pages to ask: VAT alone is offered, no automatic save starts, and nothing else changes. It runs again against submit W2's head, with the file.
- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches.
- The submit set branch, on the laptop: the docker build, then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.
- `app/lib/provenance-data.js` is stamped only when a file that it lists changed: read that first, because its change alone would not start a generator (`generate-bst.yml` leaves it out).

## The push

1. **spreadsheets.** One pull request. ci proofs: a book started, edited and saved in the column and expanded; a year table at each width. `/auto-merge`. Prod proofs: the same, and `/accounting/` on Submit, where a company book offers no new button yet.
2. **submit**, when step 1 is on prod. ci proofs: `submitVatBehaviour-ci`, `bundleBehaviour-ci`, `paymentBehaviour-ci` (ACW9, Stripe's test mode), `mcpHostedBehaviour-ci`, `diyaGlBehaviour-ci`; a company book handed over by a link opens the filled forms; Claude's connector calls the two open tools with no sign-in.
3. `/auto-merge`. Prod proofs: the file names what prod lists, and no Income Tax kind; the File buttons then show on both sites and open filled forms; an account copy saves by itself; 70 `company_filing_deadlines` calls in five minutes all answer (AMT5, and the shared-address fault gone).

## After the deploy

- **AMT7**: the listings name the two open tools. Its `mcp/server.json` rides the next Submit pull request. The sweep of the listings runs a week later.
- `PLAN_PRODUCT_ACCOUNTING_WORKSPACE.md` is a candidate for the archive.

## When the set branch fails

- spreadsheets: W1 is a whole product. W2 adds the buttons.
- submit: each W1 batch stands alone. W3 and W4 need W2's `places`.

## Where the briefs' lines are now

Read by anvil on submit a71e96d9b and spreadsheets 57c9bbe70. A brief's other lines are right. Line numbers move with each push: find a function by its name.

| Brief | Says | Now |
|---|---|---|
| AMT5 | `EdgeStackTest.java` 957 | 983 |
