<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET FENNEL

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

> This split is obviously total shit because submit stands idle in the first step and spreadsheets is idle in the second. propose time efficient splits of dune

> Now show this as a reduced WAVE_SET_DUNE.md plus 2 new wave sets

## Status

defined 2026-12-12 (set 3 of 3); its rows are held here, off `NEXT.md` (operator, 2026-12-12).

## The goal

Do the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. Both repositories build in every set, so neither stands idle; the gates take turns on the laptop.

The three sets: dune (`WAVE_SET_DUNE.md`), then equinox (`WAVE_SET_EQUINOX.md`), then fennel (`WAVE_SET_FENNEL.md`). About 60 hours in all, against 52 as one set: each set adds a ci and a prod deploy per repository.

## The set

| Repository | Rows |
|---|---|
| spreadsheets | DGS14, DGS22, DGS6, DGS4, DGS19, DON6c, DGS7 |
| submit | VXL1 to VXL6, AA17, AA33, LOOK2 |


## Waves

### Spreadsheets

**W1**: site (Sonnet): DGS14, DGS22, DGS6 — `shell.js`, `edits.js`, `index.html`, `diya-gl.css`. State: pending.

**W2**: book (Sonnet): DGS4, DGS19, DON6c — `cloud.js`, `save.js`, `shell.js`'s Book tab, `submit-handoff.js`, the upsell lines. State: pending.

**Look wave**: DGS7 over every view at 1440, 390 and 320, light and dark.

### Submit

**W1**: video-host (Sonnet): VXL1's host change — `scripts/collabora-sheet-host.js`, `scripts/lib/video/collabora.js`. State: pending.

**Look wave**: the recordings VXL1 to VXL6 on the local lane; AA17, AA33 and LOOK2's frames with one builder; `visual-review`; uploads unlisted by the `video-publish` skill.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/fennel-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock. The last wave's gate is the set gate.
- Each set branch: `scripts/batch-check.sh claude/fennel-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: gate, push, one pull request, `/watch`, ci proofs (DGS4, DGS6, DGS14, DGS19, DGS22, DGS7's look pass on `ci.diya-gl.co.uk`), `/auto-merge --merge`, prod proofs.
2. Submit: gate, push, one pull request, `/watch`, ci proofs (`npm run video:embed-check`), `/auto-merge --merge`, prod proofs; then the videos' public flips.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves join the next set, rebased on the new `main`.

## Run time

| Part | Spreadsheets | Submit |
|---|---|---|
| W1 | 3.5 | 1.5 |
| W1 gate | 1.5 | — |
| W2, look wave | 3.5 + 2 | 8 |
| Set gate | 2 | 4.5 |
| ci, then prod | 2.5 + 2 | 2.5 + 2 |
| Hours | 17 | 18.5 |

## The rows, held off the board

The spreadsheet-to-filing video rows (VXL1 to VXL6) share these facts. Each is a scene script under `videos/` recorded by the `site-video-capture` skill and published by the `video-publish` skill, unlisted, then public. The pattern is `videos/accounting-spreadsheet-profit.json`: `scripts/collabora-sheet-host.js` fetches a package zip from the spreadsheets site, reads its .xlsx out, and serves it to Collabora Online (LibreOffice in the browser, the pinned `collabora/code` container) through a small WOPI host that writes each save beside the workbook. Each video: 1. shows the package downloaded from https://spreadsheets.diyaccounting.co.uk/download.html (the product, the latest year end, "Download without donating"); 2. opens the package's workbooks in Collabora and types a few sales and purchases (and bank lines where the product has a bank sheet) quickly, with a short pause after each entry so the totals can be read; 3. saves and closes the workbook; 4. runs the sign-in and the bundle purchase at fast pacing (the steps of `videos/sign-in.json` and `videos/bundles.json`; the Stripe test checkout on the recording lane); 5. opens the Submit filing page, drops the saved package (`web/public/widgets/books-import.js` takes `.zip` and `.xlsx`, `ACCEPTED_FILES` line 77), shows the figures it filled, and submits, ending on the receipt. Record on the lane the existing filing videos use (`environments` in `videos/file-company-tax-return-with-accounts.json` is `["simulator"]`; the from-books videos use `["ci"]`); never on prod. The title and description speak to people who keep their accounts in Excel (for example "File your VAT return straight from your Excel spreadsheet"), with chapters, captions and the guide entry in `web/public/videos/publish.json` and `web/public/guide.page.js`. Gates: `npx vitest run app/unit-tests/video/scriptSchema.test.js app/unit-tests/video/collaboraSheet.test.js`; `npm run video:embed-check` after upload; the `visual-review` skill on the frames. Income Tax videos stay public although prod does not list Income Tax (memory: held-back feature videos stay public).

- **DGS14. Entries grid: reversal pairs, Cancel, plain refusals, one account control.** Do the rest of "The entries grid". `shell.js:2223-2275` (`entryRow`, `entryAmountCell`) renders a line with `diya-gl:reversesEntry`, and the line it reverses, as read-only rows with the "Reverses" and "Reversed by" marks and a signed amount. The remove confirmation gains Cancel and Escape. `shell.js:1645` maps the engine's refusals to page text and logs the engine message to the console. The account cell keeps the select alone. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS14". Proof: on ci, the screenshot of `full-ltd-reversal-pair-1440.png`'s steps shows the marked pair. **Blocked on**: DGS2. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS14; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: spreadsheets.

- **DGS22. View headings, the live region and the toast.** Do what "Every view" says. Add the missing `h2` to Basic Sole Trader Income Tax and SA103S and Taxi Driver Tax and SA103S; make every view's `h2` its tab's words in sentence case; give the app `h1` a text separator ("BrickWork Pro Ltd, Year"). Remove `aria-live` from `#view-root` in the five pages (`index.html:210`, `bst.html:100`, `se.html:100`, `taxi.html:100`, `ltd.html:101`). Move `#toast` (`diya-gl.css:2058-2084`) to the top right under the header. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS22". Proof: on ci, load `ltd-scenario-full` at `?view=ct600`: the toast does not cover CT600 box 2. **Blocked on**: DGS2. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS22; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: spreadsheets.

- **DGS6. Year view: year-end adjustments row; the table loses its inner scroll.** The cause of the £0.00 months is in the engine; DGS8 fixes it. Here, do what "The Year view: months, year-end adjustments, total" says. In `shell.js` (`renderYearTableScroll`, `:1925-1993`; `renderMonthCards`, `:2613`) add the "Year-end adjustments" row: for each column, the Year total less the sum of the months, labelled from a new `yearTable.adjustments` list in each manifest (`products/bst.js:817`, `se.js:1817`, `taxi.js:991`, `ltd.js:908`) that names the workbook cell behind each adjustment. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS6". Proof: on ci, the Year view of `ltd-brickwork-pro-vat` shows an April cost of sales equal to `MnthP&L!C14` of the package it downloads, and no adjustment in that column; `bst-sp-sixty` shows the motor expenses adjustment of £334.50. **Blocked on**: DGS2, DGS8. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS6; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets.

- **DGS4. The Book tab: where the book is kept, downloads, Submit, open another.** Do what "The Book tab" says. A shared `book` view in `shell.js` with the five sections. `cloud.js` keeps sign-in, the account's books and Save to my account for Resident Pro; it drops the popover, the sandbox text, the sandbox expiry events and the checkout; a signed-in person without Resident Pro sees the line, the bundles link and the books the account already holds, with no save. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS4". Proof: on ci, signed out, the Book tab shows the device sentence, the last autosave time and the three downloads; each download opens again in the page. **Blocked on**: DGS3. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS4; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~12 files. **Repository**: spreadsheets.

- **DGS19. Send to Submit: the book's VAT quarters as choices.** `submit-handoff.js:72-73` returns no choices for VAT, so the dialog asks for a free date. Return the book's own quarter ends, from the same engine reads the VAT returns view uses (`deriveVatReturn` per quarter, or the VAT sheet's period cells), labelled "Quarter 1, period ending 2025-06-30". Keep the date field as "Another period end". Build this in DGS4's Book tab. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS19". Proof: on ci, the Book tab's "File with DIY Accounting Submit" lists the quarters of `ltd-brickwork-pro-vat`. **Blocked on**: DGS4. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS19; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets.

- **DON6c. The Resident Pro upsell line on the donate page and in GEN1's choice.** The upsell. One line on the donate page and in GEN1's choice: "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list", with a link to Submit's bundles page. Submit's bundles page names the new activity in the `resident-pro` description, with that description's Welsh in `web/public/bundles.page.js` (lines 32 to 36, keyed by the English) and `i18n/cy.toml`, then `npm run build:welsh`, which writes the Welsh the page shows into the generated `web/public/lib/welsh-text.js` (line 144). `app/unit-tests/services/productCatalog.test.js` line 409 asserts the old description: update it. Full brief, tests and proof: `PLAN_DONATIONS.md` DON6. **Blocked on**: DON6b. **Source**: `PLAN_DONATIONS.md` DON6; operator, 2026-12-11 and 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets, submit.

- **DGS7. Look pass and screenshots across every view and width.** After DGS1 to DGS6 and DGS13 to DGS22 are on ci: screenshots of the start page, Book, Summary, Checks, Year and Trial balance (with lines open), and every other view, for each of the four products, at 1440, 390 and 320, light and dark. The `visual-review` skill judges them. Replace the screenshots that show the old layout where the spreadsheets site or Submit's guide uses them. Every fail is fixed, or becomes a `NEXT.md` row with its screenshot. Brief, tests and proof: `PLAN_DIYA_GL_SIMPLIFY.md` "DGS7". Proof: the review file with every verdict, under `../private.diyaccounting.co.uk/engineering/diya-gl-product/simplify-2026-12-12/review/`. **Blocked on**: DGS1 to DGS6, DGS13 to DGS22. **Source**: `PLAN_DIYA_GL_SIMPLIFY.md` DGS7; boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: screenshots, rows. **Repository**: spreadsheets.

- **VXL1. Video: a Self Employed business files its VAT return from its Excel spreadsheet.** The Self Employed package (9 workbooks): a few sales, purchases and bank lines in the VAT quarter, save, then Submit's VAT return page (`web/public/hmrc/vat/submitVat.html`) from the dropped package, submitted to HMRC's simulator. This row also makes the host serve several workbooks of one package in turn and hand back the saved package as a zip for the drop (`collabora-sheet-host.js` serves one workbook today); VXL2 to VXL6 reuse it. Working title: "File your VAT return from your Excel spreadsheet (self-employed)". **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: submit.

- **VXL2. Video: a limited company files its VAT return from its Excel spreadsheet.** The Company package (13 workbooks): a few sales, purchases and bank lines in the VAT quarter, save, then Submit's VAT return page from the dropped package, submitted to HMRC's simulator. Working title: "File your company's VAT return from your Excel spreadsheet". **Blocked on**: VXL1 (the multi-workbook host). **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.

- **VXL3. Video: a Basic Sole Trader sends a Making Tax Digital for Income Tax quarterly update from the Excel spreadsheet.** The Basic Sole Trader workbook: a few sales and purchases in the quarter, save, then the self-employment period page (`web/public/hmrc/itsa/selfEmploymentPeriod.html`) from the dropped workbook, submitted to HMRC's simulator. Working title: "Send your Making Tax Digital quarterly update from your Excel spreadsheet (sole trader)". **Blocked on**: VXL1. **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.

- **VXL4. Video: a taxi driver sends a Making Tax Digital for Income Tax quarterly update from the Excel spreadsheet.** The Taxi Driver package: a few days' takings, fuel and running costs in the quarter, save, then the self-employment period page from the dropped package, submitted to HMRC's simulator. Working title: "Send your Making Tax Digital quarterly update from your Excel spreadsheet (taxi drivers)". **Blocked on**: VXL1. **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.

- **VXL5. Video: a Self Employed business sends its Making Tax Digital for Income Tax end-of-year figures from the Excel spreadsheet.** The Self Employed package filled for the year: a few last sales, purchases and bank lines, save, then the annual submission page (`web/public/hmrc/itsa/annualSubmission.html`) from the dropped package, through to the final declaration on HMRC's simulator. Working title: "Finish your Making Tax Digital year from your Excel spreadsheet (self-employed)". **Blocked on**: VXL1. **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.

- **VXL6. Video: a limited company files its accounts with Companies House and its Company Tax Return with HMRC from its Excel spreadsheet.** The Company package filled for the year: a few last sales, purchases and bank lines, save, then the joint filing (`web/public/companies-house/fileCompanyTaxReturn.html` with the accounts, as `videos/file-company-tax-return-with-accounts.json` does) from the dropped package, filed to the Companies House and HMRC simulators. Working title: "File your company accounts and Company Tax Return from your Excel spreadsheet". **Blocked on**: VXL1. **Source**: operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.

- **AA17. The amend-company-accounts video's walkthrough frames, then its public flip.** Recorded and uploaded unlisted on crystal W1 (3c844ba8e): https://youtu.be/gCmj9WnSNIY, its id and chapters in `web/public/videos/publish.json`; you said go on 2026-12-09 (OAA3). Left: `npm run video:walkthrough -- --id amend-company-accounts`, the `visual-review` skill on its frames, `AWS_PROFILE=diya-submit-prod npm run video:embed-check`, then the public flip by the `video-publish` skill. LOOK2 rebuilds every video's frames with the same builder: run them in one session. Tests: `npx vitest run app/unit-tests/video/scriptSchema.test.js`; `npm run video:embed-check`. **Source**: `PLAN_AMENDED_ACCOUNTS.md` AA17 (section 5.2 brief, section 5.3 state); boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt frames and `publish.json`. **Repository**: submit.

- **AA33. The start-company-books video's walkthrough frames, then its public flip.** Recorded and uploaded unlisted on crystal W1 (3c844ba8e): https://youtu.be/BcZKlbAD-tI; you said go on 2026-12-09 (OAA5). The FAQ entry `start-company-books`, the scene script `videos/start-company-books.json` and the guide entry are in the brief. Left: check those three are on `main` (add any that is not), `npm run video:walkthrough -- --id start-company-books`, the `visual-review` skill on its frames and the `ui-ux-pro-max` skill on the guide screenshots of the journey, `npm run build:static-content`, `AWS_PROFILE=diya-submit-prod npm run video:embed-check`, then the public flip by the `video-publish` skill. Same session as AA17 and LOOK2. Tests: `npx vitest run app/unit-tests/video/scriptSchema.test.js web/unit-tests`; `npm run video:embed-check`. **Source**: `PLAN_AMENDED_ACCOUNTS.md` AA33 (section 5.2 brief, section 5.3 state); boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt frames and `publish.json`, ~6 files at most. **Repository**: submit.

- **LOOK2. Build the walkthrough frames again with the corrected builder, and review them.** The builder fix is on prod (3367b32dc and its review fixes, prod-42ca648). Left: `npm run video:walkthrough` for every published video, then the `visual-review` skill on the frames LOOK2 found wrong (`view-liabilities/liabilities-form-1.webp`, `file-micro-entity-accounts/company-lookup-3.webp`, `submit-return/submit-form-0.webp` to `-8`, `record-8.webp`, `authorise-submit.webp`, the short accounts frames) and on the VAT return record that LOOK1 changed (`submit-return/record-12.webp`). All paths are under `web/public/videos/`. **Source**: `visual-review` of the re-published walkthroughs, 2026-12-08. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt images. **Repository**: submit.
