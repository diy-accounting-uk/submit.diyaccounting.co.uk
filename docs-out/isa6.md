<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# ISA6: the ways-to-pay panel for Self Assessment

## Routes

| Route | Handler | Activity |
|---|---|---|
| `POST /api/v1/hmrc/itsa/payment` | `app/functions/hmrc/hmrcItsaPaymentStartPost.js` | `itsa-payment` |
| `GET /api/v1/hmrc/itsa/payment/{clientJourneyId}` | `app/functions/hmrc/hmrcItsaPaymentStatusGet.js` | `itsa-payment` |

- The start takes `utr` (10 digits, spaces allowed), `amountInPence` and `backPath` (`hmrc/itsa/account.html`, with or without `cy/`). It calls PAY1's `startPayment` with `taxRegime: "SelfAssessment"`.
- The status handler is `paymentStatusHandler` in `hmrcVatPaymentStatusGet.js`, which now serves both regimes. Each regime passes its activity, its regime, its event name and its noun.
- Both are `ApiLambda`s in `HmrcItsaAccountsStack`, built and granted as HmrcStack builds the VAT pair. They use a JWT authorizer, PAY2's table (`vatPaymentJourneysTableName`), and the application client secrets.

## Journey records

- `putVatPaymentJourney` now stores `taxRegime` and `reference`, replacing `vrn`. The VAT start writes `taxRegime: "Vat"`.
- `getVatPaymentJourney(userSub, id, taxRegime)` answers null for a journey of another regime. A record with no `taxRegime` (written before this change) reads as `Vat`.
- Nothing read `vrn` from the table (the lake, the deletion script and the salt rotation name only the table).

## Widget

`web/public/widgets/vat-ways-to-pay.js` takes either regime through a `REGIMES` table. For each regime the table gives:
- the activity and the route;
- the session key the back page reads;
- the start body (`vrn` or `utr`);
- the bank details and the payment reference;
- the Direct Debit section and the help links.

Further changes:
- `readBackPayment(container, { taxRegime })` now needs the regime. All three VAT callers pass `Vat`.
- `isVatPaymentListed()` became `isPaymentListed(activityId)`. `submitVat.page.js` is updated.
- The class names stay `vat-ways-to-pay*`, because the behaviour tests select on them.

The Self Assessment facts are in `web/public/lib/self-assessment-payment-links.js`, read from GOV.UK on 2026-12-01:
- Account name `HMRC Cumbernauld`, sort code `08 32 10`, account number `12001039`. This is the first of the two accounts on the bank details page; the second is HMRC Shipley, 12001020.
- The reference is the UTR followed by `K`.
- Allow 5 working days for a first Direct Debit.
- The pages used: the overview, bank details, Direct Debit, pay weekly or monthly, and through your tax code.

## Account page

- A UTR field (optional, carried as `utr`).
- After the balance renders, there is one panel for `overdueAmount` (due `earliestPaymentDateOverdue`) and one for `payableAmount` (due `payableDueDate`), each only when the amount is above 0.
- With an amount owed and no UTR, a hint asks for the UTR.
- On load, the page reads back the last Self Assessment payment.
- HMRC's sandbox example balance has negative amounts, so the default scenario shows no panel.

## Decisions for the coordinator

- No ownership check of the UTR. PAY2's code chose none for the VRN ("GOV.UK takes a VAT payment for any VRN without a sign-in"), and HMRC links no NINO to a UTR in any read Submit makes. The plan's "balance read proves the NINO" would prove nothing about the UTR, so the panel shows the UTR for the customer to confirm.
- `itsa-payment` uses `self-employed-account`'s bundles (`resident-pro`, and the tax agent and comp bundles through their aggregates).
- The Lambdas also get the operator emails grant, as the stack's read Lambdas have it. HmrcStack's VAT pair does not.

## Not done

- `web/public/mtd-calendar.html` and `privacy.html`: unchanged. The feature stays off prod; UH3 names the payment there.
- Visual definition of done steps 2–4.
