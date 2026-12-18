<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: licences, material and repositories

## Operator assertions (verbatim)

> Please put 4 tasks on the board: 1. A review of all files to ensure we are not using any copywrighted or disputed material or working outside a licenses and flagging to me or corrections as we need are applied. 2. A review of all licensing artefacts in the repo and corrections where the files as they stand don't match the top level licences. 3. A review of documents for staleness or historical context we don't need to use and suggest them for removal. 4. Start new repositories with consistent names for the all the diy repos including the cloud repos to create a set of repositories where the licences as declared match all the files and all versions of thoes files in the new repositories. (board but don't start) (operator, 2026-12-18)

## Status

Started 2026-12-18. LIC1 to LIC4 are on `NEXT.md`. None starts until the operator says which.

## What is there now

| Repository | Visibility | Files | Top-level licence |
|---|---|---|---|
| submit.diyaccounting.co.uk | public | 6,654 | PolyForm Internal Use 1.0.0 |
| spreadsheets.diyaccounting.co.uk | public | 3,510 | PolyForm Internal Use 1.0.0; diya-gl engine Apache-2.0; format text CC-BY-4.0 (`LICENSING.md`) |
| www.diyaccounting.co.uk | public | 104 | PolyForm Internal Use 1.0.0 |
| root.diyaccounting.co.uk | public | 66 | PolyForm Internal Use 1.0.0 |
| ledger.diyaccounting.co.uk | public | 35 | PolyForm Internal Use 1.0.0 |
| diy-accounting-archive | public | 10,196 | PolyForm Internal Use 1.0.0 |
| diya-submit-plugin | public | 6 | PolyForm Internal Use 1.0.0 |
| homebrew-diya-gl | public | 5 | Apache-2.0 |
| macports-ports | public | fork of MacPorts | MacPorts' own |
| private.diyaccounting.co.uk | private | — | none |
| submit-cloud-* (16), spreadsheets-cloud-* (16) | private | copies of submit and spreadsheets | as their source |

Submit's history: GPL-3.0 from 2025-07-13, AGPL-3.0 from 2026-01-05, PolyForm Internal Use from 2026-09-09. Copies taken in the first two periods keep those licences. Production dependencies include `ffmpeg-static` (GPL-3.0-or-later) and `jszip` (MIT or GPL-3.0-or-later).

## Tasks

| Task | What | Needs | Model | Output |
|---|---|---|---|---|
| LIC1 | Material and licence-use review of every file in every repository | machine-only, with operator flags | Opus | A report in the private repository; corrections by PR; flags for the operator |
| LIC2 | Licensing artefacts match the files | machine-only | Sonnet | Corrections by PR in each repository |
| LIC3 | Stale and historical documents | machine-only | Sonnet | A removal list for the operator; nothing removed without his word |
| LIC4 | New repositories with consistent names and clean history | machine-ask | Opus | New repositories; the operator approves names and each creation |

LIC4 follows LIC1, LIC2 and LIC3, so that the first commit of each new repository holds only files whose licence is right. It also follows the BNI1 decisions, so that code moved to a closed package never enters a new public history.

## Decisions for the operator (LIC4)

1. **The naming scheme.** Recommendation: `diya-<product>` for the products (`diya-submit`, `diya-spreadsheets`, `diya-www`, `diya-root`, `diya-ledger`, `diya-archive`, `diya-private`), and `diya-<product>-cloud-<codename>` for the workers. The domain stays in each repository's description and its deploy settings. The other choice keeps the domain names and renames only the cloud repositories. `diya-submit-plugin` and `homebrew-diya-gl` keep their names, because users and Homebrew reach them by name.
2. **History.** Recommendation: each new repository starts from one commit of the corrected tree; the old repository becomes private and archived, and keeps the history. The other choice rewrites history with `git filter-repo`, which keeps the commits but changes every hash.
3. **The cloud repositories.** Recommendation: re-create them from the new repositories by `/new-cloud-session`, not by copy.
4. **Cut-over.** The deploy workflows, OIDC trust policies (scoped to repository names), GitHub variables and secrets, branch rulesets, the CodeQL and Dependabot settings, the sync workflow to `diya-submit-plugin`, and every link to `github.com/diy-accounting-uk/<name>` move in one planned window per repository.
