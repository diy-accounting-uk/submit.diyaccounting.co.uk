<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# ISA4: the Income Tax account page

## What it reads

The form takes the NINO (carried), a date range (default 6 April of last tax year to today, at most
604 to 729 days, inside HMRC's 732) and a tax year for coding out (default last tax year). Reading
the account makes six GET calls to ISA2's routes in parallel:

| Section | Route | Query |
|---|---|---|
| Balance, charges | `/api/v1/hmrc/itsa/account/balance` | `nino`, `fromDate`, `toDate` |
| Payments | `/api/v1/hmrc/itsa/account/payments` | `nino`, `fromDate`, `toDate` |
| Penalties | `/api/v1/hmrc/itsa/account/penalties` | `nino` |
| Coding out, HMRC's figure | `/api/v1/hmrc/itsa/account/coding-out` | `nino`, `taxYear`, `source=hmrcHeld` |
| Coding out, your figure | `/api/v1/hmrc/itsa/account/coding-out` | `nino`, `taxYear`, `source=user` |
| Opt-out status | `/api/v1/hmrc/itsa/account/coding-out-status` | `nino`, `taxYear` |

A charge's "Show history" button calls `/api/v1/hmrc/itsa/account/charge-history?transactionId=<documentId>`.

## Errors

- Each failed read (balance, payments, penalties, status) puts HMRC's message (`responseBody.message`) in the error area, once per distinct message.
- A 404 or `MATCHING_RESOURCE_NOT_FOUND` shows "HMRC holds no account data for this period".
- A coding-out amounts read that fails is that table's empty state, because HMRC answers 404 for a source it does not hold (the sandbox never holds `hmrcHeld`).
- A pass refusal shows the pass panel; a 401 clears the stored grant.

## Developer pickers

- `testScenario` goes to every read except penalties. Its values are default, `NOT_FOUND` and `CLIENT_OR_AGENT_NOT_AUTHORISED`.
- `penaltiesTestScenario` goes to penalties only. HMRC's penalty scenarios are named differently and would be refused by the other reads.
- With `NOT_FOUND`, the status read also shows HMRC's `RULE_INCORRECT_GOV_TEST_SCENARIO`, because the status endpoint has no such scenario.

## Not done here

- Visual definition of done steps 2-4 (the `visual-review` skill, `npm run video:walkthrough`, the `ui-ux-pro-max` review) need the guide tooling and a running site. This session looked at the sections screenshot only: the empty history row was hidden as a result, and the large negative figures are HMRC's example data.
- The page has no axe case in `itsaAccessibility.browser.test.js`. It is in `scripts/axe-quickscan.mjs`.
