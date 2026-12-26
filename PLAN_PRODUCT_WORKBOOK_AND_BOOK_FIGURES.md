<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wrong or unclear figures in the workbooks and the DIYA-GL books

## Operator assertions (verbatim)

> Put these UKF49 + UKF64 + UKF19 UKF55 + UKF63 on the board. Pull these out of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new plans groups by functional area and move them to UKF19: "3. Product extensions" "4. Income Tax and practices (not on prod yet)". drop UKF69. Then origanise the remainder of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new named plans in here (~/projects/diy-accounting-limited/submit.diyaccounting.co.uk) (operator, 2026-12-26)

## Status

A figure, a box number or a date that a customer reads and that is wrong or unclear. Opened 2026-12-26 with 8 tasks from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md`, most valuable to a customer first. Wave set `xeric` (`WAVE_SET_XERIC.md`, defined 2026-12-26) names the tasks that it takes. A task goes on `NEXT.md` when it is dispatched. The text of each task is the note as its wave set wrote it: read the code again before a task starts. A file under `target/venture/` is on the operator's Mac.

## Tasks

### Workbook changes: each needs the operator's yes to the exact cells

The exact cells of UKF39, UKF40, UKF46 and UKF54, and what the code says of UKF72 and UKF75, are in "Workbook cells" of `WAVE_SET_XERIC.md`.

- [ ] **UKF46. The Basic Sole Trader workbook claims 18% on a car over 50g/km.** A workbook change. The rate is 6%, so a £10,000 car claims £1,800 in place of £600. The workbook has no special rate row; the Self Employed one has. From walrus's CAR1 the page says so when such a car is typed, and names the Self Employed book. **Waits on**: the operator's yes to the exact cells. **Source**: fusion's report, 2026-12-26. **Owner**: Claude Code. **Model**: Opus. **Repository**: spreadsheets.
- [ ] **UKF72. The Self Employed workbook shows two tax figures for one year.** Found by linden, on se-latest. `Profit & Loss Account!B44` "Income Tax & NI Liability" is 41,708.80 and `Income Tax!E18` is 46,165.42. B44 reads `Profit Forecast!C46`, whose taxable profit is 117,774.52 for 122,252.94, and the forecast has no line for the transition profit. A change of a workbook, so it needs the operator's yes. Two headings beside it: the Basic Sole Trader's short pages say "below £90000" at a turnover of 409,180, and "PAYMENTS ON ACCOUNT" is cut on the Taxi Driver's draft tax calculation.
- [ ] **UKF39. The Company workbook takes no more off a pool than a sold asset cost.** A workbook change, from wave set `venture`'s WCT1. CAA 2001 s.62 caps what a sale takes off a capital allowances pool at the asset's cost; `Schedule` column Z of `Fixedassets.xlsx` takes all the proceeds. A van that cost £5,000, with a tax value of £3,000, sells for £6,000: the workbook gives a tax of £23,545 where £23,280 is right. The Company Tax Return that Submit files has the cap already. The cells are `Schedule!Z14:Z107` on the asset rows (`MIN(V,E)` in place of `V`), and the proceeds in R and in `CorporationTax!I101`. It needs the operator's yes to the exact cells before it starts. **Repository**: spreadsheets.
- [ ] **UKF54. The Company workbook's CT600 sheet has the box numbers of the old form.** `Financialaccounts.xlsx`, sheet CT600: turnover is box 1, trading profits box 3 and profits before deductions box 21. Today's CT600 (version 3) has 145, 155 and 235, as `CT600_BOX_ROWS` in Submit's `web/public/lib/ct600-fields.js` has them. The line at box 6 reads "gains from ono-trading loan relationships", for "non-trading". The figures are right. A person who copies them into the form finds no such box. It changes a workbook, so it needs the operator's yes to the exact cells, with UKF39, UKF40 and UKF46. **Source**: the review of `manual-company`, run 51928735963, 2026-12-26. **Model**: Sonnet. **Repository**: spreadsheets.
- [ ] **UKF75. Two boxes of a taxi driver, by HMRC's notes.** Found by husky, SA103F Notes 2026. A taxi or minicab driver's fuel goes in box 17, cost of goods; the Taxi Driver workbook and both products put it in box 20, car, van and travel expenses. `other-business-income` is turnover in a Basic Sole Trader book and other business income in a Taxi Driver book. No total moves in most records; the taxable profit moves in a loss year, and the allowable expense moves where the vehicle has a private share. The study with the exact cells is `../private.diyaccounting.co.uk/engineering/submit/evidence/xeric/UKF75_STUDY.md`; it needs the operator's yes.
- [ ] **UKF40. The sole trader workbook's boxes 5 and 6 name the right dates.** A workbook change, a wording of two cells. They say "started after 6 April 2026" and "ceased before 5 April 2027"; HMRC's SA103S says after 5 April and before 6 April, so each is one day out. Every year's package has the same words with its own dates. It needs the operator's yes to the exact cells before it starts. **Repository**: spreadsheets.

### The engine and the reports

- [ ] **UKF73. Box 1 and the tax on an asset sale can turn on the order of a book's lines.** Found by pebble, `target/venture/ref/order.mjs`; the same before the long codes. Find which sale takes which asset, and the rounding of box 1, when two lines of one day change places.
- [ ] **UKF70. A sale in a Taxi Driver book on another account than fares.** Found by fusion. The workbook holds it as a fare and reads it back so, while the report leaves it out of turnover (sales-product-c, other-income, investment-grants-received, bad-debts-written-off). It was so before the long codes.
