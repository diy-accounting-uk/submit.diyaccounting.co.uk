<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: VAT returns with no manual keying

## Operator assertions (verbatim)

> Run a sub-agent to look into the manual keying issue raised in OPAY2 and create a PLAN_*.md doc with the ideas and options. I want fleshed out options and a risk analysis. expand upon and add your own ideas to: a slider to directly edit the form (default editable) next to the HMRC manual keying note. A form asking questions about income and outgoings implying the VAT return and a separate non-editable VAT return. Changing all videos to progress to accessing the activity ther either have a spreadsheets file loaded in or jump to diya-gl and enter all sales and all purchases as just 2 lines and then hit a button to jump into the filing proicess to see the completed form. A simplified transactions entry part of diya-gl that the user jumps into from the submit vat page either empty or populated if the vat form it editable or we embed it as a form before the VAT form. Also for the risk part, what is the scope of the no manual keying: Which submissions? How much enforcment? Have there been examples of enforcement? Are there any othert packages as open as ours?

## Status

Opened 2026-12-19. Held off the board: no task of this plan goes on `NEXT.md` until the operator says so.

## The problem

HMRC reviews the Initiate payment production request 2026-MYK468. Questionnaire 1 v2.0.0 answers **No** to "Is there any manual keying permitted in boxes 1-9 of the VAT return?". HMRC's blank questionnaire carries this note under the question: "Manual element must be removed before a Production application can be approved." It adds: "The boxes must be populated from the customer's digital record and no manual keying is permitted in the 9 boxes of the VAT return itself." (`../private.diyaccounting.co.uk/hmrc/questionnaires/hmrc_questionnaire_1_software_developer_checklist.md:83`).

The code today:

| Place | Fact |
|---|---|
| `web/public/hmrc/vat/submitVat.html:109-118` | A notice: "The nine figures must come from your digital records…", with a link "HMRC does not permit manual keying" to VAT Notice 700/22 para 3.2.1 (commit a782bfbd63, PR #975) |
| `submitVat.html:121-315` | Boxes 1, 2, 4 and 6 to 9 are text inputs that take typed figures; boxes 3 and 5 are `readonly` and calculated |
| `web/public/widgets/books-import.js:228-269` | `fillVat` fills the seven input boxes from a DIYA-GL book, a DIY Accounting workbook or a package zip, read in the browser |
| `books-import.js:1384-1393` | `applyVatHandoff` fills the boxes from a `#books=` hand-off (diya-gl.co.uk, the MCP `prepare_vat_return` link) |
| `web/public/hmrc/vat/submitVat.page.js:371-380` | The submission carries the boxes and no record of where they came from |
| `i18n/cy.toml:3082`, `web/public/cy/hmrc/vat/submitVat.html:159-164` | The Welsh notice, "Nid yw CThEF yn caniatáu mewnbynnu â llaw" |

The answer "No" is untrue while a customer can type in the seven boxes.

## What the rule covers

All sources were read on 2026-12-19.

### The law and the notice

| Source | What it says |
|---|---|
| [VAT Regulations 1995, reg 32A](https://www.legislation.gov.uk/uksi/1995/2518/regulation/32A) | "The electronic account must be kept and maintained using functional compatible software." It "must take a form approved by the Commissioners in a specific or general direction." Inserted by SI 2018/261. |
| [Finance (No. 2) Act 2017, s 62](https://www.legislation.gov.uk/ukpga/2017/32/section/62) | Lets regulations set "the form in which, and means by which, records are to be kept and preserved." |
| [VAT Notice 700/22](https://www.gov.uk/government/publications/vat-notice-70022-making-tax-digital-for-vat/vat-notice-70022-making-tax-digital-for-vat), para 3.2.1 | "Manually transferring data within or between software programs, products or applications" is "not acceptable under Making Tax Digital." |
| 700/22, para 3.2.1 | Once data is in the software, "any further transfer, recapture or modification of that data must be done using digital links." |
| 700/22, para 3.2.1 | "HMRC does not consider the use of 'cut and paste' or 'copy and paste' to select and move information, as a digital link." |
| 700/22, para 3.2.1 | A digital link includes "XML, CSV import and export, and download and upload of files". |
| 700/22, para 3.2.1.1 | Some calculations happen outside the software and "may need some form of manual input to send your VAT Return information to HMRC." |
| 700/22, para 3.4 | "Only the total for each type of adjustment will be required to be kept in functional compatible software." |
| 700/22, section 5, Example 1 | "Each sale is entered into the API enabled spreadsheet using manual input." |
| [700/22 change history](https://www.gov.uk/government/publications/vat-notice-70022-making-tax-digital-for-vat) | 7 April 2020: the soft landing "will now end for VAT return periods starting on or after 1 April 2021." 7 May 2021: updated for "the end of the soft landing period for digital links". |
| [VAT Tertiary Legislation: Making Tax Digital for VAT](https://www.gov.uk/guidance/vat-tertiary-legislation/making-tax-digital-for-vat), updated 14 December 2026 | "This legislation has force of law under the provisions of The Value Added Tax (Amendment) Regulations 2018." Its text has no sentence with "manual" or "link". |
| [GfC8 part 8, VAT reporting: manual adjustments](https://www.gov.uk/government/publications/help-with-vat-compliance-controls-guidelines-for-compliance-gfc8/vat-reporting-manual-adjustments-part-8), updated 27 July 2026 | "When tax adjustments are made, they must be recorded in the functional compatible software." |

What follows from these sources:

1. **Typing records is allowed.** A person who types each sale and each purchase into bookkeeping software keeps records. Example 1 of the notice shows this.
2. **Typing totals into the return is a manual transfer.** The nine boxes come from records kept somewhere. A person who reads a total from their spreadsheet and types it into Submit moves data between two programs by hand.
3. **Adjustments are the one allowed manual input.** Para 3.2.1.1 and para 3.4 allow an adjustment calculated outside the software. GfC8 says the adjustment total goes into the functional compatible software.
4. **The soft landing ended** for VAT periods that start on or after 1 April 2021.
5. **Submit's form keeps no records.** It holds no supplies, so a typed box has no digital record behind it in Submit. The honest "No" needs boxes that only records can fill.

Named unknown: the legal basis of the digital-links rule. The tertiary legislation page, which has force of law, has no "link" sentence. The notice's preamble says force-of-law rules are "indicated by being placed in a box", and para 3.2.1 is guidance text. HMRC still names a daily penalty for missing digital links (next section). No tribunal has ruled on the point (searches below).

### Which submissions the rule covers

| Submission | Digital-links rule | Source |
|---|---|---|
| MTD VAT return | Yes | 700/22 para 3.2.1 |
| MTD Income Tax quarterly update and annual submission | Yes. "You need to digitally link your record-keeping software and software that uses your records to make submissions to HMRC." | [Use MTD for Income Tax: create digital records](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/keep-digital-records), updated 18 November 2026 |
| MTD Income Tax, the same page | "you must not manually move the record within your record-keeping software or to other software." | as above |
| MTD Income Tax, the developer guide | "Customers who choose to use bridging software must digitally link it to their record-keeping software." | [Income Tax (MTD) end-to-end service guide](https://developer.service.hmrc.gov.uk/guides/income-tax-mtd-end-to-end-service-guide/), revised 15 December 2026 |
| Company Tax Return (CT600) | No rule found | Search "Making Tax Digital Corporation Tax start date HMRC 2026 gov.uk digital records requirement" found no gov.uk page; vendor pages (Sage, QuickBooks) say HMRC dropped MTD for Corporation Tax in July 2025 |
| Companies House accounts and confirmation statement | No rule found | No MTD regime covers Companies House filings; no separate search was run |

Submit's Income Tax pages take typed figures too. The ITSA pass over the questionnaires answers "Manual keying: Yes, as bridging software" (`../private.diyaccounting.co.uk/hmrc/itsa/hmrc_questionnaire_itsa_pass_diy_accounting_limited_v1.md:22`). The same gap therefore exists for Income Tax (task NMK8).

## Enforcement

### Penalties on the customer

| Failure | Penalty | Source |
|---|---|---|
| No digital links, or no digital records | "a penalty of between £5 to £15 for every day on which you do not meet this requirement" | [CC/FS69](https://www.gov.uk/government/publications/compliance-checks-how-to-avoid-penalties-for-making-tax-digital-for-vat-ccfs69/compliance-checks-how-to-avoid-penalties-for-making-tax-digital-for-vat-ccfs69), published 31 May 2022 |
| The same, in statute | £5, £10 or £15 a day by prior failures in two years, up to 100 days, minimum £50 | [VATA 1994 s 69](https://www.legislation.gov.uk/ukpga/1994/23/section/69) |
| Failure to preserve records | £500 | VATA 1994 s 69(2) |
| A return filed without functional compatible software | "up to £400 for every return you file" | CC/FS69 |
| The same, in statute | £100 to £400 by turnover (£100,000 and under: £100) | [VAT Regulations 1995, reg 25A(17)](https://www.legislation.gov.uk/uksi/1995/2518/regulation/25A) |
| An inaccurate return | "up to 100% of the VAT you owe" | CC/FS69 |
| Condition | HMRC must issue a written warning within the previous two years (s 76(2)); the filing-method penalty "has been rarely used" | [ICAEW, MTD for VAT penalties](https://www.icaew.com/technical/tax/making-tax-digital/MTD-guidance/MTD-for-VAT-penalties) (secondary source) |

A customer who types totals into Submit files through functional compatible software, so the reg 25A penalty is the wrong fit. The s 69 daily penalty for a missing digital link is the one that applies.

### Requirements on the vendor

| Source | What it says |
|---|---|
| HMRC's Questionnaire 1, the manual-keying note | "Manual element must be removed before a Production application can be approved." |
| [VAT (MTD) end-to-end service guide](https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/), version 8.0, 23 June 2026 | Minimum functionality is the fraud prevention headers, retrieve obligations and submit a return. HMRC asks you to "complete 2 questionnaires". No sentence has the word "manual". |
| [HMRC's strategic approach to third party software](https://www.gov.uk/government/publications/hmrcs-strategic-approach-to-third-party-software/strategic-approach-to-third-party-software), 26 March 2026, section 4.5 | Where a provider does not meet the standards, HMRC "will take proportionate action", up to "suspension or removal of integration privileges". |
| [MTD for VAT final evaluation](https://www.gov.uk/government/publications/making-tax-digital-for-vat-final-evaluation/making-tax-digital-for-vat-final-evaluation), 27 February 2025 | Of businesses mandated in 2022, "a quarter (26%) choosing bridging software". No compliance rate for digital links. |

January 2026's questionnaire answered Yes on manual keying, and HMRC approved the production application. HMRC's gate is therefore not applied in every case. Named unknown: whether HMRC applies it to 2026-MYK468.

### Examples of enforcement: none found

| Search | Result |
|---|---|
| Web: `tribunal decision "digital links" Making Tax Digital VAT penalty appeal FTT` (extended) | No decision on digital links. One unrelated FTT VAT penalty case. |
| Web: `bailii UKFTT "digital link" "Making Tax Digital" VAT 700/22` | No decision |
| Web: `"functional compatible software" OR "digital links" judgment First-tier Tribunal Tax Chamber` | No decision with either phrase in the results |
| caselaw.nationalarchives.gov.uk search for "digital links" | The site answered HTTP 202 with an empty body to an automated fetch; not searched directly |
| Web: `HMRC digital links penalties charged number freedom of information MTD VAT warning letters bridging software` | No published count of penalties or warnings |
| Web: `HMRC removed software from Making Tax Digital VAT recognised software list manual keying production credentials revoked vendor` | No named vendor removed. HMRC's list history gives counts of removals with no names or reasons. |

## Other packages

HMRC's [software finder](https://www.tax.service.gov.uk/making-tax-digital-software), read 2026-12-19: 475 products; 188 list bridging; 32 list bridging and a free version. DIY Accounting Submit lists as record-keeping and bridging software, free version.

| Product | How the nine boxes arrive | Typing allowed | Verified |
|---|---|---|---|
| QuickBooks bridging | Upload an Excel or CSV file, pick the box 1 cell; "QuickBooks will automatically map the remaining boxes." | "No. HMRC requires a digital link. Edit your spreadsheet if changes are needed before uploading." ([FAQ](https://quickbooks.intuit.com/learn-support/en-uk/making-tax-digital/quickbooks-mtd-bridging-solution-faq/00/242141)) | Yes |
| QuickBooks Online (records) | Derived from the ledger | An "Adjust" step per box makes a journal that the ledger keeps ([Intuit help](https://quickbooks.intuit.com/learn-support/en-uk/help-article/tax-calculations/make-vat-adjustments-quickbooks-online/L7zoOZuQQ_GB_en_GB)) | Partly; community answers |
| Xero (records) | Derived from the ledger | "Adjust" beside a box, with a reason, optional accounting transaction | No; a user forum post only, no Xero Central article found |
| 123 Sheets | "We extract out of your spreadsheet the summary figures to be sent to HMRC." ([site](https://123sheets.com/)) | Not stated | Partly |
| VitalTax | For Income Tax: "select the relevant cells in your spreadsheet" ([site](https://vitaltax.uk/)) | Not stated for VAT | No |
| Absolute Excel VAT filer, TaxCalc, FreeAgent | Listed on HMRC's finder | Not checked | No |
| mtd-vat-cli (MIT), gnucash-uk-vat (GPL), richpeck/vat-mtd (MIT), an hledger bridge | Open source; each needs the user's own HMRC application credentials | mtd-vat-cli calls itself manual "bridging" software | Partly; maintenance not checked; none found on HMRC's finder |

How open Submit is, against these:

- The engine that reads records and derives the boxes is `@diy-accounting-uk/diya-gl`, Apache-2.0, on npm (`../spreadsheets.diyaccounting.co.uk/diya-gl/package.json:6`). Submit bundles it unchanged (`scripts/build-books-bundle.mjs:264`).
- A spreadsheet or a DIYA-GL book (one business's sales, purchases and bank lines) is read in the browser and never uploaded.
- Submit's own code is under the PolyForm Internal Use licence, so the open part is the engine.
- The open-source tools found each need the person's own HMRC credentials, and none was found on HMRC's finder. Named unknown: the licence of each of the 32 free bridging products.

## The options

Each option lists what the person sees, the files, how it answers "No", the cost, what it breaks and its risks. Line numbers are at submit `c7a4c07c28` and spreadsheets `main` on 2026-12-19.

### A. A switch that makes the boxes editable (operator's idea)

**The person sees:** the notice, then a switch "Type the figures", on by default. With it off, the boxes take figures only from records.

**Files:** `submitVat.html:109-118` (the switch), `submitVat.page.js` (set `readOnly` on the seven boxes), `i18n/cy.toml`, `web/public/submit.css`.

**The "No" answer:** untrue. A switch that permits typing is manual keying, whether on or off by default. Questionnaire 1 must then say Yes.

**Cost:** Sonnet, ~4 files.

**Breaks:** nothing for today's customers.

**Risks:** HMRC's note says the manual element must go before approval, so Initiate payment can be refused.

**Variant A2:** the switch shows only in a test account's synthetic mode, as the sample-book gate does (`books-import.js:1369-1374`). Live customers cannot type, so "No" is true. The cost is that tests then test a path no customer uses. NMK5 uses fixture DIYA-GL books in its place.

### B. Questions about income and outgoings, and a return that cannot be edited (operator's idea)

**The person sees:** step 1 asks about the quarter's sales and purchases. Step 2 shows the nine boxes, read-only, derived from the answers.

**The "No" answer:** depends on what the questions take.

- Questions that take totals ("Total sales this quarter?", "VAT on them?") are box 6 and box 1 under other labels. That is manual keying with more steps, and the answer stays Yes.
- Questions that take each sale and each purchase (date, who, amount, VAT rate) make records. The return then derives from records, and "No" is true. This is option D in a guided form.

**Files:** the read-only return is NMK4. The questions are NMK3's guided first run: "Add your first sale", "Add your first purchase".

**Cost:** see NMK3 and NMK4.

**Breaks:** customers who type totals today.

**Risks:** a question flow that drifts back into totals reopens the gap.

### C. Videos that fill the return from records (operator's idea)

**The person sees:** every VAT video goes to the VAT page with records loaded: a DIY Accounting spreadsheet dropped on the page, or a DIYA-GL book started on diya-gl.co.uk. "File with DIY Accounting Submit" then opens the filled form.

**Two lines, with one change:** "all sales as one line" is a quarter's total. That line summarises the supplies and records no single one. Reg 32A asks for details of the supplies made and received, and the notice's examples enter each sale. The video shows one sale and one purchase, each a real invoice of a small quarter. The caption says "each sale is one line".

**Files:**

| Script | Today |
|---|---|
| `videos/submit-return.json` | Types the nine boxes (8 type steps) |
| `videos/short-submit-return.json` | Types the nine boxes |
| `videos/vat-hmrc-assist.json` | Types the nine boxes |
| `videos/vat-from-books.json`, `vat-from-excel-company.json`, `vat-from-excel-self-employed.json`, `assistant-vat-handoff.json` | Fill from records; keep |
| `web/public/videos/publish.json`, `web/public/videos/submit-return/*.webp` | The published entries and the guide's screenshots of the typed form |

YT23 in `PLAN_GROWTH_YOUTUBE.md` ("the records typed into a DIYA-GL book in the browser") already describes the from-scratch video.

**The "No" answer:** videos alone change nothing on the form. They stop the guide contradicting the answer.

**Cost:** Sonnet, ~5 scripts, then the recordings and `npm run video:walkthrough`.

**Breaks:** nothing. Republish under the same video ids.

**Risks:** an HMRC reviewer who watches the current videos sees typing.

### D. A simple entry of sales and purchases (operator's idea)

**The person sees, the jump (D1):** under the VAT form's notice, a button "No records file? Enter your sales and purchases". It opens diya-gl.co.uk in a VAT view: a business name, the VAT period, and two grids, sales and purchases. "File with DIY Accounting Submit" returns with the boxes filled and read-only.

**The person sees, embedded (D2):** the same two grids sit in a step before the VAT form on Submit's page.

**Empty or filled:** empty for a person with no records. Filled with the DIYA-GL book's lines when one is loaded. This plan does not fill the grids from typed box totals. Lines made from the return reverse the chain from records to return.

**Keeping the records:** the person must keep the lines for six years. Both forms end with "Download your DIYA-GL book" or "Save to Google Drive"; Resident Pro also saves to the account.

**Files, D1 (spreadsheets):** `web/diya-gl.co.uk/public/shell.js:1194-1213` (the new-book form), `:3117` (`bindEntriesGrid`), `:4175` (`openSubmitDialog`), `:4647` (`onFileVatReturnClick`), `public/submit-handoff.js`, `public/products/se.js`. Submit: the button in `submitVat.html`.

**Files, D2 (submit):** `scripts/build-books-bundle.mjs:262-283` (export diya-gl's new-book and line builders), a new `web/public/widgets/records-entry.js`, `submitVat.html`, `submitVat.page.js`, `i18n/cy.toml`.

**The "No" answer:** true. The boxes derive from records the person keeps.

**Cost:** D1 Opus, ~8 files over two repositories. D2 Opus, ~10 files in submit, and a second grid to keep beside diya-gl.co.uk's.

**Breaks:** nothing; it adds a path.

**Risks:** D1 adds a page and a return trip, and a sign-in when the person is signed out (DGU18 shows the figures above the sign-in). D2 duplicates the entry grid.

### E. Read-only boxes that only records fill (own idea)

**The person sees:** the seven boxes show "Fills from your records" until a fill. "Fill from your records" (the existing card) and "Enter your sales and purchases" (D) sit above them. After a fill the boxes show the figures and the source: "From Cafe-2026.xlsx, 1 April to 30 June 2026".

**Files:** `submitVat.html:109-315`, `submitVat.page.js:24-27` and `:179-201` (calculation and checks run on filled values), `:1268-1279` (the draft restores the boxes only with their source), `books-import.js:228-269` and `:1384-1393`, `i18n/cy.toml:3082`, `web/public/submit.css`.

**The "No" answer:** true.

**Cost:** Opus, ~10 files, and NMK5's test changes.

**Breaks:** customers who type today. They need a spreadsheet the card reads, their own spreadsheet (G), or D.

### F. Adjustments (own idea)

Para 3.2.1.1 and para 3.4 allow an adjustment calculated outside the software. Two places can take one:

- **F1, in the records (recommended):** the adjustment is a journal line in the DIYA-GL book (`add_journal_entry`) or a spreadsheet row. The derivation includes it, and the form stays read-only.
- **F2, on the form:** "Add an adjustment" under a box, with a type and a reason. The types: capital goods scheme, partial exemption, bad debt relief, error correction, fuel scale charge. The form shows the derived figure, the adjustment and the total. The adjustment goes into the submission record and, with a book loaded, into the book. QuickBooks and Xero work this way.

F2 can read to HMRC as manual keying in the boxes. Named unknown: whether DIY Accounting's spreadsheets have an adjustment row for each type.

### G. The person's own spreadsheet (own idea)

**The person sees:** "Your own spreadsheet: choose the sheet and the cell that holds box 1." The card reads the next eight cells, or a nine-box CSV, in the browser. This is QuickBooks' bridging method, and para 3.2.1 accepts "download and upload of files".

**Files:** `books-import.js` (a cell-map reader beside `fillVat`), `i18n/cy.toml`, a browser test.

**The "No" answer:** true. The spreadsheet holds the records, and the file carries the figures.

**Cost:** Sonnet, ~5 files.

**Breaks:** nothing; it keeps the customers who file from their own spreadsheet.

### H. Where each box came from (own idea)

The submission record and the receipt name the source of the boxes: the method (file, hand-off, MCP link, own spreadsheet, entry), the file name, the SHA-256 of the file bytes, the diya-gl version and the period. GA4's `submit_vat_return` event (`submitVat.page.js:754-767`) gets a `fill_source` parameter.

HMRC's VAT API body takes the nine boxes, the period key and `finalised`. The fraud prevention headers have no header for the figures' source. The provenance therefore stays in Submit's record and receipt.

It gives three things: the count of typed filings before typing goes, evidence for a customer in a compliance check, and evidence for HMRC. **Files:** `submitVat.page.js:371-380`, `books-import.js`, `app/functions/hmrc/hmrcVatReturnPost.js`, the receipt page, tests. **Cost:** Sonnet, ~8 files.

### I. A signed hand-off from saved DIYA-GL books (own idea, later)

A derivation in the browser gives the server no proof of its origin. The hosted MCP derives from a saved DIYA-GL book on the server, so it can sign the hand-off it makes. The server then knows those figures came from a derivation. This hardens H for Resident Pro; it is optional for the "No" answer.

### J. Income Tax (own idea)

The quarterly and annual Income Tax pages under `web/public/hmrc/itsa/` take typed figures. The same rule applies (section "Which submissions"). After VAT, the same pattern goes to `selfEmploymentPeriod.html`, `ukPropertyPeriod.html`, `foreignPropertyPeriod.html`, `annualSubmission.html` and their amend pages.

## Risks

| Risk | Likelihood | Impact | What reduces it | Removed by |
|---|---|---|---|---|
| HMRC refuses or delays Initiate payment | High while typing stays | High: OPAY1 and PAY7 wait | Hold OPAY2 until E is on prod | E (B's read-only return) |
| HMRC judges the "No" untrue | High: Q1 cites the typed inputs | High: trust, possible loss of integration privileges | Change the answer, or land E first | E |
| Customers who type leave | Unknown until H counts | Medium | G, D, the existing card, one line on the form | D, G |
| A customer gets a penalty | Low: no case found; a warning comes first | £5 to £15 a day, up to 100 days | Fill from records; H's provenance | E, H |
| Videos and guide show typing | Certain today | Medium | Re-record three scripts | C |
| Two-line videos show summaries as records | Medium | Low | One sale and one purchase, each an invoice | C as changed |
| Welsh copy differs from English | Medium | Medium | Each task adds its `cy.toml` strings | Each task |
| WCAG 2.2 AA fails on new controls | Medium | Medium: Q2 claims AA as the target | A file dialog beside the drop zone (2.5.7); labelled read-only boxes; axe runs | E's tests |
| Tests and sandbox evidence break | High if E lands alone | High: deploy gates | E and NMK5 in one PR | NMK5 |
| A scheme the derivation does not cover loses its route | Unknown | Medium | Check flat-rate, cash, annual, retail and margin coverage first | NMK4's check |
| A customer's adjustment has no place | Low | Medium | F1: a journal line or a spreadsheet row | F |
| The same gap blocks Income Tax recognition | High | High | Same pattern after VAT | J |

Option A removes none of the first two risks. Option C removes only the video risk.

## Recommendation

Make the return read-only and fill it only from records (E, the read-only half of B). Give three routes to records: the existing card, the person's own spreadsheet (G) and the jump to diya-gl.co.uk (D1). Record where each box came from (H). Re-record the videos with records loaded (C, one sale and one purchase). Then apply the pattern to Income Tax (J).

diya-gl.co.uk can already start a new DIYA-GL book (`shell.js:1194`) and hand a VAT return to Submit (`shell.js:4175`). E can therefore land first with a link to it, and D1 then shortens that route.

Order of work:

1. NMK1 (H): provenance and the count of typed filings.
2. NMK4 and NMK5 in one PR (E and the tests), with the link to diya-gl.co.uk. With decision 1(a), OPAY2 goes when this is on prod.
3. NMK2 (G) and NMK3 (D1), side by side.
4. NMK6 (C): the videos and the guide.
5. NMK7: the availability table, the questionnaire comments and the guide text.
6. NMK8 (J): Income Tax.

## Tasks

| Task | What | Model | Size | After |
|---|---|---|---|---|
| NMK1 | Provenance on every VAT filing | Sonnet | ~8 files | — |
| NMK2 | The person's own spreadsheet by cell map | Sonnet | ~5 files | — |
| NMK3 | VAT quick entry on diya-gl.co.uk (D1) | Opus | ~8 files, two repositories | — |
| NMK4 | Read-only boxes that only records fill | Opus | ~10 files | NMK1 |
| NMK5 | Tests fill from fixture DIYA-GL books | Sonnet | ~25 files | with NMK4 |
| NMK6 | Videos and guide with records loaded | Sonnet | ~6 files and recordings | NMK4 |
| NMK7 | Availability table and the questionnaire text | Sonnet | ~3 files | NMK4 |
| NMK8 | Income Tax pages fill only from records | Opus | ~20 files | NMK4, NMK5 |

- **NMK1. Provenance on every VAT filing.** The submission and the receipt record the fill method, the file name and the file's SHA-256. They also record the diya-gl version and the period. A typed filing records "typed". GA4's `submit_vat_return` carries `fill_source`. **Files:** `web/public/hmrc/vat/submitVat.page.js:371-380`, `:754-767`; `web/public/widgets/books-import.js:228-269`, `:1384-1393`; `app/functions/hmrc/hmrcVatReturnPost.js`; `web/public/hmrc/receipt/receipts.page.js`; `web/unit-tests/vat-return-record.test.js`. **Proof:** a filing from each method shows its source on the receipt, both languages.
- **NMK2. The person's own spreadsheet.** The card takes any .xlsx. The person chooses the sheet and the box 1 cell, and the card reads the eight cells that follow. A nine-box CSV also fills the form. **Files:** `books-import.js`; `i18n/cy.toml`; `web/browser-tests/booksImport.browser.test.js`. **Proof:** a browser test fills the form from a workbook that is not a DIY Accounting one.
- **NMK3. VAT quick entry on diya-gl.co.uk.** Submit's VAT page links to diya-gl.co.uk with the period. The page opens a new DIYA-GL book with two grids (sales, purchases), a guided first sale and purchase (B), and "File with DIY Accounting Submit". It ends with "Download your DIYA-GL book" before the hand-off. **Files:** spreadsheets `web/diya-gl.co.uk/public/shell.js:1194-1213`, `:3117`, `:4175`, `:4647`; `public/submit-handoff.js`; `public/products/se.js`; submit `web/public/hmrc/vat/submitVat.html`. **Check first:** a new sole-trader book takes VAT-coded lines for a VAT-registered business. **Proof:** `diya-gl-submit-handoff` with an empty start, both languages on Submit's side.
- **NMK4. Read-only boxes.** Boxes 1, 2, 4 and 6 to 9 are `readonly` and show "Fills from your records" until a fill. The notice names the three routes. The draft at `:1268-1279` restores boxes only with their source. Adjustments go in the records (F1). **Files:** `web/public/hmrc/vat/submitVat.html:109-315`; `submitVat.page.js:24-27`, `:179-201`, `:1268-1279`; `books-import.js`; `i18n/cy.toml:3082`; `web/public/submit.css`; `app/functions/hmrc/hmrcVatReturnPost.js` (refuse a filing with no provenance). **Check first:** the schemes `deriveVatReturn` covers (`../spreadsheets.diyaccounting.co.uk/app/lib/derivations/vat-return.js:333`; flat-rate at `:397`), against Q1's "cash, annual, flat rate, retail, margin". **Proof:** typing into a box is refused in a browser test; axe passes; the Welsh page builds; `visual-review` on the screenshots.
- **NMK5. Tests fill from records.** `fillInVat` (`behaviour-tests/steps/behaviour-hmrc-vat-steps.js:68`), `fillInVat9Box` (`:237`) and `fillInVatBoxesForOpenPeriod` (`behaviour-tests/steps/behaviour-hmrc-assist-steps.js:87`) build a fixture DIYA-GL book per test and fill through the `#books=` hand-off. The browser tests that set box values follow. **Files:** the three step files; the seven behaviour tests and about twenty browser tests that name `vatDueSales`. **Proof:** `npm test` and `npm run test:submitVatBehaviour-proxy` pass.
- **NMK6. Videos and guide.** `videos/submit-return.json`, `short-submit-return.json` and `vat-hmrc-assist.json` fill from a DIYA-GL book or a spreadsheet. The from-scratch video (YT23) enters one sale and one purchase on diya-gl.co.uk. Run `npm run video:walkthrough`, update `web/public/videos/publish.json`, republish under the standing yes. **Proof:** `visual-review` and `ui-ux-pro-max` on the new screenshots.
- **NMK7. The availability table and the questionnaire text.** `web/public/mtd-calendar.html:240-262`: the VAT row's "Web form" cell says the form fills from records. The guide's VAT page says why, with the 700/22 link, in both languages. Q1's comment cites NMK4's lines in place of `:121-315` (private repository). **Proof:** the calendar unit tests pass.
- **NMK8. Income Tax.** The same treatment for the quarterly, annual and amend pages under `web/public/hmrc/itsa/`, and the ITSA questionnaire pass's manual-keying row. **Proof:** the ITSA browser tests fill from fixture DIYA-GL books.

## Decisions for the operator

1. **When OPAY2 goes.** (a) Hold it until NMK4 is on prod, so "No" is true when HMRC reads it (recommended). (b) Send it now with Yes, as January did, and say typing goes with NMK4; HMRC's note says that can block approval. (c) Send it now with No while typing stays; HMRC's evidence lines show the typed inputs.
2. **Adjustments.** F1, in the records only (recommended), or F2, an adjustment line on the form, which HMRC can read as manual keying.
3. **Quick entry.** D1, the jump to diya-gl.co.uk (recommended: it reuses the grids and the hand-off), D2, embedded in Submit, or both.
4. **Telling customers.** (a) A line on the VAT form before NMK4 lands. (b) A line at the same time as NMK4. (c) An email you send to customers who filed by typing; NMK1 counts them from its start.
5. **Typing in test accounts.** Variant A2, a switch in synthetic mode only, or none (recommended: NMK5's fixture DIYA-GL books test the path customers use).
6. **Income Tax timing.** NMK8 straight after NMK4, or before the Income Tax recognition email, whichever comes first.
