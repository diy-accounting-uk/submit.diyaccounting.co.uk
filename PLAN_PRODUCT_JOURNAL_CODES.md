<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_PRODUCT_JOURNAL_CODES

Status: held off the board by the operator (2026-12-15). JNL1 and JNL2 live in this plan only and start on the operator's word. The operator agreed the long codes below.

## Operator assertions (verbatim)

> I want you to work with me on a new design and then board a task for it but don't start it yet. Instead of entering a number I want to pick from a drop like in the same way that the sale category works and this populates a category specific column which is totalled at the top, then the trial balance needs to use that code to locate the values it need to apply rather than journals carrying the row number of trial balance. (operator, 2026-12-15)

> short codes, For the journal redesign task we shall change diya-gl to read and write the human meaninful journal codes. I also want you to propose human meaningful long codes for another task which we'll use to update diya-gl. (operator, 2026-12-15)

> yes and actually for both these journal tasks, keep them off the board  and in PLAN_PRODUCT_JOURNAL_CODES (operator, 2026-12-15)

> "Twelve month rows" (operator, 2026-12-15), to "How should the journal category totals reach the trial balance's twelve months?"

## Today

`Financialaccounts.xlsx` > `Journals` (Company package): rows 5 to 304 take A date, B reference, C account number, D debit, E credit, F reason, G reverse on. H5 is `=IF(C5="","",VLOOKUP(C5,$L$5:$M$60,2,FALSE))`, the trial balance row from the table in L and M (43 accounts, numbers only, no names). Each month block of `TrialBalance` sums `Journals!J` by that row and the month in I (`TrialBalance!N85 = SUMIFS(Journals!$J$5:$J$304,Journals!$H$5:$H$304,85,Journals!$I$5:$I$304,1)`). The numbers are DIYA-GL's chart (`app/lib/posting-rules.js`, `app/lib/journal-accounts.js`, `journalTrialBalanceRow` in `app/lib/calculators/ltd.js` line 184), and one number can mean different accounts in different products (5801 is charitable donations in the Company journal table and insurance in the Self Employed chart, `app/lib/cheese-shop.js` line 338).

The Sales sheet's pattern: E5:E300 is a dropdown of the code row `$O$4:$U$4`; each category column holds `=IF(E5="a",H5," ")`; row 3 names the category; row 1 totals the column; `TrialBalance` reads the total.

## JNL1: Journals by short code (spreadsheets, diya-gl)

1. Column C is a dropdown of the short codes in the code row of the category columns. The L:M table and column H go.
2. One category column per journal code (the table below). Above the entries each column holds twelve month total rows, one per month of the year from `Admin`'s year start, each `=SUMIFS(<the column's entries>,<the month column I>,<month>)`; then the year total, the name and the code. The entry rows move down below them, and each entry cell is `=IF($C<row>=X<code row>,$J<row>," ")`.
3. `TrialBalance` gains a journal code column. Each month's journal cell finds its category column by that code and reads that month's total row: `=INDEX(Journals!<month total rows>,<month>,MATCH(<code>,Journals!<code row>,0))`. No journal line carries a trial balance row. (Monthly totals: twelve month rows, the operator's choice of 2026-12-15, over a year total summed by date.)
4. A check cell per column: its year total equals its twelve month rows, and equals the twelve month journal cells of its `TrialBalance` row.
5. diya-gl writes the short code into column C (`app/lib/xlsx-exporter.js`) and reads it back to its account; `journalTrialBalanceRow` becomes a code map. Two DIYA-GL accounts that land on one row (5800 and 5803 on row 80) share the code LP; a read of LP gives 5800.
6. Proof: the Company fixtures' journals round-trip (book to workbook to book) with no change; the trial balance and the published accounts of every Company fixture are unchanged; the Excel sweep is clean; a diya-gl release.

## The codes

Short codes are JNL1's (unique within Journals; the bank codes kept where a bank code exists). Long codes are JNL2's, agreed by the operator.

| TB row | Account | Name | Short | Long |
|---|---|---|---|---|
| 20 | 1300 | Trade debtors | DR | trade-debtors |
| 21 | 1350 | Prepayments and accrued income | PA | prepayments-and-accrued-income |
| 27 | 2350 | Accruals and deferred income | AC | accruals-and-deferred-income |
| 28 | 2100 | Trade creditors | CR | trade-creditors |
| 29 | 2150 | Net wages due | NW | net-wages-due |
| 30 | 2160 | Deductions from wages due | WD | wage-deductions-due |
| 31 | 3200 | Dividends | DV | dividends |
| 32 | 2410 | CIS liability | RC | cis-liability |
| 33 | 2200 | VAT liability | RV | vat-liability |
| 34 | 2400 | PAYE and NI liability | RP | paye-and-ni-liability |
| 37 | 1400 | Long term debtors | LDR | long-term-debtors |
| 38 | 2700 | Provisions for liabilities | PRV | provisions-for-liabilities |
| 39 | 2500 | Directors loan account | DL | directors-loan-account |
| 40 | 2600 | Long term creditors | LCR | long-term-creditors |
| 43 | 3100 | Retained earnings | RE | retained-earnings |
| 44 | 3300 | Capital reserves | CAP | capital-reserves |
| 53 | 4000 | Sales product A | SA | sales-product-a |
| 54 | 4001 | Sales product B | SB | sales-product-b |
| 55 | 4002 | Sales product C | SC | sales-product-c |
| 56 | 4003 | Other income | OI | other-income |
| 57 | 4004 | Investment grants received | IG | investment-grants-received |
| 60 | 5000 | Purchases of stock and materials | STK | stock-and-materials |
| 61 | 5001 | Subcontractors | SUB | subcontractors |
| 62 | 5002 | Other direct costs | ODC | other-direct-costs |
| 65 | 5101 | Casual wages (non-PAYE) | CW | casual-wages |
| 66 | 5100 | Directors wages | DW | directors-wages |
| 68 | 5200 | Rent and rates | RR | rent-and-rates |
| 69 | 5201 | Light and heat | LH | light-and-heat |
| 70 | 5300 | Distribution and transport | TR | distribution-and-transport |
| 71 | 5301 | Equipment, tools and plant hire | EH | equipment-hire |
| 72 | 5400 | Repairs and maintenance | RM | repairs-and-maintenance |
| 73 | 5401 | Consumable materials | CM | consumable-materials |
| 74 | 5500 | Advertising and promotion | AD | advertising |
| 75 | 5501 | Telephone, postage and stationery | TPS | telephone-postage-and-stationery |
| 76 | 5600 | Travel and hotels | TH | travel-and-hotels |
| 77 | 5601 | Motor vehicle expenses | MV | motor-expenses |
| 78 | 5700 | Insurance | IN | insurance |
| 79 | 5701 | Leasing charges | LE | leasing-charges |
| 80 | 5800 | Legal and professional fees | LP | legal-and-professional |
| 80 | 5803 | Interest payable (shown with legal and professional) | LP | interest-payable |
| 81 | 4005 | Bad debts written off | BD | bad-debts-written-off |
| 84 | 5801 | Charitable donations | DON | charitable-donations |
| 85 | 5802 | Goodwill written off | GW | goodwill-written-off |
| 90 | 5502 | Business entertainment | ENT | business-entertainment |

## JNL2: long codes in diya-gl

DIYA-GL books name an account by number (`accountMainID`) today, and some accounts already have long ids (`paye-wages`, `loss-on-disposal`, `depreciation`, `bank-charges` in `app/lib/account-classes.js`). JNL2 gives every account of every product chart a long code in the same kebab-case form, the column above for the Company journal accounts and the same rule for the rest (for example `land-and-buildings` for 0000, `current-account` for 1200, `corporation-tax-liability` for 2300, `share-capital` for 3000). One long code means one account in every product, which removes the clash of 5801. The book format reads the old numbers for a migration release and writes long codes; the TOML, the MCP tools and the exporter use long codes. Proof: every fixture and ladder book reads, converts and round-trips; the published accounts and the tax figures of every fixture are unchanged.
