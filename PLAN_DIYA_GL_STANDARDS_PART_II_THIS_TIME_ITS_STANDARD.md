<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl against accounting standards, part II

**Status**: every task (PII1 to PII21, and the decision OPII3) is a row on `NEXT.md` (operator, 2026-11-30: board all of part II; PII13 to PII21 and OPII3 plan the ledger work that `PLAN_MICRO_PAYROLL.md`, `PLAN_SELF_ASSESSMENT.md` and `PLAN_AMENDED_ACCOUNTS.md` need); section 4 holds the briefs the rows cite. Not in a wave set. The operator answered both decisions on 2026-11-30: journals reach the Ltd workbook too, and the ledger may carry other currencies while the spreadsheets and diya-gl.co.uk use pounds only. It follows `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS.md`, which carries GLS2 to GLS20. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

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
- **Where employee identity lives.** A Full Payment Submission needs each employee's National Insurance number, date of birth, address and gender. By default Submit's payroll store holds them and the book holds the pay-run figures and the register fields it has (`PLAN_MICRO_PAYROLL.md` PR2 decides storage); OPII3 asks the operator to confirm that or to choose the book.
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
| OPII3 | Decide where employee identity lives: Submit's payroll store, or the book | nothing | human-driven (decision) | operator | 0 files | none |
| PII16 | The employee identity fields in the book | OPII3 choosing the book, PII14 | machine-only | Sonnet | ~4 files | spreadsheets |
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

#### OPII3. Decide where employee identity lives

- **Choose one.** (a) Submit's payroll store holds each employee's National Insurance number, date of birth, address and gender; the book holds the pay-run figures and the register fields (the default). (b) The book holds them too.
- **What each gives.** (a) keeps personal data out of a file the customer downloads, shares or sends to an accountant, and Submit's store keeps it under Submit's own retention and access rules. (b) makes the book complete on its own, so another tool can file RTI from it, and puts personal data in every copy of the book.
- **Where it lands.** The answer goes into PII13's design and `PLAN_MICRO_PAYROLL.md` PR2. PII16 runs only when the answer is (b).

#### PII16. The employee identity fields in the book

- **Repository**: spreadsheets. Runs only when OPII3 chooses the book.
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
