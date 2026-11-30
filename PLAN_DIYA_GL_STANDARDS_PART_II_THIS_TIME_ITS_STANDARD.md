<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl against accounting standards, part II

**Status**: draft, held off the board by the operator (2026-11-29). It follows `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS.md`, which carries GLS2 to GLS20. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## Operator assertions (verbatim)

> Start PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md which stay off the board and include:
> - accruals and prepayments: today an in-year journal reaches no report, and GLS5 only warns about it;
> - foreign-currency translation;
> - payroll RTI;
>
> For "UK government standards for accounting software" - I mean standards for allowing a system to be purchased by a government procurement department, their standards on vendors. Can we say we are GAAP? If not part II will consider making use gap.

## Goals

1. A company's accounts that DIY Accounting prepares from a DIYA-GL book meet UK GAAP (FRS 105 for a micro-entity, FRS 102 Section 1A for a small company), and the product can say so, with the evidence for each requirement.
2. The three constructs below are present in diya-gl code, each with its tests.
3. A UK public sector buyer can buy DIY Accounting's products: the supplier and product requirements are listed, each with its state and the work to meet it.

## 1. Can we say we are GAAP?

Not today, as a whole-product claim.

- UK GAAP is the FRC's standards, FRS 100 to FRS 105. A piece of software is not "GAAP". The accounts it prepares comply or do not.
- Submit's micro-entity accounts state that they are prepared under FRS 105, and its small company accounts under FRS 102 Section 1A. Each statement is true only when the figures behind it meet the standard.
- The gap that most limits the claim is the accrual basis. Company accounts are prepared on the accrual basis (the accounting principles of Schedule 1 to the Small Companies Regulations 2008, FRS 102 paragraph 2.36, and FRS 105 section 2; each paragraph number is checked when a task cites it). The Ltd book carries trade debtors and creditors, but an accrual or a prepayment entered as an in-year journal reaches no report (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS.md` 2.2 A6; GLS5's `book-journal-reaches-no-report` only warns).
- A claim the product can make once part I is on `main`: "Accounts prepared from your records under FRS 105 or FRS 102 Section 1A, with every filed figure traced to a trial balance built from your records" (GLS3, GLS7, GLS8).
- Sole trader records are cash basis or traditional accounting under the tax rules, not UK GAAP accounts. A UK GAAP claim does not apply to them.

Part II makes the claim whole: the tasks in section 2, then a review of each FRS 105 and FRS 102 Section 1A requirement against the code, with the evidence (file and line) or the task that adds it.

## 2. The constructs

| # | Construct | Today | What part II adds |
| --- | --- | --- | --- |
| P1 | Accruals and prepayments | An in-year journal reaches no report; GLS5 warns | Journal entries that reach the trial balance and the statements; accrual and prepayment entries with automatic reversal on the first day of the next period; the accruals and deferred income and prepayments and accrued income lines on the balance sheet |
| P2 | Foreign-currency translation | `amountCurrency` is valid on a line but no code reads it; a EUR line is added as pounds (A10) | The transaction-date rate on each foreign line (FRS 102 section 30 and the matching FRS 105 section), the source of the rate, monetary items retranslated at the closing rate, exchange gains and losses to the profit and loss account; until then, a warning on any line not in pounds |
| P3 | Payroll RTI | Payroll lines post gross, deductions and net (GLS3); no RTI | Full Payment Submission and Employer Payment Summary figures from the payroll lines, checked against the PAYE control account; whether Submit files RTI to HMRC is a decision for `PLAN_MICRO_PAYROLL.md` |

Each task follows part I's rules: report before reject, Company books carry double entry, the engine matches the workbook, every check is breakable, and a schema change states its version and its migration.

## 3. UK public sector buyers: the standards on vendors

What a UK public sector buyer looks for before it buys software from a supplier. Each row needs its state checked and a task where it is not met.

| Requirement | What it asks | Source |
| --- | --- | --- |
| Supplier registration on the Central Digital Platform | Core supplier information registered and shared before a procurement under the Procurement Act 2023 | find-tender.service.gov.uk; Central Digital Platform guidance, May 2026 |
| Not excluded or excludable | The Procurement Act 2023's exclusion grounds (for example fraud, tax non-compliance, poor performance) | Procurement Act 2023 Schedules 6 and 7 |
| G-Cloud 15 (Crown Commercial Service, RM1557.15) | The route for cloud software (SaaS) to central and local government; runs 6 August 2026 to 5 February 2028; a supplier applies when a framework opens | gca.gov.uk/agreements/RM1557.15 |
| Cyber Essentials, or Cyber Essentials Plus | Required by central government, its agencies and NHS bodies where relevant and proportionate; renewed every year of the contract | PPN 014 |
| UK GDPR and the Data Protection Act 2018 | A controller and processor agreement, a data protection impact assessment, data held in the UK or with adequate safeguards, ICO registration | ICO |
| Accessibility | WCAG 2.2 AA and an accessibility statement (Public Sector Bodies Accessibility Regulations 2018 for the buyer's own services; buyers ask the same of suppliers) | gov.uk accessibility requirements |
| NCSC Cloud Security Principles | The 14 principles a buyer assesses a cloud service against | ncsc.gov.uk |
| ISO/IEC 27001 | Often asked, not mandatory | buyer's tender |
| Carbon reduction plan | Contracts over £5 million a year (PPN 06/21, now under the Procurement Act guidance) | gov.uk |
| Modern slavery statement | Suppliers with turnover of £36 million or more | Modern Slavery Act 2015 s54 |
| Financial standing, insurance, payment terms | Accounts, professional indemnity and cyber insurance, prompt payment of subcontractors | buyer's tender |

Not yet checked: which of these DIY Accounting Limited meets today (Cyber Essentials, ICO registration, the insurance held), and whether G-Cloud 15 is still open to new suppliers.

## 4. Tasks

The tasks follow when the operator brings this plan onto the board.
