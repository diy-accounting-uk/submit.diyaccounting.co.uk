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

> Should I move REC1 to REC6 back into quasar as six parallel recording batches, and add EDG3 as a tenth submit batch?

> yes

(operator, 2026-12-21; the 16 submit workers are all live, so each batch runs on its own worker)

## Status

approved 2026-12-21 (the operator started `/collab-loop quasar`).

## The goal

Build and test locally, in the cloud workers, then pay for one ci deployment and one prod deployment for each repository. Only the set branch is pushed.

## The set

The tasks are in `PLAN_OPS_UPKEEP.md`, which holds their briefs. Neither `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_PULSAR.md` nor `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_QUARTZ.md` carries any of them: pulsar names TD56 and TD57 only as failures that are not its own. No open pull request (#992, #993, #994) changes their files.

- Submit, one pull request: TD55, TD58, CMP5F, SEC13, SEC15, TD51, TD56, TD57, TD60 (9 tasks of `PLAN_OPS_UPKEEP.md`), the board tasks LOOK3, YT4, NMK8 and YT3 (the video fixes), REC1 to REC6 (the six recordings), EDG3 of `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md` (the book metadata), and TD63, added 2026-12-22 (the prior-year figures of the accounts forms).
- Spreadsheets, one pull request: TD61, NMK19's proof with the fault that it found (a second book in one tab was saved over the first book's account copy), and the register book's notes (`register-wording`). EDG3 needed no client half.
- Beside, with no pull request:
  - TD44: the session deletes the `refs/remotes/cloud-*` refs after the set's last landing, because each landing writes new ones. Then the operator runs `git gc --prune=now`.
  - YT10, YT24, YT21: the thumbnail, title and playlist syncs to YouTube, each after its dry run (operator, 2026-12-21: "Yes to all of quartz's").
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
| erasure | SEC15 | Sonnet | `scripts/delete-user-data.js`, `.github/workflows/restore-drill.yml`, `app/unit-tests/scripts/deleteUserData.test.js`, `app/unit-tests/restoreDrillWorkflow.test.js` |
| snapshot | TD51 | Sonnet | `app/functions/analytics/operatorSnapshotPublish.js`, `app/lib/operatorSnapshot/` (new files), `app/unit-tests/analytics/operatorSnapshotPublish*.test.js` |
| assist | TD56 | Sonnet | `behaviour-tests/hmrcAssist.behaviour.test.js`, `app/functions/hmrc/hmrcVatAssistReportPost.js` |
| locks | TD57, then TD60 | Sonnet | `behaviour-tests/companiesHouse/fileMicroEntityAccounts.behaviour.test.js`, `behaviour-tests/steps/behaviour-companies-house-filing-steps.js`, `behaviour-tests/postVatReturn.behaviour.test.js`, the test company variables in `.env.proxy` and `.env.ci` |
| videos | LOOK3, then YT4, NMK8, YT3, then REC4 | Sonnet | `claude/look-3-videos`'s commits with `main` merged in; `videos/publish.json`, `web/public/videos/publish.json`, `web/public/guide.html` and its Welsh copy, `i18n/cy.toml`, `web/public/videos/posters/`, `web/marketing/images/thumbnails/`; the frames and thumbnails under `web/public/videos/<id>/` of every id but those of REC1, REC2, REC3, REC5 and REC6; `videos/start-company-books.json` (REC4) |
| rec1 | REC1 | Sonnet | `videos/file-confirmation-statement-no-changes.json`, `web/public/videos/file-confirmation-statement-no-changes/` |
| rec2 | REC2 | Sonnet | `videos/file-confirmation-statement-with-changes.json`, `web/public/videos/file-confirmation-statement-with-changes/` |
| rec3 | REC3 | Sonnet | `videos/accounts-deadline-late-filing-penalty.json`, `web/public/videos/accounts-deadline-late-filing-penalty/` |
| rec5 | REC5 | Sonnet | `videos/short-spreadsheets.json`, `web/public/videos/short-spreadsheets/` |
| rec6 | REC6 | Sonnet | `videos/vat-hmrc-assist.json`, `web/public/videos/vat-hmrc-assist/` |
| books-meta | EDG3 | Sonnet | `app/functions/diyaGl/diyaGlPut.js`, `app/functions/diyaGl/diyaGlListGet.js`, `mcp/lib/book-tools.js`, `mcp/lib/hosted-write-tools.js`, their tests |
| donate (spreadsheets) | TD61 | Sonnet | `scripts/build-donate-page.mjs`, `web/unit-tests/smoke.test.js`, `app/test/donate-upsell.test.js` |
| receipt (spreadsheets) | NMK19's proof, then EDG3's client half if needed | Sonnet | a new browser test in `web/browser-tests/`; `web/diya-gl.co.uk/public/cloud.js` |

The videos batch fixes each visual-review fail of its ids by a crop or another frame of the existing recording, then records REC4 after LOOK3, because LOOK3's commits already change `start-company-books`. Each rec batch fixes its scene script, records on its worker on the simulator lane (`new-cloud-session.sh creds <codename>` first: the narration calls Polly through the AWS role, `.github/workflows/video-capture.yml` line 153), takes its frames with `npm run video:walkthrough -- --id <id>`, and returns the recording on its branch under `docs-out/`, which never lands. Each batch runs `visual-review` and `ui-ux-pro-max` on its own frames. At assembly, the coordinator uploads each new recording under a new id with the `video-publish` skill, on the laptop where the YouTube credentials are, and writes the ids into both copies of `publish.json` as one commit.

EDG3 first checks whether `diyaGlPut.js` can read the company and the period from the book it receives. If it can, the server writes them with the client that saved, and no client changes. If it cannot, the receipt batch adds the fields to `submitPut` in `cloud.js` after NMK19's proof. No page shows the new fields until EDG4.

No two batches share a source file. `REPORT_CAPABILITIES.md` and the scripts table are generated at assembly.

State: building. Workers: probe bugle, books dusk, swagger epoch, codeql flint, erasure garnet, snapshot harbour, assist indigo, locks jasper, videos cyclone, rec1 kestrel, rec2 lantern, rec3 maple, rec5 nimbus, rec6 onyx, books-meta pebble; donate mistral and receipt jetty (spreadsheets). Integrators: anvil (submit), mistral after TD61 (spreadsheets). Branch: `claude/quasar-w01` in each repository.

Restart state, 2026-12-22 12:25Z. On prod: submit since prod-817a02e (PR #996, live 12:04Z), spreadsheets by PR #265. Prod proofs passed: CMP5F, LOOK3, YT4, NMK8, YT3, NMK19 (its browser test, on the deployed code). TD55 is proved (scheduled prod probe 51063419312, 12:58Z). Spreadsheets PR #266 moved four old video links to the current copies and is deployed. Left, on `NEXT.md`: TD51, EDG3, YT10 and OYT1 (the old videos are set to unlisted, not deleted: the operator, 2026-12-22). Before the merge: Submit is pushed: `claude/quasar-set` at aa88215667, PR #996, with the six videos' new ids on top of 1dbf96eae1. The six recordings are public, the playlists are in order and the translations are on YouTube. Every submit row has landed, with the merge of `main` (85d6de8e10) and the gate's two fixes (0e2bb2558f, 1dbf96eae1): `claude/quasar-w01` at 1dbf96eae1, not on origin; its tree equals anvil's fe1dd2671. Spreadsheets: every row has landed, `claude/quasar-w01` at aff72b4e5 (11bfb5931 TD61, 6cca76481 NMK19, aff72b4e5 the register book's notes), pushed as `claude/quasar-set`, PR #265 of the spreadsheets repository; its tree equals the gated tree 3754e6d9d. Merge it after submit's.
- Landed (submit): TD55 (0cadf42244, 06ba6e690c), TD58 (66b157d74a), SEC13 (2b783afdeb), SEC15 (0ba5048dbd), EDG3 (b0ebcedc1a), CMP5F (c336ed3a39, 1f98a5bad3), TD51 (f7528d0aa7), the narration level (3908383d45), REC1 (77fa30ebe0), REC3 (ad09881f31), REC5 (89f98c6e20), TD56 (cbf2ebcf88), REC2 (daa13af619), LOOK3, YT4, NMK8, YT3 and REC4 (a2d2470c07), the voice clip names (aaa13a6cf4), the readable gateway time (b74c4cb2c3), TD57 (d690679755), REC6 (80e44f7b23), the Welsh dates (cefa596aa6), TD63 (e669d518ca), TD60 (07945daa31).
- Gate passed on that tree (anvil `gate-w01`, f2240553a, 05:02Z): `./mvnw clean verify` (778), `npm test` (20,316), mcp (892), browser (3,647), the generators, Prettier, the ESLint ratchets, and 18 simulator suites with no failure. The diyaGl suite skips on the simulator, because it needs a deployed site: run it on the ci set. `marketing:build` exits 1 there only because the VM has no sibling checkouts.
- Laptop gates passed: on 07945daa31 the restore drill test, `hmrcAssist` (1) and `postVatReturn` (2) on the proxy; on 1dbf96eae1 the docker build and `fileMicroEntityAccounts` on the proxy (11 passed, 9 skipped, no lock refusal). Logs: `target/quasar/laptop-gates/`. Run a gate again when a later fix reaches it.
- Spreadsheets gate passed on that tree: the whole router, VERDICT GREEN (unit 324, browser 932 passed, 84 min; mistral `integrate-quasar`, 0a98b306a).
- The six recordings are uploaded (2026-12-22). The replaced ids, for the list after the deploy: start-company-books hdE8uqe0cR8 (and BcZKlbAD-tI before it), amend-company-accounts gCmj9WnSNIY, vat-hmrc-assist ov-Pp8uiQP4, short-spreadsheets K6Dv_obuvhM, file-confirmation-statement-no-changes skW4hXrD1cE, file-confirmation-statement-with-changes gdnSyFcIkyw, accounts-deadline-late-filing-penalty rBJ7LErpBKI. TD44 can now delete the `cloud-*` refs after the deploy.
- The branch watcher (`watch-cloud.sh`) stays off: its 32 SSH reads every 90 seconds came with dropped GitHub connections at 00:55Z. The relay delivered no message after 02:22Z, so a Monitor that polls the worker's branch each minute with `gh api` is the wake signal. If GitHub's SSH fails again, run a git command or a loop script through `target/quasar/https.sh <command>`.

ci round 1 (`ci-set1`, live 09:05Z, on aa88215667):
- Passed: the pull request's tests; CodeQL on the three languages (alert 100 is fixed in the fix push); TD56 (no HMRC Assist control or text on the VAT form); `diyaGlBehaviour-ci`. The restore drill's prod-vault job is refused on every branch, because only `main` may use the `prod` environment; the ci job is SEC15's proof (run 51013146574).
- Failed: `hmrcAssistBehaviour-ci`, a fault that is on `main` since 966c554ac6 (2026-11-24): the Assist acknowledge workers may not update the stored receipt (`dynamodb:UpdateItem`), and the page then waits on 202 until its timeout. No customer reaches it: the Income Tax calculation page is not offered on prod. The fix push (268b1d5c1e, 09:30Z) carries both fixes (896bb4c029) and the secret rotation's (each secret by its own name). Mac gate on it: `./mvnw clean verify`, spotless, ESLint, Prettier, `npm test` (only TD65's laptop test fails). TD66 holds the same 202 fault in the other handlers.
- To run a `-ci` suite by hand: `target/quasar/ci-proofs.sh` sets what the probe sets (the HMRC sandbox secret by `scripts/proxy-secrets.sh`, `COGNITO_BASE_URI`, `COGNITO_DIYA_GL_CLIENT_ID`, `DIYA_GL_BASE_URL`).

ci round 2 (`ci-set1`, live 10:17Z, on 268b1d5c1e):
- Passed: `hmrcAssistBehaviour-ci` (the acknowledgement answers 204), `diyaGlBehaviour-ci`, the tests, CodeQL with no open alert. SEC15: the drill's ci job passed and its summary is true for each table (subscriptions searched, passes "not searched"). Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/quasar/ci-proofs/`.
- Failed: the deploy's `paymentBehaviour-ci`, twice. The retry passed its journey, and Stripe then refused the teardown's 1,175 reads (one for each test customer the lane had left behind). The first attempt went silent after its sign-in and timed out at 20 minutes; its cause is not known. Fix push b0bd13d5cd (10:27Z): the teardown reads one list.
- b0bd13d5cd changes test code only, so `deploy.yml`'s path filter starts no deploy and `ci-set1` keeps the deployed code of 268b1d5c1e. Its proof is a `probe-test.yml` dispatch of `paymentBehaviour` on `claude/quasar-set` against `ci-set1`. When that and the pull request's own runs are green, `/auto-merge`.

## Gates

- W1 wave branch (submit), the integrator's rolling gate:
  - `scripts/batch-check.sh` without the docker build;
  - the simulator suites `hmrcAssistBehaviour-simulator`, `fileMicroEntityAccountsBehaviour-simulator` and `postVatReturnBehaviour-simulator`, one at a time.
- Docker build: on the laptop.
- Spreadsheets: `npm test` (the router) with a `PASS` verdict, and the unit tier run five times with no empty `donate.html` read (TD61).
- Set branch, on the laptop before the push, one at a time:
  - `npx vitest --run app/unit-tests/restoreDrillWorkflow.test.js` (macOS);
  - `npm run test:hmrcAssistBehaviour-proxy` (TD56): the Income Tax test alone passes;
  - `npm run test:fileMicroEntityAccountsBehaviour-proxy` (TD57): no failure and no lock refusal. 9 of its 20 tests skip on this lane, because Companies House's test service leaves each filing pending; all 20 run on the simulator;
  - `npm run test:postVatReturnBehaviour-proxy` (TD60): each scenario asserts its own message.

## The push

1. Push `claude/quasar-set` in each repository and open one pull request each, with the tasks listed.
2. ci proofs, inside the ci set's self-destruct delay:
   - SEC13: a dispatch of `codeql.yml` on `claude/quasar-set`, green for `javascript-typescript`, `actions` and `java-kotlin`. Each alert gets a fix or a dismissal with its reason. The fixes ride the round's one fix push.
   - `npm run test:diyaGlBehaviour-ci` passes, because the suite skips on the simulator.
   - TD56: on the ci set the VAT form shows no HMRC Assist control, and `npm run test:hmrcAssistBehaviour-ci` passes with the Income Tax test alone.
   - SEC15: a dispatch of `restore-drill.yml` on `claude/quasar-set`. The ci job's summary is true for each table: "not searched" or the count erased again.
3. `/auto-merge` with `--merge`: the submit PR, then the spreadsheets PR.
4. Prod proofs:
   - CMP5F: `npm run compliance:prod-report-md` reports no retire.js finding for `swagger-ui-bundle.js`.
   - TD51: the next prod snapshot publishes the same charts as the one before the deploy.
   - TD55: the next scheduled prod probe run is green.
   - LOOK3, YT4, NMK8, YT3: `AWS_PROFILE=diya-submit-prod npm run video:embed-check` reads every embed playable.
   - EDG3: on prod, `GET /api/v1/books` returns the company, the period and the saving place of a book saved after the deploy.
   - NMK19: the spreadsheets PR's browser test passes, and on diya-gl.co.uk a receipt's link opens the account copy after the browser copy is cleared.

## After the deploy

- TD44: delete the `refs/remotes/cloud-*` refs, then print the operator's `git gc --prune=now`.
- The old YouTube ids of LOOK3, YT4, NMK8, YT3 and REC1 to REC6: search listings, private documents and mail for each id, then set them to unlisted (OYT1; the operator, 2026-12-22).

## When the set branch fails

Push the set without the batch that fails, when its cause is not found quickly. Its task goes back to `PLAN_OPS_UPKEEP.md` for the next set.
