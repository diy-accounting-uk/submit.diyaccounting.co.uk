<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: property accounts in DIYA-GL books

## Operator assertions (verbatim)

> Plan decision 5: where does a landlord's records live for Income Tax quick entry and the spreadsheet route? — "Tagged property accounts" (Recommended: property accounts on the Self Employed and Basic Sole Trader books, as the test landlord book has. No new package.) Notes: "This put do it in a new plan doc."

(operator, 2026-12-20; decision 5 of `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`.)

## Status

Opened 2026-12-20. Held off the board: no task of this plan goes on `NEXT.md` until the operator says so.

Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`. `public/` is `web/diya-gl.co.uk/public/`. Line numbers are at spreadsheets `834b0ea02` and submit `9a4789d016`. Submit bundles the library from npm, `@diy-accounting-uk/diya-gl` 1.2.119 (`submit:package.json:454`).

## What a landlord files under MTD for Income Tax

All gov.uk sources were read on 2026-12-20.

| Fact | Source (updated) |
|---|---|
| "Qualifying income is your total income from self‑employment and property", "the amount before expenses (also known as turnover)" | [Work out your qualifying income](https://www.gov.uk/guidance/work-out-your-qualifying-income-for-making-tax-digital-for-income-tax) (11 September 2026) |
| Jointly owned property: "Your share of the property income will count towards your qualifying income." | same |
| Thresholds: £50,000 (2024-25 income) from 6 April 2026; £30,000 (2025-26) from 6 April 2027; £20,000 (2026-27) from 6 April 2028 | [Check if you're eligible](https://www.gov.uk/guidance/check-if-youre-eligible-for-making-tax-digital-for-income-tax) (26 March 2026) |
| "If you have one or more properties in the UK, they are legally treated as one 'UK property business'" | [Create digital records](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/create-digital-records) (18 November 2026) |
| Foreign property: "You must create separate digital records: for each individual foreign property you receive income from"; all foreign properties are "one 'foreign property business'" | same |
| Records hold the "amount; date when the income was received or expenses incurred; category" | same |
| Under £90,000: "total UK property turnover of less than £90,000 (this also applies if you are a landlord that jointly lets a property)"; "you only need to record whether a transaction is income or an expense. If it is an expense, record whether the expense is for a restricted finance cost." | same |
| "If your turnover reaches £90,000, you will need to categorise all digital records for that income source in full"; "If you're unsure … you should categorise your digital records in full detail." | same |
| "The turnover threshold does not apply to foreign property income." | same |
| Joint lets: "You only need to create digital records that relate to your share of income and expenses"; income: "one digital record" for the share in each update period; expenses: "one digital record (a single entry) for each category of property expense that was incurred during a tax year" | same; [Digital record-keeping notice](https://www.gov.uk/government/publications/digital-record-keeping-notice-for-making-tax-digital-for-income-tax/making-tax-digital-for-income-tax-digital-record-keeping-notice) (27 March 2026) |
| Joint lets in updates: "property income and expenses" or "property income only"; expenses left out go in when you resend "your fourth quarterly update before you submit your tax return" | [Send quarterly updates](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates) (18 November 2026) |
| An update goes "every 3 months for each self-employment and property business you have"; standard or calendar update periods | same |
| UK property categories, income: "Total rent", "Other income from property", "Premiums for the grant of a lease", "Reverse premiums and inducements" | [Update notice](https://www.gov.uk/government/publications/update-notice-for-making-tax-digital-for-income-tax/making-tax-digital-for-income-tax-update-notice), section 2.1 (27 March 2026) |
| UK property categories, expenses: "Rent, rates, insurance and ground rents", "Property repairs and maintenance", "Non-residential property finance costs", "Residential property finance costs", "Residential finance costs brought forward", "Legal, management and other professional fees", "Costs of services provided, including wages", "Travel expenses", "Other allowable property expenses" | same |
| Foreign property categories: "Total rents and other receipts", "Premiums for the grant of a lease", "Allowable property expenses (rent, repairs, legal fees, cost of services provided)" | same, section 2.2 |
| Furnished holiday lettings: "The furnished holiday lettings rules cease to apply in tax years commencing on or after 6 April 2025 for Income Tax" | [PIM4165](https://www.gov.uk/hmrc-internal-manuals/property-income-manual/pim4165) (21 May 2026) |

What follows for the DIYA-GL book:

1. A landlord files two property businesses at most: one UK property business and one foreign property business. A sole trader who also lets property files a self-employment update and a property update each quarter.
2. Furnished holiday lettings need no accounts. Cumulative updates start in 2025-26, after the rules ended. Submit's dated-model pages (2024-25 and earlier, `ukFhlProperty`, `foreignFhlEea`; `submit:app/functions/hmrc/hmrcItsaUkPropertyPeriodPost.js:198-199`, `submit:web/public/hmrc/itsa/ukPropertyPeriod.html:96-100`) keep their typed fields on ci.
3. **The £90,000 rule.** Below £90,000 of UK property turnover, the book needs two kinds of line: income and expense. Residential finance costs stay a third kind. The update then sends one total of expenses. At £90,000 or more, every line takes its full category.
4. Foreign property needs a record per property, so a foreign line names its property. In 2025-26 HMRC takes foreign figures by country; from 2026-27, by HMRC's property id (`submit:app/functions/hmrc/hmrcItsaForeignPropertyPeriodPost.js:135-136`).
5. A joint let needs only the person's share. The book holds the share, never the whole property's figures.

Named unknowns:

- Whether HMRC's UK property period accepts `consolidatedExpenses` beside `residentialFinancialCost`. gov.uk keeps finance costs separate below £90,000. The library refuses the pair today (`app/lib/derivations/uk-property.js:159-162`); Submit's form allows `consolidatedExpenses` with `residentialFinancialCostsCarriedForward` only (`submit:web/public/lib/uk-property-period-fields.js:239`). PRA2 checks against the HMRC sandbox first.
- Whether foreign property may send one total of expenses. "The turnover threshold does not apply to foreign property income" reads two ways. PRA3 checks first.

## What exists today

| Place | Fact |
|---|---|
| `app/lib/derivations/uk-property.js:21-55` | `deriveUkPropertyPeriod` and `deriveUkPropertyAnnual` read accounts tagged `diya-gl:ukPropertyField` with HMRC's dotted field names. A field with no posting is omitted. A Company book is refused (:82-88) |
| `web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-book-v4.schema.json:2409` | The tag is an enum of the derivation's fields. `accountDefinition` takes no other property (`additionalProperties: false`) |
| `app/test/derivations-uk-property.test.js:36-64` | The test landlord book: a Self Employed book whose chart is only property accounts, on trade codes (4000 rent, 5400 repairs, 5900 boiler) |
| `submit:mcp/test/fixtures/landlord-uk-property*/` | Three Submit fixtures of the same kind ("Hollis Lettings"), used by `booksImport.browser.test.js:581-695`, `mcp/test/itsa-tools.test.js` and `web/unit-tests/books-bundle.test.js` |
| `app/lib/diya-gl-new-book.js:19-118` | The new-book charts of `bst` and `se` hold no property account |
| `app/lib/diya-gl-loader.js:371-405` | `diyaGlToScenario` keeps only lines on accounts in the product's code maps (`scenario-extractor.js:214`, `:682-703`). A line on any other code reaches no trade figure and no package cell |
| `app/lib/derivations/vat-return.js:279-283` | The VAT return reads the same code maps, so a line on a code outside them reaches no box |
| `app/lib/derivations/itsa.js` | The self-employment update reads the calculators, which read the filtered lines. A property account on a trade code (as the test book has) counts in trade turnover |
| `app/lib/calculators/bst.js:226` | The Basic Sole Trader tax estimate adds other income of nil; a book's tax view leaves property profit out |
| `app/data/roundtrip-unrepresentable.json` | The Basic Sole Trader Sales tab totals all income in one column (F). Neither template has a property column (`app/templates/se/se-guide.md:292-310`, `app/templates/bst/bst-guide.md:486-503`) |
| `app/lib/diya-gl-edits.js` | No edit adds an account to a chart; `changeLineAccount` (:348) moves a line between declared accounts |
| `public/products/se.js:1800` | `submitActivities: ["vat", "itsa-quarterly", "itsa-annual"]`; `bst.js:833` has none; no product has a property view |
| `submit:web/public/widgets/books-import.js:357-372`, `:380`, `:424`, `:1425-1426` | The UK property period and annual fill from a file; rent-a-room fields have no tag; no `#books=` kind for property |
| `submit:mcp/lib/itsa-tools.js:201-226`; `submit:mcp/lib/hosted-tools.js:46-47` | `derive_uk_property_period` and `derive_uk_property_annual`, hosted on every environment except prod (the prod list, :117, has no Income Tax tool) |
| `submit:web/public/lib/foreign-property-fields.js:28-106` | The foreign property form fields; no derivation feeds them (NMK13) |

Where a landlord keeps property today in the packages: in the trade columns. Rent goes in as a sale (Self Employed code A, Basic Sole Trader column F) and costs under premises (P) or repairs (M or R). A package read into a DIYA-GL book then holds rent as trade turnover. The UK property fill on Submit finds no tagged account and fills nothing ("no posting on a UK property account falls in the period", `uk-property.js:163`). So route 1 of the NMK plan (a spreadsheet) has no property figures to give.

## The accounts and tags

Property accounts take their own code block. The block is outside every trade code map, so a property line stays out of the trade profit and the trade update by the filter that exists (`diya-gl-loader.js:397-405`). The tag names the HMRC field. A tag on a trade code is refused (PRA1's check), because the trade figures would count the line too.

Names are HMRC's category labels from the update notice, so the person sees the words of the return.

**UK property, sales journal**

| Code | Name | Tag `diya-gl:ukPropertyField` | Sent in |
|---|---|---|---|
| 4100 | Total rent | `income.periodAmount` | period |
| 4101 | Premiums for the grant of a lease | `income.premiumsOfLeaseGrant` | period |
| 4102 | Reverse premiums and inducements | `income.reversePremiums` | period |
| 4103 | Other income from property | `income.otherIncome` | period |
| 4104 | Tax taken off rent | `income.taxDeducted` | period |
| 4105 | Rent a room: rents received | `income.rentARoom.rentsReceived` (new) | period |
| 4106 | Private use adjustment | `adjustments.privateUseAdjustment` | annual |
| 4107 | Balancing charge | `adjustments.balancingCharge` | annual |

**UK property, purchases journal**

| Code | Name | Tag `diya-gl:ukPropertyField` | Sent in |
|---|---|---|---|
| 6500 | Rent, rates, insurance and ground rents | `expenses.premisesRunningCosts` | period |
| 6501 | Property repairs and maintenance | `expenses.repairsAndMaintenance` | period |
| 6502 | Non-residential property finance costs | `expenses.financialCosts` | period |
| 6503 | Residential property finance costs | `expenses.residentialFinancialCost` | period |
| 6504 | Legal, management and other professional fees | `expenses.professionalFees` | period |
| 6505 | Costs of services provided, including wages | `expenses.costOfServices` | period |
| 6506 | Travel expenses | `expenses.travelCosts` | period |
| 6507 | Other allowable property expenses | `expenses.other` | period |
| 6508 | Property expenses (one total, under £90,000) | `expenses.consolidatedExpenses` | period |
| 6510 | Replacing domestic items | `allowances.costOfReplacingDomesticItems` | annual |
| 6511 | Property plant and machinery | `allowances.annualInvestmentAllowance` | annual |
| 6512 | Zero-emission cars for the property business | `allowances.zeroEmissionsCarAllowance` | annual |

**Foreign property** (new tag `diya-gl:foreignPropertyField`, Submit's foreign form names)

| Code | Name | Tag `diya-gl:foreignPropertyField` |
|---|---|---|
| 4150 | Foreign rents and other receipts | `income.rentIncome.rentAmount` |
| 4151 | Foreign premiums for the grant of a lease | `income.premiumsOfLeaseGrant` |
| 4152 | Other foreign property income | `income.otherPropertyIncome` |
| 4153 | Foreign tax taken off or paid | `income.foreignTaxPaidOrDeducted` |
| 4154 | UK tax taken off foreign rent | `income.specialWithholdingTaxOrUkTaxPaid` |
| 6550 to 6557 | The eight itemised expenses of 6500 to 6507, for foreign property | `expenses.<the same names>` |
| 6560 | Replacing domestic items, foreign property | `allowances.costOfReplacingDomesticItems` |

**The property register** (new in the book schema)

`diya-gl:properties` is a list. Each entry holds `propertyRef` (the book's own key), `name`, `location` (`uk` or `foreign`), `countryCode` (ISO 3166 alpha-3, foreign only), `hmrcPropertyId` (foreign, from 2026-27, from Submit's foreign property details), `jointlyLet` and `share` (a fraction, shown only). A line takes `diya-gl:propertyRef` (new in the lines schema). A foreign property line must carry it. A UK line carries it only for a joint let, so the update can hold back that property's expenses to the fourth update.

Left out: the property income allowance, non-resident landlord, rent-a-room jointly let and the rent-a-room amount claimed. They are elections and facts, so they stay on the form (`uk-property.js:58-65`). The residential finance costs brought forward is last year's figure; it stays typed until a roll forward carries it (decision 6).

## How each part uses them

| Part | Today | After this plan |
|---|---|---|
| New DIYA-GL book (`buildNewBook`, diya-gl.co.uk, MCP `new_book`) | Trade chart only | A question "Do you let property? In the UK / Abroad / No". A yes adds the UK block, the foreign block or both, and an empty register (PRA1, PRA5) |
| An existing DIYA-GL book | No way to add an account | "Add property accounts" on diya-gl.co.uk and an `addPropertyAccounts` edit with undo (PRA5) |
| Full book on diya-gl.co.uk | No property view | A Property view: the register, the lines by category and property, the UK and foreign figures for each update period, the year's profit, and "File with DIY Accounting Submit" (PRA5; DGU17 and NMK10 give the button) |
| Quick entry (NMK10 `summary=uk-property`) | Rows on trade codes (NMK plan, rows table at its lines 299-309) | Rows on 4100 to 4107 and 6500 to 6512. Below £90,000: three rows (income, expenses, residential finance costs). Joint lets: one income row per property per quarter, expense rows once a year |
| Package (Self Employed, Basic Sole Trader) | Rent mixed into trade columns | The package does not carry property lines (decision 3). "Download as a spreadsheet package" names the property lines it leaves out; the round-trip report lists them (PRA4) |
| Submit's UK property forms | Fill from a file with trade-code tags | Fill from the new block, rent-a-room included; the `uk-property` hand-off kind (NMK10); read-only fields (NMK11) |
| Submit's foreign property forms | Typed | Fill per country or property from `deriveForeignPropertyPeriod` (PRA3), Submit side in NMK13 |
| Hosted connector | `derive_uk_property_*` off prod | The same tools over the new block; `new_book` takes the property answer; `chart` prints the tags (PRA6) |
| VAT return of a VAT-registered Self Employed book | A property line reaches no box | A property line reaches the boxes by its own tax code, as any sale or purchase does (PRA2) |

## The derivations

| Function | Change | Task |
|---|---|---|
| `deriveUkPropertyPeriod` | Reads only tags on property codes. Adds `income.rentARoom.rentsReceived`. Holds back the expenses of a joint let that the register marks "expenses at the year end" until the fourth period ends. Warns when the year's UK property income reaches £90,000 and a line sits on 6508. Pairs 6508 with 6503 if the sandbox check allows it | PRA2 |
| `deriveUkPropertyAnnual` | Reads 4106, 4107 and 6510 to 6512 | PRA2 |
| `deriveForeignPropertyPeriod`, `deriveForeignPropertyAnnual` (new) | Sum by `propertyRef`; group by `countryCode` for 2025-26 and by `hmrcPropertyId` from 2026-27; refuse a foreign line with no property | PRA3 |
| `deriveItsaQuarterlyUpdate`, `deriveItsaAnnualSubmission` | No change: the code filter keeps property out. A test proves it on a mixed book | PRA2 |
| `deriveVatReturn` | Takes property lines into the boxes by tax code | PRA2 |
| Profit and tax views | A property profit line on the book's views. Whether the tax estimate adds it is decision 5 | PRA5 |

## Tests

| Test | What it proves | Task |
|---|---|---|
| `app/test/derivations-uk-property.test.js`, rewritten | Each field from the new block; a tag on a trade code refused; rent-a-room; joint expenses held to the fourth period; the £90,000 warning | PRA1, PRA2 |
| A mixed-book test (trade and UK property in one Self Employed book, one Basic Sole Trader book) | Trade turnover and the self-employment update leave rent out; the property update leaves trade out; the VAT boxes take both | PRA2 |
| `app/test/derivations-foreign-property.test.js` (new) | Per country in 2025-26, per property from 2026-27; a line with no property refused | PRA3 |
| `app/test/diya-gl-package.test.js`, the round-trip suites | Book to package to book keeps every trade figure; the report names each property line left out | PRA4 |
| A browser test on diya-gl.co.uk | New book with property, "Add property accounts", the Property view, undo | PRA5 |
| Submit `booksImport.browser.test.js`, `mcp/test/itsa-tools.test.js`, `books-bundle.test.js` | The fixtures on the new codes fill the same figures | PRA6 |

## Risks

| Risk | Likelihood | Impact | What reduces it |
|---|---|---|---|
| Rent counts twice: as trade turnover and as property income | Certain on a book tagged on trade codes, as the test books are | High: wrong trade profit and wrong update | Own code block; the check refuses a tag on a trade code (PRA1) |
| A landlord downloads the package and loses the property lines | Medium | High: the records in the spreadsheet are short | The download names the lines it leaves out; the book stays the record (PRA4) |
| A spreadsheet subscriber who lets property has no route | Certain until a template changes | Medium | The quick entry (NMK10) and "Add property accounts" (PRA5); decision 3 (b) |
| The one-total form is used at £90,000 or more | Low | Medium: the update is refused | The £90,000 warning; the quick entry asks the question first |
| HMRC refuses `consolidatedExpenses` with residential finance costs | Unknown | Medium | PRA2 checks against the sandbox first |
| A foreign property with no HMRC property id from 2026-27 | Medium | Medium: the update cannot name it | The register holds `hmrcPropertyId`; Submit's details page gives it (NMK13) |
| The tax estimate on the book's views understates a landlord's tax | Certain today | Low: Submit's tax calculation is HMRC's | A property profit line; decision 5 |
| A schema change breaks older DIYA-GL books | Low | High | New fields are optional; the v4 schema tests and the format version (`diya-gl-v4.js`) |
| New account names need Welsh | Certain | Medium | Each account carries `diya-gl:labels.cy`, reviewed in PRA1 |

## Tasks

| Task | What | Repository | Model | Size | After |
|---|---|---|---|---|---|
| PRA1 | The property code blocks, the tags, the register, the check, the new-book option; migrate the test books | spreadsheets | Opus | ~10 files | — |
| PRA2 | UK property derivations on the new block; VAT and trade tests on a mixed book | spreadsheets | Opus | ~6 files | PRA1 |
| PRA3 | Foreign property derivations (the library half of NMK13) | spreadsheets | Opus | ~6 files | PRA1 |
| PRA4 | The package leaves property out and says so | spreadsheets | Sonnet | ~5 files | PRA1 |
| PRA5 | diya-gl.co.uk: the property question, "Add property accounts", the register form, the Property view | spreadsheets | Opus | ~10 files | PRA2, DGU1, DGU4 |
| PRA6 | Submit and the connector on the released library: fixtures, rent-a-room fill, `new_book`, tool text | submit | Sonnet | ~10 files | a diya-gl release with PRA1 to PRA3 |
| PRA7 | A landlord example DIYA-GL book for tests, the guide and videos | both | Sonnet | ~5 files | PRA2, PRA3 |
| PRA8 | Docs: the diya-gl README, `diya-gl-docs.md`, the help page and the Self Employed and Basic Sole Trader guides | spreadsheets | Sonnet | ~5 files | PRA4, PRA5 |

Order:

1. PRA1.
2. PRA2, PRA3 and PRA4 side by side.
3. A diya-gl npm release (the `package-updates` skill), then PRA6.
4. PRA5 in the `shell.js` sequence after DGU1 and DGU4.
5. PRA7, then PRA8.
6. NMK10's property rows, NMK11's property fields and NMK13's Submit half use what lands.

### Task entries

- **PRA1. The property accounts.** Add `app/lib/property-accounts.js` with the UK and foreign blocks above, names and Welsh labels. `buildNewBook` takes `property: ["uk", "foreign"]`. Add the 41xx and 65xx codes to `account-classes.js`, so export finds a chart table (`xlsx-exporter.js:2361`). Schema v4: `diya-gl:foreignPropertyField`, `income.rentARoom.rentsReceived` in the UK enum, `diya-gl:properties` in the book, `diya-gl:propertyRef` in the lines. Add the check `book-property-tag-on-trade-code` to `app/lib/book-checks.js`, and `book-property-ref-missing` for a foreign line. Move the test landlord book and the three Submit fixtures' source to the new codes. **Files:** `app/lib/property-accounts.js` (new), `app/lib/diya-gl-new-book.js:19-208`, `app/lib/account-classes.js`, `app/lib/book-checks.js`, the three v4 schema files, `app/test/derivations-uk-property.test.js`, `app/test/diya-gl-new-book.test.js`. **Proof:** the schema enum test (`derivations-uk-property.test.js:110-113`) on both tags; a new book with property passes every check; a tag on 4000 fails the new check.
- **PRA2. UK property derivations.** As the derivations table says. **Check first:** HMRC sandbox, a UK property cumulative period with `consolidatedExpenses` and `residentialFinancialCost`; the cash basis rule for a property business against DGU21. **Files:** `app/lib/derivations/uk-property.js`, `app/lib/derivations/vat-return.js:279-283`, `app/test/derivations-uk-property.test.js`, a new `app/test/derivations-property-mixed-book.test.js`, `diya-gl/README.md:290-317`. **Proof:** the tests in the Tests table; `npm test` in spreadsheets.
- **PRA3. Foreign property derivations.** `app/lib/derivations/foreign-property.js` (new), exported from `derivations/index.js`. Shapes follow Submit's foreign body (`submit:app/lib/foreignPropertyBody.js`). **Check first:** whether foreign property may send one total of expenses. **Proof:** the foreign test per tax-year model.
- **PRA4. The package and property.** The loader filter stays. `write-workbook.js` and the browser's "Download as a spreadsheet package" (`public/shell.js:4060-4064`) list the property lines left out, by account and count. `roundtrip-unrepresentable.json` gains a `property` lines entry for `se` and `bst`. **Proof:** a book with property writes a package with no error; the package's trade figures equal the book's; the report names each property line.
- **PRA5. Property on diya-gl.co.uk.** The question in DGU4's new-book form; "Add property accounts" through `public/edits.js` with undo; the register form (add, rename, mark joint, set the country); the Property view with the update periods and the filing button. **Files:** `public/shell.js`, `public/products/se.js`, `public/products/bst.js`, `public/edits.js`, `app/lib/diya-gl-edits.js` (`addPropertyAccounts`), a new browser test. **Proof:** the browser test; `visual-review` of the view at 1440, 390 and 320 wide; axe passes.
- **PRA6. Submit on the new library.** Move `submit:mcp/test/fixtures/landlord-uk-property*/` to the new codes. Fill the rent-a-room rents from the book (`books-import.js:357-372`). `new_book` on the connector takes the property answer; `derive_uk_property_*` descriptions name the DIYA-GL book and the property accounts. Customer wording per submit `CLAUDE.md`. **Proof:** `npm test`; the Income Tax simulator suites.
- **PRA7. A landlord example.** A sole trader who also lets a flat in the UK, has a joint let and lets one property abroad, as a DIYA-GL book under `examples/` and in `scripts/example-books.json`. Submit's fixtures and the `itsa-uk-property-year` and foreign property video scripts (NMK14) use it. **Proof:** the example opens on diya-gl.co.uk with no check failure; each derivation answers from it.
- **PRA8. Docs.** The README sections of the four derivations; `diya-gl-docs.md` for the tags and the register; the help page; a "Property income" section in the Self Employed and Basic Sole Trader guides that says the package does not carry property and points to the DIYA-GL book. **Proof:** the guide anchors and help tests pass.

### Overlaps with other plans

| PRA | Other task | Plan | What to do |
|---|---|---|---|
| PRA1 | NMK10, the UK property rows of the summary entry | `PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md` | NMK10's property rows use PRA1's codes in place of the rows table at that plan's lines 299-309. NMK10's property part runs after PRA1 |
| PRA2 | NMK11, UK property fields read-only | same | Rent-a-room rents move to "from records" after PRA2. The brought-forward finance cost stays typed (decision 6) |
| PRA3 | NMK13, foreign property from a DIYA-GL book | same | PRA3 is NMK13's library half (decision 4). NMK13 keeps the Submit pages, the hand-off kind and the property details lookup |
| PRA6, PRA7 | NMK12, NMK14 | same | Income Tax property tests and videos use PRA7's example |
| PRA5 | DGU1, a saved record per DIYA-GL book | `PLAN_PRODUCT_DIYA_GL_USABILITY.md` (mako) | PRA5 runs after DGU1 |
| PRA5 | DGU4, kind of business first | same | The property question is one more field of DGU4's form |
| PRA5 | DGU14, names; DGU15, no dead forms | same (narwhal) | Property names follow DGU14; the Property view shows only when the book has property accounts |
| PRA5 | DGU17, the filing step | same (narwhal) | The Property view's button opens DGU17's step with the period chosen |
| PRA2 | DGU21, the cash basis | same | PRA2 checks the property cash basis beside DGU21's change |
| PRA2 | DGU22, journals | same (olive) | The private use adjustment and the balancing charge go in as DGU22 journals on 4106 and 4107 |
| PRA4 | `PLAN_PRODUCT_SPREADSHEETS_SPRUCE_UP.md` | — | A property tab in the templates goes there if decision 3 is (b) |

## Decisions for the operator

1. **Codes or tags alone.** (a) A property code block (4100 to 4154, 6500 to 6560), as above. (b) Any code, with the trade, VAT and package code paths taught to skip a tagged account. Recommended (a): the code maps decide every trade, VAT and package figure, and a package round trip loses the tag, which in (b) puts rent back into trade turnover.
2. **Property accounts in every new book, or on request.** (a) Only when the person answers yes, or adds them later. (b) In every new Self Employed and Basic Sole Trader book. Recommended (a): twenty accounts that a trader does not use crowd every account list.
3. **The package.** (a) The DIYA-GL book alone carries property; the package leaves it out and says so (PRA4). (b) Also a property tab in the Self Employed and Basic Sole Trader templates, in `PLAN_PRODUCT_SPREADSHEETS_SPRUCE_UP.md`. Recommended (a) now; (b) asks for template work and a reconciliation for each product.
4. **NMK13's library half.** (a) PRA3 builds it, and NMK13 keeps Submit's pages. (b) NMK13 keeps all of it and uses PRA1's accounts. Recommended (a): one plan owns the property derivations.
5. **The tax estimate on the book's views.** (a) Show the property profit as its own line only. (b) Add it to the Self Employed and Basic Sole Trader tax estimates, with the residential finance cost credit. Recommended (a) first: HMRC's own calculation in Submit gives the tax.
6. **The residential finance costs brought forward.** (a) Typed on Submit's form, labelled "Not from your records". (b) Carried by the roll forward from last year's DIYA-GL book. Recommended (a) now and (b) with the roll forward's next change.
7. **The Taxi Driver product.** The taxi chart leaves 4100 and 6500 free (`diya-gl-new-book.js:40-58`). (a) Self Employed and Basic Sole Trader only, as the operator answered. (b) Taxi Driver as well, at no extra code. Recommended (a) until a taxi driver asks.
