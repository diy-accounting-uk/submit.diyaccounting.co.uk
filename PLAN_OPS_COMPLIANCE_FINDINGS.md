<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: the compliance report's findings of 17 December 2026

## Operator assertions (verbatim)

> for the possible HMRC rer-submission, I want you to have all the fresh security and accessibility reports, the whole thing. We should still have package.json commands for this (operator, 2026-12-17)

> board tasks for all 5 findings table row, do these 3 now : |ESLint: 2 errors" ```axe: "region" on 19 Income Tax pages``` "ZAP: CSP base-uri missing", and yes for the other 2 record as an acceoted risk. (operator, 2026-12-18)

> also include a report on the current status of the fraud prevention headers (operator, 2026-12-18)

## Status

Started 2026-12-18. CMP1 to CMP6 are merged (PR #969 `1ec3df60`, PR #971), and both runs read PASS on prod on 2026-12-18. CMP4F and CMP5F are the open tasks, held for the operator's word. The reports are for the reply to HMRC on Initiate payment (OPAY2). The fraud prevention header status report is `../private.diyaccounting.co.uk/hmrc/vat/FPH_STATUS_2026-12-18.md`.

## The runs

`npm run compliance:prod-report-md` (local) and `compliance.yml` against prod (run 50174846645) both answered FAIL on 2026-12-17. Their reports are in `../private.diyaccounting.co.uk/hmrc/questionnaires/2026-12-initiate-payment/compliance-2026-12-17/`.

## Tasks

CMP1 to CMP6 (the fixes of the ESLint, axe and ZAP base-uri findings, the two accepted risks in `.zap-rules.tsv` and `.retireignore.json`, and the published reports) are merged. The open tasks are the two below.

## Held off the board

The proper fixes behind the two accepted risks wait for the operator's word:

- CMP4F: put an `integrity` hash on the `page-chrome.js` script tag of every page at build time (196 pages), changed with each edit of the file.
- CMP5F: build the Swagger UI bundle with DOMPurify 3.5.1 or later, or take a Swagger UI release that requires it.
