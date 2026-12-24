<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# What 1.2.123-ukulele.1 adds to 1.2.122

This package is a preview of the next diya-gl, for the forms that are built against it. It is not on
npm. Each example runs as it stands, from a folder where the package is installed, and prints the
text under it.

```bash
npm install ./diy-accounting-uk-diya-gl-1.2.123-ukulele.1.tgz
```

`@diy-accounting-uk/diya-gl` exports the functions named `derive…`. Each other function comes from its
own file, `@diy-accounting-uk/diya-gl/dist/app/lib/<file>`. Amounts on a line hold their VAT, and each
answer is net of it.

`dist/browser/diya-gl-engine.js` exports `deriveVatReturn`, `deriveItsaQuarterlyUpdate` and
`deriveItsaAnnualSubmission`. It does not export the property functions.

## One total of expenses

**Field** `tax.selfEmployment.consolidatedExpenses` (book, `true` or `false`): the business sends its
self-employment expenses to HMRC as one total. No workbook holds it. Roll forward keeps it.

**`deriveItsaQuarterlyUpdate(book, lines, { periodEndDate?, quarterlyPeriodType?, taxYear? })`** has the
same parameters. With the field `true`, each period's `periodExpenses` holds `consolidatedExpenses`, the
total of the allowable expenses, and no other expense. There is no `periodDisallowableExpenses`. The
call throws when the year's turnover is over the VAT registration threshold (£90,000).

**Check** `book-one-total-of-expenses`, from `runBookChecks` in `book-checks.js`: runs when the field is
`true`, and fails when the turnover is at the threshold or over it. At exactly £90,000 the check fails
and the function answers.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Alder Joinery", yearEnd: "2027-04-05" });
book.tax = { ...book.tax, selfEmployment: { consolidatedExpenses: true } };
const lines = [
  line("S-1", "sales", "2026-05-01", "4000", 5000),
  line("P-1", "purchases", "2026-05-04", "5000", 800),
  line("P-2", "purchases", "2026-06-02", "5200", 300),
];
const { periods } = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2026-07-05" });
console.log(periods[0].periodIncome, periods[0].periodExpenses);
```

```text
{ turnover: 5000 } { consolidatedExpenses: 1100 }
```

## The part of an expense that is not allowable

**Fields** `tax.selfEmployment.<expense>` (Self Employed book, a share from 0 to 1) are not new. The
answer to them is: `deriveItsaQuarterlyUpdate` now gives `periodDisallowableExpenses.<expense>Disallowable`
for each share that the book states. 1.2.122 gave `depreciationDisallowable` alone.

The expenses are `costOfGoods`, `paymentsToSubcontractors`, `wagesAndStaffCosts`, `carVanTravelExpenses`,
`premisesRunningCosts`, `maintenanceCosts`, `adminCosts`, `advertisingCosts`, `interestOnBankOtherLoans`,
`financeCharges`, `irrecoverableDebts`, `professionalFees` and `otherExpenses`. An expense with no share is
left out, and `warnings` names it. All business entertainment is in `advertisingCostsDisallowable`. A Basic
Sole Trader or Taxi Driver book has no `periodDisallowableExpenses`.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "se", businessName: "Alder Joinery", yearEnd: "2027-04-05" });
book.tax = { ...book.tax, selfEmployment: { carVanTravelExpenses: 0.2 } };
const lines = [line("S-1", "sales", "2026-05-01", "4000", 5000), line("P-1", "purchases", "2026-05-04", "5601", 400)];
const { periods } = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2026-07-05" });
console.log(periods[0].periodExpenses.carVanTravelExpenses, periods[0].periodDisallowableExpenses);
```

```text
400 { carVanTravelExpensesDisallowable: 80, depreciationDisallowable: 0 }
```

## Property accounts and the register in a new book

**`buildNewBook({ product, businessName, yearEnd, vatRegistered?, businessStructure?, property? }, rateData?)`**
(`diya-gl-new-book.js`). `property` is new: a list of `"uk"`, `"foreign"` or both. The answer is the book,
with those property accounts in its chart. A Company book refuses it. The command line and the MCP server
do not take it.

| Accounts | Journal | Field on the account |
|---|---|---|
| 4100 to 4107 | sales | `diya-gl:ukPropertyField` |
| 6500 to 6508, 6510 to 6512 | purchases | `diya-gl:ukPropertyField` |
| 4150 to 4154 | sales | `diya-gl:foreignPropertyField` (new) |
| 6550 to 6558, 6560 | purchases | `diya-gl:foreignPropertyField` (new) |

No trade figure reads these accounts, so one book can hold a trade and property.

**Field** `diya-gl:properties` (book, a list), the register. Each entry has:

- `propertyRef`, `name` (to 105 characters) and `location` (`"uk"` or `"foreign"`), always.
- `countryCode`, such as `"FRA"`: for a foreign property, always. `hmrcPropertyId`: for a foreign property.
- `jointlyLet`. When it is `true`: `expensesAtYearEnd`, and `share` from 0 to 1. The lines hold the person's
  own share already, and no figure is worked out from `share`.

**Field** `diya-gl:propertyRef` (line): the property that the line belongs to. Each line on a foreign
property account names one.

**`propertyAccount(code)`** (`property-accounts.js`) answers `{ location, table }`, or `undefined` for an
account that is not a property account. The same file exports `PROPERTY_CHARTS` (the accounts, by location
and journal), `PROPERTY_ACCOUNT_WELSH_NAMES` (by account), `FOREIGN_PROPERTY_FIELDS`, and the four field
names as `UK_PROPERTY_ACCOUNT_FIELD`, `FOREIGN_PROPERTY_ACCOUNT_FIELD`, `PROPERTIES_FIELD` and
`PROPERTY_REF_FIELD`.

**`validateBook(book)`** and **`validateLines(lines, book)`** (`diya-gl-schema.js`) refuse a `propertyRef` that
is in the register twice, and a line whose property is not in it.

**Checks**, for a book with property accounts: `book-property-tag-on-trade-code` and
`book-property-ref-missing`.

```js
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { propertyAccount } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { validateBook, validateLines } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["uk", "foreign"] });
book["diya-gl:properties"] = [
  { propertyRef: "MILL", name: "2 Mill Lane", location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 },
  { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" },
];
const lines = [line("S-1", "sales", "2026-05-01", "4150", 700, { "diya-gl:propertyRef": "NICE" })];
console.log(book.accounts.sales["4100"], propertyAccount("4150"), propertyAccount("4000"));
console.log(validateBook(book).valid, validateLines(lines, book).valid);
```

```text
{
  accountMainDescription: 'Total rent',
  'diya-gl:ukPropertyField': 'income.periodAmount',
  'diya-gl:accountClass': 'income'
} { location: 'foreign', table: 'sales' } undefined
true true
```

## UK property: one period

**`deriveUkPropertyPeriod(book, lines, { periodStartDate, periodEndDate, residentialFinancialCostsCarriedForward? })`**.
The last parameter is new: last year's unused residential finance costs. The book does not hold them.

The answer is `{ periodDates, income, expenses, fieldSlots, omitted, lines, heldToYearEnd, oneTotal, warnings }`.
New in it:

- `oneTotal`: `{ offered, incomeForYear, incomeLimit }`. `offered` is `true` under £90,000 of income in the tax
  year. One total is what is posted to account 6508.
- `heldToYearEnd`: the expense lines of a property with `jointlyLet` and `expensesAtYearEnd`. They wait for
  the period that ends on 5 April, or 31 March.
- `lines[].propertyRef`, and `income.rentARoom.rentsReceived`.

Changed: a book with `diya-gl:ukPropertyField` on an account other than 4100 to 4107 and 6500 to 6512 is
refused. One total can stand beside the residential finance costs, and beside no other expense.

```js
import { deriveUkPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["uk"] });
const lines = [line("S-1", "sales", "2026-05-01", "4100", 900), line("P-1", "purchases", "2026-05-12", "6501", 120)];
const { income, expenses, oneTotal } = deriveUkPropertyPeriod(book, lines, {
  periodStartDate: "2026-04-06",
  periodEndDate: "2026-07-05",
  residentialFinancialCostsCarriedForward: 50,
});
console.log(income, expenses, oneTotal);
```

```text
{ periodAmount: 900 } {
  repairsAndMaintenance: 120,
  residentialFinancialCostsCarriedForward: 50
} { offered: true, incomeForYear: 900, incomeLimit: 90000 }
```

## UK property: the year

**`deriveUkPropertyAnnual(book, lines, { taxYear? })`** has the same parameters and answer,
`{ taxYear, adjustments, allowances, fieldSlots, omitted, leftToPage, lines, warnings }`. `lines[].propertyRef` is
new, and the accounts are now 4106, 4107 and 6510 to 6512.

```js
import { deriveUkPropertyAnnual } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["uk"] });
const lines = [line("P-1", "purchases", "2026-09-12", "6510", 340)];
const { taxYear, allowances } = deriveUkPropertyAnnual(book, lines);
console.log(taxYear, allowances);
```

```text
2026-27 { costOfReplacingDomesticItems: 340 }
```

## Foreign property: one period

**`deriveForeignPropertyPeriod(book, lines, { periodStartDate, periodEndDate, oneTotalOfExpenses?, residentialFinancialCostsBroughtForward? })`**
is new.

- `oneTotalOfExpenses`: `true` adds the expenses of each entry up to `consolidatedExpenses`. It throws when the
  foreign property income of the year is £90,000 or more.
- `residentialFinancialCostsBroughtForward`: an amount by country code up to 2025-26, and by HMRC property ID
  from 2026-27.

The answer is `{ taxYear, periodDates, entryKey, entries, oneTotalOffered, fieldSlots, omitted, leftToPage, lines, warnings }`.
`entries` is a list. Up to 2025-26 it has one entry for each country (`entryKey` is `"countryCode"`). From
2026-27 it has one for each property (`"propertyId"`, the register's `hmrcPropertyId`). The call throws for a
line with no property, and from 2026-27 for a property with no HMRC property ID.

The names differ from the UK answer: `oneTotalOffered` here, `oneTotal.offered` there.

```js
import { deriveForeignPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["foreign"] });
book["diya-gl:properties"] = [{ propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" }];
const nice = { "diya-gl:propertyRef": "NICE" };
const lines = [line("S-1", "sales", "2025-05-01", "4150", 700, nice), line("P-1", "purchases", "2025-05-12", "6551", 80, nice)];
const answer = deriveForeignPropertyPeriod(book, lines, {
  periodStartDate: "2025-04-06",
  periodEndDate: "2025-07-05",
  oneTotalOfExpenses: true,
  residentialFinancialCostsBroughtForward: { FRA: 50 },
});
console.log(answer.entryKey, answer.oneTotalOffered, JSON.stringify(answer.entries));
```

```text
countryCode true [{"countryCode":"FRA","income":{"rentIncome":{"rentAmount":700}},"expenses":{"consolidatedExpenses":80,"broughtFwdResidentialFinancialCost":50}}]
```

## Foreign property: the year

**`deriveForeignPropertyAnnual(book, lines, { taxYear? })`** is new. The answer is
`{ taxYear, entryKey, entries, fieldSlots, omitted, leftToPage, lines, warnings }`, with the cost of replacing
domestic items (account 6560) for each country or property.

```js
import { deriveForeignPropertyAnnual } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["foreign"] });
book["diya-gl:properties"] = [
  { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA", hmrcPropertyId: "8e8b8450-dc1b-4360" },
];
const lines = [line("P-1", "purchases", "2026-09-12", "6560", 210, { "diya-gl:propertyRef": "NICE" })];
const { entryKey, entries } = deriveForeignPropertyAnnual(book, lines);
console.log(entryKey, JSON.stringify(entries));
```

```text
propertyId [{"propertyId":"8e8b8450-dc1b-4360","allowances":{"costOfReplacingDomesticItems":210}}]
```

## VAT on property lines

**`deriveVatReturn(book, lines, { periodEnd, periodStart?, periodKey? })`** has the same parameters. The boxes of a
Self Employed book now take the lines on its property accounts, each by its `taxCode`. Give a residential
rent the code `E`, because a line with no code is standard rated. `workbookBoxes` leaves those lines out, and
`workbookDifference` says so.

```js
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "se", businessName: "Marlow", yearEnd: "2027-03-31", vatRegistered: true, property: ["uk"] });
const lines = [
  line("S-1", "sales", "2026-05-01", "4000", 1200, { taxCode: "S", taxRate: 0.2 }),
  line("S-2", "sales", "2026-05-01", "4100", 900, { taxCode: "E" }),
];
const { boxes, workbookBoxes, workbookDifference } = await deriveVatReturn(book, lines, { periodEnd: "2026-06-30" });
console.log(boxes.box6, workbookBoxes.box6);
console.log(workbookDifference);
```

```text
1900 1000
The boxes take 1 property line that the workbook's VAT return leaves out, and 1 line is not standard rated (1 E): box 6 £1,900 (workbook £1,000).
```

## The Class 2 rate

**`extractTaxDataFromBook(book, product?, yearFiles?)`** (`diya-gl-loader.js`) has the same parameters. A book with no
`tax.nationalInsurance.class2WeeklyRate` now takes the rate and the small profits threshold of its tax year.
1.2.122 threw an error. A rate that the book states still stands.

```js
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { extractTaxDataFromBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";

const book = buildNewBook({ product: "bst", businessName: "Alder Joinery", yearEnd: "2027-04-05" });
const { class2_weekly_rate, class2_small_profits_threshold } = extractTaxDataFromBook(book, "bst").national_insurance;
console.log(class2_weekly_rate, class2_small_profits_threshold);
```

```text
3.65 7105
```

## Other new names

- `foreign-property.js`: `FOREIGN_PERIOD_FIELDS`, `FOREIGN_ANNUAL_FIELDS`, `FOREIGN_PERIOD_LEFT_TO_PAGE`,
  `FOREIGN_ANNUAL_LEFT_TO_PAGE`, the lists that the answers carry. `uk-property.js` had its own already.
- `ONE_TOTAL_INCOME_LIMIT` (90000), in `uk-property.js` and in `foreign-property.js`. Both files are in
  `dist/app/lib/derivations/`.
- `calculators/se-derivations.js`: `asksForOneTotalOfExpenses(book)` answers `true` or `false`.
  `refuseOneTotalOverThreshold(turnover, taxData)` throws over the threshold and answers nothing.
  `CONSOLIDATED_EXPENSES_FIELD` and `ONE_TOTAL_NOT_ASKED_FOR` are the field's name and its warning.
