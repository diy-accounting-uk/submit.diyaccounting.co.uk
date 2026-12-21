<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: HMRC payments approval

## Operator assertions (verbatim)

> Pull OPAY1 and PAY7 out into a plan which is held off the board for PLAN_PRODUCT_HMRC_PAYMENTS_APPROVAL.md:

> Please board tasks to track replying to the 2 customer emails (same customer) and the vat payment API approval request

## Status

Held off the board by the operator (2026-12-16): OPAY1 and PAY7 live in this plan only, and neither returns to `NEXT.md` until the operator says so. OPAY2, the reply to HMRC with both questionnaires v2.0.0, the compliance report and the ZAP scan of 18 December, was sent on 2026-12-21 (`../private.diyaccounting.co.uk/hmrc/correspondence/EMAIL_INITIATE_PAYMENT_MYK468_2026-12-17.md`); OPAY1 now waits on HMRC's review. HMRC answered the Initiate payment request (CMQAA-531, requested 2026-11-28, HMRC reference 2026-MYK468) on 2026-12-17: it asks for two questionnaires and for sandbox tests with fraud prevention headers from the last 30 days. OPAY1 waits for OPAY2 and then for HMRC's review. PAY7, the VAT payments launch on prod, follows OPAY1. The design and the earlier steps are in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md`.

## Tasks

| Task | What | Blocked on |
|---|---|---|
| OPAY2 | Reply to HMRC's email of 2026-12-17: sent 2026-12-21 | Done |
| OPAY1 | HMRC adds Initiate payment to Submit's production application (step 3) | HMRC's review of the reply sent 2026-12-21 |
| PAY7 | The VAT payments launch on prod | OPAY1 |

## Held off the board

The board text of each task when it left `NEXT.md` (2026-12-16):

- [ ] **OPAY1. HMRC adds Initiate payment to Submit's production application (step 3).** Requested 2026-11-28: the production application of DIY Accounting Submit (CMQAA-531) at https://developer.service.hmrc.gov.uk/developer/applications shows "Request change" for Initiate payment 1.0, so HMRC reviews it. It is in place when the application's API list shows Initiate payment 1.0 with 1 subscription. A session reads that list in the operator's Chrome (read only), and searches the mail mirror for HMRC's answer (corpus-loom `search`, source `mail-antony`, since 2026-11-28). HMRC acknowledged the request on 2026-11-28 (support reference 2026-MYK468; a reply within 2 working days, longer for MTD queries, and they ask for no chasers); it answered on 2026-12-17 (OPAY2). On 2026-12-16 the operator checked the application: Initiate payment is not on its API list yet. Unblocks PAY7. **Blocked on**: OPAY2, then HMRC's review of the request. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md` OPAY1; operator, 2026-11-30 (boarded). **Owner**: Claude Code (the read). **Model**: Haiku. **Size**: 0 files. **Repository**: none.

- [ ] **PAY7. The VAT payments launch on prod.** PAY1 to PAY6 are on prod (PR #895), held from listing; PAY6's ci proof passed. Brief: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md` section PAY7: the payment journey record in `web/public/privacy.html`; "Pay your VAT through HMRC" in `AVAILABILITY` (`scripts/build-mtd-calendar.mjs`) and `npm run build:mtd-calendar`; the guide journey and screenshots for paying from the liabilities page; FAQs; `vat-payment` lists `prod` (with `app/unit-tests/services/prodSurface.test.js`); `prepare_vat_payment` joins `PROD_HOSTED_TOOL_NAMES` and `PROD_HOSTED_INSTRUCTIONS` in `mcp/lib/hosted-tools.js`, with every test that holds prod's tool set (`git grep -l 'hostedToolNames("prod")'`), the golden prompts and the developer site page; the "pay it" step in both copies of the `file-a-uk-vat-return` plugin skill. Gates: `npm test`; `npm ci` and `npm test` in `mcp/`; the Welsh proof; `visual-review` on the panel. Then the proof on prod (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md` "Proof on prod"). The operator approved the launch on prod on 2026-12-07: the session runs it when OPAY1 is done. **Blocked on**: OPAY1 (HMRC's production subscription). **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_VAT_PAYMENTS.md` PAY7; operator, 2026-11-30 (boarded). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~10 files. **Repository**: submit.
