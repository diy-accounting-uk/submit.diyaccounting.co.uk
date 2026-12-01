<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl against accounting standards, part II

**Status**: every task (PII1 to PII21) is a row on `NEXT.md` (operator, 2026-11-30: board all of part II; PII13 to PII21 plan the ledger work that `PLAN_MICRO_PAYROLL.md`, `PLAN_SELF_ASSESSMENT.md` and `PLAN_AMENDED_ACCOUNTS.md` need); section 4 holds the briefs the rows cite. Wave set cairn (`PLAN_WAVE_SET_CAIRN.md`) carries the boarded rows; on 2026-12-01 the operator split off wave set cascade (`PLAN_WAVE_SET_CASCADE.md`), and its rows, PII10, PII21, GAP6 to GAP11, GAP17, GAP18 and PII12c, are off `NEXT.md` and tracked there, with their briefs here and in that plan. The operator answered the decisions on 2026-11-30: journals reach the Ltd workbook too; the ledger may carry other currencies while the spreadsheets and diya-gl.co.uk use pounds only; and the book holds employee identity for payroll. It follows `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS.md`, which carries GLS2 to GLS20. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## Operator assertions (verbatim)

> Start PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md which stay off the board and include:
> - accruals and prepayments: today an in-year journal reaches no report, and GLS5 only warns about it;
> - foreign-currency translation;
> - payroll RTI;
>
> For "UK government standards for accounting software" - I mean standards for allowing a system to be purchased by a government procurement department, their standards on vendors. Can we say we are GAAP? If not part II will consider making use gap.

> For the part II stuff, I only want to bring the software up to a standard matching the what the government may procure as a quality yardstick, I am not trying to position diy accounting to sell to government. (operator, 2026-11-30)

> We need to plan the diya-gl schema, library, and website changes needed to support PLAN_MICRO_PAYROLL.md and also if any PLAN_SELF_ASSESSMENT.md now and add them to PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md and the board (operator, 2026-11-30; amended accounts added to the same scope the same day)

## Goals

1. A company's accounts that DIY Accounting prepares from a DIYA-GL book meet UK GAAP (FRS 105 for a micro-entity, FRS 102 Section 1A for a small company), and the product can say so, with the evidence for each requirement.
2. The three constructs below are present in diya-gl code, each with its tests.
3. Submit and the spreadsheets meet the product standards a UK public sector buyer applies to software, used as a quality yardstick: each standard is listed with its state and the work to meet it. Selling to the public sector is not a goal (operator, 2026-11-30).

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
| P2 | Foreign-currency translation | A diya-gl/2 book warns on a line not in pounds (`book-currency-not-gbp`, `app/lib/book-checks.js` line 573); a diya-gl/3 book refuses one (`app/lib/diya-gl-schema.js` line 292). No line carries a rate | The transaction-date rate on each foreign line (FRS 102 section 30 and the matching FRS 105 section), the source of the rate, monetary items retranslated at the closing rate, exchange gains and losses to the profit and loss account |
| P3 | Payroll RTI | Payroll lines post gross, deductions and net (GLS3); no RTI | Full Payment Submission and Employer Payment Summary figures from the payroll lines, checked against the PAYE control account; whether Submit files RTI to HMRC is a decision for `PLAN_MICRO_PAYROLL.md` |
| P4 | The payroll ledger for micro payroll | A payroll line carries gross pay, income tax, employee NI, employer NI and net pay; `payrollPostings` credits PAYE 2400 and net wages 2150; the Payslips workbook's student loan column is written as 0 because the book has no field | Pay-run fields for student and postgraduate loans, pensions, statutory payments and their recovery, payrolled benefits, salary sacrifice and the pay period; the accounts and postings for them; checks that a pay run balances, that year-to-date figures agree and that an EPS matches the book; the employee register fields RTI needs; the diya-gl.co.uk forms, spec and example |
| P5 | Self Assessment from the book | The SE workbook computes SA103S and SA103F, and the book holds the business details, the basis period and the transition profit; losses brought forward are fixed at 0 (`app/lib/calculators/se.js` line 1310) | A loss brought forward and the loss to carry forward in the self-employment section, rolled into the next year's book |
| P6 | Revised filings in the book | The filings register (`app/lib/diya-gl-filings.js`) refuses a second filing of the same kind and period (line 182), so revised accounts or an amended Company Tax Return cannot be recorded; an accounts filing locks every line of its period | A filing that revises an earlier one, the filed figures kept with each accounts filing, and corrections inside a revised period, or a prior period adjustment in the next year |

Each task follows part I's rules: report before reject, Company books carry double entry, the engine matches the workbook, every check is breakable, and a schema change states its version and its migration.

## 3. The public sector yardstick for software quality

The standards a UK public sector buyer applies to the software itself, used here as the bar Submit and the spreadsheets should meet. The supplier steps of a sale (registration, frameworks, tender documents) are out of this plan.

| Standard | What it asks of the software | Source |
| --- | --- | --- |
| Cyber Essentials controls | The five technical controls: firewalls, secure configuration, security update management, user access control, malware protection | NCSC Cyber Essentials requirements |
| NCSC Cloud Security Principles | The 14 principles a buyer assesses a cloud service against | ncsc.gov.uk |
| UK GDPR and the Data Protection Act 2018 | Controller and processor terms, a data protection impact assessment, data held in the UK or with adequate safeguards | ICO |
| Accessibility | WCAG 2.2 AA and an accessibility statement | gov.uk accessibility requirements |
| ISO/IEC 27001 Annex A controls | A reference set of security controls, read as a checklist | ISO/IEC 27001:2022 |

Known on 2026-11-30: DIY Accounting Limited is registered with the ICO (fee paid April 2026), and Submit publishes an accessibility statement that claims WCAG 2.2 AA.

## 4. Tasks

### 4.1 Facts the tasks share

- **The Ltd workbook has no journal input and no accruals or prepayments rows.** `app/templates/ltd/Financialaccounts.xlsx` has the sheets OpenAccounts, TrialBalance, MnthP&L, PubP&L, PubBalSht, PubNotes, Report, CorporationTax, CT600, WagesInterface, Stock and Admin. Its trial balance is opening balances plus the sales, purchases, bank and payroll workbooks plus the fixed asset schedule, stock, hire purchase, dividends and share issues (`buildTrialBalance`, `app/lib/calculators/ltd.js` line 1602, mirrors it). Part I's rule is that the engine matches the workbook, so the workbook takes journals too (PII3; operator, 2026-11-30).
- **Where a journal line stops today.** `reasonApart` (`app/lib/posting-rules.js` line 278) lists an in-year journal line apart at line 281 ("no calculator row reads it"); only an opening line (`OB-`) posts. `book-journal-reaches-no-report` (`app/lib/book-checks.js` line 549) warns on each one.
- **Journals already exist as data.** `addJournalEntry` (`app/lib/diya-gl-edits.js` line 479) writes a balanced entry with a reason and an entry type (`ENTRY_TYPES` line 451: standard, adjusting, recurring, reclassifying, other); `reverseEntry` (line 574) writes the mirror, with `diya-gl:reversesEntry` and an optional `postingDate`.
- **The Company chart has no accruals or prepayments account.** `COMPANY_PLACEMENTS` (`app/lib/account-classes.js` line 116) has debtors 1300, long-term debtors 1400, trade creditors 2100, net wages 2150, dividends 2160, VAT 2200, PAYE 2400 and 2410, corporation tax 2300, directors' loan 2500, long-term creditors 2600. FRS 105 lets prepayments and accrued income sit in debtors and accruals and deferred income in creditors, so new accounts need not add published lines.
- **Currency today.** The lines schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json` line 79) has `amountCurrency` and no rate field. XBRL GL's multi-currency module names the fields a translation needs: `amountOriginalAmount`, `amountOriginalCurrency`, `amountOriginalExchangeRate`, `amountOriginalExchangeRateDate`, `amountOriginalExchangeSource`.
- **Payroll today.** A payroll line carries `diya-gl:employeeID`, `grossPay`, `incomeTax`, `employeeNI`, `employerNI` and `netPay`. `payrollPostings` (`app/lib/posting-rules.js` line 244) debits wages and employer's NI and credits PAYE (account 2400, line 85) and net wages (2150). The book holds no National Insurance number, tax code, NI category letter, pay frequency, year-to-date figures, student loan or pension, which a Full Payment Submission needs. `PLAN_MICRO_PAYROLL.md` builds RTI filing in Submit; part II gives it the book's figures.
- **The employee register today.** `employees` in the book schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-book-v3.schema.json` line 223) holds `employeeID`, `name`, `role`, `grossPay`, `payFrequency` (weekly, fortnightly, four-weekly, monthly), `taxCode`, `niCategory`, `startDate` and `isDirector`; `entityInformation` holds `diya-gl:nino` for a sole trader (line 108 onward); the book holds `payeDue` (line 380) and `employmentAllowance` (line 848). The Payslips workbook has a student loan column that the engine writes as 0 (`app/lib/calculators/ltd.js` line 859, `app/lib/calculators/se.js` line 1693; `PAYE_SCHEDULE_MONTH_TAB_CELLS`, `app/lib/payslips-layout.js` line 203). The diya-gl.co.uk payroll form is in `web/diya-gl.co.uk/public/products/ltd-forms.js` (line 686); the spec page is built by `app/bin/build-diya-gl-spec.js`.
- **Where employee identity lives.** A Full Payment Submission needs each employee's National Insurance number, date of birth, address and gender. The book holds them, so the book is complete on its own for RTI and every copy of it carries that personal data (operator, 2026-11-30). PII13's design and `PLAN_MICRO_PAYROLL.md` PR2 build on that; PR2 states how Submit and the book handle the personal data (who can open a book, retention, an accountant's copy).
- **What Self Assessment reads from the book.** `PLAN_SELF_ASSESSMENT.md` SA5b takes SA103S and SA103F from the book; the box map is `app/data/hmrc/sa103-mtd-mapping.json`, and every computed box reads the SE workbook's SE Short and SE Full sheets. The book holds the business details (`entityInformation`), the basis of accounting, the allowances, the adjustments and the basis period with the transition profit (`tax.selfEmployment`, schema line 929). The only figure the return needs that the book cannot hold is a loss: `lossesBroughtForward` and `lossToCarryForward` are constants of 0 (`app/lib/calculators/se.js` lines 1310 and 1311), which feed SE Full O199 (box 74) and box 80. SA105 property figures come from `app/lib/derivations/uk-property.js`, whose elections stay on the page (line 15). The SA103F balance sheet (boxes 83 to 99) is optional and needs nothing here.
- **Revised filings today.** `recordFiling` (`app/lib/diya-gl-filings.js` line 167) refuses a filing of the same kind whose period overlaps an earlier one (line 182); `FILING_KINDS` is vat, accounts and ct600 (line 18); only a VAT filing keeps its figures (line 175). An accounts filing locks every line dated in its period (line 10), and `reverseEntry` dates a locked line's reversal in a period still open. `PLAN_AMENDED_ACCOUNTS.md` AA20 and AA35 are copy on the spreadsheets site and the DIYA-GL app; they change no schema or library code, and part II needs nothing beyond them for copy.
- **Gates in spreadsheets.** `npm test` (the router) with its `VERDICT` line; a workbook change also regenerates the packages and passes the reconciliation (the `orient-spreadsheets` and `excel` skills). Gates in submit: `npm test`, `cd mcp && npm test`, `npx eslint` and `npx prettier --check` on each changed file.

### 4.2 The task table

| Label | Task | Waits on | Class | Model | Size | Repository |
| --- | --- | --- | --- | --- | --- | --- |
| PII1 | Design: journal postings, the accruals and prepayments accounts, reversal | nothing | machine-only | Opus | 1 file | submit (this plan) |
| PII2 | The engine posts in-year journals to the trial balance | PII1 | machine-only | Sonnet | ~8 files | spreadsheets |
| PII3 | The Ltd workbook takes journals and the new accounts | PII1 | machine-only | Sonnet | ~6 files | spreadsheets |
| PII4 | An accrual or prepayment reverses on the first day of the next period | PII2 | machine-only | Sonnet | ~5 files | spreadsheets |
| PII5 | Submit files the journals' figures | PII2 released to npm | machine-only | Sonnet | ~6 files | submit |
| PII6 | Foreign lines carry their original amount and rate | nothing | machine-only | Sonnet | ~6 files | spreadsheets |
| PII7 | Year-end retranslation and exchange differences | PII6, PII2 | machine-only | Opus | ~6 files | spreadsheets |
| PII8 | PAYE due by tax month, reconciled to the PAYE account | nothing | machine-only | Sonnet | ~4 files | spreadsheets |
| PII9 | GAAP evidence register: each FRS 105 and FRS 102 Section 1A requirement against the code | nothing | machine-only | Opus | 1 file | submit (this plan) |
| PII10 | The product states its UK GAAP claim | PII9, PII2, PII5 | machine-only | Sonnet | ~4 files | submit |
| PII11 | Yardstick gap list: Submit and the spreadsheets against each standard in section 3 | nothing | machine-only | Sonnet | 1 file | private |
| PII12 | Close the gaps PII11 finds, and publish the security and data protection record | PII11 | machine-only | Opus | ~3 files | private, submit |
| PII13 | Design: the payroll ledger fields, accounts, postings and checks | nothing | machine-only | Opus | 1 file | submit (this plan) |
| PII14 | The pay-run fields, payroll accounts and postings, and the register fields | PII13 | machine-only | Sonnet | ~10 files | spreadsheets |
| PII15 | Payroll checks: a pay run balances, year-to-date agrees, an EPS matches the book | PII14, PII8 | machine-only | Sonnet | ~5 files | spreadsheets |
| PII16 | The employee identity fields in the book | PII14 | machine-only | Sonnet | ~4 files | spreadsheets |
| PII17 | diya-gl.co.uk: the payroll forms, the spec page and an example pay run | PII14 | machine-only | Sonnet | ~5 files | spreadsheets |
| PII18 | Losses brought forward and carried forward in the self-employment section | nothing | machine-only | Sonnet | ~5 files | spreadsheets |
| PII19 | A filing that revises an earlier one, and the filed figures of an accounts filing | nothing | machine-only | Sonnet | ~5 files | spreadsheets |
| PII20 | Corrections inside a revised period, or a prior period adjustment | PII19, PII2 | machine-only | Opus | ~6 files | spreadsheets |
| PII21 | Submit records a revised filing in the book | PII19 released to npm | machine-only | Sonnet | ~4 files | submit |

### 4.3 Briefs

#### PII1. Design: journal postings, the accruals and prepayments accounts, reversal

- **Repository**: submit (this plan's section 5); reads spreadsheets.
- **Do**: decide and write: (1) the posting rule for an in-year journal line (each line posts its own `debitCreditCode` and `amount` to its `accountMainID`, which must be declared in the chart); (2) two Company accounts and their numbers, classes and placements: prepayments and accrued income (asset, inside debtors for FRS 105, its own FRS 102 concept `PrepaymentsAccruedIncome` or inside debtors), accruals and deferred income (liability, inside creditors within one year for FRS 105, `AccrualsDeferredIncome` for FRS 102); (3) which trial balance and published rows each account reaches, in the engine and in the workbook; (4) how an accrual or prepayment is marked for reversal (an `entryType` value or a field such as `diya-gl:reverseOn`), with the schema version and migration; (5) which checks change (`book-journal-reaches-no-report` becomes a check that a journal line posts to a declared account); (6) the roll forward (`rollForward`, `app/lib/diya-gl-roll-forward.js` line 484) of the new balances. Cite each FRS paragraph checked against the standard's text.
- **Achieves**: one design that PII2 to PII5 build from, so the engine, the workbook and Submit agree.

#### PII2. The engine posts in-year journals to the trial balance

- **Repository**: spreadsheets. **Saved book**: figures change only in books that hold in-year journal lines.
- **Do**: per PII1: remove the in-year journal exclusion in `reasonApart` (`app/lib/posting-rules.js` line 281) and add the journal posting rule; carry journal movements into `buildTrialBalance` (`app/lib/calculators/ltd.js` line 1602) and the statements; add the two accounts to `COMPANY_PLACEMENTS` (`app/lib/account-classes.js` line 116) and to `accountsFacts` (`app/lib/accounts-facts.js` line 86); change `journalReachesNoReportWarning` (`app/lib/book-checks.js` line 549) per PII1; `trialBalance` in `app/lib/book-queries.js` (line 281) shows the journal lines.
- **Tests**: a Company example with an accrual journal: the trial balance balances, the accrual reaches creditors and the expense, and every existing Ltd example's figures are unchanged. Each new check flips when one input is corrupted.
- **Achieves**: the accrual basis for company accounts in the DIYA-GL book, the gap section 1 names first.

#### PII3. The Ltd workbook takes journals and the new accounts

- **Repository**: spreadsheets (package pipeline). The operator chose that the workbook takes journals too, so spreadsheet and book customers get the same figures and the engine keeps matching the workbook (2026-11-30).
- **Do**: per PII1: add the journal input and the two accounts' rows to `app/templates/ltd/Financialaccounts.xlsx` (TrialBalance, and PubBalSht and PubNotes where PII1 places them), by the `excel` skill's methods; regenerate the ltd packages; the engine's figures equal the workbook's for the PII2 example.
- **Tests**: the reconciliation of the engine against the regenerated workbook on every Ltd example and on the accrual example.
- **Achieves**: spreadsheet customers get the same accruals as book customers, and the engine still matches the workbook.

#### PII4. An accrual or prepayment reverses on the first day of the next period

- **Repository**: spreadsheets.
- **Do**: an entry marked per PII1 writes its reversal dated the first day of the next period, through `reverseEntry` (`app/lib/diya-gl-edits.js` line 574) with `postingDate`; the roll forward carries a reversal that falls in the new year; a check warns on a marked entry with no reversal.
- **Tests**: a year-end accrual reverses on day one of the next year, and the next year's expense nets to the actual invoice.
- **Achieves**: the standard year-end accrual cycle without a second manual entry.

#### PII5. Submit files the journals' figures

- **Repository**: submit.
- **Do**: pin the diya-gl release carrying PII2; `npm run bundle:books`; the accounts forms read the new lines from `accountsFacts` (`app/services/microEntityAccountsFromResults.js` line 56, `app/services/smallCompanyAccountsFromResults.js` line 80); the iXBRL carries the FRS 102 concepts PII1 chooses; the MCP book tools offer a journal entry with an accrual flag (`mcp/lib/book-tools.js`), with its hosted override and tests.
- **Tests**: the accounts journey on the simulator lane with an accrual; the iXBRL validator.
- **Achieves**: accruals reach a filed set of accounts.

#### PII6. Foreign lines carry their original amount and rate

- **Repository**: spreadsheets. **Saved book**: a schema minor change; no existing book changes.
- **Scope** (operator, 2026-11-30): the DIYA-GL ledger may hold lines in another currency; the spreadsheet packages and diya-gl.co.uk use pounds only. Every report, package writer and entry form keeps reading `amount`, which stays in pounds.
- **Do**: add `amountOriginalAmount`, `amountOriginalCurrency`, `amountOriginalExchangeRate`, `amountOriginalExchangeRateDate` and `amountOriginalExchangeSource` to the v3 lines schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json`); `amount` stays in pounds and equals the original amount times the rate, rounded to the penny; change the refusal at `app/lib/diya-gl-schema.js` line 292 to allow a line whose `amount` is in pounds and whose original fields are complete; a check for the arithmetic and for a missing rate source. The spreadsheet writers and diya-gl.co.uk's forms gain no currency field.
- **Tests**: a EUR invoice converts at its stated rate; a line with a rate and no source warns; existing books validate unchanged; a package written from a book with a EUR line carries the pounds amount only.
- **Achieves**: a foreign invoice recorded in the ledger at its transaction-date rate, with an audit trail of the rate, while the spreadsheets stay in pounds. The purpose is the ledger's variants for other countries: a ledger that holds other currencies is the base they build on (operator, 2026-11-30).

#### PII7. Year-end retranslation and exchange differences

- **Repository**: spreadsheets.
- **Do**: at the year end, monetary items held in another currency (a foreign bank account, foreign debtors and creditors still open) retranslate at the closing rate; the difference posts, in pounds, as a journal entry to an exchange gains and losses account in profit and loss; settled items post their realised difference the same way. Because the difference is a pounds journal, it reaches the Ltd workbook through PII2 and PII3 with no currency in the spreadsheet. Cite the FRS 102 section 30 and FRS 105 paragraphs.
- **Tests**: an open EUR debtor at a changed closing rate gives the expected exchange difference; a settled one gives its realised difference.
- **Achieves**: foreign balances on the balance sheet at the rate the standards require.

#### PII8. PAYE due by tax month, reconciled to the PAYE account

- **Repository**: spreadsheets.
- **Do**: from the payroll lines, the income tax, employee NI and employer NI due for each tax month (6th to the 5th), by employee and in total; the payments coded to HMRC PAYE in the bank; the PAYE account (2400) balance; a check that warns when the payments differ from what is due. A list, in the report, of what a Full Payment Submission needs that the book does not hold (National Insurance number, tax code, NI category letter, pay frequency, year-to-date figures, student loan, pension), for `PLAN_MICRO_PAYROLL.md` PR1.
- **Tests**: a Company example with two months of payroll and one late PAYE payment: the due figures, the difference and the warning.
- **Achieves**: an employer sees what PAYE is owed and whether it was paid, and the RTI build knows which fields the book must gain.

#### PII9. GAAP evidence register

- **Repository**: submit (this plan's section 6).
- **Do**: one row for each FRS 105 requirement that applies to a micro-entity's accounts (the accounting principles of Schedule 1 to the Small Companies Regulations 2008, the balance sheet and profit and loss formats, the notes a micro-entity gives, the measurement rules) and each FRS 102 Section 1A requirement for a small company. For each: met (with the file and line in spreadsheets or submit), not met (with the task that adds it), or not applicable (with the reason). Read each paragraph from the standard's text, not from memory.
- **Achieves**: the evidence behind the claim "prepared under FRS 105 or FRS 102 Section 1A", and the full list of gaps beyond P1 to P3.

#### PII10. The product states its UK GAAP claim

- **Repository**: submit.
- **Do**: when PII9 shows every requirement met, put the claim on the accounts pages, the guide and the MCP descriptions, in the wording of section 1 and with a link to the evidence. Welsh text in `i18n/cy.toml` and `npm run build:welsh`.
- **Tests**: the page tests and the Welsh proof.
- **Achieves**: a claim a customer, an accountant or a buyer can rely on.

#### PII11. Yardstick gap list

- **Repository**: private (`../private.diyaccounting.co.uk/engineering/QUALITY_YARDSTICK.md`).
- **Do**: for each standard in section 3, the state of Submit and of the spreadsheets site today, the evidence (file and line, AWS setting, page) and the gap: the five Cyber Essentials controls across the AWS accounts, the build and the operator's devices; the 14 NCSC Cloud Security Principles; UK GDPR (processor terms, a DPIA, where data is held: AWS eu-west-2 and the backup account); WCAG 2.2 AA against the accessibility statement; ISO/IEC 27001 Annex A as a checklist. Security findings stay in the private repository.
- **Achieves**: a ranked list of what the software lacks against the yardstick.

#### PII12. Close the gaps and publish the record

- **Repository**: private, and `submit:web/public/security.html` for the public parts.
- **Do**: one fix or board row per gap from PII11, highest risk first; a self-assessment against the NCSC's 14 principles with the evidence for each; controller and processor terms and a DPIA for Submit; the public parts on the security page.
- **Achieves**: the software meets the yardstick, and the evidence is written down.

#### PII13. Design: the payroll ledger fields, accounts, postings and checks

- **Repository**: submit (this plan's section 7); reads spreadsheets and HMRC's current RTI guidance.
- **Do**: decide and write: (1) the pay-run line fields: student loan and postgraduate loan deductions, employee and employer pension contributions (relief at source or net pay), statutory sick, maternity, paternity, shared parental and adoption pay, the statutory pay recovered, payrolled benefits in kind (mandatory from 6 April 2027), salary sacrifice, the tax month or pay period, and the tax code basis (cumulative, or week 1 or month 1), with their XBRL GL or `diya-gl:` names; (2) the accounts and postings: a pension liability and an employer pension expense, the student loans inside PAYE 2400, the statutory pay recovery and the employment allowance reducing PAYE due, and the change to `payrollPostings` (`app/lib/posting-rules.js` line 244); (3) the register fields RTI needs that are not identity: leaving date, student loan plan, postgraduate loan, pension scheme and membership, director's NI method; (4) the checks of PII15; (5) the schema version (a v3 minor change; no existing book changes) and the Payslips workbook's student loan column, which the book then fills. `PLAN_MICRO_PAYROLL.md` PR2 builds on this design.
- **Achieves**: one ledger design that the pay calculation, the RTI writers and the book postings (PR3, PR4, PR6) share.

#### PII14. The pay-run fields, payroll accounts and postings, and the register fields

- **Repository**: spreadsheets. **Saved book**: a v3 minor change; existing books validate unchanged.
- **Do**: per PII13: the new fields in `diya-gl-lines-v3.schema.json` and the register fields in `diya-gl-book-v3.schema.json` (line 223); the new accounts in the Company and self-employed charts (`app/lib/account-classes.js`); `payrollPostings` posts them; the engine writes the student loan column of the Payslips workbook from the book in place of 0 (`app/lib/calculators/ltd.js` line 859, `app/lib/calculators/se.js` line 1693); the payroll edits (`app/lib/diya-gl-edits-ltd.js`) take the new fields.
- **Tests**: a pay run with a student loan, a pension and statutory sick pay posts and balances; the Payslips reconciliation passes with the student loan column filled; every existing example's figures are unchanged.
- **Achieves**: the book holds every figure a micro payroll pay run produces, so PR6 posts a pay run in full.

#### PII15. Payroll checks

- **Repository**: spreadsheets.
- **Do**: checks that each pay run balances (gross pay equals net pay plus every deduction), that each employee's year-to-date figures agree with the pay runs of the tax year, and that the EPS figures (statutory pay recovered, the employment allowance, CIS deductions suffered by a company) match the book; built on PII8's PAYE reconciliation.
- **Tests**: each check flips when one input is corrupted.
- **Achieves**: a pay run filed by RTI and the book cannot disagree unnoticed.

#### PII16. The employee identity fields in the book

- **Repository**: spreadsheets. The book holds employee identity (operator, 2026-11-30).
- **Do**: National Insurance number, date of birth, address and gender in the employee register, with their patterns; the book check that an employee paid through RTI has them.
- **Tests**: a register with the fields validates; a malformed NI number is refused.
- **Achieves**: a book that carries everything an FPS needs.

#### PII17. diya-gl.co.uk: the payroll forms, the spec page and an example pay run

- **Repository**: spreadsheets (`web/diya-gl.co.uk`).
- **Do**: the payroll form (`web/diya-gl.co.uk/public/products/ltd-forms.js` line 686, and the self-employed form) takes the PII14 fields; the spec page built by `app/bin/build-diya-gl-spec.js` lists them and the new checks; an example book with a pay run that uses them (`web/diya-gl.co.uk/public/examples.js`).
- **Tests**: a browser test of the form; the spec build's test.
- **Achieves**: a person or a developer sees and enters the new payroll figures on the site.

#### PII18. Losses brought forward and carried forward in the self-employment section

- **Repository**: spreadsheets. **Saved book**: a v3 minor change.
- **Do**: `lossesBroughtForward` in `tax.selfEmployment` (schema line 929) feeds the constant at `app/lib/calculators/se.js` line 1310 (SE Full O199, SA103F box 74, and SA103S); the loss to carry forward (line 1311, box 80) is computed; the roll forward (`app/lib/diya-gl-roll-forward.js` line 409) writes it as the next year's `lossesBroughtForward`, as it carries `transitionProfitBroughtForward` (line 422).
- **Tests**: a loss year rolls forward and the next year's profit is reduced by it in box 74; the reconciliation against the SE workbook with the loss entered.
- **Achieves**: `PLAN_SELF_ASSESSMENT.md` SA5b takes every SA103 figure from the book, losses included.

#### PII19. A filing that revises an earlier one, and the filed figures of an accounts filing

- **Repository**: spreadsheets. **Saved book**: a v3 minor change.
- **Do**: `recordFiling` (`app/lib/diya-gl-filings.js` line 167) accepts a filing of the same kind and period when it names the filing it revises (`revises`, the earlier filing's reference and filed date), for accounts and ct600; `filingsOf` (line 50) and the lock read the latest filing of a period; an accounts filing keeps the filed figures (`accountsFacts`) as `figures`, as a VAT filing keeps its boxes; `describeFiling` names a revision.
- **Tests**: revised accounts record against the original; a revision that names no earlier filing is refused; the lock follows the revision.
- **Achieves**: the book records revised accounts and an amended Company Tax Return, with what was filed each time.

#### PII20. Corrections inside a revised period, or a prior period adjustment

- **Repository**: spreadsheets.
- **Do**: decide and build the two routes the standards allow: (1) revised accounts: the customer opens a filed period for revision, correcting journal lines dated in it carry `diya-gl:revisesFiling`, and recording the revised filing (PII19) locks the period again; (2) a prior period adjustment: an entry type that corrects a material error in the next year's accounts and restates the comparatives (FRS 102 section 10; the FRS 105 paragraphs checked from the text). The checks warn on a revision period left open.
- **Tests**: a correction in a revised period reaches the revised accounts; a prior period adjustment restates the comparatives and leaves the filed period locked.
- **Achieves**: the figures behind `PLAN_AMENDED_ACCOUNTS.md`'s revised accounts come from the book, not from typed corrections.

#### PII21. Submit records a revised filing in the book

- **Repository**: submit.
- **Do**: pin the diya-gl release carrying PII19; when Submit files revised accounts (`PLAN_AMENDED_ACCOUNTS.md`, the amend journeys) or an amended Company Tax Return, the filing it records in the book (the books page's filing link, GLS14) names the filing it revises; the MCP book tools show the revision.
- **Tests**: the amend journey on the simulator lane records a revision in the book.
- **Achieves**: the book's register matches what Companies House and HMRC hold after an amendment.

## 5. Design: journal postings, the accruals and prepayments accounts, and reversal (PII1)

Read on spreadsheets `main` at `a0be4c32a`. The standards were read from the FRC's own text: FRS 105 (September 2024) and FRS 102 (September 2024), as published on frc.org.uk. The balance sheet formats were read from Schedule 1 to the Small Companies and Groups (Accounts and Directors' Report) Regulations 2008 (SI 2008/409) on legislation.gov.uk. Code paths are in spreadsheets unless they start `submit:`.

### 5.1 What the standards require

- **The accrual basis.** FRS 105 paragraph 2.24: "A micro-entity shall prepare its financial statements using the accrual basis of accounting. On the accrual basis, items are recognised as assets, liabilities, equity, income or expenses when they satisfy the definitions and recognition criteria for those items." FRS 102 paragraph 2.48 says the same of any entity, "except for cash flow information". (Section 1 of this plan cites FRS 102 paragraph 2.36. That paragraph is about the potential to produce economic benefits; the accrual basis is 2.48.)
- **A micro-entity shows both items as lines of their own.** FRS 105 paragraph 4.3 requires one of the formats in Section C of Part 1 of Schedule 1. Both formats list "Prepayments and accrued income" after current assets (Format 1 item D) and "Accruals and deferred income" after provisions (item J). Schedule 1 paragraph 1(1A) makes Section C's items "the only items which must be shown" for a micro-entity. Paragraph 4(2) lets directors combine only "items to which Arabic numbers are given in any of the formats set out in Section B". Section C's items carry letters only, and its one note covers creditors in Format 2. So a micro-entity's accounts show prepayments outside current assets and accruals as their own line. FRS 105 gives no other position.
- **A small company may fold them into debtors and creditors.** FRS 102 paragraph 1A.12 requires a balance sheet under Part 1 of Schedule 1, and paragraph 1AA.1 lists the three ways: the formats as set out, an abridged balance sheet, or an adapted one. Section B note (6) says prepayments and accrued income "may alternatively be included under item C.II.3", inside debtors. Note (7) says accruals and deferred income "may be shown under item J or included under item E.4 or H.4, or both". Note (8) says net current assets must take prepayments into account "wherever shown".
- **The concepts.** The FRC taxonomy's 2026 concept list (`app/data/frc-taxonomy/2026.json`) holds `PrepaymentsAccruedIncome`, `PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal`, `AccruedLiabilities`, `AccruedLiabilitiesDeferredIncome` and `AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal`. It has no `AccrualsDeferredIncome`.
- **Reversal** is a bookkeeping method. No FRS 105 or FRS 102 paragraph governs it.

**Corrections to section 4.** Two statements there do not hold, and the tasks follow this section instead:

1. Section 4.1 says FRS 105 lets prepayments and accrued income sit in debtors and accruals and deferred income sit in creditors. It does not: the micro-entity formats show both as lines of their own (above). The small company formats allow it.
2. The PII1 brief names the FRS 102 concept `AccrualsDeferredIncome`, which the taxonomy does not have.

### 5.2 The posting rule for an in-year journal line

- **The rule.** A posted journal line that is not an opening line posts its own `debitCreditCode` and `amount` to its own `accountMainID`. `postingsOf` (`app/lib/posting-rules.js` line 293) sends an `OB-` line to `openingPostings` (line 257) as today, and any other journal line to a new `journalPostings`. `reasonApart` (line 278) drops the in-year exclusion at line 281. `POSTING_RULES` (line 128) gains an "in-year journal" entry.
- **The accounts a journal may not post to.** Some accounts get their year's figure from a register, and a journal on them would double count or go unread:
  - the fixed asset cost accounts 0000 to 0040, fixed asset purchases 5900 and disposals 4006 (the asset schedule);
  - stock 1100 (the stock count);
  - the bank accounts 1200 to 1230 (the bank sheets: `ltdBankClosings`, `app/lib/diya-gl-roll-forward.js` line 202, closes each from its sheet);
  - corporation tax 2300 (the computation);
  - share capital 3000 (the share register).

  A journal line on one of them is listed apart with that reason (report before reject), and `addJournalEntry` (`app/lib/diya-gl-edits.js` line 479) refuses to write one.
- **The month.** A journal line lands in the month of its `postingDate`, counted from the period start. Profit and loss rows take it in that month's figure, so the management profit and loss shows it. Balance sheet rows take it in the closing balance.
- **The trial balance row of each account** is the row that already takes that account. The engine builds it from the tables it keeps:

| Accounts | Trial balance row |
| --- | --- |
| Sales 4000, 4001, 4002, 4003, 4004, 4005 | 53, 54, 55, 56, 57, 81, through `SALES_ANALYSIS_COLUMNS` (`app/lib/calculators/ltd.js` line 67) |
| Purchases (`LTD_PURCHASE_CODE_MAP`, `app/lib/scenario-extractor.js` line 27) | the row its `PURCHASE_ANALYSIS_COLUMNS` column fills (ltd.js line 68): 60 to 62, 65, 66, 68 to 80, 84, 85, 90; 5800 and 5803 both 80 |
| Trade debtors 1300, long-term debtors 1400 | 20, 37 |
| 2100, 2150, 2160, 3200, 2410, 2200, 2400 | 28, 29, 30, 31, 32, 33, 34 |
| 2500, 2600, 3100, 3300 | 39, 40, 43, 44 |
| New 1350 and 2350 (section 5.3) | 21 and 27 |

- **Where the engine changes.** `buildTrialBalance` (ltd.js line 1602) adds the journal movements, by row and month, into `monthly` (line 1713) and the closing rows. So does its attribution twin (the `unionOf` trial balance from line 2404). `trialBalance` in `app/lib/book-queries.js` (line 281) needs no change of its own: it posts through `postingsOf`.
- A sole trader book keeps its journal lines apart as today. Part II's accrual claim is for Company accounts (section 1).

### 5.3 The two Company accounts

| | Prepayments and accrued income | Accruals and deferred income |
| --- | --- | --- |
| Number | 1350, between trade debtors 1300 and long-term debtors 1400 | 2350, between corporation tax 2300 and PAYE 2400 |
| Chart table, class, side | `assets`, asset, D | `liabilities`, liability, C |
| `OPENING_BALANCE_LINES` key (`app/lib/scenario-extractor.js` line 250) | `prepayments_accrued_income` | `accruals_deferred_income` |
| Trial balance row | 21 | 27 |
| Published balance sheet (PubBalSht) | row 14, after current assets (Format 1 item D) | row 32, after the creditors due after more than one year (item J) |
| FRS 105 line | `prepaymentsAccruedIncome`, concept `PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal`, outside current assets | `accrualsDeferredIncome`, concept `AccruedLiabilitiesNotExpressedWithinCreditorsSubtotal` |
| FRS 102 Section 1A | inside debtors (note (6)): `prepayments`, concept `PrepaymentsAccruedIncome`, added to the debtors total | inside creditors due within one year (note (7)): `accruals`, concept `AccruedLiabilities` with the within-one-year member |

- **Numbers.** Both numbers are free in the Company chart (`COMPANY_PLACEMENTS`, `app/lib/account-classes.js` line 116), in `OPENING_BALANCE_LINES` and in every example book.
- **Placements.** Each account joins `COMPANY_PLACEMENTS` and `OPENING_BALANCE_LINES`. The class table builds the Company balance sheet accounts from that table (account-classes.js line 290).
- **Trial balance rows 21 and 27.** Today they are the headings "Cash & Bank Receipts" and "CURRENT LIABILITIES", with no figures. Outside the row 91 audit sums (`SUM(D4:D90)` in each column), no formula in any sheet reads them, and the engine has no cell on either row. Inserting rows would move every cell the engine and the other sheets name.
- **PubBalSht rows 14 and 32** are empty. Net current assets (F22) becomes `E13 + E14 - E20`, as note (8) requires. Net assets (F33) becomes `F26 - F31 - F32`. The comparative columns (A, B) follow the same pattern from the trial balance's opening column.
- **The two regimes present the items differently.** FRS 105 has no other position, and FRS 102 allows the debtors and creditors placement. That placement is the one Submit's small company accounts already file (`submit:app/services/smallCompanyAccountsIxbrl.js` lines 86 to 93 and 485). Submit's micro-entity accounts already carry both items as optional headings (`submit:app/services/accountsIxbrlCommon.js` lines 193 and 194, with net current assets at line 1119).
- **`accountsFacts`** (`app/lib/accounts-facts.js` line 86) adds `prepaymentsAccruedIncome` (E14) and `accrualsDeferredIncome` (F32) to `frs105`, and both lines join `FRS_105_LINES` (account-classes.js line 68). It adds `prepayments` (E14, also inside `debtors`) and `accruals` (F32) to `frs102`.
- **What the accrual account covers.** It is for accruals and deferred income due within one year. Deferred income released over more than a year has no account here, and a book that needs one is a later task.

### 5.4 The workbook (Financialaccounts.xlsx)

- **A new sheet, Journals,** one row per journal line: date, reference, account (the book's number), debit, credit, reason, reverse on. Each row works out three figures: the trial balance row its account reaches (a lookup table on the sheet, holding the section 5.2 table), the month (1 to 12, from the date against the period start on Admin), and debit less credit.
- **The trial balance takes journals in each month's empty column.** Each month's block holds one empty column inside its closing sum: N, Y, AJ, AU, BF, BQ, CB, CM, CX, DI, DT and EE, and month one's closing is `O = SUM(D:N)`. No cell in those columns is used today. Each cell takes `SUMIFS` over the Journals sheet for its own row and month. The closing balances and the final column (EJ) then carry the journals with no other formula changed.
- **OpenAccounts** takes the two opening balances in its empty cells E17 (prepayments) and E27 (accruals). Its accuracy check (E37) adds `+E17-E27`, and trial balance D21 and D27 read them.
- **Rows 21 and 27** take the two accounts' labels. The package builder writes the book's in-year journal lines to the Journals sheet (PII3).

### 5.5 Marking an accrual or prepayment for reversal

- **The field.** A line that is to reverse carries `diya-gl:reverseOn`, the ISO date of its reversal. Every line of the entry (one `documentReference`) carries the same date, which falls after the entry's `postingDate`. `addJournalEntry` takes it as a parameter. For an entry dated on the last day of the period, the books page and the MCP tool offer the day after the period end. `entryType` stays the gl-cor kind of the entry (`adjusting` for an accrual).
- **Why a field and not an entry type.** A date says when to reverse. It also covers a reversal inside the year, such as a month-end accrual in a book kept monthly. XBRL GL's gl-usk module has elements named `reverse` and `reversingStdId` (the element list in `app/test/fixtures/xbrl-gl-2015-elements.json`). Their definitions were not read for this design, so the extension does not borrow their names.
- **The reversal.** It is a mirror written through `reverseEntry` (`app/lib/diya-gl-edits.js` line 574) with `postingDate` set to the `reverseOn` date.
  - A date inside the book's period is written when the entry is saved.
  - A date after the period end is written by the roll forward into the new year's lines. Its `diya-gl:reversesEntry` names the prior year's entry number. The opening journal carries the accrual's balance, so the reversal nets it against the expense, and the next year's invoice then lands in full.
- **Schema version diya-gl/4.**
  - **What it adds.** The lines schema v4 is v3 plus `diya-gl:reverseOn` (a date). The book schema v4 is v3 with the format version "diya-gl/4".
  - **Why a new version.** v3 is published and refuses an unknown field (`additionalProperties: false`, `diya-gl-lines-v3.schema.json` line 9), and Submit's pinned diya-gl 1.2.99 reads v2 and v3. An engine of that age also has no class for 1350 or 2350 and throws on an opening line it does not know (`openingPostings`). Today `schemaVersionOf` (`app/lib/app-resources.js` line 186) reads any book not marked "diya-gl/3" as v2, and a v4 book fails v2's schema (also `additionalProperties: false`). An older engine therefore refuses a v4 book at validation, before any figure.
  - **The migration.** v3 to v4 happens in memory, as v2 to v3 does (`app/lib/diya-gl-v3.js`). No data changes: a v3 book has no `reverseOn` line and no 1350 or 2350 balance, so its figures are the same. `SCHEMA_VERSIONS` (app-resources.js line 165) gains v4, `schemaVersionOf` maps "diya-gl/4", and the engine saves v4.
  - **Release order.** Submit pins a diya-gl release that reads v4 before any release writes it, as the bramble set does for v3.

### 5.6 Which checks change

- **`book-journal-reaches-no-report`** (`app/lib/book-checks.js` line 549) goes. In its place, **`book-journal-account-takes-journals`** warns on an in-year journal line on an account a register owns (section 5.2), naming the register.
- **`book-journal-reverse-date`** warns when an entry's lines carry different `reverseOn` dates, or when the date is not after the entry's `postingDate`.
- **`book-journal-reversal-written`** (PII4) warns when an entry's `reverseOn` falls inside the book's period and the book holds no line reversing it.
- `book-journal-balances` (line 516) and `book-journal-has-reason` (line 537) stay. Every new check flips when one input is corrupted, as part I's rule asks.

### 5.7 The roll forward

- `ltdOpeningEntries` (`app/lib/diya-gl-roll-forward.js` line 318) sets `prepayments_accrued_income` from trial balance EJ21 and `accruals_deferred_income` from minus EJ27, beside the trade debtors and creditors.
- `ensureAccounts` (line 455) declares 1350 or 2350 in the rolled chart when a balance is carried.
- The roll forward writes the reversals that fall in the new year (section 5.5).
- `rollForwardChecks` (line 692) adds that the rolled opening balances of 1350 and 2350 equal the prior year's closing ones.

### 5.8 What each task takes from this section

- **PII2:** sections 5.2, 5.3 (engine and `accountsFacts`), 5.5 (the schema v4 field, migration and validator) and 5.6. Its example book holds a year-end accrual and a prepayment.
- **PII3:** section 5.4, with PubBalSht and OpenAccounts as in section 5.3.
- **PII4:** the reversal in sections 5.5, 5.6 and 5.7.
- **PII5:** reads `prepaymentsAccruedIncome` and `accrualsDeferredIncome` into Submit's micro-entity headings, and `prepayments` and `accruals` into the small company debtors and creditors lines. The MCP journal tool takes `reverseOn`.

## 6. GAAP evidence register

Each requirement was read from the text: Schedule 1 to SI 2008/409 on legislation.gov.uk, and the FRS 105 and FRS 102 editions of September 2024. A requirement marked unread is one whose paragraph was not found in that text. Paths are in spreadsheets (commit a0be4c3) unless they start `submit:` (commit fcb21930c). Gaps that no task covers carry a G number. Section 6.3 lists them as rows to board.

The claim "prepared under FRS 105 or FRS 102 Section 1A" is not supported yet: M1, M2, M4, M8, M16 to M18, M21 to M23, M26 to M29 and M32 are not met for a micro-entity, and M11 is met in part, and S1 rests on every S row.

### 6.1 Micro-entity: FRS 105 and Schedule 1

34 rows: 16 met, 1 met in part, 15 not met, 2 not applicable.

| # | Requirement | Source | State | Evidence or task |
| --- | --- | --- | --- | --- |
| M1 | Accrual basis | Sch 1 para 14; FRS 105 2.24 | not met | Trade debtors and creditors post on the invoice (`app/lib/posting-rules.js` lines 194 and 212). An in-year journal reaches no report (line 281); `book-journal-reaches-no-report` only warns (`app/lib/book-checks.js` line 554). PII1 to PII5 |
| M2 | Going concern basis | Sch 1 para 11; FRS 105 3.3 | not met | The micro-entity form asks the director no going concern question. G1 |
| M3 | Consistent policies and format | Sch 1 paras 2 and 12 | met | One mapping from account to line (`app/lib/account-classes.js` line 68, `FRS_105_LINES`) |
| M4 | Prudence: realised profits only, liabilities and losses recognised | Sch 1 para 13 | not met | Depends on M21, M23 and M28 |
| M5 | Separate valuation, no set-off | Sch 1 paras 8 and 15 | met | Debtors and creditors are separate lines; an overdrawn directors' loan becomes a debtor (`app/lib/accounts-facts.js` line 93) |
| M6 | Opening balance sheet equals the prior closing one | Sch 1 para 15A | met | `ltdOpeningEntries` (`app/lib/diya-gl-roll-forward.js` line 318); check `app/products/ltd/checks/index.js` line 73 |
| M7 | Substance of transactions | Sch 1 para 9 | not applicable | A judgement the director makes when recording a line; no code decides it |
| M8 | Balance sheet format (Section C, items A to K) | Sch 1 para 1(1A); FRS 105 4.3 | not met | Built at `submit:app/services/accountsIxbrlCommon.js` line 1213. Prepayments and accrued income, accruals and deferred income, provisions and called up share capital not paid are typed on the form only (line 1194); no book field fills them. PII1, PII5; provisions G2 |
| M9 | Creditors within and after one year | FRS 105 4.4 | met | Account 2500 classed after one year (`app/lib/account-classes.js` line 158); check `app/lib/book-checks/ltd.js` line 450 |
| M10 | Profit and loss format (Section C, items A to H) | Sch 1 para 1(1A); FRS 105 5.3 | met | `submit:app/services/microEntityAccountsIxbrl.js` line 53; engine mapping `app/lib/account-classes.js` line 76 |
| M11 | Comparatives for every item | Sch 1 para 7; FRS 105 3.7 | met in part | Prior-year balance sheet from the opening balance (`submit:app/services/microEntityAccountsIxbrl.js` line 312). No prior-year profit and loss is derived and the employees note has no prior figure (line 338). G3 |
| M12 | No heading without a figure | Sch 1 para 5 | met | Optional headings print only when the year carries a figure (`submit:app/services/accountsIxbrlCommon.js` line 1213, `optionalRow`) |
| M13 | Micro-entity provisions statement | FRS 105 3.14; s.414(3) | met | `submit:app/services/accountsIxbrlCommon.js` line 323, printed above the approval (`submit:app/services/microEntityAccountsIxbrl.js` line 461) |
| M14 | Registered number, country, company type, office | FRS 105 3.13 | met | `submit:app/services/accountsIxbrlCommon.js` line 1092 |
| M15 | Average number of employees (s.411) | FRS 105 6.2 | met | `submit:app/services/microEntityAccountsIxbrl.js` line 338 |
| M16 | Advances, credits and guarantees to directors (s.413) | FRS 105 6.2 | not met | Opening, advanced, repaid, closing and conditions given (`submit:app/services/accountsIxbrlCommon.js` line 726). Amounts written off or waived and guarantees are missing. G4 |
| M17 | Financial commitments, guarantees and contingencies | Sch 1 para 57; FRS 105 6.2 | not met | No field in the builder or form. G5 |
| M18 | Off-balance sheet arrangements (s.410A) | FRS 105 6.2 | not met | No field in the builder or form. G5 |
| M19 | Fixed assets at cost | Sch 1 para 17; FRS 105 12.14 | met | Asset schedule at cost (`app/lib/calculators/ltd.js` line 501) |
| M20 | Depreciation over the useful life | Sch 1 para 18; FRS 105 12.17 | met | Charge at `app/lib/calculators/ltd.js` line 576; posting `app/lib/posting-rules.js` line 346 |
| M21 | Impairment of assets | Sch 1 paras 19 and 20; FRS 105 section 22 | not met | Only a specific bad debt write-off (`app/lib/account-classes.js` line 231); no fixed asset impairment or doubtful debt provision. G6 |
| M22 | Intangibles and goodwill amortised, life at most ten years | Sch 1 paras 21 and 22; FRS 105 13.10 and 13.11 | not met | Goodwill amortisation is an expense line only (`app/lib/calculators/ltd.js` line 1704); no schedule or life. G7 |
| M23 | Stock at the lower of cost and estimated selling price | Sch 1 paras 23 and 24; FRS 105 10.3 | not met | Closing stock at the counted cost (`app/lib/calculators/ltd.js` line 1505); no selling price test. G8 |
| M24 | Current tax | FRS 105 24.4 | met | `buildCorporationTax` (`app/lib/calculators/ltd.js` line 1962); posting `app/lib/posting-rules.js` line 382 |
| M25 | No deferred tax | FRS 105 24.7 | met | The engine holds no deferred tax account |
| M26 | Foreign currency: transaction-date rate, closing rate, differences to profit and loss | FRS 105 25.3, 25.5, 25.6 | not met | `book-currency-not-gbp` warns (`app/lib/book-checks.js` line 571); a diya-gl/3 book refuses the line (`app/lib/diya-gl-schema.js` line 290). PII6, PII7 |
| M27 | Finance leases as asset and liability | FRS 105 15.6 | not met | Hire purchase moves the amount financed to 2600 (`app/lib/calculators/ltd.js` line 1183); no finance lease. G9 |
| M28 | Provisions | FRS 105 16.5 | not met | No account in the engine; typed only on the form. G2 |
| M29 | Short-term employee benefits (holiday pay) and pension costs | FRS 105 23.5 | not met | Payroll posts gross pay and employer NI only (`app/lib/posting-rules.js` line 250). PII13, PII14 for pension; holiday pay G15 |
| M30 | Revenue when the goods or services are supplied | FRS 105 section 18 | met | Sales by invoice date (`app/lib/calculators/ltd.js` line 380), posted to debtors (`app/lib/posting-rules.js` line 194) |
| M31 | Borrowing costs as an expense | FRS 105 20.2 | met | No account capitalises interest (`app/lib/account-classes.js` line 68) |
| M32 | Corrections of errors and changes of policy | FRS 105 8.9 to 8.11 | not met | A second filing of a period is refused (`app/lib/diya-gl-filings.js` line 182). PII19, PII20 |
| M33 | Adjusting events after the period | FRS 105 26.4 | not applicable | The director records an adjusting line before approval; the book takes it like any other line |
| M34 | Balance sheet balances | Sch 1 Section C | met | Check `app/products/ltd/checks/index.js` line 61; `submit:app/services/accountsIxbrlCommon.js` line 1127 refuses a mismatch |

### 6.2 Small company: FRS 102 Section 1A and Schedule 1

30 rows: 5 met, 3 met in part, 19 not met, 2 not applicable, 1 unread.

| # | Requirement | Source | State | Evidence or task |
| --- | --- | --- | --- | --- |
| S1 | True and fair view | FRS 102 1A.5 | not met | Rests on every row below |
| S2 | Section 1A compliance and small companies regime statements | FRS 102 1A.6A; s.414(3) | met | `submit:app/services/smallCompanyAccountsIxbrl.js` line 60, printed at line 720; `submit:app/services/accountsIxbrlCommon.js` line 325 |
| S3 | Complete set: balance sheet, profit and loss, notes | FRS 102 1A.8 | met | `submit:app/services/smallCompanyAccountsIxbrl.js` lines 63, 150 and 716 |
| S4 | Comparatives | FRS 102 1A.10 | met in part | Prior-year balance sheet (`submit:app/services/smallCompanyAccountsIxbrl.js` line 914); no prior-year profit and loss is derived (`submit:app/services/smallCompanyAccountsFromResults.js` line 302). G3 |
| S5 | Balance sheet Format 1, debtors after one year shown apart | FRS 102 1A.12; Sch 1 Section B | not met | Lines at `submit:app/services/smallCompanyAccountsIxbrl.js` line 63. Long-term debtors 1400 reach no line (`app/lib/account-classes.js` line 129; check `app/lib/book-checks/ltd.js` line 434). G10 |
| S6 | Profit and loss Format 1 | FRS 102 1A.14; Sch 1 Section B | not met | Lines at `submit:app/services/smallCompanyAccountsIxbrl.js` line 150; no distribution costs, other operating income or interest payable. G11 |
| S7 | Accrual basis | FRS 102 2.48; Sch 1 para 14 | not met | As M1. PII1 to PII5 |
| S8 | Going concern | Sch 1 para 11; FRS 102 paragraph unread | met in part | Optional going concern policy text (`submit:app/services/smallCompanyAccountsIxbrl.js` line 124); no question to the director. G1 |
| S9 | Accounting policies note | Sch 1 para 44; FRS 102 1A.16A | met | `submit:app/services/smallCompanyAccountsIxbrl.js` line 716 |
| S10 | Fixed asset movements: cost, additions, disposals, depreciation | Sch 1 para 48 | met | `submit:app/services/smallCompanyAccountsIxbrl.js` lines 555 to 574 |
| S11 | Revaluation details | Sch 1 para 54 | not applicable | The book records assets at cost; no revaluation is entered |
| S12 | Creditors after five years and secured debts | Sch 1 para 55 | not met | No field. G12 |
| S13 | Commitments, guarantees and contingencies | Sch 1 para 57 | not met | As M17. G5 |
| S14 | Exceptional items | Sch 1 para 61 | not met | No field. G12 |
| S15 | Post balance sheet events | Sch 1 para 64 | not met | No field. G12 |
| S16 | Parent undertaking | Sch 1 para 65 | met in part | Controlling party only (`submit:app/services/accountsIxbrlCommon.js` line 628). G12 |
| S17 | Related party transactions | Sch 1 para 66 | not met | No field. G12 |
| S18 | Advances to directors (s.413) | FRS 102 1A.16A | not met | As M16. G4 |
| S19 | Average number of employees (s.411) | FRS 102 1A.16A | met | `submit:app/services/smallCompanyAccountsIxbrl.js` line 964 |
| S20 | Dividends | FRS 102 1A.16A | not met | Dividends due fold into other creditors (`submit:app/services/smallCompanyAccountsFromResults.js` line 114); no note. G12 |
| S21 | Deferred tax on timing differences | FRS 102 29.6 | not met | `submit:app/services/smallCompanyAccountsIxbrl.js` line 825 carries none. G13 |
| S22 | Foreign currency: closing rate | FRS 102 30.9; spot rate paragraph unread | not met | As M26. PII6, PII7 |
| S23 | Leases: lessee accounting | FRS 102 section 20, paragraph unread | unread | Hire purchase only (`app/lib/calculators/ltd.js` line 1183). G9 |
| S24 | Basic financial instruments at amortised cost | FRS 102 11.14 | not met | Loans held at their balance; no effective interest for an interest-bearing loan. G14 |
| S25 | Stock at the lower of cost and estimated selling price | FRS 102 13.4 | not met | As M23. G8 |
| S26 | Intangible life at most ten years when not estimable | FRS 102 18.20 | not met | As M22. G7 |
| S27 | Correction of a material prior period error | FRS 102 10.21 | not met | As M32. PII19, PII20 |
| S28 | Compensated absences (holiday pay) | FRS 102 28.6 | not met | As M29. G15 |
| S29 | Provisions | FRS 102 section 21, paragraph unread | not met | As M28. G2 |
| S30 | Adjusting events after the period | FRS 102 32.2 | not applicable | As M33 |

### 6.3 Gaps no task covers

| # | Gap | Repository |
| --- | --- | --- |
| G1 | Ask the director to confirm going concern; state the basis or the uncertainty | submit |
| G2 | A provisions account in the Company chart, posted and published as provisions for liabilities | spreadsheets, submit |
| G3 | Prior-year profit and loss and employees from the prior book or the filed accounts | spreadsheets, submit |
| G4 | Directors' advances: amounts written off or waived, and guarantees | submit |
| G5 | Commitments, guarantees, contingencies and off-balance sheet arrangements note | submit |
| G6 | Impairment of fixed assets and a doubtful debt provision | spreadsheets |
| G7 | Intangible asset schedule with useful life, ten-year default, amortisation | spreadsheets, submit |
| G8 | Stock at the lower of cost and estimated selling price | spreadsheets |
| G9 | Finance lease (and the FRS 102 lessee model once its paragraph is read) | spreadsheets |
| G10 | Long-term debtors 1400 on a debtors after one year line | spreadsheets, submit |
| G11 | Format 1 lines: distribution costs, other operating income, interest payable | submit |
| G12 | Small company notes: creditors after five years, secured debts, exceptional items, events after the period, parent undertaking, related parties, dividends | submit |
| G13 | Deferred tax for a small company | spreadsheets, submit |
| G14 | Amortised cost for interest-bearing loans | spreadsheets |
| G15 | Holiday pay accrual | spreadsheets |

## 7. The payroll ledger design (PII13)

PII14 to PII17 build from this section, and `PLAN_MICRO_PAYROLL.md` PR2, PR3, PR4 and PR6 read it. Code paths are in `../spreadsheets.diyaccounting.co.uk` at `a0be4c3`. HMRC's rules are from GOV.UK, read on 2026-12-01:

- FPS and EPS fields: https://www.gov.uk/guidance/what-payroll-information-to-report-to-hmrc
- 2026 to 2027 rates: https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027
- Statutory pay recovery: https://www.gov.uk/recover-statutory-payments
- Employment Allowance: https://www.gov.uk/claim-employment-allowance
- Student loans: https://www.gov.uk/guidance/special-rules-for-student-loans
- Payrolled benefits: https://www.gov.uk/guidance/prepare-for-mandatory-payrolling-of-benefits-in-kind
- Salary sacrifice: https://www.gov.uk/guidance/salary-sacrifice-and-the-effects-on-paye
- Leavers: https://www.gov.uk/employee-leaving
- Directors' NI: https://www.gov.uk/government/publications/ca44-national-insurance-for-company-directors
- RTI technical specifications: https://www.gov.uk/government/collections/real-time-information-online-internet-submissions-support-for-software-developers

### 7.1 The rules the design follows

- One payroll line is one payment to one employee, as today (`buildPayroll`, `app/lib/scenario-extractor.js` line 801). Its `postingDate` is the FPS "Payment date": the day the employee was paid, not the day the payroll ran.
- `diya-gl:grossPay` is the cash pay for the period after any salary sacrifice. It includes statutory pay and excludes payrolled benefits, as the Payslips "GROSS WAGES" column does (`Payslips.xlsx` month tab, M51 is H51 + K51 + L51). `amount` stays equal to `diya-gl:grossPay` (`derivePayrollNetAndAmount`, `app/lib/diya-gl-edits.js` line 130).
- The line stores what was paid and deducted. It does not store taxable pay, NI-able pay or the earnings bands: PR3 derives them from these fields and the register. It does not store year-to-date figures either, except as filed (7.2, `diya-gl:yearToDate`).
- An EPS is not a payment to an employee, so it is not a line. The book holds each EPS in a register (7.4), and the set-offs it makes against PAYE post from that register, as `yearEndPostings` (`app/lib/posting-rules.js` line 325) posts from the book's other registers.
- XBRL GL has no payroll module. Every new field is a `diya-gl:` extension, as the five payroll fields are now (`diya-gl-lines-v3.schema.json` lines 168 to 196).

### 7.2 The pay-run line fields

Each field is optional and allowed on a payroll line only (`sourceJournalID` "payroll"). Amounts are pounds, at least 0, to the penny.

| Field | Type | Meaning | FPS item it feeds |
| --- | --- | --- | --- |
| `diya-gl:taxMonth` | integer 1 to 12 | The tax month the payment date falls in, for an employee paid monthly, quarterly, twice a year or yearly | Tax month number |
| `diya-gl:taxWeek` | integer 1 to 56 | The tax week the payment date falls in, for an employee paid weekly, fortnightly or four-weekly (weeks 53, 54 and 56 are HMRC's) | Tax week number |
| `diya-gl:earningsPeriods` | integer, at least 1, default 1 | Earnings periods the payment covers (3 for a week's pay plus two weeks' holiday pay in advance) | Number of earnings periods covered |
| `diya-gl:taxCode` | string | The tax code operated on this payment; the register's `taxCode` is the current code | Employee tax code |
| `diya-gl:taxCodeBasis` | `cumulative` or `week1-month1` | How the code was operated | Week 1/Month 1 indicator |
| `diya-gl:niCategory` | one letter | The NI category letter operated | National Insurance category letter |
| `diya-gl:studentLoan` | amount | Student loan deduction, any plan | Student Loan repayment recovered |
| `diya-gl:postgraduateLoan` | amount | Postgraduate loan deduction | Postgraduate Loan repayment recovered |
| `diya-gl:pensionEmployee` | amount | The employee's contribution deducted from pay; the register's pension basis says whether it came off before tax (net pay) or after (relief at source) | Employee pension contributions, net pay or not net pay |
| `diya-gl:pensionEmployer` | amount | The employer's contribution, including any salary sacrificed into the pension | none (the pension scheme's file, PR6) |
| `diya-gl:salarySacrifice` | amount | Cash pay given up under the contract this period. `grossPay` is already after it; it posts nothing | none (payslip, and the minimum wage check in PR3) |
| `diya-gl:statutorySickPay` | amount | SSP inside `grossPay` | none (SSP is not recoverable) |
| `diya-gl:statutoryMaternityPay` | amount | SMP inside `grossPay` | SMP year to date |
| `diya-gl:statutoryPaternityPay` | amount | SPP inside `grossPay` | SPP year to date |
| `diya-gl:statutorySharedParentalPay` | amount | ShPP inside `grossPay` | ShPP year to date |
| `diya-gl:statutoryAdoptionPay` | amount | SAP inside `grossPay` | SAP year to date |
| `diya-gl:statutoryParentalBereavementPay` | amount | SPBP inside `grossPay` | SPBP year to date |
| `diya-gl:statutoryNeonatalCarePay` | amount | SNCP inside `grossPay` | SNCP year to date |
| `diya-gl:payrolledBenefits` | amount | Cash equivalent of benefits in kind taxed through payroll this period. It is taxable pay, not cash, and posts nothing | Benefits this period taxed through payroll |
| `diya-gl:class1ANI` | amount | Employer's Class 1A NI on payrolled benefits this period | Class 1A as the 2027-28 RTI specification states it |
| `diya-gl:otherDeductions` | amount | Deductions from net pay paid to a third party, such as an attachment of earnings | Deductions from net pay |
| `diya-gl:yearToDate` | object | The year-to-date figures as filed on this payment's FPS: `taxablePay`, `incomeTax`, `employeeNI`, `employerNI`, `studentLoan`, `postgraduateLoan`, `pensionNetPay`, `pensionNotNetPay`, `payrolledBenefits`, and each statutory pay | the FPS's year-to-date items |

`diya-gl:netPay` becomes `grossPay` less `incomeTax`, `employeeNI`, `studentLoan`, `postgraduateLoan`, `pensionEmployee` and `otherDeductions`. Its definition in the lines schema (line 192) changes, and so does its derivation (`app/lib/diya-gl-edits.js` line 134). A line without the new fields keeps today's net pay.

The FPS is due on or before payday, and payrolling benefits is mandatory from 6 April 2027 for company cars and fuel, vans and fuel, and medical insurance (all other benefits except loans and accommodation from 6 April 2028). PR3 computes the figures and PR6 writes them as these fields. `diya-gl:yearToDate` is written only when Submit filed the FPS, so the book keeps what HMRC holds.

### 7.3 The employee register fields RTI needs (no identity)

These are added to `employees` items (`diya-gl-book-v3.schema.json` line 223); all are optional. `employeeID` is already the unique payroll ID the FPS asks for. National Insurance number, date of birth, address and gender are PII16's.

| Field | Type | Meaning |
| --- | --- | --- |
| `leavingDate` | date | The last day of employment; the FPS carries it with the final payment, or in the first FPS of the next tax year when the employee leaves on or after 6 April |
| `studentLoanPlan` | `1`, `2`, `4` or `5` | The plan on HMRC's SL1 start notice; absent when no loan is repaid |
| `postgraduateLoan` | boolean | A PGL1 start notice was received |
| `pension` | object | `scheme` (the scheme's name), `reference` (the employer's scheme reference), `basis` (`net-pay` or `relief-at-source`), `joined` and `left` (dates) |
| `directorNIMethod` | `AN` or `AL` | The director's NI method: the annual earnings period, or the alternative arrangement. Required when `isDirector` is true and the director is paid through RTI |
| `directorAppointed` | date | The day of appointment, from which PR3 counts the director's pro rata earnings period and the FPS gets "week of appointment" |
| `hoursBand` | `A` to `E` | HMRC's band for hours normally worked |
| `irregularPayment` | boolean | The FPS's irregular payment pattern indicator |
| `starterDeclaration` | `A`, `B` or `C` | The starter checklist statement, for the first FPS |
| `taxYearToDate` | object | The employee's figures for the tax year the book opens in, up to the day before the book's period starts, with the same keys as `diya-gl:yearToDate` and a `taxYear` such as `2027-28` |

A book's year can end in any month, so a tax year can span two books. `taxYearToDate` carries the part of the tax year that sits in the earlier book. `rollForward` (`app/lib/diya-gl-roll-forward.js` line 484) writes it from the old book's register and lines. It keeps an employee whose `leavingDate` falls in the tax year the new book opens in, because the FPS that reports a leaving date on or after 6 April goes in that tax year.

### 7.4 The EPS register

`employerPaymentSummaries` is a new top-level array in the book schema. It holds one item per EPS sent, in tax-month order:

- `taxYear` and `taxMonth`: which tax month the EPS is for.
- `statutoryPayRecovered`: the amounts reclaimed so far in the tax year, keyed `smp`, `spp`, `shpp`, `sap`, `spbp` and `sncp`. Each key holds `reclaimed` and `compensation`, the National Insurance compensation under Small Employers' Relief, as the EPS reports them.
- `smallEmployersRelief`: true when Class 1 NI for the last complete tax year was £45,000 or less. That gives 109% recovery; otherwise it is 92%.
- `employmentAllowance`: true on the EPS that claims the allowance for the tax year.
- `employmentAllowanceUsedBroughtForward`: the allowance already set against employer NI in the tax year before the book opens. It sits on the book's first item of a tax year.
- `cisDeductionsSuffered`: the year-to-date total, for a company.
- `noPaymentFrom` and `noPaymentTo`: the months with no employee paid.

EPS amounts are year-to-date, as HMRC's fields are. A posting takes the increase over the previous item of the same tax year.

### 7.5 The accounts

| Account | Chart | Class and side | FRS 105 line | FRS 102 concept | Workbook home |
| --- | --- | --- | --- | --- | --- |
| `2170` Pension contributions due | Company, `accounts.liabilities` | liability, C | creditors within one year | `TradeCreditorsTradePayables` with the 2150 and 2160 note (`app/lib/account-classes.js` line 136) | TrialBalance row 30, with 2160 |
| `employers-pension` Employer's pension contributions | posting account (`POSTING_ACCOUNTS`, `app/lib/posting-rules.js` line 59) | expense, D | staff costs | `AdministrativeExpenses` | TrialBalance rows 64 and 66, inside wages |
| `statutory-pay-recovered` Statutory pay recovered | posting account | expense, C | staff costs | `AdministrativeExpenses` | TrialBalance rows 64 and 66, less WagesInterface I, as now |
| 2400 PAYE | unchanged | | | | row 34; now also takes student and postgraduate loans and Class 1A |
| 2160 Deductions from wages due | unchanged | | | | row 30; now takes `otherDeductions` only |

The workbook keeps its TrialBalance rows. Every row is a fixed reference for PubBalSht, PubP&L and the engine (for example `TRIAL_BALANCE_ENTERTAINMENT_ROW`, `app/lib/calculators/ltd.js` line 128). So 2170 shares row 30 and the employer's pension shares the wages rows. Both reach the same published lines a new row would: creditors within one year, and staff costs. The book keeps them as separate accounts. `OPENING_BALANCE_LINES` (`app/lib/scenario-extractor.js` line 250) gains 2170 as `pension_contributions_due`, and the book schema's opening balances gain `pensionContributionsDue` beside `wageDeductionsDue` (line 392). The roll forward carries 2170 as it carries 2160 (`app/lib/diya-gl-roll-forward.js` lines 259 and 332). Paying the pension scheme is a bank line, and no bank code clears 2160 or 2170 today (`BANK_CODE_ACCOUNTS`, `app/lib/posting-rules.js` line 99; TrialBalance row 30 has no code in column C). PII14 makes three changes so a bank line can pay 2170:

- adds bank code `PN` (pension) to the enum (`diya-gl-lines-v3.schema.json` line 161);
- adds `PN` to `BANK_CODE_ACCOUNTS`, posting to 2170;
- gives `PN` a column in the bank workbooks, which TrialBalance H30:K30 read.

A Self Employed book has no balance sheet postings (`assertCompany`, `app/lib/posting-rules.js` line 170). Its wages figure (WagesInterface C and H, `app/lib/calculators/se.js` lines 1071 to 1076) takes the employer's pension as well. The deductions reach only the Payslips workbook.

### 7.6 The postings

`payrollPostings` (`app/lib/posting-rules.js` line 244) posts each payroll line as follows. Missing fields count as 0, so a line written today posts as it does now.

| Account | Debit | Credit |
| --- | --- | --- |
| `paye-wages` or `directors-paye-wages` | `grossPay` | |
| `employers-ni` | `employerNI` + `class1ANI` | |
| `employers-pension` | `pensionEmployer` | |
| 2400 PAYE | | `incomeTax` + `employeeNI` + `employerNI` + `class1ANI` + `studentLoan` + `postgraduateLoan` |
| 2170 pension contributions due | | `pensionEmployee` + `pensionEmployer` |
| 2160 deductions from wages due | | `otherDeductions` |
| 2150 net wages | | `netPay` |

The entry balances: the credits sum to `grossPay` + `employerNI` + `class1ANI` + `pensionEmployer`, because `netPay` is `grossPay` less every deduction. Student and postgraduate loans credit PAYE because HMRC collects them with PAYE in the one monthly payment (`https://www.gov.uk/pay-paye-tax`), coded `RP`. `POSTING_RULES` (line 147) states the new legs.

The EPS register posts, per tax month, the increase over the previous EPS of the tax year:

| Set-off | Debit | Credit |
| --- | --- | --- |
| Statutory pay recovered: `reclaimed` plus `compensation`, over the six kinds | 2400 PAYE | `statutory-pay-recovered` |
| Employment Allowance: the employer NI of the tax month's lines, up to what remains of the year's allowance (`taxRates.nationalInsurance.employmentAllowance`, book schema line 848, £10,500 for 2026 to 2027), once the register claims it | 2400 PAYE | `employers-ni` |
| CIS deductions suffered | 2400 PAYE | 2410 CIS |

`buildTrialBalance` (`app/lib/calculators/ltd.js` line 1602) and the workbook get the same figures through these Financialaccounts.xlsx changes, which PII14 makes with the package regeneration and the reconciliation:

- WagesInterface F becomes month Q1 only, today P1 plus Q1 less the directors' F. TrialBalance L30 keeps reading F.
- WagesInterface gains columns: student and postgraduate loans (month P1), the employer's pension, Class 1A, the Employment Allowance used and the CIS set-off. The engine writes the last four from the book, as it writes C, D, E and H (`buildWagesInterface`, line 1208).
- TrialBalance L34 also credits the loans and Class 1A, and debits the Employment Allowance and CIS set-offs. L32 credits the CIS set-off. L64 and L66 add the employer's pension, and L67 adds Class 1A less the Employment Allowance.

### 7.7 The Payslips workbook

The engine fills the month tab from the book, in place of today's zeros:

- **Student loan column (P)**: `studentLoan` + `postgraduateLoan` per employee row and in P1. Today P1 is 0 (`app/lib/calculators/ltd.js` line 859 and `app/lib/calculators/se.js` line 1693, through `PAYE_SCHEDULE_MONTH_TAB_CELLS`, `app/lib/payslips-layout.js` line 203).
- **Other deductions (Q)**: `pensionEmployee` + `otherDeductions`.
- **Statutory pay (H, with its kind in G)**: the line's statutory pay. G1 and Q1 are 0 today (`app/lib/calculators/se.js` lines 1695 to 1697).
- **PAYE schedule (`buildPayslipsPayment`, line 1230)**: the student loan and statutory pay columns are filled.

`PAYSLIPS_ENTRY_COLUMNS` (`app/lib/payslips-layout.js` line 80) gains G, H, P and Q. The template keeps one column for both loans and one statutory pay kind per row, so the payslip shows their totals. The FPS reads the line, which keeps them apart.

### 7.8 The checks (PII15)

Each check reports before it rejects, and each flips when one input is corrupted:

| Check id | What it checks |
| --- | --- |
| `book-payroll-line-balances` | `grossPay` equals `netPay` plus every deduction field, to the penny |
| `book-payroll-statutory-within-gross` | The statutory pay fields sum to no more than `grossPay` |
| `book-payroll-tax-period` | `taxMonth` or `taxWeek` is the one the payment date falls in, the one the register's pay frequency asks for, and is given when the line carries any other new field |
| `book-payroll-year-to-date-agrees` | For a line with `diya-gl:yearToDate`, the register's `taxYearToDate` plus the employee's lines of that tax year up to and including this one equal the filed figures |
| `book-payroll-register-complete` | A line with a loan has a `studentLoanPlan` or `postgraduateLoan` on its employee; a line with a pension has `pension`; a director paid through RTI has `directorNIMethod`; no line is dated after its employee's `leavingDate` |
| `book-payroll-eps-matches` | Each EPS item: `reclaimed` equals the year-to-date statutory pay of its kind times 92%, or 100% with `compensation` at 9% when `smallEmployersRelief` (109% in all; PR3 confirms the split against the RTI specification); the Employment Allowance used is no more than the year's employer NI or the allowance, and not claimed when the only employee paid with employer NI is a sole director; `cisDeductionsSuffered` is no more than the CIS withheld on the tax year's sales lines |

They sit beside PII8's PAYE reconciliation. The reconciliation now takes PAYE due as the 2400 credits less the EPS set-offs, so a pay run with a student loan or an EPS reclaim does not show as a difference.

### 7.9 The schema version

This is a minor change within diya-gl/3. Every new field and register is optional, and `diya-gl:formatVersion` stays `diya-gl/3` (`FORMAT_VERSION_V3`, `app/lib/diya-gl-v3.js` line 19). Every existing book validates unchanged and posts the same figures, and no migration runs. Both schemas set `additionalProperties: false` (lines schema line 9), so a diya-gl release before PII14 refuses a book that uses a new field. Submit pins the release that carries PII14 before PR6 writes one. Both schema files, the spec page (`app/bin/build-diya-gl-spec.js`, PII17) and `book_format` in the MCP describe the fields.

## 8. Design: the engine's accounts, schedules and book fields for the GAAP gaps (GAP1)

GAP2 to GAP11 build from this section, and PII7 takes its account and row from 8.2. It closes section 6.3's G2, G3, G6 to G10, G13 to G15 and M8's called up share capital not paid. Code paths are in `../spreadsheets.diyaccounting.co.uk` at `a0be4c3` unless they start `submit:`. The workbook is `app/templates/ltd/Financialaccounts.xlsx` at the same commit, read cell by cell. The standards are the FRC's September 2024 texts of FRS 105 and FRS 102, and Schedule 1 to SI 2008/409 on legislation.gov.uk. Welsh names are the `cy` labels of `app/data/frc-concept-labels.json`; where no concept carries the account's caption, the name says "translation needed".

### 8.1 What the standards require

- **Provisions (G2).** FRS 105 16.5 and FRS 102 21.4: recognise a provision only when there is an obligation from a past event, a transfer is probable, and the amount can be estimated reliably. FRS 105 16.8 and FRS 102 21.7: measure it at the best estimate of the amount to settle it at the reporting date. FRS 102 21.11: review it at each reporting date, with the adjustment in profit or loss. Both formats show it as item I, "Provisions for liabilities" (Schedule 1 Section B Format 1 and Section C).
- **Called up share capital not paid (M8).** Item A of both formats. Section B note (1) lets a small company show it at item A or inside other debtors (C.II.3).
- **Comparatives (G3).** Schedule 1 paragraph 7, FRS 105 3.7 and FRS 102 1A.10 (through 3.14): the prior year's figure for every item, the profit and loss account included.
- **Impairment (G6).** Fixed assets: Schedule 1 paragraphs 19 and 20, FRS 105 22.5 (loss to profit or loss at once) and 22.9 (recoverable amount), FRS 102 27.5 and 27.6. Debtors: FRS 105 9.16 to 9.18 (a loss when the carrying amount exceeds the cash expected), FRS 102 11.21 and 11.25.
- **Intangible assets (G7).** Schedule 1 paragraph 22: written off over the useful economic life, and where that life cannot be reliably estimated, over a period the directors choose of no more than ten years. FRS 105 13.9 to 13.13 and FRS 102 18.19 to 18.22: a finite life, ten years when it cannot be estimated (FRS 105 13.10, FRS 102 18.20), straight line or another systematic basis from when the asset is available for use, residual value nil. Section B note (2): goodwill only when acquired for valuable consideration.
- **Stock (G8).** Schedule 1 paragraphs 23 and 24, FRS 105 10.3 and FRS 102 13.4: the lower of cost and estimated selling price less costs to complete and sell. FRS 102 27.2 to 27.4 repeat the test at each reporting date.
- **Leases (G9).** The regimes differ:
  - FRS 105 keeps finance and operating leases. 15.6 and 15.9 classify by substance at inception. A finance lease is an asset and a liability at the lower of the asset's fair value and the present value of the minimum lease payments (15.10), at the rate implicit in the lease or the incremental borrowing rate (15.11). Payments split into a finance charge at a constant periodic rate and capital (15.12), and the asset is depreciated (15.13). Operating lease payments are an expense (15.14).
  - FRS 102 section 20 (in force for periods beginning on or after 1 January 2026) has one lessee model. 20.45: at commencement, a right-of-use asset and a lease liability. 20.46: the asset at cost. 20.49: the liability at the present value of the payments not yet made, discounted at the rate implicit in the lease, or else the lessee's incremental or obtainable borrowing rate. 20.57: the asset depreciates under section 17. 20.62 and 20.63: the liability grows by interest at a constant periodic rate and falls by payments. 20.64: interest to profit or loss. 20.5 to 20.7: a lessee may leave short-term leases (elected by class) and low-value leases (lease by lease) off the balance sheet and expense the payments. 20.74: right-of-use assets and lease liabilities shown apart, or in the line of the owned asset with a note of which line.
- **Debtors due after more than one year (G10).** Section B note (5): "The amount falling due after more than one year must be shown separately for each item included under debtors". They stay inside current assets (item C.II).
- **Deferred tax (G13).** FRS 105 24.7: "A micro-entity shall not recognise deferred tax." FRS 102 29.6: deferred tax on all timing differences; 29.8: including capital allowances received before or after depreciation; 29.7: a deferred tax asset only to the extent it is probable it will be recovered; 29.12 and 29.13: at the enacted rate expected on reversal, an average rate where rates differ by profit level; 29.17: not discounted; 29.23: a liability within provisions for liabilities.
- **Amortised cost (G14).** FRS 102 11.14 with 11.15 and 11.16: a basic debt instrument at amortised cost by the effective interest method, so arrangement fees spread over the term. FRS 105 9.12 to 9.15: interest at a constant rate on the carrying amount excluding transaction costs, normally the contractual rate, and transaction costs straight line over the term.
- **Holiday pay (G15).** FRS 105 23.5 and FRS 102 28.6: the expected cost of accumulating compensated absences, at the undiscounted additional amount expected to be paid for the entitlement unused at the period end, falling due within one year.
- **Provisions read for S29.** FRS 102 section 21 was read for this design: 21.4, 21.7 and 21.11 above. Section 6 marked S29 "FRS 102 section 21, paragraph unread"; the paragraphs are 21.4 and 21.7.
- **Leases read for S23.** FRS 102 section 20 was read: 20.5 to 20.7, 20.45, 20.46, 20.49, 20.57, 20.62 to 20.64 and 20.74 above. Not read: 20.47 (what the right-of-use asset's cost comprises) and 20.58 (the depreciation period), which GAP9 reads before it codes the asset's cost and life.

### 8.2 The allocation

Each number, row, cell and field below is assigned once. PII1 (section 5) keeps 1350, 2350, TrialBalance rows 21 and 27, PubBalSht rows 14 and 32 and OpenAccounts E17 and E27. PII13 (section 7) keeps 2170, `employers-pension`, `statutory-pay-recovered` and bank code `PN`.

**The free cells.** No formula on any sheet reads TrialBalance rows 4, 5, 18, 36, 38, 41, 45, 46, 50, 51, 52, 59 or 63, apart from row 91's audit sums (`SUM(D4:D90)` in each column). Each holds a heading or nothing. Row 90 is not free: it is Business Entertainment (`TRIAL_BALANCE_ENTERTAINMENT_ROW`, `app/lib/calculators/ltd.js` line 128, read by PubP&L E30). PubBalSht rows 5, 8, 21, 23, 25 and 27 are empty. Submit reads PubBalSht cells by address (`submit:web/public/lib/accounts-page-lines.js` lines 156 and 185, `submit:web/public/lib/ct600-fields.js` lines 1256 and 1645, `submit:app/services/ct600Figures.js` line 397), so no existing cell moves.

| Account | Number, chart table, class, side | Welsh name | `OPENING_BALANCE_LINES` key and `openingBalances` field | TrialBalance row | OpenAccounts | Task |
| --- | --- | --- | --- | --- | --- | --- |
| Intangible assets, cost | `0050`, `assets`, asset, D | Asedau anniriaethol | `intangible_cost` and `intangible_amortisation` by side, as `OPENING_FIXED_ASSET_CLASSES` (`app/lib/scenario-extractor.js` line 238) reads 0000 to 0040; `intangibleAssetCost`, `intangibleAssetAmortisation` | 4 (cost), 5 (accumulated amortisation) | L13 cost, R13 amortisation (beside the tangible grid G13:K13 and M13:Q13) | GAP8 |
| Intangible assets, accumulated amortisation | `0050-amortisation`, posting account, asset, C | Amorteiddiad cronedig ac amhariad, asedau anniriaethol | as above | 5 | R13 | GAP8 |
| Amortisation charge | `amortisation`, posting account, expense, D | Treuliau amorteiddiad, asedau anniriaethol | none | 85, with 5802 | none | GAP8 |
| Doubtful debts provision | `1310`, `assets`, asset, C | Lwfans ar gyfer colled amhariad | `doubtful_debts_provision`, side C; `doubtfulDebtsProvision` | 20, with 1300 | E40 | GAP7 |
| Long-term debtors | `1400`, unchanged | unchanged | unchanged | 37, unchanged | E28, unchanged | GAP2 |
| Called up share capital not paid | `1500`, `assets`, asset, D | Cyfalaf cyfranddaliadau wedi'i alw na thalwyd | `share_capital_not_paid`; `shareCapitalNotPaid` | 36 | E39 | GAP3 |
| Loans and finance leases due within one year | `2610`, `liabilities`, liability, C | translation needed | none: the roll forward folds it back into 2600 and 2620 | 41 | none | GAP9 creates; GAP10 adds loans |
| Finance lease liabilities | `2620`, `liabilities`, liability, C | Prydlesi cyllidol | `finance_lease_liabilities`; `financeLeaseLiabilities` | 40, with 2600 | E31, with 2600 | GAP9 |
| Provisions for liabilities | `2700`, `liabilities`, liability, C | Darpariaethau ar gyfer rhwymedigaethau | `provisions_for_liabilities`; `provisionsForLiabilities` | 38 | E36 | GAP3 |
| Deferred tax | `2710`, `liabilities`, liability, C | Treth ohiriedig | `deferred_tax`; `deferredTax` | 45 | E38 | GAP5 |
| Deferred tax charge | `deferred-tax-charge`, posting account, expense, D | Gwariant treth ohiriedig | none | 50 | none | GAP5 |
| Exchange gains and losses | `4900`, placement with class income, side C, posted only by journal | Enillion (colled) o wahaniaethau cyfnewid arian tramor | none | 63 | none | PII7 |

Rows 18, 46, 51, 52 and 59 stay free. Every new row joins `AUDIT_ROWS` (`app/lib/calculators/ltd.js` line 309) and its `TRIAL_BALANCE_READS` entry. A posting account joins `POSTING_ACCOUNTS` (`app/lib/posting-rules.js` line 59). Each account joins `COMPANY_PLACEMENTS` (`app/lib/account-classes.js` line 116), and each chart account joins `STANDARD_CHART_WELSH_NAMES.ltd` (line 388) when a new book's chart declares it. OpenAccounts rows 36, 38, 39 and 40 take labels in column C, and the accuracy check E37 adds `+E39-E36-E38-E40` and the intangible `+L13-R13`.

| Account | FRS 105 line | FRS 102 Section 1A line and concept | PubBalSht, PubP&L or PubNotes |
| --- | --- | --- | --- |
| 0050 and 0050-amortisation | `fixedAssets` | `intangibleAssets`, `IntangibleAssets`; the note's movements in `INTANGIBLE_ASSET_FIELDS` (`submit:app/services/smallCompanyAccountsIxbrl.js` line 180) | PubBalSht row 8: F8 = EJ4 + EJ5, B8 = D4 + D5; PubNotes note 5, rows 43 to 53 |
| `amortisation` | `depreciation` | inside `administrativeExpenses`; note `AmortisationExpenseIntangibleAssets` | PubP&L E41, relabelled "Amortisation of intangible assets and goodwill" |
| 1310 | `currentAssets` | inside `tradeDebtors`, net; note `AllowanceForImpairmentLoss` | PubBalSht E11 (row 20 is already net) |
| 1400 | `currentAssets` | `debtorsAfterOneYear`, `Debtors` with the `AfterOneYear` member, added to `debtors` | PubBalSht F24, relabelled "Debtors due after more than one year" |
| 1500 | `calledUpShareCapitalNotPaid`, concept `CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset` | `calledUpShareCapitalNotPaid`, same concept | PubBalSht row 5: F5 = EJ36, B5 = D36 |
| 2610 | `creditorsWithinOneYear` | inside `bankLoansOverdrafts` | PubBalSht E19, relabelled "Bank loans, overdrafts and finance leases", adds -EJ41 |
| 2620 | `creditorsAfterOneYear` | inside `creditorsAfterOneYear`; note `FinanceLeases` with the `AfterOneYear` member | PubBalSht E30, unchanged (-EJ40) |
| 2700 | `provisionsForLiabilities`, concept `ProvisionsForLiabilitiesBalanceSheetSubtotal` | `provisionsForLiabilities`, same concept | PubBalSht row 27: F27 = -(EJ38 + EJ45); PubNotes note 6, rows 55 to 58 |
| 2710 | none: always nil under FRS 105 | `deferredTax`, `DeferredTaxLiabilities`, inside `provisionsForLiabilities` (29.23) | inside F27; PubNotes row 57 |
| `deferred-tax-charge` | `tax` (nil under FRS 105) | inside `tax`; note `DeferredTaxExpenseCreditRelatingToOriginationReversalTimingDifferences` | PubP&L F50 = EJ47 + EJ50 |
| 4900 | `otherCharges` | inside `administrativeExpenses`; note `GainLossDueToForeignExchangeDifferencesRecognisedInProfitOrLoss` | PubP&L E39 adds EJ63 ("Bank charges and exchange differences"); MnthP&L B36 likewise (`app/lib/calculators/ltd.js` line 1831) |

PubBalSht's totals: F26 = SUM(F5:F25) in the workbook, and `buildPublishedBalanceSheet` (line 1871) sets F26 = F5 + F6 + F8 + F22 + F24 (today F6 + F22, line 1902). F33 = F26 - F27 - F31 - F32. The attribution twin (line 2607) changes the same way. Provisions sit at row 27, above the creditors due after more than one year, because the rows from 28 hold cells Submit reads. That departs from Format 1's order in the workbook only; the filed accounts take the order of Submit's builders (`balanceSheetRows`, `submit:app/services/accountsIxbrlCommon.js` line 1213).

**New FRS 105 lines.** `FRS_105_LINES` (`app/lib/account-classes.js` line 68) gains `calledUpShareCapitalNotPaid` and `provisionsForLiabilities`, the keys Submit's micro-entity form already uses (`submit:app/services/accountsIxbrlCommon.js` lines 192 and 195). `accountsFacts` (`app/lib/accounts-facts.js` line 86) adds F24 to `currentAssets` (FRS 105) and to `debtors` (FRS 102), and F8 to `fixedAssets`.

**The accounts framework.** Deferred tax and the lease model depend on which standard the accounts follow, and the book does not say. `entityInformation` gains `diya-gl:accountsFramework`, `frs105` or `frs102-section-1a`; absent means `frs105`, so every existing book posts as today. The workbook holds it on Admin: label D23, value F23 ("FRS 105" or "FRS 102 Section 1A"; D22:F23 hold nothing today).

**Book fields** (each optional; 8.4 gives the version):

| Field | Where | Meaning | Task |
| --- | --- | --- | --- |
| `diya-gl:accountsFramework` | `entityInformation` | `frs105` or `frs102-section-1a` | GAP5 |
| `amountUnpaid` | `members` items | Pounds still to be paid on the member's shares | GAP3 |
| `impairment` | `fixedAssets` items | The impairment loss recognised in the year | GAP7 |
| `intangibleAssets` | top level, array | `assetID`, `description`, `kind` (`goodwill` or `other`), `cost`, `accumulatedAmortisation`, `acquiredDate`, `usefulLifeYears` (absent means ten), `disposedDate`, `disposalProceeds` | GAP8 |
| `closingSellingPrice` | `stock` | Estimated selling price less costs to complete and sell of the closing stock as counted | GAP6 |
| `leases` | top level, array | `leaseID`, `description`, `assetClass` (a Schedule class), `commencementDate`, `termMonths`, `payment`, `paymentFrequency` (`monthly`, `quarterly`, `annually`), `paymentTiming` (`advance` or `arrears`), `discountRate` (yearly), `initialDirectCosts`, `classification` (`finance` or `operating`, for FRS 105 15.6), `exemption` (`short-term` or `low-value`, for FRS 102 20.5) | GAP9 |
| `loans` | top level, array | `loanID`, `lender`, `principal`, `arrangementFees`, `startDate`, `termMonths`, `annualRate`, `repayment` (`amortising`, `interest-only`, `bullet`), `paymentFrequency` | GAP10 |
| `diya-gl:priorYear` | top level, object | `periodStart`, `periodEnd`, `source` (`rolled`, `filed`, `entered`), `averageEmployees`, and `profitAndLoss`: one key per row of OpenAccounts' prior-year block, rows 43 to 84, named from its label (`salesTurnover` E43, `investmentGrants` E44, `openingStock` E46, `purchases` E47, `closingStock` E48, `subcontractors` E49, `wagesAndSalaries` E54 to `depreciation` E76, `otherIncome` E80, `corporationTax` E82, `dividends` E84) | GAP11 |
| `diya-gl:leaseID` | lines | On a purchase line that pays a lease | GAP9 |
| `diya-gl:loanID` | lines | On a bank or purchase line that draws, repays, pays interest on or pays a fee for a loan | GAP10 |

The openings of 1310, 1500, 2620, 2700 and 2710 go into `openingBalances` (closed by `additionalProperties: false`) and into the opening journal as `OB-` lines.

### 8.3 Each gap

#### GAP2. Long-term debtors (G10)

- **Made by**: unchanged postings (bank code `LDR`, `app/lib/posting-rules.js` line 106; TrialBalance EJ37, `app/lib/calculators/ltd.js` line 1754).
- **Published**: the engine sets PubBalSht F24 = EJ37 and adds it to F26, in `buildPublishedBalanceSheet` and its twin. The workbook keeps F24 and F26 as they are; C24 takes the new label. 1400's placement becomes `frs102: Debtors with AfterOneYear`, `frs105: "currentAssets"` (`app/lib/account-classes.js` line 129), and the note at line 103 goes. `accountsFacts` adds `debtorsAfterOneYear` and puts F24 inside `debtors` and `currentAssets`, as it does for `owedByDirectors` today. Net current assets in the filed accounts include it, as Section B note (5) places it.
- **Check**: `book-ltd-long-term-debtors-unpublished` (`app/lib/book-checks/ltd.js` line 434) goes. `book-ltd-long-term-debtor-credit` warns when 1400 closes in credit.
- **Roll forward**: unchanged (`longTermDebtorsClosing`, `app/lib/diya-gl-roll-forward.js` line 375).
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/account-classes.js`, `app/lib/accounts-facts.js`, `app/lib/book-checks/ltd.js`, `app/products/ltd/cell-map.js` (line 131 onwards), the workbook label C24, their tests.

#### GAP3. Provisions and called up share capital not paid (G2, M8)

- **Provisions, made by**: a journal under section 5.2's rule, debiting the expense account the provision is for and crediting 2700; a release reverses it. 2700 is not register-owned.
- **Called up share capital not paid, made by**: the register. EJ36 = the sum of `members[].amountUnpaid`. The cash a share issue brings (`tb.EJ25 ... + shareIssue`, line 1742) falls by the increase, EJ36 - D36. 1500 joins section 5.2's list of accounts a journal may not post to, as share capital 3000 is.
- **Published**: PubBalSht F27 and F5 (8.2); `accountsFacts` gives both standards' `provisionsForLiabilities` and `calledUpShareCapitalNotPaid`.
- **Checks**: `book-ltd-provision-debit-balance` warns when 2700 closes in debit. `book-ltd-share-capital-not-paid` warns when the unpaid amounts exceed the called up share capital.
- **Roll forward**: `ltdOpeningEntries` (line 318) carries `provisions_for_liabilities` from -EJ38 and `share_capital_not_paid` from EJ36; `ensureAccounts` (line 455) declares them; `rollForwardChecks` (line 692) compares both.
- **Files**: `app/lib/account-classes.js`, `app/lib/scenario-extractor.js`, `app/lib/posting-rules.js`, `app/lib/calculators/ltd.js`, `app/lib/accounts-facts.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, both schemas, the workbook (TrialBalance rows 36 and 38, OpenAccounts E36 and E39, PubBalSht rows 5 and 27), their tests.

#### GAP4. Holiday pay (G15)

- **Choice**: an accrual journal to 2350 with `diya-gl:reverseOn` (sections 5.3 and 5.5). Not a figure the engine works out, because 23.5 and 28.6 measure the additional amount expected to be paid for unused entitlement, and the register holds no entitlement, days taken or day rate. The director's figure, entered as a journal, is the measure the standards ask for, and PII4 reverses it on day one of the next year.
- **Made by**: a journal debiting the staff cost account (5101 wages, or 5100 directors' wages, reaching TrialBalance rows 64 and 66 through their purchase columns) and crediting 2350. No new account, row or field.
- **Published**: inside accruals (PubBalSht row 32, FRS 105 `accrualsDeferredIncome`; FRS 102 `accruals` within one year, as 23.5 asks).
- **Check**: `book-ltd-holiday-accrual-reverses` warns on a journal entry that credits 2350 and debits 5100 or 5101 with no `diya-gl:reverseOn`.
- **Roll forward**: PII4's reversal.
- **Files**: `app/lib/book-checks/ltd.js`, the books page and MCP wording that name the holiday accrual, an example book, tests. No workbook part.

#### GAP5. Deferred tax (G13)

- **Made by**: a schedule in `buildCorporationTax` (`app/lib/calculators/ltd.js` line 1962), only when `diya-gl:accountsFramework` is `frs102-section-1a`. The timing difference is the asset schedule's net book value carried forward less its pool carried forward, `blocks.whole.K - blocks.whole.S` (`scheduleTotals`, line 622), owned assets only. The rate is the year's average rate, K35 / K28, or the small profits rate when K28 is not above nil (29.12, 29.13). The provision is the rate times the difference, floored at nil: a net asset is not recognised (29.7), and a check says so. The charge is the provision less the opening balance.
- **Posting**: `yearEndPostings` (`app/lib/posting-rules.js` line 325) posts the charge, debit `deferred-tax-charge` (row 50), credit 2710 (row 45).
- **Workbook**: CorporationTax rows 41 to 43 hold nothing today. C41 "Timing difference" with K41 = the Schedule's K total less its S total; C42 "Deferred tax rate" with K42; C43 "Deferred tax provision" with K43 = IF(Admin!F23 = "FRS 102 Section 1A", ROUND(K41 * K42, 2), 0). TrialBalance EJ45 = -K43 and EJ50 = K43 + D45.
- **Published**: PubBalSht F27; PubP&L F50 = EJ47 + EJ50; PubNotes row 57.
- **F50's readers**: F50 has been the corporation tax charge, and CT600 code reads it as that: `app/lib/ixbrl-summary-book.js` lines 707 and 742 (GAP5 points them at CorporationTax K35), and `submit:app/services/ct600Figures.js` line 287 and `submit:web/public/lib/ct600-fields.js` lines 1584 and 1750 (GAP17 points them at K35). For an FRS 105 book EJ50 is nil and F50 is unchanged.
- **Checks**: `book-ltd-deferred-tax-frs105` warns when an FRS 105 book carries a deferred tax opening balance. `book-ltd-deferred-tax-asset-unrecognised` warns when the timing difference is negative, naming the asset left out.
- **Roll forward**: carries `deferred_tax` from -EJ45 and copies the framework.
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/posting-rules.js`, `app/lib/accounts-facts.js`, `app/lib/ixbrl-summary-book.js`, `app/lib/account-classes.js`, `app/lib/scenario-extractor.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, both schemas, the workbook (Admin D23:F23, CorporationTax rows 41 to 43, TrialBalance rows 45 and 50, OpenAccounts E38, PubP&L F50, PubNotes note 6), their tests.

#### GAP6. Stock at the lower of cost and estimated selling price (G8)

- **Made by**: `buildStock` (`app/lib/calculators/ltd.js` line 1505). When `stock.closingSellingPrice` is below the counted closing value, the closing value is the selling price and the write-down joins the year-end adjustment in the last month's movement, which reaches cost of sales through TrialBalance rows 19 and 60. No new account.
- **Workbook**: the Stock sheet takes the price in AB32 (label in B32) and the write-down in Z32 = IF(AND(AB32 <> "", AB32 < AB30), AB30 - AB32, 0). Z30's adjustment subtracts Z32. PubBalSht C10 becomes "Stock", since the figure is no longer always at cost.
- **Check**: `book-stock-selling-price-without-count` warns on a selling price with no closing count or value.
- **Roll forward**: the next year's opening value is the written-down closing (it already reads PubBalSht E10, `app/lib/diya-gl-roll-forward.js` line 516), and `closingSellingPrice` is left out of the rolled `stock` (lines 517 to 522).
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks.js`, both schemas, `app/products/ltd/cell-map.js` (the E10 label), the workbook (Stock B32, Z30, Z32, AB32; PubBalSht C10), their tests.

#### GAP7. Impairment and the doubtful debts provision (G6)

- **Fixed assets, made by**: the asset schedule. `buildSchedule` (line 501) reads `impairment` per asset. The year's depreciation is capped at the carrying amount after the impairment, the impairment adds to depreciation carried forward, and net book value falls by both. In later years the charge spreads the carrying amount over the remaining years at the class rate (FRS 102 17.19; FRS 105 12.17). The impairment posts with depreciation: debit `depreciation` (row 87), credit the class's `-depreciation` account (rows 11 to 15), in `yearEndPostings`' depreciation entry. No new account or row.
- **Fixed assets, workbook**: Fixedassets.xlsx Schedule column AB (the sheet ends at AA) holds each row's impairment. I = MIN(E × H, G - AB), J = F + I + AB, and the block totals take AB. PubNotes row 15 becomes "Charge for the year, including impairment" and takes the impairment.
- **Debtors, made by**: a journal under section 5.2's rule, debiting 4005 (bad debts, row 81) and crediting 1310. TrialBalance D20 = OpenAccounts E16 - E40. PubP&L C37 becomes "Bad and doubtful debts".
- **Checks**: `book-ltd-impairment-within-carrying-amount` warns when an impairment exceeds the asset's carrying amount before it. `book-ltd-doubtful-debts-within-debtors` warns when 1310 exceeds trade debtors.
- **Roll forward**: `ltdFixedAssets` (line 123) adds the year's impairment to `accumulatedDepreciation` and leaves `impairment` out. 1310 carries as `doubtful_debts_provision` from the engine's account balance; row 20 is shared, so not from the row.
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/posting-rules.js`, `app/lib/accounts-facts.js`, `app/lib/account-classes.js`, `app/lib/scenario-extractor.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, both schemas, Fixedassets.xlsx Schedule and the Financialaccounts workbook (TrialBalance D20, OpenAccounts E40, PubNotes row 15, PubP&L C37), their tests.

#### GAP8. Intangible assets (G7)

- **Made by**: a schedule, `buildIntangibles`, beside `buildSchedule`. Each register asset amortises straight line over `usefulLifeYears`, ten when absent (FRS 105 13.10, FRS 102 18.20, Schedule 1 paragraph 22(3)), from the month of `acquiredDate` (13.12, 18.22), residual nil, the charge capped at the carrying amount. A disposal takes out cost and amortisation, and any loss reaches row 86.
- **Purchases on 5802**: a purchase line on 5802 that names a register asset with `diya-gl:assetID` is capitalised: its cost reaches TrialBalance row 4, and it leaves column AH and row 85 (line 1704). A 5802 line naming no register asset stays an expense on row 85, and a check warns, so every existing example keeps its figures.
- **Posting**: `yearEndPostings` debits 0050 with the additions, credits 5802 with the capitalised purchases, and posts the charge, debit `amortisation` (row 85), credit `0050-amortisation` (row 5).
- **Workbook**: Fixedassets.xlsx takes a new sheet, Intangibles, one row per asset, laid out as the Schedule's own columns (cost, amortisation brought forward, charge, carried forward, net book value, disposals). TrialBalance D4 = OpenAccounts L13, D5 = -OpenAccounts R13, and EJ4 and EJ5 read the sheet. PubBalSht row 8 and PubNotes note 5 (rows 43 to 53: cost at start, additions, disposals, cost at end, amortisation at start, charge, on disposals, amortisation at end, net book value, and the policy "Intangible assets are amortised over their useful lives, or over ten years where a life cannot be estimated"). CorporationTax I7 keeps adding back row 85; the tax relief for intangibles is a separate rule.
- **Published**: `accountsFacts` gives FRS 102 `intangibleAssets` and the six `INTANGIBLE_ASSET_FIELDS`, which Submit's note reads (`submit:app/services/smallCompanyAccountsIxbrl.js` line 180).
- **Checks**: `book-ltd-goodwill-expensed` warns on a 5802 purchase that names no register asset. `book-ltd-intangible-register-matches` warns on a register addition in the year with no purchase line, or a line naming an asset the register lacks.
- **Roll forward**: the register rolls as `ltdFixedAssets` rolls the tangible one (accumulated amortisation grows by the charge; disposed assets drop); the opening lines on 0050 carry cost (D) and amortisation (C).
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/posting-rules.js`, `app/lib/accounts-facts.js`, `app/lib/account-classes.js`, `app/lib/scenario-extractor.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, both schemas, Fixedassets.xlsx (Intangibles) and the Financialaccounts workbook (TrialBalance rows 4 and 5, OpenAccounts L13 and R13, PubBalSht row 8, PubP&L C41, PubNotes rows 43 to 53), their tests.

#### GAP9. Leases (G9)

- **Which leases are on the balance sheet**: under `frs105`, a lease whose `classification` is `finance` (15.6, 15.10); under `frs102-section-1a`, every lease without an `exemption` (20.45, 20.5). The rest stay an expense on 5701, leasing charges (row 79), as today.
- **Made by**: a schedule, `buildLeases`, beside `buildHirePurchase` (line 1183). The liability at commencement is the present value of the payments at `discountRate` (20.49, 15.11); the asset's cost is that amount plus `initialDirectCosts`. Each period's interest is the constant rate on the opening liability (20.63, 15.12). The current portion is the capital repaid in the next twelve months.
- **Asset**: the lease enters the asset schedule as a new asset row of its `assetClass`, depreciated at the class rate or over the lease term if shorter (20.57, 15.13; 20.58 to be read). TrialBalance row 16's accrual leaves out lease assets, which no purchase line brings.
- **Postings**: commencement debits the class's cost account and credits 2620. Purchase lines naming `diya-gl:leaseID` are moved at the year end: credit 5701 with the payments, debit 2620 with the capital and debit `bank-interest-paid` (row 82) with the interest. Then the current portion moves from 2620 (and from 2600 for hire purchase) to 2610.
- **Hire purchase**: `buildHirePurchase` holds each agreement's monthly capital (column J); its current portion moves to 2610 the same way. Today the whole amount financed sits after one year (line 1756), which FRS 105 4.4 does not allow. This changes the split of the Ltd examples that hold an agreement between E19 and E30; their net assets are unchanged, and GAP9's test names each one.
- **Workbook**: Fixedassets.xlsx takes a new sheet, Leases, laid out as HPfinance (one row per lease: payment, rate, opening liability, interest, capital, closing liability, current portion). The Schedule takes lease assets in its new-asset rows. TrialBalance EJ40 adds the lease liability and EJ41 reads the current portions of the Leases and HPfinance sheets. PubBalSht E19 adds -EJ41. PubP&L C38 becomes "Interest payable", which GAP16 reads as Format 1's interest payable.
- **Checks**: `book-ltd-lease-terms` warns on a lease with no term, rate or payment. `book-ltd-lease-payments-named` warns on an on-balance sheet lease with no payment line in a year it runs.
- **Roll forward**: the register carries each lease; 2620 opens at the prior closing of 2620 plus its 2610 part; the asset carries in `fixedAssets` with its `leaseID`.
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/posting-rules.js`, `app/lib/accounts-facts.js`, `app/lib/account-classes.js`, `app/lib/scenario-extractor.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, both schemas, Fixedassets.xlsx (Leases, Schedule) and the Financialaccounts workbook (TrialBalance rows 40 and 41, OpenAccounts E31, PubBalSht E19, PubP&L C38), their tests.

#### GAP10. Loans at amortised cost (G14)

- **Made by**: a schedule, `buildLoans`. Under `frs102-section-1a`, the effective interest rate is the rate that discounts the loan's contractual payments to `principal - arrangementFees`, and each period's interest is that rate on the carrying amount (11.15, 11.16). Under `frs105`, interest is the contractual rate on the carrying amount excluding fees, and the fees are spread straight line over the term (9.14(b), 9.15).
- **Postings**: the account is 2600. A fee paid on a purchase line naming `diya-gl:loanID` moves from its expense row to 2600, which reduces the carrying amount. The year's interest charge less the interest paid (bank code `J`, row 82) posts debit `bank-interest-paid`, credit 2600. The current portion moves to 2610 (GAP9's account and row). Each is a pounds journal the engine writes at the year end, and the package writes them to PII3's Journals sheet, whose lookup table gains 2610 to row 41; the workbook needs nothing else.
- **Check**: `book-ltd-loan-movements-named` warns when the register's drawings and repayments differ from the lines naming the loan, or when the carrying amount falls below nil.
- **Roll forward**: the register carries each loan; 2600 opens at its carrying amount.
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/posting-rules.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, the package's Journals writer, both schemas, their tests.

#### GAP11. The prior year's profit and loss and employees (G3)

- **Where it lives**: OpenAccounts already has a prior-year profit and loss block (rows 41 to 85, E43 to E84), and PubP&L columns A and B read it (A21 = OpenAccounts E54 and so on). The engine writes nils there today (`buildPublishedProfitAndLoss`, `app/lib/calculators/ltd.js` line 1855: B9, B14, B18, B54 = 0). `diya-gl:priorYear` fills it: `buildOpenAccounts` (line 1526) writes E43 to E84 from `profitAndLoss`, and `buildPublishedProfitAndLoss` sets column B from them as the template's own formulas do.
- **Source one, the prior book**: `rollForward` (`app/lib/diya-gl-roll-forward.js` line 484) writes `diya-gl:priorYear` from the old book's PubP&L: F7 to `salesTurnover`, F8 to `investmentGrants`, E12, E13 and E14 to the stock and purchases keys, F15, E21 to E43, F48, F50 and F52 to theirs. `source` is `rolled`. `averageEmployees` is the figure filed with the old year's accounts when its filing record holds one (the filed figures PII19 keeps); otherwise the average, over the year's months, of the employees and directors with a payroll line that month.
- **Source two, the filed accounts**: `new_book_from_register` reads the last filed accounts. A filed profit and loss fills `profitAndLoss` (`source` `filed`). Most small and micro filings leave the profit and loss out, and then only `averageEmployees` (`AverageNumberEmployeesDuringPeriod`) is filled, and the person enters the rest (`source` `entered`).
- **Published**: `accountsFacts` returns `priorYear` with both standards' profit and loss lines from column B, and the engine returns the current year's `averageEmployees`, worked out the same way, for GAP18.
- **Checks**: `rollForwardChecks` (line 692) checks that the carried lines equal the old book's PubP&L. `book-ltd-prior-year-period` warns when `periodEnd` is not the day before the book's period start.
- **Files**: `app/lib/calculators/ltd.js`, `app/lib/accounts-facts.js`, `app/lib/diya-gl-roll-forward.js`, `app/lib/book-checks/ltd.js`, the register-start code behind `new_book_from_register`, both schemas, their tests. No workbook part: the cells exist.

#### PII7's account

Exchange gains and losses post to 4900 by pounds journals (section 5.2's rule), reaching TrialBalance row 63 and PubP&L E39 (8.2). Section 5.2's table gains 4900 to row 63, and PII3's Journals lookup table gains it.

### 8.4 The schema version

- **A minor change, under section 7.9's rule.** Every field in 8.2 is optional; the format version does not change. Each field goes into the newest book and lines schemas on `main` when its task lands: v3 while PII2 has not landed (PII2's v4 is v3 plus `diya-gl:reverseOn`, so it inherits them), v4 after. No migration runs: a book without the fields posts the same figures.
- **Older releases.** A release before a task refuses a book that uses its field, at validation (`additionalProperties: false` on the top level, `entityInformation`, `openingBalances`, `stock`, and the `members` and `fixedAssets` items). A book that states a new account's opening only as an `OB-` line reaches an older engine's `openingPostings`, which throws naming the account. Either way the older release gives no wrong figure.
- **Release order.** Submit pins the diya-gl release carrying a task before any release writes that task's field, as for PII14.

### 8.5 Facts that differ from the board rows

1. GAP1 lists TrialBalance row 90 as free. It is Business Entertainment (8.2). The free rows are 4, 5, 18, 36, 38, 41, 45, 46, 50, 51, 52, 59 and 63.
2. PubBalSht rows 5 and 8 are empty too, and section 8 uses them.
3. GAP10 takes 2610 and row 41 from GAP9, so GAP9 lands first within W8.
4. GAP5's F50 change reaches CT600 readers in Submit; GAP17 points them at CorporationTax K35.
5. GAP9 changes the creditor split of Ltd examples with a hire purchase agreement, which GAP9's "every existing example unchanged" test cannot hold for those examples.
6. GAP11's prior-year profit and loss has a home in the workbook already (OpenAccounts rows 41 to 85), so GAP11 has no workbook part.

### 8.6 What each task takes from this section

- **GAP2**: 8.2 (1400's row) and 8.3 GAP2.
- **GAP3**: 8.2 (1500, 2700, `amountUnpaid`) and 8.3 GAP3.
- **GAP4**: 8.3 GAP4.
- **GAP5**: 8.2 (2710, `deferred-tax-charge`, `diya-gl:accountsFramework`) and 8.3 GAP5.
- **GAP6**: 8.2 (`closingSellingPrice`) and 8.3 GAP6.
- **GAP7**: 8.2 (1310, `impairment`) and 8.3 GAP7.
- **GAP8**: 8.2 (0050, `0050-amortisation`, `amortisation`, `intangibleAssets`) and 8.3 GAP8.
- **GAP9**: 8.2 (2610, 2620, `leases`, `diya-gl:leaseID`) and 8.3 GAP9.
- **GAP10**: 8.2 (`loans`, `diya-gl:loanID`) and 8.3 GAP10, after GAP9.
- **GAP11**: 8.2 (`diya-gl:priorYear`) and 8.3 GAP11.
- **GAP17**: the FRS 105 and FRS 102 lines of 8.2, and F50's readers (8.3 GAP5).
- **GAP18**: `accountsFacts().priorYear` and `averageEmployees` (8.3 GAP11).
- **PII7**: 4900 and row 63 (8.3).
- 8.4 applies to every task that adds a field.
