<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: product manuals, worked examples and an AI tutor

Status: open. MAN1 to MAN5 review each spreadsheets product's manuals; MAN6 gathers the five reviews and writes the design into this file, then the `plan-review-loop` skill reviews it before any build row goes on `NEXT.md`. Repositories: `../spreadsheets.diyaccounting.co.uk` (the manuals and packages), submit (the MCP server, the plugin skills, the filing deep links), `../www.diyaccounting.co.uk` where the gateway links in.

## Operator assertions (verbatim)

> Please add a task to the board for each spreadsheets product to review the manuals highlight errors, stale content, uncited content, and generakl weaknesses and propose improvements and a way we can have something distributed with the package, on the web as a download, and on the web as web pages, and supported by videos, and another task ton gether all that from each products review and then propose the next steps to have useful manuals for humans, that can also be followed by an ai assistant and there should be worked examples (BST has a cheese shop, I'm thinking that expands through SE, SE+VAT, SE+Employees, LTD, LTD+VAT, LTD+VAT+Employees and directors+Plant machinery and vehicles + seperate "Taxi" package for a driver of the cheese shop delivery vehicle.) I want to be able to point customers at self help, and add a skill to our mcps and tools etc... with at least an index to this content so an ai assistantr can add the plugin and immediately capable of being a tutor supported by documents, images, videos, web citations, and deep links to diy spreadsheets and submit filings as well as navigating excel locally if permitted. there should also be courses that follow a bookkeepers path such as AAT to AATQB so someone could install the plugin and have the ability to lean bookkeeping and see this in a real product and complete parts themselves or ask for machine guidance or to complete an example in the local sheets, and links into submit. This desgn task will be deep and lead a new PLAN_*.md doc.

(operator, 2026-12-11)

## Tasks

| Id | Task | State |
|----|------|-------|
| MAN1 | Review the Basic Sole Trader manuals | open (`NEXT.md`) |
| MAN2 | Review the Self Employed manuals | open (`NEXT.md`) |
| MAN3 | Review the Company manuals | open (`NEXT.md`) |
| MAN4 | Review the Taxi Driver manuals | open (`NEXT.md`) |
| MAN5 | Review the Payslip manuals | open (`NEXT.md`) |
| MAN6 | Gather the five reviews and write the design below | blocked on MAN1 to MAN5 (`NEXT.md`) |

## Design

MAN6 writes this section. It covers, at a minimum, each item of the operator's assertion above:

1. One source per manual that builds the copy in the package, the web download and the web pages, with videos beside them.
2. Manuals a person can follow and an AI assistant can follow: stable section anchors, cell and sheet references, and a citation for every rule.
3. The worked example ladder: the Basic Sole Trader cheese shop (the package's sample data already holds "Cheese sales" and "Big Cheese Wholesale"), then Self Employed, Self Employed with VAT, Self Employed with employees, a limited company, with VAT, with VAT, employees, directors, plant, machinery and vehicles, and a separate Taxi Driver package for the driver of the shop's delivery vehicle.
4. Self help that support can point a customer at.
5. A tutor skill in the MCP server and the plugins, with at least an index of this content: documents, images, videos, web citations, deep links into the spreadsheets and into Submit's filings, and Excel on the person's own computer when they allow it.
6. Courses that follow a bookkeeper's path (AAT to AATQB): the learner sees each step in a real product, does parts of it themselves, asks for guidance, or asks the assistant to complete an example in the local workbook, with links into Submit.
7. The build rows, each with its repository, model and proof.
