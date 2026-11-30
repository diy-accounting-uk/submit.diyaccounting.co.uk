<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_WAVE_SET_BRAMBLE: company reports, the due list, VAT payments and filing fee protection

## Operator assertions (verbatim)

> Please build a /wave-set out of plans: agent credentials, PLAN_COMPANY_REPORTS, PLAN_DUE_LIST,  and PLAN_DIYA_GL_DISTRIBUTION.

(operator, 2026-11-25.) Answers to the questions that finalised the set (2026-11-25): CR14 is held for the next set, so the operator looks at the reports on ci first.

> the vat payments plan should be included in PLAN_WAVE_SET_BRAMBLE.md

(operator, 2026-11-26: the rows of `PLAN_VAT_PAYMENTS.md` join this set.)

(operator, 2026-11-26: the rows of `PLAN_FILING_FEE_PROTECTION.md` join this set too.)

(operator, 2026-11-28: `PLAN_DIYA_GL_DISTRIBUTION.md` is archived to `../private.diyaccounting.co.uk/engineering/submit/archive/`, so its DIST rows and the spreadsheets waves leave this set.)

(operator, 2026-11-28: the `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_AGENT_CREDENTIALS.md` rows AC1 to AC10 leave this set and go on `NEXT.md` now.)

> add PLAN_DIYA_GL_STANDARDS.md to the bramble waveset

(operator, 2026-11-28.)

(operator, 2026-11-28: `PLAN_DIYA_GL_PRODUCT.md` and its GLX1 leave this set.)

> For each of the plans in the bramble wave set, please make sure that all the tasks in that plan are both: 1 current (still need doing) and those that still need doing are in the bramble wave set.

(operator, 2026-11-28.)

## Status

defined 2026-11-25; its rows are off `NEXT.md`, and both plans have passed `/plan-review-loop`. The operator started bramble on 2026-11-29; its waves are on `NEXT.md` as one row, BRM, with this plan as the brief. Refined 2026-11-29 against `main`: every path the rows name resolves or is a file the row creates; `AccountStack`'s Lambda count is 41 (`SubmitApplicationCdkResourceTest.java` line 309); the `AWS::Athena::NamedQuery` count is 84 (`VIEW_COUNT` 83), so a row that adds a view raises both; OPAY1 step 2 is done, so PAY6 follows only PAY4 and PAY5; no wave order or shared-file clash.

## The goal

Use what is paid for (the laptop, the subscriptions, the cloud workers) and spend least on what is billed by use. All the work is built and gated in local waves by the cloud workers (`/collab-loop`), then each repository pays for one ci deployment and one prod deployment.

## The set

- **submit, 16 rows**: CR4, CR5, CR6, CR7, CR8, CR9 (`PLAN_COMPANY_REPORTS.md`); CL4, DUE5 to DUE13 (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DUE_LIST.md`).
- **submit, VAT payments, 6 rows**: PAY1, PAY2, PAY3, PAY4, PAY5, PAY6 (`PLAN_VAT_PAYMENTS.md`).
- **submit, filing fee protection, 4 rows**: FFP1, FFP2, FFP3, FFP4 (`PLAN_FILING_FEE_PROTECTION.md`).
- **submit, diya-gl standards, 2 rows**: GLS10, GLV1 (`PLAN_DIYA_GL_STANDARDS.md`).
- **spreadsheets, diya-gl standards, 9 rows, one pull request in `../spreadsheets.diyaccounting.co.uk`**: GLS7, GLS19, GLS11, GLS12, GLS18, GLS20, GLS13, GLS17, GLS14 (`PLAN_DIYA_GL_STANDARDS.md`), built by the spreadsheets pool (`/collab-loop`, "Spreadsheets rows").
- **Beside**: OPAY1 (the operator adds Initiate payment to the sandbox application before W5, and to the production application; `PLAN_VAT_PAYMENTS.md`): the sandbox subscription is done and the production change is requested from HMRC (2026-11-28).
- **Beside, the operator's**: OCR1 (the operator posts the licence question, `PLAN_COMPANY_REPORTS.md`); ODUE2 (the operator tries the due list on this set's ci deploy, `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DUE_LIST.md`).
- **L1, the launch wave** (submit, after the ci proofs and ODUE2, on the set branch before the merge, so the set still costs one prod deploy): CR14 (the reports launch, after the operator's look at the reports on ci), DUE14 (the due list launch, with DUE10's privacy text), PAY7 (the payments launch, after PAY6 on ci and OPAY1 step 3). Each lists its activity on prod; each needs the operator's approval of its launch, asked when its other preconditions hold.
- **A1, after the diya-gl release** (a second submit pull request, after the spreadsheets pull request merges and publishes diya-gl): GLS8 (Submit reads `accountsFacts`, from the GLS7 release) and GLS15 (the receipt pages link a filing to the DIYA-GL book, from the GLS14 release).

## Rules for this set

- **Append-only shared files.** In the company reports rows, `web/public/companies-house/companyReports.page.js`, the `REPORT_MODULES` map in `app/functions/companies-house/companiesHouseCompanyReportGet.js`, `app/lib/companyReports/wording.js` and the simulator files `app/http-simulator/routes/companies-house.js`, `app/http-simulator/scenarios/companies.js` and `app/http-simulator/scenarios/filing-history.js` are treated as registries: each row adds its own render function, its own map entry and its own route or scenario block, and edits no other row's lines. The integrator merges them by keeping both sides. `i18n/cy.toml`, `web/public/submit.catalogue.toml`, `app/bin/server.js`, `REPORT_CAPABILITIES.md`, the Java names classes and the counts in `infra/test/java` are registries as always. In spreadsheets, `diya-gl/README.md` is append-only per task.
- **Nothing unlaunched shows on prod.** DUE10's change to `web/public/privacy.html` moves to DUE14, the launch, so the prod privacy page describes no processing before the due list is live. DUE13's entry links on `company-filing-deadlines.html`, `get-started.html` and the home page render only where the `due-list` activity is listed (`isActivityListedInEnvironment`), so prod shows none before DUE14. PAY2 adds the activity `vat-payment` with no `prod`; the PAY3 panel renders only where it is listed, and PAY5's "pay it" step in the published plugin skill moves to PAY7, so prod shows no payment feature before PAY7.
- **A new route comes from its Lambda's props.** `ApiStack` and `ApiRoutesStack` make each route from the `lambdaFunctionProps` of the stack that owns the Lambda (`SubmitApplication.java`, the list near line 768), with the path and method in that stack's names class (`AccountNames.java`, `HmrcNames.java`, `AuthNames.java`). No row edits `infra/main/java/co/uk/diyaccounting/submit/stacks/ApiRoutes.java`.
- **`AccountStack.java` belongs to the due list rows.** DUE5 (W1), DUE10 (W2), DUE11 (W3), DUE9 (W5) and DUE12 (W6) each add their Lambda there, one batch per wave. Its Lambda count is 41 (`SubmitApplicationCdkResourceTest.java` line 309): DUE5, DUE10 and DUE9 add one each, DUE11 none and DUE12 two, so 46 at the end of the set.
- **DUE12's routes.** Its two Lambdas go in `AccountStack.java` beside the other due-list Lambdas, and the public feed path `/api/v1/public/due-calendar/` joins the `due-list` activity's `paths` in the catalogue. The feed answers only to a hashed token, so the route on prod exposes no data before DUE14.
- **HMRC sandbox and Companies House.** DUE7, DUE8 and PAY6 prove on the proxy lane against the HMRC sandbox from a worker given ci credentials (`.claude/skills/new-cloud-session/new-cloud-session.sh creds <codename>`). CR9's real documents are the five `register-*.xhtml` files in `app/unit-tests/fixtures/filed-accounts/`.
- **diya-gl releases after Submit reads v3.** The spreadsheets pull request publishes diya-gl to npm when it merges (`publish-diya-gl.yml`). GLS11 makes the engine write v3 books, and Submit reads them only with GLS10, so the submit pull request (with GLS10) reaches prod before the spreadsheets pull request merges. The spreadsheets gate is the router `npm test` with its `VERDICT` line; the tasks follow `PLAN_DIYA_GL_STANDARDS.md` section 5.

## Waves (submit)

| Wave | Batch | Rows in order | Model | Files the batch owns |
|---|---|---|---|---|
| W1 | cr4 | CR4 | Sonnet | `app/lib/companyReports/filings.js`, its tests |
| W1 | cr5 | CR5 | Sonnet | `app/lib/companyReports/people.js`, its tests |
| W1 | cr7 | CR7 | Sonnet | `app/lib/companyReports/charges.js`, its tests |
| W1 | cr9 | CR9 | Sonnet | `app/lib/companyReports/accounts.js`, `app/services/companiesHouseCache.js` (`cachedAccountsFigures`, the `figures` trim), their tests |
| W1 | due5 | DUE5 | Sonnet | `app/services/dueListCompaniesHouse.js`, `app/functions/account/dueListRefresh.js`, `app/functions/companies-house/companiesHouseCompanyGet.js`, `AccountStack.java`, `SubmitApplication.java` (the Companies House key for `AccountStack`) |
| W1 | cl4 | CL4 | Sonnet | `web/public/companies-house/companySearch.page.js` and `companySearch.html` |
| W1 | pay-client | PAY1 | Sonnet | `app/services/hmrcPaymentClient.js` (new), `app/http-simulator/routes/hmrc-make-payment.js` (new) and its line in `app/http-simulator/server.js`, their tests |
| W1 | fee-disputes | FFP1 | Opus, Sonnet | `app/functions/billing/billingWebhookPost.js` (the dispute and early fraud warning cases), `app/services/disputeEvidence.js` (new), `app/services/activityCharges.js`, `app/data/dynamoDbActivityChargeRepository.js`, `app/services/companiesHouseSubmissionStatus.js`, `BillingWebhookStack.java`, `infra/stripe/stripe.toml`, `scripts/fee-hold-lift.mjs` (new), their tests |
| W1 | gl-read | GLS10, GLV1 | Sonnet | `scripts/build-books-bundle.mjs` (a v3 book read through the bundle), the books-import and MCP book unit tests, `web/browser-tests/booksImport.browser.test.js` (the small company summary book case) |
| W2 | cr8 | CR8 | Sonnet | `app/lib/companyReports/history.js`, the `profile` trim in `app/services/companiesHouseCache.js`, their tests |
| W2 | cr6 | CR6 | Sonnet | `app/lib/companyReports/capital.js`, its tests |
| W2 | due-page | DUE6 | Sonnet | `web/public/due.html`, its page script, `web/browser-tests/dueList.browser.test.js` |
| W2 | due-mail | DUE10 | Sonnet | `app/functions/account/dueListReminders.js`, `app/lib/accountSettings.js`, `web/public/settings.html`, `app/lib/customerEmailTemplates.js`, `app/lib/customerEmailRequest.js`, `app/data/dynamoDbDueListRepository.js`, `AccountStack.java` |
| W2 | pay-routes | PAY2 | Sonnet | the two payment Lambdas, `HmrcStack.java`, `HmrcNames.java`, `DataStack.java`, `DataNames.java`, `scripts/salt-rotation-tables.json`, the `vat-payment` activity, `app/bin/server.js`, the counts in `infra/test/java`, `scripts/delete-user-data.js` |
| W3 | due-page | DUE7 | Sonnet | the due page and its script |
| W3 | due-mail | DUE11 | Sonnet | `app/functions/account/accountSettingsPut.js`, `dueListRefresh.js`, `AccountStack.java`, the settings and email files |
| W3 | pay-panel | PAY3 | Sonnet | `web/public/widgets/vat-ways-to-pay.js` (new), its links module and browser test; `i18n/cy.toml` by union |
| W3 | fee-gate | FFP2 | Opus, Sonnet | `app/services/filingFeeGate.js` (new), `billingActivityCheckoutPost.js`, `billingWebhookPost.js` (`handleActivityChargeComplete`, `handleCheckoutComplete`, `invoice.paid`), `activityCharges.js`, `dynamoDbActivityChargeRepository.js`, `dynamoDbBundleRepository.js`, `companiesHouseConfirmationStatementPost.js` and `companiesHouseFormFiling.js` (the hold check and refund at filing, the refusal code), `mockBilling.js`, the filing fees table in `DataStack.java` and `DataNames.java`, `BillingStack.java`, `BillingWebhookStack.java`, `CompaniesHouseStack.java` (the Stripe keys and Query for the two fee Lambdas), `SubmitApplication.java`, `SubmitEnvironment.java`, `.env.ci`, `.env.prod`, `.env.proxy`, `.env.test`, `scripts/salt-rotation-tables.json`, `app/bin/dynamodb.js`, `LambdaEnvironmentWiringCdkResourceTest.java`, the counts in `infra/test/java` |
| W4 | due-page | DUE8 | Sonnet | the due page and its script |
| W4 | pay-pages | PAY4 | Sonnet | `web/public/hmrc/vat/submitVat.page.js` (`displayReceipt`), `web/public/hmrc/receipt/receipts.page.js`, `web/public/hmrc/vat/vatLiabilities.page.js`, `vatPayments.page.js`, their browser tests, the getVatLiabilities simulator step (`behaviour-tests/getVatLiabilities.behaviour.test.js`) |
| W4 | pay-mcp | PAY5 (after PAY3 in W3) | Sonnet | `mcp/lib/handoff-tools.js`, `mcp/lib/hosted-tools.js` (`HOSTED_TOOL_NAMES` only), `mcp/lib/tool-annotations.js`, `mcp/lib/server.js`, `mcp/lib/vat-payment-links.js` (new), `mcp/test/`, `web/developer/mcp-api.html` |
| W4 | fee-ops | FFP3 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js` (the `filingFees` block), `OperatorSnapshotPublish.java`, `AnalyticsStack.java`, `SubmitEnvironment.java`, `web/public/operator/dashboard.page.js`, `customerEmailSend.js`, `customerEmailTemplates.js` (the operator kinds), the email requests in `billingWebhookPost.js` |
| W5 | due-page | DUE9 | Sonnet | `app/functions/account/dueListUserRowPut.js`, `AccountStack.java`, the due page |
| W5 | pay-proof | PAY6 | Sonnet | the getVatLiabilities proxy suite and the mcpPrepareVatReturn simulator suite (a worker with ci credentials for the HMRC sandbox) |
| W5 | fee-ui | FFP4 | Sonnet | `web/public/companies-house/fileConfirmationStatement.page.js`, `changeCompanyName.page.js`, `terms.html` section 10, `privacy.html`, `faqs.toml`, `i18n/cy.toml` by union |
| W6 | due-page | DUE12 | Sonnet | `app/functions/account/dueListCalendarFeedPost.js`, `dueListCalendarGet.js`, `app/lib/dueListIcs.js`, `AccountStack.java`, `EdgeStack.java`, `scripts/delete-user-data.js`, the due page |
| W7 | look | DUE13, then the look pass | Sonnet | `web/public/company-filing-deadlines.html`, `get-started.html`, `index.html`, `web/public/lib/guide-journeys.js`; the guide screenshots (`npm run video:walkthrough`), `visual-review` and `ui-ux-pro-max` on the reports views, the due page and the drill-down |

The due page chain (DUE6, DUE7, DUE8, DUE9, DUE12) and the email chain (DUE10, DUE11) each stay on one worker across waves, as a queue.

W1 state: building (2026-11-29): cr4 flint, cr5 harbour, cr7 indigo, cr9 jasper, due5 kestrel, cl4 lantern, pay-client maple, fee-disputes nimbus, gl-read onyx; pebble integrates onto `claude/bramble-set`.

## Waves (spreadsheets)

| Wave | Batch | Rows in order | Model | Files the batch owns |
|---|---|---|---|---|
| S1 | gl-ties | GLS7 | Sonnet | the statement ties and `accountsFacts` (`PLAN_DIYA_GL_STANDARDS.md` section 3.5) |
| S1 | gl-labels | GLS19 | Sonnet | the concept and account labels, English and Welsh (section 3.11) |
| S2 | gl-v3 | GLS11, then GLS12 | Sonnet | `app/lib/provenance.js`, `scripts/build-provenance-data.mjs`, the loader and every writer (section 3.6), then the audit stamps and reversal (section 3.7) |
| S3 | gl-reject | GLS18, then GLS20 | Sonnet | the non-posted lines (section 3.10), the bank statement balances (section 3.12) |
| S3 | gl-filings | GLS13, then GLS17 | Sonnet | the filings register and period lock (section 3.8), then the v3 validation (section 3.10) |
| S4 | gl-books-page | GLS14 | Sonnet | the books page records a filing from a link (section 3.8) |


S1 state: building (2026-11-29): gl-ties cedar, gl-labels dynamo.

## Gates

- **Each wave branch** (by the integrator worker, "The integrator" in `.claude/skills/collab-loop/SKILL.md`): the merge checks and gates of `scripts/batch-check.sh` without the docker build, `npm run build:welsh` with the Welsh proof, and the simulator suites the wave touches (`companiesHouse` for the CR rows and CL4, `dueList` from DUE6 on, `getVatLiabilities` and `mcpPrepareVatReturn` for the PAY rows, `fileConfirmationStatement` for FFP2). PAY5 adds `npm ci` and `npm test` in `mcp/`, which the root `npm test` does not run. DUE7 and DUE8 add their proxy-lane journeys on a worker with ci credentials. A wave with a stack change runs `./mvnw clean verify` and names the stack resource totals against 500.
- **The set branch** (`claude/bramble-set`): every gate split across the idle workers (unit, java, browser, lint, all simulator suites), and the docker build on the laptop.

## The push

1. Rebase the set branch on `origin/main` and gate it again.
2. Push `claude/bramble-set`, open one PR whose body lists the rows by wave, and `/watch` it. The spreadsheets set branch gets its own PR in `../spreadsheets.diyaccounting.co.uk`, which merges only after the submit PR is on prod. The push makes the ci set.
3. ci proofs, inside the set's self-destruct delay, then L1 (CR14, DUE14, PAY7) on the set branch with the operator's launch approvals:
   - CR4 to CR9: the drill-down page of a test company shows the reports index and each of the six views.
   - CL4: the accounts list shows the due filings as rows.
   - DUE5: one invoke of the refresh Lambda writes the Companies House rows of a watched test company.
   - DUE6 to DUE9, DUE12: the due page lists rows, a user row saves, the feed URL answers an iCalendar file.
   - DUE10, DUE11: the reminder job runs with the setting off and sends nothing; with it on, one email reaches the synthetic test user.
   - ODUE2: the operator tries the due list on the ci set (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DUE_LIST.md` ODUE2).
   - PAY6: a sandbox payment journey started from the ci liabilities page reaches HMRC's sandbox journey, its status reads back on the liabilities page, the journey record reads by key, and the `hmrc-vat-payment-*` events are in the ci lake.
   - FFP1 to FFP4: the Proof in `PLAN_FILING_FEE_PROTECTION.md`. A subscriber within ci's 1-hour cooling-off is refused (`fee-cooling-off`); a pass-only account is refused (`fee-needs-paid-subscription`); a fee paid with another card is refunded (`fee-card-not-subscription`); a second fee is refused (`fee-subscriber-cap`); a test-card dispute and an early fraud warning on the subscription hold the account; the dashboard panel and the operator emails show them. The contest path and the refund at filing are proved by unit tests.
4. `/auto-merge` with `--merge`; `/watch` over `main`; `deploy-finish.yml` destroys the outgoing prod set.
5. prod proofs: the deploy is healthy and no new activity is listed (`company-reports` and `due-list` list no `prod`).

## After the deploy

- The spreadsheets pull request merges and publishes diya-gl; then A1 (GLS8, GLS15) as the set's second submit pull request.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed and whose rows need nothing from the waves after it. Wave 2 is a valid prefix (the reports, CL4, the due list's first page and emails). The waves after it start the next set, rebased on the new `main`.
