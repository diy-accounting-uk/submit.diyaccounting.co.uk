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

Scope (operator, 2026-12-06, asked as one question): "Own set, with W7": cinder carries W7's walkthrough frames and two fixes plus LOOK1's nine fixes and its look wave, for one ci set and one prod deploy; IAX7 and ISA8 run beside.

## Status

defined 2026-12-06

## The goal

Do all the work that can be done locally, in as many waves as it needs, then pay for one ci deployment (destroyed after its proofs) and one prod deployment (the outgoing set destroyed). Local waves on the cloud workers cost nothing more; a second push does.

## The set

| Repository | Rows | Count |
|---|---|---|
| submit | W7's landing (cairn's look wave, built on cyclone's `claude/cyclone-w7-look`), LOOK1 | 2 |

**Beside** (no pull request; notes in `../private.diyaccounting.co.uk/hmrc/itsa/`): IAX7, ISA8. Their evidence is the ITSA `-ci` suites that passed against HMRC's sandbox on ci-set1 on 2026-12-06.

No row was left out: the three ready rows not in cairn are all in, two of them beside.

## Waves

The wave branches live in this checkout as `claude/cinder-w01` and on; the set branch is `claude/cinder-set`. On the cloud workers, the integrator is harbour.

**W1** (from `origin/main`)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| w7-land | W7: cyclone's commits a46fa6642 to c31ade397, merged without `docs-out/` | Sonnet | `videos/*.json` (the four Company Tax Return scene scripts), the walkthrough images and `web/public/videos/publish.json`, the account activity page's empty state and the accounts forms' commitment buttons with their browser tests |

State: pending

**W2** (from W1's gated tip; LOOK1 follows W7, which changes the accounts forms it also changes)

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| look-fixes | LOOK1 | Sonnet | the accounts forms' going concern text (both forms and their Welsh copies), `web/public/companies-house/fileCompanyTaxReturn.html` (the `ct600Scope` disclosure and the review's due dates and labels), the Income Tax account page's penalty points text, `web/public/security.html`, the bundles page's day pass expiry, the shared stylesheet for the disclosure summary and the inline links, and their browser tests |

State: pending

**W3, the look wave** (from W2's gated tip)

The guide and site screenshots for the pages W1 and W2 change (`npm run video:walkthrough` for the Company Tax Return and accounts journeys), `visual-review` on those pages, and the review of the guide's screenshots of those journeys. A fail is fixed in this wave or boarded with its screenshots.

State: pending

## Gates

- **Each wave branch:** split across the cloud workers on its tip: `npm test` and the MCP tests, the browser suite, lint (Prettier, Spotless, both ESLint ratchets, ESLint on added files) with the Welsh proof, and the simulator suites the wave reaches (W1: companyTaxReturn, fileMicroEntityAccounts and the account activity page's suite; W2: companyTaxReturn, fileMicroEntityAccounts, fileSmallCompanyAccounts, itsaAccount, bundle).
- **Set branch:** the whole split gate once more, with all 47 simulator suites; `./mvnw clean verify` only if a wave touched `infra/`.

## The push

1. Read the ci slots, push `claude/cinder-set`, open one pull request listing the rows by wave, `/watch`.
2. **ci proofs** on the one ci set: the Company Tax Return page's scope disclosure is closed by default and styled like the page's other disclosures; the review shows the due dates in the body and "Corporation Tax chargeable"; the accounts forms' going concern "No" points at the basis box; the account activity page with no activity shows its message and no table header; the security page's inline links sit on the line; the bundles page's day pass expiry shows the time zone in words.
3. `/auto-merge` with `--merge`; `main`'s deploy is the one prod deploy.
4. **prod proofs:** the same pages on prod; the guide's Company Tax Return frames show the going concern answer.

## After the deploy

Nothing: the frames are local recordings, and no row reviews prod after the change.

## When the set branch fails

Push W1's tip (W7's landing alone) if W2's fault is not found quickly; LOOK1 starts the next set.
