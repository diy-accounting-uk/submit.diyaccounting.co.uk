<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_PRODUCT_INVESTMENTS_AND_CAPITAL_LOSSES

Status: held off the board by the operator (2026-12-15). Planning only; no task is on `NEXT.md`. The customer's reply goes out separately with what Submit files today.

## Operator assertions (verbatim)

> we need a whole story where he can file through submit otherwise we are just setting up for this problem later. (operator, 2026-12-15)

> Create a plan form supporting Investments through spreadsheets, diya-gl and submit for ch and hmrc and hold this plan off the board. Meanwhile give me some steps for an email that I can give daniel that will allow him to proceed. (operator, 2026-12-15)

> We'll send a reply today that allows him to file, the investment work should be independant (this question is informing the backlog, not creating a support change) (operator, 2026-12-15)

## The case

A customer's company (support@, 2026-12-11 and 2026-12-14; reply draft `../private.diyaccounting.co.uk/support/DRAFT_SHARES_SOLD_AT_A_LOSS_BOND_COMMERCE_2026-12-15.md`) uses the Company package for the year to 28 February 2026. It bought shares in other companies, holds some at the year end and sold some in the year at a loss. The shares were recorded as a bank payment with code LDR (long-term debtor), as the reply of 2026-12-11 said.

## What fails today

1. The Company workbook has no account for a loss on investments. The Journals table (`Financialaccounts.xlsx` L5:M47) reaches the goodwill row (85) but not the loss on disposal row (86).
2. `CorporationTax` adds back only goodwill (I7), depreciation (I8) and entertaining (I9). A loss on disposal (`TrialBalance` row 86) reduces the taxable profit. That is wrong for shares (a capital loss), and wrong for a tangible asset, whose tax treatment comes through capital allowances (the balancing charge, row 18).
3. Submit's tax computation (`app/services/ctComputationsIxbrl.js` lines 44 to 51) has add-back lines for non-trading loan relationship credits, depreciation, amortisation, entertaining and donations only. A loss on sale can reach HMRC only as amortisation.
4. Submit records no capital loss arising or carried forward.
5. Small company accounts (`web/public/companies-house/fileSmallCompanyAccounts.html`) have notes for tangible and intangible fixed assets only, with no fixed asset investments line or note. Micro-entity accounts carry investments in the one `core:FixedAssets` figure. `PubBalSht` F6 maps to `frs102:TangibleFixedAssets`.

## The story when this plan is done

1. Shares bought: a bank payment with the investments code. They show as fixed asset investments.
2. Shares sold: a bank receipt with that code for the proceeds, and one journal line for the loss (or gain) on sale to its own account.
3. The workbook adds the loss on sale back in `CorporationTax`, and records the capital loss arising and carried forward.
4. Submit: micro-entity or small company accounts carry the investments; the Company Tax Return computation adds the loss back as `ct-comp:AdjustmentsLossOrProfitOnSale` and records `ct-comp:CapitalLossesArising` and `ct-comp:CapitalLossBroughtForwardCarriedForward`; dropping the package fills both.
5. A gain on shares: the workbook and diya-gl work out the gain, set the capital losses brought forward against it, and Submit files boxes 210, 215 and 220 with the computation's chargeable gains lines; `app/services/ct600Scope.js` drops chargeable gains from what Submit does not file.

## Tasks

| Task | Repository | What | Proof |
|---|---|---|---|
| CTA1 | spreadsheets, diya-gl | Company workbook: a journal account for a loss or gain on sale of investments (row 86 or a new row), an investments bank code or the LDR route moved to fixed asset investments, the `CorporationTax` add-back of row 86, the capital loss arising and carried forward lines. diya-gl reads them. | A fixture with shares bought, part sold at a loss, a tangible asset sold at a loss: the CT600 sheet's taxable profit excludes both losses; the Excel sweep is clean; a diya-gl release. |
| CTA2 | submit | The Company Tax Return form and computation: the loss or profit on sale add-back, capital losses arising and carried forward; the package import fills them from CTA1's cells. | Unit tests on `ctComputationsIxbrl.js`; the iXBRL validates against ct-comp 2025; a simulator filing of the fixture. |
| CTA3 | submit | Small company accounts: fixed asset investments on the balance sheet and its note; the workbook's F6 split into tangible and investments. | Companies House test filing of the fixture as small company accounts; the review judge. |
| CTA4 | spreadsheets, diya-gl, submit | Chargeable gains on investments: the gain per disposal, losses brought forward set against it, CT600 boxes 210, 215 and 220, the computation's `ct-comp:ChargeableGains*` lines, and the scope list updated. | A fixture with a gain and a loss brought forward; a simulator filing; the iXBRL validates. |

CTA2 follows CTA1 (the package import reads the new cells). CTA3 is independent of CTA2. CTA4 follows CTA1 and CTA2. The labels CTA1 to CTA4 are reserved for this plan; none is on the board until the operator pulls it. The DIYA-GL book (a Resident Pro customer's book in Submit) needs the same accounts and codes as the workbook: CTA1 covers diya-gl, which serves both.
