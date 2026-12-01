<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# IAX3: dividends, savings, employments and pensions income

HMRC's Dividends Income, Savings Income, Employments Income and Pensions Income APIs (all version 2.0), end to end, in the `HmrcItsaAddOnsStack` IAX2 created. Built to the design in `PLAN_ITSA_APPROVAL.md` ("The Income Tax add-ons", "The design"). Not listed on prod: the `itsa-income` activity runs on local, test, simulator, proxy and ci.

## Sixteen Lambdas, where the plan says seventeen

The design's endpoint table lists 3 dividends, 2 savings account, 2 savings, 3 employments, 2 employment pay, 1 ignore and 3 pensions routes: 16. Its prose says 17. This batch builds the 16 the table lists.

| Route | Lambdas | HMRC path |
|---|---|---|
| `GET, PUT, DELETE /api/v1/hmrc/itsa/dividends` | `hmrcItsaDividends{Get,Put,Delete}` | `/individuals/dividends-income/uk/{nino}/{taxYear}` |
| `GET, POST /api/v1/hmrc/itsa/savings-accounts` | `hmrcItsaSavingsAccounts{Get,Post}` | `/individuals/savings-income/uk-accounts/{nino}` |
| `GET, PUT /api/v1/hmrc/itsa/savings` | `hmrcItsaSavings{Get,Put}` | `/individuals/savings-income/uk-accounts/{nino}/{taxYear}/{savingsId}` |
| `GET, POST, DELETE /api/v1/hmrc/itsa/employments` | `hmrcItsaEmployments{Get,Post,Delete}` | `/individuals/employments-income/{nino}/{taxYear}[/{employmentId}]` |
| `GET, PUT /api/v1/hmrc/itsa/employment-pay` | `hmrcItsaEmploymentPay{Get,Put}` | `…/{employmentId}/financial-details` |
| `POST /api/v1/hmrc/itsa/employment-ignore` | `hmrcItsaEmploymentIgnorePost` | `…/{employmentId}/ignore` or `/unignore`, by the body's `ignore` |
| `GET, PUT, DELETE /api/v1/hmrc/itsa/pensions-income` | `hmrcItsaPensionsIncome{Get,Put,Delete}` | `/individuals/pensions-income/{nino}/{taxYear}` |

Each Lambda file is its parameters and its HMRC call on `defineAddOnRoute` in `app/services/itsaAddOnRequest.js` (new in this batch), which builds the ingest handler, the worker and the send. `addOnParameters` takes `{ taxYear: false }` for the savings account routes, which HMRC keys by the NINO alone. The money checks are `moneyField` (0 to 99,999,999,999.99, rounded to pence; the employment's tax to date may be below nothing, for a payroll refund) and `presentFields`.

## The page

`hmrc/itsa/income.html` with `income.page.js`, linked as dashboard step 10 "Other income" after CIS deductions (steps 10 to 13 became 11 to 14):

1. Dividends: the two UK figures, a save and a delete.
2. Savings interest: each account with its untaxed and taxed interest for the year and its own save; an add-account field.
3. Employments: HMRC's jobs and the person's own, each with its pay and tax for the year and a save; HMRC's job has "Leave this job out of the year" or "Count this job again"; the person's own has a delete; an add-a-job form.
4. Foreign pensions: one pension's country, amount before tax, foreign tax and taxable amount; a save and a delete. Overseas pension contributions are in the Lambda and the simulator, and not on the page.

A read HMRC answers with 404 shows the section empty. After each write the year loads again and a line says what HMRC now has, with the receipt id.

Receipt kinds `itsa-dividends`, `itsa-savings`, `itsa-employments`, `itsa-pensions-income`. 91 Welsh entries: 80 in a new `itsa-income.*` section, 4 receipt kinds, 3 new dashboard entries and 4 renumbered.

## Simulator

`app/http-simulator/routes/itsa-{dividends,savings,employments,pensions-income}.js` on one shared check module, `itsa-income-checks.js`, and one generic income store in `state/store.js` (`storeIncomeRecord`, `getIncomeRecord`, `deleteIncomeRecord`, `listIncomeRecords`). Each NINO and year starts with one HMRC-held employment ("Pennine Builders Merchants Ltd", pay £18,250, tax £1,136) that can be ignored and unignored but not deleted; custom employments can be added, paid and deleted. `NOT_FOUND` answers a read with 404.

## Infra

| Item | Value |
|---|---|
| `HmrcItsaAddOnsStack` | 40 functions, 381 resources of 500; a test now holds it under 500 |
| DataStack | 16 async tables, no stack outputs for them, so DataStack holds 157 outputs of CloudFormation's 200 |
| Counts, own commits | Lambda count 8 -> 40 (queues 8 -> 40); Custom::AWS 168 -> 200; Custom::EnsurePitr 74 -> 90; API routes 245 -> 268, corrected 268 -> 267 |
| Allowlist | the 16 handlers' unused imports, and `RECEIPTS_DYNAMODB_TABLE_NAME` for the 6 reads |

IAX4 adds 13 async Lambdas in its own `HmrcItsaReliefsStack` and 13 tables. DataStack then reaches about 430 resources; its outputs stay at 157 if IAX4 also leaves them out.

## Also changed

- `behaviour-tests/itsaCisDeductions.behaviour.test.js` and the new suite wait for HMRC's sign-in page after the load click. Without the wait the first sign-in step could screenshot mid-navigation and hang until the test timed out; IAX2's report records one such hang, and this suite showed it once before the fix.

## Left for the next row

- No Welsh copy of `income.html`.
- The suite is in the simulator list only, not the probe lists.
- No confirmation before a delete.
- Overseas pension contributions have no page fields.

## Gate runs

| Gate | Result |
|---|---|
| `npm run bundle` | pass |
| `npm test` | 899 files, 17316 tests pass, 6 skipped |
| `npx eslint` on the changed JS | 0 errors; 1 warning on an unchanged line of `app/lib/customerEmailTemplates.js` |
| `npx prettier --check` on the changed files | pass |
| `./mvnw spotless:check` | pass |
| `./mvnw clean verify` | 612 tests pass |
| `flock /tmp/submit-simulator.lock npm run test:itsaIncomeBehaviour-simulator` | pass (2.1 min), twice |
| `npm run test:itsaCisDeductionsBehaviour-simulator`, after the sign-in wait | pass |
| `web/browser-tests/itsaIncome.browser.test.js` and the CIS browser test | 12 pass |
