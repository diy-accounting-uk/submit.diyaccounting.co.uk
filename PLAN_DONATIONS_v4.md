<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: more donations per download, larger donations, and a Resident Pro way to download

Status: v1, written 2026-12-11; in the `plan-review-loop` skill. Its tasks go on `NEXT.md` from the clean version. Repositories: `../spreadsheets.diyaccounting.co.uk` (the donate page, the download page, the packages), submit (the Stripe catalogue, the analytics, the Resident Pro activity).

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

## Tasks

GEN1 (the generated package's in-page donation choice) is PR #242 on spreadsheets, branch `claude/gen-donate`. It adds `DONATE_AMOUNTS` and `public/lib/donate-links.js` to `scripts/build-donate-page.mjs`, and the choice to `public/lib/generate-package.js`. Every task that edits those files waits on it.

| Id | Task | Repository | Waits on | Model |
|---|---|---|---|---|
| DON1 | The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal | spreadsheets, submit | GEN1 | Sonnet |
| DON2 | Read whether Apple Pay and Google Pay cost anything on the Payment Links, and turn them on when they do not | none (Stripe settings) | none | Sonnet |
| DON3 | A thank-you and share links on the page a donor returns to | spreadsheets | GEN1 | Sonnet |
| DON4 | A factual line on the donate page and the generated package's choice | spreadsheets | GEN1 | Sonnet |
| DON5 | A "Made by" line in each package, with links to donate and to file in Submit | spreadsheets | none | Sonnet |
| DON6 | Resident Pro's "Download spreadsheets" activity, its list, and the upsell line on the donate page | submit, spreadsheets | GEN1 | Opus |

### DON1. The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal

Today the Stripe Payment Links are £10, £20, £45 and Any amount (preset £15, minimum £1: `scripts/stripe-spreadsheets-setup.js` lines 124 to 127); the three Any amount donations paid £2 each. PayPal is one hosted Donate button (`hosted_button_id` `XTEQ73HM52QQW` in `web/spreadsheets.diyaccounting.co.uk/donate.template.html`), where the donor types any amount on PayPal's page.

Do:

1. In `scripts/stripe-spreadsheets-setup.js`, make the prices £12, £24 and £45, and add an Any amount price with preset £24 and minimum £5. The script finds an existing custom price by `custom_unit_amount.enabled` alone (line 115) and an existing link by its label (line 138), so it would reuse the £15 one: match the custom price on its preset and minimum too, and give its link a new label (`custom-24`). Run it in the test sandbox (`acct_1SyN31FdFHdRoTOj`), then live (a Stripe write: the operator's yes first).
2. Rename the keys `amount10` and `amount20` to `amount12` and `amount24` everywhere they are read or written: the setup script (lines 162 to 190), `web/spreadsheets.diyaccounting.co.uk/donate-links.toml` (`[ci]` and `[prod]`), `PLACEHOLDERS`, `DONATE_AMOUNTS` (with its `amount` and `label`) and `DIYA_GL_DONATE_LINK` (`links.amount10`) in `scripts/build-donate-page.mjs`, the template's buttons with their text and `data-amount`, `web/browser-tests/spreadsheets-download-generate.browser.test.js` lines 240 and 241, and `web/browser-tests/site-ecommerce-events.browser.test.js` lines 167, 168 and 172 (they click `data-amount="20"` and expect the value 20). The DIYA-GL donation prompt's button reads "Donate £10" and opens `DIYA_GL_DONATE_LINK` (`web/diya-gl.co.uk/public/shell.js` line 4331): make it "Donate £12".
3. In submit: add `[[payment_link]]` entries to `infra/stripe/stripe.toml` for `donation-12`, `donation-24` and the new Any amount link (bundle id `donation-custom`; the table is keyed by URL). Keep the old entries: `stripeReconcile.js` resolves each past charge to its bundle id through this URL table (lines 91 to 96 and 175 to 177), so no metadata write is needed. Add `donation-12` and `donation-24` to `STRIPE_DONATION_PRODUCT_FILTER` in `app/lib/operatorSnapshot/donationFilters.js`, keeping the old ids, and update `app/unit-tests/lib/operatorSnapshot/donationFilters.test.js`.
4. PayPal: find whether the hosted Donate button takes a preset amount (the `amount` field of the Donate form, or the button's own suggested amounts in PayPal's settings). Read PayPal's current Donate button documentation first. When the form takes `amount`, show £12, £24, £45 and Any amount for PayPal too, as buttons that set the `amount` field of the one form (`#paypal-donate-form`). Keep one `hosted_button_id` field on the page: submit's `infra/paypal/paypal-assert.js` fails when it finds more than one (lines 84 to 86). When only the settings can do it, write the console steps from the documentation (the exact path and labels, with the URL) as an operator step.

The old Payment Links stay active, so an old link in an open tab still takes a donation under its old bundle id.

Proof: a unit test reads `infra/stripe/stripe.toml` and maps each new link URL to its bundle id; on prod, the donate page and GEN1's choice show £12, £24, £45 and Any amount, and Any amount opens at £24 and refuses less than £5.

### DON2. Apple Pay and Google Pay on the Payment Links, at no extra cost

The operator does not want to pay to join a payment scheme. Do, read only first:

1. Read the live account's payment method configuration (`GET /v1/payment_method_configurations`, with the live key from Secrets Manager) and say whether Apple Pay and Google Pay are on for Payment Links.
2. Read Stripe's UK pricing page and its Apple Pay and Google Pay documentation, and record, with each page's URL: the fee per wallet payment against a card payment, any sign-up or monthly fee, and whether a Stripe-hosted Payment Link needs a domain registration.
3. When the wallets cost nothing beyond the card rate and need no registration, ask the operator once and then turn them on; otherwise write the cost into this task and stop.

PayPal does not change. Proof: on a phone, the £12 link shows Apple Pay (Safari) or Google Pay (Chrome).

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

### DON5. A "Made by" line in each package, with links to donate and to file in Submit

In each package's first sheet, one line with three links, and nothing that opens or interrupts: "Made by DIY Accounting · Donate · File this with DIY Accounting Submit". "Donate" goes to `https://spreadsheets.diyaccounting.co.uk/donate.html`; "File this" goes to `https://submit.diyaccounting.co.uk/spreadsheets.html`, which lists the filing guides for VAT and the Companies House filings. The links carry `?utm_source=workbook&utm_medium=<product>&utm_campaign=<year end>`, so GA4 on each site records the visits by package.

Do: find where the package pipeline writes the first sheet (`app/templates/<product>/`, the generator in `app/lib/generator.js`), add the line and the hyperlinks there, and check with the `excel` skill that Excel for Mac opens each package with no new security prompt. The roundtrip fidelity and recalculation checks pass for every product. The spreadsheets packages are stable: this changes every package, so its PR runs the full package regression.

Proof: one package of each product, opened in Excel on the Mac, shows the line and its links open the right pages.

### DON6. Resident Pro's "Download spreadsheets" activity, its list, and the upsell

Resident Pro is £39.99 a year or £3.99 a month (`resident-pro` in `web/public/submit.catalogue.toml`; it includes `resident-vat` and `resident-ltd`). It gains a new activity:

1. **The activity.** `download-spreadsheets` in `web/public/submit.catalogue.toml`, unlocked by `resident-pro` (`resident-tax-agent` and `resident-pro-comp` include it), at `spreadsheets/download.html` in Submit, listed on prod with `app/unit-tests/services/prodSurface.test.js`.
2. **The page.** The spreadsheets download page's features: each product and period (from the spreadsheets site's `catalogue.toml`), the company lookup and Generate, and no donation step: the download starts at once. The page loads the spreadsheets site's scripts, catalogue, engine and zips from the spreadsheets origin of its environment; that site already answers any origin (`SpreadsheetsStack.java` line 155). Two changes make this work: the spreadsheets scripts take a base URL in place of their root-relative paths (`generate-package.js` lines 12 to 16) and an option that skips GEN1's donation choice; and Submit's Content-Security-Policy adds that origin to `script-src` and `connect-src` (`EdgeStack.java` lines 399, 400, 520, 521, 628 and 629).
3. **The list.** Each download is added to the person's list: a package from the site shows a direct link to its zip; a generated package keeps only the company number and the year end, and shows "Generate again". Each item has Delete. The list is the person's data: a store keyed by the person's account, `GET`, `POST` and `DELETE` under `/api/v1/spreadsheets/downloads` (Express and API Gateway routes the same), in `privacy.html` and the erasure (`scripts/delete-user-data.js` and the erasure records), with its own unit, system and behaviour tests.
4. **The upsell.** One line on the donate page and in GEN1's choice: "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list", with a link to Submit's bundles page. Submit's bundles page names the new activity under Resident Pro.
5. Welsh (`i18n/cy.toml`, `npm run build:welsh`), the guide's journey and screenshots, and the `visual-review` skill on the new page.

Split it into its build rows when it is boarded: the store and the API; the page and the list (with the spreadsheets base-URL change and the CSP change); the upsell lines and the catalogue text.

Proof: on prod, a Resident Pro account downloads a site package and a generated one, sees both in the list with the right link, deletes one, and the erasure of a test account removes its list.

## Measurement

CPA2 on `NEXT.md` charts the downloads by package and year end beside the donation count and pounds, and donations per 100 downloads; the average donation is the pounds over the count from the same `v_revenue_daily` rows. GA4 on each site holds the share and workbook visits by `utm_source`. Resident Pro's downloads (DON6) have no donation step: they reach the spreadsheets logs with a `https://submit.diyaccounting.co.uk/` referer (Submit sends `strict-origin-when-cross-origin`, `EdgeStack.java` line 474), and CPA2 leaves them out of donations per 100 downloads. Add this to the CPA2 row when DON6 is boarded. Compare each eight-week period with the baseline above.
