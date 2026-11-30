<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: diya-gl against accounting standards, part II

**Status**: held off the board by the operator (2026-11-29). The tasks are written in section 4 (2026-11-30); none goes on `NEXT.md` or into a wave set until the operator chooses which to keep. It follows `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_STANDARDS.md`, which carries GLS2 to GLS20. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## Operator assertions (verbatim)

> Start PLAN_DIYA_GL_STANDARDS_PART_II_THIS_TIME_ITS_STANDARD.md which stay off the board and include:
> - accruals and prepayments: today an in-year journal reaches no report, and GLS5 only warns about it;
> - foreign-currency translation;
> - payroll RTI;
>
> For "UK government standards for accounting software" - I mean standards for allowing a system to be purchased by a government procurement department, their standards on vendors. Can we say we are GAAP? If not part II will consider making use gap.

> For the part II stuff, I only want to bring the software up to a standard matching the what the government may procure as a quality yardstick, I am not trying to position diy accounting to sell to government. (operator, 2026-11-30)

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

- **The Ltd workbook has no journal input and no accruals or prepayments rows.** `app/templates/ltd/Financialaccounts.xlsx` has the sheets OpenAccounts, TrialBalance, MnthP&L, PubP&L, PubBalSht, PubNotes, Report, CorporationTax, CT600, WagesInterface, Stock and Admin. Its trial balance is opening balances plus the sales, purchases, bank and payroll workbooks plus the fixed asset schedule, stock, hire purchase, dividends and share issues (`buildTrialBalance`, `app/lib/calculators/ltd.js` line 1602, mirrors it). Part I's rule is that the engine matches the workbook, so an in-year journal that reaches the reports needs either a workbook change or a decision that the DIYA-GL book may differ from the spreadsheet for journal lines (OPII1).
- **Where a journal line stops today.** `reasonApart` (`app/lib/posting-rules.js` line 278) lists an in-year journal line apart at line 281 ("no calculator row reads it"); only an opening line (`OB-`) posts. `book-journal-reaches-no-report` (`app/lib/book-checks.js` line 549) warns on each one.
- **Journals already exist as data.** `addJournalEntry` (`app/lib/diya-gl-edits.js` line 479) writes a balanced entry with a reason and an entry type (`ENTRY_TYPES` line 451: standard, adjusting, recurring, reclassifying, other); `reverseEntry` (line 574) writes the mirror, with `diya-gl:reversesEntry` and an optional `postingDate`.
- **The Company chart has no accruals or prepayments account.** `COMPANY_PLACEMENTS` (`app/lib/account-classes.js` line 116) has debtors 1300, long-term debtors 1400, trade creditors 2100, net wages 2150, dividends 2160, VAT 2200, PAYE 2400 and 2410, corporation tax 2300, directors' loan 2500, long-term creditors 2600. FRS 105 lets prepayments and accrued income sit in debtors and accruals and deferred income in creditors, so new accounts need not add published lines.
- **Currency today.** The lines schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json` line 79) has `amountCurrency` and no rate field. XBRL GL's multi-currency module names the fields a translation needs: `amountOriginalAmount`, `amountOriginalCurrency`, `amountOriginalExchangeRate`, `amountOriginalExchangeRateDate`, `amountOriginalExchangeSource`.
- **Payroll today.** A payroll line carries `diya-gl:employeeID`, `grossPay`, `incomeTax`, `employeeNI`, `employerNI` and `netPay`. `payrollPostings` (`app/lib/posting-rules.js` line 244) debits wages and employer's NI and credits PAYE (account 2400, line 85) and net wages (2150). The book holds no National Insurance number, tax code, NI category letter, pay frequency, year-to-date figures, student loan or pension, which a Full Payment Submission needs. `PLAN_MICRO_PAYROLL.md` builds RTI filing in Submit; part II gives it the book's figures.
- **Gates in spreadsheets.** `npm test` (the router) with its `VERDICT` line; a workbook change also regenerates the packages and passes the reconciliation (the `orient-spreadsheets` and `excel` skills). Gates in submit: `npm test`, `cd mcp && npm test`, `npx eslint` and `npx prettier --check` on each changed file.

### 4.2 The task table

| Label | Task | Waits on | Class | Model | Size | Repository |
| --- | --- | --- | --- | --- | --- | --- |
| OPII1 | Decide how in-year journals reach the reports | nothing | human-driven (decision) | operator | 0 files | none |
| PII1 | Design: journal postings, the accruals and prepayments accounts, reversal | OPII1 | machine-only | Opus | 1 file | submit (this plan) |
| PII2 | The engine posts in-year journals to the trial balance | PII1 | machine-only | Sonnet | ~8 files | spreadsheets |
| PII3 | The Ltd workbook takes journals and the new accounts | PII1, and OPII1 choosing the workbook | machine-only | Sonnet | ~6 files | spreadsheets |
| PII4 | An accrual or prepayment reverses on the first day of the next period | PII2 | machine-only | Sonnet | ~5 files | spreadsheets |
| PII5 | Submit files the journals' figures | PII2 released to npm | machine-only | Sonnet | ~6 files | submit |
| OPII2 | Decide whether to build foreign currency | nothing | human-driven (decision) | operator | 0 files | none |
| PII6 | Foreign lines carry their original amount and rate | OPII2 | machine-only | Sonnet | ~6 files | spreadsheets |
| PII7 | Year-end retranslation and exchange differences | PII6 | machine-only | Opus | ~6 files | spreadsheets |
| PII8 | PAYE due by tax month, reconciled to the PAYE account | nothing | machine-only | Sonnet | ~4 files | spreadsheets |
| PII9 | GAAP evidence register: each FRS 105 and FRS 102 Section 1A requirement against the code | nothing | machine-only | Opus | 1 file | submit (this plan) |
| PII10 | The product states its UK GAAP claim | PII9, PII2, PII5 | machine-only | Sonnet | ~4 files | submit |
| PII11 | Yardstick gap list: Submit and the spreadsheets against each standard in section 3 | nothing | machine-only | Sonnet | 1 file | private |
| PII12 | Close the gaps PII11 finds, and publish the security and data protection record | PII11 | machine-only | Opus | ~3 files | private, submit |

### 4.3 Briefs

#### OPII1. Decide how in-year journals reach the reports

- **Choose one.** (a) Change the Ltd workbook (`Financialaccounts.xlsx`) so the spreadsheet also takes journals and the new accounts (PII3), and the engine keeps matching the workbook. (b) Leave the workbook as it is: the DIYA-GL book and Submit post journals, and the spreadsheet does not; the rule "the engine matches the workbook" then has a stated exception for journal lines.
- **What each gives.** (a) keeps one set of figures for spreadsheet customers and book customers, and costs a package release and its reconciliation work. (b) is faster and leaves spreadsheet customers without accruals.
- **Where it lands.** The answer goes into PII1's brief in this plan.

#### PII1. Design: journal postings, the accruals and prepayments accounts, reversal

- **Repository**: submit (this plan's section 5); reads spreadsheets.
- **Do**: decide and write: (1) the posting rule for an in-year journal line (each line posts its own `debitCreditCode` and `amount` to its `accountMainID`, which must be declared in the chart); (2) two Company accounts and their numbers, classes and placements: prepayments and accrued income (asset, inside debtors for FRS 105, its own FRS 102 concept `PrepaymentsAccruedIncome` or inside debtors), accruals and deferred income (liability, inside creditors within one year for FRS 105, `AccrualsDeferredIncome` for FRS 102); (3) which trial balance and published rows each account reaches, in the engine and, for OPII1 (a), in the workbook; (4) how an accrual or prepayment is marked for reversal (an `entryType` value or a field such as `diya-gl:reverseOn`), with the schema version and migration; (5) which checks change (`book-journal-reaches-no-report` becomes a check that a journal line posts to a declared account); (6) the roll forward (`rollForward`, `app/lib/diya-gl-roll-forward.js` line 484) of the new balances. Cite each FRS paragraph checked against the standard's text.
- **Achieves**: one design that PII2 to PII5 build from, so the engine, the workbook and Submit agree.

#### PII2. The engine posts in-year journals to the trial balance

- **Repository**: spreadsheets. **Saved book**: figures change only in books that hold in-year journal lines.
- **Do**: per PII1: remove the in-year journal exclusion in `reasonApart` (`app/lib/posting-rules.js` line 281) and add the journal posting rule; carry journal movements into `buildTrialBalance` (`app/lib/calculators/ltd.js` line 1602) and the statements; add the two accounts to `COMPANY_PLACEMENTS` (`app/lib/account-classes.js` line 116) and to `accountsFacts` (`app/lib/accounts-facts.js` line 86); change `journalReachesNoReportWarning` (`app/lib/book-checks.js` line 549) per PII1; `trialBalance` in `app/lib/book-queries.js` (line 281) shows the journal lines.
- **Tests**: a Company example with an accrual journal: the trial balance balances, the accrual reaches creditors and the expense, and every existing Ltd example's figures are unchanged. Each new check flips when one input is corrupted.
- **Achieves**: the accrual basis for company accounts in the DIYA-GL book, the gap section 1 names first.

#### PII3. The Ltd workbook takes journals and the new accounts

- **Repository**: spreadsheets (package pipeline). Runs only when OPII1 chooses (a).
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

#### OPII2. Decide whether to build foreign currency

- **Choose one.** (a) Build PII6 and PII7, so a book can hold an amount in another currency. (b) Keep books in pounds: a diya-gl/3 book already refuses another currency, and a diya-gl/2 book warns. The customer converts to pounds before entry.
- **What each gives.** (a) serves a business that invoices or buys in euros or dollars. (b) costs nothing and is already complete.

#### PII6. Foreign lines carry their original amount and rate

- **Repository**: spreadsheets. **Saved book**: a schema minor change; no existing book changes.
- **Do**: add `amountOriginalAmount`, `amountOriginalCurrency`, `amountOriginalExchangeRate`, `amountOriginalExchangeRateDate` and `amountOriginalExchangeSource` to the v3 lines schema (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json`); `amount` stays in pounds and equals the original amount times the rate, rounded to the penny; change the refusal at `app/lib/diya-gl-schema.js` line 292 to allow a line whose `amount` is in pounds and whose original fields are complete; a check for the arithmetic and for a missing rate source.
- **Tests**: a EUR invoice converts at its stated rate; a line with a rate and no source warns; existing books validate unchanged.
- **Achieves**: a foreign invoice recorded at its transaction-date rate, with an audit trail of the rate.

#### PII7. Year-end retranslation and exchange differences

- **Repository**: spreadsheets.
- **Do**: at the year end, monetary items held in another currency (a foreign bank account, foreign debtors and creditors still open) retranslate at the closing rate; the difference posts to an exchange gains and losses account in profit and loss; settled items post their realised difference. Cite the FRS 102 section 30 and FRS 105 paragraphs.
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
