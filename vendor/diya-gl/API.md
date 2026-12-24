<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# What 1.2.123-ukulele.2 adds to 1.2.123-ukulele.1

This page holds what is new or different against the first preview. The first preview's page stands for the
rest, with one change of name: the foreign property answer has `oneTotal.offered`, and `oneTotalOffered` is
gone. Each example runs as it stands, from a folder where the package is installed, and prints the text under it.

```bash
npm install ./diy-accounting-uk-diya-gl-1.2.123-ukulele.2.tgz
```

`@diy-accounting-uk/diya-gl` exports each function named `derive…`, and `companyTaxFromResults`. The browser
engine, `dist/browser/diya-gl-engine.js`, now exports all of them too, the property functions among them, and
`quarterlyUpdateTaxYears()`, the tax years that a quarterly update can be for, such as `"2025-26"`. Each other
function comes from its own file, `@diy-accounting-uk/diya-gl/dist/app/lib/<file>`.

## Corporation Tax of a company

**`deriveCompanyTax(book, lines, { lossesBroughtForward?, claimLossAgainstTotalProfits?, tradeCeased?, associatedCompanies?, resources? })`**
is new. It returns a promise. It throws for a book that is not a Company book, for losses under nil, and for a
count of companies that is not a whole number.

| Parameter | Without it | What it does |
|---|---|---|
| `lossesBroughtForward` | 0 | Trading losses of earlier years, set against the trading profit |
| `claimLossAgainstTotalProfits` | `false` | Sets the period's trading loss against its other profits |
| `tradeCeased` | `false` | The trade ended in the last period: what is left in a pool is a balancing allowance |
| `associatedCompanies` | the book's count | The companies that share the limits |
| `resources` | the package's files | The loader that the tax data reads through |

The answer:

| Field | What it holds |
|---|---|
| `periodStart`, `periodEnd` | The book's period, as `YYYY-MM-DD` |
| `accountingPeriods` | One entry for each accounting period of twelve months or less, below. A longer book has two |
| `tax` | The Corporation Tax of all the periods |
| `lossesCarriedForward` | The trading losses that the next year starts with |
| `poolsCarriedForward` | `{ mainPool, specialRatePool }` |
| `accounts` | The figures of the accounts that the tax reaches, below |
| `soldAboveCost` | Assets sold above their cost, as `{ description, cost, proceeds }`. A chargeable gain can arise, and it is not worked out |
| `workbookDifferences` | Each figure that is not the workbook's, as `{ figure, workbook, amount, reason }` |

Each entry of `accountingPeriods`:

| Field | What it holds |
|---|---|
| `start`, `end`, `days`, `associatedCompanies` | The period |
| `profitInTheAccounts`, `operatingProfit` | The profit before tax, with interest and without it |
| `adjustments` | `amortisationOfGoodwill`, `depreciation`, `entertaining`, `lossOnAssetsSold` (under nil for a gain), `qualifyingDonations` |
| `adjustedProfit` | The operating profit with the adjustments |
| `capitalAllowances` | `annualInvestmentAllowance`, `mainPool`, `specialRatePool`, `allowances`, `balancingCharges`, `net` |
| a pool | `broughtForward`, `additions`, `disposalReceipts`, `writingDownPercent`, `writingDownAllowance`, `balancingAllowance`, `balancingCharge`, `carriedForward` |
| `profits` | `tradingProfit` (under nil for a loss), `netTradingProfit`, `interestReceived`, `totalProfits`, `qualifyingDonations`, `taxableTotalProfits`, `frankedInvestmentIncome` |
| `losses` | `broughtForward`, `broughtForwardUsed`, `lossOfThePeriod`, `setAgainstTotalProfits`, `carriedForward` |
| `charge` | `financialYears` (each `{ year, profit, ratePercent, tax }`), `taxBeforeRelief`, `marginalRelief`, `tax` |
| `boxes` | The CT600 boxes by number, to the penny. The caller rounds to whole pounds |

The boxes are 155, 160, 165, 170, 235, 275, 295, 300, 305, 315, 326, 330, 335, 340, 345, 380, 385, 390, 395, 430,
435, 440, 620, 690, 695, 700, 705, 710 and 780. 380 to 395 are there when the period is in two financial years.
Of the rest, 155, 165, 235, 300, 315, 330 to 345, 430 and 440 are always there, and the others only when they are
not nil. `boxes`, the tax in `charge`, `accounts` and the totals are to the penny. The other figures are not rounded.

```js
import { deriveCompanyTax } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "ltd", businessName: "Alder Joinery Ltd", yearEnd: "2027-03-31" });
const lines = [
  line("S-1", "sales", "2026-05-01", "4000", 90000),
  line("P-1", "purchases", "2026-06-01", "5900", 12000),
  line("P-2", "purchases", "2026-06-02", "5501", 1500),
];

const answer = await deriveCompanyTax(book, lines, { lossesBroughtForward: 4000 });
console.log(JSON.stringify(answer.accountingPeriods[0], null, 2));
console.log(answer.tax, answer.lossesCarriedForward, answer.poolsCarriedForward, answer.soldAboveCost);
```

```text
{
  "start": "2026-04-01",
  "end": "2027-03-31",
  "days": 365,
  "associatedCompanies": 0,
  "profitInTheAccounts": 87300,
  "operatingProfit": 87300,
  "adjustments": {
    "amortisationOfGoodwill": 0,
    "depreciation": 1200,
    "entertaining": 0,
    "lossOnAssetsSold": 0,
    "qualifyingDonations": 0
  },
  "adjustedProfit": 88500,
  "capitalAllowances": {
    "annualInvestmentAllowance": 12000,
    "specialRatePool": {
      "broughtForward": 0,
      "additions": 0,
      "disposalReceipts": 0,
      "writingDownPercent": 6,
      "writingDownAllowance": 0,
      "balancingAllowance": 0,
      "balancingCharge": 0,
      "carriedForward": 0
    },
    "mainPool": {
      "broughtForward": 0,
      "additions": 0,
      "disposalReceipts": 0,
      "writingDownPercent": 14,
      "writingDownAllowance": 0,
      "balancingAllowance": 0,
      "balancingCharge": 0,
      "carriedForward": 0
    },
    "allowances": 12000,
    "balancingCharges": 0,
    "net": 12000
  },
  "profits": {
    "tradingProfit": 76500,
    "netTradingProfit": 72500,
    "interestReceived": 0,
    "totalProfits": 72500,
    "qualifyingDonations": 0,
    "taxableTotalProfits": 72500,
    "frankedInvestmentIncome": 0
  },
  "losses": {
    "broughtForward": 4000,
    "broughtForwardUsed": 4000,
    "lossOfThePeriod": 0,
    "setAgainstTotalProfits": 0,
    "carriedForward": 0
  },
  "charge": {
    "financialYears": [
      {
        "year": 2026,
        "profit": 72500,
        "ratePercent": 25,
        "tax": 18125
      }
    ],
    "taxBeforeRelief": 18125,
    "marginalRelief": 2662.5,
    "tax": 15462.5
  },
  "boxes": {
    "155": 76500,
    "160": 4000,
    "165": 72500,
    "235": 72500,
    "300": 72500,
    "315": 72500,
    "330": 2026,
    "335": 72500,
    "340": 25,
    "345": 18125,
    "430": 18125,
    "435": 2662.5,
    "440": 15462.5,
    "690": 12000
  }
}
15462.5 0 { mainPool: 0, specialRatePool: 0 } []
```

### The accounts, and the workbook's own figures

`accounts` holds thirteen figures, each as `{ workbook, amount, difference }`. `amount` is the one to use:
`corporationTaxCharge`, `taxOnProfit`, `profitAfterTax`, `retainedProfitForTheYear`, `corporationTaxCreditor`,
`creditorsWithinOneYear`, `netCurrentAssets`, `totalAssetsLessCurrentLiabilities`, `deferredTaxProvision`,
`provisionsForLiabilities`, `netAssets`, `reserves` and `shareholdersFunds`.

`workbookDifferences` can name `lossOnAssetsSold`, `qualifyingDonations`, `annualInvestmentAllowance`,
`mainPoolAllowance`, `specialRatePoolAllowance`, `balancingCharges`, `tradingProfit`, `lossesBroughtForwardUsed`,
`lossSetAgainstTotalProfits`, `taxableTotalProfits`, `marginalRelief`, `corporationTax` and `deferredTaxProvision`.
`reason` is a sentence for the person.

**`companyTaxFromResults(book, lines, taxData, results, params?)`** is new. It gives the same answer from results that
the caller holds: `taxData` from `loadTaxDataForBook`, and `results` from `calculateFromDiyaGl`.

```js
import { companyTaxFromResults } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { calculateFromDiyaGl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-calculator.js";
import { diyaGlToScenario } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "ltd", businessName: "Alder Joinery Ltd", yearEnd: "2027-03-31" });
const lines = [
  line("S-1", "sales", "2026-05-01", "4000", 90000),
  line("P-1", "purchases", "2026-06-01", "5900", 12000),
  line("P-2", "purchases", "2026-06-02", "5501", 1500),
];

const taxData = await loadTaxDataForBook(book);
const results = calculateFromDiyaGl(book, lines, "ltd", taxData, diyaGlToScenario(book, lines, "ltd"));
const { accounts, workbookDifferences } = await companyTaxFromResults(book, lines, taxData, results, { lossesBroughtForward: 4000 });
for (const [name, { workbook, amount, difference }] of Object.entries(accounts)) console.log(name, workbook, amount, difference);
console.log(workbookDifferences[0]);
```

```text
corporationTaxCharge 16522.5 15462.5 -1060
taxOnProfit 16522.5 15462.5 -1060
profitAfterTax 70777.5 71837.5 1060
retainedProfitForTheYear 70777.5 71837.5 1060
corporationTaxCreditor 16522.5 15462.5 -1060
creditorsWithinOneYear 30022.5 28962.5 -1060
netCurrentAssets 59977.5 61037.5 1060
totalAssetsLessCurrentLiabilities 70777.5 71837.5 1060
deferredTaxProvision 0 0 0
provisionsForLiabilities 0 0 0
netAssets 70777.5 71837.5 1060
reserves 70777.5 71837.5 1060
shareholdersFunds 70777.5 71837.5 1060
{
  figure: 'lossesBroughtForwardUsed',
  workbook: 0,
  amount: 4000,
  reason: "The workbook has no place for losses of earlier years, and you say that you have some to set against this year's trading profit."
}
```

## The VAT return: what is left out, and the tax point

**`deriveVatReturn(book, lines, { periodEnd, periodStart?, periodKey?, resources? })`** has the same parameters. New in the answer:

- `leftOut`: each line on an account that the workbook has no column for, when the line is no supply or has no VAT
  code, rate or amount. Each is `{ entryNumber, date, account, counterparty, amount, reason }`. A line there with a
  VAT code fills the boxes.
- `notCovered`: the days of the quarter that are outside the book's year, as `{ from, to, lines }`. `lines` counts
  the quarter's lines that the book holds for them. It is empty for a quarter inside the year. A note says the same.
- `lines.<box>[].taxPointDate`: on a line that counts by its tax point. `date` stays the line's own date.

**Field** `taxPointDate` (line) is not new, and the return now reads it: the line counts in the quarter of that day.
A line with `diya-gl:vatPeriodEnd` stays in the quarter that it names.

`followsTaxCodes` is `true`, and `workbookDifference` has a sentence, when such a line parts the boxes from the
workbook's. The call now leaves out proposed and cancelled lines. It throws for a property line, or a line on an
account with no column, that is dated outside the book's year and names no `diya-gl:vatPeriodEnd`.

```js
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "se", businessName: "Alder Joinery", yearEnd: "2027-03-31", vatRegistered: true });
book.accounts.purchases["7100"] = { accountMainDescription: "Trade show stands" };
const standard = { taxCode: "S", taxRate: 0.2 };
const lines = [
  line("S-1", "sales", "2026-06-29", "4000", 1200, standard),
  line("S-2", "sales", "2026-07-02", "4000", 600, { ...standard, taxPointDate: "2026-06-30" }),
  line("P-1", "purchases", "2026-05-05", "7100", 240, standard),
  line("P-2", "purchases", "2026-05-06", "7100", 100),
];
const june = await deriveVatReturn(book, lines, { periodEnd: "2026-06-30" });
console.log(june.boxes.box6, june.workbookBoxes.box6, june.lines.box6[1].date, june.lines.box6[1].taxPointDate);
console.log(june.leftOut, june.notCovered);
console.log(june.workbookDifference);
const april = await deriveVatReturn(book, lines, { periodEnd: "2027-04-30" });
console.log(april.notCovered);
```

```text
1500 1000 2026-07-02 2026-06-30
[
  {
    entryNumber: 'P-2',
    date: '2026-05-06',
    account: '7100',
    counterparty: 'Example',
    amount: 100,
    reason: 'it has no VAT code, and its account does not say one, so it is in no box. Add its VAT code, and the return counts it.'
  }
] []
The boxes take 1 line on account 7100, which the workbook's VAT return has no column for. 1 line counts by the tax point and not by the date, which the workbook's VAT return goes by: box 1 £300.00 (workbook £200.00), box 3 £300.00 (workbook £200.00), box 4 £40.00 (workbook £0.00), box 5 £260.00 (workbook £200.00), box 6 £1,500 (workbook £1,000), box 7 £200 (workbook £0).
[ { from: '2027-04-01', to: '2027-04-30', lines: 0 } ]
```

## The quarterly update: what is left out, and what is not the workbook's

**`deriveItsaQuarterlyUpdate(book, lines, { periodEndDate?, quarterlyPeriodType?, taxYear?, resources? })`** has the same
parameters. Each line now counts by its own date. An entry of `periods` can have two new lists, and has neither when
it would be empty:

- `leftOut`: each line that no figure holds, as `{ entryNumber, date, account, counterparty, amount, reason }`. It is a
  line dated outside the year, one on an account that no figure takes, or other business income (4001 in a Taxi Driver
  book), which goes in the annual submission.
- `workbookDifferences`: each `{ field, figure, workbookFigure, causes }`. Each cause is `{ reason, entries }`.

Business entertainment (account 5502) of a Basic Sole Trader or Taxi Driver book is now in `advertisingCosts` and in
`advertisingCostsDisallowable`. `deriveItsaAnnualSubmission` can have `leftOut` too, on the answer itself.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Alder Joinery", yearEnd: "2027-04-05" });
const lines = [
  line("S-1", "sales", "2026-06-04", "4000", 500),
  line("S-2", "sales", "2026-04-02", "4000", 300),
  line("P-1", "purchases", "2026-06-01", "5502", 40),
];
const { periods } = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2026-07-05" });
console.log(periods[0].periodIncome, periods[0].leftOut);
console.log(JSON.stringify(periods[0].workbookDifferences[1], null, 2));
```

```text
{ turnover: 500 } [
  {
    entryNumber: 'S-2',
    date: '2026-04-02',
    account: '4000',
    counterparty: 'Example',
    amount: 300,
    reason: "its date is outside the book's year, so it is in no figure of this year."
  }
]
{
  "field": "periodExpenses.advertisingCosts",
  "figure": 40,
  "workbookFigure": 0,
  "causes": [
    {
      "reason": "business entertainment, which the workbook has no column for; none of it is allowable",
      "entries": [
        "P-1"
      ]
    }
  ]
}
```

## Calendar quarters, and the updates that a book cannot answer

`quarterlyPeriodType: "calendar"` gives quarters that end on 30 June, 30 September, 31 December and 31 March. They
open on 1 April, and the first one of 2025-26 opens on 6 April.

`notAnswered` is new in the answer: a list of `{ periodDates, reason }`. A book whose year does not end on 31 March to
5 April answers the updates that its dates cover in full, and the others are here. So is an update with turnover or
other income under nil. A call that names one of them with `periodEndDate` throws the reason.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const lines = [line("S-1", "sales", "2026-06-04", "4000", 500)];
const toApril = buildNewBook({ product: "bst", businessName: "Alder Joinery", yearEnd: "2027-04-05" });
const calendar = await deriveItsaQuarterlyUpdate(toApril, lines, { quarterlyPeriodType: "calendar" });
console.log(calendar.periods.map(({ periodDates }) => `${periodDates.periodStartDate} to ${periodDates.periodEndDate}`));
const toDecember = buildNewBook({ product: "bst", businessName: "Alder Joinery", yearEnd: "2026-12-31" });
const { periods, notAnswered } = await deriveItsaQuarterlyUpdate(toDecember, lines);
console.log(periods.length, notAnswered[0]);
```

```text
[
  '2026-04-01 to 2026-06-30',
  '2026-04-01 to 2026-09-30',
  '2026-04-01 to 2026-12-31',
  '2026-04-01 to 2027-03-31'
]
2 {
  periodDates: { periodStartDate: '2026-04-06', periodEndDate: '2027-01-05' },
  reason: "The update covers 6 April 2026 to 5 January 2027, and the book covers 1 January 2026 to 31 December 2026. The rest of the update's records are in another book, so it is not answered from a part of them."
}
```

## The books that an update refuses

Both `deriveItsaQuarterlyUpdate` and `deriveItsaAnnualSubmission` throw for the book of a partnership or of an LLP
(`businessStructure`).

One total of expenses is now for a turnover under the VAT registration threshold. At £90,000 the update throws, as the
check `book-one-total-of-expenses` fails. The first preview's function answered at exactly £90,000.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const refusal = (book, lines) => deriveItsaQuarterlyUpdate(book, lines).then(() => "answered", (error) => error.message);
const year = { businessName: "Alder Joinery", yearEnd: "2027-04-05" };
console.log(await refusal(buildNewBook({ ...year, product: "se", businessStructure: "partnership" }), []));
const book = buildNewBook({ ...year, product: "bst" });
book.tax = { ...book.tax, selfEmployment: { consolidatedExpenses: true } };
console.log(await refusal(book, [line("S-1", "sales", "2026-05-01", "4000", 90000)]));
```

```text
The book is a partnership's, and an Income Tax update is for one person's own trade. The partnership sends its own tax return, and each partner puts their share of the profit on their own.
Your records have turnover of £90,000, and HMRC takes one total of expenses only when turnover is under £90,000. Set tax.selfEmployment.consolidatedExpenses to false in your DIYA-GL book, and the update gives each expense by itself.
```

## One total of expenses for UK property

**`deriveUkPropertyPeriod`** has the same parameters. `oneTotal` stays `{ offered, incomeForYear, incomeLimit }`, with
`incomeLimit` 90000 for UK property alone. `offered` is `false` from £90,000, and a line on account 6508 then adds a
warning. One total beside a single expense throws, as before.

New for the four property functions:

- An amount counts without its VAT only when the book is VAT registered.
- Proposed and cancelled lines are left out. A field is rounded once, on its total.
- They throw for a rent in the purchases journal, for a cost in the sales journal, for an entry that names a property on
  the other side (UK or foreign), and for a total under nil where HMRC takes none. From 2024-25 an expense can be under
  nil, and a residential finance cost cannot.
- `warnings` names the amount on a property account that has no HMRC field.

```js
import { deriveUkPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["uk"] });
const quarter = { periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" };
const rent = line("S-1", "sales", "2026-05-01", "4100", 90000);
const oneTotal = line("P-1", "purchases", "2026-05-12", "6508", 4000);
const answer = deriveUkPropertyPeriod(book, [rent, oneTotal], quarter);
console.log(answer.oneTotal, answer.expenses, answer.warnings);
const refusal = (lines) => {
  try {
    return deriveUkPropertyPeriod(book, lines, quarter);
  } catch (error) {
    return error.message;
  }
};
console.log(refusal([oneTotal, line("P-2", "purchases", "2026-05-13", "6501", 80)]));
console.log(refusal([line("P-3", "purchases", "2026-05-13", "4100", 80)]));
console.log(refusal([line("S-2", "sales", "2026-05-13", "4100", -80)]));
```

```text
{ offered: false, incomeForYear: 90000, incomeLimit: 90000 } { consolidatedExpenses: 4000 } [
  'UK property income for 2026-27 is £90,000.00, and one total of expenses is for income under £90,000.00; post each expense to its own account'
]
the period carries one total of expenses (expenses.consolidatedExpenses) and single expenses (expenses.repairsAndMaintenance); HMRC takes the total beside the residential finance costs alone
property entries are in the wrong journal: P-3. Rents go in the sales journal and costs in the purchases journal. Record money given back as a credit note in the journal of the rent or the cost it takes from
income.periodAmount comes to -£80.00 (S-2). HMRC takes no amount under nil there. Check these entries and the year each one belongs to
```

## One total of expenses for foreign property

**`deriveForeignPropertyPeriod`** has the same parameters. `oneTotal` takes the place of `oneTotalOffered`:
`{ offered: true, incomeForYear, incomeLimit: null }`. The £90,000 limit is for UK property alone, so
`oneTotalOfExpenses: true` answers at any income. A period with one total (account 6558) and single expenses throws
unless `oneTotalOfExpenses` is `true`.

```js
import { deriveForeignPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["foreign"] });
book["diya-gl:properties"] = [{ propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" }];
const nice = { "diya-gl:propertyRef": "NICE" };
const lines = [
  line("S-1", "sales", "2025-05-01", "4150", 120000, nice),
  line("P-1", "purchases", "2025-05-12", "6551", 80, nice),
  line("P-2", "purchases", "2025-05-13", "6558", 900, nice),
];
const quarter = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
const answer = deriveForeignPropertyPeriod(book, lines, { ...quarter, oneTotalOfExpenses: true });
console.log(answer.oneTotal, JSON.stringify(answer.entries));
try {
  deriveForeignPropertyPeriod(book, lines, quarter);
} catch (error) {
  console.log(error.message);
}
```

```text
{ offered: true, incomeForYear: 120000, incomeLimit: null } [{"countryCode":"FRA","income":{"rentIncome":{"rentAmount":120000}},"expenses":{"consolidatedExpenses":980}}]
the period holds one total of expenses (P-2) and single expenses (P-1). HMRC takes one kind for all foreign property: ask for one total of expenses, or post the total to the account of each kind of expense
```

## A property book whose year ends on 31 March

The days of an update and of the annual submission now follow the book's year, for UK and for foreign property. A year
that ends on 31 March to 4 April stands for the tax year. The update that opens the year takes each line from the
book's first day, and the one that closes it takes each line to its last. `warnings` names a line that this adds to the
dates asked for. `deriveUkPropertyAnnual` and `deriveForeignPropertyAnnual` take 1 April to 31 March. A period over two tax years throws.

```js
import { deriveUkPropertyPeriod, deriveUkPropertyAnnual } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2027-03-31", property: ["uk"] });
const lines = [line("S-1", "sales", "2026-04-02", "4100", 900), line("P-1", "purchases", "2026-04-03", "6510", 340)];
const { periodDates, income, warnings } = deriveUkPropertyPeriod(book, lines, {
  periodStartDate: "2026-04-06",
  periodEndDate: "2026-07-05",
});
console.log(periodDates, income, warnings);
console.log(deriveUkPropertyAnnual(book, lines).allowances);
```

```text
{ periodStartDate: '2026-04-06', periodEndDate: '2026-07-05' } { periodAmount: 900 } [
  "the book's year runs from 2026-04-01 to 2027-03-31, so this update also takes S-1 (2026-04-02)"
]
{ costOfReplacingDomesticItems: 340 }
```

## Reading the format diya-gl/5

A `diya-gl/5` book names each account by a long code, such as `trade-debtors`, in place of its number. The package reads
it and writes `diya-gl/4`.

- **`migrateToV4(book, lines)`** (`diya-gl-v4.js`) is not new, and now takes a `diya-gl/5` book. It answers
  `{ book, lines }` with the account numbers, marked `diya-gl/4`. The readers of a book's files do this for the caller.
- **`LaterFormatError`** (`app-resources.js`) is new. A book in a format after `diya-gl/5` throws it. `error.format` is the
  book's format, and `error.message` is a sentence for the person. The browser engine throws it and does not export it,
  so test `error.name === "LaterFormatError"` there.
- **`longCodeOf(chart, account)`** and **`accountOfLongCode(chart, longCode)`** (`account-codes.js`) are new. `chart` is `ltd`,
  `se`, `bst` or `taxi`. Each answers a string, or `undefined` when the chart has no such account. `chartOfBook(book)`
  answers the chart of a book, and `ACCOUNT_CODES` holds each chart's list of `{ account, longCode, name, chartTable }`.
- **`validateBook(book)`** and **`validateLines(lines, book)`** (`diya-gl-schema.js`) take a `diya-gl/5` book.

```js
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { longCodeOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { LaterFormatError } from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { migrateToV4 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v4.js";

const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount, more = {}) => ({
  entryNumber, sourceJournalID, postingDate, accountMainID, amount, documentType: "invoice", detailComment: "Example", ...more,
});

const inFormat = (format) => {
  const book = buildNewBook({ product: "ltd", businessName: "Alder Joinery Ltd", yearEnd: "2027-03-31" });
  const sales = longCodeOf("ltd", "4000");
  book.accounts = { sales: { [sales]: { accountMainDescription: "Sales" } } };
  book.documentInfo["diya-gl:formatVersion"] = format;
  return [book, [line("S-1", "sales", "2026-05-01", sales, 500)]];
};
const [book, lines] = inFormat("diya-gl/5");
const read = migrateToV4(book, lines);
console.log(lines[0].accountMainID, read.lines[0].accountMainID, Object.keys(read.book.accounts.sales));
console.log(read.book.documentInfo["diya-gl:formatVersion"]);
try {
  migrateToV4(...inFormat("diya-gl/6"));
} catch (error) {
  console.log(error instanceof LaterFormatError, error.format, error.message);
}
```

```text
sales-product-a 4000 [ '4000' ]
diya-gl/4
true diya-gl/6 This DIYA-GL book is in the format diya-gl/6. This version of DIYA-GL reads formats up to diya-gl/5. Reload this page, or update diya-gl, and open the book again.
```

## Other new names

- Checks, for a book with property accounts: `book-property-field-missing` and `book-property-on-other-side`.
- `itsa.js`: `quarterlyUpdateTaxYears()` answers the list of tax years, the first one first.
- `property-accounts.js`: `isPropertySupply(line)` answers whether VAT counts a property line.
- `journal-codes.js`: `JOURNAL_CODES`, and `accountOfJournalCell(value)` for a cell of the Company workbook's Journals sheet.
- `refuseOneTotalFromThreshold` takes the place of `refuseOneTotalOverThreshold`. `ONE_TOTAL_INCOME_LIMIT` stays in
  `uk-property.js` and is gone from `foreign-property.js`.
