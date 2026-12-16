<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL

Status: started 2026-12-15. Held off the board by the operator (2026-12-15): no task of this plan is on `NEXT.md`, and none returns there until the operator says so. BMN2's board text is in "Held off the board" at the end.

## Operator assertions (verbatim)

> Start a PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which will review the design of https://spreadsheets.diyaccounting.co.uk/guides/index.html and include new pages which go through the illustrated step by step for each step in the ladder (we can just do a couple of months of focused transactions and skim the other months). The manuals area should have multiple navigation options (detailed twisties to expand), topical pages (per product) to click. Also where are the AAT like courses? (operator, 2026-12-15)

> board a task to link to these and the guides from the spreadsheets home page (operator, 2026-12-15, on the unlinked course pages)

> add scope to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md to have videos for the AAT courses with the pages ebedding videos of part of it and the full length being in 1 video per course page on youtube. (operator, 2026-12-15)

## Today

The help page (`web/spreadsheets.diyaccounting.co.uk/public/guides/index.html` in the spreadsheets repository, built by `app/lib/help-page.js`, 44 KB) is one long page in this order: search the knowledge base; the cheese shop ladder (a table of L1 to L8, each with a workbook download and a DIYA-GL book that opens on diya-gl.co.uk); the videos; then one block per product (Basic Sole Trader with its Getting Started sections, Self Employed, Company, Taxi Driver, Payslip), each with its videos and a flat list of the manual's sections. The page has no `<details>` element: every list is open at once. Its links go to the product manuals (`guides/se.html` 67 links, `ltd.html` 55, `taxi.html` 54, `bst.html` 52, `bst-getting-started.html` 30, `payslip.html` 22), the downloads and the knowledge base.

The ladder table gives each step's files and nothing about what the step teaches or how to work through it.

The AAT-style courses are published and unlinked. MAN23 (fennel) put one page per AAT bookkeeping unit under `public/courses/`, live on the site, and the course sidecar `courses/bookkeeping.index.json` that Submit's help index reads (MAN24). No page on the spreadsheets site links to them, and they are not in the sitemap:

- https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html Introduction to Bookkeeping (H/618/3583), AAT Level 2
- https://spreadsheets.diyaccounting.co.uk/courses/k-618-3584.html Principles of Bookkeeping Controls (K/618/3584), AAT Level 2
- https://spreadsheets.diyaccounting.co.uk/courses/r-618-3580.html Financial Accounting: Preparing Financial Statements (R/618/3580), AAT Level 3
- https://spreadsheets.diyaccounting.co.uk/courses/y-618-3581.html Tax Processes for Businesses (Y/618/3581), AAT Level 3

The course design is item 6 of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_MANUALS_AND_TUTOR.md` (23 lessons, one per learning outcome, from AAT Level 2 to AATQB).

## Design

### 1. The manuals area: navigation

1. **A contents tree of twisties** on the help page: product, then the manual's chapters, then its sections, each a `<details>` that opens to the next level, with a deep link at every level. The same tree appears, collapsed, at the side of each product manual page.
2. **Topical pages per product**: one landing page per product (`guides/bst/`, `guides/se/`, `guides/ltd/`, `guides/taxi/`, `guides/payslip/`) with the jobs a user comes for ("record a sale", "do the VAT return", "close the year", "run the payroll"), each linking to its manual section, its ladder walkthrough step and its video. The help page links to the five landing pages as cards.
3. **Three ways in**: by product (the landing pages), by task (a task index across the products: "VAT return", "year end", "fixed assets", "director's loan", with every product's section for that task), and by search (the knowledge base search, kept at the top).
4. **The courses**: a "Courses" section on the help page with the four AAT units, a course index page (`courses/index.html`) that lists the units and their lessons, links from each product landing page to the lessons that use that product, and the course pages in the sitemap.
5. **The ladder**: the table stays, with a column naming what each step adds, and each step's name links to its walkthrough (item 2).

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

### 4. Review of today's design

Before the build, the `visual-review` and `ui-ux-pro-max` skills judge the help page at 1440 and 390 wide, and the findings join this plan.

## Tasks

| Task | Repository | What | Follows |
|---|---|---|---|
| BMN1 | spreadsheets | The review of today's help page (item 4): screenshots at 1440 and 390, the two skills' findings written here | — |
| BMN2 | spreadsheets | Link the courses and the guides from the home page; a Courses section on the help page, `courses/index.html`, the sitemap and `llms.txt` (item 1.4; the product landing page links come with BMN4) | — |
| BMN3 | spreadsheets | The contents tree of twisties on the help page and beside each manual (item 1.1) | BMN1 |
| BMN4 | spreadsheets | The five product landing pages and the task index (items 1.2, 1.3) | BMN3 |
| BMN5 | submit, spreadsheets | The ladder walkthrough screenshots: one capture run per step on the simulator, two focus months each | LDF1 |
| BMN6 | spreadsheets | The eight walkthrough pages from BMN5's screenshots and the ladder workbooks' figures (item 2), and the ladder table's new column and links (item 1.5) | BMN5 |
| BMN7 | submit | The help index reads the walkthrough pages, so `find_help` answers from them | BMN6 |
| BMN8 | submit | Course video scene scripts: one per AAT unit, a chapter per lesson, on the ladder workbooks in Collabora Online; recorded on the simulator and reviewed | BMN2 |
| BMN9 | submit | Publish the four full course videos (playlist "Bookkeeping course") and the per-lesson parts, after the operator's yes; ids into `courses/bookkeeping.index.json` | BMN8 |
| BMN10 | spreadsheets | Course pages embed each lesson's part video and link the full video; the help page and the course index link the full videos | BMN9 |

Each page task's proof: the browser tests for its links and twisties; `visual-review` of its screenshots passes; every link resolves on ci.

## Ladder and manual tidy (moved from the board, 2026-12-15)

The operator, 2026-12-15: "move 2 and 3 into their plans" (group 3). LDF1's ladder fixture faults would show on the ladder walkthrough pages (item 2), so they are fixed before BMN5's screenshots; LKS1's link colour joins the navigation work (BMN3). Each keeps its board text.

- [ ] **LDF1. What remains of the ladder fixture faults.** The faults the manual videos showed are fixed in diya-gl 1.2.119 (spreadsheets PR #251). Left, none blocking a video: (1) L8 R36's "T" (purpose-built taxi) on a used panel van: clearing it moves L8 to the mileage method and drops the 11,400 allowance, so the Taxi workbook's choice logic needs a look first; (2) the Company template's CorporationTax I31 note about marginal relief is saved always shown, so it covers the sheet in a video; (3) workbook text: "RECLIAMED" on VATQtr1 box 5, "HM Customs & Excise" and cheque instructions on Vat.xlsx, "CT600 (Short) (2008) Version 2", SE Short's ceased-before date formula, the Company Sales sheet heading "Enter Expense Code Letter" over income codes; (4) Basic Sole Trader "Your name" (C5) holds the business name because a DIYA-GL book has no owner-name field; (5) `examples/ltd-latest/Financialaccounts.xlsx` and `Fixedassets.xlsx` do not open in Excel for Mac (they did not in 1.2.118 either; a test fixture, not released); (6) `app/lib/xlsx-exporter.js` ENTITY_CELLS.se reads organizationIdentifier from C5 while the SE writer puts the business name in C12. (7) From the company and basic sole trader manual video review (`target/manual-videos/REVIEW-2.md`): the Company ladder book shows CCS-112 unpaid for 259 days against TODAY(), a red "-0.00", and "#" in the HP cells; the Basic Sole Trader book's description and UTR cells are cut off, its stock count holds `=D5`, and VitalTax's motor cost sits under Financial charges. **Source**: the manual and VXL frame reviews and fusion's ldf1 reports, 2026-12-15. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: spreadsheets.
- [ ] **LKS1. Manual and course links in the site teal; the Workbook Links note at 390 wide.** Found in spreadsheets B's gate (dynamo, 2026-12-15): the body links of the five manuals and the course unit pages use the browser's default blue, not the site teal of `spreadsheets.css`; on `download.html` at 390 wide the Workbook Links note's text runs in a narrow column beside its picture. Set the link colour for the manual and course bodies in `spreadsheets.css`, and stack the note's text under its picture below 600 px. Proof: screenshots of `se.html`, a course unit page and `download.html` with a company found, at 1440 and 390, judged by the `visual-review` skill. **Source**: dynamo's gate report on spreadsheets `claude/dynamo-gate-b-14b73d8` (31bfc7aeb). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: spreadsheets.

## Held off the board

The operator, 2026-12-15: "these should also be classed as held off the board: ... PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md ... and any not in-flight open tasks taken off the board." BMN2 keeps its board text.

- [ ] **BMN2. Link the courses and the guides from the spreadsheets home page.** The four AAT-style course pages are live (https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html, k-618-3584.html, r-618-3580.html, y-618-3581.html) but no page on the site links to them, and `sitemap.xml` omits them and every `guides/` page; the home page (`web/spreadsheets.diyaccounting.co.uk/public/index.html` in the spreadsheets repository) links only `knowledge-base.html`, not the guides (`guides/index.html`). Add to the home page a link to the guides and a courses section naming the four units with their AAT level; add a Courses section to the help page (`app/lib/help-page.js`); add `courses/index.html` listing the units and their lessons from `courses/bookkeeping.index.json`; add the guides pages, the course pages and the course index to the sitemap (`app/lib/sitemap-builder.js`) and to `llms.txt` (`app/lib/llms-txt.js`). Proof: browser tests that the home page and the help page link to the guides, the course index and each unit; every link resolves on ci; the sitemap lists the guides pages and the five course pages; `visual-review` of the home page and the course index at 1440 and 390 wide. **Source**: `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` BMN2; operator, 2026-12-15: "board a task to link to these and the guides from the spreadsheets home page". **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files. **Repository**: spreadsheets.
