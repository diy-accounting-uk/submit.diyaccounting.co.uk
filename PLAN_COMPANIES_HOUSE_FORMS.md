<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: Companies House forms on prod and the filing proofs

## Operator assertions (verbatim)

> "The changes I want are: The FSB offer chain, the donators offer chain, the CT in prod chain." (operator, 2026-11-24)

> "Drop the prod offering of OFF1, OFF2, OFF3, PSC1, PSC2, PSC3, PSC4, NAME1, LOC1." (operator, 2026-11-26)

The operator asked to keep only those three chains and the defects on `NEXT.md`. This plan holds the tasks that left it.

Recorded in the moved rows: the XML team decides test accounts by hand and nobody asks it to (operator, 2026-11-20: no email); the OXF1 draft is the operator's to send.

## Goal

SH1 (allotment of shares) and ARD1 (change of accounting reference date) join prod's list when the XML team approves each form type, and the filing suites run on the proxy lane, on ci and on prod.

**Status**: held off the board by the operator (2026-11-29); none of its tasks goes on `NEXT.md` or into a wave set until the operator says so. 5 open tasks (OXF1, XF2, CHT1, CHT2, LOOK1), tracked here, not on `NEXT.md`. The Companies House approval plan is `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_COMPANIES_HOUSE_APPROVAL.md`.

## Tasks

| Label | Class | State | Blocked by | Unblocks | Repository |
| --- | --- | --- | --- | --- | --- |
| OXF1 | human-driven | ready | the operator sends the draft | XF2 | private |
| XF2 | machine-only | blocked | OXF1 (the XML team's approval) | nothing | submit |
| CHT1 | machine-only | ready | nothing | CHT2 | submit |
| CHT2 | machine-only | blocked | CHT1 (one worker builds both) | nothing | submit |
| LOOK1 | machine-only | ready | nothing | nothing | submit |

Model, size and repository are in each entry. "Blocked by" lists the tasks and events not yet done.

## Briefs

### OXF1. The operator asks the XML team to review the new form types

Claude drafts with the `email-draft` skill: the two form types SH1 (SH01) and ARD1 (AA01), XF1's submission numbers for them, and the request that each joins the live package. The operator sends it. The email also asks what the build could not read from a published source: ARD1, what the 4-character `ExtensionAuthorisedCode` is and which reject codes an extension past 18 months returns. A form's activity is listed for prod only after the XML team approves its form type. Every form type passed the test gateway's envelope and schema on 2026-11-22; the submission numbers and answers are in `../private.diyaccounting.co.uk/companies-house/xmlgw-evidence/XF1_TEST_SUBMISSIONS_2026-11-22.md`, and a test filing does not reach the public register (60 reads over 30 minutes after 00008Q's ACCEPT). **Source**: CL5, 2026-11-22. The draft is written (`../private.diyaccounting.co.uk/companies-house/correspondence/DRAFT_EMAIL_XMLGW_NEW_FORM_TYPES_2026-11-22.md`, by the `email-draft` skill, a reply on the thread "Submission 000004 status and GetSubmissionStatus query"); the operator reads it and sends it from the operator's address to xml@companieshouse.gov.uk, and the reply goes into a file beside it. **Owner**: Operator (send). **Model**: none. **Size**: 0 files. **Repository**: private. **Class**: human-driven. **State**: ready. **Blocked by**: the operator sends the draft. **Unblocks**: XF2.

### XF2. List each new Companies House form on prod when the XML team approves its form type

SH1 (`allot-shares`) and ARD1 (`change-accounting-reference-date`) are on `main` (PR #860), neither listed for prod. When OXF1's reply approves a form type: add `prod` to that activity's `environments` in `web/public/submit.catalogue.toml`; change its row of `AVAILABILITY` in `scripts/build-mtd-calendar.mjs` and run `npm run build:mtd-calendar`; move the tests that list prod's activities (`app/unit-tests/services/prodSurface.test.js`). Gates: `npm test`; `web/browser-tests/hiddenContent.browser.test.js`. Blocked on OXF1 (the XML team's approval). **Source**: CL5, 2026-11-22. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit. **Class**: machine-only. **State**: blocked. **Blocked by**: OXF1 (the XML team's approval). **Unblocks**: nothing.

### CHT1. The Companies House filing suites read the test sign-in on the proxy lane

The `ci` environment holds the test sign-in (the variable `TEST_COMPANIES_HOUSE_USER_ID`, the secrets `TEST_COMPANIES_HOUSE_PASSWORD` and `TEST_COMPANIES_HOUSE_TOTP_SECRET`, set on 2026-10-20), and `probe-test.yml` passes them on ci. The proxy lane gets none of them: `scripts/proxy-secrets.sh` reads Secrets Manager only, and a session cannot read a GitHub secret back. Build: `deploy-environment.yml` writes the two secrets to Secrets Manager under `ci/submit/companies-house/` on the pattern of `COMPANIES_HOUSE_SANDBOX_API_KEY`; `scripts/proxy-secrets.sh` exports them and the user ID (not secret: `.env.proxy` or `gh variable get`); `GITHUB_SETUP.md` lines 112, 148 and 184 say what is set. Then changeRegisteredOffice and changeRegisteredEmail run and pass on the proxy lane, and the Companies House checks of the set's ci deploy (`companiesHouseBehaviour-ci` in run 45219345641) are read for the sign-in. fileConfirmationStatement is CHT2. Gates: `npx prettier --check` and a YAML parse on the workflow; the two proxy suites in series inside an SSO window. **Source**: the zeppelin set's proxy run of 2026-11-23, where the three suites stopped at sign-in. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit. Unblocks CHT2. **Class**: machine-only. **State**: ready. **Blocked by**: nothing. **Unblocks**: CHT2.

### CHT2. The confirmation statement suite runs on the proxy lane and on ci with the test company's authentication code

The `ci` environment holds the secret (set 2026-11-23). `deploy-environment.yml` writes `TEST_COMPANIES_HOUSE_CONFIRMATION_STATEMENT_AUTH_CODE` to Secrets Manager beside CHT1's two values, `scripts/proxy-secrets.sh` exports it, and `probe-test.yml` passes it to the filing matrix (no workflow passes it today). Then fileConfirmationStatement runs and passes on the proxy lane and on ci. Follows CHT1, which edits the same workflow and script: one worker builds CHT1 then CHT2. **Source**: the zeppelin set's proxy run of 2026-11-23. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit. **Class**: machine-only. **State**: blocked. **Blocked by**: CHT1 (one worker builds both). **Unblocks**: nothing.

### LOOK1. The confirmation statement scene gives the register's people their other forenames

The shared register of fictitious companies (`app/http-simulator/fixtures/register.js`) and the scene runner's `{{register:<n>:<field>}}` templates are on `main` (PR #860). Left: the register gives its people no other forenames, so the confirmation statement scene types none. Give them other forenames in the register, use them in the scene script, take the scene's stills again on the simulator lane and run `visual-review` on them. Gates: `npm test`; the confirmation statement browser tests and `test:fileConfirmationStatementBehaviour-simulator`, one suite at a time under the lock. **Source**: the look pass, 2026-11-22. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit. **Class**: machine-only. **State**: ready. **Blocked by**: nothing. **Unblocks**: nothing.

