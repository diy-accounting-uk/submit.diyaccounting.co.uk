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

Status (2026-12-26): IA5 to IA10, UH1 to UH3, AFJ6 and YT23 are open, and each waits on HMRC's early-2027
update on 2027-28 production access. ISA1 to ISA7 landed with cairn (PR #919, 0f481d0ff) and ISA8 with cinder (3afd15f04). The ISA pages reach prod with UH3. IA5 to IA10, UH1 to UH3, AFJ6 and YT23 stay here until HMRC's update.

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

Received 2026-09-30 from the Software Developer Support Team, subject "MTD ITSA APIs – Update on Production Access Arrangements" (`mail/antony@diyaccounting.co.uk/2026/9/30/1a0f2f5040783ccd.eml`). Louise Tarpy, Head of External Software Integration, signed it.

- HMRC accepts no new production access request for software that supports 2026-27, except (1) a request submitted before 10 August 2026 and (2) end-of-year access for a product that already has quarterly access.
- Applications in scope are assessed against the existing readiness criteria and refused without the evidence.
- HMRC expects to publish by early 2027: the timing of 2027-28 applications (existing and new developers), the criteria, the process and the milestones.
- "Ready" means: the end-to-end service guide journey; Minimum Functional Standards; digital records only (no manual entry); the Developer Hub terms of use; full testing with error handling (HMRC deletes testing logs after 30 days, so test shortly before the request); secure data handling with export; fraud prevention headers on every call; a clear customer experience with disclaimers; and assurance of AI-assisted output (reviewed, tested and validated).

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

- [ ] **AFJ6. The assistant's Income Tax link.** A person asks Claude or ChatGPT for the quarterly
  update or the annual submission, checks the figures and the lines behind them on diya-gl.co.uk, and
  files in Submit. The words and the code path are in "The assistant's Income Tax link (AFJ6), its
  design". **Blocked on**: UH3, which lists the Income Tax activities on prod; NMK11 and AFJ2 on prod
  (wave set `ukulele`). **Owner**: Claude Code. **Model**: Opus. **Size**: ~12 files. **Repository**:
  submit, spreadsheets.

- [ ] **UKF77. "How the total is made up" can miss its Income Tax.** The tax calculation and the final
  declaration show "—" beside Income Tax when HMRC's answer has no `incomeTax.totalIncomeTaxDue`,
  and the lines then do not add up to the total. HMRC's schema marks that field as optional
  (Individual Calculations 8.0, `taxCalculation.json`). HMRC's sandbox shows it for the scenario
  `UK_SE_GIFTAID_EXAMPLE`: National Insurance 6,239.74 and a total of 71,589.74. Read the raw answer,
  then say under the table that HMRC gave no Income Tax figure, or show the field that HMRC does
  give; never a figure that we work out (`TAX_CALCULATION_FIELDS` in `web/public/lib/hmrc-field-table.js`).
  Before UH3. **Source**: the review of `itsa-year`, run 51949937569, 2026-12-26. **Owner**: Claude
  Code. **Model**: Sonnet. **Repository**: submit.
- [ ] **YT23. The video "How to do a Self Assessment in the UK, from scratch".** The last of the
  from-scratch videos (operator, 2026-12-14); the other four are recorded. The records are typed into a
  DIYA-GL book in the browser with no account, then filed in Submit with the bundle that it needs. It has
  chapters and a Short of its own. **Blocked on**: UH3, because a viewer cannot act on a sandbox.
  **Source**: `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_YOUTUBE.md`; here since 2026-12-26
  (operator). **Owner**: Claude Code. **Model**: Opus. **Size**: ~2 scene scripts. **Repository**: submit.

### Dependency graph

```
HMRC's early-2027 update ──► IA5 ──► IA6 ──► IA7 ──► IA8 ──► IA10
                                               └──► IA9
IA7 ──► UH3 ──► UH2 ──► UH1
         ├──► AFJ6 (also after NMK11 and AFJ2 of wave set ukulele)
         └──► YT23
```

Backlog row 11 (ITSA phase 2 and the recognition application) closes with IA7.
### The assistant's Income Tax link (AFJ6), its design

Moved from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_GROWTH_ASSISTANT_JOURNEYS.md` on 2026-12-24 (operator). "VAT" and V1 to V10 are the VAT journey of that plan, "The design (AFJ1)", which AFJ2 builds with wave set `ukulele`; `public/` is `web/diya-gl.co.uk/public/` in spreadsheets.

Income Tax is a later task, after NMK11 is on prod and prod lists `itsa-quarterly` and `itsa-annual`. Until then no hosted Income Tax link exists, and the assistant on prod offers none.

The journey is the VAT one with these differences. Words with no "(exists)" are **new**.

| Screen | Quarterly update | Annual submission |
|---|---|---|
| Chat | `prepare_itsa_quarterly_update` (**new** tool) answers one link | `prepare_itsa_annual_submission` (**new** tool) |
| Filing view heading | Check your Income Tax update | Check your Income Tax year end |
| Line under it | "Jo Hill, 6 April to 5 October 2026. HMRC takes the total for the year so far." | "Jo Hill, tax year 2026-27" |
| Figures | Income, then each expense that has a figure, each with "See the lines"; then "Profit so far" | Each allowance and adjustment that has a figure |
| Button | File with DIY Accounting Submit | The same |
| What is next | "Next, DIY Accounting Submit opens to send this update to HMRC. You check it once more there. Nothing has been sent." | "Next, DIY Accounting Submit opens to send these figures to HMRC. ..." |
| Needs | "To file, you sign in to Submit and need a bundle that sends Income Tax updates: Resident SE, £9.99 a year or £0.99 a month." | The same |
| Nothing to send | none | "The book carries no allowances and no adjustments for 2026-27, so there is nothing to send." (exists in `buildHandoff`) |
| Submit, signed out | "Income Tax quarterly update for 6 April to 5 October 2026: income £24,300.00, expenses £6,120.00." (exists) | "Income Tax annual figures for the 2026-27 tax year." (exists) |
| Submit, HMRC | "Next, connect to HMRC to find your business and check that it expects this update." | The same, "these figures" |
| Submit, the business | HMRC lists more than one: "Which business is this update for?" with one choice for each | The same |
| Submit, not expected | "HMRC is not expecting an update for 6 April to 5 October 2026. It expects these." | "HMRC does not have your business for 2026-27." |
| Send | "File quarterly update" (exists) | As `web/public/hmrc/itsa/annualSubmission.html` has it |
| Receipt | "Figures from" and the book's links, as VAT | The same |

```
Filing view, quarterly update
1280                                                          390
+----------------------------------------------------------+  +---------------------------+
| Check your Income Tax update                             |  | Check your Income Tax     |
| Jo Hill, 6 April to 5 October 2026.                      |  | update                    |
| HMRC takes the total for the year so far.                |  | Jo Hill                   |
| +----------------------------+ +------------------------+|  | 6 April to 5 October 2026 |
| | Turnover        £24,300.00 | | £18,180.00 profit so   ||  | £18,180.00 profit so far  |
| |   See the 31 lines         | | far                    ||  | [ File with DIY           |
| | Cost of goods    £4,900.00 | | [ File with DIY        ||  |   Accounting Submit ]     |
| |   See the 12 lines         | |   Accounting Submit ]  ||  | Turnover       £24,300.00 |
| | Office costs     £1,220.00 | | Next, DIY Accounting   ||  |   See the 31 lines        |
| |   See the 9 lines          | | Submit opens ...       ||  | Cost of goods   £4,900.00 |
| +----------------------------+ +------------------------+|  |  ...                      |
| Is a figure wrong? ...                                   |  | Is a figure wrong? ...    |
+----------------------------------------------------------+  +---------------------------+
```

The annual view has the same frame. The sign-in, bundle, HMRC and ready screens at both widths are V3 to V9 with the words of the table.

| Step | File and function | Difference from VAT |
|---|---|---|
| Tool | `mcp/lib/itsa-tools.js` `deriveItsaQuarterlyUpdate`, `deriveItsaAnnualSubmission`; `mcp/lib/hosted-filing-link.js` (**new**) | The link's `view=file-itsa-quarterly&to=` or `view=file-itsa-annual&year=` |
| Link, card, page | As VAT | AFJ6 adds the Income Tax rows to the review card |
| View | `public/filing-view.js` (**new**) | A second set of rows |
| Hand-off | `buildHandoff` | Both kinds exist |
| Form | `web/public/hmrc/itsa/selfEmploymentPeriod.page.js`, `web/public/hmrc/itsa/annualSubmission.page.js` | NMK11 makes them read-only and fills them; the business id and National Insurance number are identifiers and come from HMRC's list or the person |
| Bundle | `web/public/lib/next-form.js` | `resident-se`, once prod lists it |

- The carry is the same for all three books. Basic Sole Trader and Taxi Driver books join when NMK10 adds their kinds to `submitActivities`.

## Landed work this plan's rows rely on

The Income Tax account view (ISA1 to ISA8), the add-ons for CIS deductions and other income (IAX1 to IAX7) and the Resident SE bundle and day pass (IP1, IP2) are on `main` (PR #919 and cinder, 3afd15f04). The IAX suites join IA5's re-run and IA6's email.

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
