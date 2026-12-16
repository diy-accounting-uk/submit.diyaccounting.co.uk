<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: more donations per download, larger donations, and a Resident Pro way to download

Status: reviewed again 2026-12-12 (three rounds; the operator settled round 3's two choices on 2026-12-12: `enforceBundles` follows `includes`, and the spreadsheets scripts load with `crossorigin="anonymous"`); DON6c is held in `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_FENNEL.md` (operator, 2026-12-12), its spreadsheets half on prod with fennel A (spreadsheets PR #248, 2026-12-15) and its submit half on prod with Submit 1 (submit PR #959, prod-d624da8, 2026-12-15); DLB1 is on prod with fennel B (spreadsheets PR #250, 2026-12-15), its look review and prod proof a row on `NEXT.md`; DON7 and ODON2 are rows on `NEXT.md`. Repositories: `../spreadsheets.diyaccounting.co.uk` (the donate page, the download page, the packages), submit (the Stripe catalogue, the analytics, the Resident Pro activity). DON1 to DON4, DON6a and DON6b are on prod with wave set equinox (spreadsheets PR #245, submit PR #950, 2026-12-14); DON6b's signed-in proof passed on prod on 2026-12-14.

## Operator assertions (verbatim)

> Please expand on the donation pricing stuff into a new PLAN_*.md doc including "To raise the average donation": 1, 2 although I think [12,24,45] and align strpe and pay pal, (not 3 it's too messy), 4 and 5 combined as this expanding to a resident-pro upsell that includes a new "activity" to "Download Spreadsheets" with same features as the spreadsheets site downloads page but there's no donation path and the downloaded packages are added to a list with the generated ones showing a generate link and the static ones showing a direct link, and the user should be able to delete the items from the list. from from this list "To raise the donation rate": 6-ish we need more links back to the spreadsheets and submit site on the spreadsheets but the donation is a nag click to file.. made by... but not invasive, 7 ok propose something factual, 8 explore this but I don't want to pay to job the payment scheme, 9 - explain what is changeing from and to. "10. Thank donors on the page they return to, and invite them to share. " - yes, on the way back from donation and some easy click to share for socials stuff

(operator, 2026-12-11)

## Goals

1. More donations per 100 spreadsheet downloads than the baseline below.
2. A larger average donation than the baseline below.
3. A paid way to download the spreadsheets with no donation step: Resident Pro's "Download spreadsheets" activity and its list.
4. Each change measured against the baseline.

## Where it stands

Measured 2026-12-11 for 11 October to 11 December, so each change can be judged against it with CPA2's chart:

| Figure | Value |
|---|---|
| Donations per 100 zip downloads | 6.8 (30 donations, 443 browser zip downloads) |
| Average donation | £16 |
| Donations a week | 3.6 (£58 a week, full weeks) |
| By option | PayPal 9 (£151), £10 9, £20 7, £45 2, Any amount 3 (£6 in all) |

At about 3.6 donations a week, a change smaller than about 30% does not show in less than eight weeks. Change one thing at a time where the tasks allow, and compare eight-week periods.

GEN1 (the generated package's in-page donation choice) is on spreadsheets main (PR #242, 7b3f02b77). It adds `DONATE_AMOUNTS` and the generated `public/lib/donate-links.js` to `scripts/build-donate-page.mjs`, and the choice to `public/lib/generate-package.js`.

Google Pay was turned on in the live Stripe account on 2026-12-12; Apple Pay was already on.

> Add a task for these buttons, the names are confusing: [Image #9] "Package ready to download" is not obvious that it leads to generation something like "Populate with Companies House data", and similarly "Generate" is "Generate <Your company> <year end> spreadsheets" and new download button "Download with optional donation" to be "Download <Your company> <year end> with
>   optional donation" and the lower "Download with optional donation" is Download for March 2027 with optional donation" also see the confusing upper and lower buttons and repeated graphic [Image #10]. (board it but don't add to fenel unless it will go in without disrupting current work, perhaps in spreadsheets PR B.)

(operator, 2026-12-14; the images are the download page's company lookup for DIY ACCOUNTING LIMITED, year ended 31 March 2027)

> "Option: 3. Rebuild it on return" - but it's not "rebuild", just "build" because we'll go: "Populate with Companies House data" -> "Generate <Your company> <year end> spreadsheets with optional donation" - donation path and subtle "Download without donating" - then it say's generating on return, does the generation and displays "Download <Your company> <year end>". How's that?

(operator, 2026-12-14, choosing how the generated package's download follows the donation)

## Tasks

| Id | Task | Repository | Waits on | Model | Size |
|---|---|---|---|---|---|
| DON1 | The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal | spreadsheets, submit | none | Sonnet | ~10 files |
| DON2 | The Apple Pay and Google Pay marks on the donate page | spreadsheets | none | Sonnet | ~3 files, 2 images |
| DON3 | A thank-you and share links on the page a donor returns to | spreadsheets | none | Sonnet | ~4 files |
| DON4 | A factual line on the donate page and the generated package's choice | spreadsheets | none | Sonnet | ~3 files |
| DON6a | Resident Pro's spreadsheet downloads list: the store and the API | submit | none | Opus | ~8 files |
| DON6b | Resident Pro's "Download spreadsheets" page and its list | submit, spreadsheets | DON6a | Opus | ~12 files |
| DON6c | The Resident Pro upsell line on the donate page and in GEN1's choice | spreadsheets, submit | DON6b | Sonnet | ~3 files |
| DLB1 | Button names on the download page, one Workbook Links note, and the generated package built after the donation | spreadsheets | none | Opus | ~7 files |
| DON7 | The PayPal Donate button's suggested amounts match Stripe's | PayPal account (operator) | DON1 | operator | 0 files |

### DON1. The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal

Today the Stripe Payment Links are £10, £20, £45 and Any amount (preset £15, minimum £1: `scripts/stripe-spreadsheets-setup.js` lines 124 to 127); the three Any amount donations paid £2 each. PayPal is one hosted Donate button (`hosted_button_id` `XTEQ73HM52QQW` in `web/spreadsheets.diyaccounting.co.uk/donate.template.html`), where the donor types any amount on PayPal's page.

Do:

1. In `scripts/stripe-spreadsheets-setup.js`, make the prices £12, £24 and £45, and add an Any amount price with preset £24 and minimum £5. The script finds an existing custom price by `custom_unit_amount.enabled` alone (line 115) and an existing link by its label (line 138), so it would reuse the £15 one: match the custom price on its preset and minimum too, and give its link a new label (`custom-24`). Run it in the test sandbox (`acct_1SyN31FdFHdRoTOj`), then live (a Stripe write: the operator's yes first).
2. Rename the keys `amount10` and `amount20` to `amount12` and `amount24` everywhere they are read or written: the setup script (lines 162 to 190), `web/spreadsheets.diyaccounting.co.uk/donate-links.toml` (`[ci]` and `[prod]`), `PLACEHOLDERS`, `DONATE_AMOUNTS` (with its `amount` and `label`) and `DIYA_GL_DONATE_LINK` (`links.amount10`) in `scripts/build-donate-page.mjs`, the template's buttons with their text and `data-amount`, `web/browser-tests/spreadsheets-download-generate.browser.test.js` lines 240 and 241, and `web/browser-tests/site-ecommerce-events.browser.test.js` lines 167, 168 and 172 (they click `data-amount="20"` and expect the value 20). The DIYA-GL donation prompt's button reads "Donate £10" and opens `DIYA_GL_DONATE_LINK` (`web/diya-gl.co.uk/public/shell.js` line 4331): make it "Donate £12".
3. In submit: add `[[payment_link]]` entries to `infra/stripe/stripe.toml` for `donation-12`, `donation-24` and the new Any amount link (bundle id `donation-custom`; the table is keyed by URL). Keep the old entries: `stripeReconcile.js` resolves each past charge to its bundle id through this URL table (lines 91 to 96 and 175 to 177), so no metadata write is needed. Add `donation-12` and `donation-24` to `STRIPE_DONATION_PRODUCT_FILTER` in `app/lib/operatorSnapshot/donationFilters.js`, keeping the old ids, and update `app/unit-tests/lib/operatorSnapshot/donationFilters.test.js`.
4. PayPal: find whether the hosted Donate button takes a preset amount (the `amount` field of the Donate form, or the button's own suggested amounts in PayPal's settings). Read PayPal's current Donate button documentation first. When the form takes `amount`, show £12, £24, £45 and Any amount for PayPal too, as buttons that set the `amount` field of the one form (`#paypal-donate-form`). Keep one `hosted_button_id` field on the page: submit's `infra/paypal/paypal-assert.js` fails when it finds more than one (lines 84 to 86). When only the settings can do it, write the console steps from the documentation (the exact path and labels, with the URL) as an operator step. Result (ci, 2026-12-14): the form does not take `amount`. The £12 button opened PayPal's page with the button's own £10, £20, £45 and Other, none selected. The operator chose one "Donate with PayPal" button with no amount, in place of the four, before the equinox spreadsheets PR merges; the operator changes the button's suggested amounts in PayPal to £12, £24 and £45.

The old Payment Links stay active, so an old link in an open tab still takes a donation under its old bundle id.

Proof: a unit test reads `infra/stripe/stripe.toml` and maps each new link URL to its bundle id; on prod, the donate page and GEN1's choice show £12, £24, £45 and Any amount, and Any amount opens at £24 and refuses less than £5.

### DON2. The wallet marks on the donate page

Google Pay was turned on in the live account's default payment method configuration (`pmc_1SyN3HCD0Ld2ukzIJhbmqFTD`) on 2026-12-12 (operator's yes); Apple Pay and Link were already on, and all four donation Payment Links use that configuration. No wallet fee, setup fee or domain registration applies to Stripe-hosted links (https://stripe.com/gb/pricing, https://docs.stripe.com/apple-pay?platform=web, https://docs.stripe.com/google-pay?platform=web).

Do, in `../spreadsheets.diyaccounting.co.uk`: in `web/spreadsheets.diyaccounting.co.uk/donate.template.html`, replace the hint "Secure payment via Stripe" under the amounts with one muted line "Card, Apple Pay or Google Pay through Stripe" and the two acceptance marks beside it. Take each mark from its owner's official artwork, unchanged, and follow its usage rules (size, clear space, no recolouring, no wording that implies endorsement): Apple's Apple Pay marketing guidelines (https://developer.apple.com/apple-pay/marketing/) and Google's Google Pay brand guidelines (https://developers.google.com/pay/api/web/guides/brand-guidelines); save them under `public/images/` with their licence note in the commit body. The amounts stay the main action; PayPal and "Download without donating" stay as they are.

Tests: the donate page's browser test finds the line and both marks with alt text. Gates: that repository's `npm test` router; the `visual-review` skill on `donate.html` at desktop and phone widths. Proof: on prod, the donate page shows the line and the marks, and the £12 link shows Google Pay in Chrome on Android and Apple Pay in Safari on an iPhone.

### DON3. A thank-you and share links on the page a donor returns to

A Stripe donation returns to `download.html?stripe=success`, and PayPal to `download.html?st=Completed` (`public/lib/download-page.js` lines 85 to 107). Today the page shows the thank-you placement (`submit-step-thanks`) only when `sessionStorage` holds the package chosen before the donation. GEN1's donation opens Stripe in a new tab, so that return holds no package and shows nothing.

Do:

1. On every donation return, with or without a saved package, thank the donor in one sentence at the top. Start a download only when a package is saved, as today.
2. Under it, "Tell someone who keeps their own records": share links that need no third-party script and set no cookie. Use `navigator.share` where the browser has it (phones); otherwise links to X (`https://twitter.com/intent/tweet?url=…&text=…`), Facebook (`https://www.facebook.com/sharer/sharer.php?u=…`), LinkedIn (`https://www.linkedin.com/sharing/share-offsite/?url=…`), WhatsApp (`https://wa.me/?text=…`), email (`mailto:`) and Copy link.
3. The shared address is the spreadsheets home page or the product's page with `?utm_source=share&utm_medium=<network>`, so GA4 records the visits it brings.

Proof: the browser tests open `download.html?stripe=success` and `download.html?st=Completed`, each with and without a saved package, and find the thank-you, the share links, and a download only when a package was saved.

### DON4. A factual line on the donate page and the generated package's choice

Replace the general text ("we rely on voluntary donations to fund ongoing development…", `donate.template.html` lines 60 to 67) with facts the build reads, so the line is never stale: the number of days since 6 April of the current tax year on which the packages changed, the date of the latest, and the tax year whose rates they carry (for example "Updated on 36 days since 6 April 2026, the latest on 10 December, with the 2026-27 rates"). Read the days from `git log` of `packages/`; the deploy checks out the full history (`.github/workflows/deploy.yml` line 254, `fetch-depth: 0`).

Write the line into `donate.template.html` through `scripts/build-donate-page.mjs`, and into GEN1's choice from the same output (`public/lib/donate-links.js`). Proof: the deployed page shows the figures, and a test fails when the source is missing.

### DLB1. Button names on the download page, one Workbook Links note, and the generated package built after the donation

Today the generated package is built first and downloads the moment the person picks a donation amount, because it exists only in the tab (`public/lib/generate-package.js` lines 238 to 275: Stripe opens in a new tab and the download starts in the same click). The site packages download after the payer returns (`public/lib/download-page.js` lines 153 to 165 read the download from `sessionStorage` on the Stripe or PayPal return). DLB1 makes the generated package follow the same order, and builds it once, after the donation choice. On `download.html` with a company found (`public/lib/company-lookup.js`, `public/lib/generate-package.js`, `public/lib/download-page.js`, `public/lib/linked-package-note.js`, `download.html` lines 97 to 118):

1. The year-end choice's mark "Package ready to download" (`company-lookup.js` line 72) becomes "Populate with Companies House data"; "No package built yet" changes to match.
2. The "Generate" button (`download.html` line 109) becomes "Generate DIY ACCOUNTING LIMITED 31 March 2027 spreadsheets with optional donation". It opens the donation choice (the same amounts, DON4's line and DON6c's line), with a quieter "Download without donating" link.
3. An amount saves the company number, the year end and the amount in `sessionStorage`, as `donate-page.js` does for a site package, and goes to Stripe (or PayPal) in the same tab.
4. On the return (`download.html?stripe=success`, or PayPal's), the page reads that entry, shows "Generating DIY ACCOUNTING LIMITED 31 March 2027 spreadsheets", builds the package, and shows a "Download DIY ACCOUNTING LIMITED 31 March 2027" button. It removes the entry, so a reload does not build again.
5. "Download without donating" builds the package at once and shows the same "Download <company> <year end>" button.
6. A person who returns from Stripe without paying (the browser's back button) sees the donation choice again with "Download without donating".
7. The site package's button (`download.html` line 117, `#download-donate-btn`) becomes "Download for March 2027 with optional donation", from the year end the page has chosen.
8. The linked-package note (the text and the Workbook Links picture) shows once, above both packages' buttons, and each button sits with the package it downloads.
9. The GA4 events keep their names (`begin_checkout` on an amount, `add_to_cart` on "Download without donating") and the download marker (`downloadedMarkerUrl`) fires when the package downloads.

Tests: browser tests for the donation path (an amount, a stubbed Stripe return, the build, the download button), "Download without donating", the return without payment, and each button's text; one Workbook Links picture. Screenshots at 1440 and 390; the `visual-review` skill judges them. `generate-package.js` also changes in DON6c (the upsell line in the donation choice): keep both when spreadsheets B takes `main` after spreadsheets A merges.

### DON7. The PayPal Donate button's suggested amounts match Stripe's

The operator's words (2026-12-14): "track this as a board task: Your step, when convenient: change the hosted button's suggested amounts in your PayPal account from £10/£20/£45 to £12/£24/£45. No API can do this for a classic hosted button."

The hosted button `XTEQ73HM52QQW` shows its own suggested amounts on PayPal's page and ignores a posted `amount`, so the donate page has one "Donate with PayPal" button (DON1). The operator edits the button's suggested amounts in their PayPal account to £12, £24 and £45. Proof: the session opens the PayPal button from the donate page in Claude in Chrome on the operator's go, reads £12, £24, £45 and Other, and records the amounts in `infra/paypal/paypal.toml`.

### DON6. Resident Pro's "Download spreadsheets" activity, its list, and the upsell

Resident Pro is £39.99 a year or £3.99 a month (`resident-pro` in `web/public/submit.catalogue.toml`; it includes `resident-vat` and `resident-ltd`). It gains a new activity:

1. **The activity.** `download-spreadsheets` in `web/public/submit.catalogue.toml`, with `bundles = ["resident-pro"]`. `enforceBundles` (`app/services/bundleManagement.js` lines 186, 199 and 335 to 341) compares the activity's list with the person's stored bundle ids and does not follow `includes`; DON6a makes it follow `includes`, so `resident-tax-agent` and `resident-pro-comp` reach the activity through `resident-pro` (operator, 2026-12-12). That check serves every activity: the change carries a unit test for an included bundle reaching an activity and one for a bundle that includes nothing, and the activities' existing entitlement tests pass unchanged. DON6a adds it with the API path only (`^/api/v1/spreadsheets/downloads.*`), `display = "never"`, `environments = ["local", "test", "simulator", "proxy", "ci"]` and the name "Download spreadsheets (preview)" (`web/unit-tests/catalog-paths.test.js` lines 62 to 72 fail on an activity off prod whose name lacks "sandbox" or "preview"): `enforceBundles` leaves a path that no activity names open to every signed-in caller (`app/services/bundleManagement.js` lines 177 to 179), and `web/unit-tests/catalog-paths.test.js` fails on an `.html` path whose page does not exist yet. DON6b adds the page path `spreadsheets/download.html`, a display that shows it in the menu, and prod, drops "(preview)" from the name, with `app/unit-tests/services/prodSurface.test.js`.
2. **The page.** The spreadsheets download page's features: each product and period (from the spreadsheets site's `catalogue.toml`), the company lookup and Generate, and no donation step: the download starts at once. The page loads the spreadsheets site's scripts, catalogue, engine and zips from the spreadsheets origin of its environment (`https://ci-spreadsheets.diyaccounting.co.uk` for local, proxy and ci; `https://spreadsheets.diyaccounting.co.uk` for prod); that site already answers any origin (`SpreadsheetsStack.java` line 155). The page's `<script>` tags for those scripts carry `crossorigin="anonymous"`: the spreadsheets site sends `Cross-Origin-Resource-Policy: same-origin` (`infra/main/resources/security-headers.json`), which blocks a cross-origin script loaded without CORS. The scripts' URLs are top-level `var`s that the page sets after it loads them: the engine, asset, schema and marker URLs (`generate-package.js` lines 12 to 16) to the spreadsheets origin, and the register and deadlines URLs (`company-register.js` lines 10 and 113, today the prod Submit host, which ci Submit's `connect-src` does not name) to Submit's own `/api/v1/public/` routes. The one spreadsheets change is an option in `generate-package.js` that skips GEN1's donation choice. Submit's web page Content-Security-Policy adds both spreadsheets origins to `script-src` and `connect-src`, in `EdgeStack.java` lines 399 and 400 and the local server's `app/bin/server.js` line 356.
3. **The list.** Each download is added to the person's list: a package from the site shows a direct link to its zip; a generated package keeps only the company number and the year end, and shows "Generate again". Each item has Delete. The list is the person's data: a capped list on the account's settings item (`#account-settings`) in the bundles table, written as the company watch list is (`addToWatchedCompanies` and `removeFromWatchedCompanies`, `app/data/dynamoDbBundleRepository.js` lines 826 and 873); `GET`, `POST` and `DELETE` under `/api/v1/spreadsheets/downloads` (Express and API Gateway routes the same), each calling `enforceBundles`; a line in `privacy.html`. The erasure already deletes that item, because `scripts/delete-user-data.js` deletes the bundles table (`TABLE_DEFS`, line 227).
4. **The upsell.** One line on the donate page and in GEN1's choice: "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list", with a link to Submit's bundles page. Submit's bundles page names the new activity in the `resident-pro` description, with that description's Welsh in `web/public/bundles.page.js` (lines 32 to 36, keyed by the English) and `i18n/cy.toml`, then `npm run build:welsh`, which writes the Welsh the page shows into the generated `web/public/lib/welsh-text.js` (line 144). `app/unit-tests/services/productCatalog.test.js` line 409 asserts the old description: update it.
5. Welsh (`i18n/cy.toml`, `npm run build:welsh`), the guide's journey and screenshots, a scene script under `videos/` whose pages include `web/public/spreadsheets/download.html` (`app/unit-tests/video/videoCoverage.test.js` fails on a prod-listed activity with none), and the `visual-review` skill on the new page.

The build rows: DON6a is item 3 and DON6a's part of item 1 (the catalogue entry, the store and the API, with unit and system tests); DON6b is DON6b's part of item 1, items 2 and 5, and the list's page, with the behaviour test of the page and its list; DON6c is item 4 (the upsell lines and the catalogue text).

Proof: on prod, a Resident Pro account downloads a site package and a generated one, sees both in the list with the right link, deletes one, and the erasure of a test account removes its list.

## Measurement

CPA2 on `NEXT.md` charts the downloads by package and year end beside the donation count and pounds, and donations per 100 downloads; the average donation is the pounds over the count from the same `v_revenue_daily` rows. GA4 on each site holds the share visits by `utm_source`. Resident Pro's downloads (DON6b) have no donation step: they reach the spreadsheets logs with a `https://submit.diyaccounting.co.uk/` referer (Submit sends `strict-origin-when-cross-origin`, `EdgeStack.java` line 474), and CPA2 leaves them out of donations per 100 downloads. Compare each eight-week period with the baseline above.
