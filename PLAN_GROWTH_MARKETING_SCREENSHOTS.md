<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: real screenshots on the marketing site

## Operator assertions (verbatim)

> Also board a task to review https://marketing.diyaccounting.co.uk/ and swap add or add actual screenshots from spreadsheets or incoprorate actual screenshots and add posts for specific features that we have screenshots for. As a result of the review, if there are screenshots that would be valuable as marketing resources but are not easy to obtain (complex test set up or human auth steps) and we don't have them elsewhere such as the user guides collect these in a growth plan which is help off the board. (operator, 2026-12-21)

## Status

Opened 2026-12-21. MKS1 is on `NEXT.md` (operator, 2026-12-21). The section "Hard to get" is held off the board: MKS1 fills it, and its tasks return to `NEXT.md` only on the operator's word.

## Tasks

- [ ] **MKS1. Review the marketing site's pictures and add real screenshots and feature posts.** Read https://marketing.diyaccounting.co.uk/ (built from `web/marketing/` by `scripts/build-marketing-site.mjs`, capability SITE-25) as a person who wants material to post. For each image, say whether it is a real screen. Swap or add real screenshots from the sources that exist: the spreadsheets packages and their pictures (`web/public/images/spreadsheets/`), the guide frames (`web/public/videos/<id>/`), the user guides, and the drafts in `../private.diyaccounting.co.uk/strategy/marketing/` (the three how-to slide sets of 2026-12-21). Add one post for each feature that has screenshots, in the site's post form. Run `visual-review` on the changed pages. Then write "Hard to get" below. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets (read), private (read).

## Hard to get (held off the board)

Screenshots that would be good marketing material, that no user guide or video already has, and that need a complex test set-up or a person's sign-in. One line each: the screen, why it is hard, and what would make it. MKS1 writes this list.
