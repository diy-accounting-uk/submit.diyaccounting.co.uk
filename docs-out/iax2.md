<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# IAX2: CIS deductions

The CIS Deductions (MTD) 3.0 API end to end: four async Lambdas, their simulator routes, a page, a browser client, a fill from a DIYA-GL book, and a behaviour suite. Built to the design in `PLAN_ITSA_APPROVAL.md` ("The Income Tax add-ons", "The design"). Not listed on prod: the `itsa-cis` activity runs on local, test, simulator, proxy and ci.

## What a person does

1. The Income Tax dashboard has a new step 9, "CIS deductions", after "Year-end adjustments". Steps 9 to 12 became 10 to 13.
2. `hmrc/itsa/cisDeductions.html` loads a tax year by National Insurance number. It lists each contractor's months with the source of each line: the contractor's return, or the person.
3. The form adds a contractor's months: name, employer reference (HMRC's pattern `^\d{3}/[^ ].{0,9}$`) and one row per tax month (6th to 5th) with tax taken off, gross paid and materials.
4. The person's own lines have "Change your months" (PUT by submissionId) and "Delete your months" (DELETE).
5. The books import card (`kind: "itsa-cis"`) reads the sales lines of a DIYA-GL book that carry `diya-gl:cisDeduction`. It groups them by customer (the contractor) and tax month, and offers one button per contractor that fills the form. The employer reference is typed, because the book has none.
6. A write keeps a receipt of kind `itsa-cis-deductions` ("Income Tax CIS deductions").

## Files

| Part | Files |
|---|---|
| Lambdas | `app/functions/hmrc/hmrcItsaCisDeductions{Get,Post,Put,Delete}.js`, shared `app/services/itsaAddOnRequest.js` |
| Simulator | `app/http-simulator/routes/itsa-cis-deductions.js`, store functions in `store.js`; registered in `app/http-simulator/server.js` and `app/bin/server.js` |
| Browser | `web/public/hmrc/itsa/cisDeductions.{html,page.js}`, `web/public/lib/services/itsa-add-ons-service.js`, `web/public/lib/cis-from-book.js`, `itsa-cis` filler in `web/public/widgets/books-import.js` |
| Catalogue | activity `itsa-cis` (resident-pro, tokenCost 0, preview name, no prod) |
| Receipts | `web/public/lib/receipt-kind.js`, `app/lib/customerEmailTemplates.js` |
| Welsh | `i18n/cy.toml`: 40 entries in a new `itsa-cis.*` section, the receipt kind, three new dashboard entries and four renumbered; `web/public/lib/welsh-text.js`, `web/public/cy/hmrc/itsa/dashboard.html` |
| Infra | `HmrcItsaAddOnsStack` (`%s-app-HmrcItsaAddOnsStack`), `HmrcItsaAddOnsNames`, four async tables in `DataStack`/`DataNames`, routes through `ApiRoutesStack` |
| Tests | `app/unit-tests/functions/hmrcItsaCisDeductions.test.js` (15), the simulator route test (7), `web/unit-tests/cis-from-book.test.js` (3), `web/browser-tests/itsaCisDeductions.browser.test.js` (5), `HmrcItsaAddOnsStackTest` (3), `behaviour-tests/itsaCisDeductions.behaviour.test.js` |

## Design choices

- One request module serves the add-on Lambdas, so each CIS Lambda file is 40 to 80 lines. The later add-on rows (IAX3 to IAX5) reuse `addOnIngestHandler`, `addOnWorkerHandler` and `callAddOnApi`.
- The names class holds one `AsyncRoute` object per Lambda in place of fourteen string fields each, and the stack builds the four Lambdas in one loop. The later add-on rows add a route each.
- Only the three write Lambdas get `RECEIPTS_DYNAMODB_TABLE_NAME` and the receipts grant. The read has an allowlist line.
- The worker rethrows an HMRC 429, 503 or 504, so SQS retries it.

## A fault found by the simulator run

`hmrcHttpPost/Put/Delete` answer with a fetch `Response`. Spreading one into a plain object drops `ok` and `status`, which are getters, so every write read as failed with a 500. The unit tests mocked fetch with plain objects and passed. `callAddOnApi` now serialises the Response first, and a unit test answers with a real `Response` (it fails without the fix).

## Counts, each in its own commit

| Count | From | To |
|---|---|---|
| DataStack `Custom::AWS` | 160 | 168 |
| DataStack `Custom::EnsurePitr` | 70 | 74 |
| API routes across ApiStack and ApiRoutesStack | 240 | 245 |

## Left for the next row

- No Welsh copy of `cisDeductions.html` (the page is preview and off prod; the other ITSA pages have one). Adding it means a `WELSH_PAGES` entry, hreflang links, the sitemap and the lighthouse list.
- The behaviour suite is listed for the simulator lane only. It is not in `.github/behaviour-probe-suites.json` or `probe-test.yml`; the ci lane needs a deployed `HmrcItsaAddOnsStack` first.
- Delete has no confirmation step on the page.

## Also changed, outside the batch's own files

A new application stack has to reach every list of stacks, and the tests found three:

- `app/functions/infra/selfDestruct.js` and `SelfDestructStack.java` delete `HmrcItsaAddOnsStack` after `HmrcItsaPropertyStack`.
- `.github/workflows/deploy-stacks.yml` deploys it in a job beside `HmrcItsaPropertyStack`; the API and edge jobs, the results job and `deploy.yml`'s prod condition wait on it. `stack-drift.yml` checks it, `scripts/delete-deployment-stacks.sh` deletes it in phase 4, and `app/data/alarm-remedies.json` closes its health alarm with its set.
- `app/unit-tests/hmrcFunctionsCdkRegistration.test.js` reads an add-on handler's route from `HmrcItsaAddOnsNames` (`this.<field> = new AsyncRoute(root, "<handler>"`) and requires a stack to reference `names.<field>`.
- `README.md`'s script table, regenerated for the five new scripts.

## Gate runs

| Gate | Result |
|---|---|
| `npm run bundle` | pass |
| `npm test` | 897 files, 17273 tests pass, 6 skipped |
| `./mvnw spotless:check` | pass |
| `./mvnw clean verify` | 611 tests pass |
| `npx eslint` on the changed JS | 0 errors; 1 warning on an unchanged line of `app/lib/customerEmailTemplates.js` |
| `npx prettier --check` on the changed files | pass |
| `npm run test:itsaCisDeductionsBehaviour-simulator` | pass (56 s). One of four runs hung for 25 minutes at the simulator's HMRC authorize page, before the cookie step, and was killed; the rerun passed. The cause is not found. |
| `web/browser-tests/itsaCisDeductions.browser.test.js` | 5 pass |
