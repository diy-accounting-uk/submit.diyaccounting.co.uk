<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: real screenshots on the marketing site

## Operator assertions (verbatim)

> Also board a task to review https://marketing.diyaccounting.co.uk/ and swap add or add actual screenshots from spreadsheets or incoprorate actual screenshots and add posts for specific features that we have screenshots for. As a result of the review, if there are screenshots that would be valuable as marketing resources but are not easy to obtain (complex test set up or human auth steps) and we don't have them elsewhere such as the user guides collect these in a growth plan which is help off the board. (operator, 2026-12-21)

> being the topic of an active wave set for a subtaintial number of tasks, these two plans are no longer "Plans held off the board": PLAN_GROWTH_YOUTUBE.md PLAN_GROWTH_MARKETING_SCREENSHOTS.md (operator, 2026-12-25)

## Status

Opened 2026-12-21. MKS1 is done: on `main` by PR #994 (c25cdb8140), live on marketing.diyaccounting.co.uk by `deploy-environment` run 50894047043 (2026-12-21). The plan is not held off the board since 2026-12-25 (operator): a task goes on `NEXT.md` when it is dispatched. Wave set `venture` (`WAVE_SET_VENTURE.md`, defined 2026-12-25) carries MKS2 to MKS6, and takes the chat app and Microsoft Excel pictures in one sitting with the operator. The Companies House register picture waits for CHL2.

MKS2, MKS3, MKS4 and MKS6 are live on marketing.diyaccounting.co.uk since 2026-12-26 (PR #1018). MKS5's post waits until the catalogue lists the practice on prod.

## Tasks

- [x] **MKS1. Review the marketing site's pictures and add real screenshots and feature posts.** Read https://marketing.diyaccounting.co.uk/ (built from `web/marketing/` by `scripts/build-marketing-site.mjs`, capability SITE-25) as a person who wants material to post. For each image, say whether it is a real screen. Swap or add real screenshots from the sources that exist: the spreadsheets packages and their pictures (`web/public/images/spreadsheets/`), the guide frames (`web/public/videos/<id>/`), the user guides, and the drafts in `../private.diyaccounting.co.uk/strategy/marketing/` (the three how-to slide sets of 2026-12-21). Add one post for each feature that has screenshots, in the site's post form. Run `visual-review` on the changed pages. Then write "Hard to get" below. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets (read), private (read).

## Hard to get

Screenshots that would be good marketing material, that no user guide or video already has, and that need a complex test set-up or a person's sign-in. One line each: the screen, why it is hard, and what would make it.

- **MKS2. The VAT return filled from a spreadsheet, and its receipt, on a phone.** Every guide recording is at desktop width, and the 390-pixel brand shot shows an empty form. A phone capture needs a signed-in session with an HMRC sandbox grant. Make it with a phone-width run of the `vat-from-excel-self-employed` recording.
- **MKS3. VAT obligations, liabilities and penalty points with current dates.** The sandbox answers with 2017 and 2018 periods (`view-obligations`, `view-liabilities`), and live figures need a VAT-registered business's HMRC sign-in. Make it with HMRC sandbox test data dated in the current year, or a customer's consent and a redacted capture.
- **MKS4. The Welsh VAT form and receipt, signed in.** No guide or video records the Welsh pages signed in, and the Welsh proof runs on prod with the Cognito toggle. Make it with a Welsh-language run of the walkthrough recording on the simulator.
- **A VAT return worked out in a chat app (Claude, Copilot): the nine boxes in the chat and the link to the form.** It needs a person's chat-app account with the Submit connector connected; `assistant-vat-handoff` shows only Submit's side. Make it in an operator sitting with the demo DIYA-GL book, cropped to the chat.
- **MKS5. The practice view: an agent's list of clients.** No guide or video shows `practice.html`, and it needs a practice account with linked clients. Make it with a seeded practice of three demo clients on the simulator.
- **A DIY Accounting workbook open in Microsoft Excel.** The recordings use Collabora Online, and Excel needs a licensed Microsoft 365 sign-in on a desktop. Make it in an operator sitting on a machine with Excel, with the sample figures of the how-to post. The operator said yes on 2026-12-26: a session opens a sample workbook in Excel on the operator's Mac and takes one picture.
- **A Submit filing on the Companies House public register (the company's filing history after the filing).** It needs a live filing through Submit. Make it from the operator's January revised accounts (CHL2), on the company's filing history page.
- **MKS6. An affiliate's earnings: the credit and the cash from referred customers.** It needs an approved affiliate (Stripe's identity check) and paid referrals. Make it with seeded referral and payout data on ci.
