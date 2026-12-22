<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY

Status: started 2026-12-15. Held off the board by the operator (2026-12-15): BMN11 is done (2026-12-19: spreadsheets PR #257 474ae362d and PR #258 a61c09ce, submit PR #976 c6d5e89b20; every generated VAT workbook holds account 11963155 and none holds 52055000); no other task of this plan goes there until the operator says so. BMN2's board text is in "Held off the board" at the end. The review of 2026-12-17 is in "Review"; the questions it leaves are in "Open questions for the operator".

## Operator assertions (verbatim)

> Start a PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which will review the design of https://spreadsheets.diyaccounting.co.uk/guides/index.html and include new pages which go through the illustrated step by step for each step in the ladder (we can just do a couple of months of focused transactions and skim the other months). The manuals area should have multiple navigation options (detailed twisties to expand), topical pages (per product) to click. Also where are the AAT like courses? (operator, 2026-12-15)

> board a task to link to these and the guides from the spreadsheets home page (operator, 2026-12-15, on the unlinked course pages)

> add scope to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md to have videos for the AAT courses with the pages ebedding videos of part of it and the full length being in 1 video per course page on youtube. (operator, 2026-12-15)

> Review all the manuals and guides and whats useful in the downloads and how users can navigate to manuals with the /ui-ux-pro-max plugin and /frontend-design:frontend-design and review what we already have in PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md and extend that plan with findings. (operator, 2026-12-17)

> Move EDG7's video recordings (giving it a new number) and EDG5 and EDG8 to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which should be renamed PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md. (operator, 2026-12-22)

## Today

The help page (`web/spreadsheets.diyaccounting.co.uk/public/guides/index.html` in the spreadsheets repository, built by `app/lib/help-page.js`, 44 KB) is one long page in this order: search the knowledge base; the cheese shop ladder (a table of L1 to L8, each with a workbook download and a DIYA-GL book that opens on diya-gl.co.uk); the videos; then one block per product (Basic Sole Trader with its Getting Started sections, Self Employed, Company, Taxi Driver, Payslip), each with its videos and a flat list of the manual's sections. The page has no `<details>` element: every list is open at once. Its links go to the product manuals (`guides/se.html` 67 links, `ltd.html` 55, `taxi.html` 54, `bst.html` 52, `bst-getting-started.html` 30, `payslip.html` 22), the downloads and the knowledge base.

The ladder table gives each step's files and nothing about what the step teaches or how to work through it.

The AAT-style courses are published. MAN23 (fennel) put one page per AAT bookkeeping unit under `public/courses/`, and the course sidecar `courses/bookkeeping.index.json` that Submit's help index reads (MAN24). The four pages are in the live `sitemap.xml` and `llms.txt`. The only pages that link to a course page are the other three course pages:

- https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html Introduction to Bookkeeping (H/618/3583), AAT Level 2
- https://spreadsheets.diyaccounting.co.uk/courses/k-618-3584.html Principles of Bookkeeping Controls (K/618/3584), AAT Level 2
- https://spreadsheets.diyaccounting.co.uk/courses/r-618-3580.html Financial Accounting: Preparing Financial Statements (R/618/3580), AAT Level 3
- https://spreadsheets.diyaccounting.co.uk/courses/y-618-3581.html Tax Processes for Businesses (Y/618/3581), AAT Level 3

The course design is item 6 of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_MANUALS_AND_TUTOR.md` (23 lessons, one per learning outcome, from AAT Level 2 to AATQB).

### What there is to read

Read from the live site on 2026-12-17. Every web manual works its example in the 2026-27 tax year, or the year to 31 March 2027. Every address, with its length, its links in and its sitemap state, is in `inventory.csv` in the evidence folder (below).

| Page | Product | Words | PDF pages | Linked from | In the sitemap |
|---|---|---:|---:|---|---|
| `guides/index.html` (Help) | all | 1,355 | none | the five product pages | no |
| `guides/bst.html` | Basic Sole Trader | 7,475 | 36 | Help, 2 courses | no |
| `guides/bst-getting-started.html` | Basic Sole Trader | 3,690 | 20 | Help, 2 courses | no |
| `guides/se.html` | Self Employed | 9,476 | 45 | Help, 4 courses | no |
| `guides/ltd.html` | Company | 9,122 | 38 | Help, 4 courses | no |
| `guides/taxi.html` | Taxi Driver | 7,295 | 36 | Help | no |
| `guides/payslip.html` | Payslip | 4,527 | 17 | Help, 1 course | no |
| `courses/` (4 units, 23 lessons) | by lesson | 1,165 to 2,256 | none | each other | yes |
| `articles/` (131) | by subject | | none | 107 from the article lists only, 24 from another page too | yes |

- Each manual is also a PDF and a Word file in `docs/`. The web manual links both, and so does the form on the download page. The Dividend Voucher (Word) is on that form and in the Company package only.
- The eight ladder steps have a row each in the Help table and no page of their own.
- No page is without an inbound link. The course pages form a closed group: no link from outside reaches them.
- No knowledge base article links to a manual. `guides/` pages are absent from `llms.txt` as well as from the sitemap.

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

### The routes to a manual

Clicks to the product's web manual from each place a person starts.

| Start | Clicks | Route | Dead end |
|---|---:|---|---|
| Home page | 3 | product heading, "the manual, the worked examples and the videos", manual title | "include step-by-step user guides" is plain text; nothing on the page is named Help, Guide or Manual |
| Download page, before | none | the Documentation form: two lists and a button give a PDF or Word file | no link to a web manual |
| After a free download | 4 | the page stays on `donate.html`; go back through Products | no word about the guide |
| After a donation | 4 | Share, Download Now, File with Submit; then back through Products | no word about the guide |
| Knowledge base search | 4 | back through Products | "user guide" answers 20 articles and no manual |
| Search engine, on an article | 3 or 4 | 24 of 131 articles link a product page; the others go back through Products | the manuals are not in the sitemap |
| The unzipped folder | 1 | the PDF; or copy the Help address from `README.txt` | |
| Inside a workbook | 5 | the old `http://www.` link, the gateway, the spreadsheets home page, then 3 | no workbook has a Help link |
| diya-gl.co.uk | 4 | the footer link to the spreadsheets home page, then 3 | no Help link in the bar or the footer |
| Submit | 5 | Spreadsheets, the visit link, then 3 | `guide.html`, `help.html` and `spreadsheets.html` link to no manual |

## Review (2026-12-17)

The live pages were read at 1440, 768 and 390 wide, and judged with the `ui-ux-pro-max` and `frontend-design` skills. A rule name in brackets is a rule of `ui-ux-pro-max`. Pictures are in `../private.diyaccounting.co.uk/engineering/submit/evidence/better-manual/`. The findings are in order of their effect on the reader.

| # | Finding | Task |
|---:|---|---|
| 1 | The Self Employed VAT return prints bank details that differ from HMRC's on GOV.UK | BMN11 |
| 2 | The ladder's "Workbook" links give a blank package; the manuals send the reader to a source code command for the worked example | BMN12 |
| 3 | No menu, download page or search leads to the manuals | BMN2, BMN14, BMN16 |
| 4 | The Self Employed manual files VAT only through an AI assistant; the Company manual links a page that has no place to drop a workbook | BMN13, BMN17 |
| 5 | Three manuals do not say how to start next year's workbook | BMN13 |
| 6 | 33 of the 35 pictures in the web manuals show spring 2026 workbooks, about 19 of them empty, and some contradict the text | BMN5 |
| 7 | Tables split words in two on a phone | LKS1 |
| 8 | A manual is 33 to 40 screens with one contents list at the top and no way up to Help | BMN3 |
| 9 | The package does not lead to the web manuals, the videos or the walk-through | BMN15 |
| 10 | A course lesson needs an AI assistant or the source repository | BMN2 |
| 11 | The Help page opens every section at once, and its search is a link | BMN3, BMN4, BMN16 |
| 12 | Type, spacing, link colour and picture sizes | LKS1 |

1. **The bank details.** `Vat.xlsx` in all seven Self Employed packages says on each `VATQtr` tab (A29 to A31): make cheques payable to "H M Customs and Excise", and pay "HMCE VAT: Account No: 52055000 Sort Code: 10 00 00". GOV.UK gives account 11963155, sort code 08 32 00, name "HMRC VAT" (https://www.gov.uk/pay-vat/pay-using-another-payment-method, read 2026-12-17). All 95 Company packages have the GOV.UK details. The Self Employed manual prints the wrong account in its picture (`guides/se/screenshots/vat-return.png`). On both products box 3 is labelled "VAT due on sales", the words of box 1, and box 5 reads "RECLIAMED from Customs".
2. **The worked example.** The Help page says "Each step has the workbook to download". The L3 link opens the download page for the blank Self Employed package (`ladder-l3-download-1440.png`); `examples/cheese-shop/` holds no workbook. The Company manual says "Write a step's workbooks from its DIYA-GL book with the command its README gives", and the Self Employed manual names `node app/bin/write-workbook.js`. The Taxi Driver and Payslip manuals name `examples/` folders. A reader can get the filled workbook today: open the step on diya-gl.co.uk, then Book, then "Spreadsheet package (.zip)". No page says so.
3. **The way in.** The seven menu entries name no help, on any page [`persistent-nav`, `consistent-help`]. The best moment is just after a download, when the reader has the package and no instructions; the page says nothing about the guide then (`after-free-download-1440.png`, `after-donation-1440.png`). A knowledge base search for "user guide", "opening balances" or "getting started" puts the article "Getting Started with the Company Limited Package" first (`knowledge-base-user-guide-1440.png`). That article names the PDF and links nothing [`search-accessible`]. Submit's `find_help` already holds 274 manual sections, so an AI assistant finds a manual that a person's search does not.
4. **Filing.** `se.html#se-vat-filing` gives four steps, all "With an AI assistant connected to Submit", and the address of Submit is plain text (`self-employed-manual-vat-filing-1440.png`). Submit's VAT form takes the Self Employed package zip, and the video "File a VAT return from an Excel spreadsheet, self employed" shows it. The manual mentions neither. `ltd.html#ltd-filing-vat` tells the reader to open `vat-return-from-a-spreadsheet.html` "and drop the package's folder or zip on it". That page has no drop box, and its text says "enter the figures here"; the drop box is on `/hmrc/vat/submitVat.html`. Submit's videos for the Self Employed VAT return, the Company VAT return, and the Company accounts and tax return from Excel are not on the Help page.
5. **The next year.** Basic Sole Trader has a Year End section with the cells to carry forward, and a walk-through step for it. Self Employed has no year-end section. Company says only that the unpaid invoices become next year's opening debtors and creditors, and gives no table from this year's closing balance sheet to next year's `OpenAccounts`. Taxi Driver's Year End gives dates and no cells. The Company manual does not mention that the download page can build a package with its opening balances from the accounts at Companies House ("Find company", "Generate"). Two smaller gaps:
   - Self Employed gives quarterly updates one line (`VitalTax`) and does not say who must send them. The Basic Sole Trader and Taxi Driver manuals each have a section.
   - The walk-through's step 15 carries 3,700 into `Debtors & Creditors!F3` for the unpaid March invoice. The invoice is 2,040 in step 9, in the L1 README and in L2's opening balance.
6. **The pictures.** The Payslip manual's two pictures show the worked example. The other 33 date from 30 March to 2 April 2026. About 19 are empty sheets, and the others show another example's figures. They are on the 2025-26 year, with the print date and "1 of 76" in the footer (`manual-pictures-company-self-employed.png`, `manual-pictures-other-manuals.png`). The VAT picture is headed "VAT RETURN Quarter 1 2006" and shows zeros, 30 June 2025 and a due date of 31 July. The text beside it says 30 June 2026, box 1 910 and 7 August (`company-manual-vat-picture-1440.png`). The Basic Sole Trader and Self Employed fixed asset pictures show the car blocks "costing over £12,000", which the current workbooks do not have.
7. **The tables.** Pandoc writes a `<colgroup>` with a fixed share for each column when a table row is longer than 72 characters. A long text column gets the same width as a number, and `overflow-wrap: anywhere` then splits words: "Turnove/r", "Incor/porat/es", "13,856.2/0" at 390 wide (`company-manual-table-390.png`). At 1440 the same table runs to 11 lines in one row (`company-manual-table-1440.png`) [`Table Handling`]. With `--columns=1000` pandoc writes no `<colgroup>`.
8. **The manual page.** Lengths at 1440 wide: Self Employed 40 screens, Company 33, Basic Sole Trader 33. At 390 wide: 62, 52 and 48. The contents list is at the top only. The page has no mark of the current chapter and no link back to the contents [`nav-state-active`, `adaptive-navigation`]. The link above the title is "← Download", and no manual links to Help [`breadcrumb-web`, `back-behavior`].
9. **The package.** See "What a download holds". A reader with the PDF open has no route to the video, the walk-through or a later correction of the manual.
10. **The courses.** A lesson gives its entries and says that "an assistant connected to the DIYA-GL MCP can open the book". Its "Sample book" link opens a folder of the source repository on GitHub. No lesson links the step on diya-gl.co.uk, which opens in the browser (`diya-gl.co.uk/bst.html?example=cheese-shop-l1`). The link above the title is "← Knowledge Base", a page that lists no course (`course-unit-1440.png`).
11. **The Help page.** It has 325 links, 10 of them to a "Contents" or a "Contact Information" section (`help-1440.png`, `help-390.png`). At 390 wide it is 12 screens, and the Company block starts about 7 screens down [`content-priority`, `progressive-disclosure`]. Submit's guide (`guide.html`) already groups its journeys in `<details>`: use the same pattern.
12. **The look.** Links are the browser's blue, rgb(0, 0, 238), on the home page, the product pages, Help, the manuals and the courses; the links above the titles are teal. Body lines run to about 108 characters at 1440 [`line-length-control`, 60 to 75]. Cell addresses, the text a reader copies from, are 13px beside 16px text. Headings have no space above them, and a section heading is the same size as the text [`visual-hierarchy`, `whitespace-balance`]. Pictures have no width or height and all load at once: with the pictures 2.5 seconds late, opening `ltd.html#ltd-filing-vat` scored a layout shift of 0.33 at 1440 and 0.53 at 390, against a limit of 0.1 [`image-dimension`, `lazy-load-below-fold`]. The rule `.manual .footnote-ref + .footnote-ref sup::before` puts a stray comma before a footnote number ("HMRC.,39") wherever two notes share a paragraph, 27 times in the five manuals.

What works and stays: each task gives the file, the tab, the cells, the values and a check cell with its expected figure. Rules carry sources. "What the messages mean" (Taxi Driver) and the Getting Started walk-through (Basic Sole Trader) answer the reader at the moment of need. Each is in one manual only.

### Does each manual answer at the moment of need

| Moment | Basic Sole Trader | Self Employed | Taxi Driver | Company |
|---|---|---|---|---|
| First set-up | yes, with a walk-through | yes | yes | yes; misses the Companies House start |
| A month's entries | yes, with a month-end list | yes; no month-end list | yes; no month-end list | yes; no month-end list |
| VAT return | not registered | figures yes, filing by assistant only | not registered | yes; the link has no drop box |
| Year end | yes | no section | dates and limits only | yes |
| Filing the tax return | yes | copies figures; no steps or date | yes | yes |
| Next year's workbook | yes; one wrong figure | no | no | unpaid invoices only |

## Design

### 1. The manuals area: navigation

1. **A contents tree of twisties** on the help page: product, then the manual's chapters, then its sections, each a `<details>` that opens to the next level, with a deep link at every level. The same tree appears, collapsed, at the side of each product manual page.
2. **Topical pages per product**: one landing page per product (`guides/bst/`, `guides/se/`, `guides/ltd/`, `guides/taxi/`, `guides/payslip/`) with the jobs a user comes for ("record a sale", "do the VAT return", "close the year", "run the payroll"), each linking to its manual section, its ladder walkthrough step and its video. The help page links to the five landing pages as cards.
3. **Three ways in**: by product (the landing pages), by task (a task index across the products: "VAT return", "year end", "fixed assets", "director's loan", with every product's section for that task), and by search: a search field at the top of the help page that looks in the manual sections, the courses and the articles together (BMN16).
4. **The courses**: a "Courses" section on the help page with the four AAT units, a course index page (`courses/index.html`) that lists the units and their lessons, links from each product landing page to the lessons that use that product, and a "← Help" link above each course title. Each lesson's "Sample book" opens the step on diya-gl.co.uk.
5. **The ladder**: the table stays, with a column naming what each step adds, and each step's name links to its walkthrough (item 2). Its "Workbook" link downloads the step's filled workbook (BMN12).
6. **The order of the help page**: the search field; the jobs ("Record a sale", "Do the VAT return", "Close the year", "Start next year's workbook"); the five product cards; the courses; the ladder; the videos; then the contents tree. The reader who arrives with a problem meets the jobs first.
7. **One help entry everywhere**: "Help" in the menu of every page of the spreadsheets site, in the same place, with the current page marked; a "Help" link in the bar of diya-gl.co.uk that opens the manual of the product on screen; a link from Submit's Spreadsheets page, guide and help page.
8. **The guide at the download**: the download page and the page after a download name the product's manual, its first step and its video.

### 2. The ladder walkthroughs

One page per ladder step, `guides/ladder/l1.html` to `l8.html`: the Curdwell Cheese Shop from a first year as a sole trader (L1) to a company with VAT, employees and fixed assets (L7), and the delivery driver on the Taxi Driver workbook (L8).

- **Two focus months in full**: the first month of the year, entry by entry (sales, purchases, bank, and what the step adds: VAT, wages, a director's loan, an asset), and the year-end month (stock count, accruals, depreciation, the tax and the accounts). Each entry is a numbered step with a screenshot of the sheet and the cell, the value typed, and the total it changes.
- **The other months skimmed**: one table of each month's totals per sheet, with the one or two entries that differ from the routine (a bad debt, a VAT quarter, an asset sale), each linked to the manual section that covers it.
- **The result**: the step's figures (profit, VAT return boxes, accounts) and how they are filed, with a link to the matching Submit guide and video.
- **The book**: the step's workbook download and its DIYA-GL book on diya-gl.co.uk, so a reader can follow along in either.
- **Screenshots** come from the ladder workbooks rendered in Collabora Online by the capture tooling the manual videos used (Submit `scripts/collabora-sheet-host.js` and the scene scripts of MAN21), so every picture is a real sheet of the real download.

### 3. Course videos

- **One full-length video per course page** on the YouTube channel: one for each AAT unit (H/618/3583, K/618/3584, R/618/3580, Y/618/3581), four in all, each walking the unit's lessons in order on the ladder workbooks and their DIYA-GL books, with a chapter per lesson.
- **Part videos embedded on the page**: each lesson section of a course page embeds a short video of that lesson, cut from the full-length recording at its chapter marks, so the page plays one lesson at a time and links to the full video.
- **The recording**: scene scripts per unit (Submit `videos/`, as the MAN21 manual videos are made), recorded on the simulator in Collabora Online with the ladder workbooks; one script per unit gives the full video, and the per-lesson parts are its chapters exported as separate files (or one script per lesson joined for the full video, whichever the capture tooling keeps in step).
- **Publishing**: the full videos public on the channel in a "Bookkeeping course" playlist, the part videos unlisted or as YouTube clips of the full one, each course page carrying the ids in its sidecar `courses/bookkeeping.index.json`; `visual-review` of each recording's frames before upload; the operator's yes before the first upload.
- **Help**: the help page's Courses section and the course index (BMN2) link the full videos; Submit's help index (MAN24) reads the video ids from the course sidecar.

### 4. The manual page

- One page per manual, as today, because every published anchor, the PDF and Submit's help index point into it.
- From 1024 wide, the contents tree stands beside the text, stays in view, and marks the section on screen. Below 1024 it is a closed "Contents" `<details>` that stays at the top of the screen. The text column is at most 75 characters.
- Above the title: "Help › Company". Under it: the PDF, the Word file, the video and the package download on one line.
- **The cell strip.** Each task's "Where" line shows the file, the tab and the cell in the form that Excel shows them: a name box with the cell address, beside the file and tab names. It is the one distinctive element of the page, and it carries what the reader looks for while Excel is open. The rest of the page stays quiet: the site's teal, its typeface and no new decoration. Cell addresses elsewhere in the text are the size of the text.
- Each chapter ends with the next chapter's link and a link to the contents.
- Text in a manual is for a person at a workbook. The assistant's tool names move to one short section, "With an AI assistant", at the end of Filing.

## Tasks

| Task | Repository | What | Follows |
|---|---|---|---|
| BMN11 | spreadsheets | HMRC's bank details and the other text of the VAT return tabs (finding 1). First, because a reader pays HMRC from this text | — |
| BMN2 | spreadsheets | "Help" in the menu; link the courses and the guides from the home page; a Courses section on the help page, `courses/index.html`, the guides in the sitemap and `llms.txt`; a course lesson opens its step on diya-gl.co.uk (items 1.4, 1.7; the product landing page links come with BMN4) | — |
| BMN14 | spreadsheets | The guide at the download: the download page, the page after a download, and diya-gl.co.uk (items 1.7, 1.8) | BMN2 |
| BMN13 | spreadsheets | The manuals' text: file VAT from the workbook, close the year, start next year's workbook (findings 4, 5) | — |
| BMN17 | submit | The VAT page shows how to drop a workbook; Submit's pages link the manuals (findings 3, 4) | — |
| BMN12 | spreadsheets | The eight ladder steps as filled workbooks to download, and the manuals' worked example text (finding 2) | LDF1 |
| BMN15 | spreadsheets | The package leads to its manual: README, workbooks, PDF, and the walk-through in the Basic Sole Trader zip (finding 9) | BMN11, so that the packages are generated once |
| BMN16 | spreadsheets | The search covers the manuals and the courses; three articles link their manual (findings 3, 11) | BMN2 |
| BMN3 | spreadsheets | The contents tree of twisties on the help page and beside each manual, and the manual page of item 4: the breadcrumb, the sticky contents, the cell strip, the chapter links (item 1.1) | LKS1 |
| BMN4 | spreadsheets | The five product landing pages, the task index and the order of the help page (items 1.2, 1.3, 1.6) | BMN3 |
| BMN5 | submit, spreadsheets | The ladder walkthrough screenshots: one capture run per step on the simulator, two focus months each. The same runs take the 33 old pictures of the manuals again (finding 6) from the steps their text uses: L1 for Basic Sole Trader, L2 to L4 for Self Employed, L5 to L7 for Company, L8 for Taxi Driver; cropped to the cells the section names, in WebP, with width and height | LDF1 |
| BMN6 | spreadsheets | The eight walkthrough pages from BMN5's screenshots and the ladder workbooks' figures (item 2), and the ladder table's new column and links (item 1.5) | BMN5 |
| BMN7 | submit | The help index reads the walkthrough pages, so `find_help` answers from them | BMN6 |
| BMN8 | submit | Course video scene scripts: one per AAT unit, a chapter per lesson, on the ladder workbooks in Collabora Online; recorded on the simulator and reviewed | BMN2 |
| BMN9 | submit | Publish the four full course videos (playlist "Bookkeeping course") and the per-lesson parts, after the operator's yes; ids into `courses/bookkeeping.index.json` | BMN8 |
| BMN10 | spreadsheets | Course pages embed each lesson's part video and link the full video; the help page and the course index link the full videos | BMN9 |
| EDG5 | spreadsheets | Submit's styles on diya-gl.co.uk | EDG2 of `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`, which changes the same pages |
| EDG8 | spreadsheets, submit, homebrew-diya-gl | diya-gl.co.uk as the anonymous landing, and its public mentions | EDG2 and EDG4 of `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md` on prod |
| EDG9 | submit | The videos that show diya-gl.co.uk or the Accounting page, recorded again | EDG4 and EDG6 of `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md` on prod; EDG5, so that they are recorded once |

Each page task's proof: the browser tests for its links and twisties; `visual-review` of its screenshots passes; every link resolves on ci. A task that changes a manual's text also builds its PDF and Word file, keeps every published anchor, and passes the cell and reference tests (`app/test/manual.test.js`).

### Briefs from the review

- [ ] **BMN12. The ladder steps as filled workbooks.** Finding 2. Do: (1) at deploy, write each step with `app/bin/write-workbook.js` from `examples/cheese-shop/l1` to `l8`, zip it, and serve it at `/examples/cheese-shop-l1.zip` to `-l8.zip`, outside `/zips/`, so that it does not count as a package download; mark each workbook with `withSampleMarker` (`app/lib/workbook-sample-marker.js`), because the ladder's `book.toml` files carry no marker and a marked workbook files nothing live; (2) put a README in each zip with the step's story and its expected figures; (3) in `app/lib/help-page.js`, link each step's zip in place of `downloadUrl(step.info.catalogueId)`, with the label "Filled workbook", and keep the blank package link in the product block; (4) in the Self Employed, Company, Taxi Driver and Payslip manuals, replace the `examples/` paths and the `node` command with the step's download and its diya-gl.co.uk link. Question 1 settles the donation step. Proof: a browser test downloads each of the eight zips on ci and finds the step's turnover in the workbook; a test fails when a manual holds `examples/` or `node `. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~9 files. **Repository**: spreadsheets.
- [ ] **BMN13. The manuals at VAT, year end and next year.** Findings 4 and 5. Do: (1) `app/templates/se/se-guide.md`, "File the Return": first the workbook route (open https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html, drop the package zip, check the nine boxes against `VATQtr1`, tick the declaration, file), with the video `7UVVMSwuTyE`; the assistant route moves below it; (2) `app/templates/ltd/ltd-guide.md`, "VAT returns by spreadsheet drop": link the form and not `vat-return-from-a-spreadsheet.html`, with the video `JP2YiRIN0p4`; link the video `SfDGXi-mZx4` from "Accounts to Companies House"; (3) a section "The Year End" in the Self Employed manual (stock count, unpaid invoices, fixed assets, the tax return's boxes and dates); (4) a section "Start Next Year's Workbook" in the Self Employed, Company and Taxi Driver manuals: one table from this year's cell to next year's cell, worked on the ladder (L2 to L3, L5 to L6), with the check cell that must read 0; (5) a month-end list in the three manuals that have none, on the model of `bst-month-end`; (6) "Making Tax Digital for Income Tax" in the Self Employed manual: who must send quarterly updates, from which year, and what `VitalTax` gives, with sources; (7) in the Company manual's "Opening balance sheet", the download page's "Find company" and "Generate"; (8) in `bst-getting-started.md` step 15, 2040 in place of 3700; (9) the three Excel filing videos in `guides/help-videos.json`. Add each new anchor to the manual's `*.anchors.toml` and each new rule to the reference registry. Proof: a test sets each opening balance in step 15 and in the new tables against the ladder's closing figures; the manual tests pass; Submit's help index answers "start next year" and "file VAT from a spreadsheet" with the new sections. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Opus, because the carry-forward tables are accounting work. **Size**: ~10 files. **Repository**: spreadsheets.
- [ ] **BMN14. The guide at the download.** Finding 3. Do: (1) in `public/download.html`, under the download button, one line for the selected product: "Read the Self Employed guide · Watch the video", from a map beside `SUBMIT_STEPS_BY_PRODUCT` (`lib/download-submit-step.js`); (2) in the Documentation form, add "Web page" to the formats and make it the first choice (`docs/manifest.json`, `lib/docs-download.js`); (3) on the donate page (`web/spreadsheets.diyaccounting.co.uk/donate.template.html` and `public/lib/donate-page.js`, built by `scripts/build-donate-page.mjs`), when "Download without donating" is chosen, show the same block that a donor sees on return: what is in the zip, the workbook to open first, the guide's first step, the video and the Submit step; (4) show that block to the donor too, above the share buttons, and keep the form on the product that the donor downloaded (it goes back to Basic Sole Trader today, `after-donation-1440.png`); (5) on diya-gl.co.uk, a "Help" link in the bar and the footer of `bst.html`, `se.html`, `ltd.html`, `taxi.html` and `index.html`, to the manual of the product on screen. DLB2 changed the same download and donate files (spreadsheets `8def75b95`): start from `main`. Item (5) changes the bar of the same five pages as DGU13 of `PLAN_PRODUCT_DIYA_GL_USABILITY.md`: one agent does both, or the second lands on the first. Proof: browser tests for the free and the donor route, for each product; `visual-review` at 1440 and 390. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~11 files. **Repository**: spreadsheets.
- [ ] **BMN15. The package leads to its manual.** Finding 9. Do: (1) `buildReadmeText` (`app/lib/package-builder.js` line 148): start with the workbook to open first, the guide's file name and the product's web manual and video; the licence follows; (2) put `Basic Sole Trader - Getting Started.pdf` in the Basic Sole Trader package, and link it from the guide's introduction; (3) print the web manual's address and the manual video's address on the first page of each guide PDF (`app/lib/guide.js`, which LKS1 changes too: land one on the other); (4) a "Help" hyperlink to the product's web manual on the Home sheet of the Basic Sole Trader and Taxi Driver workbooks, on `Business Details` of Self Employed and on `OpenAccounts` of Company; replace the `http://www.diyaccounting.co.uk/` links of `Payslips.xlsx` and the Company `Financialaccounts.xlsx` with the manuals' addresses; (5) generate every package once, with BMN11 when both are ready; AIP1 to AIP8 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` change `app/lib` and start the same package generators, so a branch that carries them generates the packages once for all. Proof: `package-builder` tests for the README of each product; a test opens each workbook's XML and finds the Help link; the links resolve. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files and the generated packages. **Repository**: spreadsheets.
- [ ] **BMN16. One search for manuals, courses and articles.** Findings 3 and 11. Do: (1) build one search index from the knowledge base list (`web/spreadsheets.diyaccounting.co.uk/public/knowledge-base.toml`, which `app/bin/build-knowledge-base.js` writes from `app/data/knowledge-base-search.toml`; build the index in that step), the `guides/*.index.json` sidecars and `courses/bookkeeping.index.json`; leave out the "Contents" and "Contact Information" sections; (2) `lib/kb-search.js` searches it, and a result says what it is (guide, course or article) and for which product; a manual section named by the words ranks above an article; (3) put the search field on the help page in place of the link, with three suggested searches; (4) rewrite `month-end-year-end` (it says the package "is sold" and links the old Companies House site) and `basic-sole-trader-last-year-figures-brought-forward`, and link the manual sections from both and from `getting-started-with-company-limited-package`; (5) give every article whose subject a manual covers a "In the guide" link to the section, from a map in `app/lib/knowledge-base.js`. Proof: browser tests that "user guide", "opening balances", "next year", "closing stock" and "VAT return" each show a manual section in the first three results; the articles pass the citation check. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: spreadsheets.
- [ ] **BMN17. Submit's pages and the manuals point at each other.** Findings 3 and 4. Do: (1) the VAT entry of `scripts/filing-pages.toml`: the first step is to drop a DIY Accounting package on the form and check the nine boxes, with the pictures of `web/public/videos/vat-from-excel-self-employed/` and `vat-from-excel-company/`; to type the figures is the second route, for any other spreadsheet; (2) a journey for each of the two in the guide (`web/public/guide.page.js` and `web/public/lib/guide-journeys.js`); (3) in `web/public/spreadsheets.html`, a "Read the guide" link beside each product's download link; in `web/public/faqs.toml`, a question "How do I use the spreadsheet?" that links the Help page, and the manual's VAT section in the answer to "My figures don't match my spreadsheet"; then `npm run build:static-content`, which writes `guide.html` and `help.html` from those sources; (4) the Welsh pages through `scripts/build-welsh-pages.mjs`. Use the DIY Accounting wording rules in `CLAUDE.md`. Proof: browser tests for the new links; `visual-review` of the VAT page and the Spreadsheets page at 1440 and 390; every link resolves on ci. **Source**: the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files and the Welsh pages. **Repository**: submit.

## Ladder and manual tidy (moved from the board, 2026-12-15)

The operator, 2026-12-15: "move 2 and 3 into their plans" (group 3). LDF1's ladder fixture faults would show on the ladder walkthrough pages (item 2), so they are fixed before BMN5's screenshots; LKS1 now covers the look of the manual pages and comes before the navigation work (BMN3). LDF1 keeps its board text.

- [ ] **LDF1. What remains of the ladder fixture faults.** The faults the manual videos showed are fixed in diya-gl 1.2.119 (spreadsheets PR #251). Left, none blocking a video: (1) L8 R36's "T" (purpose-built taxi) on a used panel van: clearing it moves L8 to the mileage method and drops the 11,400 allowance, so the Taxi workbook's choice logic needs a look first; (2) the Company template's CorporationTax I31 note about marginal relief is saved always shown, so it covers the sheet in a video; (3) workbook text (the VAT return tabs are BMN11): "CT600 (Short) (2008) Version 2", SE Short's ceased-before date formula, the Company Sales sheet heading "Enter Expense Code Letter" over income codes; (4) Basic Sole Trader "Your name" (C5) holds the business name because a DIYA-GL book has no owner-name field; (5) `examples/ltd-latest/Financialaccounts.xlsx` and `Fixedassets.xlsx` do not open in Excel for Mac (they did not in 1.2.118 either; a test fixture, not released); (6) `app/lib/xlsx-exporter.js` ENTITY_CELLS.se reads organizationIdentifier from C5 while the SE writer puts the business name in C12. (7) From the company and basic sole trader manual video review: the Company ladder book shows CCS-112 unpaid for 259 days against TODAY(), a red "-0.00", and "#" in the HP cells; the Basic Sole Trader book's description and UTR cells are cut off, its stock count holds `=D5`, and VitalTax's motor cost sits under Financial charges. **Source**: the manual and VXL frame reviews and fusion's ldf1 reports, 2026-12-15. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: spreadsheets.
- [x] **LKS1. The look of the manual, course and help pages.** Findings 7 and 12; the link colour was found in spreadsheets B's gate (dynamo, 2026-12-15). Do: (1) set the link colour once for the whole site in `spreadsheets.css` to `--color-brand-primary-dark` (the browser's blue shows on the home page, the product pages, Help, the manuals, the courses and the knowledge base page; DLB2 set the download page's links to the brand colour, spreadsheets `8def75b95`); (2) tables: pass `--columns=1000` to pandoc in `generateHtmlFragment` (`app/lib/guide.js`), so that no `<colgroup>` fixes the columns; in `.manual th, .manual td` use `overflow-wrap: break-word`, keep a number on one line, and let a wide table scroll inside its own box on a narrow screen; give the PDF tables the same columns; (3) a text column of at most 75 characters; (4) code at 0.95em of the text; (5) space above each heading, and a section heading larger than the text; (6) width, height and `loading="lazy"` on each manual picture; (7) replace the rule `.footnote-ref + .footnote-ref sup::before` with a comma that the build writes only between two notes that touch. Proof: a browser test that no table cell of the five manuals splits a word at 390, that "HMRC.,39" is gone, and that a late picture moves the page by less than 0.1; screenshots of `se.html`, `ltd.html` and a course unit page at 1440, 768 and 390, judged by the `visual-review` skill. **Source**: dynamo's gate report on spreadsheets `claude/dynamo-gate-b-14b73d8` (31bfc7aeb); the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files and the built manuals. **Repository**: spreadsheets. **Wave set**: kestrel W1 manual. Done 2026-12-19: on spreadsheets main by PR #257 (474ae362d); proof: a crawl of the live site on 2026-12-19 reached 167 pages, 0 broken links.

## diya-gl.co.uk beside the Accounting area (moved from `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`, 2026-12-22)

The direction, the decisions and the facts for these tasks are in `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`.

- [ ] **EDG5. Submit's styles on diya-gl.co.uk.** D1 of the table below (operator, 2026-12-21). **Repository**: spreadsheets. **Model**: Sonnet.
- [ ] **EDG8. diya-gl.co.uk as the anonymous landing, and its public mentions.** Remove its sign-in, account and Drive saves and its list; the library references to GitHub Pages; the functional mentions to Submit deep links, keeping the anonymous open-from-figures links on diya-gl.co.uk; the MCP links and the AFJ journey checked against this. **Repository**: spreadsheets, submit, homebrew-diya-gl. **Model**: Sonnet.
- [ ] **EDG9. The videos for the Accounting area.** Record again each video whose scene script names diya-gl.co.uk: `accounting-diya-gl-profit`, `short-diya-gl-books`, `short-submit-return`, `submit-return`, `vat-from-books` and `vat-hmrc-assist` (`videos/*.json`), then their frames, `visual-review`, the upload and the ids in `publish.json`. **Repository**: submit. **Model**: Sonnet.

### Submit's styles on diya-gl.co.uk too

| Option | How | For | Against |
|---|---|---|---|
| D1 (recommended) | spreadsheets' build copies Submit's `submit.css` and its tokens from a pinned Submit release, as the marketing site copies each site's tokens | One source; diya-gl.co.uk does not break when Submit changes | A release step keeps them in step |
| D2 | diya-gl.co.uk links `https://submit.diyaccounting.co.uk/submit.css` live | Always in step | A Submit change can break diya-gl.co.uk with no diya-gl test run |
| D3 | A shared style package used by both | Clean ownership | A new package to publish and version |

### Public mentions to check (listed in full by EDG8)

The `@diy-accounting-uk/diya-gl` package README and its npm page, `spec.html` and the file format pages, the Homebrew formula's homepage (`homebrew-diya-gl`), the MCP plugin and its public copy (`diya-submit-plugin`), the connector listings (the Claude directory, the ChatGPT app), `videos/publish.json` descriptions, Submit's pages (fact 7 of that plan), the spreadsheets site, the marketing site, sitemaps and Search Console, and the private drafts that will be posted.

## Held off the board

The operator, 2026-12-15: "these should also be classed as held off the board: ... PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md ... and any not in-flight open tasks taken off the board." BMN2 keeps its board text.

- [x] **BMN2. Link the courses and the guides from the spreadsheets home page.** The four AAT-style course pages are live (https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html, k-618-3584.html, r-618-3580.html, y-618-3581.html) and in the sitemap, but the only pages that link to them are each other. Every `guides/` page is missing from `sitemap.xml` and `llms.txt`. The home page (`web/spreadsheets.diyaccounting.co.uk/public/index.html` in the spreadsheets repository) links only `knowledge-base.html`, not the guides (`guides/index.html`). Do: (1) put "Help" in the menu of every page, to `guides/index.html`, marked as current on the help, manual and course pages (the static pages, `app/lib/help-page.js`, `manual.js`, `course-pages.js`, `product-pages.js` and the article template), as an eighth entry of the menu (operator, 2026-12-19; every other entry stays); (2) on the home page, make "step-by-step user guides" a link to the guides, add "Guide" beside "Download" on each product card, and add a courses section naming the four units with their AAT level; (3) add a Courses section to the help page (`app/lib/help-page.js`); (4) add `courses/index.html` listing the units and their lessons from `courses/bookkeeping.index.json`; (5) on each course page (`app/lib/course-pages.js`), "← Help" above the title, and a "Sample book" link that opens the step on diya-gl.co.uk in place of the source folder on GitHub; (6) add the guides pages and the course index to the sitemap (`app/lib/sitemap-builder.js`) and to `llms.txt` (`app/lib/llms-txt.js`), which both hold the course unit pages already. Proof: browser tests that the menu of each page type reaches Help, and that the home page and the help page link to the guides, the course index and each unit; every link resolves on ci; the sitemap lists the guides pages and the five course pages; `visual-review` of the home page and the course index at 1440 and 390 wide. **Source**: `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` BMN2; operator, 2026-12-15: "board a task to link to these and the guides from the spreadsheets home page"; the review of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~14 files. **Repository**: spreadsheets. **Wave set**: kestrel W2 nav. Done 2026-12-19: on spreadsheets main by PR #257 (474ae362d); proof: a crawl of the live site on 2026-12-19 reached 167 pages, 0 broken links.

## Open questions for the operator

1. **Does a filled ladder workbook go through the donation page?** Recommendation: no. It is a teaching example, so it downloads at once from the help page and stays out of the package download figures.
