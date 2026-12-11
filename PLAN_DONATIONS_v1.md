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

| Id | Task | Repository | Waits on | Model |
|---|---|---|---|---|
| DON1 | The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal | spreadsheets, submit | none | Sonnet |
| DON2 | Read whether Apple Pay and Google Pay cost anything on the Payment Links, and turn them on when they do not | none (Stripe settings) | none | Sonnet |
| DON3 | A thank-you and share links on the page a donor returns to | spreadsheets | GEN1 | Sonnet |
| DON4 | A factual line on the donate page and the generated package's choice | spreadsheets | none | Sonnet |
| DON5 | A "Made by" line in each package, with links to donate and to file in Submit | spreadsheets | none | Sonnet |
| DON6 | Resident Pro's "Download spreadsheets" activity, its list, and the upsell line on the donate page | submit, spreadsheets | none | Opus |

### DON1. The amounts £12, £24, £45 and Any amount, the same on Stripe and PayPal

Today the Stripe Payment Links are £10, £20, £45 and Any amount (preset £15, minimum £1: `scripts/stripe-spreadsheets-setup.js` lines 124 to 127); the three Any amount donations paid £2 each. PayPal is one hosted Donate button (`hosted_button_id` `XTEQ73HM52QQW` in `web/spreadsheets.diyaccounting.co.uk/donate.template.html`), where the donor types any amount on PayPal's page.

Do:

1. In `scripts/stripe-spreadsheets-setup.js`, make the prices £12, £24 and £45, and the Any amount price preset £24 with a minimum of £5. Run it in the test sandbox (`acct_1SyN31FdFHdRoTOj`) and then live (a Stripe write: the operator's yes first). Each new Payment Link keeps `payment_intent_data.metadata.bundleId`.
2. Write the new links into `web/spreadsheets.diyaccounting.co.uk/donate-links.toml` (`[ci]` and `[prod]`), the template's buttons and `DONATE_AMOUNTS` in `scripts/build-donate-page.mjs` (GEN1's in-page choice reads it), and diya-gl.co.uk's `donate-config.js` through the same script.
3. In submit: new `[[payment_link]]` entries in `infra/stripe/stripe.toml` (`donation-12`, `donation-24`; `donation-45` and `donation-custom` keep their ids when their links stay), and `STRIPE_DONATION_PRODUCT_FILTER` in `app/lib/operatorSnapshot/donationFilters.js` keeps the old ids, so past donations still count.
4. PayPal: find whether the hosted Donate button takes a preset amount (the `amount` field of the Donate form, or the button's own suggested amounts in PayPal's settings). Read PayPal's current Donate button documentation first. When the form takes `amount`, show £12, £24, £45 and Any amount for PayPal too. When only the settings can do it, write the console steps from the documentation (the exact path and labels, with the URL) as an operator step.
5. Deactivate the old £10 and £20 Payment Links only after the new ones serve on prod; an old link in someone's open tab then shows Stripe's "no longer available" page.

Proof: a test-mode donation through each new link lands in the lake under its bundle id; on prod, the donate page and GEN1's choice show £12, £24, £45 and Any amount, and Any amount opens at £24 and refuses less than £5.

### DON2. Apple Pay and Google Pay on the Payment Links, at no extra cost

The operator does not want to pay to join a payment scheme. Do, read only first:

1. Read the live account's payment method configuration (`GET /v1/payment_method_configurations`, with the live key from Secrets Manager) and say whether Apple Pay and Google Pay are on for Payment Links.
2. Read Stripe's UK pricing page and its Apple Pay and Google Pay documentation, and record, with each page's URL: the fee per wallet payment against a card payment, any sign-up or monthly fee, and whether a Stripe-hosted Payment Link needs a domain registration.
3. When the wallets cost nothing beyond the card rate and need no registration, ask the operator once and then turn them on; otherwise write the cost into this task and stop.

PayPal does not change. Proof: on a phone, the £12 link shows Apple Pay (Safari) or Google Pay (Chrome).

### DON3. A thank-you and share links on the page a donor returns to

A Stripe donation returns to `download.html?stripe=success`, and PayPal to `download.html?st=Completed` (`public/lib/download-page.js` lines 85 to 99). That page starts the download and shows the thank-you placement (`submit-step-thanks`).

Do:

1. Thank the donor in one sentence at the top of that return.
2. Under it, "Tell someone who keeps their own records": share links that need no third-party script and set no cookie. Use `navigator.share` where the browser has it (phones); otherwise links to X (`https://twitter.com/intent/tweet?url=…&text=…`), Facebook (`https://www.facebook.com/sharer/sharer.php?u=…`), LinkedIn (`https://www.linkedin.com/sharing/share-offsite/?url=…`), WhatsApp (`https://wa.me/?text=…`), email (`mailto:`) and Copy link.
3. The shared address is the spreadsheets home page or the product's page with `?utm_source=share&utm_medium=<network>`, so CPA2 counts the visits it brings.
4. GEN1's donation opens Stripe in a new tab, so that tab returns to `download.html?stripe=success` with no package in memory. Check that the return shows the thank-you and the share links and starts no download of an earlier product held in `sessionStorage`.

Proof: the browser tests return from a test-mode Stripe donation and from a PayPal return address, and find the thank-you, the share links and no second download.

### DON4. A factual line on the donate page and the generated package's choice

Replace the general text ("we rely on voluntary donations to fund ongoing development…") with facts the build reads, so the line is never stale:

1. From the package pipeline: how many package releases the site published since 6 April of the current tax year and the date of the latest, with the tax year whose rates they carry (from `public/recently-updated.toml` or the package commits; for example "12 package updates since 6 April 2026, the latest on 4 December, with the 2026-27 rates").
2. Optional, the operator's choice when this task starts: the number of donors in the last 60 days, from a public Submit endpoint that answers one aggregate count from the lake once a day (no names, no amounts).

Write the line into `donate.template.html` through `scripts/build-donate-page.mjs`, and into GEN1's choice from the same output. Proof: the deployed page shows the figures, and a test fails when the source is missing.

### DON5. A "Made by" line in each package, with links to donate and to file in Submit

In each package's first sheet, one line with three links, and nothing that opens or interrupts: "Made by DIY Accounting · Donate · File this with DIY Accounting Submit". The links carry `?utm_source=workbook&utm_medium=<product>&utm_campaign=<year end>`, so CPA2 can count each package's donations and filings. "File this" goes to the Submit page for that product's filing (VAT for every product, the accounts filing for Company). The same line goes in the print footer.

Do: find where the package pipeline writes the first sheet (`app/templates/<product>/`, the generator in `app/lib/`), add the line and the hyperlinks there, and check with the `excel` skill that Excel for Mac opens each package with no new security prompt. The roundtrip fidelity and recalculation checks pass for every product. The spreadsheets packages are stable: this changes every package, so its PR runs the full package regression.

Proof: one package of each product, opened in Excel on the Mac, shows the line and its links open the right pages.

### DON6. Resident Pro's "Download spreadsheets" activity, its list, and the upsell

Resident Pro is £39.99 a year or £3.99 a month (`resident-pro` in `web/public/submit.catalogue.toml`; it includes `resident-vat` and `resident-ltd`). It gains a new activity:

1. **The activity.** `download-spreadsheets` in `web/public/submit.catalogue.toml`, unlocked by `resident-pro`, `resident-pro-comp` and `resident-tax-agent`, at `spreadsheets/download.html` in Submit, listed on prod with `app/unit-tests/services/prodSurface.test.js`.
2. **The page.** The spreadsheets download page's features: each product and period (read from the spreadsheets site's catalogue), the company lookup and Generate (the spreadsheets engine, loaded as the spreadsheets page loads it), and no donation step: the download starts at once.
3. **The list.** Each download is added to the person's list: a package from the site shows a direct link to its zip; a generated package keeps only the company number and the year end, and shows "Generate again". Each item has Delete. The list is the person's data: a store keyed by the person's account, `GET`, `POST` and `DELETE` under `/api/v1/spreadsheets/downloads` (Express and API Gateway routes the same), in `privacy.html` and the erasure (`scripts/delete-user-data.js` and the erasure records), with its own unit, system and behaviour tests.
4. **The upsell.** One line on the donate page and in GEN1's choice: "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list", with a link to Submit's bundles page. Submit's bundles page names the new activity under Resident Pro.
5. Welsh (`i18n/cy.toml`, `npm run build:welsh`), the guide's journey and screenshots, and the `visual-review` skill on the new page.

Split it into its build rows when it is boarded: the store and the API; the page and the list; the upsell lines and the catalogue text.

Proof: on prod, a Resident Pro account downloads a site package and a generated one, sees both in the list with the right link, deletes one, and the erasure of a test account removes its list.

## Measurement

CPA1 and CPA2 on `NEXT.md` build the charts these tasks are judged by: donations by package and year end beside the downloads, donations per 100 downloads, and the share and workbook visits by `utm_source`. Compare each eight-week period with the baseline above.
