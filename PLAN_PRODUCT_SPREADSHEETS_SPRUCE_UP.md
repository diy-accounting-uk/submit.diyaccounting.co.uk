<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: DIY Accounting spreadsheets, spruced up for filing with Submit

## Operator assertions (verbatim)

Operator, 2026-12-20:

> put fixing the working of all VAT filings to refer to DIY Accounting Submit in a new plan, we may expand this to include how to files where we have look-a-likes for tax forms in all DIY Accounting Spreadsheets. With that we should add additional help tab to all the products covering spreadsheet package usage and filing. there should be references to diy filing on the business details page and generally all these look-a-like form pages nees a spruce up with the look moveing closer to this style that we see in the submit forms https://claude.ai/artifact/HZhjQ69vW8i4heu1pJkejZ#page-d9f80d4dd854. This plan will be: PLAN_PRODUCT_SPREADSHEETS_SPRUCE_UP.md

Operator decision, 2026-12-20: the Basic Sole Trader header "VitalTax summary" (`Profit & Loss Acc!S1`) stays. DIY Accounting has an integration with VitalTax and direct contact with them; the name stays until DIY Accounting Submit covers every filing. Where Submit does not yet cover a filing, the template wording may point at VitalTax as well as Submit.

## Status

Opened 2026-12-20. Held off the board: no task of this plan goes on `NEXT.md` until the operator says so.

Not reviewed by `plan-review-loop` yet. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`. Cells were read from the XML of `app/templates/` at spreadsheets `main` on 2026-12-20.

## Scope

HMRC does not let a person move a return's figures by hand from one program to another (VAT Notice 700/22, para 3.2.1). `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md` makes Submit's VAT and Income Tax forms fill only from records. Its NMK7 changes the two cells of the VAT tabs that its picture shows: `E3` ("Copy values in boxes to your Vat return") and `B25` ("insert manually"), decision 8 of that plan.

This plan covers the rest of the packages:

1. Every tab that looks like a tax or filing form says how the return is filed, and points at DIY Accounting Submit.
2. Each product gets a Help tab: the package, the order of work, the year end and the filing of each return.
3. The Business details tabs carry one line about filing with Submit.
4. The form tabs take the look of Submit's forms, inside what Excel and LibreOffice show.

The design reference is the round 1 canvas of the no-manual-keying plan (the link above). Its pages are `engineering/submit/design/no-manual-keying/round1/*.html` in the private repository, branch `claude/docs-nmk-design`. The live forms are `submit:web/public/hmrc/vat/submitVat.html` and the stylesheet `submit:web/public/submit.css` with `css/tokens.css` and `css/forms.css`.

## What Submit files today

From `submit:scripts/build-mtd-calendar.mjs` `AVAILABILITY` and `submit:web/public/submit.catalogue.toml`. The channels are web form, DIYA-GL book drop and spreadsheets drop.

| Return | Web form | Book drop | Spreadsheets drop |
|---|---|---|---|
| HMRC VAT return | production | production | production |
| HMRC Income Tax (MTD) updates and final declaration | sandbox | sandbox | sandbox |
| Self Assessment return (SA100) | not offered | not offered | not offered |
| Company Tax Return (CT600) | production | production | not offered |
| Companies House accounts | production | production | production (package zip) |
| Confirmation statement | production | not offered | not offered |
| PAYE Real Time Information | not offered | not offered | not offered |

`../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_SELF_ASSESSMENT.md` (SA100) and `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_MICRO_PAYROLL.md` (RTI) plan the two rows that Submit does not offer. A workbook stays on a person's computer for six years or more, so its words must not carry a status that changes. Each filing line names the Submit page for the return, and the Help tab links the availability table at `https://submit.diyaccounting.co.uk/mtd-calendar.html`.

## Inventory of the look-alike form tabs

28 surfaces: 27 tabs and one block of a tab. "Submit today" uses the table above.

### Basic Sole Trader (`bst/bst-excel.xlsx`): 3

| Tab | Imitates | Text today (cell) | Submit today | Task |
|---|---|---|---|---|
| `SE Short` | SA103S, self-employment (short) | A1 "HM Revenue & Customs"; no filing line | MTD sandbox; SA100 not offered | SSU2 |
| `Profit & Loss Acc` S1:Y49 | MTD Income Tax quarterly update | S1 "VitalTax summary" (stays); no filing line | MTD sandbox | SSU2 |
| `Income Tax` | Self Assessment tax calculation | D2 "This section an indication and for your information only" | not a filing | SSU2 |

The BST manual tells the person to copy: `bst-guide.md` "What the Workbook Does Not Do", "You copy the SE Short figures to your tax return"; `bst-getting-started.md` step 14, "The workbook sends nothing to HMRC: you copy the figures." SSU6 changes both.

### Taxi Driver (`taxi/taxi-excel.xlsx`): 3

| Tab | Imitates | Text today (cell) | Submit today | Task |
|---|---|---|---|---|
| `SE Short` | SA103S | A1 "HM Revenue & Customs" | MTD sandbox; SA100 not offered | SSU2 |
| `VitalTax` | MTD Income Tax quarterly update | B2 "VitalTax summary" (stays) | MTD sandbox | SSU2 |
| `Draft Tax calculation` | Self Assessment tax calculation | D2 "This section an indication and for your information only" | not a filing | SSU2 |

### Self Employed: 9

| Tab | Imitates | Text today (cell) | Submit today | Task |
|---|---|---|---|---|
| `Vat.xlsx` `VATQtr1` to `VATQtr5` | VAT return, nine boxes | E3 "Copy values in boxes to your Vat return"; B25 "...calculated and inserted manually"; B26; B11 "VAT due on purchases from other EU states" | production, all channels | NMK7 (E3, B25), SSU1 (the rest) |
| `Financialaccounts.xlsx` `SE Short` | SA103S | A1 "HM Revenue & Customs" | MTD sandbox; SA100 not offered | SSU2 |
| `Financialaccounts.xlsx` `SE Full` | SA103F | A1 "HM Revenue & Customs" | MTD sandbox; SA100 not offered | SSU2 |
| `Financialaccounts.xlsx` `VitalTax` | MTD Income Tax quarterly update | B2 "VitalTax summary" (stays) | MTD sandbox | SSU2 |
| `Financialaccounts.xlsx` `Income Tax` | Self Assessment tax calculation | D2 "This section an indication and for your information only" | not a filing | SSU2 |

### Company: 11

| Tab | Imitates | Text today (cell) | Submit today | Task |
|---|---|---|---|---|
| `Vatreturns.xlsx` `VATQtr1` to `VATQtr5` | VAT return | as Self Employed; A30 "Quote your VAT registration number..."; A31 "Account Name: HMRC VAT: Account No: 11963155 Sort Code: 08 32 00" | production, all channels | NMK7 (E3, B25), SSU1 (the rest) |
| `Financialaccounts.xlsx` `CT600` | CT600 (Short) (2008) Version 2, paper form | F1 "Print and Copy figures to official HM Revenue & Customs CT600 form"; C4 "HM Revenue & Customs"; X4 to X7; B10 to B15 the paper form's notes; the 2008 box numbers | production, web form and book drop | SSU3 |
| `Financialaccounts.xlsx` `CorporationTax` | CT computation | E2 "Corporation Tax Computation"; no filing line | files with the CT600 | SSU3 |
| `Financialaccounts.xlsx` `PubP&L`, `PubBalSht`, `PubNotes` | accounts for Companies House | no filing line; PubBalSht A41 to A53 the audit exemption statements | production, all channels | SSU3 |
| `Financialaccounts.xlsx` `Report` | annual report, client certificate, directors' report | no filing line | files with the accounts | SSU3 |

### Payroll (`Payslips.xlsx` of Self Employed, Company and Payslip 05): 2

| Tab | Imitates | Text today (cell) | Submit today | Task |
|---|---|---|---|---|
| `Payslips` | payslip | B1, B19, B33, B48, B62, B77 "www.diyaccounting.co.uk" | not a filing | SSU4 |
| `Payment` | PAYE payment record | C2 "Inland Revenue Payment Due"; M2 "Online filing month code" | RTI not offered | SSU4 |

### Filing-related tabs that are not forms

| Tab | What it holds | Text today (cell) | Task |
|---|---|---|---|
| `Business Details` (BST, Taxi, SE hub) | the SA103 header fields | A1 "ENTER YOUR BUSINESS DETAILS - which are then transferred to the Self-employment Tax Return" | SSU2 |
| `OpenAccounts` (Company hub) | the company details | C2 to O8; no filing line | SSU3 |
| `Companysecretary.xlsx`, five registers | directors, members, interests, charges, board minutes | no filing line | SSU3 |
| `Salesinvoice.xlsx` `Business Details` (SE, Company) | the invoice header | D2 to D6 instructions | SSU4 |
| `Payslips.xlsx` `Employee` | the employer's details | H3 "DIY Accounting Payslip Generator"; H5 names "Apr22, May22"; Q3 "www.diyaccounting.co.uk" | SSU4 |
| `Home` (BST, Taxi) | the sheet links | B4 the navigation line | SSU5 |

`Vatinterface`, `Wagesinterface`, `Admin` and the month tabs imitate no form and stay as they are.

## Other vendors' names

Every text cell of the 24 templates and the six manual files was searched for vendor and bank names.

| Name | Where | Reading | Action |
|---|---|---|---|
| VitalTax | BST `Profit & Loss Acc!S1`; tab name `VitalTax` and `B2` in SE `Financialaccounts.xlsx` and Taxi; the SE and Taxi manuals | the integration partner | Stays (operator, 2026-12-20). Not a LIC1 finding |
| Barclays | SE `Vat.xlsx` `VATQtr1` to `VATQtr5` A31, "(Barclays, 1 Churchill Place, London E14 5HP)" | the bank of HMRC's VAT account, in GOV.UK's payment text (BMN11) | Decision 4 |

No other vendor's name is in a template. The tab name `VitalTax` is also a key in code (`app/lib/anchors/se.js:137`, `app/lib/anchors/taxi.js:22`, `app/lib/diya-gl-interchange.js` `TAXI_ONLY_SHEETS`, `app/lib/calculators/se.js`), so a rename would also need a reader change. The operator's decision keeps it.

## The wording changes

### Rules for the new words

- No "copy", "type", "transfer", "insert manually" or "print and copy" for a return's figures.
- Each form tab has one filing line near its title: what the figures are, then the Submit page that files them.
- A return that Submit files in production names Submit only. A return that Submit has in sandbox only names Submit first, then VitalTax (operator, 2026-12-20).
- A return that Submit does not offer names the service that files it today (HMRC's online Self Assessment, the person's payroll software).
- Each look-alike of an HMRC form says "This tab is not an HMRC document." The diya-gl form layouts say the same (`app/data/hmrc/form-layouts/*.json` `microcopy`).
- No status words ("sandbox", "production", "preview") in a workbook.
- Customer words: "your records", never "your books"; "DIYA-GL book" the first time.
- Change no cell that an anchor guard keys on (`app/lib/anchors/*.js`): BST `Business Details!C3` "Your name", SE `Business Details!C16` "Description of business", and the header labels of the data tabs.
- Move no figure cell. Submit's spreadsheets drop, the diya-gl readers, the VitalTax add-in and NMK7's picture frame read these addresses.

### VAT tabs (SSU1, with NMK7)

`Vat.xlsx` and `Vatreturns.xlsx`, tabs `VATQtr1` to `VATQtr5`. Box labels take Submit's labels (`submitVat.html:129-311`), which are HMRC's.

| Cell | Today | New |
|---|---|---|
| B2 | Value Added Tax Return | VAT return: the nine boxes |
| E3 (NMK7) | Copy values in boxes to your Vat return | File this return with DIY Accounting Submit. It reads the nine boxes from this workbook. (proposal for NMK7) |
| B4 | To calculate vat payable 1.Click Cell G5 Vat Period 2.Click down arrow 3.Select Vat quarter end date | Choose the quarter: click G5, then choose the last day of the quarter from the list. |
| B9 | VAT due on sales | Box 1: VAT due in the period on sales and other outputs |
| B11 | VAT due on purchases from other EU states | Box 2: VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states |
| B13 | Total VAT due | Box 3: Total VAT due |
| B15 | VAT reclaimed on purchases | Box 4: VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU) |
| B17 | formula: Net VAT to be RECLAIMED from HMRC | Box 5: Net VAT to pay to HMRC or reclaim (the formula keeps its pay and reclaim branches) |
| B21 | formula: Total value of sales excluding VAT | Box 6: Total value of sales and all other outputs excluding any VAT (the flat rate branch keeps "including VAT") |
| B23 | Total value of purchases excluding VAT | Box 7: Total value of purchases and all other inputs excluding any VAT |
| F34, F36 | box8, box9 | Box 8, Box 9, with HMRC's labels in B34 and B36 |
| B25 (NMK7) | Box 2 is set to zero, any amounts due should be calculated and inserted manually | This workbook sets boxes 2, 8 and 9 to 0. They are for a Northern Ireland business that trades goods with the EU. (proposal for NMK7) |
| B26 | If goods are bought or sold to other EU states boxes 8 & 9 on the return will require completion | A business with Northern Ireland goods trade needs records that hold these figures. See the manual: https://spreadsheets.diyaccounting.co.uk/guides/se.html#se-value-added-tax |
| A30, A31 (Company) | Quote your VAT registration number...; Account Name: HMRC VAT: Account No: ... | The Self Employed text of BMN11, so that both packages say the same |
| new, under A31 | none | This tab is not an HMRC document. HMRC asks for a digital link from your records to the return: do not key these figures into other software. |

Box 2, 8 and 9 labels in `app/data/hmrc/form-layouts/ltd.json` and `se.json` differ from HMRC's ("acquisitions from Northern Ireland from EU member states", "dispatches of goods to Northern Ireland"). SSU1 gives them the labels above, so the workbook, diya-gl.co.uk and Submit print one set of words.

### Income Tax and Self Assessment tabs (SSU2)

| Tab | Cell | Today | New |
|---|---|---|---|
| `SE Short`, `SE Full` | A1 | HM Revenue & Customs | DIY Accounting: the self-employment pages of your tax return |
| `SE Short`, `SE Full` | a free cell of rows 3 to 5 | none | The box numbers are those of HMRC's 2026 SA103S (or SA103F). This tab is not an HMRC document. |
| `SE Short`, `SE Full` | the next free row | none | In Making Tax Digital for Income Tax, your software sends these figures with your final declaration: DIY Accounting Submit or VitalTax. If you are not in it, enter them in HMRC's online Self Assessment return. |
| `VitalTax` (SE, Taxi), BST `Profit & Loss Acc` S2 | a free cell under the header | none | Your figures for each quarter of Making Tax Digital for Income Tax. Software that reads this workbook sends them to HMRC: DIY Accounting Submit or VitalTax. |
| `Income Tax`, `Draft Tax calculation` | D2 | This section an indication and for your information only | An estimate for your information. HMRC works out your tax from your return. |
| `Business Details` | A1 | ENTER YOUR BUSINESS DETAILS - which are then transferred to the Self-employment Tax Return | Your business details. The SE Short tab and your tax return use them. |

The second filing line names HMRC's online return because Submit does not offer the SA100 today and typing into HMRC's own service is how a person outside Making Tax Digital files. `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_SELF_ASSESSMENT.md` changes this line when Submit files the SA100.

### Company tabs (SSU3)

| Tab | Cell | Today | New |
|---|---|---|---|
| `CT600` | F1 | Print and Copy figures to official HM Revenue & Customs CT600 form | Your Company Tax Return figures. File the return with DIY Accounting Submit: https://submit.diyaccounting.co.uk/hmrc-company-tax-return-service-closed.html |
| `CT600` | C4, X4 to X7 | HM Revenue & Customs; Company - Short Tax Return form; CT600 (Short) (2008) Version 2 | DIY Accounting: Company Tax Return; the box numbers are those of HMRC's CT600 (2026) Version 3. This tab is not an HMRC document. |
| `CT600` | B10 to B15 | the paper form's notes on the CT603 notice and the guide | HMRC's own online service closed on 31 March 2026. A company files through commercial software, such as DIY Accounting Submit. |
| `CT600` | each printed box number | the 2008 numbers (box 3, box 16, box 46...) | today's numbers from `app/data/filing/ct600-v3.toml` `sheetCell` (decision 5) |
| `CorporationTax` | a free cell of row 1 | none | The tax computation that goes with your Company Tax Return. DIY Accounting Submit files both. |
| `PubBalSht` | a free row under A60 | none | File these accounts at Companies House with DIY Accounting Submit: https://submit.diyaccounting.co.uk/micro-entity-accounts.html or https://submit.diyaccounting.co.uk/small-company-accounts.html. Submit reads them from the package zip. |
| `PubP&L`, `PubNotes`, `Report` | row 1 | none | Part of the accounts. See the filing line on PubBalSht. |
| `Directors&Secretary`, `RegisterofMembers` | a free row | none | File the yearly confirmation statement with DIY Accounting Submit: https://submit.diyaccounting.co.uk/confirmation-statement.html |

The `ltd-guide.md` CT600 section says "the box numbers printed on it are not today's" and holds the table `ltd-ct600-boxes`. SSU3 changes that paragraph when the tab carries today's numbers; the table stays as the cell index.

### Payroll and invoice tabs (SSU4)

| Tab | Cell | Today | New |
|---|---|---|---|
| `Payment` | C2 | Inland Revenue Payment Due | Pay HMRC by |
| `Payment` | a free cell of row 1 | none | Your payroll software sends HMRC the Full Payment Submission and the Employer Payment Summary. This workbook records what you pay HMRC: https://www.gov.uk/pay-paye-tax |
| `Employee` | H5 | ...the monthly sheets (Apr22, May22, etc…)... | ...the month tabs (Apr, May and the others)... |
| `Employee`, `Payslips` | H3, Q3, B1, B19, B33, B48, B62, B77 | www.diyaccounting.co.uk | https://spreadsheets.diyaccounting.co.uk/guides/payslip.html (BMN15 item 4 names the same change) |
| `Salesinvoice.xlsx` `Business Details` | D8 | none | The VAT on your invoices goes into the Sales workbook. File each VAT return with DIY Accounting Submit. |

## The Business details lines

One line in each product's business details tab, in the row that is free under the title. The cells were checked in the XML: row 2 has no value in BST, Taxi and the SE hub; row 1 has no value on Company `OpenAccounts`.

| Product | Tab and cell | Words |
|---|---|---|
| Basic Sole Trader | `Business Details!A2` (merge A2:W2) | File your Income Tax updates and your tax return from this workbook with DIY Accounting Submit: https://submit.diyaccounting.co.uk. Help: the Help tab. |
| Taxi Driver | `Business Details!A2` (merge A2:W2) | the same words |
| Self Employed | `Financialaccounts.xlsx` `Business Details!A2` (merge A2:W2) | File your VAT returns, Income Tax updates and tax return from this package with DIY Accounting Submit: https://submit.diyaccounting.co.uk. Help: the Help tab. |
| Company | `Financialaccounts.xlsx` `OpenAccounts!C1` | File the VAT returns, the accounts, the Company Tax Return and the confirmation statement from this package with DIY Accounting Submit: https://submit.diyaccounting.co.uk. Help: the Help tab. |
| Payslip 05 | `Payslips.xlsx` `Employee`, the cell under H5 | DIY Accounting Submit does not send payroll to HMRC yet: your payroll software does. Help: the Help tab. |

Each address is a cell hyperlink (the sheet's `<hyperlinks>` part and a relationship), so it adds no formula and no recalculation.

## The Help tab

### What it holds

One tab named `Help`, in the workbook a person opens first: `bst-excel.xlsx`, `taxi-excel.xlsx`, `Financialaccounts.xlsx` of Self Employed and Company, and `Payslips.xlsx` (Payslip 05; the copy in the SE and Company packages gets it too). It takes no entries.

| Block | Rows | Content |
|---|---|---|
| Title | 1 to 3 | "Help: the <product> package"; the tax year or financial year of the package; "This tab takes no entries." |
| The package | about 10 | one row per workbook: file name, what it holds, the tab to open first (from the manual's file table, `se-guide.md:62` and the like) |
| The order of work | about 8 | numbered: business details, the opening position, each month's sales, purchases and bank, each VAT quarter, the year end, the returns |
| The year end | about 4 | the stock count, unpaid invoices, fixed assets, next year's workbook, each with its manual link |
| Filing | one row per return | the return, the tab that holds it, who files it, the Submit page (the tables of the inventory above) |
| More help | 5 | the web manual, the PDF in the zip, the videos, the help page `https://spreadsheets.diyaccounting.co.uk/guides/`, what Submit files today `https://submit.diyaccounting.co.uk/mtd-calendar.html` |

Each manual link uses a committed heading id from `app/templates/<product>/<product>-guide.anchors.toml`, for example `https://spreadsheets.diyaccounting.co.uk/guides/ltd.html#ltd-filing-vat`. `anchorFaults` (`app/lib/manual.js:91`) already fails a build that drops a listed id.

### Where its words come from

- A source file per product, `app/templates/<product>/help-tab.toml`: the rows of each block, with the manual heading id or the Submit page of each link.
- The words of the package, order of work and year end blocks are short forms of the manual's own sections. The manual stays the full text, and the tab links it.
- The filing rows use the words of "The wording changes" above, so the tab and the form tabs agree.

### How it is added

Recommended: the Help tab is part of each template (decision 1), written by a script and kept in step by a test.

1. `app/bin/write-help-tab.js <product>` reads `help-tab.toml` and writes the tab into the template: a new `xl/worksheets/sheetN.xml` (N one above the highest), its `<sheet>` element first in `xl/workbook.xml` with a new `sheetId`, the relationship, the content type, `docProps/app.xml` `TitlesOfParts` and its count, every `localSheetId` of `<definedName>` one higher, `activeTab` and `firstSheet` set to the Help tab, and the hyperlinks part. Text cells are inline strings, so `sharedStrings.xml` does not change.
2. For a hub that other workbooks link, the script appends `Help` to `<sheetNames>` in each sibling's `xl/externalLinks/externalLinkN.xml` that targets the hub. The position goes last, so every existing `sheetId` of `<sheetDataSet>` keeps its meaning (`app/lib/link-caches.js:120`). Siblings: SE `Bank`, `Cash`, `Fixedassets`, `Purchases`, `Vat`; Company `Cashaccount`, `Creditcardaccount`, `Currentaccount`, `Savingaccount`, `Fixedassets`, `Purchases`, `Sales`, `Vatreturns`; and both hubs' links to `Payslips.xlsx`.
3. BST and Taxi: the Help tab goes after `Home`, and `Home` gets a "Help" link in its first block.
4. A test writes the tab from `help-tab.toml` again and compares it with the template's tab, so the source and the template cannot drift.

Because the template carries the tab, `app/bin/generate.js`, `app/lib/product-workbook.js` (the diya-gl writer and the browser) and every year's package get it with no new generation step.

### Why only the hub

`packagePartOf` in `app/lib/diya-gl-interchange.js:250` takes a workbook with exactly the twelve month tabs as a bank or cash book. A Help tab in `Bank.xlsx` or `Currentaccount.xlsx` makes Submit's spreadsheets drop and diya-gl.co.uk refuse that file until a diya-gl release changes the rule and Submit bundles it. The hub, the Payslips workbook and the single-file products have named sheets that the rule keys on, and an extra sheet does not change their match (`sheets.every`).

### What does not change

- No formula reads the Help tab, so the recalculation, the link caches and the reconciliation reports do not change.
- The readers find sheets by name (`buildSheetMap`). The one fixed part path in the generator is `Vatreturns.xlsx` `xl/worksheets/sheet6.xml` (`app/lib/generator.js:2274`). The Help tab is not in that workbook, and its part takes a new number.

## The look

### Submit's form, and the same in a workbook

Submit's form (`css/tokens.css`, `css/forms.css`, the round 1 pages): white paper on a light canvas, dark blue-grey ink, a blue brand for links and the primary action, figures right-aligned in their own face, the box number in a grey left gutter, square cells with a grey rule, notices on a tint of their meaning.

| Element | Submit | Workbook |
|---|---|---|
| Text face | `--font-text` Arial, Arimo | Arial everywhere. LibreOffice maps it to Liberation Sans, which has the same metrics. The templates' Times New Roman goes |
| Figure face | `--font-figures` Atkinson Hyperlegible | Arial (decision 10): Atkinson Hyperlegible is not installed with Excel or LibreOffice, and Excel substitutes a face with no message |
| Sizes | `--step-0` 1rem body, `--step-3` 1.75rem title, `--step--1` captions | 11 pt body, 16 pt bold title, 9 pt caption |
| Ink | `--c-ink` #1B2A41, `--c-ink-muted` #4A5568 | the same RGB in the font colour |
| Title band | brand #2C5AA0 | a band row: fill #2C5AA0, white bold text |
| Box number | `.input-prefix .prefix`: canvas #F6F7F9, bold, a rule on three sides | column F: fill #F6F7F9, bold, centred, thin border #8A94A6 |
| Figure cell | right-aligned, square corners (`--radius-cell` 0), rule #8A94A6 | column G: white fill, thin border #8A94A6, right-aligned, `#,##0.00` |
| Totals (boxes 3 and 5) | bold | bold, a medium top border |
| Information notice | `--c-info-tint` #E8F0FA, `--c-info` #1D4F91 | the filing line: fill #E8F0FA, font #1D4F91 |
| Warning | `--c-warn-tint` #FFF4D6, `--c-warn` #7A4A00 | the boxes 2, 8 and 9 note: fill #FFF4D6, font #7A4A00 |
| Grid | none on the page | `showGridLines="0"` on the form tabs |
| Print | the page | A4 portrait, fit to one page wide, the title row repeats |

Inside Excel and LibreOffice: no rounded corners, no shadows, no web fonts, and no dark scheme that follows the system. A fill with no font colour can become unreadable when the person changes the theme, so every styled cell sets both.

### How it is applied

- `app/lib/form-style.js` adds the fonts, fills, borders and cell formats above to a workbook's `xl/styles.xml` once, and returns their indexes. The `indexes` rule of `app/lib/workbook-integrity.js` proves each index is in range.
- `app/data/form-tabs/<product>.json` names, for each form tab, the title cell, the filing line, the box rows (number, label and figure cells) and the notes. The VAT rows reuse the cells of `app/data/hmrc/form-layouts/*.json` `boxes`, so the workbook, diya-gl.co.uk's views and Submit read one list.
- `app/bin/restyle-form-tab.js <template> <tab>` sets the `s=` of those cells, the column widths, the row heights and the sheet view. It writes text and style only. A test compares every formula and every figure cell's address before and after (`formulasTurnedToValues` and `formulaKeepingProblems`, `app/lib/workbook-integrity.js:283-332`).
- The templates are edited in place and committed, as BMN11 did (`d9f0806d0`). The generator does not change.

### What the screenshot builder needs

`app/bin/build-workbook-screenshots.js` renders one sheet per product for the spreadsheets home page (`WORKBOOK_SHOTS`, :30-36). NMK7 adds `vat-se` and `vat-ltd` with a frame round the box cells.

- A second map, `MANUAL_SHOTS`, that writes the manual pictures (`app/templates/<product>/screenshots/*.png`: `vat-return.png`, `business-details.png`, `se-full.png`, `se-full-tax.png`, `vital-tax.png` and the others). Today they are taken by hand with `renderSheetScreenshot`.
- The examples in `examples/<product>-latest` are written again from the new templates first, so each shot shows the new look with the example's figures.
- The round 1 drawing of `VATQtr1` on Submit's form is SVG drawn to the sheet's layout (round 1 notes, choice 5). It follows the new look when NMK7 builds it.

## Risks

| Risk | Likelihood | Impact | Mitigation | Task |
|---|---|---|---|---|
| A changed label breaks an anchor guard, and every reader refuses the package | Medium | High: Submit's spreadsheets drop stops | Change no anchored cell; the anchor tests run in `npm test` | all |
| A moved figure cell breaks Submit, diya-gl, the VitalTax add-in or NMK7's frame | Low with the rule | High | No cell moves; the formula comparison test | SSU1 to SSU4 |
| A new sheet leaves an external link's `<sheetNames>` short, and Excel repairs the file | Medium | High: a repair dialog on open | The `externalLinkSheets` integrity rule; `../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep` over the generated packages | SSU5, SSU7 |
| The Help tab first shifts `localSheetId`, and a print area or a name points at the wrong tab | Medium | Medium | The script raises each one; the `definedNames` rule; the LibreOffice calc tier | SSU5 |
| A new style index is out of range | Low | High: Excel repairs the file | The `indexes` rule; the sweep | SSU1 |
| A formula string label (B17, B21) loses its cached value, and the package reports change | Medium | Medium | Refresh the cached values (`app/lib/cached-values.js`); the four `generate-*` workflows with skip-commit; the featured scenario RECONCILES | SSU1, SSU7 |
| A customer mid-year keeps a workbook with the old words | Certain | Low: the old workbook still works and Submit still reads it | Text only, no anchored cell; NMK decision 2 puts a line on Submit's VAT form; the next download has the new words | SSU7 |
| diya-gl keeps a cached template, so its written workbooks keep the old words | Certain before DGC1; DGC1 is on main | Medium | DGC1 is on main (spreadsheets PR #259, 2dd01884b; diya-gl 1.2.120) | SSU7 |
| Every package year (2020 on) changes on the next generate run, a large diff | Certain | Low | One generate run for all tasks, with BMN15 when it is ready (BMN15's own note) | SSU7 |
| A status word in a workbook goes stale on a computer for six years | Certain if written | Medium | No status words; link the availability page | all |
| Colours read wrong in another theme | Low | Low | Each styled cell sets its fill and its font colour | SSU1 |
| The pre-push hook runs up to 55 minutes over the binary changes | Certain | Low | SSH keepalives (memory note "Spreadsheets pre-push") | SSU7 |

## Tasks

| Task | What | Repository | Model | Size | After |
|---|---|---|---|---|---|
| SSU1 | The form style, and the VAT tabs' words and look | spreadsheets | Opus | ~8 files and 2 workbooks | with NMK7, one PR |
| SSU2 | Sole trader form tabs: words, look, Business details line | spreadsheets | Sonnet | ~6 files and 3 workbooks | SSU1 |
| SSU3 | Company form tabs: words, look, CT600 box numbers, OpenAccounts line, registers | spreadsheets | Opus | ~6 files and 2 workbooks | SSU1 |
| SSU4 | Payslips and invoice words, look and Business details line | spreadsheets | Sonnet | ~4 files and 4 workbooks | SSU1 |
| SSU5 | The Help tab | spreadsheets | Opus | ~8 files and 19 workbooks | SSU2, SSU3, SSU4 |
| SSU6 | The manuals and the manual pictures | spreadsheets | Sonnet | ~8 files and about 15 pictures | SSU5 |
| SSU7 | Generate once, sweep, prove, release | spreadsheets, submit | Sonnet | the packages, ~3 files | SSU6, DGC1 |

### Order

1. SSU1 with NMK7, in one spreadsheets PR, so the VAT tab is photographed once in its new look.
2. SSU2, SSU3 and SSU4 side by side. Each owns its own workbooks.
3. SSU5. It edits the hubs again and the siblings' link parts, so it waits for SSU2 to SSU4.
4. SSU6, then SSU7.

Each task touches binary files, and two branches cannot merge a workbook. Two tasks never change one workbook at the same time.

### Task entries

- **SSU1. The form style and the VAT tabs.** Do: (1) `app/lib/form-style.js` and `app/bin/restyle-form-tab.js` as in "How it is applied"; (2) `app/data/form-tabs/se.json` and `ltd.json` for `VATQtr1` to `VATQtr5`; (3) the VAT words of "The wording changes", NMK7's E3 and B25 included in the same PR; (4) the box 2, 8 and 9 labels in `app/data/hmrc/form-layouts/ltd.json` and `se.json`; (5) `app/test/template-filing-words.test.js`: no template text cell holds "copy values", "inserted manually", "Print and Copy", "Inland Revenue", or "HM Revenue & Customs" as a title, and each form tab of the inventory holds its filing line. SSU2 to SSU4 add their tabs to the test. **Files:** `app/templates/se/Vat.xlsx`, `app/templates/ltd/Vatreturns.xlsx`, the four new files, the two layouts, `app/test/vat-payment-details.test.js` (the Company A30 and A31). **Proof:** `npm test`; the workbook integrity rules; a LibreOffice render of `VATQtr1` judged by `visual-review` beside the round 1 `vat-from-spreadsheet.html`.
- **SSU2. Sole trader form tabs.** Do: the words of "Income Tax and Self Assessment tabs" and the Business details line; the look on `SE Short`, `SE Full`, `VitalTax`, the BST quarter block (S1:Y49), `Income Tax`, `Draft Tax calculation` and `Business Details`. `VitalTax` and S1 keep their names. **Files:** `app/templates/bst/bst-excel.xlsx`, `app/templates/taxi/taxi-excel.xlsx`, `app/templates/se/Financialaccounts.xlsx`, `app/data/form-tabs/bst.json`, `taxi.json`, `se.json`, the words test. **Proof:** `npm test`, the SE, BST and Taxi form layout tests (`app/test/*-form-layouts.test.js`), `visual-review` of the renders.
- **SSU3. Company form tabs.** Do: the words of "Company tabs"; the CT600 tab's printed box numbers set to those of `app/data/filing/ct600-v3.toml` where a box has a `sheetCell`, and the 2008 numbers removed where it has none; the look on `CT600`, `CorporationTax`, `PubP&L`, `PubBalSht`, `PubNotes`, `Report`, `OpenAccounts` (rows 1 to 8) and the five registers. **Files:** `app/templates/ltd/Financialaccounts.xlsx`, `app/templates/ltd/Companysecretary.xlsx`, `app/data/form-tabs/ltd.json`, `app/templates/ltd/ltd-guide.md` (the CT600 paragraph), the words test. **Proof:** `npm test`, `app/test/ltd-form-layouts.test.js`, a check that each printed box number on the tab equals the `ct600-v3.toml` box of its cell, `visual-review`.
- **SSU4. Payslips and invoices.** Do: the words of "Payroll and invoice tabs" and the Payslip 05 business details line; the look on `Payment` and the `Employee` header block. **Files:** `app/templates/se/Payslips.xlsx`, `app/templates/ltd/Payslips.xlsx`, `app/templates/se/Salesinvoice.xlsx`, `app/templates/ltd/Salesinvoice.xlsx`, the words test. **Proof:** `npm test`; the Payslip 05 cut of `generate-se.yml` carries the change.
- **SSU5. The Help tab.** Do: `app/templates/<product>/help-tab.toml` for bst, taxi, se, ltd and payslip; `app/bin/write-help-tab.js` as in "How it is added"; the tab in the six templates (the two `Payslips.xlsx` count as two); `Help` appended to every sibling link part; the "Help" link on BST and Taxi `Home`; `app/test/help-tab.test.js` (the tab equals what the script writes, every link's heading id is in the anchors file, every link resolves on the built site). This task carries BMN15 item 4 if the operator agrees (decision 7). **Files:** the five TOML files, the script, the test, the six templates, the 13 sibling templates. **Proof:** `npm test`; the `externalLinkSheets` and `definedNames` rules over each package; Submit's spreadsheets drop reads a generated SE and Company package (`submit:web/browser-tests/booksImport.browser.test.js`).
- **SSU6. The manuals and the manual pictures.** Do: (1) the manual text that the new words make wrong: `bst-guide.md` "You copy the SE Short figures to your tax return", `bst-getting-started.md` step 14 "you copy the figures", the VAT box label tables of `se-guide.md` and `ltd-guide.md`; (2) a section "The Help tab" in each manual; (3) `MANUAL_SHOTS` in `app/bin/build-workbook-screenshots.js` and the pictures taken again from rewritten examples. **Files:** the five manuals, the screenshot builder, `examples/*-latest`, `app/templates/*/screenshots/*.png`. **Proof:** the manual build (`app/bin/build-manuals.js`) with its cell and anchor checks; `visual-review` of the new pictures; `ui-ux-pro-max` on the guide pictures of the VAT and Self Assessment journeys.
- **SSU7. Generate once and prove.** Do: generate every package (`node app/bin/generate.js`, all products); run `excel.sh --sweep` over `packages/` and record the result under `../private.diyaccounting.co.uk/engineering/submit/evidence/ssu7/`; dispatch the four `generate-*` workflows with skip-commit on the branch; take the site screenshots again (`build-workbook-screenshots.js`); after the merge, the diya-gl release with the new templates. In submit, take the guide screenshots that show a workbook again (`npm run video:walkthrough`). **Files:** `packages/`, the site images, the evidence record. **Proof:** the sweep reads "clean" for every workbook; the featured scenario of each product RECONCILES; `visual-review` of the site and guide screenshots.

## Overlaps with other plans

| This plan | Other task | Plan | What they share | How |
|---|---|---|---|---|
| SSU1 | NMK7, the picture beside the load button | `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md` | `VATQtr1` to `VATQtr5` E3 and B25; `build-workbook-screenshots.js` | One PR. NMK7 owns E3 and B25 and takes this plan's proposed words; it shoots the tab after SSU1's look |
| SSU1 | NMK2, the person's own spreadsheet | same | none in the templates | none |
| SSU2 | NMK10, the Income Tax summary entry | same | the quarter figures that `VitalTax` and the BST block show | The filing line names Submit; NMK10 makes the route |
| SSU1, SSU2 | DGU14, names and words on diya-gl.co.uk | `PLAN_PRODUCT_DIYA_GL_USABILITY.md` | the labels of `app/data/hmrc/form-layouts/*.json` | SSU1 sets the VAT labels; DGU14 keeps them |
| SSU3 | DGU19, the accounts and CT600 filing button | same | the CT600 tab's box numbers and the filing route | DGU19's button and SSU3's filing line name the same Submit page |
| SSU5, SSU6 | BMN15, the package leads to its manual | `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` | item 4, a Help link on `Home`, `Business Details` and `OpenAccounts`; item 5, generate once | SSU5 carries item 4 (decision 7); SSU7 and BMN15 generate once together |
| SSU6 | BMN13, the manuals at VAT, year end and next year | same | `se-guide.md` and `ltd-guide.md` filing sections | BMN13 writes the sections; SSU6 changes only what the new words make wrong. The one that lands second adapts |
| SSU7 | DGC1, diya-gl's cached template | spreadsheets PR #259 (2dd01884b), on main | the templates that diya-gl writes | DGC1 is on main; SSU7's diya-gl release follows it |
| SSU2 | SA0 to SA10 | `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_SELF_ASSESSMENT.md` | the second filing line of `SE Short` and `SE Full` | When Submit files the SA100, that plan changes the line |
| SSU4 | PR0 to PR9 | `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_MICRO_PAYROLL.md` | the `Payment` and `Employee` lines | When Submit files RTI, that plan changes the lines |

## Decisions for the operator

1. **Where the Help tab goes.** (a) In the workbook opened first: the single-file products, the SE and Company hubs, and `Payslips.xlsx` (recommended). (b) In every workbook: the bank and cash workbooks then fail the bank-book rule of `diya-gl-interchange.js:250` until a diya-gl release and a Submit bundle update land first.
2. **The Help tab's place in the workbook.** (a) First, and the workbook opens on it; after `Home` in BST and Taxi (recommended). (b) Last, with no change to the sheet order.
3. **VitalTax on the Income Tax lines.** (a) Name Submit first, then VitalTax, on the `SE Short`, `SE Full`, `VitalTax` and BST quarter block lines while Submit's Income Tax is not in production (drafted). (b) Submit only.
4. **Barclays in the Self Employed VAT payment text.** (a) Keep GOV.UK's text with the bank's name and address, and give the Company tabs the same text (recommended). (b) Remove the bank's name from both.
5. **The CT600 tab's layout.** (a) Keep the 2008 layout and print today's box numbers beside the cells that have one (recommended: no cell moves). (b) Keep the 2008 numbers and the manual's table. (c) A new layout of the 2026 form, which moves cells and needs the Company readers changed with it.
6. **The HMRC name on the look-alike titles.** (a) A DIY Accounting title and "This tab is not an HMRC document." (drafted). (b) Keep "HM Revenue & Customs" at A1 of `SE Short`, `SE Full` and C4 of `CT600`.
7. **BMN15 item 4.** (a) SSU5 carries it, because the Help tab and its links are the same work (recommended). (b) BMN15 keeps it, and SSU5 links to what BMN15 adds.
8. **SSU1 and NMK7 together.** (a) One PR, so that the VAT tab is restyled and photographed once (recommended). (b) NMK7 first, and SSU1 takes the pictures again.
9. **HMRC's label "Date your books or accounts are made up to"** (BST and Taxi `Business Details!N23` and `SE Short!N28`; SE `Business Details!N25` and `N29`, `SE Short!N28`, `SE Full!N28` and `N32`). (a) Keep HMRC's words, as the label of the form's box. (b) "Date your accounts are made up to", by the customer wording rule.
10. **The figure face.** (a) Arial for figures and text (recommended). (b) Atkinson Hyperlegible for figures, as on Submit, which shows only where the face is installed.
