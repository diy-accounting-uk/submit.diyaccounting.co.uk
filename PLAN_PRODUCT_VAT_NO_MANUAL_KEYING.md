<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: VAT and Income Tax returns with no manual keying

## Operator assertions (verbatim)

> Run a sub-agent to look into the manual keying issue raised in OPAY2 and create a PLAN_*.md doc with the ideas and options. I want fleshed out options and a risk analysis. expand upon and add your own ideas to: a slider to directly edit the form (default editable) next to the HMRC manual keying note. A form asking questions about income and outgoings implying the VAT return and a separate non-editable VAT return. Changing all videos to progress to accessing the activity ther either have a spreadsheets file loaded in or jump to diya-gl and enter all sales and all purchases as just 2 lines and then hit a button to jump into the filing proicess to see the completed form. A simplified transactions entry part of diya-gl that the user jumps into from the submit vat page either empty or populated if the vat form it editable or we embed it as a form before the VAT form. Also for the risk part, what is the scope of the no manual keying: Which submissions? How much enforcment? Have there been examples of enforcement? Are there any othert packages as open as ours?

(operator, 2026-12-19.)

> Please extend PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md to cover Income Tax and give me suggestions that are as close as possible to the current journey. If that's a "- a jump to a VAT quick entry on diya-gl.co.uk." (or similar to other in-scope of no-manual keying) where all 1 page sumarised but business as oposed to VAT categorisation breakdowns and a saved copy in the browser with the a download option (and upsell to pro) and link to those books on return to the VAT form and on the submitted confirmation page (where this diya-gl would also be populated when loaded from a spreadsheet and the spreadsheet data would populate the online book if the vat form is edited). We only have 13 subscribers and some are diy users and I don't want them to quit so I'd like a visual aid (picture of spreadsheet) near the load from spreadsheets button. It should be possible fopr a person with just the raw data for the boxes to sign into diya, obtain the correct bundle, get to the filing activity page, understand that they either load in the diy accounting spreadsheet or click out to create the accounts which exist as a full set of accounts but sparse with only the form data needed to create enough of the partial, set of accounts to file. We need all the related videos and help changed to to cover routes of: from diy accounting spreadsheets, from diya-gl, from a new user with summary data creating a new partially populated set of accounts. And yes agreed OPAY2 needs to depend upon this.

(operator, 2026-12-19.)

> classify PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md in Part 2d — Plans held off the board (for the blocked tasks not part of pulsar).

(operator, 2026-12-21.)

## Status

Opened 2026-12-19. NMK1 to NMK7, NMK9 (Submit's part) and NMK16 are on main (submit PR #980 d1523731f, spreadsheets PR #259 2dd01884b; prod deployment prod-d152373, 2026-12-21). On `NEXT.md`: NMK8 (the videos are public and on prod-8a7d532; its visual-review fails and the old ids remain), NMK17 and NMK18 (on `main` by PR #992, 3d4961756a; on prod since prod-35d13f6; NMK18's diya-gl.co.uk half live by spreadsheets PR #263), NMK19 (both halves live, by PR #989 and spreadsheets PR #263; its browser proof remains), and ONMK1 and ONMK2, the operator's two emails that NMK1's count gave (54 of the 57 customer filings before 2026-12-21 00:09Z were typed; private 76119d6). NMK9 is done (2026-12-21). Held off the board (operator, 2026-12-21): NMK10 to NMK15, NMK20 and NMK7's Income Tax picture, until the operator starts them. Extended to Income Tax 2026-12-19. NMK4 is on prod, so decision 1's condition for OPAY2 is met.

## The problem

HMRC reviews the Initiate payment production request 2026-MYK468. Questionnaire 1 v2.0.0 answers **No** to "Is there any manual keying permitted in boxes 1-9 of the VAT return?". HMRC's blank questionnaire carries this note under the question: "Manual element must be removed before a Production application can be approved." It adds: "The boxes must be populated from the customer's digital record and no manual keying is permitted in the 9 boxes of the VAT return itself." (`../private.diyaccounting.co.uk/hmrc/questionnaires/hmrc_questionnaire_1_software_developer_checklist.md:83`).

For Income Tax, HMRC's letter of 30 September 2026 lists the readiness criteria for production access. One criterion is "digital records only (no manual entry)" (`PLAN_PRODUCT_ITSA_APPROVAL.md:68`). The 2027-28 application round applies it.

The code today:

| Place | Fact |
|---|---|
| `web/public/hmrc/vat/submitVat.html:109-118` | A notice: "The nine figures must come from your digital records…", with a link "HMRC does not permit manual keying" to VAT Notice 700/22 para 3.2.1 (commit a782bfbd63, PR #975) |
| `submitVat.html:121-315` | Boxes 1, 2, 4 and 6 to 9 are text inputs that take typed figures; boxes 3 and 5 are `readonly` and calculated |
| `web/public/widgets/books-import.js:239` | `fillVat` fills the seven input boxes from a DIYA-GL book, a DIY Accounting workbook or a package zip, read in the browser |
| `books-import.js:1384` | `applyVatHandoff` fills the boxes from a `#books=` hand-off (diya-gl.co.uk, the MCP `prepare_vat_return` link) |
| `web/public/hmrc/vat/submitVat.page.js:371-380` | The submission carries the boxes and no record of where they came from |
| `i18n/cy.toml:3082`, `web/public/cy/hmrc/vat/submitVat.html:159-164` | The Welsh notice, "Nid yw CThEF yn caniatáu mewnbynnu â llaw" |
| `web/public/hmrc/itsa/*.html` | Every money field on every Income Tax page is a free text box; none is `readonly` (section "Income Tax submissions in Submit") |
| `web/public/submit.catalogue.toml:559`, `:634`, `:646` | The Income Tax activities are not listed on prod. The Income Tax pages run on ci and the simulator only |

The answer "No" is untrue while a customer can type in the seven boxes. The same gap blocks the Income Tax application in 2027-28.

## What the rule covers

All sources were read on 2026-12-19.

### VAT: the law and the notice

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

### Income Tax: the law and the guidance

| Source (updated) | What it says |
|---|---|
| [The Income Tax (Digital Obligations) Regulations 2026, SI 2026/336](https://www.legislation.gov.uk/uksi/2026/336/made) (made 23 March 2026, in force 1 April 2026), reg 15(2)(a) | Records cover "the financial information required to be included— (i) in each quarterly update for that tax year; (ii) in a return for that tax year" |
| SI 2026/336, reg 15(2)(b) | "details of the items comprised in the financial information … including the amounts of those items and the dates on which they were received or incurred" |
| SI 2026/336, reg 3(2) | A "program" includes "a set of programs where, once data forming part of digital records have been recorded in one program in the set, the amendment of or access to those data, using any of the programs in the set, does not require any further recording of those data by the user". This is the legal base of the digital-links rule for Income Tax. |
| SI 2026/336, reg 17(1) | An error in a record: the person "must use functional compatible software to correct that record and must do so as soon as possible" |
| [Create digital records](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/create-digital-records) (18 November 2026; the old address `.../keep-digital-records` serves this page) | "you will need to record the: amount; date when the income was received or expenses incurred; category" |
| same | "you must not: copy information by writing it out in another cell or in other software; use 'cut and paste' or 'copy and paste' to move records" |
| same | "You do not need to create digital records for all other sources of income reported through Self Assessment" (partnership share, dividends, State Pension, private pensions) |
| same | Below £90,000 turnover: "If you're a sole trader, you only need to record whether a transaction is income or an expense." |
| same | "You can choose to create a digital record of your daily gross takings, instead of individual sales that you make." Jointly let property: "a single digital record for each category of property" for each update period |
| [Send quarterly updates](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates) (18 November 2026) | "your compatible software will add together your digital records … This creates totals … they are summaries, not tax returns" |
| same | "Each quarterly update covers from the start of the current tax year (6 April) to the end of the update period. They are automatically worked out by your software" |
| [Adjust your self-employment and property income](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/adjust-your-self-employment-and-property-income) (18 November 2026) | "You will make most adjustments by updating the annual total for an expense category in your software … you will not need to adjust each individual transaction." |
| same | "You will need to use your software to record your capital allowance claim before you submit your tax return." |
| [Submit your tax return](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/submit-your-tax-return) (18 November 2026) | "Information you'll need to add includes: savings interest; your share of profit from a partnership …; dividends …; payrolled benefits in kind …; any other income or gains that have not been automatically added" |
| same | "If you need to change information related to your digital records before you submit your tax return, you should correct your digital records instead of making a change to your tax return." |
| [Digital record-keeping notice](https://www.gov.uk/government/publications/digital-record-keeping-notice-for-making-tax-digital-for-income-tax/making-tax-digital-for-income-tax-digital-record-keeping-notice) (27 March 2026) | Three groups may keep a subset: "joint property-owners; customers with turnover below the VAT registration threshold; retailers" |
| [Income Tax (MTD) end-to-end service guide](https://developer.service.hmrc.gov.uk/guides/income-tax-mtd-end-to-end-service-guide/) (15 December 2026) | "Customers who choose to use bridging software must digitally link it to their record-keeping software." |
| same, `make-updates-during-tax-year.html` | "The software should convert transactional information into summary totals." Below £90,000 turnover, totals go "using the 'Consolidated Expenses' parameter". |
| same, `make-updates-at-tax-year-end.html` | BSAS: "Before submitting an adjustment to HMRC, software must ensure that the underlying digital records it holds are updated first." |
| same | Non-aligned periods: taxpayers "will need to calculate their taxable profit for the tax year outside MTD"; the result goes in "the basis adjustment data item" |
| same | Losses: software retrieves losses and presents "them to customers who can then choose how they should be dealt with" |

### What follows

1. **Typing records is allowed.** A person who types each sale and each purchase into bookkeeping software keeps records. VAT Example 1 and the Income Tax guide show this.
2. **Typing totals into a return is a manual transfer.** A person who reads a total from their spreadsheet and types it into Submit moves data between two programs by hand. For Income Tax, reg 3(2) of SI 2026/336 makes this the law; for VAT, para 3.2.1 is guidance.
3. **Adjustments and claims are the allowed manual inputs.** VAT para 3.2.1.1 and para 3.4 allow an adjustment calculated outside the software. For Income Tax, year-end adjustments change "the annual total for an expense category in your software", and claims, allowances and income outside MTD need no digital records.
4. **A record is one item.** Reg 15(2)(b) and reg 32A ask for each item with its amount and date. A quarter's total is a summary. Three Income Tax groups may keep fewer records: retailers (daily gross takings), joint property owners (one per category) and businesses under £90,000 (income or expense only, still one record per item).
5. **Submit's forms keep no records.** A typed box has no digital record behind it in Submit. The honest "No" needs boxes that only records fill.

Named unknown: the legal basis of the VAT digital-links rule. The VAT tertiary legislation has no "link" sentence, and para 3.2.1 is guidance text. No tribunal has ruled on the point (section "Enforcement").

### Which submissions the rule covers

| Submission | Digital-links rule | Source |
|---|---|---|
| VAT return, nine boxes | Yes | 700/22 para 3.2.1; HMRC's Questionnaire 1 note |
| Income Tax quarterly update: self-employment, UK property, foreign property, and their amendments | Yes | SI 2026/336 reg 15(2)(a)(i), reg 3(2) |
| Income Tax annual submission: the business figures and the accounting adjustments | Yes: the adjustment goes into the records first | reg 15(2)(a)(ii); developer guide, BSAS |
| Annual allowances, claims and elections (trading income allowance, property income allowance, capital allowance claims, basis adjustment, transition profit) | Typed in the software is allowed; capital allowances are recorded in the software | "Adjust your self-employment and property income"; developer guide |
| Losses and claims, tax liability adjustments (carry-back) | No: claims; HMRC works out the losses | developer guide, losses |
| Other income and reliefs (dividends, savings, employment, pensions, Gift Aid, pension relief, state benefits, Child Benefit charge) | No | "Create digital records"; "Submit your tax return" |
| CIS deductions | No: HMRC adds them | "Submit your tax return" |
| Tax calculation trigger, final declaration | No figures sent | `finalDeclaration.html:153-163` |
| Company Tax Return (CT600) | No rule found. "HMRC do not intend to introduce MTD for CT" | [HMRC transformation roadmap](https://www.gov.uk/government/publications/hmrc-transformation-roadmap/hmrcs-transformation-roadmap), 21 July 2025; the [2026 update](https://www.gov.uk/government/publications/hmrc-transformation-roadmap-progress-update-2026/hmrc-transformation-roadmap-update-2026), 27 July 2026, adds nothing |
| Companies House accounts and other filings | No rule found. From 1 April 2028 "all companies must file their accounts using commercial software"; the rule sets the channel and format only | [Using software to file your company's information](https://www.gov.uk/guidance/using-software-to-file-your-companys-information), 25 September 2026; [update of 23 October 2026](https://www.gov.uk/government/news/companies-house-update-to-accounts-filing-from-april-2028) |

Out of scope, and why: the CT600 and the Companies House filings have no digital-links rule, so their typed fields stay. Both already fill from a DIYA-GL book (`books-import.js:499`, `:794`, `:1014`). Claims, income outside MTD and the final declaration stay typed because gov.uk says they need no digital records.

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

A customer who types totals into Submit files through functional compatible software, so the reg 25A penalty is the wrong fit. The s 69 daily penalty for a missing digital link is the one that applies. Named unknown: the Income Tax penalty for a missing digital link; this plan did not read it.

### Requirements on the vendor

| Source | What it says |
|---|---|
| HMRC's Questionnaire 1, the manual-keying note | "Manual element must be removed before a Production application can be approved." |
| [VAT (MTD) end-to-end service guide](https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/), version 8.0, 23 June 2026 | Minimum functionality is the fraud prevention headers, retrieve obligations and submit a return. HMRC asks you to "complete 2 questionnaires". No sentence has the word "manual". |
| HMRC's letter of 30 September 2026 on Income Tax production access | "Ready" includes "digital records only (no manual entry)" (`PLAN_PRODUCT_ITSA_APPROVAL.md:68`) |
| Income Tax end-to-end service guide, `how-to-integrate.html` | Software must "create and maintain all digital records (or digitally link to a product that can do so)" |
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

## Income Tax submissions in Submit

Every money field is a text box with `inputmode="decimal"` (`web/public/lib/money-input.js`), and none is `readonly`. Pages are under `web/public/hmrc/itsa/`, Lambdas under `app/functions/hmrc/`. "Fills" means the "Fill from your records" card of `books-import.js` fills the page today.

| Submission | Page; Lambda | Typed figures today (file:line) | Fills today | Rule |
|---|---|---|---|---|
| Self-employment period (cumulative from 2025-26) | `selfEmploymentPeriod.html`; `hmrcItsaSelfEmploymentPeriodPost.js:713` | turnover :130, otherIncome :149, taxTakenOffTradingIncome :171; expenses from `lib/self-employment-expenses.js:24-60`, each with a `Disallowable` twin (:67-72); consolidatedExpenses :219 | Yes, `fillItsaQuarterly` (`books-import.js:312`); taxTakenOffTradingIncome is never filled | Yes |
| Self-employment amend | `selfEmploymentPeriodAmend.html`; `…PeriodPut.js:675` | turnover :119, otherIncome :136, taxTakenOffTradingIncome :157, costOfGoods :174, otherExpenses :190 | No | Yes |
| UK property period | `ukPropertyPeriod.html`; `hmrcItsaUkPropertyPeriodPost.js:785` | income `lib/uk-property-period-fields.js:22-43`, expenses :45-84, consolidated :86, carried-forward residential finance cost :91 | Yes, `fillUkPropertyPeriod` (`books-import.js:380`); rent-a-room and carried-forward fields are not filled | Yes |
| UK property amend | `ukPropertyPeriodAmend.html`; `…PeriodPut.js:691` | the same fields | No | Yes |
| Foreign property period and amend | `foreignPropertyPeriod.html`, `…Amend.html`; `hmrcItsaForeignPropertyPeriodPost.js:745`, `…Put.js:640` | per country or property, `lib/foreign-property-fields.js:28-106` | No; diya-gl has no foreign property derivation | Yes |
| Self-employment annual | `annualSubmission.html`; `hmrcItsaSelfEmploymentAnnualPut.js:701` | adjustments :120-248, allowance choice :264-286, capital allowances :306-425, SBA :437, class 4 exemption :444 | Yes, `fillItsaAnnual` (`books-import.js:490`) | Business figures and adjustments yes; claims typed |
| UK property annual | `ukPropertyAnnualSubmission.html`; `hmrcItsaUkPropertyAnnualPut.js:725` | adjustments :122-157, propertyIncomeAllowance :209, allowances :229-297, SBA :309 | Yes, `fillUkPropertyAnnual` (`books-import.js:424`) | as above |
| Foreign property annual | `foreignPropertyAnnualSubmission.html`; `…AnnualPut.js:678` | per entry, page.js:26-64 | No | as above |
| BSAS adjustment: self-employment, UK property, foreign property | `adjustments.html`, `ukPropertyAdjustments.html`, `foreignPropertyAdjustments.html`; `hmrcItsaBsas*AdjustPost.js` | adjustTurnover :133, adjustCostOfGoods :149; adjustTotalRentsReceived :136, adjustRepairsAndMaintenance :152; foreign per entry :20-59 | No | Yes: records first |
| Losses and claims | `lossesAndClaims.html`; `hmrcItsaLossesAndClaimsPut.js:680` | broughtForwardLosses :134 to terminalLosses :240 | No | No: claims |
| Tax liability adjustments | `taxLiabilityAdjustments.html`; `…AdjustmentsPut.js:624` | incomeTax :146, class4 :162, capitalGainsTax :178 | No | No: claims |
| CIS deductions | `cisDeductions.html`; `hmrcItsaCisDeductionsPost.js:69` | monthly rows, page.js:76-94 | Yes, `fillItsaCis` (`books-import.js:480`) | No |
| Other income | `income.html`; Dividends, Savings, Employment, Pensions Lambdas | :115 to :309 and page.js rows | No | No |
| Reliefs and benefits | `reliefs.html`; `app/lib/hmrcItsaReliefsApi.js:59-64` | :114 to :420 | No | No |
| Tax calculation, final declaration | `taxCalculation.html`, `finalDeclaration.html`; `hmrcItsaCalculationTriggerPost.js:476`, `hmrcItsaFinalDeclarationPost.js:583` | none; the declaration tick :153 | n/a | No figures |

Other facts:

- Only the `itsa-quarterly` and `itsa-annual` kinds take a `#books=` hand-off (`books-import.js:1330-1331`). UK property has a file fill and no hand-off kind.
- diya-gl.co.uk hands Income Tax figures to Submit only from the Self Employed product (`products/se.js:1800`). The Basic Sole Trader and Taxi Driver products have the derivations (`app/lib/derivations/itsa.js:39`) and no hand-off.
- No diya-gl.co.uk product holds property accounts. `deriveUkPropertyPeriod` (`uk-property.js:150`) reads accounts tagged `diya-gl:ukPropertyField` (:21-51); only the test landlord book carries them (`app/test/derivations-uk-property.test.js:35-62`).
- The simulator carries 26 `itsa-*` scenario files (`app/http-simulator/scenarios/`); 14 Income Tax suites run on the simulator lane (`.github/behaviour-simulator-suites.json:124-191`).
- The ITSA questionnaire pass says "the book import fills the annual form without keying" (`../private.diyaccounting.co.uk/hmrc/itsa/hmrc_questionnaire_itsa_pass_diy_accounting_limited_v1.md:22`). The card also fills the self-employment period, both UK property forms and CIS.

## The recommended design: the journey closest to today's

The VAT form and the Income Tax period and annual forms keep their layout. The figure boxes become read-only and fill from records. Three routes fill them:

1. **A DIY Accounting spreadsheet**, loaded on the form as today. A picture beside the load button shows the workbook.
2. **A DIYA-GL book** on diya-gl.co.uk, handed off as today, with a link back to the same book.
3. **A one-page summary entry** on diya-gl.co.uk. The person enters the period's figures by business category. The page makes a sparse DIYA-GL book and hands its figures to the form.

Each route leaves a DIYA-GL book in the browser. To change a figure, the person changes the book on diya-gl.co.uk and files again, never the form box.

### What the person sees on Submit's VAT form

1. **The top of the form** (`submitVat.html:109-118`). The notice stays: "The nine figures come from your records. HMRC does not let you type them into the return." The link to 700/22 stays.
2. **Two cards side by side, under the notice.** Narrow screens show them one above the other.
   - **"Load your DIY Accounting spreadsheet".** The drop zone and a "Choose your file" button, as today. The picture of the workbook sits to the left of the button (section "The picture beside the load button"). One line under it: "The Self Employed or Company package zip, or the workbooks from its folder."
   - **"No spreadsheet? Enter this quarter's figures on diya-gl.co.uk".** One button, "Enter your figures". It opens the summary entry with the period of the chosen obligation. A second line: "Already keep a DIYA-GL book? Open it on diya-gl.co.uk."
3. **The nine boxes**, read-only. Before a fill each shows "Fills from your records". After a fill they show the figures and one source line: "From your DIYA-GL book 'Kestrel Cafe', 1 April to 30 June 2026." Boxes 3 and 5 stay calculated.
4. **Under the source line, two links.** "Change a figure: open this DIYA-GL book on diya-gl.co.uk" and "Download the DIYA-GL book".
5. **The declaration and "Submit"**, as today.
6. **The confirmation** (`submitVat.html:392-437`, `receiptDisplay`). Under the form bundle number: "Your records for this return" with "Open the DIYA-GL book on diya-gl.co.uk" and "Download the DIYA-GL book". The receipts page (`web/public/hmrc/receipt/receipts.page.js`) shows the same pair for each VAT receipt that has a book (NMK1 keeps the book id).

The own-spreadsheet reader (NMK2, option G) sits as a third link in the first card: "Your own spreadsheet? Choose the cell that holds box 1."

### Route 1: from a DIY Accounting spreadsheet

`books-import.js` reads no VAT cells. It converts any workbook, package zip, DIYA-GL zip or JSON to a DIYA-GL book with `bundle.readBookSource` (`books-import.js:1656`, `diya-gl-interchange.js:580`). Then it derives the boxes with `deriveVatReturn` (`books-import.js:255`). The converted book lives in memory only (`books-import.js:1676`).

The change:

1. Submit keeps the converted book in its own IndexedDB, keyed by the book id (a new `web/public/lib/book-store.js`). The card says "Saved on this device as a DIYA-GL book".
2. "Change a figure" opens the book on diya-gl.co.uk through a `#book=` address. `web/public/lib/diya-gl-link.js:55-59` builds one today for `ltd.html` only; it gets the product's page (`se.html`, `bst.html`, `taxi.html`).
3. diya-gl.co.uk saves a book that arrives by `#book=` as its own record, matched by book id. Today a deep-link load does not save (`shell.js:1743-1753`, `:1779-1789`).
4. On diya-gl.co.uk the person changes the line and presses "File with DIY Accounting Submit". The form fills again from the changed book.
5. diya-gl.co.uk offers "Download as a spreadsheet package" (`shell.js:4060-4064`, `save.js:9-10`), so the person can replace the workbooks they keep. The existing `workbookDifference` notice (`shell.js:4364-4370`) names a book that differs from its workbook.

### Route 2: from a DIYA-GL book on diya-gl.co.uk

The hand-off carries derived figures in `#books=` (`public/submit-handoff.js:7-19`, `:140-160`), capped at 32,768 characters (:27). It carries no book and no book id, and no Submit page links back (`../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md:233`).

The change:

1. The hand-off adds `bookId` and `product`. It also adds the book in the `#book=` form (deflate, base64url) when the whole fragment stays under the cap. A sparse book fits.
2. Submit stores the arriving book in `book-store.js`, as in route 1.
3. The links back use the stored copy. With no stored copy (a new device, or a full book over the cap), the link opens `<product>.html?open=<bookId>`. diya-gl.co.uk then opens the saved book of that id on the device, or the account copy for Resident Pro. Otherwise it says "This DIYA-GL book is not saved on this device. Open your downloaded copy."

### Route 3: the one-page summary entry on diya-gl.co.uk

A new view on the product pages, opened as `se.html?summary=vat&from=2026-04-01&to=2026-06-30` (and `ltd.html` for a company). For Income Tax: `summary=itsa-quarterly` with the tax year and the period end; `summary=uk-property` for a landlord.

**Screen 1: the business.** Only for a new DIYA-GL book. Fields: the business name; the kind of business (sole trader or company, with the Basic Sole Trader and Taxi Driver products for Income Tax); the year end (default 5 April for a sole trader); VAT registered (set to yes when Submit's VAT form opened the page). `renderNewBookForm` (`shell.js:1197-1213`) and `buildNewBook` (`app/lib/diya-gl-new-book.js:171`) do this today. When the device holds a book for the same business, the page offers "Add to 'Kestrel Cafe'" first.

**Screen 2: the figures, one page.** The period dates at the top, from Submit. One row per business category, each with an amount and, for VAT, a VAT rate. The person can enter the amount with or without VAT ("I have the figures without VAT"). Each row has "Add lines" to split the total into invoices; the row then shows the sum of its lines. A panel on the right (below on a narrow screen) shows the return as it is worked out, box by box, or the Income Tax period figures. Under the rows: "HMRC asks for a record of each sale and each purchase. Add a line for each invoice when you have them."

**Screen 3: saved.** "Saved on this device" in the header (DGU13 shows this on every view). Three actions: "File with DIY Accounting Submit" (the hand-off of route 2), "Download your DIYA-GL book (.zip)" and "Download as a spreadsheet package (.zip)" (`shell.js:4060-4064`). Below them a box: "Keep this DIYA-GL book in your account with Resident Pro, £39.99 a year." The price comes from the generated config (DGU16). Today it is typed text at `public/cloud.js:623`.

Each row writes one line to the book, dated the period's last day, or one line per "Add lines" entry with its own date. Each line carries `diya-gl:summary: true` when it is a total (a new line field in `diya-gl-lines-v4.schema.json`).

**VAT rows** (Self Employed product; the Company product uses its own accounts, `scenario-extractor.js:16-51`):

| Row on the page | Account | Rates offered | Boxes |
|---|---|---|---|
| Sales | 4000 Sales A | 20%, 5%, 0%, exempt, outside the scope | 20% and 5%: VAT to box 1, net to box 6. Others: gross to box 6 |
| Other business income | 4003 Other Income | as sales | as sales |
| Materials and stock | 5000 Purchases | 20%, 5%, 0%, exempt, no VAT | 20% and 5%: VAT to box 4, net to box 7. 0% and exempt: gross to box 7. No VAT: left out |
| Subcontractors | 5001 Sub contractors | as purchases; reverse charge | Reverse charge: box 1 and box 4 VAT, box 7 gross |
| Premises, repairs, admin | 5201, 5400, 5501 | as purchases | as purchases |
| Motor, travel, advertising, professional fees, other | 5601, 5600, 5500, 5800, 5801 | as purchases | as purchases |
| Wages | 5101 Wages and Salaries | no VAT | left out |
| Equipment | 5900 Fixed asset purchases | as purchases | as purchases |

The mapping is `boxesOfLine` (`app/lib/derivations/vat-return.js:205-230`) with `splitVat` (`app/lib/tax/vat.js:45-49`). `deriveVatReturn` sets boxes 2, 8 and 9 to 0 (`vat-return.js:420-433`), so the page has no Northern Ireland goods rows. The flat-rate path is at `vat-return.js:397`.

**Income Tax self-employment rows** (Self Employed product; `se-derivations.js:182-201`, `:362-401`; Basic Sole Trader and Taxi Driver accounts are in `app/data/hmrc/sa103-single-file-mapping.json`):

| Row on the page | Account | HMRC field |
|---|---|---|
| Sales | 4000 Sales A | turnover |
| Other business income | a bank line coded K on 1200 | other (`se-derivations.js:268-276`) |
| Materials and stock | 5000 Purchases | costOfGoods |
| Subcontractors | 5001 | paymentsToSubcontractors |
| Wages | 5101 | wagesAndStaffCosts |
| Premises | 5201 | premisesRunningCosts |
| Repairs | 5400 | maintenanceCosts |
| Admin | 5501 | adminCosts |
| Motor and travel | 5601, 5600 | carVanTravelExpenses |
| Advertising and entertainment | 5500 | advertisingCosts (entertainment is folded in, `se-derivations.js:209-211`) |
| Professional fees | 5800 | professionalFees |
| Bad debts | 4005 | irrecoverableDebts |
| Bank interest and charges | bank lines coded J and B | interestOnBankOtherLoans, financeCharges |
| Other expenses | 5801 | otherExpenses |

Below £90,000 turnover the page offers two rows only, "Income" and "Expenses", and the update goes as consolidated expenses. The update is cumulative from 6 April, so the page shows a column per quarter so far. A quarter that the book already holds shows its lines; an empty earlier quarter asks for its figures too.

**UK property rows** (the accounts of the test landlord book, tagged with `diya-gl:ukPropertyField`, `uk-property.js:21-51`):

| Row on the page | Account | HMRC field |
|---|---|---|
| Rent | 4000 | periodAmount |
| Lease premiums, reverse premiums, other income | 4001, 4002, 4003 | premiumsOfLeaseGrant, reversePremiums, otherIncome |
| Premises running costs | 5200 | premisesRunningCosts |
| Repairs | 5400 | repairsAndMaintenance |
| Finance costs, residential finance costs | 5803, 5804 | financialCosts, residentialFinancialCost |
| Professional fees, services, other | 5800, 5001, 5002 | professionalFees, costOfServices, other |
| Replacing domestic items (annual) | 5401 | costOfReplacingDomesticItems |

### The sparse DIYA-GL book

A sparse DIYA-GL book is a full DIYA-GL book of the product. It holds only the lines that one filing needs. It has the chart, the year end and the VAT setting of a normal book, so a person can add the rest of the year later.

| Filing | Product | Lines it holds | It does not hold |
|---|---|---|---|
| VAT return | Self Employed or Company, VAT registered | one sales line per rate used, one purchase line per cost row, dated the period end | bank lines, opening balances, the fixed asset schedule |
| Income Tax quarterly update | Self Employed, Basic Sole Trader or Taxi Driver | one line per row per quarter from 6 April (two rows below £90,000) | the same |
| UK property update | Self Employed or Basic Sole Trader with tagged property accounts (decision 5) | one line per property row per quarter | the same |
| Income Tax annual | the same book | the quarters' lines, equipment lines for capital allowances, a journal per year-end adjustment (DGU22) | claims, which stay typed on the form |

The checks of `app/lib/book-checks.js` on a sparse book:

| Check | Result | What the page says |
|---|---|---|
| `book-dates-in-period`, `book-accounts-in-chart`, `book-amounts-whole-pence`, `book-negative-amount` | pass | nothing |
| `book-missing-document-reference` (:465) | warning for each sale line with no invoice number | "Your sales lines have no invoice numbers. Add the numbers, such as 101 to 140, so the lines match your invoices." |
| `book-empty-month` (:522) | warning when two quarters leave months with no line | "No lines in July and August. That is expected for a book of quarter totals." |
| `book-summary-lines` (new) | warning when a line carries `diya-gl:summary` | "These lines are totals, not single sales and purchases. HMRC asks for a record of each one. Add the invoices as lines when you can." |
| The bank and fixed asset checks (`book-checks/se.js:325-512`) | no result: the book has no bank lines | nothing |

At the top of the book's own views a band says: "This DIYA-GL book holds only the figures for your returns. Add your bank lines and opening balances before you use it for your year's accounts."

### The links back

| Place | Link | Mechanism |
|---|---|---|
| The VAT or Income Tax form, after a fill | "Change a figure: open this DIYA-GL book on diya-gl.co.uk" | `#book=` from Submit's stored copy; else `?open=<bookId>` |
| The same | "Download the DIYA-GL book" | the stored copy as a DIYA-GL zip |
| The confirmation (`submitVat.html:392-437`; the Income Tax pages' result panels) | "Open the DIYA-GL book on diya-gl.co.uk", "Download the DIYA-GL book" | as above |
| The receipts page | the same pair per receipt | the book id in the provenance (NMK1); `?open=<bookId>` when the device no longer has the copy |

### The picture beside the load button

The spreadsheets repository's `app/bin/build-workbook-screenshots.js` renders workbook tabs (`WORKBOOK_SHOTS`, :30-36) with LibreOffice, `pdftoppm` and ImageMagick, at most 980 pixels wide. Today it shoots the profit and loss tab of each product. Its five images were deleted in commit 9cc2f7095; none remain.

| Form | Image source | Alt text (English) | Alt text (Welsh, in `i18n/cy.toml`) |
|---|---|---|---|
| VAT, sole trader | a new shot: `Vat.xlsx`, tab `VATQtr1`, of `examples/se-latest` | "The VATQtr1 tab of Vat.xlsx in the DIY Accounting Self Employed package. The nine VAT return boxes are marked." | "Tab VATQtr1 yn Vat.xlsx ym mhecyn Hunangyflogedig DIY Accounting. Mae naw blwch y Ffurflen TAW wedi'u marcio." |
| VAT, company | a new shot: `Vatreturns.xlsx`, tab `VATQtr1`, of `examples/ltd-latest` | "The VATQtr1 tab of Vatreturns.xlsx in the DIY Accounting Company package. The nine VAT return boxes are marked." | "Tab VATQtr1 yn Vatreturns.xlsx ym mhecyn Cwmni DIY Accounting. Mae naw blwch y Ffurflen TAW wedi'u marcio." |
| Income Tax period and annual | the existing shots: `Financialaccounts.xlsx` "Profit & Loss Account" (se), `GB_Accounts_Basic_Sole_Trader.xlsx` and `GB_Accounts_Taxi_Driver.xlsx` "Profit & Loss Acc" | "The Profit and Loss tab of your DIY Accounting workbook. Submit reads the quarter's figures from the whole workbook." | "Tab Elw a Cholled eich llyfr gwaith DIY Accounting. Mae Submit yn darllen ffigurau'r chwarter o'r llyfr gwaith cyfan." |

- The builder writes the files to Submit's `web/public/images/spreadsheets/` as WebP, 480 pixels wide, with a 980-pixel version for `srcset`.
- A tab switch of two buttons, "Self Employed" and "Company", sits above the VAT picture. The picture opens full size on press.
- A short caption under the picture names the file: "Drop the package zip, or Vat.xlsx with the other workbooks from the same folder." A lone `Vat.xlsx` is refused today (`diya-gl-interchange.js:236`), and the caption says so.
- Named unknown: the cells of `VATQtr1` that hold boxes 1 to 9. NMK7 reads them from the workbook and draws a frame round them.

### A new user with only the box figures

The steps that the person takes, and what each screen tells them:

1. Open https://submit.diyaccounting.co.uk and press "Sign in". Choose "Continue with Google" or "Continue with Microsoft".
2. On the home page, press the "Submit VAT (HMRC)" tile. With no bundle it goes to the bundles page, "Requires: Guest or Resident" (`index.page.js:376-387`).
3. Take the free "Day pass" (one day, three filings, `submit.catalogue.toml:46-77`) or "Resident VAT" (£9.99 a year or £0.99 a month, :148-177).
4. Press the tile again. The VAT form opens. Enter the VAT registration number and choose the quarter.
5. Read the notice and the two cards. The person has no spreadsheet, so they press "Enter your figures".
6. On diya-gl.co.uk, enter the business name and the year end. Enter the quarter's sales and the costs by category, each with its VAT rate. The panel shows the nine boxes; the person compares them with their own figures.
7. Press "File with DIY Accounting Submit". The VAT form shows the boxes, read-only, with the source line.
8. Tick the declaration, press "Submit", and grant HMRC access. The confirmation shows the form bundle number and the links to the DIYA-GL book.

For Income Tax the steps are the same with the "Self Assessment (HMRC, sandbox)" tile on ci, the dashboard (`hmrc/itsa/dashboard.html:133`) and Resident SE (£9.99 a year). The day pass reaches the quarterly update only (`submit.catalogue.toml:552-554`). The Income Tax tile and Resident SE are not on prod today (UH3 of `PLAN_PRODUCT_ITSA_APPROVAL.md`).

The page says this in the words of the two cards. The summary page's top line says: "Enter this quarter's totals. Each total becomes a line in a DIYA-GL book: one business's sales, purchases and bank lines. The book is saved on this device."

### The Income Tax pages after the change

| Page | Read-only, from records | Typed, labelled "A claim" or "Not from your records" |
|---|---|---|
| Self-employment period and amend | turnover, other income, every expense and its disallowable part, consolidated expenses | taxTakenOffTradingIncome, until the book holds it (named unknown) |
| UK property period and amend | every income and expense field | residentialFinancialCostsCarriedForward (last year's figure); rent-a-room fields until the library derives them |
| Foreign property period, amend, annual, adjustments | every figure, after NMK13 | until NMK13 lands, the pages keep typing on ci only |
| Self-employment annual | capital allowances from the equipment lines; goods for own use and accounting adjustments from journal lines | the allowance choice and the trading income allowance, the basis adjustment, transition profit, SBA claims, the class 4 exemption |
| UK property annual | costs of replacing domestic items, allowances from equipment lines, private use from a journal | property income allowance, elections (non-resident landlord, jointly let rent-a-room), SBA claims |
| BSAS adjustments | each adjustment from a journal line dated in the year (DGU22's journal form) | none |
| Losses and claims, tax liability adjustments, CIS, other income, reliefs | none | as today; amounts that HMRC works out show beside the field |

An amend works as for VAT: the person changes the book and sends the cumulative update again. gov.uk says to correct the records, not the return ("Submit your tax return").

## Videos and help

Three routes replace typing: (1) from a DIY Accounting spreadsheet; (2) from a DIYA-GL book on diya-gl.co.uk; (3) a new user with summary figures who makes a sparse DIYA-GL book. A script that lists no `environments` records on prod from `main` (`scripts/video-capture-environment.mjs:21-29`). diya-gl.co.uk scenes record against the live https://diya-gl.co.uk (`videos/accounting-diya-gl-profit.json:15-17`). The hand-off target can move to a test origin with `DIYA_GL_SUBMIT_TEST_ORIGIN` (`public/cloud-config.js:27`).

### Videos that type figures (13)

| Script | Lane | Typed fields | New route |
|---|---|---|---|
| `submit-return` | prod (no list) | 7 boxes | 3 |
| `short-submit-return` | prod (no list) | 7 boxes | 3 |
| `vat-hmrc-assist` | simulator | 7 boxes | 2 |
| `itsa-quarterly-update` | simulator | 2 | 3 |
| `itsa-self-employment-amend` | simulator | 6 | 2 (change the book, send again) |
| `itsa-uk-property-year` | ci | 7 | 3 (property rows) |
| `itsa-year` | ci | 8 | 2; the loss claim stays typed |
| `itsa-year-part` | ci | 7 | 2 |
| `itsa-annual-from-book` | ci | 3 | 2 for the quarter too; the allowance stays typed |
| `itsa-loss-claims` | ci | 2 | 2 for the period; claims stay typed |
| `itsa-carry-back-adjustments` | ci | 4 | 2 for the period; the carry-back stays typed |
| `itsa-foreign-property-losses` | ci | 1 | 2, after NMK13 |
| `itsa-foreign-property-year` | ci | 4 | 3, after NMK13 |

`itsa-year-from-excel-self-employed` (simulator) clears three example figures on the annual form (`:991-1005`); the read-only form removes those steps. It keeps route 1.

### Videos that fill from records (8): re-record for the new form

The read-only boxes, the picture and the links back change what these show.

| Script | Lane | Route |
|---|---|---|
| `vat-from-excel-company`, `vat-from-excel-self-employed` | simulator | 1, with the picture and "Open as a DIYA-GL book" |
| `itsa-quarterly-from-excel-sole-trader`, `itsa-quarterly-from-excel-taxi`, `itsa-year-from-excel-self-employed` | simulator | 1 |
| `itsa-quarterly-from-books` | simulator | 2 |
| `vat-from-books`, `assistant-vat-handoff` | ci | 2, with the link back |

### Guide, FAQs and help pages

| Item | Where | Change |
|---|---|---|
| Guide journeys (11) | `web/public/lib/guide-journeys.js:20-44`; steps from each video's `walkthrough` in `web/public/videos/publish.json` (`guide.page.js:127-142`) | They follow their videos through `npm run video:walkthrough`. Only `submit-return` is in the committed `guide.html` (:219-373); the other ten render on ci |
| FAQ `first-time-mtd` | `web/public/faqs.toml:106-115` | "Enter … your figures on the VAT form" becomes the two routes |
| FAQ `flat-rate-scheme` | `faqs.toml:184-192` | "Enter these figures" becomes the rows of the summary entry for a flat-rate business |
| FAQ `multiple-businesses` | `faqs.toml:338-346` | "Submit your figures" becomes "Load each business's records" |
| `about.html` | :106 | "Enter your final figures here to file" becomes the two routes (no Welsh copy exists) |
| `privacy.html`, `cy/privacy.html` | :131, :144 | "The figures you enter" becomes "The figures from your records" |
| `help.html`, `cy/help.html` | generated from the FAQs; Welsh in `i18n/cy.toml:22148-22684` | rebuild |
| `mtd-calendar.html`, `cy/mtd-calendar.html` | :252-310; `cy` :528-707; `i18n/cy.toml:1893`, `:1921`, `:31023` | the video links follow the new videos; the "Web form" cell says the form fills from records |
| Other sources | `widgets/video-pages.js:35` (`FEATURED_IDS`), `web/marketing/marketing.json:1291-1481`, the form hints (`annualSubmission.html:114`, `ukPropertyAnnualSubmission.html:116`, `submitVat.html:111-117`, "Enter an amount" at :130) | follow the new videos and the read-only fields |

**Counts:** 13 videos that type (3 VAT, 10 Income Tax), 8 videos from records to re-record, 11 guide journeys, 3 FAQs, 7 help pages, and 3 other sources: 45 items. Of the 21 recordings, 9 run on the simulator lane: `vat-hmrc-assist`, `itsa-quarterly-update`, `itsa-self-employment-amend` and the six simulator scripts of the from-records table. 12 need ci or prod: `submit-return` and `short-submit-return` on prod; `vat-from-books`, `assistant-vat-handoff` and eight Income Tax scripts on ci.

## The earlier options

The recommended design takes parts of these. Line numbers are at submit `c7a4c07c28` and spreadsheets `main` on 2026-12-19.

| Option | What | Its place now |
|---|---|---|
| A. A switch that makes the boxes editable (operator's idea) | "Type the figures", on by default | Not used: a switch that permits typing is manual keying, so Questionnaire 1 must say Yes. Variant A2 (synthetic mode only) is decision 3 |
| B. Questions about income and outgoings, and a read-only return (operator's idea) | Questions that imply the return | The read-only half is NMK4. Questions that take totals by VAT box stay manual keying; questions by business category are route 3 |
| C. Videos that fill from records (operator's idea) | Every video with records loaded | NMK8 and NMK14, on the three routes |
| D. A simple entry of sales and purchases (operator's idea) | D1 a jump to diya-gl.co.uk; D2 embedded in Submit | D1 is route 3 (operator, 2026-12-19). D2 is not built |
| E. Read-only boxes that only records fill | The boxes take no typed figure | NMK4 for VAT, NMK11 for Income Tax |
| F. Adjustments | F1 in the records; F2 a line on the form | F1: a journal line in the DIYA-GL book. A change is always made in the book |
| G. The person's own spreadsheet | Choose the sheet and the box 1 cell; a nine-box CSV | NMK2 |
| H. Where each box came from | Method, file name, SHA-256, diya-gl version, period, book id on the record and receipt | NMK1 |
| I. A signed hand-off from saved DIYA-GL books | The hosted MCP signs what it derives | Later; optional for the "No" answer |

Facts from the earlier options that still hold:

- **Two lines for a quarter are a summary.** Reg 32A and reg 15(2)(b) ask for each item. Route 3 takes totals because the operator asked for them, marks each total line, and asks for the invoices (decision 4).
- **HMRC's VAT API takes the nine boxes, the period key and `finalised`.** The fraud prevention headers have no header for the figures' source, so the provenance stays in Submit's record and receipt.
- **GA4's `submit_vat_return` event** (`submitVat.page.js:754-767`) gets a `fill_source` parameter.

## Risks

| Risk | Likelihood | Impact | What reduces it | Removed by |
|---|---|---|---|---|
| HMRC refuses or delays Initiate payment | High while typing stays | High: OPAY1 and PAY7 wait | NMK4 is on prod, so OPAY2's condition (decision 1) is met | NMK4 |
| HMRC judges the "No" untrue | High: Q1 cites the typed inputs | High: trust, possible loss of integration privileges | Land NMK4 before the answer goes | NMK4 |
| One of the 13 subscribers stops filing because the boxes no longer take typing | 9 active subscribers typed 39 of the 57 customer filings before 2026-12-21 (NMK1's count, private 76119d6) | High: each is about 8% of paying customers | Route 3 live before NMK4; the picture beside the load button; the customer message (decision 2); route 3 takes the same few figures | NMK3, NMK4, NMK7 |
| A spreadsheet user does not see that their package fills the form | Medium | Medium | The picture names the file and the tab; the re-recorded Excel videos | NMK7, NMK8 |
| A sparse DIYA-GL book later becomes a full year's records and counts a quarter twice | Medium | High: a wrong VAT return, profit or Company Tax Return | Each total line carries `diya-gl:summary`; "Add lines" replaces a total with its lines; `book-summary-lines` warns; the accounts and the Company Tax Return name each summary line before they derive | NMK3, NMK10 |
| A sparse book used for year-end accounts has no opening balances and no bank lines | High for a company | High: a wrong balance sheet | The band on the book's views; the opening balance form (DGU22 with AIP4's `setOpeningBalances`) | DGU22 |
| Total lines do not meet the per-item rule (reg 32A; reg 15(2)(b)) | Certain for a person who enters only totals | Customer: the s 69 daily penalty after a warning | The page asks for the invoices; the warning check; decision 4 | Decision 4 |
| The person's spreadsheet and the DIYA-GL book differ after a change on diya-gl.co.uk | Medium | Medium: two records of one quarter | "Download as a spreadsheet package"; the `workbookDifference` notice | NMK6 |
| A link back finds no book on a new device | Medium | Low | `#book=` from Submit's copy; download; Resident Pro's account copy | NMK6 |
| Box 1 from a gross figure differs by pennies from the person's own box 1 | Medium | Low | The panel shows each box as the person types; "I have the figures without VAT" | NMK3 |
| A scheme or a box the derivation does not cover loses its route | Known: boxes 2, 8 and 9 are always 0 (`vat-return.js:420-433`) | Medium: Northern Ireland goods traders | Check flat-rate, cash, annual, retail and margin coverage first; NMK2's own spreadsheet as the route meanwhile | NMK4's check |
| Income Tax pages keep typed claims, and HMRC's 2027-28 review reads them as manual entry | Low: gov.uk says claims need no records | High for the application | Label each typed field "A claim"; cite the gov.uk pages in the application | NMK15 |
| The cumulative update needs every earlier quarter in the book | Certain for a person whose first quarter is not in the book | Medium | Route 3 asks for the earlier quarters' figures | NMK10 |
| Foreign property has no derivation, so its pages keep typing | Certain until NMK13 | Low today: Income Tax is not on prod | NMK13 before the 2027-28 application | NMK13 |
| Tests and sandbox evidence break | High if NMK4 lands alone | High: deploy gates | NMK4 and NMK5 in one PR; NMK11 and NMK12 in one PR | NMK5, NMK12 |
| Videos and guide show typing | Certain today | Medium | 13 scripts on the new routes | NMK8, NMK14 |
| Welsh copy differs from English | Medium | Medium | Each task adds its `cy.toml` strings | Each task |
| WCAG 2.2 AA fails on new controls | Medium | Medium: Q2 claims AA as the target | A file dialog beside the drop zone (2.5.7); labelled read-only boxes; the picture's alt text; axe runs | NMK4's tests |

## Tasks

| Task | What | Repository | Model | Size | After |
|---|---|---|---|---|---|
| NMK1 | Provenance on every VAT filing, with the book id | submit | Sonnet | ~8 files | — |
| NMK2 | The person's own spreadsheet by cell map | submit | Sonnet | ~5 files | — |
| NMK3 | The one-page VAT summary entry on diya-gl.co.uk | spreadsheets | Opus | ~12 files | DGU1 |
| NMK4 | Read-only VAT boxes, the two cards, the links back | submit | Opus | ~12 files | NMK1, NMK3 on diya-gl.co.uk |
| NMK5 | VAT tests fill from fixture DIYA-GL books | submit | Sonnet | ~25 files | with NMK4 |
| NMK6 | The DIYA-GL book travels with the figures | both | Opus | ~10 files | NMK3; Submit's part with NMK4 |
| NMK7 | The picture beside the load button | both | Sonnet | ~6 files | — |
| NMK8 | VAT videos, guide, FAQs and help on the three routes | submit | Sonnet | ~20 files and 7 recordings | NMK4 on prod |
| NMK9 | The VAT availability row and the questionnaire text | submit, private | Sonnet | ~3 files | with NMK4 |
| NMK10 | The Income Tax summary entry on diya-gl.co.uk and the hand-off kinds | both | Opus | ~14 files | NMK3, NMK6 |
| NMK11 | Income Tax figures fill only from records | submit | Opus | ~20 files | NMK4, NMK10 |
| NMK12 | Income Tax tests fill from fixture DIYA-GL books | submit | Sonnet | ~30 files | with NMK11 |
| NMK13 | Foreign property from a DIYA-GL book | both | Opus | ~10 files | NMK11 |
| NMK14 | Income Tax videos, guide and help on the three routes | submit | Sonnet | ~20 files and 14 recordings | NMK11, NMK13 for two scripts |
| NMK15 | The Income Tax availability row and the ITSA questionnaire pass | submit, private | Sonnet | ~3 files | NMK11 |
| NMK16 | Each receipt links its DIYA-GL book, with the browser-expiry warning, on the receipt page, in the receipts list and in the receipt email | both | Sonnet | ~8 files | NMK1, NMK6 |
| NMK17 | The VAT form's two notices become one that names the digital link (operator, 2026-12-21; brief on `NEXT.md`) | submit | Sonnet | ~5 files | none |
| NMK18 | A way back to the VAT form from the DIYA-GL book that the form links to (operator, 2026-12-21; brief on `NEXT.md`) | spreadsheets, submit | Opus | ~8 files | none |
| NMK19 | A receipt's link reaches the account copy of its DIYA-GL book (a book saved to the account gets a new id today; brief on `NEXT.md`) | spreadsheets, submit | Opus | ~5 files | none |
| NMK20 | A receipt's link finds its DIYA-GL book in two more cases: a book opened from the account list gets a new page id, so a receipt filed after that names an id that the account does not hold; and a first save that goes to a near duplicate's id leaves the arriving book's receipt link with nothing. Loading the account copy under its own id would replace a browser copy with unsaved edits, so the rule needs a decision first (found by jetty, `nmk19-proof`, 2026-12-22; read from the code, not reproduced) | spreadsheets | Opus | ~3 files | NMK19 |

Order:

1. NMK1 and NMK7, side by side, at any time.
2. NMK3 and the spreadsheets part of NMK6, in the `shell.js` sequence after DGU1.
3. NMK2, NMK4, NMK5, the Submit part of NMK6 and NMK9 in one Submit PR. When it is on prod, OPAY2 goes (decision 1).
4. NMK8.
5. NMK10. Its annual and adjustment rows use DGU22's journal form.
6. NMK11 and NMK12 in one PR, then NMK15.
7. NMK13, then NMK14.

### Overlaps with other plans

| NMK | Overlapping task | Plan | Wave set and wave | What to do |
|---|---|---|---|---|
| NMK3, NMK6 | DGU1, a saved record per DIYA-GL book | `PLAN_PRODUCT_DIYA_GL_USABILITY.md` | pulsar, spreadsheets W1 shell | NMK3 saves each summary book as its own record, so it runs after DGU1 |
| NMK3 | DGU13, the File menu and "Saved on this device" | same | none | Screen 3 uses DGU13's save status when it is on `main`; until then the view shows its own status line |
| NMK3 | DGU16, the Resident Pro price from the generated config | same | none | The upsell reads the same config; if NMK3 lands first, it adds the generator that DGU16 then reuses |
| NMK3, NMK10 | DGU17, the filing step on diya-gl.co.uk | same | none | One filing dialog: route 3's "File with DIY Accounting Submit" opens DGU17's step with the period already chosen |
| NMK4, NMK6, NMK11 | DGU18, Submit names the figures it received | same | pulsar, W2 handoff | Same files (`books-import.js`, `auth-url-builder.js`); NMK6's book and id ride in DGU18's sign-in carry |
| NMK10, NMK11 | DGU22, opening balances and the journal form | same | none | Year-end adjustments and BSAS lines are DGU22 journals |
| NMK10 | AIP4, `setOpeningBalances` | `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` | none | The sparse book's later opening balances use this edit |
| NMK8, NMK14 | YT19 to YT21, the call to action, the end ask and the end card | `PLAN_GROWTH_YOUTUBE.md` | none | The re-recorded scripts carry YT19 to YT21's steps |
| NMK8, NMK14 | YT22 and YT23, the course and "from scratch" videos | same | none | YT23's VAT and Self Assessment videos are route 3; `submit-return` and `itsa-quarterly-update` become them or link to them |

### Task entries

- **NMK1. Provenance on every VAT filing.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f); the ci and prod proofs passed. The submission and the receipt record the fill route (spreadsheet, DIYA-GL book, summary entry, MCP link, own spreadsheet), the file name, the file's SHA-256, the diya-gl version, the period and the book id. A typed filing records "typed" until NMK4. GA4's `submit_vat_return` carries `fill_source`. **Files:** `web/public/hmrc/vat/submitVat.page.js:371-380`, `:754-767`; `web/public/widgets/books-import.js:239`, `:1384`; `app/functions/hmrc/hmrcVatReturnPost.js`; `web/public/hmrc/receipt/receipts.page.js`; `web/unit-tests/vat-return-record.test.js`. **Proof:** a filing from each route shows its source on the receipt, both languages; the count of typed filings since NMK1 is readable for decision 2.
- **NMK2. The person's own spreadsheet.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f). The card takes any .xlsx. The person chooses the sheet and the box 1 cell, and the card reads the eight cells that follow. A nine-box CSV also fills the form. **Files:** `books-import.js`; `i18n/cy.toml`; `web/browser-tests/booksImport.browser.test.js`. **Proof:** a browser test fills the form from a workbook that is not a DIY Accounting one.
- **NMK3. The one-page VAT summary entry.** **Done** 2026-12-21: on main by spreadsheets PR #259 (2dd01884b). A `?summary=vat&from=&to=` view on `se.html` and `ltd.html`: screen 1 for a new DIYA-GL book, screen 2 with the VAT rows and the live boxes, screen 3 with the hand-off, the two downloads and the Resident Pro box. Each total line carries `diya-gl:summary`; "Add lines" splits a row. Add the `book-summary-lines` check. **Files:** spreadsheets `web/diya-gl.co.uk/public/shell.js:1197-1213`, `:4060-4064`, `:4175`; a new `public/summary-entry.js`; `public/products/se.js`, `public/products/ltd.js`; `public/autosave.js`; `app/lib/book-checks.js`; `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v4.schema.json`; `public/cloud.js:623` (the price). **Check first:** the flat-rate path (`vat-return.js:397`) on a summary book; whether a Self Employed book takes a VAT period from the address in place of the dialog's date (`shell.js:4275-4290`). **Proof:** a new `diya-gl-summary-entry` browser test: a VAT summary book from empty, its nine boxes equal to `deriveVatReturn` of the book, the download opens again, the hand-off lands on Submit's test origin.
- **NMK4. Read-only VAT boxes.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f); the ci and prod proofs passed. Boxes 1, 2, 4 and 6 to 9 are `readonly` and show "Fills from your records" until a fill. The two cards sit under the notice; the source line and the two links sit under the boxes; the confirmation shows the book links. The draft restores boxes only with their source (`submitVat.page.js:1268-1279`). `hmrcVatReturnPost.js` refuses a filing with no provenance. **Files:** `web/public/hmrc/vat/submitVat.html:109-437`; `submitVat.page.js:24-27`, `:179-201`, `:711-783`, `:1268-1279`; `books-import.js`; `i18n/cy.toml:3082`; `web/public/submit.css`; `app/functions/hmrc/hmrcVatReturnPost.js`. **Check first:** the schemes `deriveVatReturn` covers (`../spreadsheets.diyaccounting.co.uk/app/lib/derivations/vat-return.js:333`), against Q1's "cash, annual, flat rate, retail, margin". **Proof:** typing into a box is refused in a browser test; axe passes; the Welsh page builds; `visual-review` on the screenshots.
- **NMK5. VAT tests fill from records.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f). `fillInVat` (`behaviour-tests/steps/behaviour-hmrc-vat-steps.js:68`), `fillInVat9Box` (`:237`) and `fillInVatBoxesForOpenPeriod` (`behaviour-tests/steps/behaviour-hmrc-assist-steps.js:87`) build a fixture DIYA-GL book per test and fill through the `#books=` hand-off. The browser tests that set box values follow. **Files:** the three step files; the seven behaviour tests and about twenty browser tests that name `vatDueSales`. **Proof:** `npm test` and `npm run test:submitVatBehaviour-proxy` pass.
- **NMK6. The DIYA-GL book travels with the figures.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f) and spreadsheets PR #259 (2dd01884b). The hand-off adds `bookId`, `product` and the book when it fits under the cap. Submit keeps every book it reads or receives in `web/public/lib/book-store.js` (IndexedDB). `diya-gl-link.js` builds a `#book=` address for each product page. diya-gl.co.uk saves an arriving `#book=` book as its own record, matched by id, and opens `?open=<bookId>` from the device or the account. **Files:** spreadsheets `public/submit-handoff.js:7-43`, `shell.js:250-323`, `:1743-1789`, `public/autosave.js`, `public/cloud.js`; submit `web/public/lib/diya-gl-link.js`, a new `web/public/lib/book-store.js`, `books-import.js:1328`, `:1656-1676`, `web/public/lib/auth-url-builder.js:122-156`. **Proof:** a browser test on each side: a package dropped on the VAT form opens on diya-gl.co.uk as the same book, a changed line comes back as a changed box, and a second hand-off does not make a second record.
- **NMK7. The picture beside the load button.** **Done** 2026-12-21 for the VAT picture: on main by spreadsheets PR #259 (2dd01884b) and submit PR #980 (d1523731f). The Income Tax forms' picture and the profit and loss crop go with NMK10 to NMK15. Add `vat-se` (`Vat.xlsx`, `VATQtr1`) and `vat-ltd` (`Vatreturns.xlsx`, `VATQtr1`) to `WORKBOOK_SHOTS`, with a frame round the cells of boxes 1 to 9. Write WebP at 480 and 980 pixels into Submit's `web/public/images/spreadsheets/`. Place the picture, the product switch, the caption and the alt text on the VAT form and on the Income Tax period and annual forms, in both languages. **Files:** spreadsheets `app/bin/build-workbook-screenshots.js:24-72`; submit `web/public/images/spreadsheets/*.webp`, `submitVat.html`, `hmrc/itsa/selfEmploymentPeriod.html`, `annualSubmission.html`, `i18n/cy.toml`. **Proof:** `visual-review` of the form at 1440, 390 and 320 pixels wide; axe passes. Under the Flat Rate Scheme the workbook's box 7 takes the capital goods alone (pulsar, 6d9ebecf9); a reverse charge purchase is not in it, because no template column marks one: that column goes with NMK10 to NMK15. The VAT form's picture is in pulsar; the Income Tax forms' picture, with the profit and loss shots cropped to the label column, one quarter and the year's total, goes with NMK10 to NMK15, which change those forms (operator, 2026-12-20).
- **NMK8. VAT videos and help.** `submit-return` and `short-submit-return` take route 3; `vat-hmrc-assist` takes route 2; the four VAT from-records scripts record again for the new form. Change the three FAQs, `about.html`, both privacy pages and the VAT row of the calendar's video links. Run `npm run video:walkthrough`, update `web/public/videos/publish.json`, republish under the same video ids and the standing yes. **Proof:** `visual-review` and `ui-ux-pro-max` on the new screenshots.
- **NMK9. The VAT availability row and the questionnaire text.** **Done** 2026-12-21: Submit's part on main by submit PR #980 (d1523731f); Q1's evidence by private cb425b7. `web/public/mtd-calendar.html:240-262`: the VAT row's "Web form" cell says the form fills from records. The guide's VAT page says why, with the 700/22 link, in both languages. Q1's comment cites NMK4's lines in place of `:121-315` (private repository). **Proof:** the calendar unit tests pass.
- **NMK10. The Income Tax summary entry and the hand-off kinds.** `summary=itsa-quarterly` on `se.html`, `bst.html` and `taxi.html`, with a column per quarter from 6 April and the two-row form below £90,000. `summary=uk-property` with the property rows (decision 5). Add `submitActivities` to the Basic Sole Trader and Taxi Driver products, and a `uk-property` hand-off kind on both sides (`submit-handoff.js:39-43`, Submit's `HANDOFF_PARSERS` at `books-import.js:1328`). **Files:** spreadsheets `public/summary-entry.js`, `public/products/se.js:1800`, `bst.js:833-931`, `taxi.js:987`, `app/lib/diya-gl-new-book.js:19-118`, `app/lib/derivations/itsa.js:170-233`, `uk-property.js:150-200`; submit `books-import.js:1328-1443`. **Check first:** whether `deriveItsaQuarterlyUpdate` sends consolidated expenses below £90,000, and how a line marks a disallowable part. **Proof:** each summary book's update equals the derivation; the hand-off fills the Income Tax page on the simulator lane. The UK property rows use the property accounts of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` PRA1 (codes 4100 to 4107 and 6500 to 6512), not trade codes.
- **NMK11. Income Tax figures fill only from records.** The fields of the "Read-only, from records" column of the Income Tax table become `readonly`, with the source line and the links back. The typed claims carry the label "A claim" and the gov.uk link. BSAS adjustments derive from the year's journal lines. The amend pages fill from the book. **Files:** `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `…Amend.html`, `ukPropertyPeriod.html`, `…Amend.html`, `annualSubmission.html`, `ukPropertyAnnualSubmission.html`, `adjustments.html`, `ukPropertyAdjustments.html` and their page scripts; `web/public/lib/self-employment-expenses.js`, `uk-property-period-fields.js`; `books-import.js:312-490`; `i18n/cy.toml`. **Proof:** typing into a records field is refused in a browser test; the Income Tax suites pass on the simulator lane.
- **NMK12. Income Tax tests fill from records.** The step functions of `behaviour-tests/steps/behaviour-hmrc-itsa-steps.js` that type figures (`:356`, `:509`, `:719`, `:831`, `:1179`, `:1344`, `:1695`) build fixture DIYA-GL books and fill through the hand-off. The browser tests that set figure values follow (`itsaPeriodPassCheck`, `selfEmploymentFieldPattern`, `itsaCumulativeModel`, `ukPropertyFiling`, `ukPropertyPeriodFields`, `foreignPropertyPeriodFields`, `foreignPropertyAdjustments`, `foreignPropertyAnnual`, `itsaFilingOnce`, `itsaDoubleSubmit`). Claims, CIS, income and reliefs tests keep their typing. **Proof:** `npm test` and the 14 Income Tax simulator suites pass.
- **NMK13. Foreign property from a DIYA-GL book.** A foreign property derivation in the library (per country to 2025-26, per property from 2026-27), tagged accounts, a summary view, a hand-off kind, and the fill and read-only fields on the four foreign property pages. **Files:** spreadsheets `app/lib/derivations/` (a new `foreign-property.js`), the schema; submit `lib/foreign-property-fields.js`, `lib/foreign-property-period-form.js`, `books-import.js`, the four pages. **Proof:** a derivation test per tax-year model; the foreign property suites pass on the simulator lane.
- **NMK14. Income Tax videos and help.** The ten Income Tax scripts take their routes from the table in "Videos and help"; the four Income Tax from-records scripts record again, and `itsa-year-from-excel-self-employed` loses its clear steps. The Income Tax row of the calendar's video links and the form hints follow. **Proof:** `visual-review` and `ui-ux-pro-max` on the new screenshots.
- **NMK15. The Income Tax availability row and the ITSA questionnaire pass.** The "HMRC Income Tax (MTD)" row of `AVAILABILITY` in `scripts/build-mtd-calendar.mjs` says the forms fill from records. The ITSA pass's manual-keying row (private repository, line 22) answers No for the period and annual figures and names the typed claims with the gov.uk sources. **Proof:** the calendar unit tests pass.
- **NMK16. Each receipt links its book, and says the browser copy can go.** **Done** 2026-12-21: on main by submit PR #980 (d1523731f) and spreadsheets PR #259 (2dd01884b). NMK1 records the book id with each filing. The receipt page, each row of the receipts list and the receipt email (`app/functions/hmrc/hmrcVatReturnPost.js` sends it) link the DIYA-GL book on diya-gl.co.uk. The receipt page and the email say, in one sentence before the link, and the receipts list says once above the table (decision 10), that a copy kept only in this browser can be deleted by the browser: Safari deletes a site's stored data after 7 days with no visit, and any browser deletes it when the person clears site data. Beside it: "Download the DIYA-GL book", "Download your spreadsheet again" (the package that `write-workbook` makes from the book), and the Resident Pro offer, which keeps the book in the account. A link to a book that the browser no longer holds opens a page that says so and offers the download from the receipt. **Proof**: a browser test for the receipt page and the list on the simulator; the email's text in its unit test. **Model**: Sonnet. **Size**: ~8 files. **Repository**: submit, spreadsheets.

## The design

Round 1 (2026-12-20) draws the recommended design: 14 pages at 1440, 390 and 320 wide, with no horizontal scroll, no network request and no axe-core violation in all 42 renders. The pages, `brief.md` and `notes.md` are in `../private.diyaccounting.co.uk/engineering/submit/design/no-manual-keying/round1/` (private PR #169 until it merges). The design canvas, every screen at 1440 and 390 wide on the pages Overview, VAT and Income Tax: https://claude.ai/artifact/HZhjQ69vW8i4heu1pJkejZ. The examples are invented: Marlow Joinery Ltd (VAT, 1 January to 31 March 2026, box 5 £2,955.32) and Priya Shah Photography (Income Tax, 6 April to 5 July 2026, profit £11,707.03).

Two zero-context reviews read round 1: `round1/reviews/ui-ux-pro-max.md` and `round1/reviews/frontend-design.md`. Both find goal 3, keep the spreadsheet subscribers, at risk or not met. The changes for round 2:

| Change | From | Why |
|---|---|---|
| "Choose your spreadsheet" is the primary button under its card's heading; "Correct it in your spreadsheet and load it again" is the first way to change a figure, the DIYA-GL book the second | both | The only filled button on `vat-start` leads to diya-gl.co.uk, and a change moves a subscriber out of the spreadsheet |
| The spreadsheet route's source line and receipt name the spreadsheet, not a DIYA-GL book; its notices are blue, not amber | ui-ux | A subscriber reads "from your DIYA-GL book" for a book they never made |
| An arrival panel at the top of Submit when the figures come back from diya-gl.co.uk; one amount typeface, one set of box labels and the sign-in carried across both sites | frontend | The first filled box is about 900 px down; the two sites differ in colour, type and labels |
| The boxes show as a statement after a fill, box 5 large with its pay-by date; no empty field rows before a fill | both | Empty dashed boxes with a £ still look typeable; 17 empty Income Tax fields before a load |
| The new person goes from Bundles straight to the form; the box-totals help shows open; diya-gl.co.uk has a row for each VAT rate and for boxes 2, 8 and 9 | ui-ux | Today the person returns to Activities, and boxes 2, 8 and 9 have no source |
| An Income Tax check page with the filled figures, their sources and the declaration, before the receipt | ui-ux | Both Income Tax routes go straight to the receipt |
| The save status at every width, "Not saved" in the warning colour; `scroll-padding-top` under diya-gl.co.uk's sticky bar | ui-ux | WCAG 4.1.3 and 2.4.11 risks |
| diya-gl.co.uk's small teal links to 4.5:1 and its footer targets to 24 px at 320 | ui-ux | WCAG 1.4.3 (4.29:1) and 2.5.8 fail |
| The workbook picture readable at card and phone width, with figures of the named period; redrawn with the person's figures after a load | both | It shows "30 April 2027" against a Mar26 caption, and cannot be read at card width |
| Colour by meaning on both sites: teal your records, blue HMRC and filing, green HMRC accepted, amber needs attention | frontend | "Not saved" is the same teal as "Saved" |

Six walkthroughs (2026-12-20) take the design through each route with the operator's answers: VAT from a spreadsheet (15 steps), from an existing DIYA-GL book (9) and by quick entry for a new person (14); Income Tax the same (7, 8 and 9). They add 37 screens (sign in, Bundles, the forms in each state, the receipts, the receipts list, the receipt email, the email to subscribers who typed their boxes, the "no longer in this browser" pages), all 132 renders clean. Files: `../private.diyaccounting.co.uk/engineering/submit/design/no-manual-keying/walkthroughs/` (private PR #171, on PR #169); the canvas's Walkthroughs page. Marlow's four rows: UK sales £19,892.00 and VAT £3,978.40; EU sales £1,200.00 and £0.00; UK costs £5,495.40 and £1,023.08; EU costs (goods, postponed import VAT) £1,200.00 and £240.00, in box 1 and box 4. `walkthroughs/notes.md` lists each review change applied and left.

The templates tell customers to type by hand: `Vatreturns.xlsx` E3 "Copy values in boxes to your Vat return" and B25, and the Self Employed `Vat.xlsx` VATQtr1. The Basic Sole Trader quarter summary's S1 reads "VitalTax summary": it stays, because DIY Accounting has an integration with VitalTax, until Submit covers every filing (operator, 2026-12-20).

## Decisions for the operator

1. **When OPAY2 goes.** Answered: (a), hold OPAY2 until NMK4 is on prod (operator, 2026-12-19).
2. **Telling customers.** Answered: (b) a line on the VAT form that ships with NMK4, and (c) an email the operator sends to the subscribers who filed by typing; NMK1 counts them (operator, 2026-12-20).
3. **Typing in test accounts.** Answered: none; NMK5's fixture DIYA-GL books test the path customers use (operator, 2026-12-20).
4. **Totals or invoices in the summary entry.** Answered: (a) totals, marked as summary lines, with the warning check. The VAT quick entry opens with four rows dated the whole quarter: All UK sales, All EU sales, All UK costs, All EU costs; each row takes the net total and the VAT total from the invoices (operator, 2026-12-20). The EU rows feed boxes 2, 8 and 9 only for Northern Ireland goods; for a Great Britain business, EU sales are zero-rated sales in box 6, and the EU costs row's VAT goes in box 1 and in box 4 (postponed import VAT on goods, the reverse charge on services) with its net value in box 7 (and in box 6 too for reverse-charged services). The derivation and the four-row page must follow this; the rules are VAT Notice 700/12 and the postponed VAT accounting guidance, to be read again at the build.
5. **Where a landlord's records live.** Answered: (a) tagged property accounts on the Self Employed and Basic Sole Trader books; the work goes in a plan of its own, `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` (operator, 2026-12-20).
6. **Which wave set carries NMK1 to NMK9.** Answered: `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_PULSAR.md`, first of the five sets, with NMK16, DGU1 and DGU18; NMK8 needs NMK4 on prod and goes to the next set (operator, 2026-12-20).
7. **Income Tax timing.** Answered: NMK10 to NMK15 run straight after the VAT tasks, in the next wave set after the one built for OPAY2 (operator, 2026-12-20).
8. **The template wording.** Answered: (b) NMK7 changes the wording it photographs (the VAT tabs' E3 and B25). The wording of every VAT filing in every package, to point at DIY Accounting Submit, the other look-alike tax forms, a Help tab in each product and the look of the form pages go to `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_SPREADSHEETS_SPRUCE_UP.md` (operator, 2026-12-20).
9. **Round 1's design choices.** Answered: the workbook picture above the drop zone; one source line under the boxes and the cell under each box; the Resident Pro offer on diya-gl.co.uk's last screen, the receipt page, the receipt email and each book link in the receipts list. The spreadsheet route keeps the DIYA-GL book as the way to change a figure, because a person can download the corrected spreadsheet again and Resident Pro keeps the book (operator, 2026-12-20). The picture shows the tab of the VAT period chosen on the form (VATQtr1 to VATQtr5) (operator, 2026-12-20).
10. **The walkthroughs' choices** (`walkthroughs/notes.md`). Answered: keep all four (operator, 2026-12-20). diya-gl.co.uk says "Saved in this browser" (not DGU13's "Saved on this device"); a book route's receipt offers "Download as a spreadsheet package"; the receipts list says the browser-deletion sentence once above the table, not in each row; the spreadsheet route corrects one line in place of adding one.
11. **A book the browser no longer holds.** Answered: as drawn (operator, 2026-12-20). Submit offers its own copy from the same browser; when that is gone too, the person's download and Resident Pro remain.
