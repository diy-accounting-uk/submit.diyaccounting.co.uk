<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: the Companies House lists of software

## Operator assertions (verbatim)

> Please take these off the board and add to a new PLAN_OPS_DEPS.md: DEP9, RTM1. And PLAN_OPS_DEPS.md is held off the board. Ditto CHL1 and PLAN_PRODUCT_CH_LISTING.md, PORT2 and ../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_MACPORT.md.

(operator, 2026-12-17)

## Status

Held off the board by the operator (2026-12-17): CHL1 lives in this plan only, and does not return to `NEXT.md` until the operator says so. It waits for a live accounts filing in January 2027. CHL2, the operator's own revised accounts for a month that no customer fills, stays on `NEXT.md`. The count so far: November 2026, one; December 2026, four (accepted 2026-12-13 and three on 2026-12-23).

## Tasks

| Task | What | Blocked on |
|---|---|---|
| CHL1 | Three consecutive months of live filings, then the request to be listed | A live accounts filing in January 2027 (a customer's, or CHL2's revision) |

## Held off the board

The board text of each task when it left `NEXT.md` (2026-12-17):

- [ ] **CHL1. Three consecutive months of live Companies House filings, then ask to be listed as accounts software.** The Companies House XML team considers a supplier for its list of accounts software (https://www.gov.uk/software-company-accounts) only after live filings in at least three consecutive months on the supplier's own presenter ID and credit account, with the credit account active and up to date (their answer of 2026-11-13, `../private.diyaccounting.co.uk/companies-house/correspondence/EMAIL_ACCOUNTS_SOFTWARE_FINDER.md`). The first live filing on Submit's presenter ID went in on 2026-11-25 (DIY Accounting Limited's micro-entity accounts, submission 000001), so the count runs from November 2026. Each month, a session counts that month's live accounts filings on the presenter (the presenter's items in `prod-env-companies-house-accounts-async-requests` by key, or the `companies-house-accounts-submitted` activity events in the lake) and writes the count into this row; a month with none restarts the count. When November, December and January (or any three months in a row) each hold a live filing and the credit account is in good standing, the session drafts the listing request with the `email-draft` skill, citing the months and their counts, and the operator sends it. The request asks for both Companies House finders, https://www.gov.uk/software-company-accounts and https://www.gov.uk/software-company-changes (confirmation statements, registered office and email changes), and gives a tagged website address, `https://submit.diyaccounting.co.uk/?utm_source=gov.uk&utm_medium=listing&utm_campaign=ch-software` (operator, 2026-11-28). Send it before the last day of a month: Companies House publishes through a monthly GDS cycle (`../private.diyaccounting.co.uk/strategy/REPORT_SOFTWARE_LISTINGS_2026-11-28.md`). The count: November 2026, one (000001, the operator's); December 2026, four (customers' micro-entity accounts, accepted on 2026-12-13 and three on 2026-12-23). **Blocked on**: a live accounts filing in January 2027 (a customer's, or CHL2's revision). **Source**: operator, 2026-11-13; 2026-11-25. **Owner**: Claude Code (the count, the draft), Operator (the send). **Model**: Haiku. **Size**: 0 files. **Repository**: private.
