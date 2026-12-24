<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# What a caller sees in 1.2.123-ukulele.3 that differs from 1.2.123-ukulele.2

```bash
npm install ./diy-accounting-uk-diya-gl-1.2.123-ukulele.3.tgz
```

Each row was read from the two packs side by side, with the same book given to both. The page of the second pack
stands for the rest. Its ten examples print the same here, the first apart, which has the new fields below.

No export is gone. The package root has one more, `linesOutsideYear`. A file's name below is under
`@diy-accounting-uk/diya-gl/dist/app/lib/`.

## Look at these first

| What changed | What a caller does |
|---|---|
| `sideUnclear` can be in the VAT return, the Income Tax update and the company tax | Show the lines and ask, before anything is sent |
| Box 326 is always there, and is 327 and 328 for a period over 1 April 2023 | Send what `boxes` holds, and do not put a nil in for a missing 326 |
| Boxes 695 and 705 now hold the annual investment allowance of their pool, as box 690 does | Do not add box 690 to them |
| With `tradeCeased`, a pool waits for the value of each asset still owned | Ask for the values that `assetsToValue` lists, and call again with `marketValues` |
| A line outside the book's year is in no figure, where a VAT return threw an error before | Show `leftOut`, because nothing stops the person now |
| Figures of a VAT registered book change where a line has its own code or rate | Work saved figures out again |

## A sale entered as a debit, or a purchase as a credit

`sideUnclear` is a list of `{ entryNumber, date, account, counterparty, amount, reason }`. The figures count each line as
a sale or a purchase, as before. `reason` for a sale is:

> it is entered as a debit, and a sale is a credit. It is counted as a sale. If it is a refund, make it a credit note; if
> it is a sale, take the side off.

| Where | Shape | What a caller does |
|---|---|---|
| `deriveVatReturn` | `sideUnclear`, always a list, and a sentence in `notes` | Show it beside `leftOut`, and hold the filing until the person answers |
| `deriveItsaQuarterlyUpdate` | `periods[].sideUnclear`, there only when it has a line | Read it as `period.sideUnclear ?? []` |
| `deriveCompanyTax`, `companyTaxFromResults` | `sideUnclear`, always a list | Show it before the return and before the accounts |
| `deriveItsaAnnualSubmission` and the four property functions | nothing | Run the check below for these, because they do not name such a line |

The check `book-sale-or-purchase-side` of `runBookChecks` (`book-checks.js`) fails for the same lines. Its result has
`helpers`, a list of two `{ id, label }`, in place of the one `helper` of other checks:

| Helper id | Label | What it does |
|---|---|---|
| `book-sale-or-purchase-side/refund` | Make refunds into credit notes | The line becomes a `credit-note`, and its side goes |
| `book-sale-or-purchase-side/sale` | Take the side off sales and purchases | The line's side goes |

| Function | What differs | What a caller does |
|---|---|---|
| `previewHelper({ book, lines }, helperId)` | Takes a helper id. It answers `null` for this check's own id | Pass `helpers[].id`, one button for each |
| `applyHelper({ book, lines }, helperId, { entryNumbers }?)` | The third parameter is new: the entries to change. Without it, every one changes. It throws for this check's own id | Pass the entries that the person chose, because some can be refunds and others not |
| `settleLineSide(book, lines, { entryNumber, isRefund })` (`diya-gl-edits.js`) | New. It answers the new lines, and throws for a line that a filing locks | Use it for one line at a time |

## The VAT return: `deriveVatReturn`

| What differs | What a caller does |
|---|---|
| A line dated outside the book's year is left out. One in the quarter's days is in `leftOut`, with "its date is outside the book's year, so it is in no figure of this year." The second pack threw an error for the quarter | Show `leftOut`. Other errors can still come, so keep showing their message |
| `warnings` is new, there only for a book read from a workbook: the lines outside its year that the workbook counts, with "its date is outside the workbook's year, and the workbook counts it in the month of its tab." | Show it when it is there |
| `notes` counts the lines with no VAT code: "1 line states no VAT code and is taken at the standard rate of 20%, as the workbook takes it. …" | Show `notes`, and do not test their text |
| The first note no longer says "is standard rated" of a line with no code. It says "is taken at 20%" | The same |
| `workbookBoxes` takes off each line the VAT of its own code or rate. It was 20% off each line not coded Z or E | Expect fewer entries in `workbookDifference`, whose text says this too |
| A reverse charge purchase (`RC`) on the sub-contractors account is out of box 6, with no CIS field on the line | Nothing. The figure is corrected |
| On the Flat Rate Scheme, goods acquired from the EU in Northern Ireland put no VAT in box 4, capital goods of £2,000 or more apart | Nothing. The figure is corrected |

## The Income Tax update: `deriveItsaQuarterlyUpdate`

| What differs | What a caller does |
|---|---|
| A Basic Sole Trader or Taxi Driver book that states shares in `tax.selfEmployment` has `periodDisallowableExpenses` for each. The second pack gave entertainment alone | Send the fields that are there, for every product |
| Those two products answer in pennies: turnover of 1,000.55, where it was 1,001 in the fourth update | Expect `workbookDifferences` with the reason "the workbook prints the year in whole pounds" and an empty `entries` |
| `advertisingCostsDisallowable` takes business entertainment once. With a share of a half, 40 of entertainment and 60 of advertising give 70, where they gave 90 | Work a saved figure out again |
| Miles count in the quarter of their own day. A log of 4 July is in the update to 5 July, where it was in the next | The same |
| Miles that a Basic Sole Trader's sale carries are not claimed. Those of a mileage log are | Nothing |
| A running total is rounded once, on its sum | Do not add earlier updates up to check one, because a penny can part them |
| One total of expenses leaves out depreciation, and the loss or profit on an asset sold | Work a saved figure out again |
| The turnover that decides one total is that of the tax year's own lines | Nothing |
| A calendar year from 2026-27 of a book that starts on 6 April has a new entry in `warnings`, with the field `periodDates`: "… No update of this book takes your records of 1 April 2026 to 5 April 2026 …" | Show it before the first update |

## The company tax: `deriveCompanyTax` and `companyTaxFromResults`

| Field | What differs | What a caller does |
|---|---|---|
| `marketValues` (parameter) | New: `{ [assetID]: amount }`, what each asset still owned was worth when the trade ended. It throws without `tradeCeased`, for an amount under nil, and for an asset that the company does not own then | Send it only with `tradeCeased: true` |
| `assetsToValue` | New, a list of `{ assetID, description, cost }`. With `tradeCeased`, each asset with no value yet. Its pool gives no balancing allowance until then, so the tax is too high | Ask for each value. Do not file while the list has an entry |
| `couldClaimMore` | New, a list of sentences on new plant above £1,000,000 and on new cars with no emissions | Show them. The figures do not claim either |
| `sideUnclear` | New, above | Show it |
| `accountingPeriods[].losses.endedWithTheTrade` | New: the loss that no later period can take. `carriedForward` and `lossesCarriedForward` are then 0 | Say that the loss ends. Do not offer it next year |
| `accountingPeriods[].capitalAllowances.mainPool` and `.specialRatePool` | `annualInvestmentAllowance` is new: the pool's part. `additions` leaves it out, as before | Show it in the pool |
| `accountingPeriods[].charge.limitsChange` | New, `true` when boxes 327 and 328 take the place of 326 | Read `boxes` |
| `boxes` 326, 327, 328 | 326 is there also at 0. A period over 1 April 2023 has 327 and 328, and no 326 | Send them as they are |
| `boxes` 695 and 705 | They hold the pool's annual investment allowance too. An asset of 12,000 gives 690 and 705 of 12,000, where 705 was not there | Send them as they are |
| `boxes` 305, with a book over twelve months | A donation comes off the period it was made in. It was shared by days | Work a saved figure out again |
| `workbookDifferences[].reason` | New sentences, and more than one in a reason | Show the text. Do not test it |

## Lines outside the year, and each line's own VAT

These reach every figure that the engine gives: reports, accounts, the update, the company tax and the written workbook.

| What differs | What a caller does |
|---|---|
| In a VAT registered Self Employed or Company book, a line coded OS, NA or RC counts whole. Rent of 600 coded OS is 600 in the accounts, where it was 500 | Work saved figures out again |
| A line coded R, or with a `taxRate` of its own, has the VAT of that rate taken off | The same |
| A sale, purchase, bank or journal line dated outside the book's year is in no figure. A sale of 1 May 2025 counted in the May of a year to 2027 | Name the lines with `linesOutsideYear` |
| In a Company and a Self Employed book, the sale of an asset bought in the same year counts, when the book's `fixedAssets` lists the asset and both lines name its `diya-gl:assetID`. The second pack ignored it: a sale of 9,000 now comes off the pool | List the asset in `fixedAssets`, and give both lines its ID |
| `linesOutsideYear(book, lines)`, at the root and in the browser engine, is new. It answers `{ leftOut, warnings }`, each a list in the shape above. `warnings` has the lines when the book was read from a workbook, whose figures count them | Call it when a book opens, and show both lists |
| `asReadFromWorkbook(book)` and `isReadFromWorkbook(book)` (`year-lines.js`, and the browser engine) are new. The reader of a workbook sets the mark, and JSON does not carry it | Keep the book object that the reader gave, or set the mark again after a copy through JSON |
| `saveWorkbook`, `saveWorkbookFiles` and `savePackageZip` answer `leftOut` when a line is not in the file | Name the lines beside the download |
| They throw for a taxi fare dated outside the year: "1 sales entry is dated outside the package's year: 2025-05-01. Move them into the period or change the book's period." | Show the message |

## A new book, and reading a book

| What differs | What a caller does |
|---|---|
| `buildNewBook` with a year end on the last day of a month opens on the first of a month. A year to 28 February 2025 opens on 1 March 2024, where it was 29 February | Show `documentInfo`, and do not work the start out |
| `periodFromYearEnd(yearEnd)` is in the browser engine too. It answers `{ start, end }` | Use it for a form that shows the year before the book is made |
| `rollForward` opens the next year on the day after this one ends | Nothing |
| A workbook row whose VAT is at 5% reads as code R at 0.05, and one with another VAT typed in reads with `taxAmount` | Nothing |
| A workbook's year is the one that most of its lines are dated in. One wrong date moved it before | Show `linesOutsideYear(...).warnings` |
| `diya-gl/5` is read, and a later format throws `LaterFormatError`, as in the second pack | Nothing new. In the browser engine, test `error.name` |

## What stays as it was

- `deriveUkPropertyPeriod`, `deriveUkPropertyAnnual`, `deriveForeignPropertyPeriod` and `deriveForeignPropertyAnnual` gave the
  same answers in both packs.
- A VAT registered Self Employed book with a mileage claim still gets no VAT return for the quarter of the claim.
  `deriveVatReturn` throws an error that begins "The lines attributed to box 7 sum to". Show the message.
