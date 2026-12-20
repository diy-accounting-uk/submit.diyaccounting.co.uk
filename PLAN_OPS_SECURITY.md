<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: security upkeep from the overview of 2026-12-17

## Operator assertions (verbatim)

> Nothing more new on the board, create plans to hold the tasks that aren't already in plans.

(operator, 2026-12-17, on the tasks that the tech-debt audit and the security overview propose)

## Status

Held off the board by the operator (2026-12-17): SEC12 to SEC16 live in this plan only (SEC14 and SEC16 done 2026-12-19). No task starts or goes on `NEXT.md` until the operator says so. The findings are in `../private.diyaccounting.co.uk/security/SECURITY_OVERVIEW_2026-12-17.md`, which is private, so each task names its finding there. SO-2's fix is TD43 in `PLAN_OPS_TECH_DEBT.md`, and SO-1's is DEP9 on `NEXT.md`.

No wave set carries SEC12, SEC13 or SEC15 (operator, 2026-12-20: the wave sets lemur, mako, narwhal and olive are dropped).

## Tasks

| Task | What | Severity | Finding | Owner |
|---|---|---|---|---|
| OSEC12 | The operator decides which repositories get the rule on `main` (open question 1) | low | SO-3 | Operator |
| SEC12 | The rules on `main` are the same decision in every repository | low | SO-3 | Claude Code |
| SEC13 | CodeQL reads submit's Java and its workflows | low | SO-4 | Claude Code |
| SEC14 | The secret scan's accepted matches are recorded, and one script's text is corrected | info | SO-8, SO-10 | Claude Code |
| SEC15 | A restore erases a customer's subscription rows again, or says that it did not | low | restore drill of 2026-12-17 | Claude Code |
| SEC16 | The exposure check labels and covers more kinds of token | info | SO-13 | Claude Code |

## Task briefs

- [x] **OSEC12. The operator's decision on the rules on `main`.** Answered 2026-12-19: "All four" (root, ledger, private, diya-submit-plugin). Answer open question 1 for each repository that finding SO-3 lists; write the answer into SEC12. **Owner**: Operator. **Size**: 0 files.
- [ ] **SEC12. The rules on `main`.** Finding SO-3 lists the repositories. Decided (OSEC12, 2026-12-19): root, ledger, private and diya-submit-plugin. Apply each decision with `gh api` on the repository's rulesets, with submit's `main` ruleset as the model, and with the required checks that the repository has. Proof: `gh api repos/diy-accounting-uk/<repo>/rulesets` shows the decided state, and a Markdown commit pushed to `main` by a session still lands. **Source**: the security overview of 2026-12-17. **Owner**: Claude Code. **Model**: Haiku. **Size**: 0 files.
- [ ] **SEC13. CodeQL reads submit's Java and its workflows.** `.github/workflows/codeql.yml` has the matrix `[javascript-typescript]` (line 67). Add `actions` and `java-kotlin`. CodeQL's `build-mode: none` reads Java with no Maven build; the other mode needs the repository's Java version and `./mvnw`. Read the job's length before it joins a required check. The `CodeQL` context is required on every pull request. Triage the first result: fix a real finding, or dismiss it with its reason. Proof: a dispatch of `codeql.yml` on the branch is green for the three languages, and each alert has a fix or a reason. **Source**: the security overview of 2026-12-17, SO-4. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files, and the fixes. **Repository**: submit.
- [x] **SEC14. The secret scan's accepted matches, and the SSO script's text.** (1) Add the fingerprints that the overview's SO-8 and the last section of `../private.diyaccounting.co.uk/security/SECRET_SCAN_2026-12-17.md` list to each repository's `.gitleaksignore`: 8 in submit, 1 in private. (2) `scripts/sso-check.sh` (lines 7, 8, 17 and 173: "asks the operator first", "ask the operator first", "ask the operator before") says to ask the operator before an SSO profile is used; `.claude/skills/aws-access/SKILL.md` holds the operator's decision of 2026-12-06 that a session uses them without asking. Correct the script's text, then run the generator of `REPORT_CAPABILITIES.md`, because line 7 and line 8 are in it. Proof: the next secret scan lists none of the 9, and `grep -n -i -E 'asks? the operator' scripts/sso-check.sh` finds nothing. **Source**: the security overview of 2026-12-17. **Owner**: Claude Code. **Model**: Haiku. **Size**: ~4 files. **Repository**: submit, private. **Wave set**: kestrel W1 scan.
- [ ] **SEC15. The second erasure after a restore covers subscriptions.** `scripts/delete-user-data.js` (`lakeMissing`, line 357) finds a customer's subscription rows through the `<env>-env-analytics` lake. In an account with no such lake it skips the table, and `restore-drill.yml` still prints `erased-again (1)` for `ci-restore-subscriptions` (run 49961404652). Do: (1) the drill's summary prints "not searched" for a table that the script skips, and the run does not count it as erased; (2) with `--restored-table`, find the rows without the lake: a filtered scan of the restored copy by its customer key is allowed, because the copy is not the live customer table. Proof: unit tests for both cases, with a subject that has a subscription row in the restored copy, and a drill run whose summary is true for each table. TD46 of `PLAN_OPS_TECH_DEBT.md` changes the same `restore-drill.yml` (lines 425 and 440): one agent does both. **Source**: ERA1's drill, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit.
- [x] **SEC16. The exposure check labels and covers more kinds of token.** The four changes, in `scripts/exposure-check.mjs` and `scripts/content-scan.mjs`, are in `../private.diyaccounting.co.uk/security/EXPOSURE_CHECK_2026-12-17.md`, "Proposed task". Proof: unit tests in `exposureMatcher.test.js` and `contentScan.test.js` for the first three, and a run with `--no-values --limit 3` that finishes. **Source**: the exposure check of 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: submit. **Wave set**: kestrel W1 exposure. Done 2026-12-19: on main by PR #973; `exposure-check.mjs --no-values --limit 3` finished with 0 live value hits.

## Open questions for the operator

1. **Which repositories in SO-3 get the rule on `main`?** Recommendation: the two that hold a site's infrastructure (root and ledger). Leave the two where a session or a sync workflow pushes straight to `main` (private and diya-submit-plugin).
