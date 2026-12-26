<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: HMRC Corporation Tax filing, approval and prod launch

HMRC Corporation Tax filing in Submit: the CT600 and its computations through HMRC's Transaction Engine,
the proofs on HMRC's test services (TPVS, then ETS), the approval steps with HMRC, and the prod launch
that follows them, including the joint accounts and CT600 filing on prod (CT38 for the operator, UH7
for the public). Companies House
filing and the Companies House forms' unhide on prod (UH4) are live; their plan is `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_COMPANIES_HOUSE_APPROVAL.md`.

Status (2026-11-27): the CT600 and the joint filing are open to the public on prod (UH7, wave set cobalt, PR #877). HMRC accepted DIY Accounting Limited's Company Tax Return for the period to 31 March 2026 on 2026-11-25 through Submit on prod (record `../private.diyaccounting.co.uk/hmrc/ct/own-filing-2026-03-31/README.md`); HMRC accepted its amended return on 2026-11-28. Companies House accepted the accounts the same night (submission 000001; record `../private.diyaccounting.co.uk/companies-house/own-filing-2026-03-31/README.md`). The open work is the recognition track (OCT7, CT25, CT26; CT34 to CT37 landed, CT36's screenshots in private 5572f48, CT37's release record in private `hmrc/ct/RELEASE_RECORD_2026-12-14.md`); OCT7, CT25 and CT26 are held off the board (operator, 2026-12-15), and this plan keeps the briefs. The CT600 (2027) changes are built against the final RIM V1.995 once HMRC publishes it, from `../private.diyaccounting.co.uk/hmrc/ct/forms-2027-draft/COMPARISON_CT600_2027.md`; until then the product builds against V1.994 and no row waits on V1.995 (operator, 2026-11-28). OCT7, CT25 and CT26 are held off the board (operator, 2026-12-15); their board text is in "Held off the board" at the end, and they return to `NEXT.md` on the operator's word.

## User assertions

> Please pull these tasks out of the board (if present) and out of PLAN_COMPANIES_HOUSE.md and into a new PLAN_COMPANIES_HOUSE_APPROVAL.md: B34c (Accounts on prod: stack values, own filing, catalogue), CS-11b (Confirmation statement customer launch on prod) ... O34c, CS-A4, OCH1 ... O34g (operator, 2026-10-04)
## Board

OCT7, CT25 and CT26 are the open tasks, held off the board (operator, 2026-12-15; said again 2026-12-26). CT34 to CT37 are on `main`; their evidence is `ETS_RECORD.md` (CT34), `SPEC_AND_OBLIGATIONS_RECORD.md` (CT35), `evidence/CT36-scope/` (CT36) and `RELEASE_RECORD_2026-12-14.md` (CT37), all under `../private.diyaccounting.co.uk/hmrc/ct/`.

| Id | What | Files | Model | Blocked by |
|---|---|---|---|---|
| OCT7 | The operator confirms to SDST that the product is ready and asks for the pack; every sentence has its evidence | 0 | none (the operator's send) | — |
| CT25 | Run every scenario in the pack on the test service it names; one checklist row per scenario (C69) | ~3 | Sonnet | SDST's pack, which follows OCT7 |
| CT26 | Send SDST the scenario XML and the listing answers (C70); SDST's recognition and listing follow (C71) | 0 | Opus (email draft) | CT25 |

### The approval path

`../private.diyaccounting.co.uk/hmrc/ct/CT600_APPROVAL_CHECKLIST.md` gives each check a basis (Required, Recommended, Optional, Our practice) and its primary source. The legal root is HMRC's Corporation Tax electronic communications direction (§5, https://www.gov.uk/government/publications/directions-under-regulations-3-and-10-of-the-income-and-corporation-taxes-electronic-communications-regulations-2003-si-2003282/income-and-corporation-taxes-electronic-communications-direction): a compulsory return goes through "commercial products that have been successfully tested by HMRC".

SDST answered the request for the new applicant's pack on 2026-11-23. Recognition is optional. An application waits until three conditions hold, and SDST sends the pack when the operator confirms that the product is ready:

SDST's three conditions: (1) the specifications and the customers' obligations researched and met; (2) extensive use of HMRC's test services, ETS included, and our own thorough testing; (3) the commercial product matured and ready for release. SDST sends the pack when the operator confirms that the product is ready.

The reply to SDST, the evidence for each of its sentences and the review of both are in `../private.diyaccounting.co.uk/hmrc/ct/DRAFT_SDST_CT_RECOGNITION_READINESS_2026-11-23.md`. The release commit is the commit of `main` on which CT34, CT35 and CT36 are merged and no row that changes the Corporation Tax code is open.

No recognition claim is made before C71 (C88, Developer Hub terms of use). The Required checks still open, in order:

| Order | Checks | What | Row |
|---|---|---|---|
| 1 | — | The evidence for the three conditions | CT34, CT35, CT36, CT37 |
| 2 | C68 | The readiness confirmation and the request for the pack | OCT7 |
| 3 | C69 | Pass the pack's scenarios on the test service each names | CT25 |
| 4 | C70 | Send SDST the scenario XML | CT26 |
| 5 | C71 | SDST's recognition and the supplier listing | CT26 (SDST) |

RIM V1.994 is live and C1 to C8 are done. The other Required checks pass or are fixed on `main`.

Our-practice checks not worth keeping: C84 (a pack statement that the CT channel carries no fraud prevention headers). The Developer Hub terms of use scope fraud prevention data to the MTD VAT and Income Tax APIs; answer from them if the pack asks.

### Dependency graph

```
OCT7 (operator sends Email 2) ──► SDST's pack ──► CT25 ──► CT26 ──► HMRC's CT recognition and listing (C71)
```

## Held off the board

The operator, 2026-12-15: "please take PLAN_PRODUCT_HMRC_CT_APPROVAL.md tasks off the board." Each task keeps its board text.

- [ ] **OCT7. Confirm to SDST that the product is ready, and ask for the pack.** Email 2 is ready to send: `../private.diyaccounting.co.uk/hmrc/ct/DRAFT_SDST_CT_RECOGNITION_READINESS_2026-11-23.md` (private 04de21c, 2026-12-14), each condition with its evidence and no "NO EVIDENCE YET" note. Left: the operator sends it once from antony@diyaccounting.co.uk to SDSTeam@hmrc.gov.uk as a reply to SDST's message of 2026-11-23 09:17Z, subject "Re: New XML developer registration: Corporation Tax (CT600) online filing - DIY Accounting Limited". SDST's pack then unblocks CT25. **Source**: `PLAN_PRODUCT_HMRC_CT_APPROVAL.md` OCT7; SDST, 2026-11-23; operator, 2026-11-30 (boarded). **Owner**: Operator (send). **Model**: operator. **Size**: 0 files. **Repository**: private. **Wave set**: fennel beside.
- [ ] **CT25. Pass the recognition scenarios.** Each scenario in SDST's pack goes to the test service it names (`scripts/hmrc-tpvs-ct600.js`; `--ets` files to the External Test Service) and passes. The XML and the response of each go to `../private.diyaccounting.co.uk/hmrc/ct/recognition/`, and `../private.diyaccounting.co.uk/hmrc/ct/CT600_APPROVAL_CHECKLIST.md` gains one row per scenario. A scenario that needs a page or box Submit refuses becomes its own build row on `NEXT.md`. Checklist C69. Each scenario files with `node scripts/hmrc-tpvs-ct600.js --scenario <file>`. The operator approved these test filings on 2026-11-23: the session runs each scenario on the test service it names when the preconditions hold. Unblocks CT26. **Blocked on**: SDST's pack, which follows OCT7. **Source**: `PLAN_PRODUCT_HMRC_CT_APPROVAL.md` CT25; operator, 2026-11-30 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit, private. **Wave set**: fennel beside.
- [ ] **CT26. Send SDST the recognition scenario XML.** The operator replies to SDST with the XML of each scenario CT25 passed, and the supplier-list answers: "Produce and submit CT600" Yes, "Submit iXBRL documents" Yes, "Suitable for self-filers" Yes. SDST aims to decide within 2 weeks; the listing is the recognition (C71). Claude drafts with the `email-draft` skill. The same email asks SDST one question from the long period design: both returns of a period of account over 12 months tick box 85A and carry the full-period accounts (CTM93190 example 2); is that what HMRC expects. Checklist C70, C71. Unblocks SDST's recognition and listing (C71). **Blocked on**: CT25. **Source**: `PLAN_PRODUCT_HMRC_CT_APPROVAL.md` CT26; Basic guide for XML software developers, "Software recognition"; operator, 2026-11-30 (boarded). **Owner**: Claude Code (draft), Operator (send). **Model**: Opus. **Size**: 0 files. **Repository**: private. **Wave set**: fennel beside.

## Landed designs

The designs of the CT600 through the Transaction Engine, the CT600 without a book (CT2), CT600A (CT8a), agent filing (CT9a), a long period as two returns (CT33) and the preview-features gate for the joint filing (CT38) are on `main`; `git log` holds them. CT26's box 85A question comes from CT33: both returns of a period of account over 12 months tick box 85A and carry the full-period accounts (CTM93190 example 2). TPVS accepted the short period and both long period scenarios on 2026-11-12 (`../private.diyaccounting.co.uk/hmrc/ct/tpvs-2026-11-12-periods/`).

The ETS user ID, its password and the test UTR stay in the `ci` environment secrets (`HMRC_CT_ETS_SENDER_ID`, `HMRC_CT_ETS_PASSWORD`, `HMRC_CT_ETS_UTR`); no task writes them to a file, a log or a transcript.
