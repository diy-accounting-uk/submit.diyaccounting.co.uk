<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: ops upkeep (compliance findings, security, technical debt)

## Operator assertions (verbatim)

> Merge these 3 plans into a single ops plan: PLAN_OPS_COMPLIANCE_FINDINGS.md, PLAN_OPS_SECURITY.md and PLAN_OPS_TECH_DEBT.md

(operator, 2026-12-21)

> For TD57 this sounds simplest "giving the tests their own company.".

(operator, 2026-12-21)

> for the possible HMRC rer-submission, I want you to have all the fresh security and accessibility reports, the whole thing. We should still have package.json commands for this (operator, 2026-12-17)

> board tasks for all 5 findings table row, do these 3 now : |ESLint: 2 errors" ```axe: "region" on 19 Income Tax pages``` "ZAP: CSP base-uri missing", and yes for the other 2 record as an acceoted risk. (operator, 2026-12-18)

> also include a report on the current status of the fraud prevention headers (operator, 2026-12-18)

> Nothing more new on the board, create plans to hold the tasks that aren't already in plans.

(operator, 2026-12-17, on the tasks that the tech-debt audit and the security overview propose)

## Status

Every open task but SEC16 is in wave set quasar (`WAVE_SET_QUASAR.md`), which the operator started on 2026-12-21. SEC12 and TD44 run beside it and go on `NEXT.md` when they start; the others are there. SEC16 (added 2026-12-21) is in no wave set. Open: CMP5F, SEC12, SEC13, SEC15, TD44, TD51, TD55 to TD58, TD60, TD61.

The evidence:

- Compliance: the reports of 2026-12-18 in `../private.diyaccounting.co.uk/hmrc/questionnaires/2026-12-initiate-payment/compliance-2026-12-18/`; the fraud prevention header status in `../private.diyaccounting.co.uk/hmrc/vat/FPH_STATUS_2026-12-18.md`. `npm run compliance:prod-report-md` and `compliance.yml` run the reports again.
- Security: `../private.diyaccounting.co.uk/security/SECURITY_OVERVIEW_2026-12-17.md`. It is private, so each task names its finding there.
- Technical debt: `../private.diyaccounting.co.uk/engineering/REPORT_TECH_DEBT_AUDIT_2026-12-17.md`.

The missing SRI on `page-chrome.js` (CMP4F, dropped by the operator on 2026-12-21) and the Swagger UI DOMPurify version stay accepted risks in `.zap-rules.tsv` and `.retireignore.json`.

## Tasks

| Task | What | Repository | Model | Size |
|---|---|---|---|---|
| CMP5F | Swagger UI with DOMPurify 3.5.1 or later | submit | Sonnet | ~3 files |
| SEC12 | A ruleset on `main` in four repositories | root, ledger, private, diya-submit-plugin | Haiku | 0 files |
| SEC13 | CodeQL reads Java and the workflows | submit | Sonnet | ~2 files |
| SEC15 | A restore erases subscription rows again, or says it did not | submit | Sonnet | ~4 files |
| TD44 | Repack submit's `.git` | submit | operator | 0 files |
| TD51 | Split `operatorSnapshotPublish.js` | submit | Sonnet | ~12 files |
| TD55 | The probe stops when native sign-in fails | submit | Haiku | 1 file |
| TD56 | VAT HMRC Assist proxy tests get 404 | submit | Sonnet | ~2 files |
| TD57 | Accounts proxy tests get 409 from the submission lock | submit | Sonnet | ~2 files |
| TD58 | The video book writer's base file format | submit | Haiku | ~3 files |
| TD60 | VAT test scenarios after a first filing never reach HMRC | submit | Sonnet | ~1 file |
| TD61 | The spreadsheets unit tier races on `donate.html` | spreadsheets | Sonnet | ~2 files |

TD57 and TD60 meet the same submission lock (`app/data/dynamoDbAsyncRequestRepository.js`): one agent does TD57, then TD60. Both change the tests, not the lock.

## Task briefs

- [ ] **CMP5F. Swagger UI with a DOMPurify that has the fix.** The vendored `web/public/docs/api/vendor/swagger-ui-bundle.js` is the prebuilt `swagger-ui-dist` 5.36.0, which carries DOMPurify 3.4.17. On 2026-12-21 5.36.0 is the latest release of both `swagger-ui-dist` and `swagger-ui`, and `swagger-ui` asks for `dompurify` `^3.4.17`, which DOMPurify 3.5.2 (the latest) meets. So build the bundle from the `swagger-ui` package with esbuild, with DOMPurify 3.5.2 resolved, in place of the prebuilt file, and record the build command beside the vendored files. Then remove its accepted risk from `.retireignore.json`. Proof: `npm run compliance:prod-report-md` reports no retire.js finding for Swagger UI. **Source**: the compliance runs of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.
- [ ] **SEC12. The rules on `main`.** Finding SO-3 lists the repositories. Decided (operator, 2026-12-19, "All four"): root, ledger, private and diya-submit-plugin. Apply each with `gh api` on the repository's rulesets, with submit's `main` ruleset as the model, and with the required checks that the repository has. Proof: `gh api repos/diy-accounting-uk/<repo>/rulesets` shows the decided state, and a Markdown commit pushed to `main` by a session still lands. **Source**: the security overview of 2026-12-17. **Owner**: Claude Code. **Model**: Haiku. **Size**: 0 files.
- [ ] **SEC13. CodeQL reads submit's Java and its workflows.** `.github/workflows/codeql.yml` has the matrix `[javascript-typescript]` (line 67). Add `actions` and `java-kotlin`. CodeQL's `build-mode: none` reads Java with no Maven build; the other mode needs the repository's Java version and `./mvnw`. Read the job's length before it joins a required check: the `CodeQL` context is required on every pull request. Triage the first result: fix a real finding, or dismiss it with its reason. Proof: a dispatch of `codeql.yml` on the branch is green for the three languages, and each alert has a fix or a reason. **Source**: the security overview of 2026-12-17, SO-4. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files, and the fixes. **Repository**: submit.
- [ ] **SEC15. The second erasure after a restore covers subscriptions.** `scripts/delete-user-data.js` (`lakeMissing`, line 357) finds a customer's subscription rows through the `<env>-env-analytics` lake. In an account with no such lake it skips the table, and `restore-drill.yml` still prints `erased-again (1)` for `ci-restore-subscriptions` (run 49961404652). Do: (1) the drill's summary prints "not searched" for a table that the script skips, and the run does not count it as erased; (2) with `--restored-table`, find the rows without the lake: a filtered scan of the restored copy by its customer key is allowed, because the copy is not the live customer table. Proof: unit tests for both cases, with a subject that has a subscription row in the restored copy, and a drill run whose summary is true for each table. **Source**: ERA1's drill, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit.
- [ ] **SEC16. The erasure covers the passes table.** `TABLE_DEFS` in `scripts/delete-user-data.js` leaves out the passes table, which keeps a hashed sub in its referral keys, its redemption keys and `redeemedBy` (`app/data/dynamoDbPassRepository.js:374` and `:411-425`). Decide per field between deletion and anonymisation, so that a used pass stays used. The same task gives `scripts/aws-accounts/restore-tables-from-backup.sh:363` a way to name the restored copy, so that its second erasure searches subscriptions where the new account has no lake. Proof: unit tests for each key kind, and a drill whose summary shows `ci-restore-passes` erased again. **Source**: SEC15's worker report, 2026-12-21. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~5 files. **Repository**: submit.
- [ ] **TD44. Repack submit's `.git` directory.** Submit's `.git` is 2.4 GB in 39 packs (2.24 GiB). Before the repack, delete the `refs/remotes/cloud-<codename>/*` refs that `collab-loop.sh fetch` writes (1,370 on 2026-12-19): `git for-each-ref --format='%(refname)' refs/remotes | grep '^refs/remotes/cloud-' | xargs -n 1 git update-ref -d`. Then the operator runs `git gc --prune=now` in submit when no `git` process runs (object deletion is the operator's). Proof: `du -sh .git` under 1 GB. **Source**: the audit of 2026-12-17. **Owner**: Operator. **Model**: none. **Size**: 0 files. **Repository**: submit.
- [ ] **TD51. Split `operatorSnapshotPublish.js`.** 4091 lines, 101 changes in 12 months; `buildDailyChartDefinitions` 1195 lines (line 1732); its test 3928 lines (read 2026-12-21). Extract one function per chart group into `app/lib/operatorSnapshot/` (as `activityObservations.js` was) and split the test (`app/unit-tests/analytics/operatorSnapshotPublish.test.js`) alongside. AMT6 of `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md` adds a panel to this file: land one on the other. Proof: `npx vitest --run app/unit-tests/analytics` green with the same test count and no function over 200 lines. **Source**: the audit of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~12 files. **Repository**: submit.
- [ ] **TD55. The probe runs its test after the native sign-in step fails.** On 2026-12-20 the 08:58Z prod probe (run 50604726179) failed in "Enable native auth on Cognito Hosted UI" (`.github/workflows/probe-test.yml` line 396; a second step of that name, for a caller that holds the disable, is at line 389; `UnknownError` after 0.8 s), then ran `submitVatBehaviour-prod` with no `TEST_AUTH_USERNAME`, so alarm #979 and incident #978 named a test failure in place of a setup failure. Make the test steps run only when the native sign-in step succeeded, and report the setup step's failure as the probe's failure. **Source**: the prod alarm check, 2026-12-20. **Owner**: Claude Code. **Model**: Haiku. **Size**: 1 file. **Repository**: submit.
- [ ] **TD56. The VAT HMRC Assist proxy tests get 404 from the sandbox.** On 2026-12-20 `npm run test:hmrcAssistBehaviour-proxy` failed 3 of 6 tests on `main` (1607918d1) and on pulsar's `274e4cbcb` alike: the three VAT tests at `behaviour-tests/hmrcAssist.behaviour.test.js` lines 172, 213 and 239. HMRC's sandbox answered the VAT Assist report (`/api/v1/hmrc/vat/assist/report`) 404 three times and 500 once; the Income Tax Assist test passed, and the simulator suite passes. Read the sandbox's 404 body (the logs redact its code) and the request that `hmrcVatAssistReportPost.js` sends, then fix the request or the test's Gov-Test-Scenario route. **Source**: pulsar's set gate, 2026-12-20. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.
- [ ] **TD57. Five accounts proxy tests get 409 "Submission lock held by another request".** On 2026-12-20 `npm run test:fileMicroEntityAccountsBehaviour-proxy` failed 5 of 20 tests on `main` and on pulsar's `274e4cbcb` alike (the tests at `behaviour-tests/companiesHouse/fileMicroEntityAccounts.behaviour.test.js` lines 505, 569, 718, 820 and 934 on 2026-12-21: small company accounts in full with comparatives, Format 2 small company accounts, micro-entity accounts from a book with a year-end accrual and prepayment, small company accounts from a book, and small company accounts from a rolled book): `POST /api/v1/companies-house/accounts` answered 409 from the submission lock (`app/data/dynamoDbAsyncRequestRepository.js`, "Submission lock held by another request"), so `#resultView` stayed hidden. The tests file one after another for the same test company. Decided (operator, 2026-12-21): give each filing test its own test company, so that no two tests share a lock key; leave the lock as it is. Today every lane but the simulator files for one company, DIY Accounting Limited 06846849 with the test auth code `AB12CD` (`companiesHouseLookupFixture`, `behaviour-tests/steps/behaviour-companies-house-filing-steps.js` line 40; the test file line 218). So the agent first reads which other company numbers and auth codes the Companies House test service accepts (the corpus and `../private.diyaccounting.co.uk/` hold the earlier test filings), then gives each of the five tests one of them. TD60 follows in the same agent. **Source**: pulsar's set gate, 2026-12-20. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.
- [ ] **TD58. The video book writer's base file is in an old format.** Found by the cloud worker flint (vat-quick-entry-period, 2026-12-21): `videos/books/brickwork-pro-se-vat.json` is diya-gl format 1 while `videos/books/brickwork-pro-se-vat-2026-27.json` is format 4, so `scripts/write-video-books.js` (with `scripts/lib/video/bookYears.js`) no longer reproduces the 2026-27 file from its base. Write the base in the current format, or build the year files from the 2026-27 book, and test that the writer reproduces the committed files. Nothing records from the base file today. **Owner**: Claude Code. **Model**: Haiku. **Size**: ~3 files. **Repository**: submit.
- [ ] **TD60. The VAT test scenarios after a first filing never reach HMRC.** Found by the cloud worker flint (pr986-ci-fix, 2026-12-21): in `behaviour-tests/postVatReturn.behaviour.test.js` the default filing of the sandbox's 2017 period holds that period's submission lock, so the INVALID_VRN filing that follows gets 409 "already being sent" from Submit and never sends its `Gov-Test-Scenario` to HMRC. The test accepts any failure message, so it passes without testing HMRC's answer. File each scenario against a period no other step holds (the simulator's `QUARTERLY_2026_Q3_OPEN` or a fresh test user), and assert the scenario's own message. The error mapping has unit tests. Follows TD57 in the same agent. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~1 file. **Repository**: submit.
- [ ] **TD61. The spreadsheets unit tier races on donate.html.** Found by the cloud worker mistral (integrate-nmk18-gl, 2026-12-21): `app/test/donate-upsell.test.js` runs `scripts/build-donate-page.mjs`, which rewrites `donate.html` with `writeFileSync` while `web/unit-tests/smoke.test.js` reads it through the local server; the smoke case "donate.html returns 200 and has Stripe links" read an empty page once (spreadsheets, also on `main`). Fix: write to a temporary file and rename, or let the smoke test build its own copy. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: spreadsheets.
