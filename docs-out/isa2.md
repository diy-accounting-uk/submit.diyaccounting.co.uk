<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# isa2

## Handlers

Each is an ingest and SQS worker pair copied from `hmrcItsaTaxLiabilityAdjustmentsGet.js`, with
`HMRC_API_VERSION = "4.0"` and HMRC's 403, 404 and 400 passed back through the `hmrcApi.js`
responders.

| File | Route (GET) | HMRC path under `/accounts/self-assessment/{nino}` | Query it takes |
| --- | --- | --- | --- |
| `hmrcItsaAccountBalanceGet.js` | `/api/v1/hmrc/itsa/account/balance` | `/balance-and-transactions` | fromDate, toDate, docNumber, the six flags |
| `hmrcItsaAccountPaymentsGet.js` | `/api/v1/hmrc/itsa/account/payments` | `/payments-and-allocations` | fromDate, toDate, paymentLot, paymentLotItem |
| `hmrcItsaAccountChargeHistoryGet.js` | `/api/v1/hmrc/itsa/account/charge-history` | `/charges/transactionId/{id}` or `/charges/chargeReference/{ref}` | transactionId or chargeReference |
| `hmrcItsaCodingOutAmountsGet.js` | `/api/v1/hmrc/itsa/account/coding-out` | `/{taxYear}/collection/tax-code` | taxYear, source |
| `hmrcItsaCodingOutStatusGet.js` | `/api/v1/hmrc/itsa/account/coding-out-status` | `/{taxYear}/collection/tax-code/coding-out/status` | taxYear |
| `hmrcItsaPenaltiesGet.js` | `/api/v1/hmrc/itsa/account/penalties` | `/penalties` | none |

`app/lib/hmrcItsaAccountValidation.js` holds the shared checks: the date pair (both or neither,
real dates, at most 732 days, toDate not before fromDate), the balance flags (true or false) and the
coding-out sources (latest, hmrcHeld, user, as the simulator scenarios).

Async request table names: `HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME`,
`..._ACCOUNT_PAYMENTS_GET_...`, `..._ACCOUNT_CHARGE_HISTORY_GET_...`, `..._CODING_OUT_AMOUNTS_GET_...`,
`..._CODING_OUT_STATUS_GET_...`, `HMRC_ITSA_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME`. Set in
`.env.test`, `.env.proxy`, `.env.simulator`, `app/bin/dynamodb.js` and `mockHelpers.js` so the
Express routes run locally. `.env.ci`, `.env.prod` and the tables themselves are ISA3's.

## Activity

`self-employed-account` appended to `submit.catalogue.toml`: Resident Pro (and the bundles that
include it: resident-tax-agent, resident-pro-comp), tokenCost 0, metered, `read:self-assessment`,
display never, no prod. `nameCy` carries the Welsh name in the catalogue, as every activity's
Welsh name is read (`catalog-service.js` line 220); `i18n/cy.toml` holds no activity names, so it
is unchanged. No `paths` yet: `hmrc/itsa/account.html` is ISA4's page, and `catalog-paths.test.js`
fails on a listed page that does not exist. ISA4 adds the path with the page.

## The failing gate

`app/unit-tests/hmrcFunctionsCdkRegistration.test.js` fails: each handler in `app/functions/hmrc/`
must be referenced by a stack through `sharedNames().<handler>IngestLambdaFunctionName`. ISA3
builds that stack. Its `EXEMPT_HANDLERS` list is for handlers invoked other than by an API route,
which these are not, so exempting them would break that list's rule. The ways through:

- A. Land ISA2 together with ISA3 (W3), which makes the test pass.
- B. Exempt the six in `EXEMPT_HANDLERS` until ISA3, against the list's stated rule.
