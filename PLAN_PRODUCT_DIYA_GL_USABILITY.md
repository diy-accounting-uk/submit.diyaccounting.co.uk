<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl.co.uk usability

**Status**: held off the board by the operator (2026-12-17); no task starts or goes on `NEXT.md` until the operator says so. Not yet reviewed by `plan-review-loop`. DGU1 (spreadsheets PR #259, 2dd01884b) and DGU18 (submit PR #980, d1523731f) are on main (2026-12-21); no wave set carries the other DGU tasks (operator, 2026-12-20: the wave sets lemur, mako, narwhal and olive are dropped). DGU19 waits on GLP14. DGU24 to DGU26 are done (spreadsheets PR #263 d09b60d20 and PR #264 489811924, live 2026-12-21).

Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`. `public/` is `web/diya-gl.co.uk/public/`. Line numbers are at spreadsheets `a61c09ce1` (checked 2026-12-19; of the files the tasks name, only `public/products/ltd.js` moved since `6c6438067`). Screenshots are in `../private.diyaccounting.co.uk/engineering/submit/evidence/diya-gl-usability/`, named by their number (E01 to E21).

## Operator assertions (verbatim)

Operator, 2026-12-17:

> Use playwright or claude-in-chrome to explore diya-gl.co.uk and try and use it and see what is intuitive or not or awakard to edit in ways that users will or not or odd non-stard filing or settings or auth concepts that could be mainstream aligbed  and create a new plan of improvements which is kept off the board using /ui-ux-pro-max plugin and /frontend-design:frontend-design.

Decisions that this plan keeps:

- diya-gl.co.uk is the data and file format view of the diya-gl library; DIYA Ledger is the journey-based accounting product (`../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md`). **The rule for diya-gl.co.uk and DIYA Ledger** (operator, 2026-12-19): diya-gl.co.uk fully exposes the features of the diya-gl JavaScript library in a browser, with immediate access to the data in entry grids, and generally a data-oriented view like the DIY Accounting spreadsheets. DIYA Ledger is a modern browser-based accounting product with a user-journey approach, backed by the same diya-gl library. So every kind of entry the library takes (lines, corrections, paste, payroll, opening balances, journals and bank statement files) is on diya-gl.co.uk.
- Line edits, undo and the check fixes stay on diya-gl.co.uk (operator, 2026-12-12).
- A DIYA-GL book stays on the device. Only a Resident Pro sign-in keeps one in an account.
- DGS24's look faults are merged (spreadsheets `050f2bede`), and DGS25 on `NEXT.md` names the accounts of the company Trial balance. No task here repeats them.

> The "Year" limne entries in diya-gl are a mess. look at this image and propose improvements whidh we will board at least including: 1. The new line entry doesn't have a way to enter the VAT (the VAT rate can be selected, but it should also nbe possible to type the VAT as seen on an invoice). 2. The line entered via quick entry doesn't allow the VAT to be entered or even the VAT rate to be selected. 3. The breakdown implies net of VAT but it should also so the gross and the VAT. 4. An inexplixable about of screen real estate is taken up by this table which is very niche and I don't see why miliage and cis would be called out separately: (Business miles to date, Mileage claim this month, Mileage claim to date, CIS suffered, CIS suffered to date, CIS deducted) 5. under that inexplicable table there is a lot of space. (operator, 2026-12-21, with a screenshot of a Self Employed book's Year view, December open)

## How the review was done

The live site was used in a Playwright browser as a visitor, on 2026-12-17, at 1440 and 390 wide, in the light and dark schemes. Three people did their jobs: a sole trader (Harriet Vale Gardening), a taxi driver (Sam Okoro Taxi) and a company director (Alder Joinery Ltd). All book data was made up; the company look-up was tried with this company's own public name. The source was read after the jobs, to find each cause. Each defect below was seen at least twice, or once with its cause read in the source. No one signed in, so the account views behind Resident Pro are not covered.

## What works and stays

- The site opens a book, a package workbook or a package zip with no account and no upload. A wrong file (CSV, PDF) gets a message that names the file and the kinds that the site reads.
- A book comes back after a reload or a closed tab. A half-typed line survives a change of view.
- `New book from a company` finds a company by its name or number and offers its open period with the filing date.
- Every change recalculates the whole book. The Checks view names the lines that fail, says why, and fixes some of them in one press.
- The Trial balance opens an account's lines in place, under the account.
- The figures line up in tabular numerals. The focus ring is visible. The skip link works.
- axe-core 4 (WCAG 2.0 to 2.2, A and AA) was run on eight views in both schemes. Seven have no violation; Business details has one (F14).
- The VAT, SA103S and CT600 views show HMRC's box numbers beside each figure.

## The jobs

| Job | Result | Where it went wrong |
|---|---|---|
| Sole trader starts a book from the home page | 5 actions, wrong product | Gets a company book (F2) |
| The route that does work for a sole trader | 7 actions | Open an example, then the Book tab, then `Start a new book` |
| Add one sale | 6 fields and one press | Enter does nothing; focus is lost after `Add` (F5) |
| Correct the words or the invoice number of a line | Not finished | The boxes exist only in the add row (F6) |
| Paste three lines from a spreadsheet | Not finished | All three lines land in the date box (F8) |
| Sort, filter or search the lines | Not finished | No control exists (F8) |
| Add a bank line (company) | Done | The balance is wrong after a cash transfer (F3) |
| Add an asset | Done as a purchase line | Nothing on Fixed assets says so (F13) |
| Add a payroll line in a new book | Not finished | The form has no account and no employee to choose (F13) |
| Enter opening balances or a journal | Not finished | The balances are read-only; there is no journal form (F13) |
| Change the year end | Done for a sole trader | A company has no year end field (F13) |
| Trace a P&L, VAT or tax figure to its lines | Company: by the Trial balance. Others: not finished | No figure opens its lines (F10) |
| Save, close and reopen | Done | Opening an example replaces the saved book (F1) |
| Open the VAT form on Submit | 3 presses to the Submit sign-in | The landing page shows no sign of the figures (F12) |
| Add a sale on a phone | Done with a sideways scroll | The amount is off the screen (F7) |

## Findings, by effect on the person

**Defect** means that the page is wrong or loses work. **Design** means that it works, and a mainstream form would serve better. The rule in brackets is from the `ui-ux-pro-max` rules, WCAG 2.2, or a named product's convention.

### F1. Opening an example deletes the person's own book. Defect.

- **Job**: keep a book, look at an example, come back.
- **What happened**: "Alder Joinery Ltd" was saved on the device. After one press on an example, "Continue where you left off" offered `cheese-shop-l5`, and the person's book was gone (E03). It happened for a sole trader's book too. A new book, an opened file, and a second browser tab replace the saved book in the same way. No warning shows. `Discard` deletes it in one press with no question and no undo.
- **Convention**: each document has its own file, and a sample opens as its own document (Google Docs, Excel). [`confirmation-dialogs`, `undo-support`, `form-autosave`]
- **Cause**: one record under one key, `RECORD_KEY = "current"` (`public/autosave.js:25`). `applySnapshot` writes it on every load (`public/shell.js:1753`). An example link in the address already skips the write (`shell.js:464`); the example button does not (`shell.js:1378`). Discard is `shell.js:1504`.

### F2. The home page gives a sole trader a limited company book. Defect.

- **Job**: a sole trader starts a book.
- **What happened**: she pressed `Basic Sole Trader`, which lit up, and then `Start a new book`. The form asked for "Company name" and "VAT registered" (E01). She got a book with CT600, Corporation tax and Company tabs (E02). Nothing on the home page starts a sole trader's or a taxi driver's book. The opening text speaks only of "a Limited Company package".
- **Convention**: FreeAgent, Xero and QuickBooks ask for the kind of business first. A lit choice applies to the page. [`nav-state-active`, `state-clarity`]
- **Cause**: the product buttons set `state.startProduct`, which only the example list reads (`shell.js:1069-1106`). The new-book form is the mounted product's, and the home page mounts `ltd` (`shell.js:1196`, `index.html`).
- **Beside it**: a company year end inside a month makes a book that fails its first check. With 5 April 2026 the Admin view starts the year on 1 May 2025 and counts 340 days; with 15 April it counts 350. The workbook's Admin sheet counts whole months; the form takes any date.

### F3. The company Bank view loses the balance after a cash transfer. Defect.

- **Job**: read the bank balance.
- **What happened**: £5,000 went in on 5 April. £200 of cash was banked on 10 May. The view said that May opened at £200.00 and closed at £200.00 (E04). The trial balance said £5,200.00, which is right. Two example books show the fault too: `ltd-scenario-full` (May closes at £75,444.60, June opens at £100.00) and `cheese-shop-l7` (eleven of the twelve months).
- **Convention**: each month opens at the closing balance of the month before.
- **Cause**: `bankBalancesByMonth` reads every line with the code `BC` as an opening balance (`app/lib/book-checks/se.js:69`, `:193-219`). That is the Self Employed meaning. In a company book `BC` is a transfer to or from cash, except on the first day. The rule exists as `isLtdOpeningBankLine` (`app/lib/ltd-layout.js:53`).

### F4. The Bank view offers to record a sale that is already in the book. Defect.

- **Job**: read the bank page of a company book.
- **What happened**: under "Settlements" the page says "507 halves are missing their other side", beside 5 checks, none of which mentions it (E05). For `ltd-brickwork-pro-vat` it says 107, and no check fails. It offers "Make a sale from this receipt" for money that pays invoices in the book. Two presses added a second sale of £11,700.00: turnover went from £112,500.00 to £122,250.00. The new line carries 20% VAT. On `ltd-scenario-full` the same two presses added £6,000.00.
- **Convention**: Xero and FreeAgent offer the open invoices that a receipt can pay, and a new sale only when none fits. [`error-clarity`]
- **Cause**: a receipt pairs with an invoice only when both name the same customer and the same amount to the penny (`app/lib/book-checks.js:1224`, `unpaired` at `:1232`). One receipt for two invoices, a part payment and the opening debtors do not pair. The words are in `public/products/ltd-ledger.js:208`, `:252` and `public/products/se.js:1404`, `:1448`.

### F5. The add row fights the keyboard. Defect and design.

- **Job**: enter a month of sales.
- **What happened** (E06):
  - Enter in the amount box does nothing. In a taxi book's fare row Enter adds the fare.
  - After `Add`, focus falls to the page body, and the date goes back to the first of the month.
  - The first date that a tax-year book offers is 1 April, five days before its period starts. Accepting it puts a failing check in the book.
  - 10 May 2027 was accepted in a 2025-26 book. The sale is in the year total and in no month. It shows as a "Year-end adjustment" of £77.00 (E07).
  - `13/4/25`, `31/04/2025` and `rubbish` all give "Give the new entry a date first." The message shows at the top right for five seconds, away from the box.
  - Seven controls stand under four column headings. The amount box wraps under the date. The account names are cut off.
  - The amount includes VAT in a VAT-registered book, and nothing says so.
- **Convention**: Enter commits and Tab moves on (Excel, Google Sheets). The next line keeps the last date. [`keyboard-nav`, `inline-validation`, `error-placement`, `input-labels`; WCAG 2.4.3, 3.3.1]
- **Cause**: `addEntryRow` (`shell.js:2768`) draws one cell across all five columns and sets the date to `monthKey + "-01"` (`:2909`). Only the `Add` press is bound (`:3409`). `commit` calls `render()` and restores no focus (`:1833`). `parseEntryDate` takes only four-digit years (`:2493`). A line outside the twelve months is skipped (`public/data.js:187`) and then counted in the adjustments row (`shell.js:2220`).

### F6. Half of a line cannot be corrected. Defect and design.

- **Job**: fix a wrong customer name, an invoice number, or mark an invoice as paid.
- **What happened**: on a saved line the date, the account and the amount can change. The detail and the invoice number are plain text. The "Paid by" choice, the VAT rate, and a bank line's direction and code are not shown after `Add`. The only route is to remove the line and type it again. After an amount changes, Tab returns to the same box; after a date changes, focus is lost. Undo works. There is no redo: Cmd+Shift+Z and Ctrl+Y do nothing.
- **Convention**: each cell that a person typed can be edited where it stands. Undo has a redo. [`undo-support`, `state-preservation`, `keyboard-shortcuts`]
- **Cause**: `entryRow` writes the detail as a `span` (`shell.js:2517-2534`). `data.js:117` (`entryOf`) carries no payment, VAT or bank code. The key handler returns when Shift is down (`shell.js:4019-4022`), and the undo stack keeps no forward step.

### F7. On a phone the amount is off the screen. Defect.

- **Job**: read or add a sale at 390 wide.
- **What happened**: the line table starts at 37 pixels and the amount at 445, so no line shows its amount (E08). The amount box and `Add` of the add row are also past the edge. A sticky total and the toast cover part of the list. The amount boxes are 20 pixels high. The Summary page scrolls sideways (425 pixels of content in 390).
- **Convention**: a ledger line on a phone shows the date, the name and the amount. [`touch-target-size`, `mobile-first`; WCAG 1.4.10]
- **Cause**: `table.entries-table` has `min-width: 34rem` (`public/diya-gl.css:984`), and the phone layout reuses it inside the month card. The Summary's overflow is the hidden chart table (`public/headlines.js:390`, class `visually-hidden` on a `table`, which ignores `width: 1px`).

### F8. Lines cannot be pasted, sorted or searched. Design.

- **Job**: move three rows from Excel; find one customer's lines.
- **What happened**: the rows went into the date box as one line of text. Nothing warned. No list of lines can be sorted, filtered or searched, and a person opens one month at a time to look for a line.
- **Convention**: tab-separated rows fill the rows below, and a column heading sorts (Excel, Google Sheets, Airtable). [`sortable-table`] People who arrive here keep spreadsheets.
- **Cause**: no paste, sort or search handler exists in `shell.js`.

### F9. The Back button leaves the book. Defect.

- **Job**: look at P&L, look at Bank, go back.
- **What happened**: Back went to the page before the site. The same happened from an example and from the person's own book. The address of an own book stays the same in every view, so a reload opens the start page, and the person presses `Continue` and finds the view again.
- **Convention**: each view is a step in the history (Xero, Google Docs). [`back-behavior`, `deep-linking`, `back-stack-integrity`]
- **Cause**: the address is replaced and no step is added (`shell.js:500-522`), and `syncDeepLinkUrl` stops when the book is not an example (`:507`). No `popstate` handler exists.

### F10. A figure does not lead to its lines. Design.

- **Job**: find what is in "Repairs & Maintenance", in VAT box 1, or in a failed check.
- **What happened**: no figure on P&L, VAT returns, the tax views or the accounts is a link. The Summary's legend looks like buttons and only highlights a slice. Checks lists `NEW-0005 · 10 May 2027 · 4000 · £77.00` as plain text (E15). The company Trial balance is the one place that opens the lines; the other three products have no such view.
- **Convention**: press a report figure to see its transactions (Xero, QuickBooks, FreeAgent). [`drill-down-consistency`]
- **Cause**: `kvRows` prints text only. The lines panel belongs to `renderTrialBalance` (`public/products/ltd-ledger.js`).

### F11. Figures print as something they are not. Defect.

- The sole trader's P&L prints £25.00 for a £24.99 cost, and the Year view prints £24.99. A taxi week says £12.50 and its month says £12.00 (E11). The workbook rounds these cells to whole pounds, and the page adds ".00".
- A failed period check prints days as money: "expected £365.00, actual £340.00" (E12). `engineCheckRow` uses `fmtMoney` for every check (`shell.js:3722`).
- Admin prints the Class 2 rate as "350%". It is £3.50 a week (`app/products/bst.js:360`, `app/products/taxi.js:437`: the format is `rate`).
- A sole trader's book says "Basis of accounting: cash" (`app/lib/diya-gl-new-book.js:192`). An invoice marked "Not paid yet" still counts in turnover and in the tax. The calculator does not read the basis. See open question 1.
- A company's Summary shows two slices named "Other". A book with no lines shows a ring of five equal slices at £0.00 (E13). The month chart has no scale, and its labels grow to about three times the body text at 1440 (E14).

### F12. Filing hands over in silence. Design.

- **Job**: file the quarter's VAT.
- **What happened**: `File this VAT return` under Quarter 1 opened a dialog that asks for the kind of filing (one choice) and the quarter again. Its controls have the browser's bare style, about 20 pixels high, with dates as `2025-06-30` (E16). It names no price and no need for an account. Submit then opened a sign-in card with no word about the quarter or the figures (E17). The same button shows on the example books, whose filing Submit refuses after sign-in. The company's Accounts and CT600 views have no filing button, although Submit files both and its pages read their hand-off.
- **Convention**: the button acts on the thing beside it, and the next page names what it received (a checkout names the basket). [`submit-feedback`, `progressive-disclosure`]
- **Cause**: `shell.js:4170-4302`; `ACTIVITIES` in `public/submit-handoff.js:40`; `submitActivities: ["vat"]` (`public/products/ltd.js:758`); `submit:web/public/hmrc/vat/submitVat.html`.

### F13. Forms that cannot post, and settings that cannot be set. Defect and design.

- A new company book offers a Payroll form with an empty account list, an empty employee list and three boxes that hold "0" and have no visible label. `Add` answers "This book's chart carries no payroll account to post to." (E10). A new Self Employed book answers "This book carries no option to post the new entry's employee to."
- A new company book has 10 purchase accounts. It has none for telephone, motor, bank charges, sub-contractors or leasing, although its P&L prints a line for each. No one can add an account.
- The opening balances are read-only. The page gives the reason in the code's words: "the CELL_MAP composite lines" (`public/products/ltd-ledger.js:1009`).
- A company's Business details has no year end, period start or VAT registration (E19).
- The Fixed assets and Stock views are empty and do not say how to add anything.
- **Convention**: an empty view says what to do next. [`empty-states`, `empty-nav-state`]
- **Cause**: `app/lib/diya-gl-new-book.js:98-119` (the company chart); `shell.js:3423` and `:3431`.

### F14. Words and controls that people do not know. Defect and design.

- After a year end changes, the toast says "Changed Changing this loads that year's tax rates and runs every check again.." and Undo repeats it (E09). The code takes the hint for the label (`shell.js:2008`).
- A year end before the period start is accepted.
- Read-only fields look the same as fields to type in, and 14 of them have no name for a screen reader (`shell.js:3591`, `products/ltd-ledger.js:46`; WCAG 4.1.2). [`read-only-distinction`]
- A new company book's period list on the Trial balance holds 14 quarter ends for three VAT patterns, although a company has one.
- Internal words on the page: `ltd-scenario-full`, "the cheese shop ladder, step L5", "0 cells differ from the workbook", "engine checks", "Added the missing half of sale-from-receipt:TXN-0026", "four runner files", "Tax Reference per CT603 Notice".
- One thing has several names: "Business details" and "Book details", "Bank" and "Bank book", "VAT returns" and "VAT return". "Ledgers" holds debtors and creditors.
- The header of the Summary and the tables is in tracked capitals; the rest of the site is in sentence case.

### F15. The frame has no File menu and no account. Design.

- The company product has 18 tabs in one row (E20). At 390 the strip is 1,419 pixels wide.
- Open, new, download, save status, sign-in, filing and the examples are all in a tab named "Book" (E21). Nothing in the header says whether the book is saved, or where.
- `Spreadsheet package (.zip)` takes 15 to more than 30 seconds. Its message goes after five seconds, and the button stays active. [`loading-buttons`, `loading-states`]
- `Sign in` opens a page with no name and no logo. It says "Sign in with your corporate ID" over Microsoft and "Sign in with your social account" over Google (E18). Submit's own sign-in page avoids this page, because it names the provider (`submit:web/public/lib/auth-url-builder.js:66`). diya-gl does not (`public/cloud.js:229-241`).
- "Resident Pro keeps it in your account." gives no price and no link before the sign-in.

### F16. The Year view hides the VAT and spends its space on six niche figures. Defect and design.

- **Job**: enter a sale or a purchase from an invoice, and read a month in a VAT-registered book.
- **What happened** (operator, 2026-12-21, Self Employed book, December open):
  - The add row offers a VAT rate (`Standard 20%`) and one amount, and no box for the VAT that the invoice prints. An invoice whose VAT is not exactly 20% of its net (rounding per line, a mixed invoice) cannot be entered as printed.
  - The line from the VAT quick entry (`All UK sales, 1 December to 31 December 2026`, £1,111.00) shows its account and amount only. It carries VAT code `S` and its own VAT (`taxAmount`, written by `summary-entry.js:145-170`), but neither shows, and neither can change.
  - The line's £1,111.00 is gross; the month row and "Sales turnover" show £767.00 net. Nothing on the page names either as net or gross, and no figure shows the VAT between them.
  - Under the month summary, six figures take about 180 pixels in every month of every Self Employed book: business miles, the month's and the year's mileage claim, CIS suffered this month and to date, and CIS deducted (`products/se.js:1607-1628`, `MONTH_CARD_ROWS`). They come from month-tab cells of the spreadsheet that no other view shows; most books hold none of them.
  - Below those figures, about 120 pixels are empty, and `Hide entries` stands alone at the far right.
- **Convention**: a purchase or sales line takes net, VAT and gross as the invoice prints them, and any two give the third (Xero, QuickBooks, FreeAgent); a VAT-registered ledger shows net, VAT and gross. A figure that is zero and rare is not shown. [`data-density`, `progressive-disclosure`, `empty-states`]
- **Cause**: `vatSelectHtml` and the add row (`shell.js:3213-3305`) draw a rate and one `amount`; `entryRow` and `data.js` `entryOf` carry no VAT code or VAT for a saved line (the same cause as F6); the month card renders `monthCardRows` whatever the values.

## Odd concepts and their mainstream forms

| Today | Mainstream form | Adopt? |
|---|---|---|
| One saved slot, "Continue where you left off" | A list of recent files | Yes (DGU1) |
| "Book" tab for file actions | A File menu: New, Open, Download, Recent | Yes (DGU13) |
| Save status only inside the Book tab | "Saved on this device" in the header | Yes (DGU13) |
| `Sign in` inside a page section | `Sign in` at the top right, then an account menu | Yes (DGU13) |
| "Corporate ID" and "social account" | "Continue with Microsoft", "Continue with Google" | Yes (DGU16) |
| Product pages, with the company as the default | "What kind of business?" first | Yes (DGU4) |
| "New book from a company" and "Start from what Companies House holds" | One "Look up a company" step in the new-book form | Yes (DGU4) |
| "Settlements", "halves", "Make a sale" | "Payments to match", "Match", "Create" | Yes (DGU3) |
| "Year" view of months and lines | "Transactions" | No: the view is the workbook's month tabs. Name it "Months and entries" (DGU14) |
| "Ledgers" | "Debtors and creditors" | Yes (DGU14) |
| "Book details" | "Business details" | Yes (DGU14) |
| Bank codes such as "DR — Amount received debtors" | Name first, code second | Yes: the code stays, because the workbook carries it (DGU14) |
| Account code before the name, "5400 — Repairs" | Same in Xero and Sage | Keep |
| "Workbook sheets: Admin" and cell names such as `Admin!P6` | None | Keep: this site shows where a figure sits in the workbook |
| "DIYA-GL book" | File | Keep: it is the name of the file kind, said once with its meaning |
| Box numbers on each form | Same on HMRC's forms | Keep |
| Autosave with no Save button | Google Docs | Keep, and show the status |
| A taxi month that starts on 28 April | Calendar month | Keep: the workbook's months are whole weeks, and the page says so |
| "Record a filing made elsewhere" | "Mark as filed" (FreeAgent, Xero) | Yes (DGU17) |

## Design direction

The subject is a workbook, opened in a browser by the person who keeps it. The page should read as that workbook: its sheets, its cells, its figures. The teal, the graph paper and the tabular numerals already say this, and they stay.

- **One bold element: the entries grid.** It becomes the best part of the page: full width, real columns, the add row as its last row, figures at the right. Everything round it gets quieter.
- **Colour**: the six tokens that exist in `diya-gl.css` (`--paper` #f7fafa, `--paper-raised` #ffffff, `--ink` #292a2a, `--rule` #158484, `--tint` #e6f5f5, `--correction` #dc3545). Teal fills mark one main action on a view. Today a start page has three.
- **Type**: Arial for words and the system monospace for figures, as now. Labels go to sentence case, with weight in place of tracked capitals. Monospace stays on figures and leaves the hints and the journal buttons.
- **Structure**: the graph paper shows only behind the start page and empty views. Cards touch no other card: a gap of 16 pixels.
- **Motion**: none on arrival. A changed figure may mark itself once, and not with reduced motion.

```
+-----------------------------------------------------------------------+
| DIYA-GL  File v  Alder Joinery Ltd        Saved on this device 00:42   |
|                                           Undo Redo  Theme   Sign in   |
+-----------------------------------------------------------------------+
| Summary  Records v  Reports v  Tax and filing v  Checks 2   Details    |
+-----------------------------------------------------------------------+
| Apr   £9,750.00 ...                                                    |
|  Date    | Account            | Name      | Ref   | VAT  |    Amount x |
|  10 Apr  | 4000 Building work | Acme      | 100   | 20%  |  6,825.00   |
|  [     ] | [                ] | [       ] | [   ] | [  ] | [       ]   |
+-----------------------------------------------------------------------+
```

On a phone a line is one row: the date and the name at the left, the amount at the right. A press opens the line as a sheet with every field. A fixed `Add` button opens the same sheet empty.

## Tasks

Every task is in the **spreadsheets** repository unless it says submit. **Owner** is Claude Code for every task. A task that a person sees ends with the Definition of done in `submit:CLAUDE.md` (the test, the `visual-review` skill, the screenshots). Each page change is checked at 1440, 390 and 320 wide, in both schemes, with axe-core. Tests named below are in `web/browser-tests/`.

| Order | Task | What | After | Model | Size |
|---|---|---|---|---|---|
| 1 | DGU1 | Keep every book on the device | — | Sonnet | ~6 files |
| 2 | DGU2 | Company bank balances carry over a cash transfer | — | Sonnet | ~4 |
| 3 | DGU3 | Offer a new sale only for money that pays nothing | — | Opus | ~6 |
| 4 | DGU4 | Ask the kind of business first | DGU1 | Sonnet | ~10 |
| 5 | DGU5 | The add row works from the keyboard | — | Sonnet | ~6 |
| 6 | DGU6 | Every part of a line can be corrected; redo | DGU5 | Opus | ~8 |
| 7 | DGU7 | The phone shows and takes an amount | DGU6 | Sonnet | ~5 |
| 8 | DGU8 | Paste, sort and search lines | DGU5 | Opus | ~7 |
| 9 | DGU9 | Back, forward and reload keep the view | DGU1 | Sonnet | ~4 |
| 10 | DGU10 | Figures print in their own unit | — | Sonnet | ~9 |
| 11 | DGU11 | A figure and a failed check open their lines | DGU9 | Opus | ~10 |
| 12 | DGU12 | Summary charts | DGU10 | Sonnet | ~3 |
| 13 | DGU13 | File menu, save status, account and view groups | DGU1, DGU9 | Opus | ~9 |
| 14 | DGU14 | Names, words and read-only fields | — | Sonnet | ~12 |
| 15 | DGU15 | No form that cannot post; empty views that guide | DGU5 | Sonnet | ~8 |
| 16 | DGU16 | A sign-in that names its providers and its price | DGU13 | Sonnet | ~3 |
| 17 | DGU17 | The filing step on diya-gl.co.uk | — | Sonnet | ~5 |
| 18 | DGU18 | Submit names the figures it received (submit) | — | Sonnet | ~6 |
| 19 | DGU19 | File accounts and the Company Tax Return from their views | GLP14, DGU17 | Sonnet | ~5 |
| 20 | DGU21 | A cash-basis sole trader's figures count money when it arrives | — | Opus | ~8 and the packages |
| 21 | DGU22 | Opening balances, journals and bank statement files | DGU5, DGU8 | Opus | ~10 |
| 21a | DGU24 | A line takes and shows net, VAT and gross | — | Opus | ~8 |
| 21b | DGU25 | The month shows net, VAT and gross | DGU24 | Sonnet | ~4 |
| 21c | DGU26 | Rare figures only when they hold one; no empty space | — | Sonnet | ~4 |
| 22 | DGU20 | Look pass and guide screenshots | all above | Sonnet | screenshots |

DGU1 to DGU4 come first, because they lose work or print a wrong figure. DGU1, DGU4 to DGU7, DGU9, DGU11, DGU13 and DGU14 all change `public/shell.js`, so they run one after another. DGU22 joins that sequence. DGU3, DGU12, DGU18 and DGU21 can run beside them. DGU21 changes the Self Employed and Basic Sole Trader templates, so it runs in no wave that also regenerates those packages for another task.

### Briefs

- **DGU1. Keep every book on the device** (F1). **Done** 2026-12-21: on spreadsheets main by PR #259 (2dd01884b). Key each record by a book id, and move the `current` record to it in an IndexedDB version upgrade, so no one loses a book. Opening an example writes nothing until its first edit; then it saves as its own record, named by its business. The start page lists the saved books, latest first, with the name, the kind of business, the year end and the time. `Discard` becomes `Delete`, with an Undo in the toast. A second tab that saves the same book shows "This book changed in another tab" and offers to load it. **Paths**: `public/autosave.js`; `shell.js:217`, `:1258-1290`, `:1378`, `:1504`, `:1700-1790`. **Proof**: new cases in `diya-gl-save` and `diya-gl-empty-state`: an own book is still listed after an example, a new book, an opened file and a second tab; a stored `current` record is listed after the upgrade.
- **DGU2. Company bank balances** (F3). **Done** 2026-12-19: on spreadsheets main by PR #257 (474ae362d). Give `bankBalancesByMonth` the product's own rule: in a company book a `BC` line is an opening balance only on the first day of the period (`isLtdOpeningBankLine`). Any other `BC` line is a receipt or a payment. Keep the Self Employed rule. **Paths**: `app/lib/book-checks/se.js:193-219`, `app/lib/ltd-layout.js:53`, `public/products/ltd.js:586`; then `node scripts/build-diya-gl-bundle.mjs`. AIP5 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` adds an overdrawn-bank warning that reads the same monthly balances, so DGU2 lands first or on the same branch. **Proof**: a unit test that, for every company example and every bank account, each month opens at the last close, and March closes at the trial balance figure. The test fails on `ltd-scenario-full` and `cheese-shop-l7` before the change. **Wave set**: kestrel W1 engine.
- **DGU3. Payments to match** (F4). Offer "Create a sale" only for the part of a receipt that is more than the opening debtors and the invoices still unpaid on that date, for that customer when the names match and for all customers when they do not. Do the same for purchases. Rename the card "Payments to match" and replace "halves" and the internal ids in every sentence. A book with no such money shows one line that says so. **Paths**: `app/lib/book-checks.js:1202-1480`; `public/products/ltd-ledger.js:175-256`; `public/products/se.js:1380-1450`. AIP5 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` changes `app/lib/book-checks.js` too: one branch, or the second lands on the first. **Proof**: a unit test that no example whose closing debtors agree with its trial balance offers a new sale; one that a receipt with no invoice still does; one for a receipt that pays two invoices. `app/test/settlement-helpers.test.js` and `app/test/settlement-helpers-ltd.test.js` change with the rule, each with a reason in the commit.
- **DGU4. Kind of business first** (F2). The start page opens with one line on what the site is, then three choices: open a file, start a new book, look at an example. `Start a new book` asks the kind of business (sole trader, sole trader with bank and VAT, taxi driver, limited company) and then shows that kind's fields. The kind also filters the examples. For a company, the look-up by name or number is the first field, and the two routes to Companies House become one. A company year end that is not the last day of a month shows, beside the box, that the package runs in whole months, and offers the month end. **Paths**: `shell.js:1040-1250`, `index.html`, the `newBook` and `emptyState` parts of `public/products/*.js`, `public/company-book.js`. **Proof**: `diya-gl-home` and `diya-gl-empty-state`: from the home page a person starts each of the four kinds, and each book opens with that kind's tabs.
- **DGU5. The add row** (F5). Each control sits in its own column, under its heading. Enter in any box adds the line; focus goes to the date of the next line, which keeps the last date. The first date is the first day of the month that is inside the period. Dates also take `13/4/25`, `13-4-2025` and `13 Apr`. A wrong date, a wrong amount or a date outside the period shows under its own box with `aria-invalid` and `aria-describedby`, and the line is not added; a date outside the period offers the same day in the right year. An amount with part of a penny is refused in the same way. In a VAT-registered book the heading reads "Amount including VAT", and the net and the VAT show as the person types. **Paths**: `shell.js:2492-2513`, `:2768-2945`, `:3340-3490`, `:1811-1842`; `diya-gl.css:980-1340`. **Proof**: `diya-gl-row-editing` adds five sales with the keyboard alone and asserts focus after each; one test per message.
- **DGU6. Correct a whole line** (F6). The name, the reference, the paid state, the VAT rate, and a bank line's direction and code can be edited where they stand, and each is visible on the saved line. A commit keeps focus on the box that the key moves to. Add redo: a button beside Undo, Cmd+Shift+Z and Ctrl+Y. Locked lines (a filed period) stay read-only. **Paths**: `shell.js:2517-2600`, `:3100-3240`, `:1900-1950`, `:4019`; `public/edits.js`; `public/data.js:117`. **Proof**: `diya-gl-row-editing` and each product's `-edits` test; an undo and a redo of each kind of change; a filed line refuses.
- **DGU7. The phone** (F7). At 390 and 320 each line shows its date, name and amount with no sideways scroll. A press opens the line in a sheet with every field at 44 pixels high. A fixed `Add` button opens an empty sheet. The toast and the sticky total leave a focused box in view. The Summary stops its sideways scroll: put the hidden table inside a hidden `div`. **Paths**: `shell.js:2947-3032`, `diya-gl.css:950-1030`, `headlines.js:385-400`. **Proof**: `diya-gl-layouts` asserts that the amount of every line is inside the viewport at 390 and 320, and that no view of any product is wider than the screen.
- **DGU8. Paste, sort and search** (F8). Rows pasted into the add row open a preview: the rows, the column that each part goes to, and any row that does not read, with its reason. `Add 12 lines` adds them as one undo step. The column order follows the row order of the entries grid, and a heading row is matched by name. A bank statement file is DGU22's. The date, name and amount headings sort the lines, with `aria-sort`. A search box above the months lists every line of the year that matches a name, a reference, an account or an amount, and a press opens the line in its month. **Paths**: `shell.js` (a new `public/paste-lines.js`), `public/edits.js`. **Proof**: a new `diya-gl-paste` test with rows as Excel, Google Sheets and Numbers put them on the clipboard, with a wrong date and a wrong amount; a search that finds a line in a closed month; a sort by keyboard.
- **DGU9. Back, forward and reload** (F9). Each change of view or open month adds a step to the history. Back and Forward move through them. An own book has its id in the address, so a reload opens it again at the same view with no `Continue` press. **Paths**: `shell.js:498-537`, `:100-135`, a `popstate` handler. **Proof**: `diya-gl-deep-links`: Back from the third view goes to the second; a reload of an edited own book opens the same view.
- **DGU10. Figures in their own unit** (F11). A cell that the workbook rounds to whole pounds prints with no pence, and a note on the view says that the sheet rounds. Engine checks print their expected and actual values in the check's unit: money, days, a rate, or a count. Class 2 prints as "£3.50 a week". A line that is outside the period has a row of its own under the months, "Dated outside the year", with a link to the check. The sole trader's basis text follows the answer to open question 1. **Paths**: `shell.js:548-566`, `:3713-3726`, `:2205-2240`; `public/data.js:186`; `public/products/bst.js:60-120`, `public/products/taxi*.js`; `app/products/bst.js:360`, `app/products/taxi.js:437`, `app/products/ltd/checks/admin-filing.js:61`. **Proof**: a test that each week of a taxi month and the month agree or carry the note; one that no check about days prints "£".
- **DGU11. Open the lines** (F10). Every P&L line, VAT box and tax figure that comes from lines is a button that opens the lines below it, as the Trial balance does, for all four products. Each line in a failed check links to its row, opens its month and puts focus on the box at fault. The Summary legend does the same. A figure that no line makes says where it comes from. **Paths**: move the lines panel of `public/products/ltd-ledger.js` to a shared file; `shell.js` (`kvRows`, the checks list); `public/products/*-forms.js`. **Proof**: for each example, the lines behind a P&L figure add up to that figure; `diya-gl-warnings` follows a check to its row.
- **DGU12. Summary charts** (F11). A book with no lines shows "No entries yet" and a button that opens the first month. The month chart has a pound scale and a fixed height of at most 280 pixels. The two "Other" groups become one. **Path**: `public/headlines.js:100-170`, `:300-400`, `:520-700`. **Proof**: `diya-gl-headlines`.
- **DGU13. The frame** (F15). The header holds a File menu (New, Open, Recent, Download a copy, Use it offline), the business name, the save status ("Saved on this device 00:42", "Not saved: download a copy"), Undo, Redo, the theme and `Sign in`. After sign-in the last becomes an account menu: the name, the books in the account, `Manage your account` on Submit, `Sign out`. An opened workbook says "Changes stay in this book; download a copy to get a workbook". The views stand in five groups: Records, Reports, Tax and filing, Checks, Details. The addresses of the views do not change. A package download shows progress in its button and keeps the button off until it ends. **Paths**: the header of the five pages, `shell.js:875-960`, `:4042-4132`, `:4722`; `public/cloud.js:594-912`; `diya-gl.css:182-360`. BMN14 of `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md` (item 5) puts a Help link in the bar and the footer of the same five pages: one agent does both, or BMN14 lands on DGU13. **Proof**: `diya-gl-shell`, `diya-gl-cloud`; the menu by keyboard (arrows, Escape, focus returns).
- **DGU14. Names, words and read-only fields** (F14). Use the names in the table above in all four products. Write the labels and headings in sentence case. Take the label text from the `label` element, not from the element before the box. Print a read-only value as text with its label, not as a box. Refuse a year end that is before the start, and move the start with the year end. Show an example by its business and its note, with the key only in the address. Replace each internal word listed in F14; `CELL_MAP` goes. Show the quarter ends of the company's own VAT pattern first when the book names it. DGS24 changed the same headings and the UTR box (spreadsheets `050f2bede`): start from `main`. **Paths**: `shell.js:1023-1060`, `:1993-2012`, `:3591`, `:3713`; `public/products/*.js`; the example list `scripts/example-books.json` (the help page's `app/lib/help-page.js` reads it too); `diya-gl.css`. **Proof**: `diya-gl-display` and `diya-gl-view-headings`; axe-core on Business details of each product; a test that no view holds a word from the list.
- **DGU15. No dead forms** (F13). Payroll is offered when the book can take a payslip: the new company and Self Employed charts gain the wage accounts, and a new name typed in the employee box adds the employee. The company chart gains an account for each line that its P&L prints. The three pay boxes get visible labels and start empty. Fixed assets, Stock and Payroll say how a line gets there, with a button that opens the right form. The opening balance sheet says where the balances come from and gives the two ways to have them: last year's workbook, or the look-up at Companies House. A company's Business details shows the period, the year end and the VAT registration, and the year end can change. AIP4 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` adds the library edit `setOpeningBalances`; the opening balance sheet's text names it when AIP4 is in the diya-gl release. **Paths**: `app/lib/diya-gl-new-book.js:20-140`; `shell.js:3420-3432`; `public/products/ltd.js`, `ltd-ledger.js:955-1015`, `se.js`, `bst.js`. **Proof**: a new book of each product takes one line in each form that it shows, and its package still passes the reconciliation.
- **DGU16. Sign-in** (F15). `Sign in` opens a small dialog: "Continue with Google" and "Continue with Microsoft", in the words and order of Submit's page. Each sends `identity_provider`, so the unbranded page is skipped. The dialog says what an account is for here, that Resident Pro keeps a book in the account, and its price with a link. The price comes from the generated config, not from typed text. **Paths**: `public/cloud.js:215-245`, `public/cloud-config.js` and its generator. **Proof**: `diya-gl-cloud` asserts the address for each provider; a visitor check on ci up to the provider's own page.
- **DGU17. The filing step** (F12). The button under a quarter opens that quarter with no second question. The dialog uses the site's own controls at 44 pixels, prints dates as 30 June 2025, shows box 5 and the period, and says what Submit needs, with the price, as `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md` LD3 does. An example book shows "This is a sample, so it cannot be filed" in place of the button. "Record a filing made elsewhere" becomes "Mark as filed", starts with the quarter's figures, and uses HMRC's box labels. **Paths**: `shell.js:4170-4412`, `:4418-4642`; `public/submit-handoff.js`; `public/products/ltd-forms.js:707`. **Proof**: `diya-gl-submit-handoff` and `diya-gl-filing-link`.
- **DGU18. Submit names what it received** (F12). **Done** 2026-12-21: on submit main by PR #980 (d1523731f). A signed-out visitor who arrives with figures sees them above the sign-in: "VAT return for 1 April to 30 June 2025, £1,821.00 to pay. Sign in to check and file it." The figures stay in the browser through the sign-in, as now. Do the same on every page that takes a hand-off, in both languages. **Paths**: `submit:web/public/widgets/books-import.js`, `submit:web/public/lib/auth-url-builder.js`, the filing pages under `submit:web/public/hmrc/` and `submit:web/public/companies-house/`. **Proof**: a browser test for each kind, signed out and after sign-in on the simulator. **Repository**: submit.
- **DGU19. Accounts and the Company Tax Return** (F12). The Accounts and CT600 views get their own filing button, with the kinds `micro-entity-accounts`, `small-company-accounts` and `ct600` that Submit's pages already read. Blocked on GLP14 in `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md`, which puts the figures in the library. **Paths**: `public/submit-handoff.js:40`, `public/products/ltd.js:758`, `public/products/ltd-forms.js`. **Proof**: `diya-gl-submit-handoff`, one case for each kind.
- **DGU20. Look pass.** Walk the jobs in the table above again at 1440 and 390, in both schemes, as the three people. Record the steps beside the figures here. Judge each view with `visual-review`, and take the guide and site screenshots that show the site again.
- **DGU23. A VAT period with no tax data reads as a fault.** Found 2026-12-21 by NMK8's `short-submit-return` recording on ci-set1 (video-capture run 50707719776, last frame): ci's HMRC sandbox gives a 2017 open period, the summary entry asks for `/assets/data/se-2017-2018.toml`, which answers 403, and the page prints "cannot read resource \"data/se-2017-2018.toml\": /assets/data/se-2017-2018.toml returned 403" twice and offers no file. A person with an old open period sees a fault in place of what to do. Say in the page's words that diya-gl.co.uk covers VAT periods from the first tax year it holds data for, name that year, and give the next step (the spreadsheet route for that period). **Proof:** a browser test opens `?summary=vat&from=2017-04-01&to=2017-06-30` and reads the message, with no 403 text. **Model:** Sonnet. **Size:** ~3 files. **Repository:** spreadsheets. Held; minor (it blocks no current period).

## Decisions (operator, 2026-12-19)

1. **Cash basis: switch now.** A cash-basis sole trader's book leaves unpaid invoices out of turnover and tax, in the engine and the workbook together (DGU21).
2. **Books kept: no fixed limit.** The device keeps a list of every saved book, latest first, each with Delete (DGU1).
3. **File menu: yes.** The Book tab becomes a File menu at the top left (DGU13).
4. **Entry: all on diya-gl.co.uk.** **The rule for diya-gl.co.uk and DIYA Ledger** (operator, 2026-12-19): diya-gl.co.uk fully exposes the features of the diya-gl JavaScript library in a browser, with immediate access to the data in entry grids, and generally a data-oriented view like the DIY Accounting spreadsheets. DIYA Ledger is a modern browser-based accounting product with a user-journey approach, backed by the same diya-gl library. So every kind of entry the library takes (lines, corrections, paste, payroll, opening balances, journals and bank statement files) is on diya-gl.co.uk. Opening balances, journals and bank statement files are DGU22.
5. **Product pages: they stay.** `bst.html`, `se.html`, `taxi.html` and `ltd.html` open the same start page with their kind of business chosen (DGU4).

### Briefs added by the decisions

- **DGU24. A line takes and shows net, VAT and gross** Landed 2026-12-21 by spreadsheets PR #263 (d09b60d20). (F16, operator points 1 to 3). In a VAT-registered book the add row of Sales and Purchases has a VAT code (the `vatChoices` list), then Net, VAT and Gross boxes in place of one amount: the person types any two as the invoice prints them, and the page fills the third; with only the gross or only the net typed, the code's rate fills the VAT, and a typed VAT is kept as typed. Every saved line shows its code, net, VAT and gross, and each can change where it stands, the quick entry's summary lines included (they carry `taxCode` and `taxAmount` today). The line table's columns are Date, Account, Reference, Detail, VAT code, Net, VAT, Gross; the add row's controls stand under those headings, and the amount boxes are as wide as their figures (F5). A book that is not VAT registered keeps one Amount column. The VAT views and boxes read the typed VAT. Takes the VAT part of DGU6; DGU6 keeps the detail, reference, payment, bank code and redo. **Proof**: unit tests of the any-two rule, rounding and a typed VAT kept; a browser test that adds a £1,111.00 gross, £344.00 VAT line, edits the quick entry's line VAT, and reads VAT box 1; the `visual-review` skill at 1440 and 390.
- **DGU25. The month shows net, VAT and gross** Done 2026-12-21: on diya-gl.co.uk by spreadsheets PR #264 (489811924), deploy run 50911679982 green on its rerun. (F16, point 3). In a VAT-registered book the open month's summary gives sales and purchases as net, VAT and gross ("Sales £767.00 net, £344.00 VAT, £1,111.00 gross"), and the Year table's month rows name their columns as net. The P&L figures stay net. **Proof**: a browser test reads the three figures for a month that holds the quick entry's line.
- **DGU26. Rare figures only when they hold one; no empty space** Landed 2026-12-21 by spreadsheets PR #263 (d09b60d20). (F16, points 4 and 5). The six mileage and CIS figures of `MONTH_CARD_ROWS` show only when the book holds a mileage or a CIS figure in that month or the year, and then as one line each ("Mileage: 120 miles to date, £54.00 claim this month"; "CIS: £300.00 suffered this month, £900.00 to date; £0.00 deducted"). The year totals also show on the Income Tax view, where CIS suffered is a credit. The month summary spans the width, `Hide entries` moves beside the month's name, and the empty band goes. **Proof**: a browser test of a book with no mileage or CIS (no strip, no gap) and of one with CIS lines (one CIS line); the `visual-review` skill at 1440 and 390.
- **DGU21. A cash-basis sole trader's figures count money when it arrives** (open question 1). Today a sole trader's book says "cash" and counts unpaid invoices in turnover. Do: in the engine, leave a sale or purchase line out of turnover, expenses and the tax figures until it is paid, for a book on the cash basis; make the Self Employed and Basic Sole Trader workbooks give the same figures; say on the view which basis the book uses. Gates: the reconciliation of every sole trader package, and a property test that a paid line counts once and an unpaid one not at all. **Paths**: the basis is read at `app/lib/book-checks/se.js:723` and set for `bst`, `taxi` and `se` books at `app/lib/diya-gl-new-book.js:192` (`CASH_BASIS_PRODUCTS`, line 127); turnover and expenses come from `app/lib/calculators/se.js`, `se-derivations.js` and `bst.js`; the workbooks are `app/templates/se/` and `app/templates/bst/`. A template change starts `generate-se.yml` and `generate-bst.yml` on the merge, then `deploy.yml` on `main` (the `package-updates` skill). **Proof**: the unit test of each calculator for a book with one unpaid sale; the property test; the Self Employed and Basic Sole Trader reconciliations; the edited templates open in Excel with no repair (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep`). **Model**: Opus. **Size**: ~8 files and the generated packages.
- **DGU22. Opening balances, journals and bank statement files on diya-gl.co.uk** (open question 4). Do: an opening balance form for each product, a journal form (two or more lines that balance), and a bank statement file import (CSV and OFX, read in the browser, never uploaded) with a preview as DGU8's paste has, each through the library's own edits (AIP4's `setOpeningBalances` when it is released). **Paths**: the edits go through `public/edits.js`; the views are in `public/shell.js` and `public/products/*.js`; a journal entry balances by `unbalancedJournalEntries` (`app/lib/diya-gl-schema.js:341`); the statement reader is a new `public/statement-import.js`, on the pattern of DGU8's paste preview. DGU22 changes `shell.js`, so it runs after DGU5 and DGU8 in the same sequence as the other `shell.js` tasks. **Proof**: a new browser test `web/browser-tests/diya-gl-entry-forms.browser.test.js`: one opening balance, one two-line journal and one 3-line CSV statement enter in each product that offers them, undo takes each back, and the package still passes its reconciliation. **After**: DGU5, DGU8, and AIP4's release for the opening balances. **Model**: Opus. **Size**: ~10 files.
