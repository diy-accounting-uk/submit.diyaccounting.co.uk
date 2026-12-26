<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: real screenshots on the marketing site

## Operator assertions (verbatim)

> Also board a task to review https://marketing.diyaccounting.co.uk/ and swap add or add actual screenshots from spreadsheets or incoprorate actual screenshots and add posts for specific features that we have screenshots for. As a result of the review, if there are screenshots that would be valuable as marketing resources but are not easy to obtain (complex test set up or human auth steps) and we don't have them elsewhere such as the user guides collect these in a growth plan which is help off the board. (operator, 2026-12-21)

> being the topic of an active wave set for a subtaintial number of tasks, these two plans are no longer "Plans held off the board": PLAN_GROWTH_YOUTUBE.md PLAN_GROWTH_MARKETING_SCREENSHOTS.md (operator, 2026-12-25)

## Status

Opened 2026-12-21. MKS1 is done: on `main` by PR #994 (c25cdb8140), live on marketing.diyaccounting.co.uk by `deploy-environment` run 50894047043 (2026-12-21). The plan is not held off the board since 2026-12-25 (operator): a task goes on `NEXT.md` when it is dispatched. Wave set `venture` (`WAVE_SET_VENTURE.md`, defined 2026-12-25) carries MKS2 to MKS6. The Microsoft Excel picture is on `claude/venture-recordings`; the chat app pictures come with AFJ3. The Companies House register picture waits for CHL2.

MKS2, MKS3, MKS4 and MKS6 are live on marketing.diyaccounting.co.uk since 2026-12-26 (PR #1018). MKS5's post waits until the catalogue lists the practice on prod.

## Tasks

- [x] **MKS1. Review the marketing site's pictures and add real screenshots and feature posts.** Read https://marketing.diyaccounting.co.uk/ (built from `web/marketing/` by `scripts/build-marketing-site.mjs`, capability SITE-25) as a person who wants material to post. For each image, say whether it is a real screen. Swap or add real screenshots from the sources that exist: the spreadsheets packages and their pictures (`web/public/images/spreadsheets/`), the guide frames (`web/public/videos/<id>/`), the user guides, and the drafts in `../private.diyaccounting.co.uk/strategy/marketing/` (the three how-to slide sets of 2026-12-21). Add one post for each feature that has screenshots, in the site's post form. Run `visual-review` on the changed pages. Then write "Hard to get" below. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets (read), private (read).

## Hard to get

Screenshots that would be good marketing material, that no user guide or video already has, and that need a complex test set-up or a person's sign-in. One line each: the screen, why it is hard, and what would make it.

- **A VAT return worked out in a chat app (Claude, Copilot): the nine boxes in the chat and the link to the form.** It needs a person's chat-app account with the Submit connector connected; `assistant-vat-handoff` shows only Submit's side. Make it in an operator sitting with the demo DIYA-GL book, cropped to the chat.
- **MKS5. The practice view: an agent's list of clients.** No guide or video shows `practice.html`, and it needs a practice account with linked clients. Make it with a seeded practice of three demo clients on the simulator.
- **A Submit filing on the Companies House public register (the company's filing history after the filing).** It needs a live filing through Submit. Make it from the operator's January revised accounts (CHL2), on the company's filing history page.
