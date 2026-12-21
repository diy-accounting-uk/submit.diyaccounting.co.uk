<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: from the assistant's chat to a filed return

## Operator assertions (verbatim)

> Please drop the POST_REDDIT_CLAUDEAI_CONNECTOR.md task, the journey is not smooth enough to post. Add a task to the board to work on the mcp path for submission for vat (and itsa if we expose it) so the after the chat, the user is taken to a diya-gl.co.uk page showing the VAT quater and a submission button which deep links into diy accounting authing and adding bundles along the way and still remembering the deep linked set of diya-gl accounts. Please condsider a low friction journey and possible points of user confusion while keeping compliant with the no manual keying directive. Follow that new jouney path with boarded tasks for a video (1 each) of this for both claude.ai and chatgpt.com and include this video and user guide steps with screenshots from the videos. (operator, 2026-12-21)

## Status

Opened 2026-12-21. Held off the board (operator, 2026-12-21): AFJ1 to AFJ5 wait for the operator's start. The r/ClaudeAI post (OBA1 in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_GROWTH_BORROWED_AUDIENCES.md`) is dropped until this journey is smooth.

## The journey today

1. In the chat, `prepare_vat_return` (`mcp/lib/handoff-tools.js:95`) derives the boxes again from the DIYA-GL book in the chat. It answers a link to Submit's VAT form with the figures in `#books=` (`route: "mcp-link"`).
2. On the form, `applyVatHandoff` (`web/public/lib/vat-fill.js:134`) fills the nine read-only boxes and the period. The receipt's "Figures from" line reads "From your DIYA-GL book <file>, by your assistant's form link" (`web/public/lib/vat-return-record.js:141`).
3. The link carries no book id and no book (`handoff-tools.js:104-112`). So the receipt names the book's file but does not link the book (NMK16 links it for the diya-gl.co.uk route, NMK6).
4. A person who is not signed in, has no bundle, or has not granted HMRC access leaves the form for each of those steps. Whether the figures survive each step was not proven for this route.
5. The hosted tool list (`HOSTED_TOOL_NAMES`, `mcp/lib/hosted-tools.js:33`) also names `submit_vat_return`, `derive_itsa_quarterly_update`, `derive_itsa_annual_submission`, `submit_itsa_quarterly_update` and `submit_itsa_annual_submission`. The connector answers 60 tools on prod. AFJ1 reads which of these prod lists and calls.

## The journey to build

1. In the chat, the person asks for the VAT return. The assistant shows the nine boxes and one link.
2. The link opens diya-gl.co.uk with the DIYA-GL book open on the quarter (the `?summary=vat&from=&to=` view of NMK3, or a filing view beside it): the nine boxes, read-only, the lines behind them, and one button, "File with DIY Accounting Submit".
3. The button opens Submit with the hand-off of route 2 (figures, book id, product, and the book when it fits under the 32,768-character cap; NMK6).
4. Submit carries the hand-off through sign-in, the bundle (a day pass or a subscription) and HMRC's access grant, and comes back to the VAT form with the boxes filled (DGU18's sign-in carry is the start).
5. The person checks the boxes, ticks the declaration and files. The receipt links the book (NMK16), and diya-gl.co.uk opens the same book by its id from any browser (NMK19).

The no manual keying rule holds at every step: the figures come only from the book; no step offers a box to type; a change is made in the records (in the chat or on diya-gl.co.uk), and the link or the page is made again.

## Points of confusion to design out

- **Where the book is.** A book the person saved to the account has an id. A book made from records attached to the chat is not saved. The link must carry that book, or the page must say how to keep it.
- **Two sites.** The person moves from diya-gl.co.uk to Submit. Each page says in one line what happens next and why.
- **The period.** The quarter in the chat may not be an open obligation at HMRC. Submit reads the obligations; a mismatch is shown before the declaration, never after.
- **Lost state.** Sign-in (Cognito), the bundle checkout (Stripe) and HMRC's grant each redirect. The hand-off survives each, and a second tab does not lose it.
- **A wrong figure.** The boxes cannot be typed. The page names where to change it and how to get a new link.
- **Sample books.** A sample DIYA-GL book (`sampleMarked`) never reaches HMRC's live service.
- **The VAT number.** The book's VAT registration number and the number HMRC authorised can differ. Submit says so before filing.
- **The assistant's own browser.** The Claude and ChatGPT apps open links in an in-app browser with no Submit session. The journey works there, or tells the person to open it in their own browser.
- **Two copies of the book.** The browser copy and the account copy can differ (NMK19). The page says which copy it shows.

## Tasks

- [ ] **AFJ1. Design the assistant filing journey.** Answer every point above with the screen, the words and the code path, for VAT and for Income Tax (the hosted connector's ITSA tools decide whether ITSA joins AFJ2 or a later task). Decide the place of the hosted `submit_vat_return` and `submit_itsa_*` tools beside the link. Name the shared changes with NMK10 (held), DGU17, DGU18 and NMK19. Write the design into this plan, with AFJ2's file list. **Owner**: Claude Code. **Model**: Opus. **Size**: this plan. **Repository**: submit, spreadsheets (read).
- [ ] **AFJ2. Build the journey.** The MCP link to diya-gl.co.uk, the filing view and its button, the hand-off with the book, the carry through sign-in, bundle and HMRC grant, and the receipt's book link, as AFJ1 lists. Tests at each tier, and a simulator behaviour test of the whole path. **Blocked on**: AFJ1. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets.
- [ ] **AFJ3. A video of the journey in claude.ai.** One recording from a Claude chat with the DIY Accounting connector to a filed VAT return and its receipt, on prod's own HMRC test path or a sample the journey allows. It needs the operator's sign-in to claude.ai. Upload it, add it to `mcp.html` and the guide. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ4. A video of the journey in chatgpt.com.** The same journey from a ChatGPT chat with the DIY Accounting app. It needs the operator's sign-in to chatgpt.com. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ5. The user guide steps, with screenshots from the two videos.** A guide section for each assistant: the numbered steps, each with a frame from AFJ3's or AFJ4's recording (`npm run video:walkthrough`), and the video embedded. **Blocked on**: AFJ3; AFJ4. **Owner**: Claude Code. **Model**: Sonnet. **Repository**: submit.
