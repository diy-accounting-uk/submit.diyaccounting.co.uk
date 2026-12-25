<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: Income Tax returns with no manual keying (self-employment and property)

## Operator assertions (verbatim)

> Plese split the SE elements of PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md into a new plan PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md: (operator, 2026-12-22)

> Please extend PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md to cover Income Tax and give me suggestions that are as close as possible to the current journey. (the first sentence of the operator's request of 2026-12-19; the whole request is in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`)

> classify PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md in Part 2d — Plans held off the board (for the blocked tasks not part of pulsar). (operator, 2026-12-21)

## Status

Wave set `ukulele` (`WAVE_SET_UKULELE.md`) carries NMK10 to NMK15 and NMK21, with PRA1, PRA2, PRA3 and PRA6 of the property accounts plan (operator, 2026-12-23). NMK10 to NMK13 and NMK21 are on `main` with PR #1016 (69b726af7, 2026-12-25), and the library half is on prod; NMK15's questionnaire half is in the private repository (77aa1b5). NMK14's recordings are open. Split on 2026-12-22 from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`, which holds the VAT part, the penalties, the other packages and the shared design. It covers every Income Tax task there, property included, because one summary entry (NMK10) and one set of read-only forms (NMK11) serve self-employment and property. The labels are unchanged; NMK21 is the Income Tax half of NMK7.

NMK3, NMK4, NMK6 and DGU1, which these tasks build on, are on prod. The Income Tax pages are not listed on prod.

Raven (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_RAVEN.md`) is on prod since 2026-12-22. It moved the signed-in diya-gl site to `/accounting/` on Submit and changed `shell.js`, `submit-handoff.js` and the five pages, so read the line numbers of NMK10 and NMK13 again before each starts.

## The problem

HMRC's letter of 30 September 2026 lists the readiness criteria for Income Tax production access. One criterion is "digital records only (no manual entry)" (`PLAN_PRODUCT_ITSA_APPROVAL.md:68`). The 2027-28 application round applies it.

| Place | Fact |
|---|---|
| `web/public/hmrc/itsa/*.html` | Every money field on every Income Tax page is a free text box; none is `readonly` (section "Income Tax submissions in Submit") |
| `web/public/submit.catalogue.toml:559`, `:634`, `:646` | The Income Tax activities are not listed on prod. The Income Tax pages run on ci and the simulator only |

## What the rule covers

All sources were read on 2026-12-19.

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

1. **Typing records is allowed.** A person who types each sale and each purchase into bookkeeping software keeps records.
2. **Typing totals into a return is a manual transfer.** Reg 3(2) of SI 2026/336 makes this the law for Income Tax.
3. **Adjustments and claims are the allowed manual inputs.** Year-end adjustments change "the annual total for an expense category in your software", and claims, allowances and income outside MTD need no digital records.
4. **A record is one item.** Reg 15(2)(b) asks for each item with its amount and date. A quarter's total is a summary. Three groups may keep fewer records: retailers (daily gross takings), joint property owners (one per category) and businesses under £90,000 (income or expense only, still one record per item).

Named unknown: the Income Tax penalty for a missing digital link; this plan did not read it.

### Which submissions the rule covers

| Submission | Digital-links rule | Source |
|---|---|---|
| Income Tax quarterly update: self-employment, UK property, foreign property, and their amendments | Yes | SI 2026/336 reg 15(2)(a)(i), reg 3(2) |
| Income Tax annual submission: the business figures and the accounting adjustments | Yes: the adjustment goes into the records first | reg 15(2)(a)(ii); developer guide, BSAS |
| Annual allowances, claims and elections (trading income allowance, property income allowance, capital allowance claims, basis adjustment, transition profit) | Typed in the software is allowed; capital allowances are recorded in the software | "Adjust your self-employment and property income"; developer guide |
| Losses and claims, tax liability adjustments (carry-back) | No: claims; HMRC works out the losses | developer guide, losses |
| Other income and reliefs (dividends, savings, employment, pensions, Gift Aid, pension relief, state benefits, Child Benefit charge) | No | "Create digital records"; "Submit your tax return" |
| CIS deductions | No: HMRC adds them | "Submit your tax return" |
| Tax calculation trigger, final declaration | No figures sent | `finalDeclaration.html:153-163` |

Claims, income outside MTD and the final declaration stay typed because gov.uk says they need no digital records.

### Requirements on the vendor

| Source | What it says |
|---|---|
| HMRC's letter of 30 September 2026 on Income Tax production access | "Ready" includes "digital records only (no manual entry)" (`PLAN_PRODUCT_ITSA_APPROVAL.md:68`) |
| Income Tax end-to-end service guide, `how-to-integrate.html` | Software must "create and maintain all digital records (or digitally link to a product that can do so)" |
| [HMRC's strategic approach to third party software](https://www.gov.uk/government/publications/hmrcs-strategic-approach-to-third-party-software/strategic-approach-to-third-party-software), 26 March 2026, section 4.5 | Where a provider does not meet the standards, HMRC "will take proportionate action", up to "suspension or removal of integration privileges". |

## Income Tax submissions in Submit

Every money field is a text box with `inputmode="decimal"` (`web/public/lib/money-input.js`), and none is `readonly`. Pages are under `web/public/hmrc/itsa/`, Lambdas under `app/functions/hmrc/`. The lines of the HTML pages in this table are two lower than now. "Fills" means the "Fill from your records" card of `books-import.js` fills the page today.

| Submission | Page; Lambda | Typed figures today (file:line) | Fills today | Rule |
|---|---|---|---|---|
| Self-employment period (cumulative from 2025-26) | `selfEmploymentPeriod.html`; `hmrcItsaSelfEmploymentPeriodPost.js:713` | turnover :130, otherIncome :149, taxTakenOffTradingIncome :171; expenses from `lib/self-employment-expenses.js:24-60`, each with a `Disallowable` twin (:67-72); consolidatedExpenses :219 | Yes, `fillItsaQuarterly` (`books-import.js:272`); taxTakenOffTradingIncome is never filled | Yes |
| Self-employment amend | `selfEmploymentPeriodAmend.html`; `…PeriodPut.js:675` | turnover :119, otherIncome :136, taxTakenOffTradingIncome :157, costOfGoods :174, otherExpenses :190 | No | Yes |
| UK property period | `ukPropertyPeriod.html`; `hmrcItsaUkPropertyPeriodPost.js:785` | income `lib/uk-property-period-fields.js:22-43`, expenses :45-84, consolidated :86, carried-forward residential finance cost :91 | Yes, `fillUkPropertyPeriod` (`books-import.js:340`); rent-a-room and carried-forward fields are not filled | Yes |
| UK property amend | `ukPropertyPeriodAmend.html`; `…PeriodPut.js:691` | the same fields | No | Yes |
| Foreign property period and amend | `foreignPropertyPeriod.html`, `…Amend.html`; `hmrcItsaForeignPropertyPeriodPost.js:745`, `…Put.js:640` | per country or property, `lib/foreign-property-fields.js:28-106` | No; diya-gl has no foreign property derivation | Yes |
| Self-employment annual | `annualSubmission.html`; `hmrcItsaSelfEmploymentAnnualPut.js:701` | adjustments :120-248, allowance choice :264-286, capital allowances :306-425, SBA :437, class 4 exemption :444 | Yes, `fillItsaAnnual` (`books-import.js:450`) | Business figures and adjustments yes; claims typed |
| UK property annual | `ukPropertyAnnualSubmission.html`; `hmrcItsaUkPropertyAnnualPut.js:725` | adjustments :122-157, propertyIncomeAllowance :209, allowances :229-297, SBA :309 | Yes, `fillUkPropertyAnnual` (`books-import.js:384`) | as above |
| Foreign property annual | `foreignPropertyAnnualSubmission.html`; `…AnnualPut.js:678` | per entry, page.js:26-64 | No | as above |
| BSAS adjustment: self-employment, UK property, foreign property | `adjustments.html`, `ukPropertyAdjustments.html`, `foreignPropertyAdjustments.html`; `hmrcItsaBsas*AdjustPost.js` | adjustTurnover :133, adjustCostOfGoods :149; adjustTotalRentsReceived :136, adjustRepairsAndMaintenance :152; foreign per entry :20-59 | No | Yes: records first |
| Losses and claims | `lossesAndClaims.html`; `hmrcItsaLossesAndClaimsPut.js:680` | broughtForwardLosses :134 to terminalLosses :240 | No | No: claims |
| Tax liability adjustments | `taxLiabilityAdjustments.html`; `…AdjustmentsPut.js:624` | incomeTax :146, class4 :162, capitalGainsTax :178 | No | No: claims |
| CIS deductions | `cisDeductions.html`; `hmrcItsaCisDeductionsPost.js:69` | monthly rows, page.js:76-94 | Yes, `fillItsaCis` (`books-import.js:440`) | No |
| Other income | `income.html`; Dividends, Savings, Employment, Pensions Lambdas | :115 to :309 and page.js rows | No | No |
| Reliefs and benefits | `reliefs.html`; `app/lib/hmrcItsaReliefsApi.js:59-64` | :114 to :420 | No | No |
| Tax calculation, final declaration | `taxCalculation.html`, `finalDeclaration.html`; `hmrcItsaCalculationTriggerPost.js:476`, `hmrcItsaFinalDeclarationPost.js:583` | none; the declaration tick :153 | n/a | No figures |

Other facts:

- Only the `itsa-quarterly` and `itsa-annual` kinds take a `#books=` hand-off (`HANDOFF_PARSERS`, `web/public/widgets/handoff-arrival.js:191`). UK property has a file fill and no hand-off kind.
- The Self Employed (`products/se.js:1890`), Basic Sole Trader (`bst.js:897`) and Taxi Driver (`taxi.js:1050`) products name `itsa-quarterly` and `itsa-annual` in `submitActivities`. The pages offer them only where Submit's public file lists the kinds, and prod's does not.
- No diya-gl.co.uk product holds property accounts. `deriveUkPropertyPeriod` (`uk-property.js:150`) reads accounts tagged `diya-gl:ukPropertyField` (:21-51); only the test landlord book carries them (`app/test/derivations-uk-property.test.js:35-62`).
- The simulator carries 26 `itsa-*` scenario files (`app/http-simulator/scenarios/`); 14 Income Tax suites run on the simulator lane (`.github/behaviour-simulator-suites.json:124-191`).
- The ITSA questionnaire pass says "the book import fills the annual form without keying" (`../private.diyaccounting.co.uk/hmrc/itsa/hmrc_questionnaire_itsa_pass_diy_accounting_limited_v1.md:22`). The card also fills the self-employment period, both UK property forms and CIS.

## The design

The period and annual forms keep their layout. The figure boxes become read-only and fill from records by the three routes that the VAT form has on prod: (1) a DIY Accounting spreadsheet loaded on the form, (2) a DIYA-GL book handed off from diya-gl.co.uk, and (3) a one-page summary entry on diya-gl.co.uk. `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`, "The recommended design", describes the routes, the links back and the sparse book. This plan adds what Income Tax needs.

### The summary entry for Income Tax

The address is `summary=itsa-quarterly` with the tax year and the period end, or `summary=uk-property` for a landlord. The kinds of business are the Self Employed, Basic Sole Trader and Taxi Driver products. The panel on the right shows the period's figures as they are worked out.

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

### The sparse DIYA-GL book for Income Tax

| Filing | Product | Lines it holds | It does not hold |
|---|---|---|---|
| Income Tax quarterly update | Self Employed, Basic Sole Trader or Taxi Driver | one line per row per quarter from 6 April (two rows below £90,000) | bank lines, opening balances, the fixed asset schedule |
| UK property update | Self Employed or Basic Sole Trader with tagged property accounts (decision 2) | one line per property row per quarter | bank lines, opening balances, the fixed asset schedule |
| Income Tax annual | the same book | the quarters' lines, equipment lines for capital allowances, a journal per year-end adjustment (DGU22) | claims, which stay typed on the form |

### The picture beside the load button

| Form | Image source | Alt text (English) | Alt text (Welsh, in `i18n/cy.toml`) |
|---|---|---|---|
| Income Tax period and annual | the existing shots: `Financialaccounts.xlsx` "Profit & Loss Account" (se), `GB_Accounts_Basic_Sole_Trader.xlsx` and `GB_Accounts_Taxi_Driver.xlsx` "Profit & Loss Acc" | "The Profit and Loss tab of your DIY Accounting workbook. Submit reads the quarter's figures from the whole workbook." | "Tab Elw a Cholled eich llyfr gwaith DIY Accounting. Mae Submit yn darllen ffigurau'r chwarter o'r llyfr gwaith cyfan." |

### A new user

The steps are those of the VAT plan, with the "Self Assessment (HMRC, sandbox)" tile on ci, the dashboard (`hmrc/itsa/dashboard.html:133`) and Resident SE (£9.99 a year). The day pass reaches the quarterly update only (`submit.catalogue.toml:552-554`). The Income Tax tile and Resident SE are not on prod today (UH3 of `PLAN_PRODUCT_ITSA_APPROVAL.md`).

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

### The drawn design

Round 1 and the six walkthroughs draw the Income Tax pages too: `../private.diyaccounting.co.uk/engineering/submit/design/no-manual-keying/` (private PR #180, 8873032). The example is Priya Shah Photography (6 April to 5 July 2026, profit £11,707.03). The walkthroughs are Income Tax from a spreadsheet (7 steps), from a DIYA-GL book (8) and by quick entry (9). Two of the reviews' changes are for Income Tax alone: no empty fields before a load (17 today), and a check page with the filled figures, their sources and the declaration before the receipt (NMK26 on `NEXT.md`).

## Videos and help

Scripts that type figures:

| Script | Lane | Typed fields | New route |
|---|---|---|---|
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

Scripts that fill from records, to record again for the new form:

| Script | Lane | Route |
|---|---|---|
| `itsa-quarterly-from-excel-sole-trader`, `itsa-quarterly-from-excel-taxi`, `itsa-year-from-excel-self-employed` | simulator | 1 |
| `itsa-quarterly-from-books` | simulator | 2 |

The Income Tax hints (`annualSubmission.html:114`, `ukPropertyAnnualSubmission.html:116`) follow the read-only fields.

## Risks

| Risk | Likelihood | Impact | What reduces it | Removed by |
|---|---|---|---|---|
| Income Tax pages keep typed claims, and HMRC's 2027-28 review reads them as manual entry | Low: gov.uk says claims need no records | High for the application | Label each typed field "A claim"; cite the gov.uk pages in the application | NMK15 |
| The cumulative update needs every earlier quarter in the book | Certain for a person whose first quarter is not in the book | Medium | Route 3 asks for the earlier quarters' figures | NMK10 |
| Foreign property has no derivation, so its pages keep typing | Certain until NMK13 | Low today: Income Tax is not on prod | NMK13 before the 2027-28 application | NMK13 |
| A sparse DIYA-GL book later becomes a full year's records and counts a quarter twice | Medium | High: a wrong VAT return, profit or Company Tax Return | Each total line carries `diya-gl:summary`; "Add lines" replaces a total with its lines; `book-summary-lines` warns; the accounts and the Company Tax Return name each summary line before they derive | NMK3, NMK10 |
| A sparse book used for year-end accounts has no opening balances and no bank lines | High for a company | High: a wrong balance sheet | The band on the book's views; the opening balance form (DGU22 with AIP4's `setOpeningBalances`) | DGU22 |
| Total lines do not meet the per-item rule (reg 32A; reg 15(2)(b)) | Certain for a person who enters only totals | Customer: the s 69 daily penalty after a warning | The page asks for the invoices; the warning check; decision 3 | Decision 3 |

## Tasks

| Task | What | Repository | Model | Size | After |
|---|---|---|---|---|---|
| NMK10 | The Income Tax summary entry on diya-gl.co.uk and the hand-off kinds | both | Opus | ~14 files | NMK3, NMK6 |
| NMK11 | Income Tax figures fill only from records | submit | Opus | ~20 files | NMK4, NMK10 |
| NMK12 | Income Tax tests fill from fixture DIYA-GL books | submit | Sonnet | ~30 files | with NMK11 |
| NMK13 | Foreign property from a DIYA-GL book | both | Opus | ~10 files | NMK11 |
| NMK14 | Income Tax videos, guide and help on the three routes | submit | Sonnet | ~20 files and 14 recordings | NMK11, NMK13 for two scripts |
| NMK15 | The Income Tax availability row and the ITSA questionnaire pass | submit, private | Sonnet | ~3 files | NMK11 |
| NMK21 | The picture beside the load button of the Income Tax forms | both | Sonnet | ~5 files | with NMK11 |

`WAVE_SET_UKULELE.md` holds the order. NMK10's annual and adjustment rows use DGU22's journal form, which is on prod (`public/statement-and-journal.js`).

### Overlaps with other plans

| NMK | Overlapping task | Plan | What to do |
|---|---|---|---|
| NMK10, NMK11 | DGU22, opening balances and the journal form | `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_USABILITY.md` | Year-end adjustments and BSAS lines are DGU22 journals |
| NMK10 | DGU17, the filing step | same | One filing dialog, with the period already chosen |
| NMK10 | AIP4, `setOpeningBalances` | `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` | The sparse book's later opening balances use this edit |
| NMK10 | PRA1, the property accounts | `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` | The UK property rows use its codes |
| NMK14 | YT19 to YT21, the call to action, the end ask and the end card | `PLAN_GROWTH_YOUTUBE.md` | The scripts recorded again carry their steps |
| NMK14 | YT22 and YT23, the course and "from scratch" videos | same | YT23's Self Assessment video is the quick entry route; `itsa-quarterly-update` becomes it or links to it |
| NMK11, NMK15 | IA5 to IA8, the recognition application | `PLAN_PRODUCT_ITSA_APPROVAL.md` | The application's "digital records only" answer needs NMK11, NMK13 and NMK15 |

### Task entries

- [x] **NMK10. The Income Tax summary entry and the hand-off kinds.** `summary=itsa-quarterly` on `se.html`, `bst.html` and `taxi.html`, with a column per quarter from 6 April and the two-row form below £90,000. `summary=uk-property` with the property rows (decision 2). Add a `uk-property` filing kind in the four places that `WAVE_SET_UKULELE.md` names ("How a filing kind gets its button"), with its filler in `FILLERS` (`books-import.js:1232`). **Files:** spreadsheets `public/summary-entry.js`, `public/submit-handoff.js:68`, `public/products/se.js:1890`, `bst.js:897`, `taxi.js:1050`, `app/lib/diya-gl-new-book.js:19-184`, `app/lib/derivations/itsa.js:170-233`, `app/lib/calculators/se-derivations.js:351` and `single-file-derivations.js:84`, `uk-property.js:150-200`; submit `web/public/widgets/books-import.js`, `handoff-arrival.js`, `lib/book-filing-kinds.js`. **One total of expenses:** when the book's field (PRA1's batch adds it) says so, the update sends `periodExpenses.consolidatedExpenses` and no single expense, and is refused over the VAT threshold. **The part that is not allowable:** the quarterly update multiplies each category's quarter by its share in `tax.selfEmployment` and fills the fields of boxes 32 to 45 in `app/data/hmrc/sa103-mtd-mapping.json`, as `calculators/se.js:1345` does for the workbook, so both give the same figures. The share is one for the year, so the quick entry asks for one percentage for each category. This is for Self Employed alone: the Basic Sole Trader and Taxi Driver packages have no such column. None goes with one total: Submit's form refuses the two together (`self-employment-expenses.js:96`). **Proof:** each summary book's update equals the derivation; a book with shares gives the figures of its VitalTax sheet; the hand-off fills the Income Tax page on the simulator lane. The UK property rows use the property accounts of `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` PRA1 (codes 4100 to 4107 and 6500 to 6512), not trade codes.
- [x] **NMK11. Income Tax figures fill only from records.** The fields of the "Read-only, from records" column of the Income Tax table become `readonly`, with the source line and the links back. The typed claims carry the label "A claim" and the gov.uk link. BSAS adjustments derive from the year's journal lines. The amend pages fill from the book. **Files:** `web/public/hmrc/itsa/selfEmploymentPeriod.html`, `…Amend.html`, `ukPropertyPeriod.html`, `…Amend.html`, `annualSubmission.html`, `ukPropertyAnnualSubmission.html`, `adjustments.html`, `ukPropertyAdjustments.html` and their page scripts; `web/public/lib/self-employment-expenses.js`, `uk-property-period-fields.js`; the fillers in `books-import.js:272-450`; `i18n/cy.toml`. The one total beside a residential finance cost: correct `uk-property-period-fields.js:223`, which drops the cost. NMK14's form hints change here too (`annualSubmission.html:114`, `ukPropertyAnnualSubmission.html:116`). **Proof:** typing into a records field is refused in a browser test; the Income Tax suites pass on the simulator lane.
- [x] **NMK12. Income Tax tests fill from records.** The step functions of `behaviour-tests/steps/behaviour-hmrc-itsa-steps.js` that type figures (`:356`, `:509`, `:719`, `:831`, `:1179`, `:1344`, `:1695`) build fixture DIYA-GL books and fill through the hand-off. The browser tests that set figure values follow (`itsaPeriodPassCheck`, `selfEmploymentFieldPattern`, `itsaCumulativeModel`, `ukPropertyFiling`, `ukPropertyPeriodFields`, `foreignPropertyPeriodFields`, `foreignPropertyAdjustments`, `foreignPropertyAnnual`, `itsaFilingOnce`, `itsaDoubleSubmit`). Claims, CIS, income and reliefs tests keep their typing. **Proof:** `npm test` and the 14 Income Tax simulator suites pass.
- [x] **NMK13. Foreign property from a DIYA-GL book.** PRA1 and PRA3 are its library half: the accounts, the register and the derivation. Left here: a summary view, the `foreign-property` filing kind in its four places (NMK10), and the fill and read-only fields on the four foreign property pages. One total goes beside the residential costs, and all entries use one kind of expense: correct `checkExpenses` in `app/lib/foreignPropertyBody.js:56` and `lib/foreign-property-fields.js:241`. **Files:** spreadsheets `public/summary-entry.js`, `public/submit-handoff.js`; submit `lib/foreign-property-fields.js`, `lib/foreign-property-period-form.js`, `books-import.js`, the four pages. **Proof:** a derivation test per tax-year model; the foreign property suites pass on the simulator lane.
- [ ] **NMK14. Income Tax videos and help.** The ten Income Tax scripts take their routes from the table in "Videos and help"; the four Income Tax from-records scripts record again, and `itsa-year-from-excel-self-employed` loses its clear steps. The Income Tax row of the calendar's video links and the form hints follow. **Proof:** `visual-review` and `ui-ux-pro-max` on the new screenshots.
- [x] **NMK15. The Income Tax availability row and the ITSA questionnaire pass.** The "HMRC Income Tax (MTD)" row of `AVAILABILITY` in `scripts/build-mtd-calendar.mjs` says the forms fill from records. The ITSA pass's manual-keying row (private repository, line 22) answers No for the period and annual figures and names the typed claims with the gov.uk sources. **Proof:** the calendar unit tests pass.
- [x] **NMK21. The picture beside the load button of the Income Tax forms.** Split from NMK7, which built the VAT form's (`app/bin/build-workbook-screenshots.js` in spreadsheets, `web/public/images/spreadsheets/` here). The profit and loss shots, cropped to the label column, one quarter and the year's total (operator, 2026-12-20), with the switch, the caption and the alt text on `selfEmploymentPeriod.html` and `annualSubmission.html`, in both languages. It runs with NMK11, which changes those forms. **Proof:** `visual-review` at 1440, 390 and 320 pixels wide; axe passes.

## Decisions (operator)

1. **Timing.** NMK10 to NMK15 run straight after the VAT tasks (2026-12-20); then held until the operator starts them (2026-12-21).
2. **Where a landlord's records live.** (a) tagged property accounts on the Self Employed and Basic Sole Trader books; the work goes in a plan of its own, `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_GL_PROPERTY_ACCOUNTS.md` (operator, 2026-12-20).
3. **Totals or invoices in the summary entry.** Totals, marked as summary lines, with the warning check (2026-12-20).
4. **Typing in test accounts.** None: fixture DIYA-GL books test the path that customers use (2026-12-20).
