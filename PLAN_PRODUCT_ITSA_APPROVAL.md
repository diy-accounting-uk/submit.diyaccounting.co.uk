<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: ITSA production approval, the software finder listing and the Income Tax account view

The build is done and proven in the sandbox; its plan is archived at
`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ITSA_PHASE_2.md`. This plan
carries what stands between that build and real customers: HMRC's production access for Income
Tax (MTD), the software finder listing, the Income Tax ad group, and the unhide rows that put the
forms on prod. It also carries the Income Tax account view from HMRC's Self Assessment Accounts
API (ISA1 to ISA8).

Held off the board by the operator (2026-12-15): no task of this plan is on `NEXT.md`, and none returns there until the operator says so.

Status (2026-11-26): IA5 to IA10 and UH1 to UH3 are open, and each waits on HMRC's early-2027
update on 2027-28 production access. ISA1 to ISA7 landed with cairn (PR #919, 0f481d0ff) and ISA8 with cinder (3afd15f04). The ISA pages reach prod with UH3. IA5 to IA10 and UH1 to UH3 stay here until HMRC's update.

## Operator assertions (verbatim)

> refresh and then extend PLAN_PRODUCT_ITSA_APPROVAL.md to include 'the account balance, charges and
> transactions, payments and their allocation, coding-out details' from Self Assessment Accounts
> (MTD) 4.0.

(operator, 2026-11-26.)

> Please list all the ITSA tasks hanging off O11

> Create a new plan doc for all these: [the seven items below] as well as O11 called
> PLAN_PRODUCT_ITSA_APPROVAL.md and move items out of PLAN_ITSA_PHASE_2.md and NEXT.md and BACKLOG.md that
> hang off O11 as well as O11 into PLAN_PRODUCT_ITSA_APPROVAL.md. Include that email in
> PLAN_PRODUCT_ITSA_APPROVAL.md and your appraisal of it.

The seven items as listed on 2026-10-03, before HMRC's letter was read:

> 1. O11, the send. `../private.diyaccounting.co.uk/hmrc/itsa/DRAFT_EMAIL_ITSA_RECOGNITION.md` to
>    SDSTeam@hmrc.gov.uk from antony@diyaccounting.co.uk, inside HMRC's 14-day window, which closes
>    2026-10-09. The evidence for each claim is in
>    `../private.diyaccounting.co.uk/hmrc/itsa/evidence/README.md`.
> 2. The production-credentials email, when SDST answers:
>    `../private.diyaccounting.co.uk/hmrc/itsa/DRAFT_EMAIL_ITSA_PRODUCTION_CREDENTIALS.md`, same
>    folder. One application covers recognition and production credentials.
> 3. The Production Approvals Checklist, when SDST sends it: a session fills it from
>    `../private.diyaccounting.co.uk/hmrc/itsa/ITSA_PRODUCTION_APPROVALS_CHECKLIST.md` (plan T10),
>    and you return it.
> 4. The software finder listing, asked for in the same exchange: product name, what it supports,
>    pricing, accessibility position, to HMRC's software vendor team (plan step 6).
> 5. B10 closes (BACKLOG 10, ITSA phase 1) on the send; nothing is left to build.
> 6. BACKLOG 11 closes on recognition and production credentials.
> 7. The Income Tax ad group, after recognition: a session adds it to `infra/google/ads/ads.toml`'s
>    "Search: MTD VAT" campaign (keywords and copy in the parent of 8816f93c, PR #414) and applies
>    with `npm run ads:sync -- --apply` on your yes.

Earlier assertions this plan inherits from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ITSA_PHASE_2.md`:

> ITSA build, phase 2: annual summaries, final declaration, then the ITSA recognition
> application and finder listing.

> **Parked by operator decision 2026-09-05**: build against the test APIs and have something
> running before making the case; the two emails to HMRC then go out together.

## HMRC's letter of 30 September 2026

Received at antony@diyaccounting.co.uk on 2026-09-30 16:35 from the Software Developer Support
Team (noreply@developer.tax.service.gov.uk), subject "MTD ITSA APIs – Update on Production Access
Arrangements". The body, with the mail client's chrome and the standing footer removed:

> Dear Antony Cartwright,
>
> On 10 August 2026, HMRC announced a temporary pause on new production access applications. HMRC
> has now completed its review of production access arrangements for MTD ITSA software products.
>
> **Review decisions**
>
> HMRC will not accept any new production access requests for software products supporting
> 2026-27, except:
>
> - production access requests submitted before the closure took effect on 10 August; and
> - requests for production access to support 2026-27 end-of-year obligations where production
>   access has already been granted for quarterly obligations for the same software product.
>
> Applications that remain within scope of the current arrangements will continue to be assessed
> against HMRC's existing production access readiness criteria (see below). Applications that do
> not meet those criteria or are not supported by the required evidence will be refused.
>
> **Looking Ahead**
>
> Following completion of the review of current production access arrangements, HMRC is now
> developing the future processes, criteria and operational arrangements for MTD ITSA production
> access. This work is intended to establish a sustainable model that supports a high-quality,
> secure and resilient software ecosystem.
>
> This update reflects HMRC's current position. Decisions are still required regarding future
> production access and onboarding arrangements. HMRC will provide an update once this work has
> concluded and the necessary governance decisions have been taken.
>
> HMRC expects to provide information by early 2027, including:
>
> - timing for 2027-28 production access applications for existing software developers seeking
>   production access for their software to support 2027-28 obligations and for new software
>   developers seeking production access for their software;
> - the production access criteria and readiness requirements that will apply;
> - the application and onboarding process; and
> - any supporting guidance and key milestones to be aware of.
>
> Thank you for your continued engagement with the MTD ITSA programme.
>
> Kind regards,
>
> Louise Tarpy
> Head of External Software Integration
>
> ---
>
> **Making Tax Digital for ITSA - Getting ready for Production Access**
>
> Our SLA assumes applications are 'ready' when the request for production access is made;
> however, a significant proportion of applications received are failing to meet the MTD ITSA
> readiness criteria, leading to delays, rework, and increased processing times.
>
> Before requesting production access, you must ensure your software is fully built, tested, and
> complies with:
>
> - MTD ITSA end-to-end service guide requirements
> - MTD Minimum Functional Standards (MFS)
> - Process for being granted Production access
> - Developer Hub Terms of Use (ToU)
>
> HMRC is unable to support applications into production that do not meet these standards.
> Failure to ensure your software meets these standards, before submitting your request, may
> result in delays or refusal of your application.
>
> **Defining 'ready'**
>
> To be granted production access, your software must:
>
> - Be built in line with MTD end-to-end service guide requirements, delivering the required
>   behaviours and embedding all relevant APIs as part of a complete end-to-end user journey.
> - Meet Minimum Functional Standards for your product's scope, supporting relevant income types,
>   accounting methods and submission types, and correctly handling obligations and business
>   details.
> - Meet digital record-keeping requirements; submissions and amendments must be derived from
>   digital records only (no manual entry).
> - Adhere to HMRC's Terms of Use, meeting ToU expectations, including acceptable use, data
>   handling, user consent, and accurate representation of your product and its capabilities.
> - Be fully tested and ready for real users; all relevant endpoints and complete user journeys
>   should be tested, including error handling for both success and failure scenarios. Note:
>   testing logs are automatically deleted after 30 days; you therefore need to ensure that you
>   have tested recently, prior to requesting production access.
> - Handle data securely and support portability; appropriate security controls must be in place
>   across data handling, user authorisation, development practices and incident management,
>   ensuring the protection of customer data and the integrity of HMRC services. Users must be
>   able to access and export their records.
> - Submit all required Fraud Prevention Headers; fraud prevention headers must be included and
>   compliance evidenced, for all relevant API calls - see Fraud Prevention Header guidance.
> - Provide a clear and stable customer experience, with data correctly displayed, errors surfaced
>   clearly, limitations explained and appropriate disclaimers shown.
> - Use of AI tools: Where AI tools are used in development, supporting materials and
>   communications, developers must apply appropriate assurance. Any AI-assisted outputs must be
>   reviewed, tested and validated to ensure they are accurate and compliant with HMRC
>   requirements. Developers remain fully accountable for their software and must be able to
>   evidence assurance applied; unverified or generic outputs will be rejected.
>
> Software Developer Support Team
> HMRC CDIO EPS | Enterprise Integration Services

## Appraisal

**Neither exception admits us, so no 2026-27 application can succeed.**

- Exception 1 needs a request lodged before 10 August 2026. The mail mirror of both mailboxes,
  read through 2026-10-03, holds no ITSA production access request from us; the recognition and
  production-credentials emails are unsent drafts in `../private.diyaccounting.co.uk/hmrc/itsa/`.
  The 10 August announcement itself is absent from both mailboxes, so we were not on the ITSA
  developer list it went to.
- Exception 2 needs quarterly access already granted for the product. Our production credentials
  cover VAT (MTD) only.
- A 2026-27 application sent now is refused by the letter's own terms, and the refusal sits on
  the record HMRC reads in 2027.

**What the letter opens.**

- The 2027-28 round. HMRC names "existing software developers" as a group it will brief by early
  2027 on timing, criteria and process. We are one through the VAT credentials.
- HMRC keeps sandbox testing logs for 30 days. The eight ITSA suites run against ci on demand,
  so IA5 meets the recency requirement with one dispatch in the month the application goes.
- Readiness, line by line against the letter: end-to-end journey (quarterly update to final
  declaration, both income types), minimum functional standards (all nine APIs, D9), digital
  records (the DIYA-GL import is the source, no manual entry path), terms of use, tested
  journeys with error handling (the eight suites and the three sandbox years of 2026-09-25),
  export (the receipts and the book download), fraud prevention headers (validator clean on the
  ci deployment), customer experience (disclaimers and limits on the calculation and declaration
  pages). The AI-assurance line asks the application to say how AI-assisted output was
  reviewed and tested. This repository's record answers it (every change behind a PR with CI
  gates, the sandbox transcripts, the evidence pack with a check per claim), in row 14 of the
  checklist.

## HMRC production access for Income Tax, as of 2026-11-26

- **Held**: production credentials for VAT (MTD) only, on the production application CMQAA-531.
  No Income Tax API has production access.
- **Our note**: antony@diyaccounting.co.uk wrote to `SDSTeam@hmrc.gov.uk` on 2026-10-03 (text in
  `../private.diyaccounting.co.uk/hmrc/itsa/DRAFT_EMAIL_ITSA_2027_NOTE.md`). It asked to be in
  the 2027-28 notifications, and whether a readiness review or the Production Approvals Checklist
  can be lodged before the window opens.
- **SDST's answer**: Nathan Watson replied on 2026-10-05 and asked us to set up email preferences
  in the Developer Hub (`mail/antony@diyaccounting.co.uk/2026/10/5/1a10c449f358f10e.eml`). The
  operator set them up (2026-11-06). The question about an early readiness review has no answer.
- **Since then**: Developer Hub notices reach antony@diyaccounting.co.uk (the latest on
  2026-11-25). None is about 2027-28 production access.
- **The Developer Hub**: the Self Assessment Accounts API page (updated 2026-11-25) still says
  that HMRC no longer accepts production requests for new 2026-27 quarterly update products.
- **Recognition and the software finder**: neither is applied for. Both wait on HMRC's update.

**What waits.** The recognition application, the production-credentials email, the checklist,
the finder listing and the Income Tax ad group all wait on HMRC's early-2027 update. The ad group
must not run before recognition, because the product could not deliver what it advertised.

## Board

The rows below are this plan's open work, in board order.

### Blocked on HMRC's early-2027 update

Each waits on HMRC publishing the 2027-28 timing, criteria and process. When that arrives, a
session re-reads the criteria against the Appraisal and rewrites these rows before the first
send.

- [ ] **IA5. The sandbox re-run.** Within 30 days before the application: dispatch the eight
  ITSA behaviour suites and the account suite (ISA7) against ci, and
  `scripts/itsa-sandbox-year.js` for 2023-24, 2025-26 and 2026-27
  (`_developers/hmrc/ITSA_PHASE_2_SANDBOX.md`, "The command"); record the run ids and the
  sandbox application id in the evidence README. **Owner**: Claude Code. **Model**: Haiku.
  **Size**: 1 file (private).
- [ ] **IA6. The recognition application.** The operator sends
  `../private.diyaccounting.co.uk/hmrc/itsa/DRAFT_EMAIL_ITSA_RECOGNITION.md` to
  `SDSTeam@hmrc.gov.uk` from antony@diyaccounting.co.uk, rewritten first for the 2027-28 process,
  with the evidence README's check per claim. The rewrite also corrects row "Testing in the last
  two weeks" of `../private.diyaccounting.co.uk/hmrc/itsa/hmrc_questionnaire_itsa_pass_diy_accounting_limited_v1.md`,
  which still gives HMRC's log window as 14 days (it is 30). The application's subscriptions
  include Self Assessment Accounts (MTD) 4.0, and the email names its reads (ISA8). **Owner**:
  Operator (send), Claude
  Code (the rewrite). **Model**: Sonnet. **Size**: 2 files (private).
- [ ] **IA7. The production-credentials email.** When SDST answers:
  `../private.diyaccounting.co.uk/hmrc/itsa/DRAFT_EMAIL_ITSA_PRODUCTION_CREDENTIALS.md`, same
  folder; one application covers recognition and production credentials. **Owner**: Operator.
  **Model**: none. **Size**: 0 files.
- [ ] **IA8. The Production Approvals Checklist.** When SDST sends it, a session fills it from
  `../private.diyaccounting.co.uk/hmrc/itsa/ITSA_PRODUCTION_APPROVALS_CHECKLIST.md` and the
  operator returns it. **Owner**: Claude Code (fill), Operator (return). **Model**: Haiku.
  **Size**: 1 file (private).
- [ ] **IA9. The software finder listing.** Asked for in the same exchange, to
  `makingtaxdigital-softwarevendors@hmrc.gov.uk`: product name, what it supports (quarterly
  updates, loss claims and a final declaration for self-employment and UK property income),
  pricing, accessibility position. **Owner**: Operator. **Model**: none. **Size**: 0 files.
- [ ] **IA10. The Income Tax ad group.** After recognition: a session adds it to
  `infra/google/ads/ads.toml`'s "Search: MTD VAT" campaign (keywords and copy in the parent of
  8816f93c, PR #414) and applies with `npm run ads:sync -- --apply` on the operator's yes. The
  campaign is `PAUSED` in `ads.toml` (ADS5), so the ad group serves only when the operator also
  un-pauses the campaign. **Owner**: Claude Code. **Model**: Haiku. **Size**: 1 file.

### Unhide on prod

HIDE1 hid these from prod with an environment rule (the catalogue's `environments`, the page
guard in `web/public/widgets/entitlement-status.js`, `enforceBundles` on the practice handlers).
Unhiding one is that rule with `prod` added, and the availability table and dates on
`web/public/mtd-calendar.html` in the same change. The last precondition of each is the
operator's approval to enable it for live users on prod.

- [ ] **UH3. Income Tax forms.** The Income Tax activities it unhides include
  `self-employed-account` (ISA2) and `itsa-payment` (ISA6). The "HMRC Income Tax (MTD)" row of
  `AVAILABILITY` in `scripts/build-mtd-calendar.mjs` names the account and the payment in its
  note, and `web/public/privacy.html` gains the account view and the payment journey record.
  Preconditions: HMRC's recognition and production credentials for the ITSA APIs, Self
  Assessment Accounts among them (IA7); each activity in a bundle sold on prod; the operator's
  approval, asked when the other preconditions hold (operator, 2026-11-22: not given ahead).
  The Income Tax tools of `HOSTED_TOOL_NAMES` (`derive_itsa_*`, `submit_itsa_*`, `derive_uk_property_*`) join `PROD_HOSTED_TOOL_NAMES` in the same change, with `web/public/mcp.html` and a plugin version (operator, 2026-11-28: the MCP launched with prod's current tools, `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_HOSTED_MCP.md` MCP1).
  When `resident-se` is listed on prod (IP1, garnet's review of 2026-12-01): `resident-pro` includes `resident-se`, or the bundles page (`web/public/bundles.page.js` `holderIncludingThis`, line 364) shows a bundle as included by its activities, so a Pro holder is not offered Resident SE; `web/public/terms.html` gains the Resident SE row and Pro's "Everything in Resident VAT, Resident Ltd and Resident SE"; the day pass's `passSummary` (catalogue line 50, Welsh line 51) names the quarterly updates; and the six-use yearly link of `resident-se-comp` for spreadsheets customers is made on `web/public/operator/campaign-passes.html`.
  **Owner**: Claude Code (build), Operator (approval). **Model**: Sonnet. **Size**: ~8 files.
- [ ] **UH2. Income Tax and diya-gl storage in Resident Pro.** `prod` on the `self-employed*` and
  `diya-gl-storage` activities. Preconditions: UH3; the operator's approval, asked when the other preconditions hold
  (operator, 2026-11-22: not given ahead). Resident Pro is already listed on prod.
  **Owner**: Claude Code (build), Operator (approval). **Model**: Sonnet.
  **Size**: ~3 files.
- [ ] **UH1. Practice.** Preconditions: HMRC production credentials for the Agent
  Authorisation API on Submit's production application; HMRC's approval of agent use; practice
  sold in a bundle on prod (Resident Tax Agent: `prod` in its `listedInEnvironments` and on the `practice` activity); the operator's approval, asked when the other preconditions hold (operator, 2026-11-22: not given ahead). The practice tools of `HOSTED_TOOL_NAMES` (`list_clients`, `add_client`, `move_book_to_client`, `invite_client`, `client_authorisation_status`, `run_for_clients`) join `PROD_HOSTED_TOOL_NAMES` in the same change (operator, 2026-11-28). **Owner**: Claude Code
  (build), Operator (approval). **Model**: Sonnet. **Size**: ~5 files.

### Dependency graph

```
HMRC's early-2027 update ──► IA5 ──► IA6 ──► IA7 ──► IA8 ──► IA10
                                               └──► IA9
IA7 ──► UH3 ──► UH2 ──► UH1
```

Backlog row 11 (ITSA phase 2 and the recognition application) closes with IA7.

## The Income Tax account view (Self Assessment Accounts API 4.0)

A customer under MTD Income Tax sees their HMRC account in Submit: the balance, what is due and
when, the charges by tax year, the payments and how HMRC allocated them, and the coding-out
amounts. A practice sees the same for a client it is the main agent for. From the account, the
customer pays through the ways-to-pay panel of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md`, with `taxRegime`
`SelfAssessment`.

ISA1 to ISA8 are on `main`. The pages stay off prod until UH3 opens MTD Income Tax there.

### The facts the ISA rows rely on

- **The API.** Self Assessment Accounts (MTD) 4.0, beta, updated 2026-11-25:
  https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/self-assessment-accounts-api/4.0.
  The bundled OpenAPI file and an overview are in
  `../private.diyaccounting.co.uk/hmrc/developer/apis/self-assessment-accounts-api-4.0/`
  (`openapi.yaml`, `overview.md`).
- **Every call.** Base `HMRC_BASE_URI` or `HMRC_SANDBOX_BASE_URI` (picked by `getHmrcBaseUrl`,
  `app/services/hmrcApi.js` line 57), `Accept: application/vnd.hmrc.4.0+json` (a handler's
  `HMRC_API_VERSION = "4.0"`, passed to `buildHmrcHeaders`, line 255), the customer's HMRC token,
  and the fraud prevention headers (`buildFraudHeaders`), which the law requires for this API.
- **Scopes.** The reads need `read:self-assessment`. The `self-employed` activity already asks
  for it at HMRC sign-in (`web/public/submit.catalogue.toml` line 487), so no new scope is added.
- **The reads in scope.** All under `/accounts/self-assessment/{nino}`. The last column gives the
  sandbox `Gov-Test-Scenario` values ("default" is no header):

  | Read | Method and path | Sandbox scenarios |
  |---|---|---|
  | Balance and transactions | GET `/balance-and-transactions` | default, `NOT_FOUND` |
  | Payments and allocations | GET `/payments-and-allocations` | default, `NOT_FOUND` |
  | Charge history | GET `/charges/transactionId/{id}`, `/charges/chargeReference/{ref}` | default, `NOT_FOUND` |
  | Coding-out amounts | GET `/{taxYear}/collection/tax-code` | default with `source` latest, hmrcHeld or user; `NOT_FOUND` |
  | Coding-out status | GET `/{taxYear}/collection/tax-code/coding-out/status` | default, `BUSINESS_PARTNER_NOT_EXIST`, `ITSA_CONTRACT_OBJECT_NOT_EXIST` |
  | Penalties | GET `/penalties` | default, `NO_PENALTIES`, `LATE_SUBMISSION`, `LATE_PAYMENT`, and five more in `overview.md` |

  Balance and transactions takes `fromDate` and `toDate` (at most 732 days apart),
  `onlyOpenItems`, `docNumber`, `calculateAccruedInterest`, `customerPaymentInformation` and
  three more flags. Its `balanceDetails` gives `overdueAmount`, `payableAmount` with
  `payableDueDate`, `pendingChargeDueAmount` with `pendingChargeDueDate`, `totalBalance`,
  `amountCodedOut`, the credits (`availableCredit`, `allocatedCredit`, `unallocatedCredit`) and
  `firstPendingAmountRequested` (a refund the customer asked for). `documentDetails` lists each
  charge with its tax year, description, due date, original and outstanding amounts, interest and
  `isCodedOut`. Payments and allocations lists each payment with its `allocations` (charge
  reference, period, due date, amount, cleared amount).
- **The four coding-out writes** (create or amend, delete, opt out, opt in) are year-end actions
  of the final declaration journey. The account view reads only.
- **What HMRC's data covers.** Only the tax years since the customer joined MTD. Earlier years are
  in the customer's HMRC online services account, and the page says so (HMRC's readiness
  criterion "limitations explained").
- **Refunds.** A customer or agent claims a refund in HMRC online services ("Request a Self
  Assessment refund"). The page links there and shows `firstPendingAmountRequested`.
- **Agents.** A main agent can use every MTD Income Tax API. This API is not on the guide's list
  for supporting agents, so a supporting agent gets 403 `CLIENT_OR_AGENT_NOT_AUTHORISED` ("How to
  integrate", "Main and supporting agent access").
- **The UTR.** No response of this API carries the UTR. The Initiate payment API needs the
  10-digit UTR as `reference` for `SelfAssessment`
  (`../private.diyaccounting.co.uk/hmrc/developer/apis/initpay.yaml`), so the customer gives it.
- **The pattern to copy.** The ITSA read handlers are an ingest and worker pair with an async
  request table, as `app/functions/hmrc/hmrcItsaTaxLiabilityAdjustmentsGet.js` is (bundle check
  `enforceBundles`, fraud headers, `extractHmrcAccessTokenFromLambdaEvent`, `hmrcHttpGet`, the
  `hmrcAccount` header for the sandbox). The page model is `web/public/hmrc/vat/vatLiabilities.page.js`
  and `vatPayments.page.js` (the pending request through the HMRC sign-in, the `hmrcGrantId` in
  `sessionStorage` sent as `x-mcp-hmrc-grant`, the results tables), with the NINO carried by
  `window.CarriedIdentifiers` as `web/public/hmrc/itsa/obligations.page.js` does.
- **The stack.** `HmrcItsaStack` is at CloudFormation's 500-resource limit, and
  `HmrcItsaPropertyStack` holds the property Lambdas added after it. An async Lambda pair costs
  about nineteen resources, so the six reads (about 115 resources) go in a new stack,
  `HmrcItsaAccountsStack`. A new app stack is wired in the same files as `HmrcItsaPropertyStack`:
  `SubmitApplication.java`, `SubmitSharedNames.java`, `SelfDestructStack.java`,
  `.github/workflows/deploy-stacks.yml`, `.github/workflows/stack-drift.yml`,
  `scripts/delete-deployment-stacks.sh` and `app/unit-tests/scripts/deleteDeploymentStacks.test.js`.
  Each async request table is made in `DataStack.java` with its name in `DataNames.java`, as
  `hmrcItsaBsasForeignPropertyGetAsyncRequestsTableName` is (`DataStack.java` line 818).

### Production access for this API

- No Income Tax production access is held; CMQAA-531 has VAT only. This API therefore joins the
  2027-28 Income Tax application. It needs no separate request to SDST now: under the letter of
  30 September 2026, HMRC refuses a new 2026-27 request.
- The API is outside the minimum functionality standards. HMRC grants production access "to the
  requested APIs" after sandbox testing and the checklist. For an API outside the standards it
  tests only the endpoints for the data the software supports, and SDST is told which data items
  those are ("How to integrate", testing requirements).
- So the application changes in three places. IA6's step 1 adds "Self Assessment Accounts (MTD)
  4.0" to CMQAA-531 with the other Income Tax subscriptions. IA5's sandbox re-run includes the
  account suite (ISA7). IA8's checklist and IA6's email name the six reads and the data items the
  page shows (ISA8).
- The sandbox application (`uqMHA6RsDGGa7h8EG2VqfqAmv4tV`) holds the subscription to Self
  Assessment Accounts (MTD) 4.0 (Beta), shown as "1 subscription" on the Developer Hub
  (operator, 2026-11-30).

### How the account view uses the ways-to-pay panel

`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md` builds the panel for VAT: PAY1 the Initiate payment client
(`app/services/hmrcPaymentClient.js`), PAY2 the routes and the journey store, PAY3 the widget
(`web/public/widgets/vat-ways-to-pay.js`) and the GOV.UK links (`web/public/lib/vat-payment-links.js`).
Its Follow-on section foresees the same panel for Income Tax with `taxRegime` `SelfAssessment` and
the UTR. ISA6 is that follow-on:

- The client and the widget take a regime. If PAY1 and PAY3 have landed with VAT built in, ISA6
  changes them to take `taxRegime` and `reference` and updates every caller in the same change.
  Built regime-neutral in PAY1 and PAY3, ISA6 adds only the Self Assessment parts.
- Self Assessment's parts: the reference is the UTR; the bank details and reference format come
  from GOV.UK's "Pay your Self Assessment tax bill" bank details page; the Direct Debit option
  links to HMRC's Self Assessment Direct Debit and budget payment plan pages; the help links are
  "Pay your Self Assessment tax bill" and "Through your tax code".
- On the account page the panel shows for the overdue amount and for the amount payable now,
  each with its due date. The status read-back shows on the account page after the return from
  HMRC's journey.
- The ownership check. PAY2 proves the customer's grant covers the VRN by a liabilities read.
  ISA6 proves the grant covers the NINO by a balance read with the customer's token. HMRC links
  no NINO to a UTR in any read Submit makes, so the panel shows the UTR the customer gave for
  them to confirm, and HMRC's journey shows it again.

### Tasks

| Id | Task | Who | Model | Size | Follows |
|---|---|---|---|---|---|
| ISA1 | The simulator routes for the account reads | Claude Code | Sonnet | ~4 files | none |
| ISA2 | The read handlers, routes and activity | Claude Code | Sonnet | ~22 files | ISA1 |
| ISA3 | The stack, the names and the async tables | Claude Code | Sonnet | ~14 files | ISA2 |
| ISA4 | The account page | Claude Code | Sonnet | ~7 files | ISA2 |
| ISA5 | The account page for a practice's client | Claude Code | Sonnet | ~4 files | ISA4 |
| ISA6 | The ways-to-pay panel for Self Assessment | Claude Code | Sonnet | ~12 files | ISA3, ISA4, PAY4 |
| ISA7 | The proofs on the simulator, the proxy and ci | Claude Code | Sonnet | ~4 files | ISA3, ISA4 |
| ISA8 | The application evidence for the API | Claude Code | Haiku | 3 files (private) | ISA7 |

ISA1 to ISA4 share one batch: ISA2's handler names are the names ISA3 and ISA4 use.

- [x] **ISA1. The simulator routes for the account reads.** A new route file
  `app/http-simulator/routes/itsa-accounts.js` and scenarios
  `app/http-simulator/scenarios/itsa-accounts.js`, registered with one import and one call in
  `app/http-simulator/server.js`, as `itsa-tax-liability-adjustments.js` is. The routes are the
  six reads of the table (and the older `GET /charges/{transactionId}`). Each answers with HMRC's
  own example from `openapi.yaml` and each listed `Gov-Test-Scenario`, with HMRC's error bodies:
  404 `NOT_FOUND`, 403 `CLIENT_OR_AGENT_NOT_AUTHORISED`, and 400 for a bad NINO, tax year, date
  or a range over 732 days. Penalties answer every scenario of the overview table. **Gates**:
  `npm run bundle` first in a worktree; `npx vitest run` on the simulator's tests; `npx eslint`
  and `npx prettier --check` on each changed file. **Owner**: Claude Code. **Model**: Sonnet.
  **Size**: ~4 files.
- [x] **ISA2. The read handlers, routes and activity.** Six handlers in `app/functions/hmrc/`,
  each an ingest and worker pair copied from `hmrcItsaTaxLiabilityAdjustmentsGet.js` with
  `HMRC_API_VERSION = "4.0"`:

  | Handler | Submit route (GET) | HMRC read |
  |---|---|---|
  | `hmrcItsaAccountBalanceGet.js` | `/api/v1/hmrc/itsa/account/balance` | balance and transactions |
  | `hmrcItsaAccountPaymentsGet.js` | `/api/v1/hmrc/itsa/account/payments` | payments and allocations |
  | `hmrcItsaAccountChargeHistoryGet.js` | `/api/v1/hmrc/itsa/account/charge-history` | by `transactionId` or `chargeReference` |
  | `hmrcItsaCodingOutAmountsGet.js` | `/api/v1/hmrc/itsa/account/coding-out` | coding-out amounts, with `source` |
  | `hmrcItsaCodingOutStatusGet.js` | `/api/v1/hmrc/itsa/account/coding-out-status` | coding-out status |
  | `hmrcItsaPenaltiesGet.js` | `/api/v1/hmrc/itsa/account/penalties` | penalties |

  Each validates `nino` (`isValidNino`), `taxYear` where it applies (`isValidTaxYear`), the dates
  and the 732-day range, and passes HMRC's 403, 404 and 400 back through the `hmrcApi.js`
  responders. Express routes in `app/bin/server.js` (one import and one `apiEndpoint` call each).
  A new activity `self-employed-account` in `web/public/submit.catalogue.toml`: `bundles =
  ["resident-pro"]`, `tokenCost = 0`, `metered = true`, `paths = ["hmrc/itsa/account.html"]`,
  `hmrcScopesRequired = ["read:self-assessment"]`, `environments` without `prod`. The API calls
  are already gated by `self-employed`'s `^/api/v1/hmrc/itsa.*`. Unit tests per handler in
  `app/unit-tests/functions/`, as `hmrcItsaTaxLiabilityAdjustmentsGet.test.js` is. Update
  `app/unit-tests/services/productCatalog.test.js`, `app/unit-tests/services/prodSurface.test.js`,
  `web/unit-tests/catalogue-names.test.js`, `web/unit-tests/catalog-paths.test.js`, and the
  Welsh name in `i18n/cy.toml`. One `@capability` block covers the six handlers (the
  `capabilities` skill says how), and `npm run capabilities:generate` rebuilds
  `REPORT_CAPABILITIES.md`. **Gates**: `npm run bundle` first in a worktree;
  `npx vitest run` on the new tests; `npx eslint` and `npx prettier --check` on each changed
  file; `npm test` before the batch lands. **Owner**: Claude Code. **Model**: Sonnet. **Size**:
  ~22 files.
- [x] **ISA3. The stack, the names and the async tables.** A new
  `infra/main/java/co/uk/diyaccounting/submit/stacks/HmrcItsaAccountsStack.java` with its names
  in `names/HmrcItsaAccountsNames.java`, copied from `HmrcItsaPropertyStack` and
  `HmrcItsaPropertyNames`: the six pairs, their queues, log groups, the fraud header check queue
  and the grouped health alarm. Wire it in the seven files the facts list. Six async request
  tables in `DataStack.java` and `DataNames.java`. The routes come from the stack's
  `lambdaFunctionProps`, as `HmrcItsaPropertyStack`'s do. Tests:
  `infra/test/java/co/uk/diyaccounting/submit/stacks/HmrcItsaAccountsStackTest.java` (new);
  `SubmitApplicationCdkResourceTest.java` gains the stack's `resourceCountIs("AWS::Lambda::Function",
  12)`, its alarm list and `assertApiRoute` for the six routes, and `apiStackTemplate` and
  `apiRoutesStackTemplate` stay under `assertResourceTotalUnder` 450;
  `HmrcEndpointSelectionCdkResourceTest.java` and `MetricFilterLogGroupCdkResourceTest.java` gain
  the stack; `SubmitEnvironmentCdkResourceTest.java`'s `Custom::AWS` 157 and `Custom::EnsurePitr`
  68 (lines 145 and 146) rise by what the six tables add. Name each new count in the report. The
  env deploy makes the tables before the app deploy reads them. **Gates**: `./mvnw clean verify`;
  `npx vitest run app/unit-tests/scripts/deleteDeploymentStacks.test.js`. **Owner**: Claude Code.
  **Model**: Sonnet. **Size**: ~14 files.
- [x] **ISA4. The account page.** `web/public/hmrc/itsa/account.html` and `account.page.js`
  (new), on the model of `vatLiabilities.page.js`, linked from `web/public/hmrc/itsa/dashboard.html`
  as a "Your Income Tax account" step. It takes the NINO (carried) and a date range (default the
  current and last tax year), signs in to HMRC when no grant is held, and shows in this order:

  1. **Balance**: overdue, payable now with its due date, not yet due with its due date, the
     total, and the credit available. A refund asked for shows its amount, with a link to HMRC
     online services to claim one.
  2. **Charges by tax year**: each charge's description, due date, original and outstanding
     amounts, accruing interest, and "collected through your tax code" where `isCodedOut`. A
     charge opens its history (the charge-history route).
  3. **Payments and how HMRC allocated them**: each payment's date, amount and method, and under
     it each allocation's charge, period and amount.
  4. **Coding out**: `amountCodedOut`, and for a chosen previous tax year HMRC's and the
     customer's coding-out amounts and the opt-out status.
  5. **Penalties**: late submission and late payment penalties of the last 24 months.

  A line says the page covers only the years since the customer joined MTD, with a link to HMRC
  online services for earlier years. Every HMRC error shows its message in the page's error
  area; `NOT_FOUND` shows "HMRC holds no account data for this period". Welsh strings in
  `i18n/cy.toml`; `npm run build:welsh`. A browser test `web/browser-tests/itsaAccount.browser.test.js`
  with the routes stubbed: each section, each empty state, an HMRC 403, and the developer
  scenario picker sending `Gov-Test-Scenario`. This is a new page, so the visual definition of
  done in `CLAUDE.md` applies (the `visual-review` skill on the run's screenshots, the guide
  screenshots taken again). **Gates**: `npm run bundle` first in a worktree; `npx playwright
  test` on the new browser test; `npx eslint` and `npx prettier --check` on each changed file;
  `npm test` before the batch lands. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7
  files.
- [x] **ISA5. The account page for a practice's client.** On `web/public/practice.js`, a client
  whose `MTD-IT` authorisation is active gets a "View Income Tax account" link. The link opens
  `account.html` with the client's NINO and the practice's HMRC grant (`__hmrcGrantId`, sent as
  `x-mcp-hmrc-grant`). A 403 `CLIENT_OR_AGENT_NOT_AUTHORISED` shows "Only your client's main
  agent can see their HMRC account", because a supporting agent has no access to this API. A
  browser test for the link, a main agent's view and the supporting agent's 403. The link shows
  only where `practice` is listed, so prod gets it with UH1. **Gates**: as ISA4. **Owner**:
  Claude Code. **Model**: Sonnet. **Size**: ~4 files.
- [x] **ISA6. The ways-to-pay panel for Self Assessment.** PAY1's client and PAY3's widget take
  `taxRegime` and `reference` (see "How the account view uses the ways-to-pay panel"). Two
  routes, `POST /api/v1/hmrc/itsa/payment` and `GET /api/v1/hmrc/itsa/payment/{clientJourneyId}`,
  in the stack ISA3 made, storing journeys in PAY2's journey table with the regime on each
  record. A new
  carried identifier `utr` (10 digits) in `web/public/lib/carried-identifiers.js`. A new activity
  `itsa-payment` (`metered = false`, `environments` without `prod`) whose Lambdas call
  `enforceBundles(event, { activityId: "itsa-payment" })`, with the four catalogue tests and the
  Welsh name. The panel shows on `account.html` for the overdue and the payable amounts. Browser
  tests for each payment state; the simulator's make-payment route (PAY1) answers
  `SelfAssessment`. **Gates**: as ISA2, and `./mvnw clean verify`. **Owner**: Claude Code.
  **Model**: Sonnet. **Size**: ~12 files.
- [x] **ISA7. The proofs on the simulator, the proxy and ci.** A behaviour suite
  `behaviour-tests/itsaAccount.behaviour.test.js` with its Playwright project in
  `playwright.config.js` and the npm scripts `test:itsaAccountBehaviour` with `-simulator`,
  `-proxy`, `-ci` and `-prod` variants, as `getVatLiabilitiesBehaviour` has. It opens the
  account, reads each section and each sandbox scenario of the table, and pays from the account
  where ISA6 has landed. Run on the simulator (one suite at a time under `lockf -k
  /tmp/submit-simulator.lock`), then on the proxy against HMRC's sandbox (`scripts/proxy-secrets.sh`,
  or `.claude/skills/new-cloud-session/new-cloud-session.sh creds <codename>` on a cloud worker),
  then on ci. The suite joins the ITSA suites that IA5 runs. **Gates**: the behaviour suites
  named. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files.
- [x] **ISA8. The application evidence for the API.** In
  `../private.diyaccounting.co.uk/hmrc/itsa/`: `ITSA_PRODUCTION_APPROVALS_CHECKLIST.md` and
  `evidence/README.md` gain the API, its six reads, the data items the page shows and the ISA7
  run; `DRAFT_EMAIL_ITSA_RECOGNITION.md` lists the API among the requested ones and names the data
  items supported, as "How to integrate" asks for an API outside the standards. IA6 and IA8 send
  them. **Owner**: Claude Code. **Model**: Haiku. **Size**: 3 files (private).

### Dependency graph

```
ISA1 ──► ISA2 ──► ISA3 ──► ISA7 ──► ISA8 ──► IA6, IA8   (the application names the API)
           └────► ISA4 ──► ISA7
ISA4 ──► ISA5                                            (on prod with UH1)
ISA3, ISA4, ../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md PAY4 ──► ISA6           (on prod with UH3)
ISA4                                                     (on prod with UH3)
```

## The Income Tax add-ons: CIS deductions and other income

> "Self Assessment SA100" and then "Micro payroll (RTI)" and add "ITSA add-ons" to the ITSA approval plan.

> Create this plan now and the ITSA extensions: ``` Payroll: RTI follows. Its plan is written when this build starts.```  (still don't board or wave set but create the plans)

(operator, 2026-11-28, bundle B10 of `../private.diyaccounting.co.uk/strategy/REPORT_API_BUNDLES_2026-11-28.md`.) IAX1 to IAX6 landed with cairn (PR #919, 0f481d0ff) and IAX7 with cinder (3afd15f04).

### The goal

The built Income Tax (MTD) work files the self-employment and property updates and the final declaration. These tasks add the income and deductions that make the final declaration cover the person's whole year: CIS deductions suffered, dividends, savings interest, employments, pensions, reliefs and other income. They go into the same production application as IA6, so they add no approval round of their own.

### What exists

| Part | Where | What it gives |
|---|---|---|
| The ITSA clients and journeys | the eight ITSA behaviour suites (`behaviour-tests/itsa*.behaviour.test.js`) and their simulator routes (`app/http-simulator/routes/itsa-*.js`) | the pattern each add-on follows: a client, simulator routes, a page section, a behaviour suite |
| The final declaration | `itsaFinalDeclaration.behaviour.test.js`, Individual Calculations (MTD) 9.0 | the calculation the add-ons feed |
| The sandbox subscriptions | the operator's list, 2026-11-30 | every add-on API above is subscribed, and Individual Calculations 9.0 beside 8.0 |
| The Self Assessment build | `PLAN_PRODUCT_SELF_ASSESSMENT.md` | the same kinds of income on the SA100 pages; the field rules can be shared |

### Facts the tasks rely on

- HMRC tests only the endpoints for the data the software supports, and grants access to the APIs it requests through the Production Approvals Checklist (https://developer.service.hmrc.gov.uk/guides/income-tax-mtd-end-to-end-service-guide/documentation/how-to-integrate.html).
- Every ITSA API page carries "HMRC is no longer accepting production credential access requests for new 2026-27 quarterly update products"; the 2027-28 process is HMRC's early-2027 update, which IA5 to IA10 already wait on.
- CIS Deductions (MTD) 3.0 is the subcontractor's deductions suffered (create, amend, delete, retrieve), not the contractor's CIS300 return (https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/cis-deductions-api/3.0). 894,100 subcontractors were registered at 31 March 2023 (the report's source).
- The APIs, as the report's per-API verdicts class them: needed for most customers are CIS Deductions 3.0, Individuals Dividends Income 2.0, Savings Income 2.0, Employments Income 2.0, Pensions Income 2.0, Reliefs 3.0 and Business Income Source Summary 3.0; needed by fewer are Other Income 3.0, Charges 3.0, Capital Gains Income 3.0, Foreign Income 2.0, State Benefits 2.0, Partner Income 1.0, Other Deductions 2.0, Expenses 3.0, Disclosures 2.0 and Insurance Policies Income 2.0.

### The design

Read on 2026-12-01 from each API's page and OpenAPI file on developer.service.hmrc.gov.uk (`/api-documentation/docs/api/service/<api>/<version>/oas/file` and the files it references). Every add-on API is user-restricted under `read:self-assessment` and `write:self-assessment`, the scopes the Income Tax activities already ask for (`hmrcScopesRequired` in `web/public/submit.catalogue.toml`), so no new HMRC grant is needed. Each takes the tax year in the path, and refuses one before its minimum or after its maximum.

#### Which APIs the product uses

The test is what a sole trader or landlord in Income Tax (MTD) needs on their final declaration.

| API | Verdict | Why |
|---|---|---|
| CIS Deductions 3.0 | include (IAX2) | a self-employed subcontractor's deductions suffered; the DIYA-GL book already holds them |
| Individuals Dividends Income 2.0 | include, the UK dividends summary only (IAX3) | foreign dividends and the directorship information are for fewer customers |
| Individuals Savings Income 2.0 | include, the UK accounts only (IAX3) | securities and foreign interest are for fewer customers |
| Individuals Employments Income 2.0 | include (IAX3) | a sole trader with a PAYE job; HMRC holds the employment from RTI |
| Individuals Pensions Income 2.0 | include (IAX3) | foreign pensions and overseas pension contributions only; a UK pension reaches HMRC as an employment with `occupationalPension`, and the State Pension as a state benefit |
| Individuals Reliefs 3.0 | include pension contributions and Gift Aid (IAX4) | investment, foreign and other reliefs are for fewer customers |
| Business Income Source Summary 3.0 | include (IAX5) | the year-to-date totals of each business, read only |
| Individuals State Benefits 2.0 | include (IAX4) | the State Pension and Jobseeker's or Employment and Support Allowance are taxable and common in this customer base |
| Individuals Charges 3.0 | include the High Income Child Benefit Charge only (IAX4) | pension charges and the Winter Fuel Payment are for fewer customers |
| Individuals Other Income 3.0 | exclude | HMRC titles it "[test only]"; it has no production use |
| Capital Gains Income 3.0, Foreign Income 2.0, Partner Income 1.0, Other Deductions 2.0, Expenses 3.0, Disclosures 2.0, Insurance Policies Income 2.0 | exclude for now | each serves a minority (residential disposals, seafarers, partners, employment expenses, Class 2 voluntary contributions, policy gains); each can follow as its own row on the same pattern |

#### The endpoints each add-on uses

Submit's routes follow the existing Income Tax routes: one path per add-on under `/api/v1/hmrc/itsa/`, with the NINO, the tax year and any id as query parameters or in the body, and one asynchronous Lambda per method (the `hmrcItsaLossesAndClaims*.js` pattern: an ingest handler, an SQS worker and an async-requests table). A GET route has its HEAD route beside it.

| Add-on | Submit route | Lambda | HMRC endpoint |
|---|---|---|---|
| CIS | `GET /api/v1/hmrc/itsa/cis-deductions` | `hmrcItsaCisDeductionsGet.js` | `GET /individuals/deductions/cis/{nino}/current-position/{taxYear}/{source}` (source `all`) |
| CIS | `POST /api/v1/hmrc/itsa/cis-deductions` | `hmrcItsaCisDeductionsPost.js` | `POST /individuals/deductions/cis/{nino}/amendments` |
| CIS | `PUT /api/v1/hmrc/itsa/cis-deductions` | `hmrcItsaCisDeductionsPut.js` | `PUT /individuals/deductions/cis/{nino}/amendments/{submissionId}` |
| CIS | `DELETE /api/v1/hmrc/itsa/cis-deductions` | `hmrcItsaCisDeductionsDelete.js` | `DELETE /individuals/deductions/cis/{nino}/amendments/{submissionId}/{taxYear}` |
| Dividends | `GET`, `PUT`, `DELETE /api/v1/hmrc/itsa/dividends` | `hmrcItsaDividendsGet.js`, `…Put.js`, `…Delete.js` | `/individuals/dividends-income/uk/{nino}/{taxYear}` |
| Savings | `GET /api/v1/hmrc/itsa/savings-accounts` | `hmrcItsaSavingsAccountsGet.js` | `GET /individuals/savings-income/uk-accounts/{nino}` |
| Savings | `POST /api/v1/hmrc/itsa/savings-accounts` | `hmrcItsaSavingsAccountsPost.js` | `POST /individuals/savings-income/uk-accounts/{nino}` |
| Savings | `GET`, `PUT /api/v1/hmrc/itsa/savings` | `hmrcItsaSavingsGet.js`, `…Put.js` | `/individuals/savings-income/uk-accounts/{nino}/{taxYear}/{savingsId}` |
| Employments | `GET /api/v1/hmrc/itsa/employments` | `hmrcItsaEmploymentsGet.js` | `GET /individuals/employments-income/{nino}/{taxYear}` (the list) |
| Employments | `POST /api/v1/hmrc/itsa/employments` | `hmrcItsaEmploymentsPost.js` | `POST /individuals/employments-income/{nino}/{taxYear}` (a custom employment) |
| Employments | `DELETE /api/v1/hmrc/itsa/employments` | `hmrcItsaEmploymentsDelete.js` | `DELETE /individuals/employments-income/{nino}/{taxYear}/{employmentId}` (a custom one) |
| Employments | `GET`, `PUT /api/v1/hmrc/itsa/employment-pay` | `hmrcItsaEmploymentPayGet.js`, `…Put.js` | `/individuals/employments-income/{nino}/{taxYear}/{employmentId}/financial-details` |
| Employments | `POST /api/v1/hmrc/itsa/employment-ignore` | `hmrcItsaEmploymentIgnorePost.js` | `POST …/{employmentId}/ignore` or `…/unignore`, by a body field |
| Pensions | `GET`, `PUT`, `DELETE /api/v1/hmrc/itsa/pensions-income` | `hmrcItsaPensionsIncomeGet.js`, `…Put.js`, `…Delete.js` | `/individuals/pensions-income/{nino}/{taxYear}` |
| Pension contributions | `GET`, `PUT`, `DELETE /api/v1/hmrc/itsa/pension-reliefs` | `hmrcItsaPensionReliefsGet.js`, `…Put.js`, `…Delete.js` | `/individuals/reliefs/pensions/{nino}/{taxYear}` |
| Gift Aid | `GET`, `PUT`, `DELETE /api/v1/hmrc/itsa/gift-aid` | `hmrcItsaGiftAidGet.js`, `…Put.js`, `…Delete.js` | `/individuals/reliefs/charitable-giving/{nino}/{taxYear}` |
| State benefits | `GET`, `POST`, `DELETE /api/v1/hmrc/itsa/state-benefits` | `hmrcItsaStateBenefitsGet.js`, `…Post.js`, `…Delete.js` | `GET`/`POST /individuals/state-benefits/{nino}/{taxYear}`, `DELETE …/{benefitId}` |
| State benefits | `PUT /api/v1/hmrc/itsa/state-benefit-amounts` | `hmrcItsaStateBenefitAmountsPut.js` | `PUT /individuals/state-benefits/{nino}/{taxYear}/{benefitId}/amounts` |
| Child Benefit charge | `GET`, `PUT`, `DELETE /api/v1/hmrc/itsa/child-benefit-charge` | `hmrcItsaChildBenefitChargeGet.js`, `…Put.js`, `…Delete.js` | `/individuals/charges/high-income-child-benefit/{nino}/{taxYear}` |
| Year to date | `GET /api/v1/hmrc/itsa/income-summary` | `hmrcItsaIncomeSummaryGet.js` | `GET /individuals/self-assessment/income-summary/{nino}/{typeOfBusiness}/{taxYear}/{businessId}` |

That is 35 Lambdas: 4 for CIS, 17 for IAX3, 13 for IAX4 and 1 for IAX5. Not used: CIS's `source` other than `all`; savings' account rename and `other` (securities, foreign interest); the custom employment amend (a delete and an add does it), student loan benefits in kind, non-PAYE and other employment income; the reliefs' investment, foreign and other endpoints; the state benefit amend of dates and ignore; the other charges.

#### The fields each page offers

| Add-on | Fields the page offers (HMRC's names) |
|---|---|
| CIS | per contractor: `contractorName`, `employerRef` (HMRC's format `123/AB45678`), `fromDate` and `toDate` (the tax year, 6 April to 5 April); per tax month: `deductionFromDate`, `deductionToDate`, `deductionAmount`, `grossAmountPaid`, `costOfMaterials`. The read shows HMRC's `totalDeductionAmount`, `totalGrossAmountPaid`, `totalCostOfMaterials`, and each line's `source` (`contractor` lines are HMRC's and cannot be changed; `customer` lines are the person's) |
| Dividends | `ukDividends`, `otherUkDividends` |
| Savings | an account's `accountName`; per account and year `taxedUkInterest`, `untaxedUkInterest` |
| Employments | the list's HMRC and custom employments; a custom employment's `employerName`, `employerRef`, `startDate`, `cessationDate`, `payrollId`, `occupationalPension`; the financial details' pay and tax taken off (`employment.pay.taxablePayToDate`, `employment.pay.totalTaxToDate`); ignore and unignore of an HMRC employment |
| Pensions | `foreignPensions[]` (`countryCode`, `amountBeforeTax`, `taxTakenOff`, `specialWithholdingTax`, `foreignTaxCreditRelief`, `taxableAmount`); `overseasPensionContributions[]` (`customerReference`, `exemptEmployersPensionContribs`, `migrantMemReliefQopsRefNo`, `dblTaxationRelief`, `dblTaxationCountryCode`, `dblTaxationArticle`, `dblTaxationTreaty`) |
| Pension contributions | `pensionReliefs.regularPensionContributions`, `oneOffPensionContributionsPaid`, `retirementAnnuityPayments`, `paymentToEmployersSchemeNoTaxRelief`, `overseasPensionSchemeContributions` |
| Gift Aid | `giftAidPayments.totalAmount`, `oneOffAmount`, `amountTreatedAsPreviousTaxYear`, `amountTreatedAsSpecifiedTaxYear`; `gifts.landAndBuildings`, `gifts.sharesOrSecurities`. For 2024-25 and before also `giftAidPayments.nonUkCharities` and `gifts.nonUkCharities` (`charityNames[]`, `totalAmount`); HMRC's 2025-26 schema drops them, so the page shows them only for the earlier years |
| State benefits | `benefitType` (`statePension`, `statePensionLumpSum`, `jobSeekersAllowance`, `employmentSupportAllowance`, `incapacityBenefit`, `bereavementAllowance`, `otherStateBenefits`), `startDate`, `endDate`; per benefit `amount`, `taxPaid` |
| Child Benefit charge | `amountOfChildBenefitReceived`, `numberOfChildren`, `dateCeased` |
| Year to date | read only: `total.income`, `total.expenses`, `total.additions`, `total.deductions`, `total.accountingAdjustments`, `profit.net`, `profit.taxable`, `loss.net`, `loss.taxable`, `outstandingBusinessIncome`, for each business on the account and `typeOfBusiness` (`self-employment`, `uk-property`, `foreign-property`) |

#### The pages

| Row | Page | Where it is reached |
|---|---|---|
| IAX2 | `web/public/hmrc/itsa/cisDeductions.html` with `cisDeductions.page.js`: a table per contractor for the tax year, an add form with a line per tax month, amend and delete of the person's own lines | a step after "Year-end adjustments" on `dashboard.html` |
| IAX3 | `web/public/hmrc/itsa/income.html` with `income.page.js`: four sections, dividends, savings, employments and pensions, each with its read, its form and its delete | a step on `dashboard.html` |
| IAX4 | `web/public/hmrc/itsa/reliefs.html` with `reliefs.page.js`: four sections, pension contributions, Gift Aid, state benefits and the Child Benefit charge | a step on `dashboard.html` |
| IAX5 | a "Year to date" panel on `dashboard.html` (`dashboard.page.js`): one line per business with income, expenses and net profit or loss, read when a business is picked | the dashboard itself |

Each page uses the year-end field pattern of `web/public/lib/itsa-year-end-fields.js`, the money inputs, the failure panel and the stages of `window.fileWithHmrc`, and its Welsh text in `i18n/cy.toml` (with `npm run build:welsh`, which writes the `web/public/cy/hmrc/itsa/` pages). Each write keeps a submission record, so `web/public/lib/receipt-kind.js` gains one kind per add-on (`itsa-cis-deductions`, `itsa-dividends`, `itsa-savings`, `itsa-employments`, `itsa-pensions-income`, `itsa-pension-reliefs`, `itsa-gift-aid`, `itsa-state-benefits`, `itsa-child-benefit-charge`). No add-on write spends a token: the final declaration carries the year's token, so none joins OpsStack's token charge sources.

Each row adds one page activity to `web/public/submit.catalogue.toml` (`itsa-cis`, `itsa-income`, `itsa-reliefs`; IAX5's panel sits under `self-employed-read`), with `self-employed-read`'s bundles, `tokenCost = 0`, the page path, a name that says "preview", and environments without `prod` until UH3. The API paths sit under the `^/api/v1/hmrc/itsa.*` catch-all of `self-employed` already.

#### The DIYA-GL book lines that feed them

- **CIS (IAX2).** A self-employed book's sales lines carry `diya-gl:cisDeduction`, the tax a contractor customer took off (`@diy-accounting-uk/diya-gl` `app/lib/scenario-extractor.js`, `CIS_DEDUCTION_FIELD`; the Self Employed workbook's sales column W). The books import card gains a kind, `itsa-cis`, in `web/public/widgets/books-import.js`, read by a new module `web/public/lib/cis-from-book.js` from the card's `source.lines`. It groups the sales lines that carry a deduction by customer (the line's `detailComment`) and by tax month (the 6th to the 5th). Per contractor and month, `deductionAmount` is the sum of the deductions and `grossAmountPaid` the sum of the lines' amounts. The book holds no contractor employer reference and no cost of materials, so the page asks for the employer reference once per contractor and leaves the materials blank. A diya-gl column for the employer reference is a spreadsheets row, not IAX2's.
- **The others.** A self-employed or property book holds no dividends, interest, pay, pensions, reliefs or benefits, so IAX3 and IAX4 take no book feed: the person types the figures, or copies them from the SA100 pages of the Self Assessment build (`PLAN_PRODUCT_SELF_ASSESSMENT.md`), whose field rules the pages share.
- **Year to date (IAX5).** BISS reads what HMRC holds; nothing is fed.

#### The simulator

One route file per API under `app/http-simulator/routes/`, each registered with one import and one call in `app/http-simulator/server.js`, and stateful as the sandbox is: a write is read back, and a delete removes it. State is kept in `app/http-simulator/state/store.js` beside the foreign properties (`addForeignProperty`), and cleared by its `reset()`. Each route refuses a body that HMRC's schema refuses (missing required fields, a value out of range), checks the tax year's format, and answers HMRC's codes (`FORMAT_NINO`, `FORMAT_TAX_YEAR`, `RULE_TAX_YEAR_NOT_SUPPORTED`, `MATCHING_RESOURCE_NOT_FOUND`, `RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED`).

| Row | Route files |
|---|---|
| IAX2 | `itsa-cis-deductions.js` (a `submissionId` per create; a GET returns the contractor's lines HMRC holds as `source: contractor` beside the person's as `customer`, seeded for the simulator's test NINO) |
| IAX3 | `itsa-dividends.js`, `itsa-savings.js` (an account list and a `savingsId` per account), `itsa-employments.js` (one HMRC employment seeded per test NINO, custom ones added, ignore and unignore), `itsa-pensions-income.js` |
| IAX4 | `itsa-reliefs.js` (pensions and charitable giving), `itsa-state-benefits.js` (one HMRC State Pension seeded, a `benefitId` per create), `itsa-charges.js` |
| IAX5 | `itsa-income-summary.js` (totals worked from the period summaries the simulator holds for the business; 404 `MATCHING_RESOURCE_NOT_FOUND` when it holds none) |

#### Where the Lambdas go

`HmrcItsaStack` holds 486 resources (CloudFormation's limit is 500) and `HmrcItsaPropertyStack` 39; an asynchronous Lambda costs about 19 (both measured on `main` at fcb2193). The 35 Lambdas need two new stacks of at most 21 Lambdas (about 410 resources) each:

- `HmrcItsaAddOnsStack` (created by IAX2): CIS's 4, then IAX3's 17.
- `HmrcItsaReliefsStack` (created by IAX4): IAX4's 13, then IAX5's 1.

The routes split the same way between the API stacks (measured: `ApiStack` 331 resources, `ApiRoutesStack` 334, each held under 450 by `assertResourceTotalUnder`; a route costs about 2.7). `HmrcItsaAddOnsStack`'s 27 routes (21 and 6 HEAD) join `routesStackLambdaFunctions` in `SubmitApplication.java`, so `ApiRoutesStack` reaches about 407. `HmrcItsaReliefsStack`'s 19 routes (14 and 5 HEAD) join `lambdaFunctions`, so `ApiStack` reaches about 382. Any other row that adds routes in the same waves (ISA3's stack) counts against the same two budgets.

Each Lambda's async-requests table is a `DataStack` table (`ensureTable`, with PITR and TTL; `DataStack` holds 261 resources, about 3.8 a table). The names go in a new names class, `infra/main/java/co/uk/diyaccounting/submit/names/HmrcItsaAddOnsNames.java`, joined to `SubmitSharedNames.java` by IAX2 and appended to by IAX3 to IAX5.

#### The files each row creates and changes

| Row | Creates | Changes |
|---|---|---|
| IAX2 | `app/functions/hmrc/hmrcItsaCisDeductions{Get,Post,Put,Delete}.js` and their unit tests; `app/http-simulator/routes/itsa-cis-deductions.js` and its test; `web/public/lib/services/itsa-add-ons-service.js` (the browser client of every add-on, beside `hmrc-service.js`); `web/public/lib/cis-from-book.js` and its unit test; `web/public/hmrc/itsa/cisDeductions.html`, `cisDeductions.page.js` and their browser test; `behaviour-tests/itsaCisDeductions.behaviour.test.js`; `infra/main/java/co/uk/diyaccounting/submit/stacks/HmrcItsaAddOnsStack.java`, `names/HmrcItsaAddOnsNames.java` and `infra/test/java/co/uk/diyaccounting/submit/stacks/HmrcItsaAddOnsStackTest.java` | `SubmitApplication.java`, `SubmitSharedNames.java`, `DataStack.java`, `DataNames.java`, `app/bin/server.js`, `app/bin/dynamodb.js`, `app/http-simulator/server.js`, `app/http-simulator/state/store.js`, `web/public/widgets/books-import.js`, `web/public/hmrc/itsa/dashboard.html`, `web/public/lib/receipt-kind.js`, `web/public/submit.catalogue.toml` and its four tests, `i18n/cy.toml`, `playwright.config.js`, `package.json`, `.github/behaviour-simulator-suites.json`, `.github/behaviour-probe-suites.json`, `.env.test`, `.env.simulator`, `.env.proxy`, `scripts/salt-rotation-tables.json`, `infra/test/resources/lambda-env-allowlist.txt` if the scan flags an import, `web/public/docs/api/openapi.json` (regenerated), and the counts in `SubmitApplicationCdkResourceTest.java`, `SubmitEnvironmentCdkResourceTest.java` and `DataStackTest.java` |
| IAX3 | the 17 Lambdas `app/functions/hmrc/hmrcItsa{Dividends,SavingsAccounts,Savings,Employments,EmploymentPay,EmploymentIgnore,PensionsIncome}*.js` and their unit tests; `app/http-simulator/routes/itsa-{dividends,savings,employments,pensions-income}.js` and their tests; `web/public/hmrc/itsa/income.html`, `income.page.js` and their browser test; `behaviour-tests/itsaIncome.behaviour.test.js` | `HmrcItsaAddOnsStack.java`, `HmrcItsaAddOnsNames.java`, `DataStack.java`, `DataNames.java`, `app/bin/server.js`, `app/bin/dynamodb.js`, `app/http-simulator/server.js`, `app/http-simulator/state/store.js`, `web/public/lib/services/itsa-add-ons-service.js`, `web/public/hmrc/itsa/dashboard.html`, `web/public/lib/receipt-kind.js`, `web/public/submit.catalogue.toml` and its tests, `i18n/cy.toml`, `playwright.config.js`, `package.json`, the two suite lists under `.github/`, the three `.env` files, `scripts/salt-rotation-tables.json`, `openapi.json`, and the counts in the three CDK tests and `HmrcItsaAddOnsStackTest.java` |
| IAX4 | the 13 Lambdas `app/functions/hmrc/hmrcItsa{PensionReliefs,GiftAid,StateBenefits,StateBenefitAmounts,ChildBenefitCharge}*.js` and their unit tests; `app/http-simulator/routes/itsa-{reliefs,state-benefits,charges}.js` and their tests; `web/public/hmrc/itsa/reliefs.html`, `reliefs.page.js` and their browser test; `behaviour-tests/itsaReliefs.behaviour.test.js`; `infra/main/java/co/uk/diyaccounting/submit/stacks/HmrcItsaReliefsStack.java` and `infra/test/java/co/uk/diyaccounting/submit/stacks/HmrcItsaReliefsStackTest.java` | `SubmitApplication.java`, `SubmitSharedNames.java`, `HmrcItsaAddOnsNames.java`, `DataStack.java`, `DataNames.java`, and the same registries, client, receipt kinds, catalogue, Welsh, suite lists, `.env` files, salt list, `openapi.json` and counts as IAX3 |
| IAX5 | `app/functions/hmrc/hmrcItsaIncomeSummaryGet.js` and its unit test; `app/http-simulator/routes/itsa-income-summary.js` and its test | `HmrcItsaReliefsStack.java`, `HmrcItsaAddOnsNames.java`, `DataStack.java`, `DataNames.java`, `app/bin/server.js`, `app/bin/dynamodb.js`, `app/http-simulator/server.js`, `web/public/lib/services/itsa-add-ons-service.js`, `web/public/hmrc/itsa/dashboard.html` and `dashboard.page.js` (the panel) and the dashboard's browser test, `i18n/cy.toml`, the three `.env` files, `scripts/salt-rotation-tables.json`, `openapi.json`, and the counts. No behaviour suite, so neither `playwright.config.js` nor `package.json` |

Against the other batches of their waves (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_CAIRN.md`):

- W3: ISA3 owns `DataStack.java` and `DataNames.java`, and ISA4 owns `dashboard.html`. IAX3's tables and its dashboard step therefore move into those batches as commits of their own, or IAX3 waits for W4.
- W2, W4 and W5: no other batch names a file IAX2, IAX4 or IAX5 changes. ISA7 (W5) owns `playwright.config.js` and `package.json`, which IAX5 does not touch.
- The Java registries (`SubmitApplication.java`, `SubmitSharedNames.java`) change in W2 (IAX2) and W4 (IAX4); ISA3 changes them in W3.
- Every IAX row raises the counts in `SubmitApplicationCdkResourceTest.java` and `SubmitEnvironmentCdkResourceTest.java`, each change in its own commit named "from -> to".

#### The order of the build

IAX2 first: it sets the pattern the others copy (the stack, the names class, the browser client, the page, the simulator route, the behaviour suite). IAX3 next, in the order dividends, savings, pensions, employments: the simplest first, and employments, with HMRC-held and custom records, last. Then IAX4: pension contributions, Gift Aid, the Child Benefit charge, state benefits. Then IAX5, which reads what the others' businesses hold. IAX6 then runs a sandbox year through `scripts/itsa-sandbox-year.js` with every add-on set, and the final declaration's calculation shows each kind of income and relief.

### Tasks

| # | Task | Owner | Model | Size | Follows |
|---|---|---|---|---|---|
| IAX1 | Design: for each API, the endpoints the product uses, the fields, the page section, the DIYA-GL book lines that feed it (CIS deductions on a self-employed book), the simulator routes and the order of the build; which of the "fewer customers" APIs to include | Claude Code | Opus | 1 file | none |
| IAX2 | CIS deductions: the client, simulator routes, the page section, the book field, unit tests and a behaviour suite | Claude Code | Sonnet | ~12 files | IAX1 |
| IAX3 | Dividends, savings, employments and pensions income: the clients, simulator routes, page sections, tests and a behaviour suite | Claude Code | Sonnet | ~20 files | IAX1 |
| IAX4 | Reliefs, other income and the other APIs IAX1 includes | Claude Code | Sonnet | ~15 files | IAX1 |
| IAX5 | Business Income Source Summary: the year-to-date read on the Income Tax page | Claude Code | Sonnet | ~5 files | IAX1 |
| IAX6 | The final declaration takes the add-ons: a sandbox year through `scripts/itsa-sandbox-year.js` with each kind of income, and the calculation reads them | Claude Code | Sonnet | ~4 files | IAX2 to IAX5 |
| IAX7 | The application names the add-on APIs: IA6's email and the evidence README list them with their sandbox run ids; IA5's sandbox re-run includes their suites | Claude Code | Haiku | 2 files (private) | IAX6; before IA5 and IA6 |

```
IAX1 ──► IAX2, IAX3, IAX4, IAX5 ──► IAX6 ──► IAX7 ──► IA5, IA6
```

### Proof

- Each add-on's behaviour suite passes on the simulator and against the HMRC sandbox on ci.
- A sandbox final declaration includes every kind of income the design names, and its calculation shows them.
- IA6's application lists the add-on APIs with their run ids.

## Income Tax passes for spreadsheets customers

The operator, 2026-11-28: spreadsheets customers do not need to pay. Each year the operator sends a pass link (`../private.diyaccounting.co.uk/strategy/marketing/DONOR_THANK_YOU_TEMPLATE.md`) that grants a filing year with room to redeem it twice. When MTD Income Tax opens on prod, that pass adds an Income Tax year, and the day pass covers the quarterly updates as it covers VAT. Today the Income Tax activities are in `resident-pro` only and are not listed on prod (`web/public/submit.catalogue.toml`, `self-employed` and `self-employed-year-end`).

Resident SE is priced as Resident Ltd: £9.99 a year and £0.99 a month. Its complimentary bundle `resident-se-comp` works as `resident-ltd-comp` does, and the yearly pass link to spreadsheets customers carries 6 uses (operator, 2026-11-30).

| # | Task | Owner | Model | Size | Follows |
|---|---|---|---|---|---|
| IP1 | A `resident-se` bundle sold by subscription that unlocks the Income Tax activities (the reads, the quarterly updates, the calculation, the year end, the property details), and its hidden `resident-se-comp` for passes; Stripe prices by `stripe-catalogue-sync`; the bundles page, privacy and terms text; `resident-pro` includes it | Claude Code | Sonnet | ~8 files | none; listed on prod with UH3 |
| IP2 | The day pass unlocks the quarterly updates: `day-guest` joins the bundles of the quarterly update activity, and the year end stays with `resident-se`; the `day-guest` cap of 100 active passes is set from the VAT and Income Tax deadline peaks on the 7th of the month | Claude Code | Sonnet | ~4 files | none; nothing shows on prod before UH3 |

IP1 and IP2 landed with cairn (PR #919, 1baa5577f).

## The application, as the phase-2 plan designed it

From `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ITSA_PHASE_2.md`. The
2027-28 process may change the steps, and IA6's rewrite checks each against HMRC's update.

HMRC recognises three product shapes. Ours is a **full end-to-end product**, built in two
stages. The guide allows the stages to be approved one at a time, and we apply for both at once
(phase-2 decision D3), as one submission covering the whole journey from a quarterly update to a
filed return:

| Stage                       | APIs HMRC requires                                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In-year (quarterly updates) | Business Details, Obligations, Self-Employment Business, Property Business, Individual Calculations                                                                                                            |
| End-of-year                 | Business Details, Self-Employment Business, Property Business, Business Source Adjustable Summary, Individual Losses, Individuals Tax Liability Adjustments, Obligations, Individual Calculations, Self Assessment Individual Details |

All nine have a build behind them (phase-2 decision D9), so the checklist answers each with a
working endpoint and a customer journey.

The steps, in order:

1. Register a production application on the Developer Hub, or add the ITSA API subscriptions to
   the existing one. Accept the terms of use.
2. Test every endpoint of every API in the minimum functionality standards, in the sandbox, with
   fraud prevention headers on every call. HMRC's specialist team reads the logs, so the testing
   has to be real traffic from the deployed application, not a local harness.
3. Send the sandbox application id used for testing to SDST, as soon as testing finishes, so
   they can find the calls in their logs.
4. Ask SDST for the Production Approvals Checklist, complete it, return it.
5. HMRC reviews the testing, the fraud header accuracy and the checklist, then grants production
   access or says what to fix.
6. Ask about the software finder listing at the same time. The gov.uk page that lists compatible
   software is HMRC's, and vendors get on it through the software vendor team, who want the
   product name, what it supports, its pricing and its accessibility position.

The evidence HMRC asks for, and where it exists:

| Evidence                          | Where                                                                                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fraud prevention headers, validated | `_developers/hmrc/ITSA_SPIKE.md` records a clean validator run; the 2026-09-25 sandbox year ran with a real `Gov-Client-Multi-Factor` header (`VALID_HEADERS`, no warnings)                      |
| A completed developer checklist   | `../private.diyaccounting.co.uk/hmrc/questionnaires/hmrc_questionnaire_1_software_developer_checklist_diy_accounting_limited_v2.md`, from the VAT approval, with the ITSA pass in `../private.diyaccounting.co.uk/hmrc/itsa/hmrc_questionnaire_itsa_pass_diy_accounting_limited_v1.md` |
| WCAG 2.1 AA evidence              | `../private.diyaccounting.co.uk/hmrc/questionnaires/hmrc_questionnaire_2_WCAG_2.1_AA_diy_accounting_limited_v2.md` and `../private.diyaccounting.co.uk/hmrc/itsa/WCAG_2.2_AA_EVIDENCE.md`          |
| Endpoint test logs                | The behaviour suites, run against the ci deployment with the sandbox test user; the three sandbox years under `../private.diyaccounting.co.uk/hmrc/itsa/sandbox-runs/`                            |
| Every claim, with its check       | `../private.diyaccounting.co.uk/hmrc/itsa/evidence/README.md`                                                                                                                                      |

What a workflow can do: assemble the checklist answers from the repository, run the sandbox
endpoint sweep and produce the log, refresh the WCAG evidence, and draft both emails. What only
the operator can do: hold the Developer Hub account, accept the terms of use, press send on the
emails to SDST and to the software vendor team, and answer HMRC when they reply.

The two emails go out together, per the parked decision: the recognition application, and the
question about the production window for the tax year applied for. Addresses are
`SDSTeam@hmrc.gov.uk` and `makingtaxdigital-softwarevendors@hmrc.gov.uk`.

### The recognition pack (phase-2 track T10)

Owns `../private.diyaccounting.co.uk/hmrc/itsa/ITSA_PRODUCTION_APPROVALS_CHECKLIST.md`, an ITSA
pass over the two questionnaires, and the two draft emails. One application covers both approval
stages, so the checklist answers for every API in both rows of the stage table in one pass.
Nothing in the checklist rests on a reviewer agreeing that a function is optional.

The two draft emails carry the same scope. The SDST email asks for approval of the whole
end-to-end journey rather than the in-year stage alone, names the sandbox application id, and
lists both income types the journey covers. The software vendor team email describes the product
as filing quarterly updates, loss claims and a final declaration for self-employment and UK
property income.

The pack is assembled (BSAS and UK property annual evidenced on all three sandbox years). IA6
is the edit it still takes.

## Backlog row this plan carries

### 11. ITSA phase 2 and the recognition application

ITSA build, phase 2: annual summaries, final declaration, then the ITSA recognition application
and finder listing. The build and the recognition pack are done; evidence for each claim is in
`../private.diyaccounting.co.uk/hmrc/itsa/evidence/README.md`. Remaining: IA5 to IA10 above. One
application covers recognition and production credentials. Closes with IA7.

**Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ITSA_PHASE_2.md` T10. **Effort**: L. **Value**: Revenue. The recognition lead
time is HMRC's; being ready when the 2027-28 window opens is the only control we have over April
2027.

## Sources

- HMRC, "MTD ITSA APIs – Update on Production Access Arrangements", 2026-09-30, quoted above
  (`mail/antony@diyaccounting.co.uk/2026/9/30/1a0f2f5040783ccd.eml`); our reply of 2026-10-03
  (`…/2026/10/3/1a1017745227e438.eml`) and SDST's of 2026-10-05 (`…/2026/10/5/1a10c449f358f10e.eml`).
- Making Tax Digital for Income Tax end-to-end service guide, "How to integrate with HMRC APIs":
  <https://developer.service.hmrc.gov.uk/guides/income-tax-mtd-end-to-end-service-guide/documentation/how-to-integrate.html>
- `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ITSA_PHASE_2.md` (the build, its decisions D3 and D9, and its verification list).
- `../private.diyaccounting.co.uk/hmrc/itsa/` (the checklist, the questionnaires, the drafts, the
  evidence pack and the sandbox runs).
- Self Assessment Accounts (MTD) 4.0, read 2026-11-26:
  <https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/self-assessment-accounts-api/4.0>;
  the copy in `../private.diyaccounting.co.uk/hmrc/developer/apis/self-assessment-accounts-api-4.0/`.
- The end-to-end service guide's pages "View customer Self Assessment account information" and
  "Make updates at the end of the tax year" (using tax codes to collect tax due), and "How to
  integrate" (testing requirements; main and supporting agent access), read 2026-11-26.
