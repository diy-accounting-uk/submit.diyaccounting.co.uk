<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: simplify diya-gl.co.uk into the engine's data view

Status: reviewed 2026-12-12 by `plan-review-loop` in three rounds; round 3 changed DGS17's scope, and the operator boarded it as the plan has it on 2026-12-12. DGS1, DGS5, DGS8 to DGS12, DGS15 to DGS18, DGS20 and DGS21 are on prod with wave set dune (spreadsheets PR #243, 2026-12-13). DGS3, DGS13, DGS4, DGS6, DGS7, DGS14, DGS19 and DGS22 are held in `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_FENNEL.md` (operator, 2026-12-12). DGS3, DGS4, DGS6, DGS7, DGS13, DGS14, DGS19 and DGS22 are on prod with wave set fennel (spreadsheets PRs #248 and #250, 2026-12-15); DGS13's proof on https://diya-gl.co.uk is a row on `NEXT.md`; DGS23 holds DGS7's five items that need a design choice. Repository: `../spreadsheets.diyaccounting.co.uk` for every task. Code paths without a repository are under `../spreadsheets.diyaccounting.co.uk/web/diya-gl.co.uk/public/`. Screenshots are in `../private.diyaccounting.co.uk/engineering/diya-gl-product/simplify-2026-12-12/`. DGS8 to DGS12 are engine tasks. DGS2 is on prod with wave set equinox (spreadsheets PR #245, 2026-12-14).

## Operator assertions (verbatim)

Operator, 2026-12-12:

> Please create an opus 5.5 sub-agent to use the /frontend-design:frontend-design and /ui-ux-pro-max to review diya-gl's web interface and create a new PLAN_*.md doc to simplify it so that diya-gl is more of a raw data view of the diya-gl library and ingested spreadsheet data, it can be a view of an uploaded spreadsheet and a have the canned examples but no storage, so this is fine "On this device, no account: kept on this device until you clear your browser data; download the file to keep it for good." but not this "35-day sandbox, signed in: your records are kept for 35 days after each save, on any device." the only sign in that has persistence will be with a resident-pro bundle. on the attached screen the piuce chart summary thing should be a new tab instead of over the monthly summary rows, the checks on the right should be their own tab too. "Theme" should match the 3 state dark mode of submit, [Image #10] on the persistence this needs simplifying, a new tab I think look at this mess and advise, we have a top strip of types of product, then some more stuff about take it off line, then what looks like a full page header and a confusing panal about what is stored where and a blank panel on the right: [Image #11]. Primerily diya-gl is a place to test the diya-gl engine and it's ability to read and generate spreadsheets and link out to submit but it has become a confusing mixed bag and now with the PLAN_PRODUCT_DIYA_LEDGER.md we have a home for the product we can simplify diya-gl. Aso the trail balance is a mess, the lines buttons expand a list of lines which are usually off the screen so it doesn't look like anything is happening. [Image #12] [Image #13].

The operator's images, in the screenshots folder:

- Image #10: `year-view-pie-and-checks.png`
- Image #11: `home-persistence-panels.png`
- Image #12: `trial-balance-lines-offscreen.png`
- Image #13: `trial-balance-table.png`

Decisions already made, which this plan keeps:

- Only a Resident Pro sign-in keeps a DIYA-GL book in the account (`PLAN_PRODUCT_DIYA_LEDGER.md` LD15).
- The free 35-day sandbox goes (`NEXT.md` row SBX1).
- DIYA Ledger is the owner-facing product (`PLAN_PRODUCT_DIYA_LEDGER.md`). diya-gl.co.uk stays as the data and file format view.
- Google Drive leaves diya-gl.co.uk; editing (line edits, undo, check fixes) stays; the home page opens on the start page and loads no example on arrival (operator, 2026-12-12).

## Goals

Each goal restates part of the operator's assertion above. The accessibility bar is a gate shared by every task (see "Gates shared by every task").

1. diya-gl.co.uk is a raw data view of the diya-gl library and of the spreadsheet data it reads: a place to test the engine reading and generating spreadsheets.
2. It shows an uploaded spreadsheet and the canned examples.
3. It links out to Submit.
4. It keeps no storage. The page may say "On this device, no account: kept on this device until you clear your browser data; download the file to keep it for good." It never offers the 35-day sandbox. Only a Resident Pro sign-in keeps a book in an account.
5. Where the book is kept is said once, simply, in a tab of its own. The stacked product strip, the offline strip, the second full-page header, the storage panel and the blank right panel go.
6. The summary charts are a tab of their own, not above the month rows. The checks are a tab of their own.
7. The theme control matches Submit's three-state dark mode control.
8. In the trial balance, an account's lines show where the person pressed, so the press visibly does something.
9. DIYA Ledger (`PLAN_PRODUCT_DIYA_LEDGER.md`) is the home of the owner-facing product, so diya-gl.co.uk drops what serves only that product.

## Where it stands

The site loads the default example (BrickWork Pro Ltd, Year view) on arrival at `https://diya-gl.co.uk/` (`index.html:87-93`). Product pages (`bst.html`, `se.html`, `taxi.html`, `ltd.html`) open on the "View your records in DIYA-GL" chooser. axe-core 4 (WCAG 2.0 to 2.2 A and AA tags) finds no violation today on the home page at 1440 and 390, the trial balance at 1440 and 320, or `ltd.html` at 1440. The problems below are layout, focus and copy faults that axe does not test.

### The home strip, above the app header

`index.html:97-131`, styles `diya-gl.css:2684-2765`. It has four parts and two labels in tracked capitals.

| Region | What it is for | Serves the purpose? |
|---|---|---|
| "Your records, free in the browser" product links (`index.html:98-104`) | Go to a product page | Partly. A product choice matters only before a book is open. It is selling copy above an open book. |
| Tier strip (`index.html:105-118`) | Says where records are kept | No. It names the 35-day sandbox (`:110-112`), which goes. Its hidden line `tier-resident-pro` (`:114-117`) calls the £199 practice tier "Resident Pro"; the catalogue calls it Resident Tax Agent, £199.99, and Resident Pro is £39.99 (`web/public/submit.catalogue.toml:240-266`). |
| "Take it offline" runners (`index.html:119-125`) | Download the offline runner of each product | Yes, it tests the engine from `file://`. It does not need to sit above every book. Version strings such as "v1.2.114+66d2fc9b0" fill the row. |
| "Also from DIY Accounting" (`index.html:126-130`) | Links to Spreadsheets and Submit | The footer has the same two links (`index.html:226-230`). |

At 390 wide the strip is 495 pixels tall, 59% of an 844-pixel screen. At 320 it is 515 pixels (`live-home-390.png`, `live-home-320.png`). The book starts below it.

### The app header

`index.html:164-205`. A second header starts under the strip, with its own mark, an `h1`, and up to six buttons: Theme, Sign in, Checks, Undo, New, Save. The icons are emoji and symbol characters (☼, 👤, 📋, ↶, 📄, 💾). With the strip above, the page reads as two sites stacked (Image #11).

- **Theme** (`index.html:167-176`, `shell.js:3540-3561`) has two states. It reads only the `data-theme` attribute, so on a device set to dark the first press sets "dark" and nothing changes on screen. Measured on the live site: body colour `rgb(16, 25, 25)` before and after the first press. `aria-pressed="false"` while the page shows dark. Once pressed, the device setting can not be chosen again. The stored choice (`diya-books-theme`) is applied after `DOMContentLoaded`, so a stored dark choice paints light first.
- **Sign in** (`index.html:177-186`, `cloud.js:594`) says "Sign in to save to a 35-day sandbox". It opens a popover account panel (`cloud.js:906-912`).
- **New** and **Save** (`index.html:199-204`) repeat in the mobile action bar (`index.html:218-222`) and in the inspector ("Save workbook", `shell.js:3442-3450`). Save opens a menu (`shell.js:3632-3652`) that mixes downloads, the Submit hand-off, "Record a filing made elsewhere", account save and Google Drive.

### The tab strip

`shell.js:891-925`. Limited Company has 16 tabs (`products/ltd.js:724-836`), in tracked capitals. They are `role="tab"` buttons with no `tabpanel` and no arrow-key handling. Each view is also a URL (`?view=`), so the strip is navigation, and links with `aria-current` describe it better. The first tab, Home (`shell.js:1810-1838`), lists the same views again with the workbook sheets each one reads.

### The headlines strip, on every view

`shell.js:859-875` puts the headlines (`headlines.js`) at the top of every loaded view: four totals, two donut charts with "Show as table", and a "Through the year" disclosure. Image #10 shows it above the month rows. On the trial balance it is above the table too (Image #13 shows its "Show as table" buttons at the top). At 390 the trial balance table starts about 2,100 pixels down (`live-tb-390.png`). "Through the year" is a `details` element (`headlines.js:770`) whose marker is hidden, so it looks like a heading with nothing under it (`live-home-1440.png`).

### The inspector: checks in a right rail, a drawer, and bottom bars

`index.html:211-222`, `shell.js:780-811`, layouts `diya-gl.css:1942-2047`.

- On a wide landscape screen the checks sit in a 480-pixel right rail (Image #10). On a portrait desktop they go behind a "Checks" button and a drawer. On a phone they go behind a "Book / Checks" tab bar and a drawer, with a "New book / Save workbook" bar fixed under it. Four layouts exist to place one panel.
- The rail renders twice on every render: once in the rail and once in the drawer (`shell.js:804-806`).
- With no book open, `render()` empties the rail (`shell.js:790-795`) but the CSS still shows it. On `ltd.html` at 1440 it is a blank white box, 480 by 808 pixels, beside the chooser (Image #11, `live-ltd-empty-1440.png`).
- The rail's content is the engine test: "1110 Pass, 1 Need attention, 0 Differ from workbook" (`shell.js:3188-3222`), the book checks with their fix helpers, and the engine checks. It needs more room than a rail gives it.

### The chooser

`shell.js:1031-1066`. "View your records in DIYA-GL", the continue offer, Choose a file, the drop hint, "Start a new book", "New book from a company", then the examples. It sits in one centred column (Image #11). On `index.html` it is reached only when a saved book exists or by "New", because the page loads its default example first.

### The donation prompt

`shell.js:4353-4357` shows "DIYA-GL is free to use. If it helps, please consider a donation." as a floating box each time the Year view loads with lines. At 1440 it covers the runner row on arrival (`live-home-1440.png`). The consent banner from `lib/consent-banner.js` draws without the page's styles at the foot of the page (Image #12).

### The Year view

`shell.js:1843-1997`.

- Every month row reads £0.00 for Cost of sales, Total admin expenses and Operating profit. The Year total row reads £53,000.00, £40,731.00 and £18,769.00 (`ltd-brickwork-pro-vat`). The same holds for `ltd-scenario-full`: £18,786.67, £151,547.94 and £170,948.73 for the year, £0.00 each month. For an engine test bench this is a wrong figure on screen.
- The cause is in the engine. `buildMonthlyProfitAndLoss` (`app/lib/calculators/ltd.js:2448-2499`) writes the twelve month columns only for the rows it passes to `setRow`. Rows 11, 14, 16, 18, 19, 20, 35, 36, 41, 43, 44 and 45 get column B alone (`:2467`, `:2470-2475`, `:2484-2485`, `:2491-2497`). The page reads each month from those columns (`products/ltd.js:445-458`, `derive`), and `num(undefined)` gives 0. The workbook computes them: the template's `MnthP&L` has `C14` as a shared formula and `C41` as `SUM(C18:C40)`. In a package downloaded from an edited book, `C11` and `C14` read £2,375.00, `C36` £30.00 and `C41` £5,768.00 for April, where the page shows £0.00. DGS8 fixes the engine; DGS6 keeps the view part.
- The month table scrolls inside itself (`.year-table-scroll`, 646 pixels high for 1,452 pixels of rows), inside a scrolling page. The full-page screenshot shows Apr, May and Jun and then the year total (`live-home-1440-full.png`).

### The trial balance

`products/ltd-ledger.js:319-435`.

- Each of the 69 rows of `ltd-scenario-full` has a "Lines" button in a column with an empty header (`:365-369`, `:394`).
- The lines open in a panel after the whole table and the "lines post to no account" note (`:407`). Measured: after pressing Lines on account 1200, the page does not move; the panel starts 3,929 pixels below the top of the screen, more than four screens down, and holds 143 rows (`live-tb-after-lines-1440.png`, Image #12). Nothing in view changes, so it looks as if nothing happened.
- The whole view re-renders, and focus falls to `body`. A keyboard or screen reader user loses their place (WCAG 2.4.3).
- At 390 and 320 the table is 514 pixels wide in a 358 or 288-pixel card.

### Every page, product and view

Screenshots named `full-<page or product>-<view>-<width>-<scheme>.png` are in the screenshots folder. They cover 188 views of the 14 examples on the live site (build `4dfc3a2e81ab`, engine v1.2.114).

### Start pages and the product pages

- `index.html` still loads BrickWork Pro Ltd on arrival. Its `h1` text is "BrickWork Pro LtdYear": the separator is drawn by CSS, so a screen reader reads the two words as one (`full-index-1440-light.png`).
- At 390 the logo shows "DIYA" without "-GL", and the header holds four emoji buttons with no visible text (`full-index-390-dark.png`).
- `ltd.html` offers five examples (`ltd-brickwork-pro-accruals` and `ltd-brickwork-pro-payroll` included); the other product pages offer three.
- The "Loaded <name> (example)" toast sits fixed at the foot of the screen (`diya-gl.css:2058-2084`). At 1440 it covers CT600 box 2; at 390 it covers the first chart legend (`full-ltd-ct600-1440-light.png`, `full-se-payroll-390-dark.png`).
- After the first edit the address drops `?example=` and `?view=`. A reload then lands on the chooser with "Continue where you left off", which names the book by its example key (`ltd-brickwork-pro-vat`) and not by the business.

### Across every view

- At 390 every view starts with the headlines: the view's own `h2` is 1,391 to 1,457 pixels down. On a phone a person who chooses "Payroll" sees four totals and a chart (`full-se-payroll-390-dark.png`). DGS2 moves the headlines to the Summary tab.
- The view root is `aria-live="polite"` (`index.html:210`, `bst.html:100`, `se.html:100`, `taxi.html:100`, `ltd.html:101`). Every render asks a screen reader to read the whole view again.
- Four views have no `h2`: Basic Sole Trader Income Tax and SA103S, Taxi Driver Tax and SA103S. Heading case differs between products: "Fixed Assets" and "Fixed assets", "Business Details", "Business details" and "Book details".
- Tracked capitals label most table heads: 77 on the Ltd trial balance, 65 on the SE bank book. Text under 12 pixels: 189 cells on SA103F, 102 on the SE VAT return, 75 on the Ltd trial balance.
- At 390, 24 of the 48 views captured hold a table wider than the screen inside a horizontal scroller. The document itself never scrolls sideways.

### Every product: the Year view

Each month column should add up to the Year total row. A script read every column of every example. The columns that do not:

| Example | Column | Months add to | Year total |
|---|---|---|---|
| All five Ltd examples | Cost of sales and 10 more | £0.00 | the figure |
| `bst-sp-sixty` | Motor expenses | £2,898.50 | £3,233.00 |
| `bst-scenario-basic` | Motor expenses | £7,598.25 | £7,598.00 |
| `taxi-scenario-basic` | Capital allowances | £0.00 | £1,440.00 |
| `taxi-scenario-sp-sixty` | Fuel, repairs, road tax | £5,058.50 | £0.00 |
| `taxi-scenario-sp-sixty` | Mileage allowance | £0.00 | £7,420.00 |
| `se-scenario-advanced` | Sales turnover | £339,199.96 | £339,200.00 |

- The Ltd rows are DGS8. The 10 more are materials, gross profit, PAYE wages, directors' wages, employer NI, bank charges, total admin expenses, operating profit, interest received and profit before tax.
- The `bst-sp-sixty` and `taxi-scenario-sp-sixty` rows are the mileage route. The months show the actual costs entered; the year takes the mileage allowance in their place. The capital allowances are a year-end figure with no month. The view shows them under the months with no row to explain the step from the months to the total. DGS6 adds that row.
- The `bst-scenario-basic` and `se-scenario-advanced` rows differ by pence: the workbook rounds the year to whole pounds or per line.

### Basic Sole Trader

Views: Home, Year, P&L, Stock, Debtors & Creditors, Fixed Assets, Income Tax, SA103S, Business Details, Admin. Examples: `bst-scenario-basic`, `bst-brickwork-pro-nonvat`, `bst-sp-sixty`.

- No line of `bst-scenario-basic` carries a `paymentMethod` (`examples/precision-code-ltd/bst/lines.jsonl`, 0 of 528; the other two BST examples carry it), and the add row has no field for it. The engine counts every line with no payment as outstanding (`app/lib/calculators/bst.js:95-97`), so Debtors & Creditors lists the year's whole sales as owed: £420,340.00 against turnover of £409,180.00, and the headline says "owed to you £420,340.00" (`full-bst-debtors-creditors-1440-light.png`). The view is faithful to the workbook; the example data and the add row are not. DGS17.
- `bst-scenario-basic` shows the VAT registration warning at £409,180.00. The business is not VAT registered, so the warning is right.

### Self Employed

Views: Home, Year, Bank book, Payroll, P&L, Quarterly, Forecast, Stock, Ledgers, Fixed assets, Income Tax, SA103S, SA103F, VAT return, Book details, Admin. Examples: `se-scenario-advanced`, `se-brickwork-pro-nonvat`, `se-brickwork-pro-vat`.

- `se-scenario-advanced` loads with 5 engine warnings. Each states a known difference between the workbook's VitalTax and SA103F sheets ("VitalTax annual sales (G5) excludes the Other Income ..."). They are engine-test content and belong on the Checks tab.
- `se-brickwork-pro-nonvat` is not VAT registered. Its VAT return view still prints Quarter 1 with a payment date and box 6 at £18,700 (`products/se-forms.js:314`). DGS16.

### Taxi Driver

Views: Home, Year, P&L, Vehicles, Tax, SA103S, Quarterly, Forecast, Business Details, Admin. Examples: `taxi-scenario-basic`, `taxi-scenario-sp-sixty`, `taxi-scenario-kestrel`.

- The add-fare row offers Miles with no hint (`products/taxi-takings.js:643`). On the actual-cost route one fare with 10 miles adds a £4.50 mileage figure to the P&L view (`PurchasesMar!A2`) and a warning that lists 181 other fare days (`app/lib/book-checks/taxi.js:76`). DGS18.

### Limited Company

Views: Home, Year, Bank, Ledgers, Trial balance, P&L, Stock, Fixed assets, Business details, Admin, Accounts, Corporation tax, CT600, VAT returns, Payroll, Company. Examples: `ltd-scenario-full`, `ltd-brickwork-pro-vat`, `ltd-brickwork-pro-nonvat`, `ltd-brickwork-pro-accruals`, `ltd-brickwork-pro-payroll`.

- Every example loads with at least one check that needs attention. `ltd-scenario-full` has 6: the VAT threshold warning on a VAT-registered company (DGS10), a stock journal on account 1100 (TXN-0703, TXN-0704), 23 lines with no standard-rate code, and 3 more. `ltd-brickwork-pro-vat` and `-accruals` have the VAT threshold warning. `-nonvat` and `-payroll` have "Every transfer between the company's own accounts appears on both of them". DGS10 and DGS17.
- The VAT threshold warning compares gross sales (£135,000.00 on `ltd-brickwork-pro-vat`) with the threshold, on a company that is already registered (`app/lib/book-checks.js:331-357`). Turnover net of VAT is £112,500.00.
- Ledgers: both creditors tables print "Total £2,718.00" and then "Per trial balance -£2,718.00", the same figure with the other sign. The row is meant to show only when the two differ; the test compares the positive listing with the signed trial balance cell (`products/ltd-ledger.js:478`). DGS15.
- VAT returns on a company that is not VAT registered (`-nonvat`, `-payroll`): the view prints five quarters with payment dates, and a purchase moves box 7 (`products/ltd-forms.js:668`). DGS16.
- "What the five returns cover" lists three period ends for each quarter ("Quarter 1 covers the periods ending 2025-04-30, 2025-05-31, 2025-06-30"), which reads as three returns.
- The bank add row offers codes as bare letters: BS, BD, BC, DR, K, LDR, LCR, RV, RC, DL, X for a receipt and 17 for a payment. Nothing says that B is bank charges or RP is PAYE paid.
- The Send to Submit dialog offers "VAT return" only, and asks for the VAT period end as a free date (`submit-handoff.js:72-73`) although the VAT returns view knows the book's quarters. It offers no accounts or CT600 hand-off. DGS19.

### The format page (`spec.html`)

- It wears the spreadsheets site's header and `h1` "DIY Accounting Spreadsheets", with its navigation (Products, Download, Knowledge Base). It loads `spreadsheets.css` only.
- It ignores the dark setting: the body stays `rgb(247, 250, 250)` under a dark device (`full-spec-1440-dark.png`).
- At 390 the field table (`.spec-table`) is 1,061 pixels wide and the document scrolls sideways to 734 pixels. That fails WCAG 1.4.10 reflow (`full-spec-390-light.png`).
- It links `favicon.svg` (`spec.html:9`), which is not in git; the live site answers 403.
- The page is 51,889 pixels tall at 1440. It belongs on the site: it is the file format the engine reads and writes.

### The probe pages

- `probe.html` loads the SP Sixty Driving BST book with the engine bundle and prints the book, the results and 87 checks as raw JSON, 31,804 pixels tall. It is the bundle gate for `diya-gl-bundle-gate.browser.test.js`.
- `save-probe.html` loads the same book and offers two save buttons through `save.js`. `diya-gl-save.browser.test.js` drives it.
- `headlines-probe.html` mounts the headlines strip from a snapshot that a test passes in. Opened by a person it is a blank page with a footer (`full-headlines-probe-1440-light.png`). `diya-gl-headlines.browser.test.js` drives it.
- All three are `noindex, nofollow` and absent from `sitemap.xml`, but they are deployed and answer 200. They do not follow the theme. They are test fixtures and do not belong on the public site. DGS21.

### Entering and changing data

Data was entered in the live page, and every view of the book was read before and after each change (970 figures on a Ltd book). The VAT books take an entered amount as gross and post one sixth to VAT.

| # | Change | Report | Expected | Shown | Verdict |
|---|---|---|---|---|---|
| 5 | Ltd VAT: sale £1,200 gross | Ledgers, debtors c/f | Listing moves, or a fix | Listing £12,060; check fails | Fault |
| 6 | Ltd VAT: sale £1,200 gross | Checks | No new warning | VAT code warning | Fault |
| 9 | Purchase £600 gross | Year, April cost of sales | +£500.00 | £0.00 | Fault |
| 12 | Bank payment £30, code B | Year, April admin | +£30.00 | £0.00 | Fault |
| 15 | Remove the sale | Turnover; VAT; CT | −£1,000; −£200; −£190 | as expected | Right |
| 16 | same | Entries grid | Pair marked, read-only | Two £1,200.00 rows | Fault |
| 21 | Reopen the package | Names, codes, checks | As the book | Names and codes lost | Fault |
| 23 | Ltd payroll: payslip £500 | P&L PAYE wages | +£500.00 | +£1,048.00 | Fault |
| 24 | Ltd payroll: payslip £500 | Directors' wages | £12,576.00 | £12,028.00 | Fault |
| 25 | Ltd payroll: payslip £500 | Payroll, April | Employees £3,100.00 | £3,648.00 | Fault |
| 27 | Ltd payroll: fixed asset £2,400 | VAT box 7, not registered | No VAT return | 12,630 to 15,030 | Fault |
| 32 | Example as loaded | Debtors & Creditors | Year-end debtors | £420,340, all sales | Fault |
| 40 | Taxi: fare £250, 10 miles | Checks | No new warning | 181 fare days flagged | Fault |

The table keeps the 12 faults and row 15. The other 28 changes moved every report as expected, at once. Notes by row:

- Rows 1 to 21 use `ltd-brickwork-pro-vat`, April 2025.
- Row 5: the closing-debtors listing is a register in the book, so an added unpaid sale leaves it at £12,060.00 while the trial balance says £13,260.00. The engine check "Published balance sheet: trade debtors = closing debtors" then fails (`app/products/ltd/checks/index.js:233-236`), with no helper. `diya-gl-ltd-edits.browser.test.js:317` and `:392` expect this failure. DGS12.
- Row 6: the add row writes the line with no `taxCode` or `taxRate` (`edits.js:357-365`), so the Ltd check "Every sale and purchase of a VAT-registered company is standard rated at 20%" (`app/lib/book-checks/ltd.js:483`) flags it, and flags its reversal too. DGS13.
- Rows 9 and 12: DGS8 (`full-ltd-year-after-purchase-months-zero-1440.png`).
- Row 15: on Ltd, Remove keeps the line and adds a credit note `NEW-0001-R1` (`app/lib/diya-gl-edits.js:238-248`). On BST, SE and Taxi it takes the line out.
- Row 16: the grid shows the line and its credit note as two plain rows of £1,200.00, each with an amount field and a remove button (`shell.js:2223-2275`). An edit to either is refused with the engine's own text: "That edit did not apply: changeLineAmount refuses NEW-0001: it is reversed by NEW-0001-R1 ..." (`shell.js:1645`). The remove confirmation has no Cancel button (`full-ltd-reversal-pair-1440.png`). DGS14.
- Row 21: the figures read back equal, but the trial balance takes the workbook's generic names ("Product A" for 4000 "Building work", "Telephone Postage & Stationery" for 5501 "General admin"), the CIS liability loses its name, the employees lose their role and the director his NI category. 85 purchase lines come back with no tax code, and a stock journal on 1100 (JNL-0009) appears. DGS11.
- Rows 23 to 25: the trial balance is right; the monthly P&L, the accounts and the payroll view are wrong. The month split between directors and employees goes by position: the first entry of a month belongs to the first employee (`app/lib/calculators/ltd.js:964-968`, `:1152-1155`, `:3012-3040`). A second payslip in a month moves the director's pay into the employees' column and puts Tom Davies's £500 in the directors' column (`full-ltd-payroll-director-split-1440.png`, `full-ltd-pl-after-payslip-1440.png`). DGS9.
- Row 27: `ltd-brickwork-pro-payroll` is not VAT registered (`diya-gl:vatRegistered = false`). DGS16.
- Row 32: DGS17.
- Row 40: DGS18.

## The design

### Principles

- **The data is the interface.** Every pixel above the fold on a loaded book shows the book: what was read, what was computed, what differs. Selling copy and product choice live on the start page only.
- **One of each.** One header. One row of tabs. One place that says where the book is kept. One way to download.
- **Nothing empty.** A region with nothing to show is not drawn.
- **Keep the house style.** The teal palette, Arial and the monospace figures in `diya-gl.css:19-105` stay. Labels move to sentence case; the tracked capitals (`.caps-label`) go. Emoji icons become inline SVG icons with text labels.

### The start page (no book open)

Every page (`index.html` and the four product pages) opens here unless the address names a book (`?example=`, `?book=`, `#book=`, a company link). The index lists every product's examples; a product page lists its own first.

``
+--------------------------------------------------------------------------------+
| DIYA-GL  Open a DIYA-GL book                                   [theme]         |
+--------------------------------------------------------------------------------+
| Open a book                          | Examples                                |
| Read a DIY Accounting spreadsheet    | [Limited Company] [Self Employed]       |
| or a DIYA-GL book with the engine.   | [Basic Sole Trader] [Taxi Driver]       |
| Nothing is uploaded.                 |  Precision Code Ltd   ltd-scenario-full |
| [Choose a file]  or drop one here    |  BrickWork Pro Ltd    ltd-brickwork-... |
|                                      |  ...                                    |
| Continue where you left off          |                                         |
|  ltd-brickwork-pro-vat, 12 Dec 15:47 |                                         |
|  [Continue] [Discard]                |                                         |
|                                      |                                         |
| Start a new book  [Blank] [From a company]                                     |
|                                                                                |
| Where your book is kept                                                        |
|  On this device, no account: kept on this device until you clear your browser  |
|  data; download the file to keep it for good.                                  |
|  Resident Pro keeps it in your account, on any device. [Sign in]               |
|                                                                                |
| > Use it offline (four runner files, engine v1.2.114)                          |
+--------------------------------------------------------------------------------+
| Spreadsheets . Submit . The DIYA-GL file format . licence . engine version     |
+--------------------------------------------------------------------------------+
``

- Two columns at 900 pixels and wider; one column below. The examples column replaces the blank rail.
- The example list is grouped by product with a four-button switch. This replaces the product strip. A page loads one product's manifest (`index.html` loads Limited Company only), so an example of another product is a link to that product's page with `?example=<key>`.
- "Where your book is kept" holds the operator's approved sentence for this device, and one line for Resident Pro. The 35-day sandbox line goes.
- The runners move into a closed "Use it offline" disclosure. The version shows once, in its summary.
- The Spreadsheets and Submit links stay in the footer only.
- The index stops loading its default example on arrival. A test bench starts by choosing what to test, and an example is one press away. Deep links (`?example=...&view=...`) work as today.

### A loaded book

``
+--------------------------------------------------------------------------------+
| DIYA-GL  BrickWork Pro Ltd                     [Undo]  [theme]                 |
+--------------------------------------------------------------------------------+
| Book  Summary  Checks (1) | Year  Bank  Ledgers  Trial balance  P&L  ...       |
+--------------------------------------------------------------------------------+
|                                                                                |
|   the chosen view, full width                                                  |
|                                                                                |
+--------------------------------------------------------------------------------+
``

- **Header.** The mark (a link to the start page), the business name, Undo when there is something to undo, and the theme control. Where the book is kept is said in the Book tab only. Sign in, Checks, New and Save leave the header.
- **Tabs.** One `nav` of links, each `?view=<id>`, the current one with `aria-current="page"`. A click switches the view in the page with no reload, as the tab buttons do today, so an uploaded book stays open. Three book tabs come first, then a divider, then the product's views. Home goes; the shell prints each view's `sheets` (the manifest field Home listed) in one line under the view. Limited Company has 18 tabs. In sentence case without tracking they fit 1440 pixels; where they do not, the strip scrolls with its edge fades as today (`shell.js:944-949`).
- **No rail, drawer or bottom bars.** The view is full width at every size. The four layouts become two: wide (the month table) and phone portrait (the month cards with the sticky year totals, as today).
- The default view after a book loads stays Year.

### The Book tab: one place for where the book is kept

This is the tab the operator asked for. It holds everything that is about the book as a file.

1. **Where this book is kept.**
   - Not signed in: "On this device, no account: kept on this device until you clear your browser data; download the file to keep it for good." Then the time of the last autosave.
   - Signed in with Resident Pro: "In your account: kept until you delete it, on any device." Then Save to my account, the account's books, and Sign out.
   - Signed in without Resident Pro: "Saving a DIYA-GL book to your account needs Resident Pro, £39.99 a year." Then a link to Submit's bundles page (`submitOrigin` + `/bundles.html`). There is no Save; books the account already holds still list, with Open, until they expire. diya-gl.co.uk starts no Stripe checkout of its own (`cloud.js:1763` goes).
   - Not signed in, below the device line: "Resident Pro keeps it in your account." and Sign in.
2. **Download.** Three buttons, the generated files: the DIYA-GL book (`.zip`), JSON (`.json`), the spreadsheet package (`.zip`). After the first download in a session, the donation line shows here, inline, under the button pressed.
3. **Send to Submit.** "File with DIY Accounting Submit" for each activity the book supports (`submit-handoff.js`), and "Record a filing made elsewhere" (`shell.js:3895-4130`).
4. **Open another book.** Choose a file, the examples, Start a new book. This is the start page's content without the "kept" section.
5. **Use it offline.** The runner links.

The account popover (`cloud.js:906-912`), the save menu (`shell.js:3632-3700`), the New and Save buttons and the mobile action bar go. Their actions are here.

### The Summary tab

The headlines strip, moved from the top of every view. The four totals, the two donut charts with "Show as table", and the "Through the year" charts. "Through the year" becomes a section with a heading, open, with no disclosure. `mountHeadlinesStrip` (`shell.js:859-875`) runs only for this tab.

### The Checks tab

The rail's content at full width, in this order:

1. One line of counts: "1,110 checks pass. 1 needs attention. 0 cells differ from the workbook." "Recalculated" replaces "differ from the workbook" once the book is changed, as today.
2. The checks that need attention, each with its helper (Preview, Apply, Go to the line), as today (`shell.js:3284-3440`).
3. When cells differ, a table of them from `SNAPSHOT.drift`: sheet and cell, the workbook's value, the engine's value. This is the core test of reading a spreadsheet, so it gets a table and not a count alone.
4. "66 book checks pass" and "1,044 engine checks pass", closed.

The tab label carries the count that needs attention: "Checks (1)"; its accessible name is the same text (WCAG 2.5.3). The rail's "Save workbook" button goes.

### The trial balance: lines under the account

``
| Account                                   | Debit        | Credit      |
| > 1100  Stock                             |    £6,000.00 |             |
| v 1200  Current account                   |  £181,215.43 |             |
|   +-------------------------------------------------------------------+ |
|   | 1200 Current account, year 1 April 2025 to 31 March 2026, 143 lines| |
|   | Date        Source           Description           Debit   Credit | |
|   | 2025-04-01  Currentaccount   ...                                 ... | |
|   | Total                                         £181,215.43         | |
|   | [Close the lines for 1200]                                        | |
|   +-------------------------------------------------------------------+ |
| > 1210  Savings account                   |   £10,275.00 |             |
``

- The account cell is the control: a button holding the code and the name, with a chevron and `aria-expanded`. The Lines column and its empty header go.
- The lines open in a row inserted directly under the account, spanning the table. One account is open at a time, as today (`view.account`).
- After the render, focus moves to the lines region's heading (`tabindex="-1"`). The region scrolls into view with `block: "nearest"` and a `scroll-margin-top` equal to the header and tab strip heights, so nothing sticky covers it (WCAG 2.4.11). Smooth scrolling only when reduced motion is not set.
- The lines end with their own total, which equals the account's balance. "Close the lines for 1200" sits at the end. Escape also closes. Both return focus to the account button.
- At 390 and 320 the table scrolls sideways inside its own box, as the other wide tables do; the document does not.
- The "lines post to no account" note becomes a short list under the totals.

### The theme control: copy Submit's

Copy from `submit.diyaccounting.co.uk/web/public/widgets/page-chrome.js:90-162` and `css/header.css:158-209`:

- Three modes in this cycle: `device`, `light`, `dark` (`THEME_MODES`). Stored in `localStorage` under `colourScheme`. A missing, unknown or unreadable value is `device`.
- `applyTheme`: `device` removes `data-theme` from `html`; `light` and `dark` set it.
- Apply the stored mode as the script loads, in `<head>`, before the page paints. A new `theme.js` loads without `defer` in the head of every page (`index.html`, `bst.html`, `se.html`, `taxi.html`, `ltd.html`). `scripts/build-runner.mjs` inlines every script tag of a page, so the runners carry it with no change to the build.
- The button: `<button type="button" class="theme-toggle">` holding a 24-pixel inline SVG with the path for the current mode (`THEME_ICON_PATHS`), at least 2.75rem square, icon filled in the brand colour.
- Its `aria-label` and `title` are one sentence per mode, Submit's English text: "Colour scheme: device setting. Switch to light.", "Colour scheme: light. Switch to dark.", "Colour scheme: dark. Switch to device setting." `data-theme-mode` carries the mode. No `aria-pressed`, which can not express three states.
- The CSS needs no new colour rules. `diya-gl.css:57-105` and `:2342-2351` already use `:root:not([data-theme="light"])` under `prefers-color-scheme: dark` and `:root[data-theme="dark"]`, which is Submit's contract (`css/tokens.css:94-135`).
- `shell.js:3540-3561` and the key `diya-books-theme` go. A person who chose a theme before chooses it once more.

### The Year view: months, year-end adjustments, total

Every column obeys one rule: the twelve months plus the year-end adjustments equal the Year total. The engine supplies the month figure for every row the workbook computes by month (DGS8). Between the last month and the Year total, a row "Year-end adjustments" holds what the workbook adds for the year alone: capital allowances, the mileage allowance in place of the actual costs, the closing stock movement, and rounding to whole pounds. Each adjustment cell names its source in its accessible name ("Mileage allowance in place of fuel, repairs and road tax"). A column with no adjustment shows a dash. The month table scrolls with the page, with no scroller of its own.

### The entries grid

- A line and the credit note that reverses it show as a pair. The original reads "Reversed by NEW-0001-R1"; the credit note reads "Reverses NEW-0001" and shows its amount with a minus sign. Neither row has an amount field or a remove button.
- A refused edit says what to do in the page's words: "This entry is reversed. Add the corrected entry as a new one." The engine's message goes to the console only.
- Remove asks for its reason with Remove and Cancel; Escape cancels; focus returns to the row's remove button.
- The account cell shows one control: the select, whose option text is "4000 — Building work". The name and code above it go.
- In a VAT-registered book the add row has a VAT select: Standard 20% (the default), Reduced 5%, Zero, Exempt, Outside the scope. The line it writes carries `taxCode` and `taxRate`.
- The purchases add row has the reference field the sales row has.
- The bank add row names each code: "B — Bank charges", "RP — PAYE paid to HMRC". The manifest holds the codes only (`bankCodesFor`, `products/ltd.js:158-171`), so the names are added there, in the words of the workbook's bank column headings.
- The Year total row does not cover the add row. It sticks only while the table scrolls under it, and it is drawn below an add row that has focus (WCAG 2.4.11).

### Every view

- One `h2` per view, in sentence case, the same words as its tab: "Fixed assets", "Business details", "Income Tax", "SA103S".
- The view root is not a live region. A short status line (`#toast`) says what changed after an edit, as today.
- The toast sits in the top right under the header, clear of the view, and leaves after five seconds. It never covers a form field.
- A view for a return the business does not make says so and shows no boxes: "This company is not VAT registered, so it makes no VAT return." The tab stays, so a test can open it.

### Examples load clean

Each example loads with no check that needs attention, unless its note names the check it shows. A warning that an example keeps on purpose is in the example's note on the start page ("a transfer entered on one account only"). `bst-scenario-basic` carries a `paymentMethod` (`bank` or `cash`) on each sale and purchase paid in the year, as the other two BST examples do, so Debtors & Creditors shows the year-end debtors and creditors.

### The format page

`spec.html` is written by `app/bin/build-diya-gl-spec.js` (`npm run build:diya-gl-spec`, which `deploy.yml` runs on every deploy), so the change is made in that script. The page gets the diya-gl header and footer, the theme control and `diya-gl.css`. Its wide tables scroll inside their own box with a visible label ("Field table, scrolls sideways"), so the page reflows at 320. Its icon links `icon.svg`, which the site serves.

### What leaves diya-gl.co.uk

| What | Where it goes | Why |
|---|---|---|
| The 35-day sandbox: tier line, sign-in text, account panel text, sandbox events (`index.html:110-112`, `cloud.js:594, 884, 903, 909`, `diya-gl-events.js:49-52`, `cloud.js:1404-1420`) | Nowhere | SBX1 and LD15 |
| The product strip as selling copy, the tier strip, "Also from DIY Accounting" | The spreadsheets site and Ledger sell; the footer keeps the two links | Not engine testing |
| Stripe checkout for Resident Pro (`cloud.js:1763`) | Submit's bundles page | Link out to Submit; Ledger owns the in-product upsell (SUB2, LDG9) |
| Save to and open from Google Drive (`drive.js`, the menu item at `shell.js:3648-3650`) | Ledger (LD15, S3, LDG9) | Drive is a store; the operator's list for diya-gl is this device and the downloaded file |
| The floating donation prompt (`shell.js:4299-4357`) | An inline line in the Book tab after a download | It covered content on arrival |
| The Home view (`shell.js:1810-1838`) | One line under each view that names the sheets it reads | It repeated the tab strip |
| `probe.html`, `save-probe.html`, `headlines-probe.html` and their scripts | They stay in the repository for the tests; the deploy leaves them out | Test fixtures; `headlines-probe.html` is blank to a visitor |


### What stays because it tests the engine

- Reading files: `.xlsx`, package `.zip`, DIYA-GL `.zip` and `.json`, `.xhtml`, `.html`, `.xml` (`shell.js:1387-1456`).
- The examples, and deep links: `?example=`, `?view=`, `?month=`, `#book=`, the signed `?book=` link that RG22 proves.
- Every product view, the drift marks on cells (`shell.js:725-765`), the checks and their helpers.
- Edits, undo and the add-line rows (`edits.js`). They exercise the engine's edit functions, and the browser tests rely on them.
- Start a new book, and a new book from a company (`company-book.js`): they test generation.
- The three downloads, which generate the book and the spreadsheet package.
- The Submit hand-off (`submit-handoff.js`, `filing-link.js`) and "Record a filing made elsewhere". The VAT choice lists the book's own quarter ends, as the VAT returns view prints them.
- Autosave on this device (`autosave.js`) and the continue offer.
- Resident Pro's account save and open (`cloud.js`, trimmed to that).
- The offline runners.

### Overlap with other rows

- SBX1 leaves diya-gl.co.uk's own pages to DGS3 and DGS4. DGS4 offers no save to an account without Resident Pro, so it does not wait for SBX1. When Submit refuses a save (`records-need-resident-pro` after SBX1), the Book tab shows the refusal's own message.
- AA35 adds a line under the Company new-book form and one on `index.html`. DGS3 rewrites both places. Build DGS3 after AA35, or carry AA35's lines in DGS3.
- DON1 changes the donation button's text to "Donate £12". DGS4 moves the prompt and keeps DON1's text.

## Tasks

| Label | What | Repository | Waits on | Model | Size |
|---|---|---|---|---|---|
| DGS1 | Theme control copied from Submit Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Sonnet | ~8 files |
| DGS2 | Summary and Checks tabs; the rail, drawer, bottom bars and Home go; tabs become links | spreadsheets | DGS1 | Opus | ~20 files |
| DGS3 | One header and the start page | spreadsheets | DGS2 | Sonnet | ~12 files |
| DGS4 | The Book tab: where the book is kept, downloads, Submit, open another | spreadsheets | DGS3 | Sonnet | ~12 files |
| DGS5 | Trial balance lines open under the account, with focus Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Sonnet | ~4 files |
| DGS6 | Year view: year-end adjustments row; the table loses its inner scroll | spreadsheets | DGS2, DGS8 | Sonnet | ~6 files |
| DGS7 | Look pass and screenshots across every view and width | spreadsheets | DGS1 to DGS6, DGS13 to DGS22 | Sonnet | screenshots, rows |
| DGS8 | Ltd monthly P&L: the month columns of every computed row Done: wave set dune (spreadsheets PR #243). | spreadsheets (diya-gl package) | none | Sonnet | ~3 files |
| DGS9 | Ltd payroll: directors and employees by employee, not by position Done: wave set dune (spreadsheets PR #243). | spreadsheets (diya-gl package) | none | Opus | ~4 files |
| DGS10 | VAT threshold warning: unregistered books only, net turnover Done: wave set dune (spreadsheets PR #243). | spreadsheets (diya-gl package) | none | Haiku | ~2 files |
| DGS11 | Ltd package read back keeps names, tax codes and employees Done: wave set dune (spreadsheets PR #243). | spreadsheets (diya-gl package) | none | Opus | ~4 files |
| DGS12 | Ltd closing debtors: a helper when an added sale leaves the listing behind Done: wave set dune (spreadsheets PR #243). | spreadsheets (diya-gl package) | none | Sonnet | ~4 files |
| DGS13 | Add rows: VAT code, purchase reference, named bank codes | spreadsheets | DGS2 | Sonnet | ~5 files |
| DGS14 | Entries grid: reversal pairs, Cancel, plain refusals, one account control | spreadsheets | DGS2 | Sonnet | ~4 files |
| DGS15 | Ltd ledgers: no false "Per trial balance" row for creditors Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Haiku | ~2 files |
| DGS16 | VAT views on a business that is not VAT registered Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Sonnet | ~4 files |
| DGS17 | Examples load clean; BST lines carry their payment method Done: wave set dune (spreadsheets PR #243). | spreadsheets (examples) | DGS10 | Sonnet | examples, ~4 files |
| DGS18 | Taxi add-fare miles: say what miles do; one warning, not 181 Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Sonnet | ~3 files |
| DGS19 | Send to Submit: the book's VAT quarters as choices | spreadsheets | DGS4 | Sonnet | ~3 files |
| DGS20 | The format page in the diya-gl frame, with reflow Done: wave set dune (spreadsheets PR #243). | spreadsheets | DGS1 | Sonnet | ~3 files |
| DGS21 | Probe pages leave the public site Done: wave set dune (spreadsheets PR #243). | spreadsheets | none | Sonnet | ~2 files |
| DGS22 | View headings, the live region and the toast | spreadsheets | DGS2 | Sonnet | ~8 files |

Gates shared by every task:

- Build the engine bundle first: `node scripts/build-diya-gl-bundle.mjs`. Run each named test with `npx playwright test --project=browser-tests web/browser-tests/<file>`.
- The page passes AxeBuilder with the tags `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa` at 1440, 390 and 320 wide. The layouts tests (`diya-gl-layouts`, `diya-gl-ltd-layouts`, `diya-gl-se-layouts`, `diya-gl-taxi-layouts`) already use AxeBuilder; they gain the 320 width.
- Each change is checked for the WCAG 2.2 AA criteria axe does not test: focus order (2.4.3), focus not obscured (2.4.11), target size (2.5.8), reflow at 320 (1.4.10), name, role and value (4.1.2).
- Before the push, the repository's scoped `npm test`. DGS2, DGS3, DGS4 and DGS5 are major visual changes: the `visual-review` skill judges their test screenshots before the push.
- Customer text follows the customer wording section of the submit repository's `CLAUDE.md`: "DIYA-GL book", "your records", never "books" for a person's records.

### DGS1. Theme control copied from Submit

Do what "The theme control: copy Submit's" says. Add `theme.js`, load it in every page head (the runners carry it through `build-runner.mjs`), replace the `#theme-toggle` button in the five page headers, remove `shell.js:3540-3561`. `theme.js` binds the button itself, so a page without `shell.js` (`spec.html`, DGS20) has a working control.
Tests: a new `web/browser-tests/diya-gl-theme.browser.test.js` that ports Submit's `web/browser-tests/themeSwitch.browser.test.js`: the cycle under a light and a dark device; a stored dark choice paints dark on load with no light frame; a blocked store falls back to the device setting. Check the runner from `file://`.
Proof: on `ci.diya-gl.co.uk`, with the device set to dark, the first press shows light.

### DGS2. Summary and Checks tabs; the rail, drawer, bottom bars and Home go

Do what "A loaded book", "The Summary tab" and "The Checks tab" say. In `shell.js`: book tabs (Summary, Checks) as shared views in `SHARED_VIEWS` (`shell.js:148`) in place of `home`; `mountHeadlinesStrip` for Summary only; `renderInspectorFull`, `renderInspectorChecksOnly`, the drawer, `renderMobileTabbar` and the double render go; the drift table in Checks; the Home view goes from all four manifests (`products/bst.js:776`, `se.js:1754`, `taxi.js:961`, `ltd.js:725`) and the shell prints each view's `sheets` in one line under the view. The tab strip becomes a `nav` of `?view=` links with `aria-current`; a click switches the view in the page with no reload, as the buttons do today; keep `scrollActiveTabIntoView`. Each link keeps the `tab-btn` class and `data-view`, which 28 suites select on (`git grep -l 'tab-btn' web/browser-tests`). In `index.html` and the product pages: remove `#inspector`, `#inspector-drawer`, `#drawer-backdrop`, `#mobile-tabbar`, `#drawer-toggle-btn`. In `diya-gl.css`: two layouts in place of four. Leave `#mobile-action-bar` and the header buttons for DGS3 and DGS4. Opus, because the render loop, the four layouts and the focus helpers (`focusOffender`, `restoreEditFocus`) interlock.
Tests: the four layouts tests rewritten for two layouts; `diya-gl-headlines` (the strip on Summary only); every suite that reads `#inspector`, the drawer or `#mobile-tabbar` (ten: `git grep -l -E '#inspector|#mobile-tabbar|drawer' web/browser-tests`, among them `diya-gl-warnings`, `diya-gl-ltd-warnings` and the edits suites) reads the Checks tab; "Go to the line" from Checks lands on the Year row with focus in the field.
Proof: on ci, `?example=ltd-brickwork-pro-vat&view=year` shows the month table at the top of the view, full width; `&view=checks` shows the counts and each check that needs attention.

### DGS3. One header and the start page

Do what "The start page" and the header part of "A loaded book" say. `index.html`: remove the home strip (`:97-162`) and the default-example attributes on `body`; one header with SVG icons. `shell.js`: `renderEmptyState` becomes the two-column start page with the product switch, the kept section and the offline disclosure; the runner manifest fetch moves into it. An example of another product is a link to that product's page with `?example=<key>`. The product pages get the same header. `index.html` meta description, `og:description` and the JSON-LD description (`:11`, `:17`, `:37`) lose the sandbox and describe the engine view. Style the consent banner with the page's tokens so it covers no control. Leave `#mobile-action-bar` and the header's New and Save for DGS4, which gives their actions a home and removes them.
Tests: `diya-gl-home` rewritten (the start page on a bare address; the deep link still wins; the continue offer); `diya-gl-empty-state`; `diya-gl-pwa`; a check that no element of the start page is empty and wider than 100 pixels.
Proof: on ci at 390, the first screen shows "Open a book" and Choose a file with no scrolling.

### DGS4. The Book tab

Do what "The Book tab" says. A shared `book` view in `shell.js` with the five sections. `cloud.js` keeps sign-in, the account's books and Save to my account for Resident Pro; it drops the popover, the sandbox text, the sandbox expiry events and the checkout; a signed-in person without Resident Pro sees the line, the bundles link and the books the account already holds, with no save. Resident Pro means the `/books` list's `entitlement.reason` is `active-subscription` (submit `app/services/diyaGlEntitlement.js:108`, `:161`); `entitlement.residentTier` is true for every caller while the tier is on (`:102`), so it does not decide the save. When Submit refuses a save, the tab shows the refusal's own message. `drive.js` and its script tags go. The donation prompt moves inline. The save menu, the header's New and Save, and `#mobile-action-bar` go.
Tests: `diya-gl-cloud` (Resident Pro saves; a signed-in person without it sees the bundles link and no save; no "35-day" text anywhere on the page), `diya-gl-save` (the three downloads from the tab), `diya-gl-submit-handoff`, `diya-gl-filing-link`, `diya-gl-donation` (no prompt on arrival; one line after a download), `diya-gl-drive` deleted with `drive.js`; the four suites that read `#mobile-action-bar` (`git grep -l 'mobile-action-bar' web/browser-tests`) lose those reads.
Proof: on ci, signed out, the Book tab shows the device sentence, the last autosave time and the three downloads; each download opens again in the page.

### DGS5. Trial balance lines open under the account

Do what "The trial balance: lines under the account" says, in `products/ltd-ledger.js:319-435` and `ltd.css`. Focus after the render goes through a view-state field the bind step reads, the same way `restoreEditFocus` works for edits.
Tests in `diya-gl-ltd-trial-balance.browser.test.js`: the lines open in the row after the account's row; after the press, the lines heading is focused and inside the viewport below the sticky header; Escape and Close return focus to the account button; the lines total equals the balance (the existing test, kept); at 320 the document does not scroll sideways.
Proof: on ci, `?example=ltd-scenario-full&view=trial-balance`, press 1200 at 1440 and at 390: the lines show at once under the row.

### DGS6. Year view: year-end adjustments, and one scroller

The cause of the £0.00 months is in the engine; DGS8 fixes it. Here, do what "The Year view: months, year-end adjustments, total" says. In `shell.js` (`renderYearTableScroll`, `:1925-1993`; `renderMonthCards`, `:2613`) add the "Year-end adjustments" row: for each column, the Year total less the sum of the months, labelled from a new `yearTable.adjustments` list in each manifest (`products/bst.js:817`, `se.js:1817`, `taxi.js:991`, `ltd.js:908`) that names the workbook cell behind each adjustment. Remove the vertical scroll of `.year-table-scroll`; keep the frozen month column for sideways scroll. The month cards at 390 get the same row.
Tests: a browser test over all 14 examples that every non-zero adjustment cell has a source named in the manifest's `yearTable.adjustments`, and every other column shows a dash (the months plus the adjustment equal the Year total by construction, so that sum proves nothing); a test that `taxi-scenario-sp-sixty` names the mileage allowance in its adjustment; `diya-gl-equivalence` and `diya-gl-render-coverage` stay green.
Proof: on ci, the Year view of `ltd-brickwork-pro-vat` shows an April cost of sales equal to `MnthP&L!C14` of the package it downloads, and no adjustment in that column; `bst-sp-sixty` shows the motor expenses adjustment of £334.50.

### DGS7. Look pass and screenshots

After DGS1 to DGS6 and DGS13 to DGS22 are on ci: screenshots of the start page, Book, Summary, Checks, Year and Trial balance (with lines open), and every other view, for each of the four products, at 1440, 390 and 320, light and dark. The `visual-review` skill judges them. Replace the screenshots that show the old layout where the spreadsheets site or Submit's guide uses them. Every fail is fixed, or becomes a `NEXT.md` row with its screenshot.
Proof: the review file with every verdict, under `../private.diyaccounting.co.uk/engineering/diya-gl-product/simplify-2026-12-12/review/`.

### DGS8. Ltd monthly P&L: the month columns of every computed row

Repository: spreadsheets (diya-gl package). `buildMonthlyProfitAndLoss` (`app/lib/calculators/ltd.js:2448-2499`) gives rows 11, 14, 16, 18, 19, 20, 35, 36, 41, 43, 44 and 45 a year column only. Give each the twelve month columns the template's `MnthP&L` computes: `C11` is `TrialBalance!O60`, `C18` is `O64+O65`, `C19` is `O66`, `C20` is `O67`, `C35` is `O82`, `C36` is `O83+O88+O89`, `C44` is `-O58`; `C14`, `C16`, `C41`, `C43` and `C45` are the sums of the rows above them, with `C41` as `SUM(C18:C40)`. Read the months from `tb.monthly` (`:2248-2262` and on), as `setRow` does for the other rows. Column B stays as it is. Where B and the sum of the months differ (B11 takes the closing stock, B36 takes `EJ63`), DGS6 shows the difference as a year-end adjustment.
Tests: a unit test in `app/test/` that, for every Ltd example, every row of `calculateLinkCells(...)["MnthP&L"]` that the template fills by month has twelve numeric month cells; a test that the months of rows 14, 41 and 43 equal the template's own cached values in a generated package (`app/lib/xlsx-reader.js`) for `ltd-brickwork-pro-vat`. The reconciliation and equivalence suites stay green.
Proof: `node` on `ltd-brickwork-pro-vat` prints a non-zero `MnthP&L!C14`, `C41` and `C43`; after DGS6, the Year view shows them.

### DGS9. Ltd payroll: directors and employees by employee, not by position

Repository: spreadsheets (diya-gl package). `payrollByTab` assumes that the first entry of a month belongs to the first employee (`app/lib/calculators/ltd.js:964-968`), and `isDirectorsLine` looks up `scenario.employees[index]` by that position (`:1152-1155`; the attribution path `:3012-3040`). A second payslip for one employee in a month shifts every later entry. Decide director or employee from the entry's own employee (`diya-gl:employeeID` mapped through `book.employees[].isDirector`). Where the workbook's month tab holds one block per employee, sum two payslips of one employee into that employee's block; when the tab has no block for that employee, refuse the add with a message that names the employee and month.
Tests: a unit test that adds a second April payslip for EMP002 to `ltd-brickwork-pro-payroll` and expects P&L B18 +£500.00, B19 unchanged at £12,576.00, `WagesInterface` director row unchanged, and the accounts' directors' emoluments unchanged; the same test with the lines in reverse order gives the same figures; a browser test in `diya-gl-ltd-edits.browser.test.js` that adds the payslip on the page and reads the Payroll view's April row.
Proof: on ci, add a second £500 April payslip for Tom Davies (EMP002, rows 23 to 25) on `ltd-brickwork-pro-payroll`; the Payroll view's April shows employees £3,100.00 and directors £1,048.00.

### DGS10. VAT threshold warning: unregistered books only, net turnover

Repository: spreadsheets (diya-gl package). `vatWarning` (`app/lib/book-checks.js:337-357`) warns any book whose gross sales (`salesTotal`, `:331-335`) pass the threshold, a VAT-registered one included. Pass the check for a book that declares itself VAT registered (`entityInformation["diya-gl:vatRegistered"] === true`, which the books of all four products carry). For an unregistered book, compare taxable turnover with the threshold: the sales total, as today, since an unregistered business charges no VAT.
Tests: unit tests in `app/test/` for a registered book over the threshold (pass), an unregistered book over it (warn), and the label's figure. `ltd-brickwork-pro-vat`, `ltd-brickwork-pro-accruals` and `ltd-scenario-full` load without the warning; `bst-scenario-basic` keeps it.
Proof: on ci, `ltd-brickwork-pro-vat` shows 0 checks that need attention.

### DGS11. Ltd package read back keeps names, tax codes and employees

Repository: spreadsheets (diya-gl package). Reading a package that the engine generated from a book gives the same figures but loses: the chart's account names (4000 "Building work" comes back as "Product A"), the CIS liability's name, each employee's role and the director's NI category, and every purchase line's `taxCode` and `taxRate` (85 lines flagged on `ltd-brickwork-pro-vat`). It also turns the closing stock into a journal on 1100 (`JNL-0009`), which the journal check flags. The reader is `extractMultiFileTransactions` and `extractPayrollTransactions` (`app/lib/xlsx-exporter.js:694`, `:1072`) with the Ltd extraction map. Where the workbook holds the fact (the account name on the chart sheet, the VAT column, the Employee sheet), read it. Where it does not, say in the read's report what the workbook does not carry; never guess a value.
Assumption: the generated workbook may hold no cell for some of these facts; the read reports each such fact and invents nothing.
Tests: a round-trip unit test: book to package to book for `ltd-brickwork-pro-vat` and `ltd-brickwork-pro-payroll`: every account name, employee record and tax code the workbook holds reads back equal to the original, each one it does not hold is named in the read's report, and the check results equal the original's; the stock count reads back as the stock register, not as a journal.
Proof: on ci, download the package from `ltd-brickwork-pro-vat`, open it in the page: the checks equal the book's, and each trial balance name equals the book's or is named in the read's report.

### DGS12. Ltd closing debtors: a helper when an added sale leaves the listing behind

Repository: spreadsheets (diya-gl package). The engine check "Published balance sheet: trade debtors = closing debtors" (`app/products/ltd/checks/index.js:233-236`) fails after any added unpaid sale, because the closing-debtors listing is a register in the book. The page offers no fix. An engine check carries no helper: a helper attaches only to a book check or warning whose id has an entry in the product's `bookHelpers` (`app/lib/book-checks.js:306-317`), and `LTD_PRODUCT_RULES` has no `bookHelpers` yet (`app/lib/book-checks/ltd.js:1353`). Add a Ltd book warning that the closing-debtors listing differs from the trade debtors the ledger gives, and a `bookHelpers` entry for it, as Taxi's `book-taxi-vehicle-register` does (`app/lib/book-checks/taxi.js:113-125`, `:207-213`). Its plan proposes the listing from the unpaid sales invoices at the year end, with Preview and Apply, and an undo label. Keep the engine check: it is the test that the listing and the ledger agree.
Tests: a unit test that applies the helper after `addSaleLine` and the engine check passes; `diya-gl-ltd-edits.browser.test.js:317` changes from "every check passes except this one" to "the helper is offered, and after Apply every check passes".
Proof: on ci, add a £1,200 sale to `ltd-brickwork-pro-vat`; the page offers the helper; after Apply, the check "Published balance sheet: trade debtors = closing debtors" passes.

### DGS13. Add rows: VAT code, purchase reference, named bank codes

Do the add-row part of "The entries grid". `edits.js:353-372` (`addEntry`) writes `taxCode` and `taxRate` from the new VAT select in a VAT-registered book. `shell.js:2560-2600` (the add form) gains the select, and the reference field for purchases (`:2583-2589` shows it for sales only). The bank code select (`products/ltd.js:879`) shows "code — name"; add the names beside `bankCodesFor` (`products/ltd.js:158-171`) and in the SE bank journal.
Tests: in `diya-gl-ltd-edits.browser.test.js`, a sale added with the default VAT choice carries `taxCode: "S"`, `taxRate: 0.2` and is not among the offenders of the "standard rated" warning (`ltd-scenario-full`, which these tests open, already has 23 lines that raise it until DGS17); a purchase keeps its reference; every bank code option has a name.
Proof: on ci, add a £1,200 sale to `ltd-brickwork-pro-vat`: the check "Every sale and purchase of a VAT-registered company is standard rated at 20%" still passes.

### DGS14. Entries grid: reversal pairs, Cancel, plain refusals, one account control

Do the rest of "The entries grid". `shell.js:2223-2275` (`entryRow`, `entryAmountCell`) renders a line with `diya-gl:reversesEntry`, and the line it reverses, as read-only rows with the "Reverses" and "Reversed by" marks and a signed amount. The remove confirmation gains Cancel and Escape. `shell.js:1645` maps the engine's refusals to page text and logs the engine message to the console. The account cell keeps the select alone.
Tests: in `diya-gl-ltd-edits.browser.test.js`: remove an added sale; the two rows have no input and no remove button and carry the marks; Cancel and Escape leave the line and return focus to its remove button; no page text contains "changeLineAmount" or "refuses".
Proof: on ci, the screenshot of `full-ltd-reversal-pair-1440.png`'s steps shows the marked pair.

### DGS15. Ltd ledgers: no false "Per trial balance" row for creditors

`products/ltd-ledger.js:478` compares the creditors listing's positive total with the trial balance's signed (credit) balance, so both creditors tables print "Per trial balance -£2,718.00" under a total of £2,718.00. Compare the listing with the balance in the listing's own sign (debtors as they are, creditors negated). Print the row only when the two differ, and then label it "Per trial balance, differs by £x".
Tests: a new `web/browser-tests/diya-gl-ltd-ledgers.browser.test.js`: on `ltd-brickwork-pro-vat` no "Per trial balance" row shows; after a £1,200 sale the debtors carried forward table shows "differs by £1,200.00".
Proof: on ci, the Ledgers view of `ltd-brickwork-pro-vat` shows no "Per trial balance" rows.

### DGS16. VAT views on a business that is not VAT registered

`products/ltd-forms.js:668` (`renderVatReturns`) and `products/se-forms.js:314` (`renderVat`) print the VAT boxes and payment dates for every book. For a book that is not VAT registered, show the sentence from "Every view" and no boxes. Keep the tab. In the same task, rewrite "What the five returns cover" (`products/ltd-forms.js:600-634`) so each quarter names its period, start and end, and say once that the five quarters overlap the year because the VAT stagger differs from the accounting year.
Tests: `ltd-brickwork-pro-nonvat`, `ltd-brickwork-pro-payroll` and `se-brickwork-pro-nonvat` show the sentence and no box; `ltd-brickwork-pro-vat` and `se-brickwork-pro-vat` show the boxes as today; `diya-gl-render-coverage` and `diya-gl-ltd-render-coverage` treat the hidden boxes as not drawn on purpose.
Proof: on ci, the VAT returns tab of `ltd-brickwork-pro-nonvat` shows the sentence.

### DGS17. Examples load clean; BST lines carry their payment method

Repository: spreadsheets (`examples/`, and the example notes in `scripts/example-books.json`, which `scripts/build-diya-gl-bundle.mjs` writes into `examples.js`). Do what "Examples load clean" says. After DGS10, go through the checks each of the 14 examples raises: the transfer warning on `ltd-brickwork-pro-nonvat` and `-payroll`, the stock journal on account 1100 and the 23 uncoded lines on `ltd-scenario-full`, and the SE engine warnings on `se-scenario-advanced`. For each, fix the example's data, or keep it and name it in the example's note. Every example's `book.toml` and `lines.jsonl` is a subset that `app/bin/extract-scenarios.js` writes from its master (`writeSubset`, `:98-103`), and CI reruns the script and fails on any diff (`.github/workflows/test.yml:272`). So make each data fix in the master or in the script, then run `node app/bin/extract-scenarios.js` and commit what it writes. Give the sales and purchases of `bst-scenario-basic` a `paymentMethod` (`bank` or `cash`): set the field where the script builds `bstLines` (`:403`), and pass `carriesPaymentLabels: true` to the `buildGrouped` call that builds `bstGrouped` (`:404-408`), as the other two Basic Sole Trader extracts do (`:1245`, `:1569`), so the BST fixture under `app/test/fixtures/` carries the same payment column as the book. The loader maps it to the sheet's payment column for Basic Sole Trader only (`app/lib/diya-gl-loader.js:435`, `app/lib/scenario-extractor.js:952-955`), and `outstandingTotal` (`app/lib/calculators/bst.js:95-97`) leaves a paid line out of what is owed. Assumption: the example has no bank lines to match, so every line is paid by bank except those of the last month, which stay as the year-end debtors and creditors. The Taxi examples already carry `paymentMethod`, and Taxi has no Debtors & Creditors view. The BST add row gains "Paid by": Bank, Cash or Not paid yet (`diya-gl-bst-edits.browser.test.js` covers it). Regenerate the example packages and their reconciliation evidence through the repository's own commands.
Tests: a browser test that loads each of the 14 examples and expects 0 checks that need attention, except those its note names; `bst-scenario-basic`'s "Amount owed by customers" is below the year's turnover.
Proof: on ci, each example's Checks count matches its note.

### DGS18. Taxi add-fare miles: say what miles do; one warning, not 181

`products/taxi-takings.js:643` offers Miles on every fare with no hint. Label it "Business miles (for the mileage claim)", and on a book on the actual-cost route add the hint "This book claims actual costs; miles are kept for the record". In `app/lib/book-checks/taxi.js:76` (engine; Repository: spreadsheets (diya-gl package) for that part), raise the "every fare day carries its own miles" warning only for a book on the mileage route.
Tests: in `diya-gl-taxi-takings.browser.test.js`: on `taxi-scenario-basic`, a fare with miles raises no warning; on `taxi-scenario-sp-sixty`, a fare day without miles raises one; a unit test for the check's route condition.
Proof: on ci, add a £250 fare with 10 miles (row 40) to `taxi-scenario-basic`: the checks count does not change.

### DGS19. Send to Submit: the book's VAT quarters as choices

`submit-handoff.js:72-73` returns no choices for VAT, so the dialog asks for a free date. Return the book's own quarter ends, from the same engine reads the VAT returns view uses (`deriveVatReturn` per quarter, or the VAT sheet's period cells), labelled "Quarter 1, period ending 2025-06-30". Keep the date field as "Another period end". Build this in DGS4's Book tab.
Tests: in `diya-gl-submit-handoff.browser.test.js`: `ltd-brickwork-pro-vat` offers five quarters; the fragment for Quarter 1 decodes to the VAT returns view's Quarter 1 boxes, after an edit too.
Proof: on ci, the Book tab's "File with DIY Accounting Submit" lists the quarters of `ltd-brickwork-pro-vat`.

### DGS20. The format page in the diya-gl frame, with reflow

Do what "The format page" says, in `app/bin/build-diya-gl-spec.js`, then run `npm run build:diya-gl-spec` and commit the `spec.html` it writes; an edit to `spec.html` alone is overwritten by the next deploy. Load `theme.js` (DGS1) and `diya-gl.css`; wrap each wide table in a labelled scroll box (`role="region"`, `tabindex="0"`, `aria-label`); replace `favicon.svg` with `icon.svg`.
Tests: a browser test that `spec.html` does not scroll sideways at 320, follows the dark setting, and passes AxeBuilder at 1440, 390 and 320; no request from the page answers 400 or more (the test server answers 404 for a file that the live site answers 403 for).
Proof: on ci, `spec.html` at 390 shows no sideways scroll.

### DGS21. Probe pages leave the public site

`probe.html`, `probe.js`, `save-probe.html`, `save-probe.js` and `headlines-probe.html` stay in `web/diya-gl.co.uk/public/`, where the tests that open them (`diya-gl-bundle-gate`, `diya-gl-save`, `diya-gl-headlines`, `spreadsheets-content.browser.test.js:194`) serve the doc root, and `probe.js` imports `./engine/diya-gl-engine.js` from it. The deploy leaves them out. In `DiyaGlSiteStack` (`infra/main/java/co/uk/diyaccounting/spreadsheets/stacks/DiyaGlSiteStack.java:366-379`):

- The doc root asset (`Source.asset`) excludes the five files through its `AssetOptions` `exclude`.
- The `BucketDeployment` sets `prune(true)` with `exclude(List.of("runners/*"))`. Today it has `prune(false)`, so the probe files already in the bucket stay and answer 200. `deploy.yml:401` syncs the runners into `/runners/` after the stack, and is the only other writer to that bucket. Every other generated file in the doc root (the engine, `assets/`, `examples.js`, `build-stamp.js`, `sitemap.xml`, `llms.txt`) is built earlier in the same job, so a prune keeps it.

Update `DiyaGlSiteStackTest` and run `./mvnw clean verify`.
Tests: `DiyaGlSiteStackTest` asserts `Prune: true` and the `runners/*` exclude on the deployment.
Proof: after the deploy, `https://ci.diya-gl.co.uk/probe.html` and `/headlines-probe.html` no longer answer 200 (S3 answers 403 for a missing file, because the distribution maps no error), and `/runners/runners.json` still answers 200.

### DGS22. View headings, the live region and the toast

Do what "Every view" says. Add the missing `h2` to Basic Sole Trader Income Tax and SA103S and Taxi Driver Tax and SA103S; make every view's `h2` its tab's words in sentence case; give the app `h1` a text separator ("BrickWork Pro Ltd, Year"). Remove `aria-live` from `#view-root` in the five pages (`index.html:210`, `bst.html:100`, `se.html:100`, `taxi.html:100`, `ltd.html:101`). Move `#toast` (`diya-gl.css:2058-2084`) to the top right under the header.
Tests: a browser test over every view of one example per product: exactly one `h2` in the view, equal to the tab label; `#view-root` has no `aria-live`; the toast's box does not overlap any focusable element of the view at 1440 and 390.
Proof: on ci, load `ltd-scenario-full` at `?view=ct600`: the toast does not cover CT600 box 2.
