<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: product manuals, worked examples and an AI tutor

Status: open; reviewed 2026-12-12 (two rounds, the second clean). MAN1 to MAN5 review each spreadsheets product's manuals; MAN6 gathers the five reviews and writes the design into this file, then the `plan-review-loop` skill reviews it before any build row goes on `NEXT.md`. Repositories: `../spreadsheets.diyaccounting.co.uk` (the manuals and packages), submit (the MCP server, the plugin skills, the filing deep links), `../www.diyaccounting.co.uk` where the gateway links in.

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

All paths in this section are in `../spreadsheets.diyaccounting.co.uk` unless they say otherwise.

- A package's guide is built from markdown, `app/templates/<product>/<product>-guide.md`, into the PDF that ships in the package zip by `app/lib/guide.js` (pandoc and weasyprint; the file name is `guide_filename` in `app/templates/<product>/meta.toml`).
- The web downloads are separate files in `web/spreadsheets.diyaccounting.co.uk/public/docs/`, listed by hand in `public/lib/docs-download.js`. The hand-made Word sources of some of them, and older tutorials, are in the Drive mirror at the workspace root: `../drive/DIY Accounting Limited/support/guides/` and `support/old guides/` (read only).
- Other sources: `CONTEXT_<PRODUCT>.md`, the knowledge base articles that name the product (`public/articles/*.md`), the newest package in `packages/` and its example in `examples/<product>-latest/`, and Submit's videos (`web/public/videos/` in submit) where the product hands over to a filing.
- Submit already has: the MCP `find_help` tool and its index `mcp/lib/help-index.json`, built by `scripts/build-mcp-help-index.mjs` from the knowledge base, Submit's pages and the diya-gl specification; the plugin skills under `plugins/diya-submit/`, `plugins/diya-submit-chatgpt/` and `plugins/diya-submit-copilot/`; the filing deep links that the `prepare_*` tools answer; the `site-video-capture` and `video-publish` skills and the walkthrough frames in `web/public/videos/`.
- Spreadsheets already has: the `excel` skill, which reads and writes a workbook's XML; the example sets in `examples/`; diya-gl books that the MCP can open.
- Private has `tools/plugin/skills/verify-snapshot/scripts/excel.sh`, which opens each workbook of a folder in Excel on the Mac and reports whether it opened; with `excel-open.applescript` beside it, `osascript` reads a cell after Excel recalculates. Nothing there writes a cell.

## Tasks

| Id | Task | Repository | Waits on | Model | Size |
|----|------|------------|----------|-------|------|
| MAN1 | Review the Basic Sole Trader manuals | private | none | Sonnet | 1 file in private |
| MAN2 | Review the Self Employed manuals | private | none | Sonnet | 1 file in private |
| MAN3 | Review the Company manuals | private | none | Sonnet | 1 file in private |
| MAN4 | Review the Taxi Driver manuals | private | none | Sonnet | 1 file in private |
| MAN5 | Review the Payslip manuals | private | none | Sonnet | 1 file in private |
| MAN6 | Gather the five reviews and write the design below | submit, private | MAN1 to MAN5 | Opus | 1 file (this plan) |

### The brief MAN1 to MAN5 share

Orient with the `orient-spreadsheets` skill first; all paths are in `../spreadsheets.diyaccounting.co.uk`. For each web download in `public/docs/`, find out whether it is built from the markdown or made by hand, and whether it says the same thing as the package's guide.

Do: check every statement against the workbook as it ships (open it with the `excel` skill's tools) and against the current rule from a primary source (gov.uk and HMRC manuals; `SOURCES.md`, and the submit `tax-sources` skill for rates and dates). Record each finding as error, stale, uncited or weakness, with the file and line or page, the evidence and the fix.

Then propose for this product: one source that builds the copy in the package, the web download and web pages with a stable anchor per section; the scenes each video needs; what an AI assistant needs to follow the manual (section anchors, sheet and cell names, a citation per rule, the task a reader does at each step); and the product's step on the worked example ladder (Design item 3).

Write it all to `../private.diyaccounting.co.uk/engineering/spreadsheets/manuals/REVIEW_<PRODUCT>.md` and commit it in the private repository. A review changes no file in spreadsheets or submit: MAN6 boards the fixes. Customer wording follows `CLAUDE.md` ("your records", "DIYA-GL book", never "your books").

### MAN1. Review the Basic Sole Trader manuals

Sources: `app/templates/bst/bst-guide.md` (445 lines; ships as "Basic Sole Trader User Guide.pdf"); `public/docs/` "Basic Sole Trader User Guide" (PDF, DOCX) and "Basic Sole Trader - Getting Started" (PDF, and a PDF for Excel 2010); `CONTEXT_BASIC_SOLE_TRADER.md`; `examples/bst-latest/GB_Accounts_Basic_Sole_Trader.xlsx`. The cheese shop is the "Getting Started" walk-through, not data in the shipped workbook: the reader types "Big Cheese Wholesale" and "Cheese sales (wk3)" into `PurchasesApr20` and `SalesApr20` of the 2020-21 workbook `Financialaccounts050421`, and the current workbook's tabs are `PurchasesApr` and `SalesApr`. Its Word source and example workbook are in the Drive mirror (`support/guides/Basic Sole Trader - Getting Started.docx` and `Basic Sole Trader - Getting Started - Example/`). The review says what the walk-through covers today and what the first step of the ladder needs from it. Proof: `REVIEW_BASIC_SOLE_TRADER.md` committed in private, each finding with its evidence.

### MAN2. Review the Self Employed manuals

Sources: `app/templates/se/se-guide.md` (391 lines; ships as "Self Employed User Guide.pdf"); `public/docs/` "Self Employed User Guide"; `CONTEXT_SELF_EMPLOYED.md`; `examples/se-latest/`; the Drive mirror's `support/old guides/Self Employed/Self Employed Tutorial-Excel2010.docx`, an older tutorial that carries the cheese shop on. The ladder steps are Self Employed, with VAT and with employees: say what the guide covers of each. `taxi/taxi-guide.md` is the same length and differs in 482 lines: say which text the two share and whether each copy fits its product. Proof: `REVIEW_SELF_EMPLOYED.md` committed in private.

### MAN3. Review the Company manuals

Sources: `app/templates/ltd/ltd-guide.md` (405 lines; ships as "Company Accounts User Guide.pdf"); `public/docs/` "Company Accounts User Guide", "CT600 User Guide" (PDF, DOCX), "Dividend Voucher" and "Double Entry Accounts Guide" (DOCX); `CONTEXT_LIMITED_COMPANY.md`; `examples/ltd-latest/`, `examples/precision-code-ltd/`. Company ships 94 packages, one per month end: check that the guide holds for a year end other than March. The ladder steps are a limited company, with VAT, then with VAT, employees, directors, plant, machinery and vehicles; the CT600 guide's links to Submit's Company Tax Return and accounts filings are in scope. Proof: `REVIEW_COMPANY.md` committed in private.

### MAN4. Review the Taxi Driver manuals

Sources: `app/templates/taxi/taxi-guide.md` (391 lines; ships as "Taxi Driver User Guide.pdf"); `CONTEXT_TAXI.md`; `examples/taxi-latest/`, `examples/basic-taxi-driver/`, `examples/kestrel-executive-cars/`; the knowledge base's taxi articles (for example `capital-tax-allowance-tax-rules-for-taxi-accounts.md`). `public/docs/` "Taxi Driver User Guide" (PDF, DOCX). The ladder's last step is a separate Taxi Driver package for the driver of the cheese shop's delivery vehicle: say what the package and guide need for a driver who is not a taxi driver. Proof: `REVIEW_TAXI_DRIVER.md` committed in private.

### MAN5. Review the Payslip manuals

Sources: `app/templates/ltd/payslip-guide.md` and `app/templates/se/payslip-guide.md` (153 lines each, the same bytes; `payslip_guide_filename` in both `meta.toml` files ships them as "Payslip User Guide.pdf"); `public/docs/` "Payslip User Guide" (PDF, DOCX); the "GB Accounts Payslip 05" packages in `packages/`; `examples/brickwork-pro-payroll/`. Say whether one source should replace the two copies. The ladder's employee steps (Self Employed with employees; the company with employees and directors) use this package. Proof: `REVIEW_PAYSLIP.md` committed in private.

### MAN6. Gather the five reviews and write the design

Read `REVIEW_*.md` from MAN1 to MAN5 (`../private.diyaccounting.co.uk/engineering/spreadsheets/manuals/`). Then write the Design section of this plan, item by item, against the operator's verbatim assertion. Use what exists (Where it stands; the `capabilities` skill; `REPORT_CAPABILITIES.md`) before you design anything new. Take the bookkeeper's course path from AAT to AATQB from AAT's own published qualification pages (aat.org.uk), with a citation for each unit it maps. Each later build is a task in this plan with its repository, model and proof. Then run the `plan-review-loop` skill on the plan, and board its build rows. Proof: the Design section is written, the review loop ends with a round that changes no task's scope, order or dependency, and the build rows are on `NEXT.md`.

## Design

MAN6 writes this section. It covers, at a minimum, each item of the operator's assertion above:

1. One source per manual that builds the copy in the package, the web download and the web pages, with videos beside them.
2. Manuals a person can follow and an AI assistant can follow: stable section anchors, cell and sheet references, and a citation for every rule.
3. The worked example ladder: the Basic Sole Trader cheese shop (today the "Getting Started" walk-through, with "Cheese sales" and "Big Cheese Wholesale"), then Self Employed, Self Employed with VAT, Self Employed with employees, a limited company, with VAT, with VAT, employees, directors, plant, machinery and vehicles, and a separate Taxi Driver package for the driver of the shop's delivery vehicle.
4. Self help that support can point a customer at.
5. A tutor skill in the MCP server and the plugins, with at least an index of this content: documents, images, videos, web citations, deep links into the spreadsheets and into Submit's filings, and Excel on the person's own computer when they allow it.
6. Courses that follow a bookkeeper's path (AAT to AATQB): the learner sees each step in a real product, does parts of it themselves, asks for guidance, or asks the assistant to complete an example in the local workbook, with links into Submit.
7. The build rows, each with its repository, model and proof.
