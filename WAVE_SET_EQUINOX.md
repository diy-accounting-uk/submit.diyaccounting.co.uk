<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET EQUINOX

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

> This split is obviously total shit because submit stands idle in the first step and spreadsheets is idle in the second. propose time efficient splits of dune

> Now show this as a reduced WAVE_SET_DUNE.md plus 2 new wave sets
> Add  MAN7, MAN8, MAN9, MAN10, MAN11, MAN19 and MAN26 to WAVE_SET_EQUINOX.md and leave them on the board. Add these to WAVE_SET_FENNEL.md and take them off the board  MAN12 to MAN18 and MAN20 to MAN25.

> Add OLDG2 to WAVE_SET_EQUINOX.md and the ledger account is approved to be created when WAVE_SET_EQUINOX begins. The new repo should work like spreadsheets and submit do together with all teh skills copied to the new repo and the ccode commands set up to add ledger as standard.

## Status

defined 2026-12-12 (set 2 of 3); its rows are held here, off `NEXT.md` (operator, 2026-12-12). MAN7 to MAN11, MAN19 and MAN26 joined on 2026-12-13 and stay on `NEXT.md`; OLDG2 joined the same day, on `NEXT.md`, with the `ledger` account approved for the set's start (operator, 2026-12-13).

## The goal

Do the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. Both repositories build in every set, so neither stands idle; the gates take turns on the laptop.

The three sets: dune (`WAVE_SET_DUNE.md`), then equinox (`WAVE_SET_EQUINOX.md`), then fennel (`WAVE_SET_FENNEL.md`). About 60 hours in all, against 52 as one set: each set adds a ci and a prod deploy per repository.

## The set

| Repository | Rows |
|---|---|
| spreadsheets | DON1, DON2, DON3, DON4, LNK1, DGS2, DGS3, AA35, DGS13; the spreadsheets parts of SBX1 and DON6b; MAN7, MAN8, MAN9, MAN10, MAN11, MAN19, MAN26 |
| submit | SBX1, DON1's submit part, DON6a, DON6b; the pin of dune's diya-gl release |
| ledger and AWS | OLDG2: the `ledger` account, the repository set up as submit and spreadsheets are, `ccode` loading it by default |


## Waves

### Spreadsheets

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| donate | DON1, DON2, DON4 | Sonnet | `scripts/stripe-spreadsheets-setup.js`, `donate-links.toml`, `scripts/build-donate-page.mjs`, `donate.template.html`, `spreadsheets.css` (DON1's diya-gl "Donate £12" line rides in tabs as its own commit) |
| tabs | DGS2 | Opus | `shell.js` and the views (~20 files) |
| download | DON3, LNK1, SBX1's text, DON6b's spreadsheets part | Sonnet | `download-page.js`, `download.html`, `donate-page.js`, `generate-package.js`, the two articles |

State: pending.

**W2**: start (Sonnet): DGS3, AA35, DGS13 — `shell.js`, `index.html`, `products/ltd.js`'s new book form, `edits.js`. State: pending.

**W3**: manuals. The rows are on `NEXT.md`; each row names its files.

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| workbooks | MAN7, MAN9, MAN26 | Sonnet, Sonnet, Opus | the BST, SE and Company workbooks and their generators; the diya-gl van field and `derive_vat_return` (MAN26) |
| taxi | MAN8 | Sonnet | the Taxi Driver workbook and its generator |
| payslip | MAN10 | Sonnet | the Payslip workbook and its payroll data files |
| manual-build | MAN11 | Sonnet | the manual build and `docs-download.js` |
| text | MAN19 | Sonnet | the knowledge base, the product text and the diya-gl schemas' Payslip values |

State: pending.

**Look wave**: `visual-review` of the donate page, the download page, the generate box, the new tabs and the start page.

### Submit

**Start**: OLDG2 (the `ledger` account, the repository setup, `ccode`), beside the pin of dune's diya-gl release (1.2.115); `npm run bundle:books`, `npm run build:mcp-help-index`, `npm run build:rates-page`.

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| storage | SBX1 (a two-agent chain) | Opus | `diyaGlEntitlement.js`, `diyaGlPut.js`, `billingWebhookPost.js`, `mcp/lib/hosted-*.js`, `book-read-tools.js`, `privacy.html`, `mcp.html`, the plugin skills |
| billing | DON1's submit part, DON6a | Sonnet, Opus | `infra/stripe/stripe.toml`, `donationFilters.js`, `submit.catalogue.toml`, `bundleManagement.js`, the account settings API |

State: pending.

**W2**: pro-downloads (Opus): DON6b — `spreadsheets/download.html`, `EdgeStack.java`'s CSP, `server.js`, the catalogue's prod flip. State: pending.

**Look wave**: the guide screenshots for SBX1 and DON6b; `npm run build:welsh`.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/equinox-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock. The last wave's gate is the set gate.
- Each set branch: `scripts/batch-check.sh claude/equinox-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: gate, DON1's live Stripe run, push, one pull request, `/watch`, ci proofs (DON1 to DON4, LNK1, DGS2, DGS3, DGS13, AA35; MAN7 to MAN11, MAN19 and MAN26 by their rows' proofs), `/auto-merge --merge`, prod proofs.
2. Submit: gate, push, one pull request, `/watch`, ci proofs (SBX1, DON6a, DON6b, and the pinned engine's GAP17 form fill), `/auto-merge --merge`, prod proofs.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves join the next set, rebased on the new `main`.

## Run time

| Part | Spreadsheets | Submit |
|---|---|---|
| Start | — | 1 |
| W1 | 4 | 5 |
| W1 gate | 1.5 | 2.5 |
| W2 | 3.5 | 3 |
| W3, its gate | 5 + 1.5 | — |
| Look wave, set gate | 1.5 + 2 | 1.5 + 4.5 |
| ci, then prod | 2.5 + 2 | 2.5 + 2 |
| Hours | 25 | 22 |

## The rows, held off the board

- **DON1. The donation amounts £12, £24, £45 and Any amount (preset £24, minimum £5), the same on Stripe and PayPal.** The full brief, with every file and line, is the plan's DON1 section: new prices and links by `scripts/stripe-spreadsheets-setup.js` (match the custom price on preset and minimum; new link label `custom-24`; test sandbox, then live after the operator's yes); rename `amount10`/`amount20` to `amount12`/`amount24` everywhere (including `data-amount`, two browser tests, and the DIYA-GL prompt's "Donate £10" button); submit's `infra/stripe/stripe.toml` and `donationFilters.js` gain the new ids and keep the old; PayPal's four amounts as buttons that set `amount` on the one form, keeping one `hosted_button_id`. The old links stay active. Proof: the plan's. **Source**: `PLAN_DONATIONS.md` DON1; operator, 2026-12-11. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: spreadsheets, submit.

- **DON2. The donate page shows the Apple Pay and Google Pay marks beside the Stripe amounts.** Google Pay was turned on in the live account's default payment method configuration (`pmc_1SyN3HCD0Ld2ukzIJhbmqFTD`) on 2026-12-12 (operator's yes); Apple Pay and Link were already on, and all four donation Payment Links use that configuration. No wallet fee, setup fee or domain registration applies to Stripe-hosted links (https://stripe.com/gb/pricing, https://docs.stripe.com/apple-pay?platform=web, https://docs.stripe.com/google-pay?platform=web). Do, in `../spreadsheets.diyaccounting.co.uk` (orient with `orient-spreadsheets`): in `web/spreadsheets.diyaccounting.co.uk/donate.template.html`, replace the hint "Secure payment via Stripe" under the amounts with one muted line "Card, Apple Pay or Google Pay through Stripe" and the two acceptance marks beside it. Take each mark from its owner's official artwork, unchanged, and follow its usage rules (size, clear space, no recolouring, no wording that implies endorsement): Apple's Apple Pay marketing guidelines (https://developer.apple.com/apple-pay/marketing/) and Google's Google Pay brand guidelines (https://developers.google.com/pay/api/web/guides/brand-guidelines); save them under `public/images/` with their licence note in the commit body. The amounts stay the main action; PayPal and "Download without donating" stay as they are. Tests: the donate page's browser test finds the line and both marks with alt text. Gates: that repository's `npm test` router; the `visual-review` skill on `donate.html` at desktop and phone widths. Proof: on prod, the donate page shows the line and the marks, and the £10 link shows Google Pay in Chrome on Android and Apple Pay in Safari on an iPhone. **Source**: `PLAN_DONATIONS.md` DON2; operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files and 2 images. **Repository**: spreadsheets.

- **DON3. A thank-you and share links on every donation return.** On `download.html?stripe=success` and `?st=Completed`, with or without a saved package: one sentence of thanks, then "Tell someone who keeps their own records" with `navigator.share` or plain share links (X, Facebook, LinkedIn, WhatsApp, email, Copy link), no third-party script, no cookie, the shared address tagged `?utm_source=share&utm_medium=<network>`. A download starts only when a package is saved. Full brief and proof: the plan's DON3 section. **Source**: `PLAN_DONATIONS.md` DON3; operator, 2026-12-11. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: spreadsheets.

- **DON4. A factual line in place of the donate page's general appeal.** Built from `git log` of `packages/`: the days since 6 April of the current tax year on which the packages changed, the latest date, and the tax year whose rates they carry; written by `scripts/build-donate-page.mjs` into `donate.template.html` and GEN1's `public/lib/donate-links.js`. Full brief and proof: the plan's DON4 section. **Source**: `PLAN_DONATIONS.md` DON4; operator, 2026-12-11. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets.

- **LNK1. Before every download of a linked package, say: unzip every file into one folder and open them all, so the links refresh.** The Company and Self Employed packages are several workbooks linked to each other. Opened from inside the zip, or one at a time, Excel for Mac shows "UNABLE TO REFRESH We couldn't get updated values from a linked workbook." with "Manage Workbook Links" (`../private.diyaccounting.co.uk/engineering/spreadsheets/generated-package/2026-12-11-unable-to-refresh-banner.png`); the operator reads the banner as alarming. With every file unzipped into one folder and open, the Workbook Links panel says "The linked workbook is open and will refresh automatically." (`2026-12-11-workbook-links-panel.png`, same folder). Do: 1. A short note just above every download control of a linked package (Company, Self Employed): unzip the whole package into one folder, open every workbook, and the banner, if it shows, clears with Refresh all; with a small image cut from the Workbook Links panel. The image shows the panel only, with no figures, company name or person's name: take it again from an example package (`examples/ltd-latest/`) on the Mac with the `excel` skill's tools, or crop the operator's screenshot to the panel. The download controls: "Download with optional donation" (`public/download.html` line 101), the download link and the skip link on `donate.html` (`donate.template.html`, `public/lib/donate-page.js` lines 23 to 30), the download after a donation returns, and the generated package's button (GEN1, `public/lib/generate-package.js` `showPackage`, on spreadsheets main since PR #242). Basic Sole Trader, Taxi Driver and Payslip are one workbook each: no note. 2. The note links to a fuller article: extend `public/articles/linked-workbooks-show-blank-or-wrong-figures.md` (or write one, listed in `public/knowledge-base.toml`) with the banner, what it means, unzip and open all, Refresh all, and "Do not choose Break all"; check the claims against the shipped packages in Excel for Mac and Excel for Windows as far as the Mac can show, and keep `how-do-i-download-my-spreadsheet-again.md` line 15 in step with it. 3. A short video of the same steps when an Excel screen recording can be made on the Mac (the `computer-use` skill or the `excel` skill's tools); otherwise write in this row what blocked it, and MAN6 takes the video. Repository: spreadsheets (orient with `orient-spreadsheets`). Tests: the download and generate browser tests assert the note shows for Company and Self Employed and not for the others. Gates: that repository's `npm test` router; `visual-review` on the download page, the donate page and the generate box. Proof: on prod, each download control of a linked package shows the note and its article link. **Source**: operator, 2026-12-11. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files and an image. **Repository**: spreadsheets.

- **DGS2. Summary and Checks tabs; the rail, drawer, bottom bars and Home go; tabs become links.** Do what "A loaded book", "The Summary tab" and "The Checks tab" say. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS2". Proof: on ci, `?example=ltd-brickwork-pro-vat&view=year` shows the month table at the top of the view, full width; `&view=checks` shows the counts and each check that needs attention. **Blocked on**: DGS1. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS2; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Opus. **Size**: ~20 files. **Repository**: spreadsheets.

- **DGS3. One header and the start page.** Do what "The start page" and the header part of "A loaded book" say. `index.html`: remove the home strip (`:97-162`) and the default-example attributes on `body`; one header with SVG icons. `shell.js`: `renderEmptyState` becomes the two-column start page with the product switch, the kept section and the offline disclosure; the runner manifest fetch moves into it. An example of another product is a link to that product's page with `?example=<key>`. The product pages get the same header. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS3". Proof: on ci at 390, the first screen shows "Open a book" and Choose a file with no scrolling. **Blocked on**: DGS2. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS3; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~12 files. **Repository**: spreadsheets.

- **AA35. The spreadsheets site and the DIYA-GL app say company books can start from Companies House.** AA34 is on prod (prod-42ca648). Add: under the Company new book form (`../spreadsheets.diyaccounting.co.uk/web/diya-gl.co.uk/public/shell.js` `renderNewBookForm`, `products/ltd.js` `newBook`) one line "Start from what Companies House holds" linking to Submit's page through `submitOrigin` (`cloud-config.js`); one line on `web/diya-gl.co.uk/public/index.html`; one line on the Company product page; one knowledge-base article, "Start your company books from the accounts on file at Companies House", by AA20's method. Tests: a browser test of the link on the Ltd new book form; `npx vitest run web/unit-tests/seo-validation.test.js`; `npm run build:sitemaps`. Full brief: the plan's AA35. **Source**: `PLAN_AMENDED_ACCOUNTS.md` AA35 (section 5.2 brief, section 5.3 state); boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files. **Repository**: spreadsheets.

- **DGS13. Add rows: VAT code, purchase reference, named bank codes.** Do the add-row part of "The entries grid". `edits.js:353-372` (`addEntry`) writes `taxCode` and `taxRate` from the new VAT select in a VAT-registered book. `shell.js:2560-2600` (the add form) gains the select, and the reference field for purchases (`:2583-2589` shows it for sales only). The bank code select (`products/ltd.js:879`) shows "code — name"; add the names beside `bankCodesFor` (`products/ltd.js:158-171`) and in the SE bank journal. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS13". Proof: on ci, add a £1,200 sale to `ltd-brickwork-pro-vat`: the check "Every sale and purchase of a VAT-registered company is standard rated at 20%" still passes. **Blocked on**: DGS2. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS13; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: spreadsheets.

- **SBX1. The free 35-day DIYA-GL sandbox goes: only Resident Pro keeps a book in the account.** Operator, 2026-12-12 (`PLAN_DIYA_LEDGER_PRODUCT.md` LD15): storage is the Resident Pro upsell, and the free product costs only CDN downloads. Today `app/services/diyaGlEntitlement.js` gives every signed-in caller without Resident Pro "sandbox" retention, and `app/functions/diyaGl/diyaGlPut.js` saves it (`SANDBOX_RETENTION_MS`; the bucket's expire-sandbox rule deletes it at 37 days). Do, in submit: a save from a caller without resident retention is refused with a JSON 403 (`records-need-resident-pro`) carrying the upsell words; books already in the sandbox keep their expiry and are not deleted early; the lapse path (`billingWebhookPost.js` `lapseResidentBooks`, `lapsePracticeClientBooks`) keeps its 37-day grace for a lapsed subscriber's books, so the sandbox tier stays as the grace tier only; `privacy.html`'s retention text says the same. In `../spreadsheets.diyaccounting.co.uk`: diya-gl.co.uk's own pages change in DGS3 and DGS4 (the start page and the Book tab), not here; the spreadsheets download page's "View your records in DIYA-GL 35-day sandbox" (`public/download.html`) and `articles/how-do-i-download-my-spreadsheet-again` drop it too. The hosted MCP connector takes option 3 (operator, 2026-12-12): its tools that keep a book (`new_book`, `new_book_from_companies_house`, `new_book_from_register`, `roll_forward`, `open_book`, the `add_*` and `change_*` line tools, `import_statement`, `upload_book_link`; check `mcp/lib/hosted-write-tools.js` and `hosted-register-book.js` for the full list) answer a caller without Resident Pro with the upsell and save nothing; read tools on books the caller already has keep working until those books expire. For everyone signed in, `derive_vat_return`, `prepare_vat_return`, `prepare_micro_entity_accounts` and `prepare_small_company_accounts` also take the person's records in the call (a `book.toml` with its lines, or a package zip or workbook as base64, as `import_statement` takes a file): the server works them out in memory through the diya-gl handlers that already accept a book in the call (`openBookOnly`, `mcp/lib/book-read-tools.js` line 17, is the restriction to lift for these four), answers the boxes or the filing link with the figures filled in, and writes nothing: no saved book and no open-book item in `mcp-sessions`. A request over the Lambda limit (6 MB) is refused with a pointer to the website's drop on the VAT and accounts pages. The hosted instructions (`PROD_HOSTED_INSTRUCTIONS`), both copies of the `file-a-uk-vat-return` plugin skill, `web/public/mcp.html` and the golden prompts describe both paths (attach your records to file; Resident Pro to keep them), with the tests that hold prod's tool set and instructions (`mcp/test/hosted-tools.test.js`, `mcp/test/plugin.test.js`) and a unit test that the attached-records path writes nothing; ODSC2's listing text says the same. Find every other mention with `git grep -i sandbox` in both repositories (HMRC and Companies House sandboxes are other things and stay). Tests: `app/unit-tests/services/diyaGlEntitlement.test.js`, `app/unit-tests/functions/diyaGlPut.test.js` and `billingWebhookPost.test.js` in submit; `web/browser-tests/diya-gl-cloud.browser.test.js` and the diya-gl page tests in spreadsheets. Gates: each repository's `npm test`; `visual-review` on the account panel. Proof: on prod, a signed-in account without Resident Pro gets the upsell and no saved book; a Resident Pro account saves as before. **Source**: `PLAN_DIYA_LEDGER_PRODUCT.md` LD15; operator, 2026-12-12. **Owner**: Claude Code. **Model**: Opus. **Size**: ~30 files. **Repository**: submit, spreadsheets.

- **DON6a. Resident Pro's spreadsheet downloads list: the activity, the store and the API.** The activity. `download-spreadsheets` in `web/public/submit.catalogue.toml`, with `bundles = ["resident-pro"]`. `enforceBundles` (`app/services/bundleManagement.js` lines 186, 199 and 335 to 341) compares the activity's list with the person's stored bundle ids and does not follow `includes`; DON6a makes it follow `includes`, so `resident-tax-agent` and `resident-pro-comp` reach the activity through `resident-pro` (operator, 2026-12-12). That check serves every activity: the change carries a unit test for an included bundle reaching an activity and one for a bundle that includes nothing, and the activities' existing entitlement tests pass unchanged. The list. Each download is added to the person's list: a package from the site shows a direct link to its zip; a generated package keeps only the company number and the year end, and shows "Generate again". Each item has Delete. The list is the person's data: a capped list on the account's settings item (`#account-settings`) in the bundles table, written as the company watch list is (`addToWatchedCompanies` and `removeFromWatchedCompanies`, `app/data/dynamoDbBundleRepository.js` lines 826 and 873); `GET`, `POST` and `DELETE` under `/api/v1/spreadsheets/downloads` (Express and API Gateway routes the same), each calling `enforceBundles`; a line in `privacy.html`. Full brief, tests and proof: `PLAN_DONATIONS.md` DON6. **Source**: `PLAN_DONATIONS.md` DON6; operator, 2026-12-11 and 2026-12-12. **Owner**: Claude Code. **Model**: Opus. **Size**: ~6 files. **Repository**: submit.

- **DON6b. Resident Pro's "Download spreadsheets" page and its list, then on prod.** The page. The spreadsheets download page's features: each product and period (from the spreadsheets site's `catalogue.toml`), the company lookup and Generate, and no donation step: the download starts at once. The page loads the spreadsheets site's scripts, catalogue, engine and zips from the spreadsheets origin of its environment (`https://ci-spreadsheets.diyaccounting.co.uk` for local, proxy and ci; `https://spreadsheets.diyaccounting.co.uk` for prod); that site already answers any origin (`SpreadsheetsStack.java` line 155). Full brief, tests and proof: `PLAN_DONATIONS.md` DON6. **Blocked on**: DON6a. **Source**: `PLAN_DONATIONS.md` DON6; operator, 2026-12-11 and 2026-12-12. **Owner**: Claude Code. **Model**: Opus. **Size**: ~12 files. **Repository**: submit, spreadsheets.
