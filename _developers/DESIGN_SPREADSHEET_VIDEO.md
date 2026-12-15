<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# The spreadsheet accounting video

The second video in the how-to accounting series. Sam Green Gardening enters the same three
sales and two purchases as `videos/accounting-diya-gl-profit.json`, this time in the Basic Sole
Trader Excel workbook a user downloads from spreadsheets.diyaccounting.co.uk, and reads a net
profit of £1,200 off the Profit & Loss sheet.

## The choice: Collabora Online in the capture's own browser

We record the workbook open in Collabora Online Development Edition (CODE), which is LibreOffice
served to a browser. The existing pipeline records it like any other page:

- The real `.xlsx` from the public download opens unchanged, and LibreOffice's own engine works
  out every formula as figures go in.
- Playwright, the CDP screencast, the overlay pointer, headlines, narration, stills and the
  timeline checks all work as they do for the site videos. Nothing records the screen outside
  the browser.
- CI runs CODE as a service container beside the capture job. It needs no account, secret or
  operator step.

### The proof

A spike run against `scripts/collabora-sheet-host.js` on a machine with Docker Desktop (amd64)
opened the downloaded workbook, entered all five
transactions and read the Profit & Loss sheet back:

| Cell | Line | Read |
| --- | --- | --- |
| C4 | Sales turnover | 1,500 |
| C6 | Cost of sales | 200 |
| C17 | Advertising | 100 |
| D24 / E24 | April / May net profit | 600 / 600 |
| C24 | Net profit for the year | 1,200 (was 0 before the entries) |

The stills show the dates parsed as dates (10-Apr-26), the text with its commas and spaces, the
`SalesApr` month total at 800.00, the `PurchasesApr` stock column at 200.00, and the P&L at
1,200. A red box drawn from `cellCursorRect` sits exactly on SalesApr!F4 at device scale factors
1 and 2. The webm shows each cell filling a character at a time. The run also passed against a
server the host did not start, with `aliasgroup1=http://.*:8099` (the CI shape).

Load timings here: the first document load in a fresh container takes about 30 seconds, and the
five entries take about a minute at 90ms a character.

## Rejected options

| Option | Tried | Why not |
| --- | --- | --- |
| 1. LibreOffice desktop on Xvfb, ffmpeg x11grab, xdotool | Yes, ubuntu:24.04 in Docker | Blind input, no overlay |
| 2. Excel for the web or Google Sheets | No account here | Sign-in the capture can't repeat safely |
| 3. A JavaScript spreadsheet in the page | Yes, HyperFormula | A facsimile, and a GPL licence |

Option 1. Calc opened the workbook in 26 seconds and ffmpeg recorded the display. xdotool sends
keys with no feedback. The Name Box entry came out mangled, a "You must enter a valid reference"
dialog opened, and every later key went to the dialog. The UNO bridge would fix the input, but the
recording would still sit outside the browser: the pointer, headlines, narration timing, stills and
timeline checks would all need a second implementation for X11. LibreOffice is not in the runner
image, and the capture job runs inside the Playwright container, so it would also need an apt
install and Xvfb there. The X11 rendering uses the dated `gen` theme.

Option 2. Excel for the web is closest to what most users see. It needs a Microsoft account with
OneDrive, the workbook uploaded, and a sign-in Playwright repeats on every run: the password and a
TOTP secret as GitHub secrets, and acceptance that Microsoft may challenge a sign-in from a CI
address and fail the capture. Google Sheets needs a Google account, and Google refuses sign-in from
automated Chromium ("This browser or app may not be secure"), so it would rest on stored cookies
that expire. The operator would have to create and maintain the account in either case.

Option 3. HyperFormula 3.4.0 with ExcelJS reading the workbook worked out all 64,472 formula cells.
After the five entries it gave the same P&L figures as above. 219 cells read `#NAME` because the
spike did not load the workbook's defined names. The calculation is fine; the display is the
problem. No open-source grid renders the workbook's fonts, fills, borders and widths the way Excel
or LibreOffice do. We would build and maintain our own imitation of the workbook, and the video
would show that, not the program a user opens. HyperFormula is GPL-3.0, at odds with this
repository's PolyForm licence. Handsontable needs a commercial licence.

## What the spike found in the package (for the spreadsheets repository)

LibreOffice keeps an `.xlsx` file's cached values when it opens one, whatever `fullCalcOnLoad`
says. The Apr27 package's cached values come from the 2025-26 template. So in LibreOffice (desktop
26.2 with default settings, and CODE), the P&L shows "TOTAL 2025-26" and month headers Apr-25 to
Mar-26 until a hard recalculation. `soffice --convert-to csv` of the P&L reproduces it. Excel
honours `fullCalcOnLoad` and shows 2026-27. The generator could write fresh cached values, or drop
the `<v>` from formula cells so LibreOffice must calculate them. Until the package changes, the
video's setup runs `.uno:CalculateHard` off camera.

## The workbook

Package: `GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007`, from
`https://spreadsheets.diyaccounting.co.uk/zips/<name>.zip`, workbook
`Financialaccountsto050427.xlsx`. The host reads it out of the zip on every run, so the video
always shows the current download.

Sheet tabs in order, with the ids Collabora gives them: `Home` (`#spreadsheet-tab0`),
`Profit & Loss Acc` (3), `SalesApr` (8), `PurchasesApr` (9), `SalesMay` (10), `PurchasesMay` (11).

Sales sheets: one row per sale from row 4. Purchase sheets: one row per purchase from row 5.

| Sheet | Column | Heading | What goes in |
| --- | --- | --- | --- |
| Sales | A | Sales Date | 10/04/2026 |
| Sales | B | Customer Name | Lawn and hedges, 12 Oak Road |
| Sales | D | Receipt record | Bank |
| Sales | F | Gross Sales Value | 500 |
| Purchases | A, B, D | Date, Supplier, Payment method | 15/04/2026, Plants and compost, Bank |
| Purchases | E, G | Expense Code Letter, Total Purchase Value | s, 200 |

C (reference) and E (sales mileage) / F (purchase mileage) stay empty. A row with no Receipt record
counts as unpaid and appears under "Sales Value not yet received", so every row records Bank.

The rows:

| Cell | Values |
| --- | --- |
| SalesApr A4:F4 | 10/04/2026, Lawn and hedges, 12 Oak Road, Bank, 500 |
| SalesApr A5:F5 | 24/04/2026, Garden tidy, 3 Mill Lane, Bank, 300 |
| PurchasesApr A5:G5 | 15/04/2026, Plants and compost, Bank, s, 200 |
| SalesMay A4:F4 | 08/05/2026, New border, 7 Elm Close, Bank, 700 |
| PurchasesMay A5:G5 | 12/05/2026, Leaflets, Bank, a, 100 |

Code `s` fills the Stock Purchases column J, which the P&L takes as cost of sales (C6). Code `a`
fills Advertising & Promotion, column R, which reaches C17. Row 1 of each journal totals the month:
`SalesApr!F1`, `PurchasesApr!G1` and the analysis columns `J1`..`W1`.

Profit & Loss Acc: column C is the year, D April, E May. Rows: 4 sales turnover, 6 cost of sales,
9 gross profit, 17 advertising and promotion, 22 total expenses, 24 net profit/loss, 28 net
taxable profit.

## Scene outline

Script name `accounting-spreadsheet-profit`, group `accounting`, auth `none`, 1920x1080 at device
scale 2. Captions follow the diya-gl video: short, second person, one action each.

| Scene | Step | Caption | Headline |
| --- | --- | --- | --- |
| setup (off camera) | goto `/`, wait, prepare, zoom | none | none |
| open | still on Home | This is the Basic Sole Trader workbook. You download it free from our spreadsheets site. | The Basic Sole Trader workbook |
| open | point at the tabs | There's a sheet for each month's sales, and one for its purchases. | A sheet for every month |
| april | click SalesApr tab | Open April's sales. | April's sales |
| april | go to A4, type the date, Tab | Type the date the customer paid you. | Date of the sale |
| april | type B4, Tab Tab | Then the customer and the job. | The customer and the job |
| april | type D4, Tab Tab | How they paid. Leave this blank if they still owe you. | How they paid |
| april | type F4, Enter | And the amount: £500. | Amount: £500 |
| april | row 5, one caption | A second job in April: a garden tidy for £300. | A second sale |
| april | point at F1 | The month's total updates as you type: £800. | April's sales: £800 |
| april | click PurchasesApr tab, row 5 | Now April's purchases: plants and compost for a job. | A purchase |
| april | type E5 | The expense letter sorts it. S is for stock and materials you use on jobs. | Letter S: materials |
| april | type G5, Enter | They cost £200. | Amount: £200 |
| may | SalesMay A4 row | May: a new border for £700. | A sale in May |
| may | PurchasesMay A5 row to E5 | And leaflets to find new customers. A is for advertising. | Letter A: advertising |
| may | type G5, Enter | They cost £100. | Amount: £100 |
| profit | click Profit & Loss Acc tab | The Profit & Loss sheet adds up every month for you. | The Profit & Loss sheet |
| profit | point at D24, E24 | £600 profit in April, and £600 in May. | £600 a month |
| profit | point at C24 | The year so far: £1,500 of sales, £300 of costs, £1,200 profit. | Net profit: £1,200 |

The last caption matches the diya-gl video's, so the two videos read as one lesson in two tools.

## What CI needs

The capture job runs in `mcr.microsoft.com/playwright:*-jammy`, which has no Docker. CODE runs as
a service container on the job's network instead, started only for this script:

```yaml
    services:
      collabora:
        image: ${{ needs.params.outputs.script == 'accounting-spreadsheet-profit' && 'collabora/code@sha256:4e983196eb9878f339cc506c38c21f1cc3473bca3d6de883c5de08f9c0cc3a6c' || '' }}
        env:
          aliasgroup1: http://.*:8099
          extra_params: --o:ssl.enable=false --o:ssl.termination=false --o:user_interface.mode=classic --o:net.proto=IPv4 --o:per_document.idlesave_duration_secs=0 --o:per_document.autosave_duration_secs=0
        options: --cap-add MKNOD --cap-add SYS_ADMIN
```

An empty image string skips the service, so other scripts start nothing. The image is about
1.3GB. SYS_ADMIN lets CODE bind-mount each document's jail; without it every load copies the whole
office tree and the first load can pass a minute.

The scene script's `localApp` starts the host against that service. The browser and the host both
run in the job container, and CODE calls the host back on the job container's address:

```json
"localApp": {
  "command": "node scripts/collabora-sheet-host.js --package 'GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007' ${COLLABORA_URL:+--cool-url $COLLABORA_URL --wopi-base http://$(hostname -i | cut -d' ' -f1):8099}",
  "url": "http://localhost:8099",
  "readyPattern": "collabora sheet host ready",
  "readyTimeoutMs": 240000
}
```

The capture step sets `COLLABORA_URL: http://collabora:9980` for this script. Locally, with
`COLLABORA_URL` unset, the host starts the container itself through Docker.

## Build steps

1. Add the scene actions to `scripts/lib/video/actions.js` and `videos/scene-script.schema.json`,
   built on `scripts/lib/video/collabora.js`:
   - `sheetCell` `{ cell }`: `goToCell`, then `cellCursorRect`, then `overlay.pointTo` on its
     centre, and hand the rect to `ctx.onTargetRect` for headline placement.
   - `sheetType` `{ text, then: "Tab" | "Enter" }`: `typeIntoCell` at the script's `perCharMs`,
     then `pressKey`. An empty `text` presses the key only, to step over a column.
   - `sheetPoint` `{ cell }` points without moving on, for totals.
   Tabs use the existing `click` on `#spreadsheet-tab<n>`. Do not type through `page.keyboard`:
   it drops "/", ",", spaces and the first key after a jump, and an Enter can leave a cell in edit
   mode, which then commits into the next sheet visited.
2. Add a setup step, or fold it into `sheetCell`'s first use: `waitForWorkbook` and
   `prepareWorkbook`. It removes CODE's what's-new panel, hard-recalculates and turns spelling
   underlines off.
3. Zoom in off camera so the journals fill the frame (about 150% for the journals, 130% for the
   P&L). Check `cellCursorRect` under zoom with the spike's red box before recording.
4. Write `videos/accounting-spreadsheet-profit.json` from the outline above, with the `localApp`
   block.
5. In `.github/workflows/video-capture.yml`: add the script to the dispatch choices, the
   `collabora` service and `COLLABORA_URL` on the capture step. Confirm on the first run that the
   service reaches the host at `hostname -i`.
6. Add the entry to `videos/publish.json` and the video to `web/public/videos-accounting.html`,
   as for `accounting-diya-gl-profit`.

## A package of several workbooks, handed to a Submit page

The Self Employed package holds nine workbooks (`Cash.xlsx`, `Sales.xlsx`, `Purchases.xlsx`,
`Financialaccounts.xlsx`, `Bank.xlsx`, `Salesinvoice.xlsx`, `Payslips.xlsx`, `Vat.xlsx`,
`Fixedassets.xlsx`). The filing videos fill some of them, save, and drop the saved package on a
Submit page. The host serves this shape:

- `--package <name>` or `--file <zip>` reads every entry of the package. `/` opens the first
  workbook and `/?workbook=Sales.xlsx` opens that one, each a fresh copy of the download per load.
- `sheetSave` calls Collabora's own `map.save` (File > Save sends a `save` socket message; `.uno:Save`
  through `sendUnoCommand` does not save) and waits for Collabora's save result. The host keeps the saved
  workbook and writes the package, with every saved workbook in place, to `--saved-package <path>`
  before it answers the save. A later `dropFile` step names that path.
- Collabora's idle save (30 seconds) and autosave (5 minutes) are off, so a workbook reaches the
  saved package only by the scene's own save.
- `sheetType` ends once the address box names the cell its Tab or Enter moved to. A step's crop
  moves the cursor to the range corners and back to the address the box shows, so a key still in
  flight sent the next entry to the cell before it.
- `localApp.besideSite: true` keeps the Submit site as the run's base url and its consent answer.
  The workbook scenes `goto` the host by its absolute url. `video-capture.yml` treats such a script
  as a site recording: the names job runs and `DIY_SUBMIT_BASE_URL` is set.

A run against the Apr27 Self Employed package (Collabora at the pinned digest) typed two sales,
one purchase and two bank lines and saved each workbook. Each save took under a second. The
reader in `web/public/lib/books-bundle.js` read the saved package as five lines: sales of 1,200
and 600 at a 20% rate, a purchase of 480, and the two bank lines.

### Self Employed: the cells the video fills

Each workbook has one sheet a month (`Apr` to `Mar`). Sales and Purchases rows start at row 5,
Bank rows at row 6.

| Workbook | Columns |
| --- | --- |
| Sales | A date, B customer, C invoice, D mileage, E description, F income letter (`a` main sales), G amount with VAT; H works out the VAT at the rate in `Apr!H2` (20) |
| Purchases | A date, B supplier, C invoice, D mileage, E description, F expense letter (`s` materials), G amount with VAT |
| Bank receipts | A date, B source, C invoice, D comment, E code (`DR` a customer paid), F amount |
| Bank payments | O date, P supplier, Q invoice, R comment, S code (`CR` a supplier paid), T amount |

`videos/vat-from-excel-self-employed.json` uses the Apr26 package. It enters a £1,200 sale in July
2025, a £600 sale in August, a £480 purchase in July and the two bank lines, then files the quarter
ending 30 September 2025 on the simulator.

The VAT videos file a quarter more than a year old. The VAT return page checks a typed period
against HMRC's open periods when the period falls in the last 12 months, and the simulator's open
periods are in 2017, so a recent quarter stops before it is sent. An older quarter goes to the
server, which files it against an open period of the synthetic test user, as `vat-from-books` does. The boxes the script expects are box 1 £300, box 4 £80 and box 5 £220. The VAT return
page fills them through `deriveVatReturn`, which in diya-gl 1.2.115 answers a Company book only.
The script records past the drop once Submit pins a diya-gl that answers a Self Employed book.

### Company: the cells the video fills

`videos/vat-from-excel-company.json` uses the Mar26 Company package (13 workbooks). Each workbook
has one sheet a month; Sales and Purchases rows start at row 5, Current account rows at row 6.

| Workbook | Columns |
| --- | --- |
| Sales | A date, B customer, C invoice, D description, E income letter (`a` main sales), F amount with VAT; G works out the VAT |
| Purchases | A date, B supplier, C invoice, D description, E expense letter (`s` materials), F amount with VAT |
| Currentaccount receipts | A date, B source, C invoice, D reference, E code (`DR` a customer paid), F amount |
| Currentaccount payments | S date, T supplier, U invoice, V cheque or direct debit, W code (`CR` a supplier paid), X amount |

The script enters a £2,400 sale in July 2025, a £1,200 sale in August, a £720 purchase in July
and the two bank lines, then files the quarter ending 30 September 2025 on the simulator. diya-gl 1.2.115
derives box 1 £600, box 4 £120, box 5 £480, box 6 £3,000 and box 7 £600 from that package.

The Company package holds thirteen workbooks; the video fills three. Each has one sheet a month
(`Apr` to `Mar`). Sales and Purchases rows start at row 5, Currentaccount rows at row 6.

| Workbook | Columns |
| --- | --- |
| Sales | A date, B customer, C invoice, D description, E sales letter (`a` product A), F amount with VAT |
| Purchases | A date, B supplier, C invoice, D description, E expense letter (`a` advertising), F amount with VAT |
| Currentaccount receipts | A date, B source, C invoice, D reference, E code (`DR` a customer paid), F amount |
| Currentaccount payments | S date, T supplier, U invoice, V cheque or direct debit, W code (`CR` a supplier paid), X amount |

`videos/accounts-and-tax-from-excel-company.json` uses the Mar26 package (year ended 31 March
2026), the period the simulator's Companies House answers for PRECISION CODE LTD (00000007). It
enters sales of £7,200 and £3,600 and a £480 purchase on the March sheets, a receipt and a payment,
then drops the saved package on `web/public/companies-house/fileCompanyTaxReturn.html` and files
the accounts and the Company Tax Return together, as `videos/file-company-tax-return-with-accounts.json`
does from a DIYA-GL book.

### Taxi Driver: the cells the video fills

The Taxi Driver package holds one workbook, `Financialaccountsyearto050427.xlsx`, so the host's
`/` opens it. Each month has a `Sales<Mon>` sheet and a `Purchases<Mon>` sheet.

| Sheet | Columns |
| --- | --- |
| `SalesApr` | one row a day from row 5 (6 April); A date and B day are filled in; C customer, D sales mileage, E gross takings including tips, F other income; `E1` is the month's total |
| `PurchasesApr` | rows from row 5: A date, B supplier, C reference, D expense letter (`d` fuel and oil, `r` repairs and servicing, `t` road tax and insurance), E mileage, F amount with VAT; G to S sort F by the letter, with totals in row 1 |

`videos/itsa-quarterly-from-excel-taxi.json` types takings of £180, £210 and £165 on 6 to 8
April, a £45 fuel receipt and a £120 service, saves the workbook, and drops the saved package on
the quarterly update form for the quarter ending 5 July 2026 on the simulator. The figures the
script expects are turnover £555 and car, van and travel expenses £165. diya-gl 1.2.115 reads a
Taxi Driver workbook as the Basic Sole Trader template and refuses it ("This file does not match
the current Basic Sole Trader template"). The script records past the drop once Submit pins a
diya-gl that reads the Taxi Driver workbook.

### Self Employed: the year end from the package

`videos/itsa-year-from-excel-self-employed.json` (simulator) enters the year's last sale (£1,500 on
15 March 2027), a £300 purchase and the two bank lines on the `Mar` sheets of the Apr27 package,
saves each workbook, and drops the saved package on the annual submission page for 2026-27. It
asks for an Income Tax test user (`hmrcServices` with `mtd-income-tax`) and grants HMRC access from
the dashboard's business picker, as `itsa-year.json` does. It then saves the annual submission,
runs the intent-to-finalise calculation and makes the final declaration.

A stills-only run on the simulator reached the final declaration. The package's annual figures
import as 8 fields, all zero ("Imported 8 figures"), so the annual body carries only the Class 4
National Insurance exemption reason the scene chooses. An annual body with nothing in it answers
`RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED`. The workbooks work out VAT at the rate in `Apr!H2`
(20), so the £1,500 sale counts as £1,250 net.
### Basic Sole Trader: the quarterly update video

The Apr27 Basic Sole Trader package holds one workbook, `Financialaccountsto050427.xlsx`, with a
sales and a purchases sheet a month (`SalesApr` is tab 8, `PurchasesApr` tab 9, `SalesMay` tab 10,
`PurchasesMay` tab 11). In the empty package, sales rows start at row 4 and purchases rows at
row 5, because row 4 of a purchases sheet holds the mileage claim.

| Sheet | Columns |
| --- | --- |
| Sales | A date, B customer, C invoice, D how paid (`Bank`), E mileage, F gross sales, G other income |
| Purchases | A date, B supplier, C invoice, D payment method, E expense letter (`s` stock, `a` advertising), F mileage, G total |

`videos/itsa-quarterly-from-excel-sole-trader.json` hides purchases columns C, D and F, enters a
£1,500 sale and a £240 stock purchase in April, a £900 sale and £60 of leaflets in May, saves, and
drops the saved package on `web/public/hmrc/itsa/selfEmploymentPeriod.html` for the quarter ending
5 July 2026. The figures the script expects are turnover £2,400, cost of goods £240 and advertising
£60. With diya-gl 1.2.115 the page refuses the drop: "The book is a "bst" book; the ITSA
derivations read a self-employed (se) book." The script records past the drop once Submit pins a
diya-gl whose `deriveItsaQuarterlyUpdate` answers a Basic Sole Trader book.

### The product manuals: one script per product from the ladder workbooks

`videos/manual-basic-sole-trader.json`, `manual-self-employed.json`, `manual-company.json`,
`manual-taxi-driver.json` and `manual-payslip.json` walk each product's workbooks sheet by sheet.
They open the fixtures in `videos/fixtures/ladder/` (diya-gl's sample ladder, written by its
`save_workbook`; the README there names the command) with `collabora-sheet-host.js --file`, so
the workbooks hold a year of the cheese shop's figures. Each script is `auth: "none"` and stays in
Collabora: its Submit scene is a caption and a `sheetSave`. A scene that moves to another workbook
of a package starts with an off-camera `goto` to `/?workbook=<file name>`.

| Script                     | Fixture   | Scenes |
| -------------------------- | --------- | ------ |
| `manual-basic-sole-trader` | `L1/BasicSoleTrader.xlsx` | 6      |
| `manual-self-employed`     | `L4/SelfEmployed.zip`  | 8      |
| `manual-company`           | `L7/Company.zip`  | 14     |
| `manual-taxi-driver`       | `L8/TaxiDriver.xlsx` | 9      |
| `manual-payslip`           | `L7/Company.zip`  | 10     |

A package's workbooks link to each other (Financialaccounts.xlsx reads `Sales.xlsx` `Apr!$P$1`).
Collabora opens each workbook alone in its own jail, so its "links to external content" toast's
Allow cannot load a linked workbook. The sheet host writes each link's cached values from the
package's workbooks as last saved when it serves a workbook (`scripts/lib/video/externalLinkCache.js`),
and `sheetPrepare` hides the toast. A scene that types in one workbook saves it with `sheetSave`
before a workbook that links to it opens.

A note the workbook saves as always shown (the marginal relief note on `CorporationTax` I31) stays
on screen: Collabora ignores `.uno:HideNote`, `.uno:ShowNote` and `.uno:HideAllNotes` for it.

The address box shows a defined name in place of the address for a named cell (`VitalTax!C5`
shows `Q1_IncomeTurnover`), and nothing for a cell inside a merge other than its top-left one. In
either case `goToCell` waits out its timeout. Keep `cell` and `crop.cells` corners off named cells
and off the inside of merges.
