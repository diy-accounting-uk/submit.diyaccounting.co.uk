<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set cinder

## Operator assertions (verbatim)

> Please create a /wave-set out of "Ready, not in cairn: 3
>
> • LOOK1: the nine look fixes from W7's review. W7 was part of cairn, but this row was added after the set.
> • IAX7: the application names the add-on APIs.
> • ISA8: the Self Assessment Accounts evidence."

(operator, 2026-12-06)

> This wave set should be boarded now and to start when all of cairn is done, any alarms have been investigated and follow up/fix tasks (if any) added to cinder.

(operator, 2026-12-06)

> if there are any gh security issues or dependabot prs open please investigate and board tasks to address them and add the the cinder wave set.

(operator, 2026-12-07)

Scope (operator, 2026-12-06, asked as one question): "Own set, with W7": cinder carries W7's walkthrough frames and two fixes plus LOOK1's nine fixes and its look wave, for one ci set and one prod deploy; IAX7 and ISA8 run beside.

## Status
done 2026-12-07: PR #927 merged as e436c0865 and live as prod-e436c08 (`deploy.yml` 47795719800), www PR #67 (c460fe976) and root PR #58 (8041e74b4) merged and deployed. Proven on ci (ci-set1, deploy 47775821462): PIPE1, the ITSA `-ci` suites for IAX7 and ISA8, CWS1, LOOK1's pages; CWS3's breakdown came back empty and is CWS3b. Proven on prod: CTQ1 (CT34's ETS run 2 passed @ets-long-period), PIPE1, CWS4, DEP3 and WWW1 alerts fixed, DEP4's node 26 probes, LOOK1's pages. DSF2 failed its prod proof (destroy-prod 47804015520) and left the set as a row of its own. Candidate for the archive.

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment (destroyed after its proofs) and one prod deployment (the outgoing set destroyed). Local waves on the cloud workers cost nothing more; a second push does.

## The set

| Repository | Rows | Count |
|---|---|---|
| submit | W7's landing (cairn's look wave, built on cyclone's `claude/cyclone-w7-look`), CTQ1, PIPE1, DSF2, DEP3, DEP4, DEP5, CWS4, LOOK1 | 9 |
| www | WWW1 | 1 |
| root | ROOT1 | 1 |

**Beside** (no pull request; notes in `../private.diyaccounting.co.uk/hmrc/itsa/`): IAX7, ISA8. Their evidence is the ITSA `-ci` suites against HMRC's sandbox on cinder's ci set (ci proofs, below); the four suites that failed on the proxy on 2026-12-06 (itsaAccount, itsaCisDeductions, itsaIncome, itsaReliefs) pass against the sandbox on cinder-w01 with no change (jasper, 2c43aafe8).

No row was left out: the three ready rows not in cairn are all in, two of them beside.

## Waves

The wave branches live in this checkout as `claude/cinder-w01` and on; the set branch is `claude/cinder-set`. On the cloud workers, the integrator is harbour.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| w7-land | W7: cyclone's commits a46fa6642 to c31ade397, merged without `docs-out/` | Sonnet | `videos/*.json` (the four Company Tax Return scene scripts), the walkthrough images and `web/public/videos/publish.json`, the account activity page's empty state and the accounts forms' commitment buttons with their browser tests |

| ct-receipts | CTQ1 | Haiku | `infra/main/java/co/uk/diyaccounting/submit/stacks/CompaniesHouseStack.java` (the CT return Lambda's receipts grant, line 1364) and its test |
| pipeline | PIPE1 | Haiku | `scripts/verify-analytics-pipeline.sh` and its unit test |
| destroy | DSF2 | Sonnet | the ApiStack delete path: `.github/workflows/destroy-prod.yml`'s delete phase, and `ApiStack.java` if the failing resource is fixed there |
| deps | DEP3, then DEP4 | Sonnet | `package.json`, `package-lock.json`, `mcp/package*.json`, `cdk-typescript/package*.json`, `Dockerfile`, `mcp/Dockerfile`, the maven and actions versions, `.github/workflows/test.yml`'s eslint step |
| dotenv | DEP5 | Sonnet | the dotenv dependency and what loads the env files for the behaviour suites; if it shares `package.json` with deps, it lands after deps as its own commit |
| www | WWW1 | Haiku | `../www.diyaccounting.co.uk`: `package.json`, `package-lock.json`, its maven and actions versions |
| root | ROOT1 | Haiku | `../root.diyaccounting.co.uk`: its maven, npm and actions versions |
| trail | CWS4 | Sonnet | the trail log group's retention in `ObservabilityStack.java` and its test |

State: gated ed0bdd86d (`claude/cinder-w01`, worktree `.claude/worktrees/cinder-w01`). Signed landings: W7 4ba109fb3, the guide page f410de79b, PIPE1 e51dd44c1 and 8e291809f, CTQ1 e40bc947d, CWS4 67dce6732, DEP3 and DEP4 51a27b65b, DSF2 ae2633416, DEP4's follow-ups 351ab458a, DEP5 ed0bdd86d; each tree equals harbour's merge. Gates on ed0bdd86d: npm test 18341 and the dotenv guard (harbour), browser 3313 passed in two shards (anvil, bugle), lint, Spotless and the Welsh proof (garnet), the simulator suites companyTaxReturn, fileMicroEntityAccounts, generatePassActivity, auth, submitVat, bundle and payment (kestrel, lantern, maple), `mvnw verify` 715 on the same Java tree (harbour, 9b189c31c), and both images built on the laptop. All 47 simulator suites passed on DEP5's branch. WWW1 85dce2a and ROOT1 13c0f33 are built on the laptop.

**W2** (from W1's gated tip; LOOK1 follows W7, which changes the accounts forms it also changes)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| look-fixes | LOOK1 | Sonnet | the accounts forms' going concern text (both forms and their Welsh copies), `web/public/companies-house/fileCompanyTaxReturn.html` (the `ct600Scope` disclosure and the review's due dates and labels), the Income Tax account page's penalty points text, `web/public/security.html`, the bundles page's day pass expiry, the shared stylesheet for the disclosure summary and the inline links, and their browser tests |

State: gated e4500884a on `claude/cinder-w02` (worktree `.claude/worktrees/cinder-w02`), LOOK1 with its two follow-ups (the pass page's end time, legal links that wrap); harbour's checks on that tree: npm test 18342, the Welsh proof, 391 browser tests of the changed pages, and the companyTaxReturn, fileMicroEntityAccounts, itsaAccount and bundle simulator suites. Then the browser suite, 3333 passed in two shards (anvil, bugle), and lint, Spotless and the Welsh proof (garnet).

**W3, the look wave** (from W2's gated tip)

The guide and site screenshots for the pages W1 and W2 change (`npm run video:walkthrough` for the Company Tax Return and accounts journeys), `visual-review` on those pages, and the review of the guide's screenshots of those journeys. A fail is fixed in this wave or boarded with its screenshots.

State: gated 99ed71462 on `claude/cinder-w03` (worktree `.claude/worktrees/cinder-w03`), which is `claude/cinder-set`: W3 e8c1cfdf0 (cyclone's w3-look and w3b-look: nine scripts re-recorded on the simulator, 135 frames, guide.html, the accessibility page's dates), 06c439aed (indigo's look1c, the ui-ux-pro-max review's fixes on LOOK1's pages), then 99ed71462 (cyclone's w3c-look, the five scripts look1c changed re-recorded and re-cut, by harbour's 0c1c97af4). Gates on 99ed71462 (harbour): npm test 18343, the videos, guide and legal browser tests 66, the Welsh and static-content checks, Prettier and the three ESLint gates; all 47 simulator suites passed on e4500884a, and W3 changes no file they reach.

## Gates

- **Each wave branch:** split across the cloud workers on its tip: `npm test` and the MCP tests, the browser suite, lint (Prettier, Spotless, both ESLint ratchets, ESLint on added files) with the Welsh proof, and the simulator suites the wave reaches (W1: companyTaxReturn, fileMicroEntityAccounts and the account activity page's suite; W2: companyTaxReturn, fileMicroEntityAccounts, itsaAccount, bundle; the small company form has no suite of its own).
- **Set branch:** the whole split gate once more, with all 47 simulator suites; `./mvnw clean verify` only if a wave touched `infra/`.

## The push

1. Read the ci slots, push `claude/cinder-set`, open one pull request listing the rows by wave, `/watch`.
2. **ci proofs** on the one ci set: cairn's CWS3 (a forced error in one function raises its stack's alarm, and the issue, Telegram text and lake row name the function with its count and request id) and CWS1 (each filter's alarm fires on a test event; an excluded event is in the complete record); PIPE1 (`verify-analytics-pipeline.yml` passes with `environment-name=ci`); the ITSA suites' `-ci` variants against HMRC's sandbox (`itsaAccount` for ISA7, and every IAX add-on suite: CIS deductions, income, reliefs and the rest), whose run records IAX7 and ISA8 cite; the Company Tax Return page's scope disclosure is closed by default and styled like the page's other disclosures; the review shows the due dates in the body and "Corporation Tax chargeable"; the accounts forms' going concern "No" points at the basis box; the account activity page with no activity shows its message and no table header; the security page's inline links sit on the line; the bundles page's day pass expiry shows the time zone in words.
3. `/auto-merge` with `--merge`; `main`'s deploy is the one prod deploy.
4. **www and root:** each repository's branch is its own pull request, merged by `/auto-merge` after its checks; each repository's own deploy is its prod deploy.
5. **prod proofs:** CTQ1 (CT34's next ETS run passes @ets-long-period); DEP4 (the probes pass on the node 26 images); WWW1 (alerts #150 and #148 read fixed); PIPE1 (`verify-analytics-pipeline.yml` passes with `environment-name=prod`); DSF2 (the outgoing set's destroy logs no ApiStack DELETE_FAILED); DEP3 (alert #207 reads fixed); CWS4 (`describe-log-groups` in each account); the same pages on prod; the guide's Company Tax Return frames show the going concern answer.

## After the deploy

Nothing: the frames are local recordings, and no row reviews prod after the change.

## When the set branch fails

Push W1's tip (W7's landing alone) if W2's fault is not found quickly; LOOK1 starts the next set.
