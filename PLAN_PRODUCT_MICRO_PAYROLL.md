<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_PRODUCT_MICRO_PAYROLL: payroll for employers with 1 to 9 staff, filed to HMRC by PAYE Real Time Information

## Operator assertions (verbatim)

> "Self Assessment SA100" and then "Micro payroll (RTI)" and add "ITSA add-ons" to the ITSA approval plan.

> Create this plan now and the ITSA extensions: ``` Payroll: RTI follows. Its plan is written when this build starts.```  (still don't board or wave set but create the plans)

(operator, 2026-11-28; bundle B12 of `../private.diyaccounting.co.uk/strategy/REPORT_API_BUNDLES_2026-11-28.md`.)

## Status

Planning only (operator, 2026-11-28): no row is on `NEXT.md` and no task is in a wave set until the operator says so. It follows `PLAN_PRODUCT_SELF_ASSESSMENT.md`. Not reviewed by `/plan-review-loop` yet.

## 1. The goal

A small employer (1 to 9 staff, often a director paying themselves a salary) runs each pay period in Submit: the pay, the deductions and the net pay; a payslip for each employee; the Full Payment Submission (FPS) to HMRC on or before payday; the Employer Payment Summary (EPS) when it is needed; the pension contributions; and the year-end figures. The first full tax year is 2027-28, from 6 April 2027.

## 2. Who it serves

- 1,198,870 employers with 1 to 9 staff (Business Population Estimates 2026, https://www.gov.uk/government/statistics/business-population-estimates-2026/business-population-estimates-for-the-uk-and-regions-2026-statistical-release).
- Resident Ltd directors who pay themselves a salary up to the threshold, and the customers of the spreadsheets Payslip package.
- HMRC's free Basic PAYE Tools serves employers with 9 or fewer staff (https://www.gov.uk/downloadbpt). Submit's difference: the pay lines go into the DIYA-GL book, and the director's salary feeds the CT600 and the Self Assessment return.

## 3. What exists

| Part | Where | What it gives |
|---|---|---|
| The Transaction Engine client | `app/services/hmrcTransactionEngine.js` | the GovTalk envelope, the IRmark, submit and poll; RTI uses the same gateway with its own message classes |
| A figures model and its XML | `app/services/ct600Figures.js`, `app/services/ct600Xml.js` | the pattern for the pay calculation and the FPS and EPS writers |
| The Self Assessment build | `PLAN_PRODUCT_SELF_ASSESSMENT.md` | the income tax bands, the National Insurance rules and the student loan plans, which the pay calculation shares |
| The DIYA-GL book | the book lines and the chart | where the pay run posts wages, employer NI, PAYE and pension liabilities |
| The Payslip spreadsheet package | `../spreadsheets.diyaccounting.co.uk` | today's customers and the payslip layout they know |

## 4. Facts the tasks rely on

- PAYE recognition: HMRC tests payroll software each year and lists it (https://www.gov.uk/guidance/paye-recognition-for-payroll-software-developers). Whether recognition is required before live RTI filing is a question for SDST (PR0).
- The RTI specifications for 2027-28 are published before the tax year (https://www.gov.uk/government/collections/real-time-information-online-internet-submissions-support-for-software-developers).
- From 6 April 2027, benefits in kind are reported through payroll (RTI), not on the P11D (https://www.gov.uk/government/publications/changes-to-reporting-of-benefits-in-kind-from-april-2027/mandatory-reporting-of-benefits-in-kind-in-real-time-information-rti-from-april-2027).
- Nest offers free web services and a test platform to registered payroll developers (https://nestpensions.org.uk/schemeweb/nest/advisers/nest-web-services-for-payroll-integration.html). The Pensions Regulator has no API; the employer declares compliance on its site.

## 5. Tasks

| # | Task | Follows | Owner | Model | Size |
|---|---|---|---|---|---|
| PR0 | Ask SDST: is PAYE recognition required to file RTI live; does our vendor ID cover the RTI classes; the test service steps and the yearly test scenarios | nothing | Claude Code (draft, `email-draft`), Operator (send) | Opus | 1 file (private) |
| PR1 | The specification record: the 2027-28 RTI schemas (FPS, EPS, EYU, NVREP), the business rules, the tax code and National Insurance category tables, the statutory payments, the benefits in kind payrolling rules; into `../private.diyaccounting.co.uk/hmrc/paye/SPEC_READING_2027-28.md` | nothing | Claude Code | Opus | 1 file (private) |
| PR2 | The design: employers, employees and pay periods; the pay calculation module; the FPS and EPS writers; the payslip; the book postings; the pension output; storage, receipts, the activity and the order of the build | PR1, `PLAN_PRODUCT_SELF_ASSESSMENT.md` SA6 | Claude Code | Opus | 1 file |
| PR3 | The pay calculation: tax by tax code (cumulative and week 1 or month 1, Scottish and Welsh rates), Class 1 National Insurance by category with the employment allowance, student and postgraduate loans, statutory sick, maternity and paternity pay with their recovery, payrolled benefits; each figure tested against HMRC's tables and worked examples | PR2 | Claude Code | Opus (design), Sonnet (build) | ~12 files |
| PR4 | RTI on the Transaction Engine: the FPS, EPS, EYU and NVREP messages, their classes, the employer PAYE reference keys, the poll, the receipts | PR2, PR0 | Claude Code | Sonnet | ~8 files |
| PR5 | The web journey: set up an employer and employees (starter checklist, P45 in), run a pay period, preview, submit the FPS, the EPS, the payslip PDF, a leaver's P45, the P60 at year end; Welsh text; the `payroll` activity with no `prod` until PR8 | PR3, PR4 | Claude Code | Sonnet | ~25 files |
| PR6 | The DIYA-GL book and the pension: post each pay run to the book; write the pension contribution file (Nest first). The book's fields, accounts, postings and checks are `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md` PII13 to PII17 (PII13's design also feeds PR2; the book holds employee identity, operator 2026-11-30) | PR5 | Claude Code | Sonnet | ~8 files |
| PR7 | The test services: every message through the RTI test service, the yearly recognition scenarios if PR0 says they apply, the record in `../private.diyaccounting.co.uk/hmrc/paye/` | PR4, PR5 | Claude Code | Sonnet | ~4 files |
| OPR1 | Where payroll sits in the catalogue and its price per employer or per employee | nothing | Operator | none | 0 files |
| PR8 | Live on prod for 2027-28: the activity listed, the bundle (OPR1), the privacy and terms text, the availability on `web/public/mtd-calendar.html`, the guide and videos | PR7, OPR1 | Claude Code | Sonnet | ~15 files |
| PR9 | The hosted MCP connector: read the pay runs and derive a pay period's figures; filing stays in the browser | PR8 | Claude Code | Sonnet | ~6 files |

```
PR0 ──► PR4 ──────────────► PR7 ──► PR8 ──► PR9
PR1 ──► PR2 ──► PR3 ──► PR5 ──┘     ▲
SA6 ───┘              └► PR6        OPR1
```

## 6. Proof

- HMRC's RTI test service accepts an FPS and an EPS for each case the design names, and the record lists the correlation IDs.
- The pay calculation equals HMRC's tables and worked examples for every tax code kind and National Insurance category it supports.
- A live FPS for a real pay period is accepted on prod in the 2027-28 tax year.
