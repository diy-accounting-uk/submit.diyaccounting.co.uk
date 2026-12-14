<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# chp1

## Cause

Each page status call is one GetSubmissionStatus to Companies House's XML gateway (`app/services/companiesHouseSubmissionStatus.js`). `web/public/lib/companies-house-gateway-poll.js` polled up to 8 times at the gateway's PollInterval (about 2 s on the live gateway), and each Check again started 8 more. The prod pattern (16 calls in 49 s, then 1) is one run of 8 and one Check again of 8. `fileCompanyTaxReturn.page.js` had its own loop of 8 (`MAX_COMPANIES_HOUSE_POLLS`).

## Change

| File | Change |
|---|---|
| `web/public/lib/companies-house-gateway-poll.js` | `MAX_GATEWAY_POLLS` 8 -> 1; no progress line when no poll follows; pending note says "Companies House is checking submission {number}" and that the receipt comes by email |
| `web/public/companies-house/fileCompanyTaxReturn.page.js` | `MAX_COMPANIES_HOUSE_POLLS` 8 -> 1; the pending accounts outcome adds "We email you a copy of the receipt when Companies House accepts the accounts." |
| `web/public/companies-house/fileMicroEntityAccounts.page.js` | pending headline "Companies House is checking your filing." |
| `i18n/cy.toml`, `web/public/lib/welsh-text.js`, `web/public/cy/**` | Welsh for the three changed strings and the new one |
| `behaviour-tests/helpers/companiesHouseAskAgain.js` (new) | clicks the page's Check again (or Wait for Companies House) once while the filing is pending |
| accounts, filing and Company Tax Return behaviour steps | use the helper before waiting for acceptance, the revised-accounts acceptance and the wait after a reload |

The page asks once, after PollInterval, and Check again asks once more. The scheduled presenter poll (`companiesHouseSubmissionStatusPoll.js`, one poll per 10 minutes or more, office hours) settles the rest and sends the receipt email.

## Tests

- `web/browser-tests/companiesHouseStatusPolls.browser.test.js` (new): a fake minute on the accounts page gives 1 status call, Check again 1 more; fails with 8 polls (Received "Submission 000001 is waiting to be checked. Checking again...").
- `web/unit-tests/companies-house-gateway-poll.test.js`: one poll after PollInterval; no progress call; pending note wording.
- `companiesHouseNotYetIndexed.browser.test.js`, `fileConfirmationStatement.browser.test.js`: read one poll and the new note.

## Behaviour helper

`askCompaniesHouseAgainWhilePending` waits until the outcome or the button is visible (a poll on visibility: `or().first()` resolved to the hidden `#previewView`), then for `#loadingSpinner` to hide, then for the outcome or an enabled button (guardOnce disables the button while a send runs), and clicks once. The reload journey (`companyTaxReturn.behaviour.test.js:602`) reloads before the page's one poll is sent, so the click after the reload is the first poll and needs one more.

## Decisions for the coordinator

- The page keeps one poll after PollInterval and Check again. Zero automatic polls would leave every filing pending on the page, since the simulator and the live gateway answer the first poll PENDING; one poll still settles a filing Companies House has already decided.
- The "Checking again..." progress strings (`ch.accounts.checking`, `ch.gateway.not-yet-indexed`) and `pendingProgressText`/`pendingProgressSentence` are now reached only when `MAX_GATEWAY_POLLS` exceeds 1. They are left in place.
- A status code with no word (for example INTERNAL_FAILURE) showed as its own sentence only between polls; the page now shows the pending note for it.
- Check again still sends one GetSubmissionStatus per click, with no client rate limit.
