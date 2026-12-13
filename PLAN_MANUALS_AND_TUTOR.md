<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: product manuals, worked examples and an AI tutor

Status: design written (MAN6, 2026-12-13) from the five manual reviews in `../private.diyaccounting.co.uk/engineering/spreadsheets/manuals/` (MAN1 to MAN5). Reviewed by `plan-review-loop` on 2026-12-13, three rounds; round 3 still changed MAN12, the new MAN26, the L3 step and MAN25, and no later round checked those changes. Build tasks MAN7 to MAN26 below. Repositories: `../spreadsheets.diyaccounting.co.uk` (the workbooks, the manuals, the worked examples, the courses), submit (the MCP help index, the plugin skills, the videos).

## Operator assertions (verbatim)

> Please add a task to the board for each spreadsheets product to review the manuals highlight errors, stale content, uncited content, and generakl weaknesses and propose improvements and a way we can have something distributed with the package, on the web as a download, and on the web as web pages, and supported by videos, and another task ton gether all that from each products review and then propose the next steps to have useful manuals for humans, that can also be followed by an ai assistant and there should be worked examples (BST has a cheese shop, I'm thinking that expands through SE, SE+VAT, SE+Employees, LTD, LTD+VAT, LTD+VAT+Employees and directors+Plant machinery and vehicles + seperate "Taxi" package for a driver of the cheese shop delivery vehicle.) I want to be able to point customers at self help, and add a skill to our mcps and tools etc... with at least an index to this content so an ai assistantr can add the plugin and immediately capable of being a tutor supported by documents, images, videos, web citations, and deep links to diy spreadsheets and submit filings as well as navigating excel locally if permitted. there should also be courses that follow a bookkeepers path such as AAT to AATQB so someone could install the plugin and have the ability to lean bookkeeping and see this in a real product and complete parts themselves or ask for machine guidance or to complete an example in the local sheets, and links into submit. This desgn task will be deep and lead a new PLAN_*.md doc.

(operator, 2026-12-11)

## Goals

1. Each spreadsheets product's manuals reviewed: errors, stale content, uncited content and general weaknesses found, with improvements proposed.
2. One way to have each manual distributed with the package, on the web as a download and on the web as web pages, supported by videos.
3. Manuals useful to a person that an AI assistant can also follow.
4. Worked examples: the Basic Sole Trader cheese shop, then Self Employed, Self Employed with VAT, Self Employed with employees, a limited company, with VAT, with VAT, employees, directors, plant, machinery and vehicles, and a separate Taxi Driver package for the driver of the cheese shop's delivery vehicle.
5. Self help that support can point a customer at.
6. A skill in the MCP server and the plugins, with at least an index to this content, so an assistant that adds the plugin can tutor at once with documents, images, videos, web citations, deep links into the spreadsheets and Submit's filings, and Excel on the person's computer when they allow it.
7. Courses that follow a bookkeeper's path (AAT to AATQB): the learner sees each step in a real product, does parts themselves, asks for guidance, or asks the assistant to complete an example in the local workbook, with links into Submit.
8. The design written into this plan, with its build tasks.

## Where it stands

Paths are in `../spreadsheets.diyaccounting.co.uk` unless they say submit or private.

- The reviews: `REVIEW_BASIC_SOLE_TRADER.md` (31 findings, ids E, S, U, W), `REVIEW_SELF_EMPLOYED.md` (28; E, S, U, W), `REVIEW_COMPANY.md` (41; C1 to C41), `REVIEW_TAXI_DRIVER.md` (49; T1 to T49), `REVIEW_PAYSLIP.md` (32; P1 to P32), all in private at `engineering/spreadsheets/manuals/`. A finding id below names the review it comes from: BST-E5 is finding E5 of the Basic Sole Trader review, SE-E3 of the Self Employed review.
- Each package guide is one markdown file, `app/templates/<product>/<product>-guide.md` (bst, se, ltd, taxi), built into the package PDF by `app/lib/guide.js` (pandoc and weasyprint). One PDF serves every package of a product (Company: 94 packages; Taxi: seven). The payslip guide is two identical copies, `app/templates/ltd/payslip-guide.md` and `app/templates/se/payslip-guide.md`.
- Every file in `web/spreadsheets.diyaccounting.co.uk/public/docs/` is a hand-made Word file or its PDF export, 2011 to 2023 text, listed by hand in `public/lib/docs-download.js`. None says the same as the package guide. Sixteen files: the user guides of the five products, "Basic Sole Trader - Getting Started" (two PDFs), "CT600 User Guide" (describes a removed workbook), "Double Entry Accounts Guide" (an old Company guide with a personal address), "Dividend Voucher" (a dividend tax credit line abolished in 2016).
- The cheese shop exists only as the 2020-21 "Getting Started" walk-through. No example under `examples/` holds it. The Drive mirror holds older teaching material: `../drive/DIY Accounting Limited/support/old guides/Basic Sole Trader/BasicSoleTrader-Excel2010 with exercises.docx`, `Working Examples.docx`, `support/guides/BST 2011 walk through/` and `old guides/Self Employed/Self Employed Tutorial-Excel2010.docx` (read only).
- Example books under `examples/`: `precision-code-ltd` (bst, advanced, full), `brickwork-pro` (se and ltd, VAT and not), `brickwork-pro-payroll`, `brickwork-pro-accruals`, `basic-taxi-driver`, `kestrel-executive-cars`, `sp-sixty-driving`, `autumn-start-cabs`, and the `*-latest` workbooks. `app/bin/extract-scenarios.js` derives the reconciliation fixtures from the master books; `app/bin/write-workbook.js` writes a package's workbooks from a book; `app/bin/reconcile.js --book` checks them against the JavaScript engine.
- The rule registry: `web/spreadsheets.diyaccounting.co.uk/public/data/references-core.toml` and `ref-additions/*.toml`, built into `public/references.toml` by `app/bin/build-references.js` (REF ids, source extracts, access dates). Tax data per year: `app/data/se-YYYY-YYYY.toml`, `app/data/ltd-YYYY.toml`.
- The diya-gl MCP server (`app/lib/mcp/diya-gl-tools.js`, run by the person from npm) has `extract_book` (a workbook to a book), `edit_lines` and `save_workbook` (a book to the workbook), with `report`, `checks`, `ledger` and `trial_balance`.
- Tutorials are designed in `PLAN_DIYA_LEDGER_PRODUCT.md` (submit), reviewed and accepted: GLP7 `sampleBook(scenario, asOf)` with the `diya-gl:sample` marker (on `NEXT.md`); GLP8 tutorial definitions as data and `checkStep(book, tutorial, step)`; SUB6 the MCP tools `start_tutorial`, `tutorial_step`, `check_tutorial_step`, and the refusal of a live filing from a sample book.
- Submit: `find_help` reads `mcp/lib/help-index.json` (195 entries: the Submit guide, the diya-gl knowledge base fetched from `https://spreadsheets.diyaccounting.co.uk/knowledge-base.toml`, the book format), built by `scripts/build-mcp-help-index.mjs`. Plugin skills: `plugins/diya-submit/skills/file-a-uk-vat-return/`, the same in `plugins/diya-submit-chatgpt/`, and the Copilot agent's instructions in `plugins/diya-submit-copilot/appPackage/declarativeAgent.json`. The `prepare_*` tools answer filing links. `open_book_link` opens a saved book on diya-gl.co.uk. Videos: `site-video-capture`, `scripts/collabora-sheet-host.js` (records a package workbook in Collabora Online, OPS-140), `video-publish`, walkthrough frames (`npm run video:walkthrough`). The MCP chat harness runs a scripted chat against a deployed MCP (MCP-19, MCP-30).
- Submit files the Company Tax Return in production (`companies-house/fileCompanyTaxReturn.html`; `AVAILABILITY` in `scripts/build-mtd-calendar.mjs`: web form, DIYA-GL book drop and MCP). The Company review says Submit does not; that is out of date, and so is the knowledge base article `what-can-diy-accounting-submit-file-for-me.md`. The VAT return takes a spreadsheet drop in production, so a manual sends the workbook to Submit instead of asking the reader to copy figures (Company review C13). Income Tax (MTD) is in sandbox.
- Private: `tools/plugin/skills/verify-snapshot/scripts/excel.sh` opens workbooks in Excel on the Mac and reports whether each opened; `excel-open.applescript` reads a cell after a recalculation. Nothing writes a cell in Excel.

## Design

### 1. One source and one build for each manual

- **Source.** One markdown file per manual: `app/templates/bst/bst-guide.md`, `se/se-guide.md`, `ltd/ltd-guide.md`, `taxi/taxi-guide.md`, and one new `app/templates/payslip/payslip-guide.md` that replaces the two payslip copies (both `meta.toml` files point at it). Each file has a front matter block: title, product, the tax data it reads, and the video ids of its sections. The Basic Sole Trader walk-through becomes a second source, `app/templates/bst/bst-getting-started.md`, written on ladder step 1.
- **Anchors.** Every heading carries a fixed id, prefixed by the product: `{#bst-sales-entry}`, `{#taxi-mileage-rule}`. An id never changes once published. The ids live in a committed list per manual. The writer of a new section adds its id to the list. A test fails when an id in the list has no heading, when a heading's id is not in the list, or when two headings share an id (BST-W2).
- **Rates.** The prose names the cell that holds a rate (`Admin!G21`) and a generated table gives the rate for every year the product's packages cover, read from `app/data/*.toml`. One PDF stays right for every package (Company review C10, Taxi review T29). The Company manual adds a generated table of year end against first month tab and `Month nn` (C11).
- **Citations.** A rule paragraph ends with a reference id from the registry (`[^REF400]`). The build prints the source title, URL and access date as a footnote. A test fails on an id that the registry lacks. New rules get registry entries in the task that writes them.
- **Cells.** A cell is written `` `Sheet!Cell` ``. A test opens the product's ladder workbook with JSZip (the `examples/*-latest` workbook until the ladder step exists) and fails when a named sheet does not exist or a named cell lies outside the sheet's used range. This catches wrong tab names and columns past the sheet's end (P6, T12).
- **Outputs, from one build (`app/bin/build-manuals.js`, which extends `app/lib/guide.js`):**
  - the package PDF, as today;
  - the web PDF and DOCX in `public/docs/`, from the same markdown;
  - one web page per manual, `public/guides/<product>.html`, with the section ids as its anchors and the site's CSS;
  - a sidecar `public/guides/<product>.index.json`: one record per section with its anchor URL, title, text, sheets and cells, reference ids and video ids;
  - a manifest of every file in `public/docs/`, by title and format, that `public/lib/docs-download.js` reads in place of its hand-written list. A hand-made file stays listed until its manual task replaces or deletes it. The build copies the Dividend Voucher into `public/docs/` from `app/templates/ltd/Dividend Voucher.docx`.
- **Removed.** Every hand-made file in `public/docs/` is replaced by built output or deleted. "CT600 User Guide" becomes a chapter of the Company manual. "Double Entry Accounts Guide" is deleted. "Basic Sole Trader - Getting Started (Excel 2010)" is deleted. "Dividend Voucher" stays as a template, fixed (C33).
- **Videos.** Submit records them. Each manual's scene list comes from its review's proposal 2. A scene script per product (`videos/manual-<product>.json` in submit) uses `scripts/collabora-sheet-host.js` on the ladder workbook, then `video-publish` uploads it and `video:walkthrough` takes its frames. The manual's front matter maps each section to its video id and YouTube URL; the web page shows the link and the PDF prints it.
- **Screenshots** come from `app/bin/build-workbook-screenshots.js` run on the ladder workbook, so they show the example's figures.

### 2. Manuals that a person and an assistant can follow

Each task section in a manual has the same shape:

1. What the job is, in one or two sentences.
2. Where: the file, the tab and the cells (`Sales.xlsx`, tab `Apr`, `A5:L5`).
3. Do: one action per step, with the value to type from the worked example.
4. Check: the cell that proves it worked and the value to expect.
5. The rule, with its reference.
6. The message the workbook shows when the entry is wrong, and what it means (T31).

The sidecar index carries the same fields as data. An assistant answers "where do I enter closing stock" with the anchor, the cells and the rule's source. Each manual ends with what the workbook does not do (send anything to HMRC, Scottish rates, payroll tax calculations), stated as today's scope.

### 3. The worked example ladder

One fictional business, the cheese shop, grows through eight steps. Each step is a DIYA-GL book (`examples/cheese-shop/<step>/book.toml`, `lines.jsonl`, `README.md` with the expected figures) and the package workbooks written from it by `app/bin/write-workbook.js`. Every step covers the same current year, so it uses current rules and the workbook a reader downloads. The sole trader steps and L8 use the tax year of the newest package (6 April 2026 to 5 April 2027 today). The Company steps use the newest Company package with a 31 March year end (31 March 2027 today), so their month tabs run `Apr` to `Mar`. From L2 to L7, a step's opening balances are the previous step's closing figures. L8 is the driver's own business and has its own opening figures. Its README says that the step is the shop at a later stage, dated into the current year. The shop's name and the names in it are fictional and checked against the Companies House register so that no live company carries them.

| Step | Product | What the year adds | Review needs it meets |
|---|---|---|---|
| L1 | Basic Sole Trader | A new shop: opening stock (`D5`), owed at start (`C3`, `F3`), weekly cheese sales, a credit sale and a credit purchase from "Big Cheese Wholesale", rent, one mileage line, a used van on the Vans and Lorries rows, closing stock, SE Short, Income Tax, payments on account | BST "What the first ladder step needs" 1 to 5 |
| L2 | Self Employed | Bank and cash, stock control, sales invoices to a café customer, a till and a computer under the Annual Investment Allowance, a self-employed delivery driver paid weekly | SE ladder row 1; SE-S5 rebuilt, not patched |
| L3 | Self Employed with VAT | Registers for VAT. Most cheese is zero-rated; wine and kitchenware are standard-rated, with the source cited. Quarterly returns and the nine boxes, typed into Submit's VAT return form. Submit's spreadsheet drop reads a Company workbook today, so the drop is taught at L6 | SE ladder row 2; Company review step 2's mixed-rate gap |
| L4 | Self Employed with employees | A shop assistant: starter, tax code, monthly pay runs in Payslips, Employment Allowance, the PAYE payment on the 22nd, the Wages Interface | Payslip review proposal 4, first half |
| L5 | Company | The shop incorporates: share capital, the sole trader's closing position as the company's opening, a director, a dividend with a voucher | Company review step 1 |
| L6 | Company with VAT | The mixed-rate VAT of L3 in the company, the Submit VAT filing. The flat rate scheme and cash accounting are Company manual sections (C6, C19), because no writer reads a book's flat rate or cash accounting today | Company review step 2, mixed rates |
| L7 | Company with VAT, employees, directors, plant, machinery and vehicles | Two directors (one on the annual earnings period, with a bonus month), the shop assistant, refrigeration and shop fitting under the Annual Investment Allowance, a director's electric car, a van with private use, an old van sold, an overdrawn director's loan with the nine-month rule, accruals and prepayments, the accounts and the Company Tax Return through Submit | Company review step 3; Payslip review proposal 4, second half |
| L8 | Taxi Driver | The self-employed delivery driver's own year: weekly fees from the company, his own van in the commercial block, the mileage or actual-cost choice and the rule that binds it, insurance and parking | Taxi review proposal 4 |

- The driver owns the van that delivers the shop's orders. On the dates both books cover, his weekly fees in L8 equal the delivery lines in L7's purchases, line for line, so the two books reconcile.
- L8 uses the Taxi Driver package as it ships. Its manual gains a section for delivery and courier drivers (Taxi review proposal 4, the guide table). The workbook labels stay.
- Each step is also a `sampleBook` scenario (GLP7), so a tutorial or a course lesson can start the book at any date of its year.

### 4. Self help that support points at

- The manual web pages are the self help. Support answers a question with the section's anchor URL (`https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-closing-stock`).
- A help page, `public/guides/index.html`, lists each product's manual, its Getting Started walk-through, its videos, the ladder steps (each as a workbook download and a DIYA-GL book that opens on diya-gl.co.uk) and the knowledge base search. Each product page and each package's README link to it.
- The knowledge base articles that the reviews found wrong or stale are rewritten or retired, each with its sources (`add-references` skill).
- Submit's `find_help` returns the manual sections, so an assistant reaches the same pages.

### 5. The tutor skill and its index

- **Index.** `scripts/build-mcp-help-index.mjs` (submit) reads the published sidecars (`https://spreadsheets.diyaccounting.co.uk/guides/<product>.index.json` and the course sidecar of item 6) with `--fetch`, as it reads the knowledge base today. `find_help` answers a manual or course entry with its anchor URL, sheets and cells, rule sources and video URL.
- **Skill.** `plugins/diya-submit/skills/tutor-bookkeeping/SKILL.md`, its copy in `plugins/diya-submit-chatgpt/skills/`, and a paragraph in the Copilot agent's instructions. The skill tells the assistant to:
  1. find the topic with `find_help` and answer from the manual section, with the source of each rule and the video link;
  2. open a ladder step or a course lesson with `start_tutorial` (SUB6) and check the learner's entries with `check_tutorial_step`;
  3. link into the product: the manual anchor, the package download, `open_book_link` for the book, and the `prepare_*` link when the step ends in a VAT return, accounts or a Company Tax Return;
  4. work in the learner's own workbook only when they allow it: name the sheet and cell from the index for a learner who types in Excel, or, when the learner runs the diya-gl MCP on their computer, read the workbook with `extract_book`, add the entries with `edit_lines` and write a new file beside it with `save_workbook` and its `path` (MAN22). The skill tells a learner who has not added the diya-gl MCP how to add it (the `diya-gl-mcp` command of the `@diy-accounting-uk/diya-gl` npm package);
  5. never file, never say that a return is filed, never give tax advice beyond the cited rule, and say "your records" and "DIYA-GL book".
- No new MCP tool is needed beyond SUB6. Today `save_workbook` returns the file as base64 only, which an assistant without a file tool cannot put on disk. It gains an optional `path`: it writes the workbook there (for a product of several workbooks, the package zip) and refuses a path that exists, so it never overwrites a file open in Excel.

### 6. The course: from AAT Level 2 to AATQB

AAT's path for a bookkeeper (sources fetched 2026-12-13):

- AAT Level 2 Certificate in Bookkeeping: two units, Introduction to Bookkeeping (H/618/3583, 65 guided learning hours) and Principles of Bookkeeping Controls (K/618/3584, 50 hours). https://www.aat.org.uk/qualifications-and-courses/bookkeeping/level-2-certificate-bookkeeping; units and learning outcomes from the qualification specification, https://www.aat.org.uk/files/AAT-Level-2-Certificate-in-Bookkeeping-Q2022-qualification-specification.pdf.
- AAT Level 3 Certificate in Bookkeeping: Financial Accounting: Preparing Financial Statements (R/618/3580, 150 hours, 70%) and Tax Processes for Businesses (Y/618/3581, 60 hours, 30%; the specification has a FA2025 and a FA2026 version). https://aat.org.uk/qualifications-and-courses/bookkeeping/level-3-certificate-bookkeeping; https://www.aat.org.uk/files/AAT-Level-3-Certificate-in-Bookkeeping-Q2022-qualification-specification.pdf (version 5.11, September 2026). The page says: "If you successfully complete this qualification you can apply to become an AAT bookkeeping member (AATQB)".
- AATQB: "You've completed the AAT Level 3 Certificate in Bookkeeping or AAT Level 3 Diploma in Accounting (Q2022 standards)" is one route. https://www.aat.org.uk/membership/bookkeeping-membership-aatqb.

The course is one lesson per learning outcome, 23 lessons. A lesson cites its AAT unit and outcome, teaches from the manual sections, opens the ladder book at the date it needs, gives the learner entries to make, checks them with `checkStep`, gives the prompt to ask an assistant for guidance or to complete the entries, and links into Submit where the outcome ends in a filing. It is our own material mapped to AAT's published outcomes. AAT's assessments are taken through AAT.

| Unit | Outcome | Ladder step and product | Into Submit |
|---|---|---|---|
| Introduction to Bookkeeping | 1 Set up bookkeeping systems | L1 BST: Business Details, code letters; the book's chart | |
| | 2 Process customer transactions | L2 SE: sales invoices, a credit sale | |
| | 3 Process supplier transactions | L1 and L2: purchases from Big Cheese Wholesale | |
| | 4 Process receipts and payments | L2 SE: cash and bank | |
| | 5 Process transactions into the ledger accounts | L5 Company: Trial Balance; the book's nominal ledger (`ledger`) | |
| Principles of Bookkeeping Controls | 1 Use control accounts | L5 Company: opening debtors and creditors checks; L6 the VAT control | |
| | 2 Reconcile a bank statement with the cash book | L2 SE bank; L7 the bank reconciliation; `set_statement_balance` | |
| | 3 Use the journal | L7 Journals; `add_journal_entry` | |
| | 4 Produce trial balances | L5 Trial Balance; `trial_balance` | |
| Financial Accounting: Preparing Financial Statements | 1 Accounting principles | L5 and L7 manual sections on accruals and prudence | |
| | 2 Advanced double-entry | L7 accruals, prepayments, the director's loan | |
| | 3 Acquisition and disposal of non-current assets | L7 refrigeration, the van sold | |
| | 4 Depreciation | L7 Fixed Assets schedule (rates stated as policy) | |
| | 5 Period end adjustments | L1 closing stock; L7 accruals and prepayments | |
| | 6 Produce and extend the trial balance | L7 Trial Balance | |
| | 7 Financial statements for sole traders and partnerships | L2 SE Profit and Loss and balance sheet; a two-partner copy of L2 (a `sampleBook` scenario with `diya-gl:businessStructure` "partnership"), whose profit shares the learner sets with `set_partners`; the L2 ladder book stays a sole trader | Self Assessment figures (sandbox) |
| | 8 Profitability ratios | L6 key figures (`ledger`, gross margin) | |
| | 9 Incomplete records | L1: the year rebuilt from a bank statement (`import_statement`) and the stock count | |
| Tax Processes for Businesses | 1 VAT legislation | L3: registration threshold, zero-rated cheese, standard-rated wine | |
| | 2 Calculate VAT | L3 sales and purchases; the flat rate scheme from the Company manual | |
| | 3 Review and verify VAT returns | L3 and L6 VATQtr boxes; `derive_vat_return` on L6 | `prepare_vat_return` and the spreadsheet drop, from L6 |
| | 4 Principles of payroll | L4 Payslips; L7 a director | |
| | 5 Report information within the organisation | L7 management reports (`ledger`, `pack`) | Accounts and Company Tax Return at L7 |

- The lessons are tutorial definitions in GLP8's format, in the diya-gl package, so the web pages and the MCP read one source.
- A course page per unit, `public/courses/<unit>.html` on the spreadsheets site, and one sidecar for the four units, `public/courses/bookkeeping.index.json`, for the help index.

### 7. Where each review finding goes

| Review | Workbook fix | Manual text | Knowledge base and product text |
|---|---|---|---|
| Basic Sole Trader | E5, E6, E9, S7: MAN7 | E1 to E8, S1 to S6, U1 to U8, W1 to W7: MAN14 (W4, W5 through the ladder, MAN12) | none |
| Self Employed | E3, W3, S4: MAN7 | E1 to E8, S1 to S3, U1 to U6, W1, W2, W4 to W9: MAN15 (S5, W9 through MAN12) | none |
| Company | C3, C9, C33, C41: MAN9 | C1, C2, C4 to C32, C40: MAN16 (C10, C34 through MAN11) | C35 to C39 and the Submit filing article: MAN19 |
| Taxi Driver | T1, T10, T13, T15, T17, T18, T19, T31, T35: MAN8 | T2 to T9, T11, T12, T14, T16, T20 to T26, T28 to T30, T32 to T34, T36 to T43: MAN17 | T44 to T49, T27: MAN19 |
| Payslip | P1, P2, P9 to P13, P21: MAN10 | P3 to P8, P14 to P18, P23 to P26: MAN18 | P19, P20, P22, P27 to P32: MAN19 |

Each manual task also writes the text for the workbook fixes of its product.

## Tasks

MAN1 to MAN6 are done (the reviews are in private; this design). Every spreadsheets task runs the blast radius of `npm test` and, for a workbook change, `npm run reconciliation` for its product. A workbook change that alters a figure also changes the product's JavaScript engine (`app/lib/calculators/<product>.js`) and its writer in the same task, or reconciliation fails. Every page a person sees meets the visual definition of done (`visual-review`).

| Id | Task | Repository | Waits on | Model | Size | Proof |
|---|---|---|---|---|---|---|
| MAN7 | Basic Sole Trader and Self Employed workbook faults: the "£500" payments-on-account label to the £1,000 and 80% rule, in BST `Income Tax!B21` and the same label on SE's `Income Tax` sheet (BST-E5); the 0845 helpline and Working Tax Credit notes replaced by gov.uk links (BST-S7, SE-S4); a Home link to `PurchasesStock` (BST-E6); SE Purchases `H1`, `I1`, `M1` sum to row 300 like `G1` (SE-E3); SE Sales `F1` header (SE-W3); a van on the Vans and Lorries rows (BST-E9): today the BST writer puts every code `f` purchase on the Plant and Machinery rows, so the book gains a way to state an asset as a van, the BST writer and engine put a stated van on `Fixed Assets` rows 103 to 107, and the Precision Code master (`examples/precision-code-ltd`) states its Ford Transit as a van; `app/bin/extract-scenarios.js` rewrites the fixtures and the reconciliation run rewrites `bst-latest` | spreadsheets | none | Sonnet | ~8 files | A unit test reads each changed cell in the generated package; a BST workbook written from a book with a stated van holds it on rows 103 to 107; reconciliation for bst and se passes |
| MAN8 | Taxi Driver workbook faults: `Draft Tax calculation!B20` "£500" label and notes `B29:B34` (T35); Purchases row 1 totals to row 204 (T10); the `D74` reference in `PurchasesApr!T2` to the sheet's last row (T31); a special-rate marker that applies 6% from `Admin` (T17, the car rate); a private-use input on the commercial block (T18); no mileage route for a hackney carriage (T1); VitalTax row labels (T15); Business Details box labels (T13); the car block headings "bought before" and "bought in the year" (T19) | spreadsheets | none | Sonnet | ~6 files | Unit tests per cell; a fixture with a car over 50g/km claims 6%; a hackney fixture never takes mileage; reconciliation for taxi passes |
| MAN9 | Company workbook faults: bank interest treated as paid gross by default (`OpenAccounts!P8`, C3); code E inside the Purchases drop-down (C9); `Admin!G3` label from the financial years the period touches (C41); the Dividend Voucher without the tax credit line and with a date-paid line (C33) | spreadsheets | none | Sonnet | ~4 files | Unit tests; a fixture with £100 interest at 25% bears £25; reconciliation for ltd passes |
| MAN10 | Payslip workbook faults, from a new `app/data/payroll-YYYY-YYYY.toml` per tax year (due day, recovery rates, SSP rule, statutory flat rates, Employment Allowance): PAYE due on the 22nd (P1); Small Employers' Relief rate by year (P2); date-of-birth validation and messages from the payroll year (P9); `Employee!H5` text (P10); `Payment` column M header (P11); an Employment Allowance input on `Payment` and an "Employment Allowance used" column on SE `Wagesinterface`, written each month from the book's Employer Payment Summaries as the Company `WagesInterface` P column is (the loader's `payrollSetOffsByMonth`, today Company only, capped at `tax.nationalInsurance.employmentAllowance`) (P12); a director's NI method cell (P13); Apr21 to Apr24 packages regenerated with README and LICENCE (P21) | spreadsheets | none | Sonnet | ~8 files | Unit tests read each year's recovery rate and due day; a 16-year-old starter is accepted in the 2026-27 package |
| MAN11 | The manual build of Design item 1: front matter, fixed anchors and the anchor list, the rate tables, reference footnotes, the cell test, the web PDF, DOCX, page and sidecar, the generated download manifest; the BST manual moved onto it first | spreadsheets | none | Sonnet | ~8 files | The BST manual builds in all five outputs; tests fail on a duplicate, lost or unlisted anchor, an unknown cell and an unknown reference; `docs-download.js` reads the manifest and lists every file in `public/docs/` |
| MAN26 | Zero-rated and exempt lines in the SE and Company workbooks. Today the writers enter every VAT-registered sale and purchase at the standard rate: the row's VAT cell is a formula of the gross (Company `Sales.xlsx` `Apr!G5`, SE `Apr!H5`), and the loader and extractor net every sale at gross/1.2. The loader marks a sale or purchase line with `taxCode` Z or E as `vat_exempt`, as it marks an exempt loan fee today. The SE and Company engines give that line nil VAT, and the writer writes 0 over the row's VAT cell, as the 2023 Word guide tells a person to do. The same task changes the extractor's expected figures, the line attribution in `app/lib/derivations/vat-return.js` (`sumContributions` nils only a loan fee today, so a Z or E line makes `derive_vat_return` throw) and the `book-ltd-vat-code-not-applied` warning, which then leaves out Z and E lines. `extract-scenarios.js` rewrites the fixtures that change (the Precision Code master has two exempt purchases) | spreadsheets | none | Opus | ~7 files | An SE and a Company workbook written from a book with a zero-rated sale and an exempt purchase hold nil VAT on those rows; `derive_vat_return` on the Company book answers with no workbook difference; reconciliation for se and ltd passes |
| MAN12 | Ladder steps L1 to L4 (Design item 3): the cheese shop's books and workbooks, from the Drive mirror's walk-throughs and exercises | spreadsheets | MAN7, MAN10, MAN26 | Opus | ~4 books | Each book validates against the schema, opens in the MCP and its written workbook passes `reconcile --book`; each README gives the expected figures; L1 meets the BST review's five needs |
| MAN13 | Ladder steps L5 to L8, with the driver's book reconciled against L7 | spreadsheets | MAN12, MAN8, MAN9 | Opus | ~4 books | As MAN12; a test proves the driver's fees equal L7's delivery lines on the dates both books cover |
| MAN14 | Basic Sole Trader manual and the Getting Started walk-through on L1 (Design items 1 and 2) | spreadsheets | MAN7, MAN11, MAN12 | Sonnet | ~3 files | Every BST finding of item 7 is closed or gone; the build's tests pass; the hand-made BST files are deleted |
| MAN15 | Self Employed manual on L2 to L4, with the topics the web copy held (SE-W1) | spreadsheets | MAN7, MAN11, MAN12 | Sonnet | ~2 files | As MAN14 for the SE findings |
| MAN16 | Company manual on L5 to L7: the dates section, the filing chapter (VAT by spreadsheet drop, accounts and the Company Tax Return through Submit), the CT600 chapter, `CONTEXT_LIMITED_COMPANY.md` (C40); CT600 and Double Entry downloads deleted | spreadsheets | MAN9, MAN11, MAN13 | Sonnet | ~4 files | As MAN14 for the Company findings |
| MAN17 | Taxi Driver manual, with the delivery and courier driver section on L8 | spreadsheets | MAN8, MAN11, MAN13 | Sonnet | ~2 files | As MAN14 for the Taxi findings |
| MAN18 | Payslip manual as one source, `app/templates/payslip/payslip-guide.md`, on L4 and L7; the two copies deleted | spreadsheets | MAN10, MAN11, MAN13 | Sonnet | ~4 files | As MAN14 for the Payslip findings; a test fails when a second payslip guide exists |
| MAN19 | Knowledge base and product text: the articles in C35 to C39, T44 to T49, P27 to P32; `what-can-diy-accounting-submit-file-for-me.md` says Submit files the Company Tax Return; "5 employees" in the catalogue, `package-builder.js`, `product-pages.js` and `index.html` (P19, P20); `SOURCES.md` and the registry (P22, T27) | spreadsheets | none | Sonnet | ~25 files | Each changed article cites gov.uk; `npm run build:knowledge-base` passes; a grep finds no "Inland Revenue", "P35" or "Payslip 10" in customer text |
| MAN20 | The self help page of Design item 4 and its links from the product pages and package READMEs | spreadsheets | MAN21 | Sonnet | ~4 files | Every manual section, ladder step and video is one click from `public/guides/index.html`; visual review passes |
| MAN21 | Manual videos: a scene script per product on the ladder workbooks, recorded, published and framed; the video ids written into each manual's front matter | submit, spreadsheets | MAN14 to MAN18 | Sonnet | ~5 scripts, 5 files | Five videos public on the channel; each manual page links each of its videos |
| MAN22 | The course of Design item 6 as tutorial definitions (GLP8's format), the ladder steps and the two-partner copy of L2 as `sampleBook` scenarios, and the `path` of `save_workbook` (Design item 5) in the diya-gl MCP | spreadsheets | GLP7, GLP8, MAN14 to MAN18 | Opus | ~5 files | 23 lessons, each citing its AAT unit and outcome and its manual anchors; `checkStep` fails on each lesson's start state and passes on its end state; a unit test writes a workbook with `save_workbook` to a new path, reads it back with `extract_book` and finds the edit, and sees an existing path refused |
| MAN23 | The course pages and their sidecar | spreadsheets | MAN22 | Sonnet | ~3 files | One page per unit; visual review passes |
| MAN24 | The help index reads the manual and course sidecars | submit | MAN11, MAN23 | Sonnet | ~3 files | A unit test; on ci, `find_help` for "where do I enter closing stock" answers the BST manual's anchor |
| MAN25 | The tutor skill of Design item 5 in the Claude and ChatGPT plugins and the Copilot instructions; submit's `@diy-accounting-uk/diya-gl` dependency (pinned at 1.2.114 in `package.json` and in `mcp/package.json`, which the MCP server runs on) moved in both files to the release that carries MAN22's lessons | submit | MAN24, SUB6 | Sonnet | ~3 files | The MCP chat harness on ci runs a lesson: the question, the cited section, `start_tutorial`, a wrong entry, the check that names the fix, a right entry, the check that passes |
