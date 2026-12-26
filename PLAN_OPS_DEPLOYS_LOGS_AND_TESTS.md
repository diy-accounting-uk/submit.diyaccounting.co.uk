<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: deploys, logs and tests

## Operator assertions (verbatim)

> Put these UKF49 + UKF64 + UKF19 UKF55 + UKF63 on the board. Pull these out of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new plans groups by functional area and move them to UKF19: "3. Product extensions" "4. Income Tax and practices (not on prod yet)". drop UKF69. Then origanise the remainder of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new named plans in here (~/projects/diy-accounting-limited/submit.diyaccounting.co.uk) (operator, 2026-12-26)

## Status

What no customer sees: the logs that prod keeps, the deploy, and the tests. Opened 2026-12-26 with 9 tasks from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md`, most valuable to a customer first. Wave set `xeric` (`WAVE_SET_XERIC.md`, defined 2026-12-26) names the tasks that it takes. A task goes on `NEXT.md` when it is dispatched. The text of each task is the note as its wave set wrote it: read the code again before a task starts. A file under `target/venture/` is on the operator's Mac.

## Tasks

### Logs

- [ ] **UKF26. The CloudTrail audit logs on prod are never deleted.** Nothing deletes the CloudTrail audit logs on prod; the privacy page says so. Keep them for three months (operator, 2026-12-26).
- [ ] **UKF16. The edge access log keeps the path of a sealed book link.** The edge access log keeps the path of a sealed book link, which ends after 15 minutes (`CloudFrontAccessLogs.java:81`).

### Deploys and the build

- [ ] **UKF17. The order of `deploy-mcp` and `deploy-api`.** `deploy-mcp` runs before `deploy-api`, so for a few minutes of a deploy that changes both, a tool can ask the old API.
- [ ] **UKF6. `validate workflow syntax` runs a script that it downloads.** `validate workflow syntax` runs a script that it downloads from `raw.githubusercontent.com`, and an error page there fails the deploy run. Keep the tool's version in the repository's own cache, and check its hash.
- [ ] **UKF23. The cloud environment's JDK with a version and a checksum.** The cloud environment's setup script gets the JDK from api.adoptium.net with no checksum. The address was offline on 2026-12-24 and answers again since 2026-12-25. Name one version with its checksum, and paste the script into the environment again. `maple` is dead; `onyx`, `nimbus` and `pebble` are asleep.
- [ ] **UKF68. Browser shards in CI.** With the two longest files split, the three shards take about 21 minutes each, because the total is 242 minutes of tests on 12 workers. A fourth shard gives about 15 minutes.

### Tests

- [ ] **UKF5. A `diya-gl/5` book as a journey of `diyaGlBehaviour`.** The ci proof was a script of one use: open by `#book=`, save from the browser's copy, open from the list, "File this VAT return", the dialog, the VAT form.
- [ ] **UKF56. HMRC's sandbox refuses the scenario that the UK property annual journey sends.** On 2026-12-26 11:33Z the sandbox answered `GET .../uk-property/annual` with `Gov-Test-Scenario: NOT_FOUND` with 400 `RULE_INCORRECT_GOV_TEST_SCENARIO`; it took it the day before. HMRC's list for this call (Property Business 6.0, "Retrieve a UK Property Business Annual Submission") has no `NOT_FOUND`: no scenario at all means that no data is found, and `UK_PROPERTY` gives a filled one. `behaviour-tests/itsaUkPropertyAnnualSubmission.behaviour.test.js` (line 311) sends `NOT_FOUND`, so the suite can fail on ci: send no scenario there. The simulator (`app/http-simulator/scenarios/itsa-uk-property-annual.js`) already answers no scenario with not found, but it takes `NOT_FOUND`, which HMRC's list does not have; take it out, for this call and for the foreign property one. The page itself is right: a person sends no scenario. The video is corrected (ca626d67c). **Source**: the recording of `itsa-uk-property-year`, run 51938490008. **Model**: Sonnet.
- [ ] **UKF76. `.env.proxy` has no `SUBSCRIPTIONS_DYNAMODB_TABLE_NAME`.** Found by kestrel. `.env.simulator` has it (`test-subscriptions-table`). On the proxy, Stripe's webhook then answers 500 and a bundle that is bought is never granted. One line corrects it.
