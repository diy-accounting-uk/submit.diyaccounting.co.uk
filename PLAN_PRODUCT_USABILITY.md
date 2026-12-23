<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: usability of diya-gl.co.uk, the manuals and the spreadsheets site

## Operator assertions (verbatim)

> Please merge this plan PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md and this plan PLAN_PRODUCT_DIYA_GL_USABILITY.md into a new plan called PLAN_PRODUCT_USABILITY.md and archive the 2 old plans. (operator, 2026-12-22)

> yes move  NMK20 and NMK22 to PLAN_PRODUCT_USABILITY.md (operator, 2026-12-22)

> check those nine against prod and add a task to PLAN_PRODUCT_USABILITY.md for each one still missing, including the picture (operator, 2026-12-22, on the ten changes that the design reviews of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md` asked for)

On diya-gl.co.uk:

> Use playwright or claude-in-chrome to explore diya-gl.co.uk and try and use it and see what is intuitive or not or awakard to edit in ways that users will or not or odd non-stard filing or settings or auth concepts that could be mainstream aligbed  and create a new plan of improvements which is kept off the board using /ui-ux-pro-max plugin and /frontend-design:frontend-design.

(operator, 2026-12-17)

> The "Year" limne entries in diya-gl are a mess. look at this image and propose improvements whidh we will board at least including: 1. The new line entry doesn't have a way to enter the VAT (the VAT rate can be selected, but it should also nbe possible to type the VAT as seen on an invoice). 2. The line entered via quick entry doesn't allow the VAT to be entered or even the VAT rate to be selected. 3. The breakdown implies net of VAT but it should also so the gross and the VAT. 4. An inexplixable about of screen real estate is taken up by this table which is very niche and I don't see why miliage and cis would be called out separately: (Business miles to date, Mileage claim this month, Mileage claim to date, CIS suffered, CIS suffered to date, CIS deducted) 5. under that inexplicable table there is a lot of space. (operator, 2026-12-21, with a screenshot of a Self Employed book's Year view, December open)

On the manuals and the Accounting area:

> Start a PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which will review the design of https://spreadsheets.diyaccounting.co.uk/guides/index.html and include new pages which go through the illustrated step by step for each step in the ladder (we can just do a couple of months of focused transactions and skim the other months). The manuals area should have multiple navigation options (detailed twisties to expand), topical pages (per product) to click. Also where are the AAT like courses? (operator, 2026-12-15)

> board a task to link to these and the guides from the spreadsheets home page (operator, 2026-12-15, on the unlinked course pages)

> add scope to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md to have videos for the AAT courses with the pages ebedding videos of part of it and the full length being in 1 video per course page on youtube. (operator, 2026-12-15)

> Review all the manuals and guides and whats useful in the downloads and how users can navigate to manuals with the /ui-ux-pro-max plugin and /frontend-design:frontend-design and review what we already have in PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md and extend that plan with findings. (operator, 2026-12-17)

> Move EDG7's video recordings (giving it a new number) and EDG5 and EDG8 to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which should be renamed PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md. (operator, 2026-12-22)

> Add back in EDG8 and keep the books and offline part you called out from EDG2 but split into new tasks (operator, 2026-12-22)

## Status

Held off the board by the operator (2026-12-15 for the manuals, 2026-12-17 for diya-gl.co.uk): no task starts or goes on `NEXT.md` until the operator says so. Made on 2026-12-22 from two plans, which are in `../private.diyaccounting.co.uk/engineering/submit/archive/` with every finished task and its proof: `PLAN_PRODUCT_DIYA_GL_USABILITY.md` and `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md`. The labels are unchanged. NMK20 and NMK22 came the same day from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`. Not reviewed by `plan-review-loop`.

Wave set `solstice` (`WAVE_SET_SOLSTICE.md`, defined 2026-12-23, held until the operator starts it) carries every task of this plan but DGU19, DGU27 and NMK26, each of which waits for another plan.

Wave set `raven` (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_RAVEN.md`) is on prod since 2026-12-22. It changed `shell.js`, `cloud.js` and the five pages of diya-gl.co.uk, and the line numbers here follow that. Raven makes diya-gl.co.uk an anonymous site for one book, and puts the signed-in site under `/accounting/` on Submit. Both show the same pages, so a DGU task improves both.

Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`. `public/` is `web/diya-gl.co.uk/public/` in Part A. Line numbers are at spreadsheets `08f757806` and submit `a32c2f54e` (refined 2026-12-23, by a trace of each cited line from the commit that it was read at). A task that lands moves the lines of `shell.js` for the next one, so each brief also names the function.

## Decisions that this plan keeps

- diya-gl.co.uk is the data and file format view of the diya-gl library; DIYA Ledger is the journey-based accounting product (`../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md`). **The rule for diya-gl.co.uk and DIYA Ledger** (operator, 2026-12-19): diya-gl.co.uk fully exposes the features of the diya-gl JavaScript library in a browser, with immediate access to the data in entry grids, and generally a data-oriented view like the DIY Accounting spreadsheets. DIYA Ledger is a modern browser-based accounting product with a user-journey approach, backed by the same diya-gl library. So every kind of entry the library takes (lines, corrections, paste, payroll, opening balances, journals and bank statement files) is on diya-gl.co.uk.
- Line edits, undo and the check fixes stay on diya-gl.co.uk (operator, 2026-12-12).
- A DIYA-GL book stays on the device. Only a Resident Pro sign-in keeps one in an account.

## Tasks

**Owner** is Claude Code for every task. A task that a person sees ends with the Definition of done in `submit:CLAUDE.md` (the test, the `visual-review` skill, the screenshots).

### diya-gl.co.uk (Part A)

The findings were tried again on prod on 2026-12-23. F2, F4, F5 (Enter, the first date), F6 (detail, reference, redo), F7, F9, F11, F13, F14 and DGU23's fault still hold. DGU24 did the VAT part of F5 and F6: each control of the Sales and Purchases add row has its own column, and a saved line's date, account, VAT code, net, VAT and gross can change.

Every task is in the spreadsheets repository. Each page change is checked at 1440, 390 and 320 wide, in both schemes, with axe-core. Tests named in the briefs are in `web/browser-tests/`.

| Order | Task | What | After | Model | Size |
|---|---|---|---|---|---|
| 1 | DGU3 | Offer a new sale only for money that pays nothing | — | Opus | ~6 |
| 2 | DGU4 | Ask the kind of business first | — | Sonnet | ~10 |
| 3 | DGU5 | The add row works from the keyboard | — | Sonnet | ~6 |
| 4 | DGU6 | Every part of a line can be corrected; redo | DGU5 | Opus | ~8 |
| 5 | DGU7 | The phone shows and takes an amount | DGU6 | Sonnet | ~5 |
| 6 | DGU8 | Paste, sort and search lines | DGU5 | Opus | ~7 |
| 7 | DGU9 | Back, forward and reload keep the view | — | Sonnet | ~4 |
| 8 | DGU10 | Figures print in their own unit | — | Sonnet | ~9 |
| 9 | DGU11 | A figure and a failed check open their lines | DGU9 | Opus | ~10 |
| 10 | DGU12 | Summary charts | DGU10 | Sonnet | ~3 |
| 11 | DGU13 | File menu, save status and view groups | DGU9 | Opus | ~9 |
| 12 | DGU14 | Names, words and read-only fields | — | Sonnet | ~12 |
| 13 | DGU15 | No form that cannot post; empty views that guide | DGU5 | Sonnet | ~8 |
| 14 | DGU17 | The filing step on diya-gl.co.uk | — | Sonnet | ~5 |
| 15 | DGU19 | File accounts and the Company Tax Return from their views | GLP14, DGU17 | Sonnet | ~5 |
| 16 | DGU21 | A cash-basis sole trader's figures count money when it arrives | — | Opus | ~8 and the packages |
| 17 | DGU22 | Journals and bank statement files | DGU5, DGU8 | Opus | ~8 |
| 18 | DGU23 | A VAT period with no tax data says what to do | — | Sonnet | ~3 |
| 19 | NMK20 | A receipt's link finds its DIYA-GL book in two more cases | — | Opus | ~3 |
| 20 | DGU27 | Opening balances | DGU22, AIP4 released | Sonnet | ~4 |
| 21 | DGU20 | Look pass and guide screenshots | all the others | Sonnet | screenshots |

DGU3 and DGU4 come first, because they print a wrong figure or start the wrong book. DGU4 to DGU11, DGU13 to DGU15, DGU17, DGU22, DGU27, NMK20 and NMK29's DIYA-GL half all change `public/shell.js` (6,141 lines), so they run one after another, or in one agent as a chain. DGU3, DGU12, DGU21 and DGU23 can run beside them. The browser tests of each task run in both modes: diya-gl.co.uk, and `/accounting/` through `diya-gl-embedded`. DGU21 changes the Self Employed and Basic Sole Trader templates, so it runs in no wave that also regenerates those packages for another task (BMN15, LDF1, NMK22). LDF1's template parts, NMK22 and BMN15 change the Self Employed and Company templates, so they share one branch and one generation; TD72 on `NEXT.md` can start the Company packages too. A diya-gl release reaches npm only when the head of `main`, after the generators' own commits, has the commit status `excel-sweep` at success (`publish-diya-gl.yml`): run `app/bin/write-sweep-set.js`, `excel.sh --sweep` on it and on each changed workbook, set the status, then dispatch the publish.

### The manuals, courses and downloads (Part B)

| Task | Repository | What | Follows |
|---|---|---|---|
| BMN14 | spreadsheets | The guide at the download: the download page, the page after a download, and diya-gl.co.uk (items 1.7, 1.8) | — |
| BMN13 | spreadsheets | The manuals' text: file VAT from the workbook, close the year, start next year's workbook (findings 4, 5) | — |
| BMN17 | submit | The VAT page shows how to drop a workbook; Submit's pages link the manuals (findings 3, 4) | — |
| BMN12 | spreadsheets | The eight ladder steps as filled workbooks to download, and the manuals' worked example text (finding 2) | LDF1 |
| BMN15 | spreadsheets | The package leads to its manual: README, workbooks, PDF, and the walk-through in the Basic Sole Trader zip (finding 9) | — |
| BMN16 | spreadsheets | The search covers the manuals and the courses; three articles link their manual (findings 3, 11) | — |
| BMN3 | spreadsheets | The contents tree of twisties on the help page and beside each manual, and the manual page of item 4: the breadcrumb, the sticky contents, the cell strip, the chapter links (item 1.1) | — |
| BMN4 | spreadsheets | The five product landing pages, the task index and the order of the help page (items 1.2, 1.3, 1.6) | BMN3 |
| BMN5 | submit, spreadsheets | The ladder walkthrough screenshots, with Submit pinned to the release that carries LDF1 and its `videos/fixtures/ladder` written again: one capture run per step on the simulator, two focus months each. The same runs take the 33 old pictures of the manuals again (finding 6) from the steps their text uses: L1 for Basic Sole Trader, L2 to L4 for Self Employed, L5 to L7 for Company, L8 for Taxi Driver; cropped to the cells the section names, in WebP, with width and height | LDF1 |
| BMN6 | spreadsheets | The eight walkthrough pages from BMN5's screenshots and the ladder workbooks' figures (item 2), and the ladder table's new column and links (item 1.5) | BMN5 |
| BMN7 | submit | The help index reads the walkthrough pages, so `find_help` answers from them | BMN6 |
| BMN8 | submit | Course video scene scripts: one per AAT unit, a chapter per lesson, on the ladder workbooks in Collabora Online; recorded on the simulator and reviewed. A fault of the ladder workbooks shows in every lesson, so LDF1's release comes first | LDF1 |
| BMN9 | submit | Publish the four full course videos (playlist "Bookkeeping course") and the per-lesson parts (4 and 23 uploads); ids into `courses/bookkeeping.index.json`. YouTube's daily quota stopped the run of 2026-12-22, so read the cost of one upload first and plan the days | BMN8 |
| BMN10 | spreadsheets | Course pages embed each lesson's part video and link the full video; the help page and the course index link the full videos | BMN9 |
| LDF1 | spreadsheets | What remains of the ladder fixture faults | — |
| NMK22 | spreadsheets | A column in the VAT templates that marks a reverse charge purchase | — |

Each page task's proof: the browser tests for its links and twisties; `visual-review` of its screenshots passes; every link resolves on ci. A task that changes a manual's text also builds its PDF and Word file, keeps every published anchor, and passes the cell and reference tests (`app/test/manual.test.js`).

### Beside the Accounting area (Part C)

| Task | Repository | What | Follows |
|---|---|---|---|
| EDG5 | spreadsheets | Submit's styles on diya-gl.co.uk | — |
| EDG9 | submit | The videos that show diya-gl.co.uk or the Accounting page, recorded again | EDG5, DGU13, DGU14, DGU17, NMK23, NMK24 and NMK27 on prod, which all change what these videos show, so that they are recorded once |

### The filing pages and the quick entry (Part D)

| Task | Repository | What | Follows |
|---|---|---|---|
| NMK23 | submit, spreadsheets | The load cards close after a fill, and the workbook picture reads at card width | — |
| NMK24 | submit, spreadsheets | One set of VAT box labels and one number format on both sites | EDG5 |
| NMK25 | submit | A new person goes from Bundles to the form, with the help for a person who has only totals | — |
| NMK26 | submit | A check page before an Income Tax filing | NMK11 of `PLAN_PRODUCT_SE_NO_MANUAL_KEYING.md` |
| NMK27 | spreadsheets | The save status shows at every step, and "Not saved" reads as a warning | DGU13 |
| NMK28 | spreadsheets | Footer targets and the sticky bar meet WCAG 2.2 AA | EDG5 |
| NMK29 | submit, spreadsheets | Nine small faults that raven's look reviews found | — |

## Part A. diya-gl.co.uk

Screenshots are in `../private.diyaccounting.co.uk/engineering/submit/evidence/diya-gl-usability/`, named by their number (E01 to E21). F1, F3 and F16 are fixed, and the archived plan holds them.

### How the review was done

The live site was used in a Playwright browser as a visitor, on 2026-12-17, at 1440 and 390 wide, in the light and dark schemes. Three people did their jobs: a sole trader (Harriet Vale Gardening), a taxi driver (Sam Okoro Taxi) and a company director (Alder Joinery Ltd). All book data was made up; the company look-up was tried with this company's own public name. The source was read after the jobs, to find each cause. Each defect below was seen at least twice, or once with its cause read in the source. No one signed in, so the account views behind Resident Pro are not covered.

### What works and stays

- The site opens a book, a package workbook or a package zip with no account and no upload. A wrong file (CSV, PDF) gets a message that names the file and the kinds that the site reads.
- A book comes back after a reload or a closed tab. A half-typed line survives a change of view.
- `New book from a company` finds a company by its name or number and offers its open period with the filing date.
- Every change recalculates the whole book. The Checks view names the lines that fail, says why, and fixes some of them in one press.
- The Trial balance opens an account's lines in place, under the account.
- The figures line up in tabular numerals. The focus ring is visible. The skip link works.
- axe-core 4 (WCAG 2.0 to 2.2, A and AA) was run on eight views in both schemes. Seven have no violation; Business details has one (F14).
- The VAT, SA103S and CT600 views show HMRC's box numbers beside each figure.

### The jobs

| Job | Result | Where it went wrong |
|---|---|---|
| Sole trader starts a book from the home page | 5 actions, wrong product | Gets a company book (F2) |
| The route that does work for a sole trader | 7 actions | Open an example, then the Book tab, then `Start a new book` |
| Add one sale | 6 fields and one press | Enter does nothing; focus is lost after `Add` (F5) |
| Correct the words or the invoice number of a line | Not finished | The boxes exist only in the add row (F6) |
| Paste three lines from a spreadsheet | Not finished | All three lines land in the date box (F8) |
| Sort, filter or search the lines | Not finished | No control exists (F8) |
| Add an asset | Done as a purchase line | Nothing on Fixed assets says so (F13) |
| Add a payroll line in a new book | Not finished | The form has no account and no employee to choose (F13) |
| Enter opening balances or a journal | Not finished | The balances are read-only; there is no journal form (F13) |
| Change the year end | Done for a sole trader | A company has no year end field (F13) |
| Trace a P&L, VAT or tax figure to its lines | Company: by the Trial balance. Others: not finished | No figure opens its lines (F10) |
| Add a sale on a phone | Done with a sideways scroll | The amount is off the screen (F7) |

### Findings, by effect on the person

**Defect** means that the page is wrong or loses work. **Design** means that it works, and a mainstream form would serve better. The rule in brackets is from the `ui-ux-pro-max` rules, WCAG 2.2, or a named product's convention.

#### F2. The home page gives a sole trader a limited company book. Defect.

- **Job**: a sole trader starts a book.
- **What happened**: she pressed `Basic Sole Trader`, which lit up, and then `Start a new book`. The form asked for "Company name" and "VAT registered" (E01). She got a book with CT600, Corporation tax and Company tabs (E02). Nothing on the home page starts a sole trader's or a taxi driver's book. The opening text speaks only of "a Limited Company package".
- **Convention**: FreeAgent, Xero and QuickBooks ask for the kind of business first. A lit choice applies to the page. [`nav-state-active`, `state-clarity`]
- **Cause**: the product buttons set `state.startProduct`, which only the example list reads (`shell.js:1599-1636`). The new-book form is the mounted product's, and the home page mounts `ltd` (`shell.js:1751`, `index.html`).
- **Beside it**: a company year end inside a month makes a book that fails its first check. With 5 April 2026 the Admin view starts the year on 1 May 2025 and counts 340 days; with 15 April it counts 350. The workbook's Admin sheet counts whole months; the form takes any date.

#### F4. The Bank view offers to record a sale that is already in the book. Defect.

- **Job**: read the bank page of a company book.
- **What happened**: under "Settlements" the page says "507 halves are missing their other side", beside 5 checks, none of which mentions it (E05). For `ltd-brickwork-pro-vat` it says 107, and no check fails. It offers "Make a sale from this receipt" for money that pays invoices in the book. Two presses added a second sale of £11,700.00: turnover went from £112,500.00 to £122,250.00. The new line carries 20% VAT. On `ltd-scenario-full` the same two presses added £6,000.00.
- **Convention**: Xero and FreeAgent offer the open invoices that a receipt can pay, and a new sale only when none fits. [`error-clarity`]
- **Cause**: a receipt pairs with an invoice only when both name the same customer and the same amount to the penny (`app/lib/book-checks.js:1268`, `unpaired` at `:1276`). One receipt for two invoices, a part payment and the opening debtors do not pair. The words are in `public/products/ltd-ledger.js:223`, `:267` and `public/products/se.js:1404`, `:1448`.

#### F5. The add row fights the keyboard. Defect and design.

- **Job**: enter a month of sales.
- **What happened** (E06):
  - Enter in the amount box does nothing. In a taxi book's fare row Enter adds the fare.
  - After `Add`, focus falls to the page body, and the date goes back to the first of the month.
  - The first date that a tax-year book offers is 1 April, five days before its period starts. Accepting it puts a failing check in the book.
  - 10 May 2027 was accepted in a 2025-26 book. The sale is in the year total and in no month. It shows as a "Year-end adjustment" of £77.00 (E07).
  - `13/4/25`, `31/04/2025` and `rubbish` all give "Give the new entry a date first." The message shows at the top right for five seconds, away from the box.
- **Convention**: Enter commits and Tab moves on (Excel, Google Sheets). The next line keeps the last date. [`keyboard-nav`, `inline-validation`, `error-placement`, `input-labels`; WCAG 2.4.3, 3.3.1]
- **Cause**: `addEntryRow` (`shell.js:3642`) sets the date to `monthKey + "-01"` (`:3835`). Only the `Add` press is bound (`:4473`). `commit` calls `render()` and restores no focus (`:2546`). `parseEntryDate` takes only four-digit years (`:3265`). A line outside the twelve months is skipped (`public/data.js:191`) and then counted in the adjustments row (`shell.js:2935`).

#### F6. Half of a line cannot be corrected. Defect and design.

- **Job**: fix a wrong customer name, an invoice number, or mark an invoice as paid.
- **What happened**: on a saved line the date, the account, the VAT code, the net, the VAT and the gross can change (DGU24). The detail and the invoice number are plain text. The "Paid by" choice, and a bank line's direction and code, are not shown after `Add`. The only route is to remove the line and type it again. After an amount changes, Tab returns to the same box; after a date changes, focus is lost. Undo works. There is no redo: Cmd+Shift+Z and Ctrl+Y do nothing.
- **Convention**: each cell that a person typed can be edited where it stands. Undo has a redo. [`undo-support`, `state-preservation`, `keyboard-shortcuts`]
- **Cause**: `entryRow` writes the detail as a `span` (`shell.js:3300-3317`). `data.js:117` (`entryOf`) carries no payment or bank code. The key handler returns when Shift is down (`shell.js:5179-5182`), and the undo stack keeps no forward step.

#### F7. On a phone the amount is off the screen. Defect.

- **Job**: read or add a sale at 390 wide.
- **What happened**: the line table starts at 37 pixels and the amount at 445, so no line shows its amount (E08). The amount box and `Add` of the add row are also past the edge. A sticky total and the toast cover part of the list. The amount boxes are 20 pixels high. The Summary page scrolls sideways (425 pixels of content in 390).
- **Convention**: a ledger line on a phone shows the date, the name and the amount. [`touch-target-size`, `mobile-first`; WCAG 1.4.10]
- **Cause**: `table.entries-table` has `min-width: 34rem` (`public/diya-gl.css:1041`), and the phone layout reuses it inside the month card. The Summary's overflow is the hidden chart table (`public/headlines.js:390`, class `visually-hidden` on a `table`, which ignores `width: 1px`).

#### F8. Lines cannot be pasted, sorted or searched. Design.

- **Job**: move three rows from Excel; find one customer's lines.
- **What happened**: the rows went into the date box as one line of text. Nothing warned. No list of lines can be sorted, filtered or searched, and a person opens one month at a time to look for a line.
- **Convention**: tab-separated rows fill the rows below, and a column heading sorts (Excel, Google Sheets, Airtable). [`sortable-table`] People who arrive here keep spreadsheets.
- **Cause**: no paste, sort or search handler exists in `shell.js`.

#### F9. The Back button leaves the book. Defect.

- **Job**: look at P&L, look at Bank, go back.
- **What happened**: Back went to the page before the site. The same happened from an example and from the person's own book. The address of an own book stays the same in every view, so a reload opens the start page, and the person presses `Continue` and finds the view again.
- **Convention**: each view is a step in the history (Xero, Google Docs). [`back-behavior`, `deep-linking`, `back-stack-integrity`]
- **Cause**: the address is replaced and no step is added (`shell.js:779-802`), and `syncDeepLinkUrl` stops when the book is not an example (`:787`). No `popstate` handler exists.

#### F10. A figure does not lead to its lines. Design.

- **Job**: find what is in "Repairs & Maintenance", in VAT box 1, or in a failed check.
- **What happened**: no figure on P&L, VAT returns, the tax views or the accounts is a link. The Summary's legend looks like buttons and only highlights a slice. Checks lists `NEW-0005 · 10 May 2027 · 4000 · £77.00` as plain text (E15). The company Trial balance is the one place that opens the lines; the other three products have no such view.
- **Convention**: press a report figure to see its transactions (Xero, QuickBooks, FreeAgent). [`drill-down-consistency`]
- **Cause**: `kvRows` prints text only. The lines panel belongs to `renderTrialBalance` (`public/products/ltd-ledger.js`).

#### F11. Figures print as something they are not. Defect.

- The sole trader's P&L prints £25.00 for a £24.99 cost, and the Year view prints £24.99. A taxi week says £12.50 and its month says £12.00 (E11). The workbook rounds these cells to whole pounds, and the page adds ".00".
- A failed period check prints days as money: "expected £365.00, actual £340.00" (E12). `engineCheckRow` uses `fmtMoney` for every check (`shell.js:4882`).
- Admin prints the Class 2 rate as "350%". It is £3.50 a week (`app/products/bst.js:360`, `app/products/taxi.js:437`: the format is `rate`).
- A sole trader's book says "Basis of accounting: cash" (`app/lib/diya-gl-new-book.js:192`). An invoice marked "Not paid yet" still counts in turnover and in the tax. The calculator does not read the basis. See decision 1.
- A company's Summary shows two slices named "Other". A book with no lines shows a ring of five equal slices at £0.00 (E13). The month chart has no scale, and its labels grow to about three times the body text at 1440 (E14).

#### F12. Filing hands over in silence. Design.

- **Job**: file the quarter's VAT.
- **What happened**: `File this VAT return` under Quarter 1 opened a dialog that asks for the kind of filing (one choice) and the quarter again. Its controls have the browser's bare style, about 20 pixels high, with dates as `2025-06-30` (E16). It names no price and no need for an account. The same button shows on the example books, whose filing Submit refuses after sign-in. The company's Accounts and CT600 views have no filing button, although Submit files both and its pages read their hand-off.
- **Convention**: the button acts on the thing beside it, and the next page names what it received (a checkout names the basket). [`submit-feedback`, `progressive-disclosure`]
- **Cause**: `shell.js:5427-5558`; `ACTIVITIES` in `public/submit-handoff.js:65`; `submitActivities: ["vat"]` (`public/products/ltd.js:758`); `submit:web/public/hmrc/vat/submitVat.html`.

#### F13. Forms that cannot post, and settings that cannot be set. Defect and design.

- A new company book offers a Payroll form with an empty account list, an empty employee list and three boxes that hold "0" and have no visible label. `Add` answers "This book's chart carries no payroll account to post to." (E10). A new Self Employed book answers "This book carries no option to post the new entry's employee to."
- A new company book has 10 purchase accounts. It has none for telephone, motor, bank charges, sub-contractors or leasing, although its P&L prints a line for each. No one can add an account.
- The opening balances are read-only. The page gives the reason in the code's words: "the CELL_MAP composite lines" (`public/products/ltd-ledger.js:1028`).
- A company's Business details has no year end, period start or VAT registration (E19).
- The Fixed assets and Stock views are empty and do not say how to add anything.
- **Convention**: an empty view says what to do next. [`empty-states`, `empty-nav-state`]
- **Cause**: `app/lib/diya-gl-new-book.js:98-119` (the company chart); `shell.js:4492` and `:4500`.

#### F14. Words and controls that people do not know. Defect and design.

- After a year end changes, the toast says "Changed Changing this loads that year's tax rates and runs every check again.." and Undo repeats it (E09). The code takes the hint for the label (`shell.js:2722`).
- A year end before the period start is accepted.
- Read-only fields look the same as fields to type in, and 14 of them have no name for a screen reader (`shell.js:4752`, `products/ltd-ledger.js:49`; WCAG 4.1.2). [`read-only-distinction`]
- A new company book's period list on the Trial balance holds 14 quarter ends for three VAT patterns, although a company has one.
- Internal words on the page: `ltd-scenario-full`, "the cheese shop ladder, step L5", "0 cells differ from the workbook", "engine checks", "Added the missing half of sale-from-receipt:TXN-0026", "four runner files", "Tax Reference per CT603 Notice".
- One thing has several names: "Business details" and "Book details", "Bank" and "Bank book", "VAT returns" and "VAT return". "Ledgers" holds debtors and creditors.
- The header of the Summary and the tables is in tracked capitals; the rest of the site is in sentence case.

#### F15. The frame has no File menu and no account. Design.

- The company product has 18 tabs in one row (E20). At 390 the strip is 1,419 pixels wide.
- Open, new, download, save status, sign-in, filing and the examples are all in a tab named "Book" (E21). Nothing in the header says whether the book is saved, or where.
- `Spreadsheet package (.zip)` takes 15 to more than 30 seconds. Its message goes after five seconds, and the button stays active. [`loading-buttons`, `loading-states`]
- `Sign in` opens a page with no name and no logo. It says "Sign in with your corporate ID" over Microsoft and "Sign in with your social account" over Google (E18). Submit's own sign-in page avoids this page, because it names the provider (`submit:web/public/lib/auth-url-builder.js:66`). diya-gl does not (`public/cloud.js:80-80`).
- "Resident Pro keeps it in your account." gives no price and no link before the sign-in.

### Odd concepts and their mainstream forms

| Today | Mainstream form | Adopt? |
|---|---|---|
| "Book" tab for file actions | A File menu: New, Open, Download, Recent | Yes (DGU13) |
| Save status only inside the Book tab | "Saved in this browser" in the header | Yes (DGU13) |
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

### Design direction

The subject is a workbook, opened in a browser by the person who keeps it. The page should read as that workbook: its sheets, its cells, its figures. The teal, the graph paper and the tabular numerals already say this, and they stay.

- **One bold element: the entries grid.** It becomes the best part of the page: full width, real columns, the add row as its last row, figures at the right. Everything round it gets quieter.
- **Colour**: the six tokens that exist in `diya-gl.css` (`--paper` #f7fafa, `--paper-raised` #ffffff, `--ink` #292a2a, `--rule` #158484, `--tint` #e6f5f5, `--correction` #dc3545). Teal fills mark one main action on a view. Today a start page has three.
- **Type**: Arial for words and the system monospace for figures, as now. Labels go to sentence case, with weight in place of tracked capitals. Monospace stays on figures and leaves the hints and the journal buttons.
- **Structure**: the graph paper shows only behind the start page and empty views. Cards touch no other card: a gap of 16 pixels.
- **Motion**: none on arrival. A changed figure may mark itself once, and not with reduced motion.

```
+-----------------------------------------------------------------------+
| DIYA-GL  File v  Alder Joinery Ltd        Saved in this browser 00:42  |
|                                           Undo Redo  Theme             |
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

### Decisions (operator, 2026-12-19)

1. **Cash basis: switch now.** A cash-basis sole trader's book leaves unpaid invoices out of turnover and tax, in the engine and the workbook together (DGU21).
2. **Books kept: no fixed limit.** The device keeps a list of every saved book, latest first, each with Delete (built). On diya-gl.co.uk itself the list becomes one book with EDG8 (operator, 2026-12-21); the list stays under `/accounting/`.
3. **File menu: yes.** The Book tab becomes a File menu at the top left (DGU13).
4. **Entry: all on diya-gl.co.uk.** **The rule for diya-gl.co.uk and DIYA Ledger** (operator, 2026-12-19): diya-gl.co.uk fully exposes the features of the diya-gl JavaScript library in a browser, with immediate access to the data in entry grids, and generally a data-oriented view like the DIY Accounting spreadsheets. DIYA Ledger is a modern browser-based accounting product with a user-journey approach, backed by the same diya-gl library. So every kind of entry the library takes (lines, corrections, paste, payroll, opening balances, journals and bank statement files) is on diya-gl.co.uk. Opening balances, journals and bank statement files are DGU22.
5. **Product pages: they stay.** `bst.html`, `se.html`, `taxi.html` and `ltd.html` open the same start page with their kind of business chosen (DGU4).

### Briefs, diya-gl.co.uk

- [ ] **DGU3. Payments to match** (F4). Offer "Create a sale" only for the part of a receipt that is more than the opening debtors and the invoices still unpaid on that date, for that customer when the names match and for all customers when they do not. Do the same for purchases. Rename the card "Payments to match" and replace "halves" and the internal ids in every sentence. A book with no such money shows one line that says so. **Paths**: `app/lib/book-checks.js:1246-1524`; `public/products/ltd-ledger.js:190-271`; `public/products/se.js:1380-1450`. AIP5 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` changes `app/lib/book-checks.js` too: one branch, or the second lands on the first. **Proof**: a unit test that no example whose closing debtors agree with its trial balance offers a new sale; one that a receipt with no invoice still does; one for a receipt that pays two invoices. `app/test/settlement-helpers.test.js` and `app/test/settlement-helpers-ltd.test.js` change with the rule, each with a reason in the commit.
- [ ] **DGU4. Kind of business first** (F2). On prod, `Basic Sole Trader` then `Start a new book` still asks for "Company name" and "VAT registered", and the start page speaks only of "a Limited Company package". The start page opens with one line on what the site is, then three choices: open a file, start a new book, look at an example. `Start a new book` asks the kind of business (sole trader, sole trader with bank and VAT, taxi driver, limited company) and then shows that kind's fields. The kind also filters the examples. For a company, the look-up by name or number is the first field, and the two routes to Companies House become one. A company year end that is not the last day of a month shows, beside the box, that the package runs in whole months, and offers the month end. **Paths**: `shell.js:1570-1805`, `index.html`, the `newBook` and `emptyState` parts of `public/products/*.js`, `public/company-book.js`. **Proof**: `diya-gl-home` and `diya-gl-empty-state`: from the home page a person starts each of the four kinds, and each book opens with that kind's tabs.
- [ ] **DGU5. The add row** (F5). DGU24 gave the Sales and Purchases row its columns and its net, VAT and gross boxes; the Bank and Payroll rows get the same treatment here. Enter in any box adds the line; focus goes to the date of the next line, which keeps the last date. The first date is the first day of the month that is inside the period. Dates also take `13/4/25`, `13-4-2025` and `13 Apr`. A wrong date, a wrong amount or a date outside the period shows under its own box with `aria-invalid` and `aria-describedby`, and the line is not added; a date outside the period offers the same day in the right year. An amount with part of a penny is refused in the same way. **Paths**: `shell.js:3264-3285`, `:3642-3871`, `:4340-4560`, `:2524-2555`; `diya-gl.css:1037-1503`. **Proof**: `diya-gl-row-editing` adds five sales with the keyboard alone and asserts focus after each; one test per message.
- [ ] **DGU6. Correct a whole line** (F6). The name, the reference, the paid state, and a bank line's direction and code can be edited where they stand, and each is visible on the saved line. A commit keeps focus on the box that the key moves to. Add redo: a button beside Undo, Cmd+Shift+Z and Ctrl+Y. Locked lines (a filed period) stay read-only. **Paths**: `shell.js:3300-3474`, `:4028-4240`, `:2613-2663`, `:5179`; `public/edits.js`; `public/data.js:117`. **Proof**: `diya-gl-row-editing` and each product's `-edits` test; an undo and a redo of each kind of change; a filed line refuses.
- [ ] **DGU7. The phone** (F7). At 390 and 320 each line shows its date, name and amount with no sideways scroll. A press opens the line in a sheet with every field at 44 pixels high. A fixed `Add` button opens an empty sheet. The toast and the sticky total leave a focused box in view. The Summary stops its sideways scroll: put the hidden table inside a hidden `div`. **Paths**: `shell.js:3873-3960`, `diya-gl.css:1007-1087`, `headlines.js:385-400`. **Proof**: `diya-gl-layouts` asserts that the amount of every line is inside the viewport at 390 and 320, and that no view of any product is wider than the screen. On 2026-12-23 the line table is 1,024 pixels wide at 390: Net starts at 707 and Gross at 907. The Summary is 35 pixels too wide.
- [ ] **DGU8. Paste, sort and search** (F8). Rows pasted into the add row open a preview: the rows, the column that each part goes to, and any row that does not read, with its reason. `Add 12 lines` adds them as one undo step. The column order follows the row order of the entries grid, and a heading row is matched by name. A bank statement file is DGU22's. The date, name and amount headings sort the lines, with `aria-sort`. A search box above the months lists every line of the year that matches a name, a reference, an account or an amount, and a press opens the line in its month. **Paths**: `shell.js` (a new `public/paste-lines.js`), `public/edits.js`. **Proof**: a new `diya-gl-paste` test with rows as Excel, Google Sheets and Numbers put them on the clipboard, with a wrong date and a wrong amount; a search that finds a line in a closed month; a sort by keyboard.
- [ ] **DGU9. Back, forward and reload** (F9). Each change of view or open month adds a step to the history. Back and Forward move through them. An own book has its id in the address, so a reload opens it again at the same view with no `Continue` press. The `open=<id>` parameter exists since raven (`bootFromOpenLink`), and a book that a link opened carries it: write it for every own book. **Paths**: `syncDeepLinkUrl` (`shell.js:784`, called at `:1296`), the boot at `:142-266`, `bootFromOpenLink` (`:526`), and a new `popstate` handler; no code calls `pushState` today. **Proof**: `diya-gl-deep-links`: Back from the third view goes to the second; a reload of an edited own book opens the same view.
- [ ] **DGU10. Figures in their own unit** (F11). A cell that the workbook rounds to whole pounds prints with no pence, and a note on the view says that the sheet rounds. Engine checks print their expected and actual values in the check's unit: money, days, a rate, or a count. Class 2 prints as "£3.50 a week". A line that is outside the period has a row of its own under the months, "Dated outside the year", with a link to the check. The sole trader's basis text follows decision 1. **Paths**: `shell.js:1065-1083`, `:4873-4886`, `:2920-2955`; `public/data.js:190`; `public/products/bst.js:60-120`, `public/products/taxi*.js`; `app/products/bst.js:360`, `app/products/taxi.js:437`, `app/products/ltd/checks/admin-filing.js:61`. **Proof**: a test that each week of a taxi month and the month agree or carry the note; one that no check about days prints "£".
- [ ] **DGU11. Open the lines** (F10). Every P&L line, VAT box and tax figure that comes from lines is a button that opens the lines below it, as the Trial balance does, for all four products. Each line in a failed check links to its row, opens its month and puts focus on the box at fault. The Summary legend does the same. A figure that no line makes says where it comes from. **Paths**: move the lines panel of `public/products/ltd-ledger.js` to a shared file; `shell.js` (`kvRows`, the checks list); `public/products/*-forms.js`. **Proof**: for each example, the lines behind a P&L figure add up to that figure; `diya-gl-warnings` follows a check to its row.
- [ ] **DGU12. Summary charts** (F11). A book with no lines shows "No entries yet" and a button that opens the first month. The month chart has a pound scale and a fixed height of at most 280 pixels. The two "Other" groups become one. **Path**: `public/headlines.js:100-170`, `:300-400`, `:520-700`. **Proof**: `diya-gl-headlines`.
- [ ] **DGU13. The frame** (F15). diya-gl.co.uk has no sign-in since raven, and Submit's own header holds the account under `/accounting/`, so this task builds no account part. The header holds a File menu (New, Open, Download a copy, Use it offline, and under `/accounting/` "Your DIYA-GL books", which opens the Accounting page; diya-gl.co.uk keeps one book, so it has no list of recent ones), the business name, the save status ("Saved in this browser 00:42", the words that the quick entry uses, "Not saved: download a copy"), Undo, Redo and the theme. An opened workbook says "Changes stay in this book; download a copy to get a workbook". The views stand in five groups: Records, Reports, Tax and filing, Checks, Details. The addresses of the views do not change. A package download shows progress in its button and keeps the button off until it ends. **Paths**: the header of the five pages, `shell.js:1405-1490`, `:5209-5369`, `:5982`; `public/cloud.js:341-675`; `diya-gl.css:185-363`. BMN14 (item 5) puts a Help link in the bar and the footer of the same five pages: one agent does both, or BMN14 lands on DGU13. **Proof**: `diya-gl-shell`, `diya-gl-cloud`; the menu by keyboard (arrows, Escape, focus returns).
- [ ] **DGU14. Names, words and read-only fields** (F14). Use the names in the table above in all four products. Write the labels and headings in sentence case. Take the label text from the `label` element, not from the element before the box. Print a read-only value as text with its label, not as a box. Refuse a year end that is before the start, and move the start with the year end. Show an example by its business and its note, with the key only in the address. Replace each internal word listed in F14; `CELL_MAP` goes. Show the quarter ends of the company's own VAT pattern first when the book names it. DGS24 changed the same headings and the UTR box (spreadsheets `050f2bede`): start from `main`. **Paths**: `shell.js:1553-1590`, `:2707-2726`, `:4752`, `:4873`; `public/products/*.js`; the example list `scripts/example-books.json` (the help page's `app/lib/help-page.js` reads it too); `diya-gl.css`. **Proof**: `diya-gl-display` and `diya-gl-view-headings`; axe-core on Business details of each product; a test that no view holds a word from the list.
- [ ] **DGU15. No dead forms** (F13). Payroll is offered when the book can take a payslip: the new company and Self Employed charts gain the wage accounts, and a new name typed in the employee box adds the employee. The company chart gains an account for each line that its P&L prints. The three pay boxes get visible labels and start empty. Fixed assets, Stock and Payroll say how a line gets there, with a button that opens the right form. The opening balance sheet says where the balances come from and gives the two ways to have them: last year's workbook, or the look-up at Companies House. A company's Business details shows the period, the year end and the VAT registration, and the year end can change. AIP4 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` adds the library edit `setOpeningBalances`; the opening balance sheet's text names it when AIP4 is in the diya-gl release. **Paths**: `app/lib/diya-gl-new-book.js:20-140`; `shell.js:4489-4501`; `public/products/ltd.js`, `ltd-ledger.js:972-1033`, `se.js`, `bst.js`. **Proof**: a new book of each product takes one line in each form that it shows, and its package still passes the reconciliation. On 2026-12-23 a new company's Business details still has no period, year end or VAT registration.
- [ ] **DGU17. The filing step** (F12). The button under a quarter opens that quarter with no second question. The dialog uses the site's own controls at 44 pixels, prints dates as 30 June 2025 (it has plain browser buttons and `2025-06-30` today, NMK29's old item 5), shows box 5 and the period, and says what Submit needs, with the price, as `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md` LD3 does. An example book shows "This is a sample, so it cannot be filed" in place of the button. "Record a filing made elsewhere" becomes "Mark as filed", starts with the quarter's figures, and uses HMRC's box labels. **Paths**: `shell.js:5427-5670`, `:5676-5900`; `public/submit-handoff.js`; `public/products/ltd-forms.js:707`. **Proof**: `diya-gl-submit-handoff` and `diya-gl-filing-link`.
- [ ] **DGU19. Accounts and the Company Tax Return** (F12). ACTIVITIES holds VAT alone today. The Accounts and CT600 views get their own filing button, with the kinds `micro-entity-accounts`, `small-company-accounts` and `ct600` that Submit's pages already read. Blocked on GLP14 in `../private.diyaccounting.co.uk/strategy/PLAN_PRODUCT_DIYA_LEDGER.md`, which puts the figures in the library. **Paths**: `public/submit-handoff.js:65`, `public/products/ltd.js:758`, `public/products/ltd-forms.js`. **Proof**: `diya-gl-submit-handoff`, one case for each kind.
- [ ] **DGU21. A cash-basis sole trader's figures count money when it arrives** (decision 1). Today a sole trader's book says "cash" and counts unpaid invoices in turnover. Do: in the engine, leave a sale or purchase line out of turnover, expenses and the tax figures until it is paid, for a book on the cash basis; make the Self Employed and Basic Sole Trader workbooks give the same figures; say on the view which basis the book uses. Gates: the reconciliation of every sole trader package, and a property test that a paid line counts once and an unpaid one not at all. **Paths**: the basis is read at `app/lib/book-checks/se.js:723` and set for `bst`, `taxi` and `se` books at `app/lib/diya-gl-new-book.js:192` (`CASH_BASIS_PRODUCTS`, line 127); turnover and expenses come from `app/lib/calculators/se.js`, `se-derivations.js` and `bst.js`; the workbooks are `app/templates/se/` and `app/templates/bst/`. A template change starts `generate-se.yml` and `generate-bst.yml` on the merge, then `deploy.yml` on `main` (the `package-updates` skill). **Proof**: the unit test of each calculator for a book with one unpaid sale; the property test; the Self Employed and Basic Sole Trader reconciliations; the edited templates open in Excel with no repair (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep`). **Model**: Opus. **Size**: ~8 files and the generated packages.
- [ ] **DGU22. Journals and bank statement files on diya-gl.co.uk** (decision 4). Do: a journal form (two or more lines that balance), and a bank statement import with a preview as DGU8's paste has. The library already reads statements, and no page uses it: `importStatement` in `app/lib/statement-import.js`, which `app/lib/diya-gl-engine.js` exports, takes CSV, Excel, OFX, QIF, CAMT.053 and MT940, holds the bank presets, checks the statement's balance, leaves out lines that the book already holds, proposes matches, and writes the import log. Use it, and write no reader of statements in `public/`. Its lines are proposals until the person answers them (`app/lib/provisional-lines.js`), so the preview is where they accept or refuse each. The file is read in the browser and never uploaded. A PDF or a picture needs pdf.js or Tesseract.js from a CDN, which the site's security headers refuse, so this task offers the file formats only. **Paths**: the edits go through `public/edits.js`; the views are in `public/shell.js` and `public/products/*.js`; a journal entry is `addJournalEntry` (`app/lib/diya-gl-edits.js`) and balances by `unbalancedJournalEntries` (`app/lib/diya-gl-schema.js:341`). Check that the engine bundle of the site carries the reader, and its size before and after. **Proof**: a new browser test `web/browser-tests/diya-gl-entry-forms.browser.test.js`: one two-line journal and one 3-line CSV statement enter in each product that offers them, a second import of the same file adds nothing, undo takes each back, and the package still passes its reconciliation. **After**: DGU5, DGU8. **Model**: Opus. **Size**: ~8 files.
- [ ] **DGU27. Opening balances on diya-gl.co.uk** (decision 4). Split from DGU22 on 2026-12-23, because it alone waits for the library. Do: an opening balance form for each product, through the library edit `setOpeningBalances`, and DGU15's opening balance text names it. **Blocked on** AIP4 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md`: no `setOpeningBalances` is in `app/lib` (read 2026-12-23). **Paths**: `public/edits.js`, `public/shell.js`, `public/products/*.js`. **Proof**: `diya-gl-entry-forms`: one opening balance enters in each product, undo takes it back, and the package passes its reconciliation. **After**: DGU22. **Model**: Sonnet. **Size**: ~4 files.
- [ ] **DGU20. Look pass.** After every other task of Part A, EDG5 and NMK24 to NMK29. Walk the jobs in the table above again at 1440 and 390, in both schemes, as the three people. Record the steps beside the figures here. Judge each view with `visual-review`, and take the guide and site screenshots that show the site again.
- [ ] **DGU23. A VAT period with no tax data reads as a fault.** Found 2026-12-21 by NMK8's `short-submit-return` recording on ci-set1 (video-capture run 50707719776, last frame): ci's HMRC sandbox gives a 2017 open period, the summary entry asks for `/assets/data/se-2017-2018.toml`, which answers 403, and the page prints "cannot read resource \"data/se-2017-2018.toml\": /assets/data/se-2017-2018.toml returned 403" twice and offers no file. A person with an old open period sees a fault in place of what to do. It still does (tried on prod 2026-12-23, after "Continue to the figures"). The oldest data are `app/data/se-2020-2021.toml` and `ltd-2020.toml`: take the first year from the site's own list, never from typed text. Say in the page's words that the site covers VAT periods from that tax year, name it, and give the next step (the spreadsheet route for that period). **Proof:** a browser test opens `?summary=vat&from=2017-04-01&to=2017-06-30` and reads the message, with no 403 text. **Model:** Sonnet. **Size:** ~3 files. **Repository:** spreadsheets.
- [ ] **NMK20. A receipt's link finds its DIYA-GL book in two more cases.** A book opened from the account list gets a new page id, so a receipt filed after that names an id that the account does not hold. A first save that goes to a near duplicate's id leaves the arriving book's receipt link with nothing. **Decided** (operator, 2026-12-23): when the account and the browser both hold the book and the browser's copy has unsaved changes, the page asks each time. It shows the two copies with the day and time of each and what differs in number of lines, and opens nothing until the person picks one. With no unsaved change the account's copy opens with no question. The copy that was not picked stays where it is. Found by NMK19's proof (2026-12-22), read from the code and not reproduced: reproduce it first. Every receipt link of a signed-in person goes to `/accounting/` since raven. **Paths**: `public/cloud.js`, `public/shell.js` (`bootFromOpenLink`), `public/autosave.js`. **Proof**: a browser test of each case. **Repository**: spreadsheets.

## Part B. The manuals, courses and downloads

### What there is to read

Read from the live site on 2026-12-17. Every web manual works its example in the 2026-27 tax year, or the year to 31 March 2027. Every address, with its length and its links in, is in `inventory.csv` in the evidence folder (below).

| Page | Product | Words | PDF pages |
|---|---|---:|---:|
| `guides/index.html` (Help) | all | 1,355 | none |
| `guides/bst.html` | Basic Sole Trader | 7,475 | 36 |
| `guides/bst-getting-started.html` | Basic Sole Trader | 3,690 | 20 |
| `guides/se.html` | Self Employed | 9,476 | 45 |
| `guides/ltd.html` | Company | 9,122 | 38 |
| `guides/taxi.html` | Taxi Driver | 7,295 | 36 |
| `guides/payslip.html` | Payslip | 4,527 | 17 |
| `courses/` (4 units, 23 lessons) | by lesson | 1,165 to 2,256 | none |
| `articles/` (131) | by subject |  | none |

- Each manual is also a PDF and a Word file in `docs/`. The web manual links both, and so does the form on the download page. The Dividend Voucher (Word) is on that form and in the Company package only.
- The eight ladder steps have a row each in the Help table and no page of their own.
- No knowledge base article links to a manual.
- The four AAT course pages are https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html (Introduction to Bookkeeping, Level 2), `k-618-3584.html` (Principles of Bookkeeping Controls, Level 2), `r-618-3580.html` (Preparing Financial Statements, Level 3) and `y-618-3581.html` (Tax Processes for Businesses, Level 3). Their design is item 6 of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_MANUALS_AND_TUTOR.md`.

### What a download holds

Built with `app/bin/build-packages.js` from the repository's packages on 2026-12-17, and unzipped.

| Package | Files | Guide | Beside the workbooks | Link from a workbook to a manual |
|---|---:|---|---|---|
| Basic Sole Trader (Apr27) | 4 | Basic Sole Trader User Guide.pdf, 36 pages | README.txt, LICENCE.txt | none; the Home sheet prints the site's address as text |
| Self Employed (Apr27) | 13 | Self Employed User Guide.pdf, 45 pages; Payslip User Guide.pdf, 17 | README.txt, LICENCE.txt | none; `Payslips.xlsx` links `http://www.diyaccounting.co.uk/` |
| Taxi Driver (Apr27) | 4 | Taxi Driver User Guide.pdf, 36 pages | README.txt, LICENCE.txt | none; the Home sheet prints the site's address as text |
| Company (Mar27) | 18 | Company Accounts User Guide.pdf, 38 pages; Payslip User Guide.pdf, 17 | README.txt, LICENCE.txt, Dividend Voucher.docx | none; `Payslips.xlsx` and `Financialaccounts.xlsx` link `http://www.diyaccounting.co.uk/` |
| Payslip (Apr27) | 4 | Payslip User Guide.pdf, 17 pages | README.txt, LICENCE.txt | none; `Payslips.xlsx` links `http://www.diyaccounting.co.uk/` |

- The guide PDFs are current: they were built on 15 and 16 December 2026 from the same source as the web manuals. They have working bookmarks and section links. They link to no web manual and no video.
- `README.txt` gives the licence first. The Help address is its last line. It does not name the guide or the workbook to open first.
- The Basic Sole Trader guide names its companion "Basic Sole Trader - Getting Started". That document is not in the package, and the guide gives no link to it.

### Where a reader still finds no manual

"Help" is in the menu of every page of the spreadsheets site since 2026-12-19. These places still lead nowhere:

- the download page: the Documentation form gives a PDF or Word file and no web manual;
- the page after a download, free or donated: no word about the guide;
- the knowledge base search: "user guide" answers 20 articles and no manual;
- a search engine's visitor on an article: 24 of 131 articles link a product page;
- a workbook: its links go to the old `http://www.` address;
- diya-gl.co.uk: no Help link in the bar or the footer;
- Submit: `guide.html`, `help.html` and `spreadsheets.html` link to no manual.

### Review (2026-12-17)

The live pages were read at 1440, 768 and 390 wide, and judged with the `ui-ux-pro-max` and `frontend-design` skills. A rule name in brackets is a rule of `ui-ux-pro-max`. Pictures are in `../private.diyaccounting.co.uk/engineering/submit/evidence/better-manual/`. The findings are in order of their effect on the reader. They keep their numbers; 1, 7, 10 and 12 are fixed (BMN11, LKS1, BMN2), and the archived plan holds them.

| # | Finding | Task |
|---:|---|---|
| 2 | The ladder's "Workbook" links give a blank package; the manuals send the reader to a source code command for the worked example | BMN12 |
| 3 | No download page or search leads to the manuals | BMN14, BMN16 |
| 4 | The Self Employed manual files VAT only through an AI assistant; the Company manual links a page that has no place to drop a workbook | BMN13, BMN17 |
| 5 | Three manuals do not say how to start next year's workbook | BMN13 |
| 6 | 33 of the 35 pictures in the web manuals show spring 2026 workbooks, about 19 of them empty, and some contradict the text | BMN5 |
| 8 | A manual is 33 to 40 screens with one contents list at the top and no way up to Help | BMN3 |
| 9 | The package does not lead to the web manuals, the videos or the walk-through | BMN15 |
| 11 | The Help page opens every section at once, and its search is a link | BMN3, BMN4, BMN16 |

2. **The worked example.** The Help page says "Each step has the workbook to download". The L3 link opens the download page for the blank Self Employed package (`ladder-l3-download-1440.png`); `examples/cheese-shop/` holds no workbook. The Company manual says "Write a step's workbooks from its DIYA-GL book with the command its README gives", and the Self Employed manual names `node app/bin/write-workbook.js`. The Taxi Driver and Payslip manuals name `examples/` folders. A reader can get the filled workbook today: open the step on diya-gl.co.uk, then Book, then "Spreadsheet package (.zip)". No page says so.
3. **The way in.** The best moment is just after a download, when the reader has the package and no instructions; the page says nothing about the guide then (`after-free-download-1440.png`, `after-donation-1440.png`). A knowledge base search for "user guide", "opening balances" or "getting started" puts the article "Getting Started with the Company Limited Package" first (`knowledge-base-user-guide-1440.png`). That article names the PDF and links nothing [`search-accessible`]. Submit's `find_help` already holds 274 manual sections, so an AI assistant finds a manual that a person's search does not.
4. **Filing.** `se.html#se-vat-filing` gives four steps, all "With an AI assistant connected to Submit", and the address of Submit is plain text (`self-employed-manual-vat-filing-1440.png`). Submit's VAT form takes the Self Employed package zip, and the video "File a VAT return from an Excel spreadsheet, self employed" shows it. The manual mentions neither. `ltd.html#ltd-filing-vat` tells the reader to open `vat-return-from-a-spreadsheet.html` "and drop the package's folder or zip on it". That page has no drop box, and its text says "enter the figures here"; the drop box is on `/hmrc/vat/submitVat.html`. Submit's videos for the Self Employed VAT return, the Company VAT return, and the Company accounts and tax return from Excel are not on the Help page.
5. **The next year.** Basic Sole Trader has a Year End section with the cells to carry forward, and a walk-through step for it. Self Employed has no year-end section. Company says only that the unpaid invoices become next year's opening debtors and creditors, and gives no table from this year's closing balance sheet to next year's `OpenAccounts`. Taxi Driver's Year End gives dates and no cells. The Company manual does not mention that the download page can build a package with its opening balances from the accounts at Companies House ("Find company", "Generate"). Two smaller gaps:
   - Self Employed gives quarterly updates one line (`VitalTax`) and does not say who must send them. The Basic Sole Trader and Taxi Driver manuals each have a section.
   - The walk-through's step 15 carries 3,700 into `Debtors & Creditors!F3` for the unpaid March invoice. The invoice is 2,040 in step 9, in the L1 README and in L2's opening balance.
6. **The pictures.** The Payslip manual's two pictures show the worked example. The other 33 date from 30 March to 2 April 2026. About 19 are empty sheets, and the others show another example's figures. They are on the 2025-26 year, with the print date and "1 of 76" in the footer (`manual-pictures-company-self-employed.png`, `manual-pictures-other-manuals.png`). The VAT picture is headed "VAT RETURN Quarter 1 2006" and shows zeros, 30 June 2025 and a due date of 31 July. The text beside it says 30 June 2026, box 1 910 and 7 August (`company-manual-vat-picture-1440.png`). The Basic Sole Trader and Self Employed fixed asset pictures show the car blocks "costing over £12,000", which the current workbooks do not have.
8. **The manual page.** Lengths at 1440 wide: Self Employed 40 screens, Company 33, Basic Sole Trader 33. At 390 wide: 62, 52 and 48. The contents list is at the top only. The page has no mark of the current chapter and no link back to the contents [`nav-state-active`, `adaptive-navigation`]. The link above the title is "← Download", and no manual links to Help [`breadcrumb-web`, `back-behavior`].
9. **The package.** See "What a download holds". A reader with the PDF open has no route to the video, the walk-through or a later correction of the manual.
11. **The Help page.** It has 325 links, 10 of them to a "Contents" or a "Contact Information" section (`help-1440.png`, `help-390.png`). At 390 wide it is 12 screens, and the Company block starts about 7 screens down [`content-priority`, `progressive-disclosure`]. Submit's guide (`guide.html`) already groups its journeys in `<details>`: use the same pattern.

What works and stays: each task gives the file, the tab, the cells, the values and a check cell with its expected figure. Rules carry sources. "What the messages mean" (Taxi Driver) and the Getting Started walk-through (Basic Sole Trader) answer the reader at the moment of need. Each is in one manual only.

#### Does each manual answer at the moment of need

| Moment | Basic Sole Trader | Self Employed | Taxi Driver | Company |
|---|---|---|---|---|
| First set-up | yes, with a walk-through | yes | yes | yes; misses the Companies House start |
| A month's entries | yes, with a month-end list | yes; no month-end list | yes; no month-end list | yes; no month-end list |
| VAT return | not registered | figures yes, filing by assistant only | not registered | yes; the link has no drop box |
| Year end | yes | no section | dates and limits only | yes |
| Filing the tax return | yes | copies figures; no steps or date | yes | yes |
| Next year's workbook | yes; one wrong figure | no | no | unpaid invoices only |

### Design

#### Item 1. The manuals area: navigation

1. **A contents tree of twisties** on the help page: product, then the manual's chapters, then its sections, each a `<details>` that opens to the next level, with a deep link at every level. The same tree appears, collapsed, at the side of each product manual page.
2. **Topical pages per product**: one landing page per product (`guides/bst/`, `guides/se/`, `guides/ltd/`, `guides/taxi/`, `guides/payslip/`) with the jobs a user comes for ("record a sale", "do the VAT return", "close the year", "run the payroll"), each linking to its manual section, its ladder walkthrough step and its video. The help page links to the five landing pages as cards.
3. **Three ways in**: by product (the landing pages), by task (a task index across the products: "VAT return", "year end", "fixed assets", "director's loan", with every product's section for that task), and by search: a search field at the top of the help page that looks in the manual sections, the courses and the articles together (BMN16).
4. **The courses**: links from each product landing page to the lessons that use that product. The Courses section, the index page and the links back are built.
5. **The ladder**: the table stays, with a column naming what each step adds, and each step's name links to its walkthrough (item 2). Its "Workbook" link downloads the step's filled workbook (BMN12).
6. **The order of the help page**: the search field; the jobs ("Record a sale", "Do the VAT return", "Close the year", "Start next year's workbook"); the five product cards; the courses; the ladder; the videos; then the contents tree. The reader who arrives with a problem meets the jobs first.
7. **One help entry everywhere**: "Help" is in the menu of the spreadsheets site; still to come, a "Help" link in the bar of diya-gl.co.uk that opens the manual of the product on screen; a link from Submit's Spreadsheets page, guide and help page.
8. **The guide at the download**: the download page and the page after a download name the product's manual, its first step and its video.

#### Item 2. The ladder walkthroughs

One page per ladder step, `guides/ladder/l1.html` to `l8.html`: the Curdwell Cheese Shop from a first year as a sole trader (L1) to a company with VAT, employees and fixed assets (L7), and the delivery driver on the Taxi Driver workbook (L8).

- **Two focus months in full**: the first month of the year, entry by entry (sales, purchases, bank, and what the step adds: VAT, wages, a director's loan, an asset), and the year-end month (stock count, accruals, depreciation, the tax and the accounts). Each entry is a numbered step with a screenshot of the sheet and the cell, the value typed, and the total it changes.
- **The other months skimmed**: one table of each month's totals per sheet, with the one or two entries that differ from the routine (a bad debt, a VAT quarter, an asset sale), each linked to the manual section that covers it.
- **The result**: the step's figures (profit, VAT return boxes, accounts) and how they are filed, with a link to the matching Submit guide and video.
- **The book**: the step's workbook download and its DIYA-GL book on diya-gl.co.uk, so a reader can follow along in either.
- **Screenshots** come from the ladder workbooks rendered in Collabora Online by the capture tooling the manual videos used (Submit `scripts/collabora-sheet-host.js` and the scene scripts of MAN21), so every picture is a real sheet of the real download.

#### Item 3. Course videos

- **One full-length video per course page** on the YouTube channel: one for each AAT unit (H/618/3583, K/618/3584, R/618/3580, Y/618/3581), four in all, each walking the unit's lessons in order on the ladder workbooks and their DIYA-GL books, with a chapter per lesson.
- **Part videos embedded on the page**: each lesson section of a course page embeds a short video of that lesson, cut from the full-length recording at its chapter marks, so the page plays one lesson at a time and links to the full video.
- **The recording**: scene scripts per unit (Submit `videos/`, as the MAN21 manual videos are made), recorded on the simulator in Collabora Online with the ladder workbooks; one script per unit gives the full video, and the per-lesson parts are its chapters exported as separate files (or one script per lesson joined for the full video, whichever the capture tooling keeps in step).
- **Publishing**: the full videos public on the channel in a "Bookkeeping course" playlist, the part videos unlisted or as YouTube clips of the full one, each course page carrying the ids in its sidecar `courses/bookkeeping.index.json`; `visual-review` of each recording's frames before upload; the operator's yes is given (2026-12-23).
- **Help**: the help page's Courses section and the course index link the full videos; Submit's help index (MAN24) reads the video ids from the course sidecar.

#### Item 4. The manual page

- One page per manual, as today, because every published anchor, the PDF and Submit's help index point into it.
- From 1024 wide, the contents tree stands beside the text, stays in view, and marks the section on screen. Below 1024 it is a closed "Contents" `<details>` that stays at the top of the screen. The text column is at most 75 characters.
- Above the title: "Help › Company". Under it: the PDF, the Word file, the video and the package download on one line.
- **The cell strip.** Each task's "Where" line shows the file, the tab and the cell in the form that Excel shows them: a name box with the cell address, beside the file and tab names. It is the one distinctive element of the page, and it carries what the reader looks for while Excel is open. The rest of the page stays quiet: the site's teal, its typeface and no new decoration. Cell addresses elsewhere in the text are the size of the text.
- Each chapter ends with the next chapter's link and a link to the contents.
- Text in a manual is for a person at a workbook. The assistant's tool names move to one short section, "With an AI assistant", at the end of Filing.

### Briefs, the manuals

BMN3 to BMN10 have their brief in the task table and in the design items.

- [ ] **BMN12. The ladder steps as filled workbooks.** Finding 2. Do: (1) at deploy, write each step with `app/bin/write-workbook.js` from `examples/cheese-shop/l1` to `l8`, zip it, and serve it at `/examples/cheese-shop-l1.zip` to `-l8.zip`, outside `/zips/`, so that it does not count as a package download; mark each workbook with `withSampleMarker` (`app/lib/workbook-sample-marker.js`), because the ladder's `book.toml` files carry no marker and a marked workbook files nothing live; (2) put a README in each zip with the step's story and its expected figures; (3) in `app/lib/help-page.js`, link each step's zip in place of `downloadUrl(step.info.catalogueId)`, with the label "Filled workbook", and keep the blank package link in the product block; (4) in the Self Employed, Company, Taxi Driver and Payslip manuals, replace the `examples/` paths and the `node` command with the step's download and its diya-gl.co.uk link. The download does not go through the donation page (decision 1 of 2026-12-23). Proof: a browser test downloads each of the eight zips on ci and finds the step's turnover in the workbook; a test fails when a manual holds `examples/` or `node `. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~9 files. **Repository**: spreadsheets.
- [ ] **BMN13. The manuals at VAT, year end and next year.** Findings 4 and 5. Do: (1) `app/templates/se/se-guide.md`, "File the Return": first the workbook route (open https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html, drop the package zip, check the nine boxes against `VATQtr1`, tick the declaration, file), with the video `7UVVMSwuTyE`; the assistant route moves below it; (2) `app/templates/ltd/ltd-guide.md`, "VAT returns by spreadsheet drop": link the form and not `vat-return-from-a-spreadsheet.html`, with the video `JP2YiRIN0p4`; link the video `SfDGXi-mZx4` from "Accounts to Companies House"; (3) a section "The Year End" in the Self Employed manual (stock count, unpaid invoices, fixed assets, the tax return's boxes and dates); (4) a section "Start Next Year's Workbook" in the Self Employed, Company and Taxi Driver manuals: one table from this year's cell to next year's cell, worked on the ladder (L2 to L3, L5 to L6), with the check cell that must read 0; (5) a month-end list in the three manuals that have none, on the model of `bst-month-end`; (6) "Making Tax Digital for Income Tax" in the Self Employed manual: who must send quarterly updates, from which year, and what `VitalTax` gives, with sources; (7) in the Company manual's "Opening balance sheet", the download page's "Find company" and "Generate"; (8) in `bst-getting-started.md` step 15, 2040 in place of 3700; (9) the three Excel filing videos in `guides/help-videos.json`. Add each new anchor to the manual's `*.anchors.toml` and each new rule to the reference registry. Proof: a test sets each opening balance in step 15 and in the new tables against the ladder's closing figures; the manual tests pass; Submit's help index answers "start next year" and "file VAT from a spreadsheet" with the new sections. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Opus, because the carry-forward tables are accounting work. **Size**: ~10 files. **Repository**: spreadsheets.
- [ ] **BMN14. The guide at the download.** Finding 3. Do: (1) in `public/download.html`, under the download button, one line for the selected product: "Read the Self Employed guide · Watch the video", from a map beside `SUBMIT_STEPS_BY_PRODUCT` (`lib/download-submit-step.js`); (2) in the Documentation form, add "Web page" to the formats and make it the first choice (`docs/manifest.json`, `lib/docs-download.js`); (3) on the donate page (`web/spreadsheets.diyaccounting.co.uk/donate.template.html` and `public/lib/donate-page.js`, built by `scripts/build-donate-page.mjs`), when "Download without donating" is chosen, show the same block that a donor sees on return: what is in the zip, the workbook to open first, the guide's first step, the video and the Submit step; (4) show that block to the donor too, above the share buttons, and keep the form on the product that the donor downloaded (it goes back to Basic Sole Trader today, `after-donation-1440.png`); (5) on diya-gl.co.uk, a "Help" link in the bar and the footer of `bst.html`, `se.html`, `ltd.html`, `taxi.html` and `index.html`, to the manual of the product on screen. DLB2 changed the same download and donate files (spreadsheets `8def75b95`): start from `main`. Item (5) changes the bar of the same five pages as DGU13: one agent does both, or the second lands on the first. Proof: browser tests for the free and the donor route, for each product; `visual-review` at 1440 and 390. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~11 files. **Repository**: spreadsheets.
- [ ] **BMN15. The package leads to its manual.** Finding 9. Do: (1) `buildReadmeText` (`app/lib/package-builder.js` line 148): start with the workbook to open first, the guide's file name and the product's web manual and video; the licence follows; (2) put `Basic Sole Trader - Getting Started.pdf` in the Basic Sole Trader package, and link it from the guide's introduction; (3) print the web manual's address and the manual video's address on the first page of each guide PDF (`app/lib/guide.js`); (4) a "Help" hyperlink to the product's web manual on the Home sheet of the Basic Sole Trader and Taxi Driver workbooks, on `Business Details` of Self Employed and on `OpenAccounts` of Company; replace the `http://www.diyaccounting.co.uk/` links of `Payslips.xlsx` and the Company `Financialaccounts.xlsx` with the manuals' addresses; (5) generate every package once; AIP1 to AIP8 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` change `app/lib` and start the same package generators, so a branch that carries them generates the packages once for all. Proof: `package-builder` tests for the README of each product; a test opens each workbook's XML and finds the Help link; the links resolve. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files and the generated packages. **Repository**: spreadsheets.
- [ ] **BMN16. One search for manuals, courses and articles.** Findings 3 and 11. Do: (1) build one search index from the knowledge base list (`web/spreadsheets.diyaccounting.co.uk/public/knowledge-base.toml`, which `app/bin/build-knowledge-base.js` writes from `app/data/knowledge-base-search.toml`; build the index in that step), the `guides/*.index.json` sidecars and `courses/bookkeeping.index.json`; leave out the "Contents" and "Contact Information" sections; (2) `lib/kb-search.js` searches it, and a result says what it is (guide, course or article) and for which product; a manual section named by the words ranks above an article; (3) put the search field on the help page in place of the link, with three suggested searches; (4) rewrite `month-end-year-end` (it says the package "is sold" and links the old Companies House site) and `basic-sole-trader-last-year-figures-brought-forward`, and link the manual sections from both and from `getting-started-with-company-limited-package`; (5) give every article whose subject a manual covers a "In the guide" link to the section, from a map in `app/lib/knowledge-base.js`. Proof: browser tests that "user guide", "opening balances", "next year", "closing stock" and "VAT return" each show a manual section in the first three results; the articles pass the citation check. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: spreadsheets.
- [ ] **BMN17. Submit's pages and the manuals point at each other.** Findings 3 and 4. Do: (1) the VAT entry of `scripts/filing-pages.toml`: the first step is to drop a DIY Accounting package on the form and check the nine boxes, with the pictures of `web/public/videos/vat-from-excel-self-employed/` and `vat-from-excel-company/`; the person's own spreadsheet ("Choose the cell that holds box 1") is the second route, because the form takes no typed figures since 2026-12-21; (2) a journey for each of the two in the guide (`web/public/guide.page.js` and `web/public/lib/guide-journeys.js`); (3) in `web/public/spreadsheets.html`, a "Read the guide" link beside each product's download link; in `web/public/faqs.toml`, a question "How do I use the spreadsheet?" that links the Help page, and the manual's VAT section in the answer to "My figures don't match my spreadsheet"; then `npm run build:static-content`, which writes `guide.html` and `help.html` from those sources; (4) the Welsh pages through `scripts/build-welsh-pages.mjs`. Use the DIY Accounting wording rules in `CLAUDE.md`. Proof: browser tests for the new links; `visual-review` of the VAT page and the Spreadsheets page at 1440 and 390; every link resolves on ci. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files and the Welsh pages. **Repository**: submit.
- [ ] **LDF1. What remains of the ladder fixture faults.** The faults the manual videos showed are fixed in diya-gl 1.2.119 (spreadsheets PR #251). Left, none blocking a video: (1) L8 R36's "T" (purpose-built taxi) on a used panel van: clearing it moves L8 to the mileage method and drops the 11,400 allowance, so the Taxi workbook's choice logic needs a look first; (2) the Company template's CorporationTax I31 note about marginal relief is saved always shown, so it covers the sheet in a video; (3) workbook text: "CT600 (Short) (2008) Version 2", SE Short's ceased-before date formula, the Company Sales sheet heading "Enter Expense Code Letter" over income codes; (4) Basic Sole Trader "Your name" (C5) holds the business name because a DIYA-GL book has no owner-name field; (5) `examples/ltd-latest/Financialaccounts.xlsx` and `Fixedassets.xlsx` do not open in Excel for Mac (they did not in 1.2.118 either; a test fixture, not released); (6) `app/lib/xlsx-exporter.js` ENTITY_CELLS.se reads organizationIdentifier from C5 while the SE writer puts the business name in C12. (7) From the company and basic sole trader manual video review: the Company ladder book shows CCS-112 unpaid for 259 days against TODAY(), a red "-0.00", and "#" in the HP cells; the Basic Sole Trader book's description and UTR cells are cut off, its stock count holds `=D5`, and VitalTax's motor cost sits under Financial charges. **Source**: the manual and VXL frame reviews and fusion's ldf1 reports, 2026-12-15. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: spreadsheets.
- [ ] **NMK22. A reverse charge purchase marked in the VAT templates.** Under the Flat Rate Scheme the workbook's box 7 takes the capital goods alone (`6d9ebecf9`). A reverse charge purchase is left out of it, because no template column marks one. Add the column to the Self Employed and Company templates (`app/templates/se/`, `app/templates/ltd/`), and let the VAT tabs read it. Generate the packages once, with BMN15 when both are ready. **Proof**: a flat-rate book with one reverse charge purchase gives the same nine boxes in the workbook and in `deriveVatReturn`; the reconciliations pass; the templates open in Excel with no repair. **Model**: Opus. **Size**: ~4 files and the generated packages. **Repository**: spreadsheets.

## Part C. Beside the Accounting area

The direction, the decisions and the facts for these tasks are in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`.

- [ ] **EDG5. Submit's styles on diya-gl.co.uk.** D1 of the table below (operator, 2026-12-21). Submit's `submit.css` is now a list of 37 imports, and its tokens are `submit:web/public/css/tokens.css` (246 lines, light and dark). Do: (1) a build step in `scripts/build-diya-gl-bundle.mjs` that writes `tokens.css` and the fonts it names from a pinned Submit commit into `web/diya-gl.co.uk/public/`, with the commit in one line of configuration and a test that fails when the copy differs from the pin; (2) in `public/diya-gl.css`, `:root` and its two dark blocks hold about 30 semantic tokens (`--paper`, `--ink`, `--rule`, `--font-ui`): give each the value of the Submit token that does its work, and leave the 3,240 lines that use them; (3) take the background grid and any teal written outside the tokens (`bst.css`, `se.css`, `ltd.css`, `taxi.css`, `taxi-views.css`) to the same tokens; (4) `public/embedded.css` keeps the app as an island in the DIYA-GL colours under `/accounting/`: with the tokens equal, drop what it no longer has to undo. Check that the content security policy lets the fonts load from the site itself. Every contrast stays at 4.5:1, or 3:1 for a control's edge. NMK24 and NMK28 build on it. **Proof**: `web/browser-tests/button-contrast.js`, axe-core on every view in both schemes, `diya-gl-embedded`; `visual-review` at 1440, 390 and 320 of the start page and one book of each product, on both sites. **Repository**: spreadsheets. **Model**: Sonnet. **Size**: ~12 files.
- [ ] **EDG9. The videos for the Accounting area.** Record again each video whose scene script names diya-gl.co.uk: `accounting-diya-gl-profit`, `short-diya-gl-books`, `short-submit-return`, `submit-return` and `vat-hmrc-assist` (`videos/*.json`), with their captions true of the Accounting area. `vat-from-books` names no diya-gl.co.uk page any more, but it shows Submit's VAT form, as `vat-from-excel-self-employed` and `vat-from-excel-company` do: record these three again too, because NMK23 and NMK24 change that form. Then their frames, `visual-review`, the upload and the ids in `publish.json`. The old video of each goes unlisted, as OYT1 did. **After**: the tasks in the table above, on prod. **Repository**: submit. **Model**: Sonnet. **Size**: 8 scene scripts and their recordings.

### Submit's styles on diya-gl.co.uk too

| Option | How | For | Against |
|---|---|---|---|
| D1 (recommended) | spreadsheets' build copies Submit's `submit.css` and its tokens from a pinned Submit release, as the marketing site copies each site's tokens | One source; diya-gl.co.uk does not break when Submit changes | A release step keeps them in step |
| D2 | diya-gl.co.uk links `https://submit.diyaccounting.co.uk/submit.css` live | Always in step | A Submit change can break diya-gl.co.uk with no diya-gl test run |
| D3 | A shared style package used by both | Clean ownership | A new package to publish and version |

## Part D. The filing pages and the quick entry

Two reviews of the no-manual-keying design asked for ten changes. All ten were checked on prod on 2026-12-22 (submit prod-817a02e, spreadsheets cf81c4b89). Three are on prod: the spreadsheet as the first way to load and to correct, the source line and the receipt that name the spreadsheet, and the boxes as a statement with box 5 large and its pay-by date. These tasks hold what is missing of the other seven. Two parts of them come with other tasks: the typeface and the colours of diya-gl.co.uk with EDG5, and one sign-in with EDG2. The drawings and the operator's answers are in `../private.diyaccounting.co.uk/engineering/submit/design/no-manual-keying/` (`walkthroughs/notes.md`); the prod screenshots are in `../private.diyaccounting.co.uk/engineering/submit/evidence/raven/`.

- [ ] **NMK23. The load cards close after a fill, and the picture reads at card width.** After a fill the VAT form keeps both cards open, so the workbook picture shows the sample's box 1 (17,256.67) above the person's own (3,690.00) (`nmk18-submit-quickentry-1440.png`). Do: (1) after a fill, close the two cards to one line that names the file, with a button that opens them again (operator answer 2 of the design); "Correct it in your spreadsheet and load it again" opens them; (2) put "Example" on the picture; (3) make its labels read at about 14 pixels in the card, with a short label, the box number and the figure (`walkthroughs/`, the start screens). **Paths**: `web/public/hmrc/vat/submitVat.html:118-139`, `web/public/lib/vat-statement.js`, `web/public/lib/vat-workbook-picture.js`, `web/public/css/forms.css:604`; spreadsheets `app/bin/build-workbook-screenshots.js`. **Proof**: browser tests of each route, with a second load after the first; `visual-review` at 1440, 390 and 320, English and Welsh. **Model**: Sonnet. **Size**: ~8 files and the pictures.
- [ ] **NMK24. One set of box labels and one number format.** The quick entry says "VAT due on sales and other outputs" and "£3,690.00"; the VAT form says "VAT due in the period on sales and other outputs (box 1)" and "3690.00". A person compares the two in the middle of a filing. Take the labels and the format (£, commas, pence where the box has them) from one source for the quick entry, the VAT form, the receipt and the VAT views of diya-gl.co.uk. The value that goes to HMRC does not change. The typeface comes with EDG5. **Paths**: spreadsheets `web/diya-gl.co.uk/public/summary-entry.js:44-52`; submit `submitVat.html`, `web/public/lib/vat-return-record.js`, `i18n/cy.toml`. **Proof**: a test that both sites' labels are equal; `submitVatBehaviour-simulator`. **Follows**: EDG5. **Model**: Sonnet. **Size**: ~8 files.
- [ ] **NMK25. From Bundles straight to the form.** After a bundle is added, the Bundles page shows only "Added" (`web/public/bundles.page.js:220-257`, `:529`, `:1705`), and the VAT form's link to it carries no way back (`submitVat.page.js:904`). A person who comes from a pass link has a "Continue" (`pass.page.js:291`). Do: (1) carry the form's address to Bundles, as the pass page does with `next`, through the sign-in and the Stripe checkout; accept only a path of this site; (2) after the bundle is added, show one button that names the form ("Continue to Submit VAT return"); (3) show the help for a person who has only the quarter's totals, open, beside the VAT bundles, in the words of the four rows of the quick entry. **Proof**: a browser test from the form to a day pass and back with the period kept, and one that a `next` to another site is refused; `bundleBehaviour-simulator`. **Model**: Sonnet. **Size**: ~7 files.
- [ ] **NMK26. A check page before an Income Tax filing.** "File quarterly update" sends the figures from the form itself (`web/public/hmrc/itsa/selfEmploymentPeriod.html:212`, `ukPropertyPeriod.html:164`). Before the send, show the filled figures, the record that each came from, the period and the declaration, with "File" and a way back that keeps the figures. Use the page pattern that the Companies House forms have (`web/public/css/check-your-answers.css`). It is on the period, amend and annual pages. The drawings are `walkthroughs/itsa-*.html`. **Proof**: the Income Tax simulator suites; a browser test that the way back keeps every figure; `visual-review`. **Follows**: NMK11, which fills the figures from records and names the source. **Model**: Sonnet. **Size**: ~10 files.
- [ ] **NMK27. The save status at every step.** The quick entry shows no save status until its last screen (measured at 1440, 390 and 320). There the line is teal and bold for "Not saved in this browser yet." as for "Saved in this browser on …", under a heading that always says "Saved in this browser" (`summary-entry.js:551`, `:837-841`; `diya-gl.css`, `.summary-saved-status`). Do: (1) show the status on each screen of the quick entry and in the header that DGU13 builds, as a `role="status"` line; (2) an example book says "Saved in this browser" and then "Not saved in this browser yet": say one thing, that an example is not saved; give "Not saved" the caution colour (`--caution-text`) and a warning icon; (3) let the heading say "Saved" only when the save worked; when it did not, put "Download your DIYA-GL book" first. **Proof**: a browser test with IndexedDB refused; axe-core; `visual-review` in both schemes. **Follows**: DGU13. **Model**: Sonnet. **Size**: ~4 files.
- [ ] **NMK28. Footer targets and the sticky bar.** Measured on prod at 1440, 390 and 320: the footer links are 15 pixels high, under the 24 of WCAG 2.5.8; and the page has no `scroll-padding-top` under its sticky top bar, so a focused control can sit behind it (WCAG 2.4.11). Do: a footer list with targets of 24 pixels or more, and `scroll-padding-top` of the bar's height. The links' contrast is 6:1 since raven (EDG2). **Paths**: `diya-gl.css:195-206`, `:2781-2792`; the five pages. **Proof**: a browser test that measures the two. **Follows**: EDG5. **Model**: Sonnet. **Size**: ~4 files.
- [ ] **NMK29. Small faults that raven's look reviews found.** Each was there before raven. Submit: (1) at 320 wide the current nav link breaks as "Spreadsheet/s"; (2) at 1440 the account name is cut to "sam..." when the tokens show; (3) the prior-year note of `fileSmallCompanyAccounts` names "Deferred tax" twice; (4) footnote 22 of `rates.html` quotes a GOV.UK table as one run of words. The DIYA-GL pages: (5) and (6) are DGU17's and NMK27's; (7) the heading of the notice for a missing book shows a focus ring when the page opens; (8) the account's list shows the raw product code "ltd"; (9) a `#filing=` link loses the filing when the person is signed out under `/accounting/`. Submit again: (10) `mcp.html` is 601 px wide on a 390 px phone, because the ChatGPT plugin link does not wrap, and `videos-account`, `videos-ch` and `videos-accounting` are 1 to 9 px too wide; (11) `npm run marketing:build -- brand` stops part-way, because `section.home-strip` in `web/marketing/marketing.toml` is no longer on diya-gl.co.uk, so the `submit-ltd` pictures still show the old menu. **Repository**: submit, spreadsheets. **Model**: Sonnet. **Paths**: submit `web/public/css/navigation.css` (1), `web/public/css/header.css` (2), `web/public/lib/prior-year-fill.js` (3), `scripts/build-rates-page.mjs` and its source file (4), `web/public/mcp.html:134` (10), `web/marketing/marketing.toml:1134` (11); spreadsheets `public/shell.js:550-552` (7), `public/cloud.js:312` (8), `public/filing-link.js` and `public/shell.js:5657` (9). Two agents, one for each repository. The videos pages of (10) are generated: change the template. **Proof**: a browser test for each that measures or reads the fault, English and Welsh for Submit's. **Size**: ~8 files in submit, ~4 in spreadsheets.

## Decisions (operator, 2026-12-23)

1. **A filled ladder workbook does not go through the donation page** (BMN12). It downloads at once from the help page and stays out of the package download figures.
2. **A receipt's link asks each time** (NMK20), when the account and this browser both hold the DIYA-GL book and the browser's copy has unsaved changes.
3. **The course videos are published after `visual-review`, with no further yes** (BMN9): four full videos public, 23 lesson parts unlisted.
