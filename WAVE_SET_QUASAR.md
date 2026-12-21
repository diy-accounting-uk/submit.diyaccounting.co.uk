<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: quasar

## Operator assertions (verbatim)

> /wave-set PLAN_OPS_UPKEEP.md using tasls that are not already expecting to be delivered as part of WAVE_SET_PULSAR.md or WAVE_SET_QUARTZ.md

(operator, 2026-12-21)

> what wave set could we build from these 4 plans designed to complete in about 8 hours: PLAN_OPS_COMPLIANCE_FINDINGS.md PLAN_OPS_SECURITY.md PLAN_OPS_TECH_DEBT.md

(operator, 2026-12-21; the three plans are now `PLAN_OPS_UPKEEP.md`)

> look3, yt4,nmk8,yt3,nmk19's proof, yr10,yt25,yt21, nmk1,dhc1,owb1

(operator, 2026-12-21, on the candidates to add to quasar; "yr10" is YT10, "yt25" is YT24 and "dhc1" is DGC1, the board tasks of those names)

## Status

defined 2026-12-21.

## The goal

Build and test locally, in the cloud workers, then pay for one ci deployment and one prod deployment for each repository. Only the set branch is pushed.

## The set

The tasks are in `PLAN_OPS_UPKEEP.md`, which holds their briefs. Neither `WAVE_SET_PULSAR.md` nor `WAVE_SET_QUARTZ.md` carries any of them: pulsar names TD56 and TD57 only as failures that are not its own. No open pull request (#992, #993, #994) changes their files.

- Submit, one pull request: TD55, TD58, CMP5F, SEC13, SEC15, TD51, TD56, TD57, TD60 (9 tasks of `PLAN_OPS_UPKEEP.md`), and the board tasks LOOK3, YT4, NMK8 and YT3 (the video fixes).
- Spreadsheets, one pull request: TD61, and NMK19's proof.
- Beside, with no pull request:
  - SEC12: rulesets through `gh api` in root, ledger, private and diya-submit-plugin (operator's decision of 2026-12-19).
  - TD44: the session deletes the `refs/remotes/cloud-*` refs after the set's last landing, because each landing writes new ones. Then the operator runs `git gc --prune=now`.
  - YT10, YT24, YT21: the thumbnail, title and playlist syncs to YouTube, each after its dry run (operator, 2026-12-21: "Yes to all of quartz's").
  - NMK1: the count of typed VAT filings through the Athena lake, never a table scan, and the email draft for ONMK1.
  - DGC1: diya-gl 1.2.120 against a cache that 1.2.119 filled.
  - OWB1: private PR #172 through `/auto-merge`, the `tools/books` pin to diya-gl 1.2.120, the export.
- These board tasks move here from wave sets pulsar and quartz, whose "After the deploy" steps they were.
- Left out: none.

## Waves

### W1

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| probe | TD55 | Haiku | `.github/workflows/probe-test.yml`, a workflow step test in `app/unit-tests/` |
| books | TD58 | Haiku | `videos/books/brickwork-pro-se-vat*.json`, `scripts/write-video-books.js`, `scripts/lib/video/bookYears.js`, their test |
| swagger | CMP5F | Sonnet | `web/public/docs/api/vendor/`, `web/public/docs/api/index.html`, `.retireignore.json` |
| codeql | SEC13 | Sonnet | `.github/workflows/codeql.yml`; the fixes of its first results, after the push |
| erasure | SEC15 | Sonnet | `scripts/delete-user-data.js`, `.github/workflows/restore-drill.yml`, `app/unit-tests/deleteUserData.test.js`, `app/unit-tests/restoreDrillWorkflow.test.js` |
| snapshot | TD51 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js`, `app/lib/operatorSnapshot/` (new files), `app/unit-tests/analytics/operatorSnapshotPublish*.test.js` |
| assist | TD56 | Sonnet | `behaviour-tests/hmrcAssist.behaviour.test.js`, `app/functions/hmrc/hmrcVatAssistReportPost.js` |
| locks | TD57, then TD60 | Sonnet | `behaviour-tests/companiesHouse/fileMicroEntityAccounts.behaviour.test.js`, `behaviour-tests/steps/behaviour-companies-house-filing-steps.js`, `behaviour-tests/postVatReturn.behaviour.test.js`, the test company variables in `.env.proxy` and `.env.ci` |
| videos | LOOK3, then YT4, NMK8, YT3 | Sonnet | `claude/look-3-videos`'s commits with `main` merged in; `videos/publish.json`, `web/public/videos/publish.json`, `web/public/guide.html`, the frames and thumbnails under `web/public/videos/<id>/` |
| donate (spreadsheets) | TD61 | Sonnet | `scripts/build-donate-page.mjs`, `web/unit-tests/smoke.test.js`, `app/test/donate-upsell.test.js` |
| receipt (spreadsheets) | NMK19's proof | Sonnet | a new browser test in `web/browser-tests/`; `web/diya-gl.co.uk/public/cloud.js` if the proof finds a fault |

The videos batch records nothing (operator, 2026-12-21: "To keep quasar contained, instead of applying these long running video fixes in quasar, board tasks where the time expensive videos occur"). It fixes each visual-review fail that a crop or another frame of the existing recording can fix, then runs `npm run video:walkthrough`, `visual-review` and `ui-ux-pro-max` on those frames. Six fails need a new recording: REC1 to REC6 on `NEXT.md`, blocked on this set. For those, the batch fixes only the scene script (`videos/<id>.json`), so the recording made from `main` after the deploy is right the first time.

No two batches share a source file. `REPORT_CAPABILITIES.md` and the scripts table are generated at assembly.

State: pending.

## Gates

- W1 wave branch (submit), the integrator's rolling gate:
  - `scripts/batch-check.sh` without the docker build;
  - the simulator suites `hmrcAssistBehaviour-simulator`, `fileMicroEntityAccountsBehaviour-simulator` and `postVatReturnBehaviour-simulator`, one at a time.
- Docker build: on the laptop.
- Spreadsheets: `npm test` (the router) with a `PASS` verdict, and the unit tier run five times with no empty `donate.html` read (TD61).
- Set branch, on the laptop before the push, one at a time:
  - `npx vitest --run app/unit-tests/restoreDrillWorkflow.test.js` (macOS);
  - `npm run test:hmrcAssistBehaviour-proxy` (TD56): 6 of 6;
  - `npm run test:fileMicroEntityAccountsBehaviour-proxy` (TD57): 20 of 20;
  - `npm run test:postVatReturnBehaviour-proxy` (TD60): each scenario asserts its own message.

## The push

1. Push `claude/quasar-set` in each repository and open one pull request each, with the tasks listed.
2. ci proofs, inside the ci set's self-destruct delay:
   - SEC13: a dispatch of `codeql.yml` on `claude/quasar-set`, green for `javascript-typescript`, `actions` and `java-kotlin`. Each alert gets a fix or a dismissal with its reason. The fixes ride the round's one fix push.
   - SEC15: a dispatch of `restore-drill.yml` on `claude/quasar-set`. The ci job's summary is true for each table: "not searched" or the count erased again.
3. `/auto-merge` with `--merge`: the submit PR, then the spreadsheets PR.
4. Prod proofs:
   - CMP5F: `npm run compliance:prod-report-md` reports no retire.js finding for `swagger-ui-bundle.js`.
   - TD51: the next prod snapshot publishes the same charts as the one before the deploy.
   - TD55: the next scheduled prod probe run is green.
   - LOOK3, YT4, NMK8, YT3: `AWS_PROFILE=diya-submit-prod npm run video:embed-check` reads every embed playable.
   - NMK19: the spreadsheets PR's browser test passes, and on diya-gl.co.uk a receipt's link opens the account copy after the browser copy is cleared.

## After the deploy

- TD44: delete the `refs/remotes/cloud-*` refs, then print the operator's `git gc --prune=now`.
- REC1 to REC6 (`NEXT.md`): the six recordings, one at a time, from `main` after this set is on it; their `publish.json` changes ride one pull request outside this set.
- The old YouTube ids of LOOK3, YT4, NMK8 and YT3: search listings, private documents and mail for each id, then give the list to the operator, whose step the deletion is.

## When the set branch fails

Push the set without the batch that fails, when its cause is not found quickly. Its task goes back to `PLAN_OPS_UPKEEP.md` for the next set.
