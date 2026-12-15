<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_PRODUCT_SELF_ASSESSMENT: the full Self Assessment return (SA100) through HMRC's Transaction Engine, live for 2025-26

## Operator assertions (verbatim)

> "Self Assessment SA100" and then "Micro payroll (RTI)" and add "ITSA add-ons" to the ITSA approval plan.

> Full return

> my choice: ```3. Full return for 2025-26.``` and this is planning only, we are not adding these to the board or a wave set yet.

(operator, 2026-11-28, answering questions 1 and 2 of `../private.diyaccounting.co.uk/strategy/REPORT_API_BUNDLES_2026-11-28.md` and the 2025-26 question that followed.)

## Status

Planning only (operator, 2026-11-28): no row is on `NEXT.md` and no task is in a wave set until the operator says so. Not reviewed by `/plan-review-loop` yet.

## 1. The goal

A person files the full Self Assessment tax return for 2025-26 (SA100 with every supplementary page and the tax calculation) through Submit, before the deadline of 31 January 2027. The figures come from the person's DIYA-GL book where one exists, and from what the person types where none does. The person ticks the declaration and files in the browser. Every later year follows from the same code with the year's specification.

## 2. What exists

| Part | Where | What it gives |
|---|---|---|
| The Transaction Engine client | `app/services/hmrcTransactionEngine.js` | the GovTalk envelope 2.0, the IRmark (`computeIrmark`, `withIrmark`), submit, poll and delete, the live and test endpoints, the 4-digit vendor ID check; the CT600 uses class `HMRC-CT-CT600` |
| A figures model and its XML | `app/services/ct600Figures.js`, `app/services/ct600Xml.js` | the pattern: one module works every box from the inputs, one module writes the schema's XML in its element order |
| Submission state and receipts | `app/services/hmrcCtSubmissionStatus.js`, `app/services/hmrcCtPendingReturnCheck.js`, `app/functions/hmrc/hmrcCtReturnPost.js`, `hmrcCtReturnPreviewPost.js`, `hmrcCtReturnGet.js` | the async submit, the poll, the pending receipt, the preview |
| Self-employment and property figures | the ITSA derivations from a DIYA-GL book (`PLAN_PRODUCT_ITSA_APPROVAL.md`) | the income and expense categories that SA103 and SA105 ask for |
| Live filing without recognition | SDST, 2026-11-23 (`PLAN_PRODUCT_HMRC_CT_APPROVAL.md`): "Recognition is optional" for the CT600 | the CT600 went from its first commit (2026-10-05) to a live acceptance (2026-11-25) in 7 weeks |
| The specification | https://www.gov.uk/government/collections/self-assessment-online-support-for-software-developers (the 2026 individual specification, dated 19 May 2026, for 2025-26 returns) | schemas, business rules and the tax calculation rules |

## 3. Dates

- Today: 2026-11-28. The deadline: 31 January 2027, 9 weeks away, with the Christmas holidays inside it. Most people file in the last 3 weeks.
- HMRC's late filing penalty is £100 from 1 February 2027.
- The critical path: SDST's answers (SA0) and the specification record (SA1) in week 1; the design (SA2) in week 1; the build (SA3 to SA7) in weeks 2 to 6; the test services (SA8) from week 4; live (SA9) by 10 January 2027, so customers have the last 3 weeks.

## 4. Tasks

| # | Task | Follows | Owner | Model | Size |
|---|---|---|---|---|---|
| SA0 | Ask SDST: does our vendor ID cover Self Assessment online (class `HMRC-SA-SA100`); the test credentials for the Self Assessment Test in Live and ETS; is recognition optional for Self Assessment, as for the CT600; is there a cut-off for new software in the 2025-26 season | nothing | Claude Code (draft, `email-draft`), Operator (send) | Opus | 1 file (private) |
| SA1 | The specification record: every schema, page and business rule of the 2025-26 individual return, the tax calculation rules, HMRC's list of special cases and exclusions, and the test service steps; into `../private.diyaccounting.co.uk/hmrc/sa/SPEC_READING_2025-26.md` | nothing | Claude Code | Opus | 1 file (private) |
| SA2 | The design: one figures model for the return (inputs, every box, the sources from a DIYA-GL book or typed), the tax calculation module, the XML writer, the pages, storage, receipts, the activity and the order of the build | SA1 | Claude Code | Opus | 1 file |
| SA3 | The Transaction Engine for Self Assessment: the SA message class and its Test in Live class, the IR envelope, the UTR key, the poll; the CT code keeps its behaviour | SA2, SA0 | Claude Code | Sonnet | ~6 files |
| SA4 | SA100 and SA101: the main return and the additional information pages, figures and XML, with schema validation in unit tests | SA2 | Claude Code | Sonnet | ~10 files |
| SA5a | SA102 employment (one page per employment), from typed P60 and P11D figures | SA4 | Claude Code | Sonnet | ~6 files |
| SA5b | SA103S and SA103F self-employment, from the DIYA-GL book with the ITSA categories, and typed; the book's losses brought forward and carried forward are `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` PII18 | SA4 | Claude Code | Sonnet | ~8 files |
| SA5c | SA105 UK property and SA106 foreign income | SA4 | Claude Code | Sonnet | ~8 files |
| SA5d | SA104S and SA104F partnership, SA107 trusts | SA4 | Claude Code | Sonnet | ~8 files |
| SA5e | SA108 capital gains, SA109 residence and remittance basis | SA4 | Claude Code | Sonnet | ~8 files |
| SA6 | The tax calculation (SA110): income tax by band and by kind of income, Class 4 and voluntary Class 2 National Insurance, the dividend and savings allowances, the high income child benefit charge, student and postgraduate loan repayments, payments on account; each figure tested against HMRC's worked examples in the specification | SA2 | Claude Code | Opus (design), Sonnet (build) | ~10 files |
| SA7 | The web journey: the pages that collect the return, the preview, the declaration, the submit and the receipt; Welsh text; the `self-assessment-return` activity with no `prod` until SA9 | SA4, SA5a to SA5e, SA6 | Claude Code | Sonnet | ~20 files |
| SA8 | The test services: every page and the calculation through the Test in Live service and ETS, the rejections and their messages, the record in `../private.diyaccounting.co.uk/hmrc/sa/` | SA3, SA7 | Claude Code | Sonnet | ~4 files |
| OSA1 | Where the return sits in the catalogue: a new bundle, inside Resident Ltd, or Resident Pro only (question 3 of the report) | nothing | Operator | none | 0 files |
| SA9 | Live on prod: the activity listed, the bundle (OSA1), the privacy and terms text, `web/public/mtd-calendar.html`'s availability, the guide, the videos, the definition of done for a new journey | SA8, OSA1 | Claude Code | Sonnet | ~15 files |
| SA10 | The hosted MCP connector: a derive tool and a prepare-link tool for the return, which file nothing, then a new plugin version and its review | SA9 | Claude Code | Sonnet | ~8 files |

```
SA0 ──► SA3 ──────────────────────────────► SA8 ──► SA9 ──► SA10
SA1 ──► SA2 ──► SA4 ──► SA5a..SA5e ──► SA7 ──┘       ▲
              └► SA6 ───────────────────► SA7        OSA1
```

## 5. After this plan

Micro-employer payroll (PAYE RTI, FPS and EPS) follows the Self Assessment return (operator, 2026-11-28; bundle B12 of the report): `PLAN_PRODUCT_MICRO_PAYROLL.md`, which shares SA6's tax and National Insurance rules.

## 6. Proof

- HMRC's Test in Live service and ETS accept a return for each page and each combination the design names, and the record lists the correlation IDs.
- The tax calculation equals HMRC's worked examples in the specification, box for box.
- A live 2025-26 return is accepted on prod before 31 January 2027.
