<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: assistant journeys

Two journeys of a person who starts in a chat assistant (Claude, ChatGPT). Part A takes the person from the chat to a filed return. Part B lets two tools of the hosted connector at `https://submit.diyaccounting.co.uk/mcp` answer a caller who has no Submit account: `company_filing_deadlines` and a new `mtd_start_date`. Every other tool keeps its sign-in.

## Operator assertions (verbatim)

> Please merge these two plans PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md + PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md into 1 called PLAN_GROWTH_ASSISTANT_JOURNEYS.md (operator, 2026-12-22)

> and then archive PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md + PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md (operator, 2026-12-22)

On the filing journey (Part A):

> Please drop the POST_REDDIT_CLAUDEAI_CONNECTOR.md task, the journey is not smooth enough to post. Add a task to the board to work on the mcp path for submission for vat (and itsa if we expose it) so the after the chat, the user is taken to a diya-gl.co.uk page showing the VAT quater and a submission button which deep links into diy accounting authing and adding bundles along the way and still remembering the deep linked set of diya-gl accounts. Please condsider a low friction journey and possible points of user confusion while keeping compliant with the no manual keying directive. Follow that new jouney path with boarded tasks for a video (1 each) of this for both claude.ai and chatgpt.com and include this video and user guide steps with screenshots from the videos. (operator, 2026-12-21)

On the tools with no sign-in (Part B):

> take tasks from these plans off the board: PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md, PLAN_GROWTH_BORROWED_AUDIENCES.md (operator, 2026-12-15)

The operator's choices on Part B's three decisions are in its section 10.

## Status

Wave set `thistle` (`WAVE_SET_THISTLE.md`, 2026-12-23) carries every open task of this plan but AFJ6, which waits for Income Tax filing to be listed on prod, and starts on the operator's word. AFJ3, AFJ4, AFJ5 and AMT7 come after its deploy. Part B's design is accepted (operator, 2026-12-15), with the recommended choice in each of its three decisions. Part A's design is written ("The design (AFJ1)", 2026-12-24) and holds no copy of a book (operator, 2026-12-24).

Made on 2026-12-22 from two plans, which are in `../private.diyaccounting.co.uk/engineering/submit/archive/`: `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md` and `PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md`. The task labels are unchanged. The cited lines were checked against submit `main` on 2026-12-22, after wave set `raven`.

The r/ClaudeAI post (OBA1 in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_GROWTH_BORROWED_AUDIENCES.md`) is dropped until Part A's journey is smooth.

## Tasks

| Task | What | Follows | Model | Size |
|---|---|---|---|---|
| AFJ1 | Design the assistant filing journey | — | Opus | this plan |
| AFJ2 | Build the journey for VAT | AFJ1 | Opus | spreadsheets 6 files, submit 15, with 16 test files |
| AFJ3 | A video of the journey in claude.ai | AFJ2 on prod; the operator present | Sonnet | — |
| AFJ4 | A video of the journey in chatgpt.com | AFJ2 on prod; the operator present | Sonnet | — |
| AFJ5 | The user guide steps, with screenshots from the two videos | AFJ3, AFJ4 | Sonnet | — |
| AFJ6 | The assistant's Income Tax link, as "Income Tax" in the design | NMK11 on prod; Income Tax filing listed on prod | Opus | ~12 files |
| AMT1 | The deadlines lookup as a service module | — | Sonnet | ~6 |
| AMT2 | A sub-budget of 40 lookups for anonymous MCP calls | — | Sonnet | ~2 |
| AMT4 | The `mtd_start_date` tool | — | Opus | ~6 |
| AMT5 | A web ACL rate rule for anonymous tool calls | — | Sonnet | ~2 |
| AMT6 | Anonymous tool calls are counted and shown | — | Sonnet | ~7 |
| AMT3 | The two tools answer with no sign-in | AMT1, AMT4 | Opus | ~5 |
| AMT7 | The listings name the two tools | AMT3 on prod | Sonnet | ~3 |

The two parts do not wait on each other. AFJ2 and AMT1, AMT3 and AMT4 all change `mcp/lib/`, so the second to start lands on the first. AMT1 lands before AMT3, so the anonymous path never uses the shared-address route.

Two tasks of other plans follow Part B: POP5 of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_GROWTH_POPPY.md` (archived 2026-12-21, POP5 held there) (the connector in `poppy.json`'s `apis`, after AMT1 to AMT6) and KBA14 of `../private.diyaccounting.co.uk/strategy/PLAN_GROWTH_KNOWLEDGE_BASE.md` (`find_help` with no sign-in, a third name in `ANONYMOUS_TOOL_NAMES`).

### Briefs, the filing journey (Part A)

- [x] **AFJ1. Design the assistant filing journey.** Answer every point above with the screen, the words and the code path, for VAT and for Income Tax (the hosted connector's ITSA tools decide whether ITSA joins AFJ2 or a later task). Decide the place of the hosted `submit_vat_return` and `submit_itsa_*` tools beside the link. Name the shared changes with NMK10 (held), DGU17, DGU18 and NMK19. Write the design into this plan, with AFJ2's file list. **Owner**: Claude Code. **Model**: Opus. **Size**: this plan. **Repository**: submit, spreadsheets (read).
- [ ] **AFJ2. Build the journey.** The MCP link to diya-gl.co.uk, the filing view and its button, the hand-off with the book, the carry through sign-in, bundle and HMRC grant, and the receipt's book link, as "AFJ2's file list" gives them: a DIYA-GL half and a Submit half. Tests at each tier, and a simulator behaviour test of the whole path. **Blocked on**: nothing; wave set `thistle` W4 carries it. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets.
- [ ] **AFJ3. A video of the journey in claude.ai.** One recording from a Claude chat with the DIY Accounting connector to a filed VAT return and its receipt, on prod's own HMRC test path or a sample the journey allows. It needs the operator's sign-in to claude.ai. Upload it, add it to `mcp.html` and the guide. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ4. A video of the journey in chatgpt.com.** The same journey from a ChatGPT chat with the DIY Accounting app. It needs the operator's sign-in to chatgpt.com. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ5. The user guide steps, with screenshots from the two videos.** A guide section for each assistant: the numbered steps, each with a frame from AFJ3's or AFJ4's recording (`npm run video:walkthrough`), and the video embedded. **Blocked on**: AFJ3; AFJ4. **Owner**: Claude Code. **Model**: Sonnet. **Repository**: submit.

- [ ] **AFJ6. The assistant's Income Tax link.** The VAT journey for the quarterly update and the annual submission, with the words and the code path of "Income Tax" in the design. **Blocked on**: NMK11 on prod, and Income Tax filing listed on prod (`PLAN_PRODUCT_ITSA_APPROVAL.md`). **Owner**: Claude Code. **Model**: Opus. **Size**: ~12 files. **Repository**: submit, spreadsheets.

### Briefs, the tools with no sign-in (Part B)

A section number in these briefs is a section of Part B.

- [ ] **AMT1. The deadlines lookup as a service module that the public route and the MCP tool both call.** Section 3.2 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: move the lookup and the answer mapping out of `app/functions/companies-house/companiesHousePublicDeadlinesGet.js` into `app/services/`; the route and `company_filing_deadlines` in `mcp/lib/submit-tools.js` call it; the service charges `PUBLIC_LOOKUP_CALLS.deadlines` and caches a found answer in the container for 600 s; `McpStack.java` grants the MCP Lambda read on the Companies House key secret and the lookup-limit table; the signed-in tool stops calling the public route. Lands before AMT3. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT1; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: submit.
- [ ] **AMT2. Anonymous MCP calls may use 40 of the public 100 Companies House lookups.** Section 4 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: a sub-budget in `app/services/companiesHouseLookupLimit.js`; a unit test spends 40 anonymous calls, sees the 41st refused with "Companies House lookups are busy. Try again in a few minutes.", and a public page lookup still answers. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT2; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.
- [ ] **AMT3. `company_filing_deadlines` and `mtd_start_date` answer with no sign-in.** Sections 2 and 6 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: `ANONYMOUS_TOOL_NAMES`, the `securitySchemes` entry and its `_meta` mirror, the `tools/call` gate and the server instructions, in `mcp/lib/hosted-tools.js`, `mcp/lib/server.js` and `app/functions/mcp/mcpHttp.js`. BNI1b of `PLAN_OPS_PLAN_BATTERIES_NOT_INCLUDED_LICENCE_REVIEW.md` moves `mcpHttp.js`'s fraud-header import to `app/lib/fraudPrevention.js`: the second to start lands on the first. Blocked on AMT1 and AMT4. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT3; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Opus. **Size**: ~5 files. **Repository**: submit.
- [ ] **AMT4. The `mtd_start_date` tool from sourced MTD thresholds.** Section 3.1 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: tax-source files for combined income and the exemptions under `.claude/skills/tax-sources/sources/`, the generated rules module, and the tool in `mcp/lib/`. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT4; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Opus. **Size**: ~6 files. **Repository**: submit.
- [ ] **AMT5. A web ACL rate rule for anonymous MCP tool calls.** Section 4 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: `McpAnonymousToolCallRateLimitRule` in `EdgeStack.java`, with its scope and limit asserted beside the other MCP rules in `EdgeStackTest.java` (`perIpRateRuleLeavesOutMcpPathsAndAnAuthorizationKeyedRuleCoversThem`, line 957). ci has no web ACL (`EdgeStack.java` line 351), so the proof is `./mvnw clean verify` and the prod deploy. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT5; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~2 files. **Repository**: submit.
- [ ] **AMT6. Anonymous tool calls are counted and shown.** Section 5 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: the log line and the EMF metric in `app/functions/mcp/mcpHttp.js`; `source` `mcp-anonymous` in `app/lib/requestSource.js` (`requestSourceOf` answers `submit` for `/mcp` today; `callSourceOf` feeds `app/lib/integrationCalls.js` line 103); the counter item in `app/data/dynamoDbMcpSessionRepository.js`; the lake view under `infra/main/resources/analytics/views/`, registered in `BusinessViews.java` beside `v_mcp_sessions_by_client` (line 426); the session view's filter; a dashboard panel in `app/functions/analytics/operatorSnapshotPublish.js`, which TD51 split into `app/lib/operatorSnapshot/` (on prod since prod-817a02e). The new view raises the named-query counts: 85 to 86 in `SubmitEnvironmentCdkResourceTest.java` (line 422) and `AnalyticsStackTest.java` (line 149), and `VIEW_COUNT` 84 to 85 in `BusinessViewsTest.java` (line 36). Run the view on ci as `SELECT * FROM (<view sql>) LIMIT 0` in workgroup `ci-env-analytics`, database `ci_env_analytics`. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT6; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~7 files. **Repository**: submit.
- [ ] **AMT7. The listings name the two tools that need no sign-in.** Sections 7 and 8 of `PLAN_GROWTH_ASSISTANT_JOURNEYS.md`: after AMT3 is on prod, the listing text and keywords in `mcp/server.json` and the listing sources, `mtd_start_date` on ChatGPT too; a sweep of the listings a week later. If OpenAI's review refuses `mtd_start_date` under rule 1.1 a, remove it from the ChatGPT tool list only. Blocked on AMT3 on prod. **Source**: `PLAN_GROWTH_ASSISTANT_JOURNEYS.md` AMT7; operator, 2026-12-15 (DSC11's choices). **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.

## Part A. From the chat to a filed return

### The journey today

1. In the chat, `prepare_vat_return` (`mcp/lib/handoff-tools.js:95`) derives the boxes again from the DIYA-GL book in the chat. It answers a link to Submit's VAT form with the figures in `#books=` (`route: "mcp-link"`).
2. On the form, `applyVatHandoff` (`web/public/lib/vat-fill.js:134`) fills the nine read-only boxes and the period. The receipt's "Figures from" line reads "From your DIYA-GL book <file>, by your assistant's form link" (`web/public/lib/vat-return-record.js:148`).
3. The link carries no book id and no book (`handoff-tools.js:104-112`). So the receipt names the book's file but does not link the book (NMK16 links it for the diya-gl.co.uk route, NMK6).
4. A person who is not signed in, has no bundle, or has not granted HMRC access leaves the form for each of those steps. Whether the figures survive each step was not proven for this route.
5. The hosted tool list (`HOSTED_TOOL_NAMES`, `mcp/lib/hosted-tools.js:34`) also names `submit_vat_return`, `derive_itsa_quarterly_update`, `derive_itsa_annual_submission`, `submit_itsa_quarterly_update` and `submit_itsa_annual_submission`. The connector answers 60 tools on prod. AFJ1 reads which of these prod lists and calls.

### The design (AFJ1)

Written by anvil on 2026-12-24 and revised the same day. Read on submit `9f5081774` and spreadsheets `ee64e19`. A name marked **new** does not exist on them. `public/` is `web/diya-gl.co.uk/public/` in spreadsheets.

Submit holds no copy of a book for this journey (operator, 2026-12-24). A saved book opens by the sealed link that `open_book_link` makes now. A book of the chat travels inside the link.

#### Decisions

| Point | Decision | Reason |
|---|---|---|
| Landing | diya-gl.co.uk, a filing view of one VAT period | The person sees the figures and the lines before any sign-in |
| A book saved in the account | The sealed link of the stored version, 15 minutes | It exists, it is about 490 characters, and nothing new is stored |
| A book of the chat, not saved | The whole book in `#book=`, opened by the review card's button | The assistant never sees or retypes it |
| How much of the book | All of it | A part gives a wrong box 7 or a receipt with no book ("The whole book or a part") |
| No card, or a book over 100,000 characters in the link | Today's link to the VAT form, with the figures only | It is about 590 characters, and the assistant can print it |
| Tab | The File button opens Submit in the same tab | An in-app browser can block a new tab, and Back returns to the figures |
| Dialog | None between the filing view and Submit | The view already shows the period, the boxes and what Submit needs |
| Hosted `submit_*` tools | Prod keeps none; they stay in ci's list | They cannot give the fraud prevention headers that HMRC needs |
| Income Tax | A later task, AFJ6 | Prod lists no Income Tax form, and the form still takes typed figures until NMK11 |
| The plugin's own server (stdio) | Keeps today's link to the VAT form | The two chat apps use the hosted connector |

#### The journey for VAT

Steps for a person who is signed in, has a bundle and has connected HMRC: open the link, press File, tick the declaration, press Submit. Others add only the sign-in, the bundle or HMRC's grant that they lack.

| Screen | Where | Who sees it |
|---|---|---|
| V1 | The chat | Everyone |
| V2 | diya-gl.co.uk, the filing view | Everyone, except a person with today's figures-only link, who starts at V3 |
| V3 | Submit, the VAT form, signed out | No Submit session |
| V4 | Submit, sign in (as today) | No Submit session |
| V5 | Submit, the VAT form, no bundle | No bundle that files VAT |
| V6 | Submit, Bundles (as today, with the way back) | No bundle that files VAT |
| V7 | Submit, the VAT form, HMRC not connected | No HMRC grant |
| V8 | HMRC's sign-in and grant | No HMRC grant |
| V9 | Submit, the VAT form, ready | Everyone |
| V10 | Submit, the receipt | Everyone |

##### V1. The chat

The review card (`mcp/lib/vat-review-card.html`), where the app draws cards. Its boxes keep their labels.

```
1280 (the card fills the chat's column, about 700)    390
+--------------------------------------------------+  +--------------------------+
| VAT return to check                              |  | VAT return to check      |
| 1 July to 30 September 2026                      |  | 1 July to 30 September   |
| Box 1  VAT due in the period on sales  £3,690.00 |  | 2026                     |
| Box 2  ...                                 £0.00 |  | Box 1 VAT due  £3,690.00 |
|  ...                                             |  |  ...                     |
| Box 5  Net VAT to pay to HMRC          £2,485.60 |  | Box 5 Net VAT  £2,485.60 |
| Box 9  ...                                    £0 |  | Box 9 ...             £0 |
| Nothing has been filed.                          |  | Nothing has been filed.  |
| [ See your records and file ]                    |  | [ See your records and   |
| This opens diya-gl.co.uk.                        |  |   file ]                 |
| [ Download the DIYA-GL book ]                    |  | This opens diya-gl.co.uk.|
+--------------------------------------------------+  | [ Download the DIYA-GL   |
                                                      |   book ]                 |
                                                      +--------------------------+
```

- "Download the DIYA-GL book" shows for a book of the chat only, and only where the app takes `ui/download-file`.
- After the button: "Your VAT return is open in your browser. Check it and file it there."
- The person closes the app's question about the link, or the app refuses it: "The link did not open. Press the button again, or ask for the link in the chat." The card then shows a second button, "Open the VAT form with the figures only".
- With no book in the card (over the limit), the button reads "Open the VAT form with the figures" and the line under it reads: "This DIYA-GL book is too large to open from here. To see its lines, open its file on diya-gl.co.uk."

The tool's `instruction`, which the assistant repeats:

| Case | Text |
|---|---|
| Saved book | "Open this link to see the nine boxes and the lines behind them, then press File with DIY Accounting Submit. The link works for 15 minutes; ask again for a new one. Nothing has been filed." |
| Book of the chat | "If a VAT return card shows, press See your records and file on it: it opens the DIYA-GL book on diya-gl.co.uk. If no card shows, open this link: it fills the VAT form with the figures, without the lines. To see the lines, open your own file on diya-gl.co.uk, or a zip of the records' book.toml and lines.jsonl. Nothing is saved, and nothing has been filed." |

##### V2. The filing view (new)

```
1280
+------------------------------------------------------------------------------+
| DIYA-GL                                                                      |
|                                                                              |
| Check your VAT return                                                        |
| Cheese Shop Ltd, 1 July to 30 September 2026                                 |
| From the DIYA-GL book in your chat (one business's sales, purchases and bank |
| lines).                                                                      |
|                                                                              |
| +--------------------------------------------+ +---------------------------+ |
| | 1 VAT due in the period on sales £3,690.00 | | £2,485.60 to pay to HMRC  | |
| |   See the 14 lines                         | |                           | |
| | 2 VAT due on acquisitions            £0.00 | | [ File with DIY           | |
| | 3 Total VAT due                  £3,690.00 | |   Accounting Submit ]     | |
| | 4 VAT reclaimed                  £1,204.40 | |                           | |
| |   See the 22 lines                         | | Next, DIY Accounting      | |
| | 5 Net VAT to pay                 £2,485.60 | | Submit opens to send this | |
| | 6 Total value of sales             £18,450 | | return to HMRC. You check | |
| |   See the 14 lines                         | | it once more there.       | |
| | 7 Total value of purchases          £6,022 | | Nothing has been sent.    | |
| |   See the 22 lines                         | |                           | |
| | 8 Supplies to EU member states          £0 | | To file, you sign in to   | |
| | 9 Acquisitions from EU states           £0 | | Submit and need a bundle  | |
| +--------------------------------------------+ | that files VAT returns... | |
|                                                | See the bundles and their | |
|                                                | prices                    | |
|                                                +---------------------------+ |
| Is a figure wrong?                                                           |
| The boxes come from your records, so change the line that is wrong. Change   |
| it in your chat and ask for a new link, or change it here.                   |
| [ Open the DIYA-GL book ]                                                    |
|                                                                              |
| Where this DIYA-GL book is                                                   |
| It is not in your account. It is kept in this browser, which can delete it.  |
| [ Download the DIYA-GL book ]                                                |
|                                                                              |
| Opened inside the Claude or ChatGPT app?                                     |
| If the sign-in does not open there, copy the link and open it in Safari,     |
| Chrome or another browser. Anyone with the link can read this DIYA-GL book.  |
| [ Copy the link ]                                                            |
+------------------------------------------------------------------------------+

390
+----------------------------------+
| Check your VAT return            |
| Cheese Shop Ltd                  |
| 1 July to 30 September 2026      |
| £2,485.60 to pay to HMRC         |
| [ File with DIY Accounting       |
|   Submit                       ] |
| Next, DIY Accounting Submit      |
| opens to send this return ...    |
| 1 VAT due in the period on       |
|   sales and other outputs        |
|                        £3,690.00 |
|   See the 14 lines               |
|  ... boxes 2 to 9 ...            |
| [ File with DIY Accounting       |
|   Submit                       ] |
| To file, you sign in to ...      |
| Is a figure wrong? ...           |
| Where this DIYA-GL book is ...   |
| Opened inside the Claude or      |
| ChatGPT app? ...                 |
+----------------------------------+
```

- Box labels are the engine's (`vatReturnBox`, `formatVatBox`) in full; the drawing cuts them.
- The bundle sentence is `submitNeeds` of `public/filing-dialog.js`: "To file, you sign in to Submit and need a bundle that files VAT returns: Resident VAT, £9.99 a year or £0.99 a month, or the free day pass."
- "See the 14 lines" opens the lines under the box: date, description, amount in the box. "Hide the lines" closes them. No field on this view takes typing.
- Box 5 in other cases: "£310.00 to reclaim from HMRC"; "Nothing to pay or reclaim".
- A saved book: the second line reads "From the DIYA-GL book in your account (one business's sales, purchases and bank lines), as it was when the assistant made the link." Under "Where this DIYA-GL book is": "It is saved in your account. A change made here is not in your account." There is no download button.
- Another copy in this browser: "This browser also held a different copy of this DIYA-GL book. That copy is still in the list on the start page."
- "Copy the link" copies a link with the whole open book in it, for a saved book too. That link does not end. Over 1,000,000 characters the block reads "Download the DIYA-GL book and open the file in Safari, Chrome or another browser." with the download button.
- The chat's box 5 and the page's box 5 differ: "Your chat showed £2,480.00 in box 5. This page works out £2,485.60 from the same DIYA-GL book. Ask the assistant for the VAT return again before you file." The File button stays off.
- A sample: "This is a sample. It cannot be filed with HMRC. A test account can send it to HMRC's test service." The button reads "Open the form with a test account".

##### V3. The VAT form, signed out

```
1280 and 390 (one column in both; 390 wraps)
+----------------------------------------------------------------+
| VAT return for 1 July to 30 September 2026, £2,485.60 to pay.  |
| Sign in to check and file it.                                  |
|                                                                |
| Sign in to submit a VAT return                                 |
| Sign in to submit your VAT return to HMRC. ...                 |
| [ Sign in ]                                                    |
+----------------------------------------------------------------+
```

These words exist (`web/public/widgets/handoff-arrival.js`, `web/public/widgets/signed-out-panel.js`). One line is **new**, under "Sign in to check and file it.": "Your figures wait in this tab while you sign in."

V4 is `web/public/auth/login.html` as it is. The help that "Cannot sign in with either account? See what to do" opens gets one entry (**new**): "You opened the link inside the Claude or ChatGPT app. Go back to the VAT return, press Copy the link, and open it in Safari, Chrome or another browser."

##### V5. The VAT form, no bundle

```
1280                                                   390
+---------------------------------------------------+  +---------------------------+
| VAT return for 1 July to 30 September 2026,       |  | VAT return for 1 July to  |
| £2,485.60 to pay.                                 |  | 30 September 2026,        |
| You need a pass to submit it.                     |  | £2,485.60 to pay.         |
| Get a day pass or a bundle, and this page comes   |  | You need a pass to submit |
| back with your figures.                           |  | it. Get a day pass or a   |
| [ Get a pass ]                                    |  | bundle, and this page ... |
|                                                   |  | [ Get a pass ]            |
| (the form, with its nine boxes filled)            |  | (the form)                |
+---------------------------------------------------+  +---------------------------+
```

Today this need shows only on the period line or after the declaration. It moves to the arrival. V6 is Bundles with "Continue to Submit VAT (HMRC)" (`offerNextForm` in `web/public/bundles.page.js`), as built.

##### V7. The VAT form, HMRC not connected

```
1280                                                   390
+---------------------------------------------------+  +---------------------------+
| VAT return for 1 July to 30 September 2026,       |  | VAT return for ...        |
| £2,485.60 to pay.                                 |  | Next, connect to HMRC to  |
| Next, connect to HMRC to check that it expects    |  | check that it expects     |
| this return. You come back to this page.          |  | this return. You come ... |
| [ Connect to HMRC ]                               |  | [ Connect to HMRC ]       |
| VAT registration number  123456789                |  | VAT registration number   |
|   From your DIYA-GL book.                         |  | 123456789                 |
| (period and nine boxes, filled)                   |  | (period, nine boxes)      |
+---------------------------------------------------+  +---------------------------+
```

The VAT registration number comes from the book. When the book holds none, the field is empty and the person gives it: it is an identifier and not a figure of the return.

##### V9. The VAT form, ready

```
1280 and 390 (one column in both)
+----------------------------------------------------------------+
| VAT return for 1 July to 30 September 2026, £2,485.60 to pay.  |
| HMRC expects this return. Check it in the form below, then     |
| file it.                                                       |
| VAT registration number   123456789                            |
| VAT period                [ 1 July to 30 September 2026  v ]   |
| (nine boxes, read-only)                                        |
| Your records for this return                                   |
|   Change the figures in your DIYA-GL book                      |
| [ ] When you submit this VAT information you are making a      |
|     legal declaration ...                                      |
| [ Submit VAT return ]                                          |
+----------------------------------------------------------------+
```

The period does not match an open one:

```
| HMRC is not expecting a return for 1 July to 30 September 2026. |
| It expects these. Choose one to see its figures from your       |
| DIYA-GL book:                                                   |
|   1 August to 31 October 2026                                   |
| [ Submit VAT return ]  (off)                                    |
```

- Each period is a link to the DIYA-GL book on that period, which comes back to the form with its figures.
- HMRC lists no open period: "HMRC lists no open VAT periods for this number, so this return cannot be filed now. It may be filed already. See your VAT returns" (a link to `web/public/hmrc/vat/vatObligations.html`). The button is off when HMRC's answer covers the period's dates. For an older period today's words stay.
- The number is not the one that HMRC's sign-in holds: `vrnNotHeldCause` of `web/public/lib/filing-failure.js` ("The HMRC sign-in you used does not hold VAT number 123456789. ..."), shown when the periods are read. Today that read says "HMRC's list of open VAT periods could not be read."
- The number on the form is not the book's: "Your DIYA-GL book has VAT registration number 123456789, and this form has 987654321. Check which business this return is for."

##### V10. The receipt

As built: "Figures from: From your DIYA-GL book Cheese Shop Ltd, 1 July to 30 September 2026.", then "Your DIYA-GL book for this return" with its links (`receiptBookSection` in `web/public/lib/receipt-book.js`). The book is in this browser's Submit store because the form kept it, so the links open it.

##### The figures-only link

The person starts at V3 with the figures, as today. V9's "Your records for this return" has no link to a book, and the receipt's line reads "From your DIYA-GL book Cheese Shop Ltd, by your assistant's form link, 1 July to 30 September 2026.", as built (`vatFillSourceText`). There is no "Your DIYA-GL book for this return" block, because no book travelled.

One line is **new** on the arrival panel: "To see the lines behind these figures, open your DIYA-GL book or your spreadsheet on diya-gl.co.uk."

The person gets the file in one of three ways, and diya-gl.co.uk opens each from its start page:

| The records are | The file |
|---|---|
| A file that the person attached | That file: a workbook, a package zip or a DIYA-GL book |
| Records that the assistant wrote in the chat, in an app that writes files | One zip with `book.toml` and `lines.jsonl`, which `readBookSource` reads |
| In the card | "Download the DIYA-GL book" |

From the file, the VAT view's "File this VAT return" goes to Submit with the book, as built.

##### When the DIYA-GL book cannot be opened

One panel on diya-gl.co.uk, in place of V2, at both widths.

| Case | Heading | Text |
|---|---|---|
| A saved book's link after 15 minutes | This link has stopped working | A link to a saved DIYA-GL book works for 15 minutes. Go back to the chat and ask for your VAT return again, or open the book in your account. Nothing has been filed. [ Open it in your account ] |
| A link that is cut or damaged | This link is not complete | Part of the link is missing. Go back to the chat and press the button again. If it fails again, download the DIYA-GL book from the chat and open the file here. |
| Submit does not answer | Your DIYA-GL book could not be fetched | Check your connection, then try again. [ Try again ] |
| The browser cannot expand it | This browser cannot open the link | Copy the link and open it in an up-to-date Safari, Chrome, Edge or Firefox. [ Copy the link ] |
| The browser keeps nothing (private window) | none; V2 opens | This browser does not keep the DIYA-GL book. Use the button in the chat again if you close this page. |

"Open it in your account" goes to `/accounting/ltd.html?open=<bookId>&view=file-vat&to=2026-09-30` on Submit, which signs the person in and shows the same view. Each panel has "Open a DIYA-GL book file" under it, the button of `renderOpenMissing`.

#### The code path for VAT

| Step | File and function | What it does | What it hands on |
|---|---|---|---|
| 1a | submit `mcp/lib/hosted-filing-link.js` `prepareVatFilingLink` (**new**), the hosted handler of `prepare_vat_return` in `mcp/lib/hosted-tools.js`, for a saved book (`session.cloud`) | Calls `openBookLink`. When the stored book is newer than the chat's (`etag`), reads it again with `restoreCloudBook`. Then calls `prepareVatReturn` | `link`: the sealed link with the view and the period; `expiresAt` |
| 1b | The same, for records in the call (`withAttachedRecords`) | Calls `prepareVatReturn`; writes `{bookId, product, book}` with `writeBookJson` and `newCloudBookId`, compressed as `decodeBookFragment` reads it | `link`: today's figures-only link. `_meta["diyaccounting/filingLink"]` (**new**): the `#book=` link, up to 100,000 characters |
| 2 | submit `mcp/lib/server.js` `asToolResult` | Puts a handler's `_meta` in the result's `_meta`, outside `content` and `structuredContent` | The result to the app |
| 3 | submit `mcp/lib/vat-review-card.html` `openLink` | Prefers the `_meta` link. For a sealed link past `expiresAt`, first calls `prepare_vat_return` again with the arguments of `ui/notifications/tool-input` | `ui/open-link`, or `window.openai.openExternal` with `redirectUrl: false` where it exists |
| 4 | submit `app/functions/diyaGl/diyaGlLinkPost.js`, `app/functions/diyaGl/diyaGlBookLinkGet.js` | The first also answers the version's `etag`. The second does not change | The stored zip |
| 5 | spreadsheets `public/shell.js` `parseDeepLinkParams`, `bootFromBookUrl`, `bootFromBookFragment` | Read `view=file-vat`, `to` and the fragment's `bookId` and `box5`. Both ways open the book as today | The open book |
| 6 | the same, `keepArrivedBook` (**new**), with `DiyaGlAutosave` | Keeps the book under its id. A different copy under that id first moves to a new id (`hasUnsavedChanges`, `newBookId`). The address becomes `?open=<bookId>&view=file-vat&to=2026-09-30`. Today `bootFromBookUrl` keeps nothing and has no id | A reload or Back opens the same view with no fetch |
| 7 | `public/filing-view.js` `render`, `bind` (**new**) | V2, from `deriveVatReturn` of the engine: boxes, `lines`, period | A press of File |
| 8 | `public/submit-handoff.js` `buildHandoff`, `encodeFragment`, `submitUrl`; `shell.js` `withBookFields` | The hand-off of today: figures, `bookId`, `product`, `bookDeflated`. `submitUrl(..., {medium: "filing-view", campaign: "claude"})` | `location.assign` to `/hmrc/vat/submitVat.html#books=` |
| 9 | submit `web/public/lib/auth-url-builder.js` `captureBooksFragment` | Keeps the text in this tab's session storage as `booksHandoff` before any redirect; its cap goes from 32,768 to 1,000,000 characters | The stored hand-off |
| 10 | `web/public/widgets/books-import.js` `applyPendingHandoff`, `web/public/lib/vat-fill.js` `applyVatHandoff` | Fills the period, the boxes and (**new**) the VAT registration number from the carried book; keeps the book with `saveBook` | The form draft `vat_form_draft`, with the fill |
| 11 | `web/public/hmrc/vat/submitVat.page.js` `loadOpenObligations`, `showPassNeeded`, `connectHmrc`, `showArrivalStep` (**new**) | Finds the one next step (bundle, HMRC, period) and shows it in the arrival panel | V5, V7 or V9 |
| 12 | `web/public/lib/vat-return-record.js` `vatFillSourceText`, `web/public/lib/receipt-book.js` `receiptBookSection` | No change | V10 |

The two links:

- Saved, about 490 characters: `https://diya-gl.co.uk/ltd.html?view=file-vat&to=2026-09-30&utm_source=claude&utm_medium=mcp&book=<the sealed address>#bookId=<id>&box5=2485.60`
- Book of the chat: `https://diya-gl.co.uk/ltd.html?view=file-vat&to=2026-09-30&utm_source=claude&utm_medium=mcp#box5=2485.60&book=<the whole book>`

`box5` is the figure that the chat showed, for V2's check. The route of the hand-off to Submit is `diya-gl-book`, because the page works out the figures from the book. `mcp-link` stays for the figures-only link.

#### How the link carries each book

| Book | Id | Link | Life |
|---|---|---|---|
| Saved in the account | Its account id | The sealed link of the stored version | 15 minutes; the card makes a new one at a press |
| Of the chat, not saved | A new id (`newCloudBookId`) | `#book=` in the card | As long as the app keeps the card |
| Over 100,000 characters, or an app with no card | none | Figures only, to the VAT form | No end |

**A saved book with changes in the chat.** The hosted connector has no unsaved change to a saved book: each tool that changes a line saves the next version before it answers (`mcp/lib/hosted-write-tools.js`), and a refused save leaves the chat's book as it was. Two cases are left:

- Another browser or chat saved a newer version. Step 1a reads it, so the boxes in the chat and the link are the same version. The answer adds: "The DIYA-GL book changed in your account since it was opened. These figures are from the version saved now."
- The assistant changed the records in its own text and saved nothing. It attaches them to the call, and the book is a book of the chat. V2 then says "From the DIYA-GL book in your chat", and "It is not in your account."

**The book that the assistant does not see.** The documentation, read on 2026-12-24:

| Source | Text |
|---|---|
| MCP Apps, version 2026-01-26, "Best Practices" (github.com/modelcontextprotocol/ext-apps, `specification/2026-01-26/apps.mdx`) | "`structuredContent`: Structured data optimized for UI rendering (not added to model context)"; "`_meta`: Additional metadata (timestamps, version info, etc.) not intended for model context" |
| The same, `ui/notifications/tool-result` | "params: CallToolResult // Standard MCP type", so the card gets `_meta` |
| ChatGPT, developers.openai.com/apps-sdk/reference | "Only structuredContent and content appear in the conversation transcript. The host forwards _meta to the component so you can hydrate UI without exposing the data to the model." |
| ChatGPT, developers.openai.com/apps-sdk/build/mcp-server | "_meta: client-specific data hidden from the model." and "Treat _meta as hidden from the model, not as a substitute for authorization or secure storage." |

`_meta` is the one field that both keep from the model: ChatGPT gives `structuredContent` to the model. Claude's own pages do not say what claude.ai does with a tool result's `_meta`. The batch checks it on ci first.

**How long a link may be.**

| Limit | Value | Source |
|---|---|---|
| `ui/open-link` | None stated. The host may answer "Policy violation" | MCP Apps, "Requests (View → Host)" |
| Claude's page on external links | None stated | claude.com/docs/connectors/building/mcp-apps/external-links.md |
| `window.openai.openExternal` | None stated | developers.openai.com/apps-sdk/reference |
| A tool result in claude.ai and Claude Desktop | About 150,000 characters. Over it the card can receive a pointer to a file in place of the result | claude.com/docs/connectors/building/index.md; mcp-apps/troubleshooting.md |
| Chromium's address | 2,097,152 characters (`kMaxURLChars`). Tried here with `window.open`: 2,000,000 characters of fragment arrive whole, 2,200,000 open an empty page | chromium `url/url_constants.h` |
| Safari and the phone apps | Not known | AFJ3 and AFJ4 |

So the card carries a book up to 100,000 characters, which leaves room for the rest of the result. That is about 2,900 lines at the 35 characters a line of the longest example. A longer book gets the figures-only link.

**The question that Claude asks.** Claude shows "Open external link" with the whole address before it opens one. A listing in the directory can name `https://diya-gl.co.uk` and `https://submit.diyaccounting.co.uk` in "Allowed link URIs", and the button then opens at once. ChatGPT has `redirect_domains` under `_meta["openai/widgetCSP"]` for this. Until the listing has them, the card's line "This opens diya-gl.co.uk." tells the person what the question shows.

#### The whole book or a part

The part holds the book's settings and only the sales and purchases of the period.

| | Whole book | The period's lines |
|---|---|---|
| The 35 example and test books of spreadsheets | 1,722 to 25,592 characters, median 7,420 | - |
| The 10 of them that can file VAT, each in its longest period | 7,154 to 25,592 | 3,240 to 8,940, which is 19% to 47% |
| The nine boxes | Right | Right with every sale and purchase of the period. With only the lines that a box counts, Precision Code's period to 31 March 2026 gives box 7 as £10,317 in place of £10,318 |
| Open the DIYA-GL book, correct a line, file the next period | Yes | No: the rest of the year is missing |
| The receipt's book link | Opens the book that was filed from | Must be left out, or it opens a part under the book's name |
| Saved in the browser | Yes, under its id | Never, because it would stand in the list as the book |

The whole book is the choice. The part saves about 4,000 to 19,000 characters that the assistant does not write in either case. It takes away the correction, the receipt's link and the list, and it needs a second kind of book on the page. The largest example is a quarter of the 100,000 limit. If AFJ3 or AFJ4 finds an app that cuts a link at 25,000 characters, that app gets the figures-only link.

The `#books=` hand-off to Submit leaves the book out when the fragment is over 32,768 characters. The book is encoded a second time inside it, so its own limit is about 24,000 characters, and the 736-line example is over it. Submit's half raises the cap to 1,000,000. The page reads the cap from ACW4's public file as `handoffMaxCharacters` (**new** field), and uses 32,768 when the file or the field is missing, because spreadsheets reaches prod first.

#### What the hand-off survives

| Event | What holds the figures | Change |
|---|---|---|
| Sign-in in the same tab | `booksHandoff` in session storage, and `postLoginRedirect` | None |
| A bundle or a day pass on Bundles, with Stripe | The form draft in session storage; `next` in `web/public/lib/next-form.js` and `NEXT_FORM_KEY` | ACW10 changes these files first; AFJ2 adds the test |
| A pass link opened from an email (a new tab) | Nothing in the new tab. The first tab still has the draft | V5 looks again for the bundle when its tab is shown, with `activityBundleHeld` |
| HMRC's grant | The form draft, then `submission_data` once the person has pressed Submit | None |
| A second tab | Each tab has its own hand-off. The card and V2 each make a new one | None |
| Closing the in-app browser | The card's button. For a saved book it makes a new link after 15 minutes; a printed link has to be asked for again | `openLink` in the card |
| An in-app browser that Google refuses | "Copy the link" on V2: the whole book in the link, with no end | **new** |

Google's OAuth policy forbids its sign-in in an embedded browser that the app controls ("Use secure browsers", developers.google.com/identity/protocols/oauth2/policies). Which kind of browser each Claude and ChatGPT app opens is not known here. AFJ3 and AFJ4 record it on a phone. The design does not detect the app: V2 shows the "Opened inside" text to everyone who arrives with `utm_medium=mcp`.

#### Points of confusion

| Point | Screen | Words or behaviour |
|---|---|---|
| Where the book is | V2 | "Where this DIYA-GL book is", one text for a saved book and one for an attached book |
| Two sites | V1, V2, V3 | "This opens diya-gl.co.uk."; "Next, DIY Accounting Submit opens to send this return to HMRC."; "Your figures wait in this tab while you sign in." |
| The period | V9 | The match shows before the declaration, and the button is off for a period that HMRC does not expect |
| Lost state | V3, V5, V7 | Each screen repeats the return's line at the top: period and amount |
| A wrong figure | V2, V9 | "Is a figure wrong?"; "Change the figures in your DIYA-GL book" |
| Sample books | V2, V9 | The sample line on V2. Submit still refuses a sample outside a test account's synthetic mode (`applyPendingHandoff`) |
| The VAT number | V7, V9 | Filled from the book; both mismatches show before the declaration |
| The assistant's own browser | V2, V4's help | "Opened inside the Claude or ChatGPT app?" and "Copy the link" |
| Two copies of the book | V2 | "From the DIYA-GL book in your chat" or "in your account, as it was when the assistant made the link"; the other copy stays in the list |

#### The hosted submit tools

- Prod's list is `PROD_HOSTED_TOOL_NAMES` (`mcp/lib/hosted-tools.js`). It has `derive_vat_return`, `prepare_vat_return` and `open_book_link`. It has none of `submit_vat_return`, `submit_itsa_quarterly_update`, `submit_itsa_annual_submission`, `derive_itsa_quarterly_update`, `derive_itsa_annual_submission` and `list_vat_obligations`.
- `HOSTED_TOOL_NAMES`, for every other environment, has all of them. A member of the reviewer group gets prod's list everywhere (`hostedToolNames`).
- On prod the link is the one way to file. On ci the submit tools stay for tests, and their descriptions do not change.
- `PROD_HOSTED_INSTRUCTIONS` keeps "Records attached to a tool that takes them are worked out and not saved", which stays true. One part changes: "answers links to the forms on submit.diyaccounting.co.uk with the figures filled in" gains "and to the VAT return on diya-gl.co.uk". The directories review this text.

#### Income Tax

Income Tax is a later task, after NMK11 is on prod and prod lists `itsa-quarterly` and `itsa-annual`. Until then no hosted Income Tax link exists, and the assistant on prod offers none.

The journey is the VAT one with these differences. Words with no "(exists)" are **new**.

| Screen | Quarterly update | Annual submission |
|---|---|---|
| Chat | `prepare_itsa_quarterly_update` (**new** tool) answers one link | `prepare_itsa_annual_submission` (**new** tool) |
| Filing view heading | Check your Income Tax update | Check your Income Tax year end |
| Line under it | "Jo Hill, 6 April to 5 October 2026. HMRC takes the total for the year so far." | "Jo Hill, tax year 2026-27" |
| Figures | Income, then each expense that has a figure, each with "See the lines"; then "Profit so far" | Each allowance and adjustment that has a figure |
| Button | File with DIY Accounting Submit | The same |
| What is next | "Next, DIY Accounting Submit opens to send this update to HMRC. You check it once more there. Nothing has been sent." | "Next, DIY Accounting Submit opens to send these figures to HMRC. ..." |
| Needs | "To file, you sign in to Submit and need a bundle that sends Income Tax updates: Resident SE, £9.99 a year or £0.99 a month." | The same |
| Nothing to send | none | "The book carries no allowances and no adjustments for 2026-27, so there is nothing to send." (exists in `buildHandoff`) |
| Submit, signed out | "Income Tax quarterly update for 6 April to 5 October 2026: income £24,300.00, expenses £6,120.00." (exists) | "Income Tax annual figures for the 2026-27 tax year." (exists) |
| Submit, HMRC | "Next, connect to HMRC to find your business and check that it expects this update." | The same, "these figures" |
| Submit, the business | HMRC lists more than one: "Which business is this update for?" with one choice for each | The same |
| Submit, not expected | "HMRC is not expecting an update for 6 April to 5 October 2026. It expects these." | "HMRC does not have your business for 2026-27." |
| Send | "File quarterly update" (exists) | As `web/public/hmrc/itsa/annualSubmission.html` has it |
| Receipt | "Figures from" and the book's links, as VAT | The same |

```
Filing view, quarterly update
1280                                                          390
+----------------------------------------------------------+  +---------------------------+
| Check your Income Tax update                             |  | Check your Income Tax     |
| Jo Hill, 6 April to 5 October 2026.                      |  | update                    |
| HMRC takes the total for the year so far.                |  | Jo Hill                   |
| +----------------------------+ +------------------------+|  | 6 April to 5 October 2026 |
| | Turnover        £24,300.00 | | £18,180.00 profit so   ||  | £18,180.00 profit so far  |
| |   See the 31 lines         | | far                    ||  | [ File with DIY           |
| | Cost of goods    £4,900.00 | | [ File with DIY        ||  |   Accounting Submit ]     |
| |   See the 12 lines         | |   Accounting Submit ]  ||  | Turnover       £24,300.00 |
| | Office costs     £1,220.00 | | Next, DIY Accounting   ||  |   See the 31 lines        |
| |   See the 9 lines          | | Submit opens ...       ||  | Cost of goods   £4,900.00 |
| +----------------------------+ +------------------------+|  |  ...                      |
| Is a figure wrong? ...                                   |  | Is a figure wrong? ...    |
+----------------------------------------------------------+  +---------------------------+
```

The annual view has the same frame. The sign-in, bundle, HMRC and ready screens at both widths are V3 to V9 with the words of the table.

| Step | File and function | Difference from VAT |
|---|---|---|
| Tool | `mcp/lib/itsa-tools.js` `deriveItsaQuarterlyUpdate`, `deriveItsaAnnualSubmission`; `mcp/lib/hosted-filing-link.js` (**new**) | The link's `view=file-itsa-quarterly&to=` or `view=file-itsa-annual&year=` |
| Link, card, page | As VAT | AFJ6 adds the Income Tax rows to the review card |
| View | `public/filing-view.js` (**new**) | A second set of rows |
| Hand-off | `buildHandoff` | Both kinds exist |
| Form | `web/public/hmrc/itsa/selfEmploymentPeriod.page.js`, `web/public/hmrc/itsa/annualSubmission.page.js` | NMK11 makes them read-only and fills them; the business id and National Insurance number are identifiers and come from HMRC's list or the person |
| Bundle | `web/public/lib/next-form.js` | `resident-se`, once prod lists it |

- The carry is the same for all three books. Basic Sole Trader and Taxi Driver books join when NMK10 adds their kinds to `submitActivities`.
- This is AFJ6 of the plan.

#### Shared changes

| Task | State on the two commits | What AFJ2 shares |
|---|---|---|
| NMK10 | Not built | `public/shell.js`, `public/submit-handoff.js`. It goes first in the chain; its summary book opens in the filing view as any book |
| DGU17 | Built: `public/filing-dialog.js`, `openSubmitDialog` | `submitNeeds` is used again. The dialog stays for the other views |
| DGU18 | The sign-in carry is built: `captureBooksFragment`, `web/public/widgets/handoff-arrival.js` | The cap and the arrival panel's next step |
| NMK16 | Built: `receiptBookSection`, `bookLinks` | Nothing changes. The carried book gives it its copy |
| NMK19 | Built: `openBookById` in `public/cloud.js`, `web/public/lib/book-store.js` | The account id in the payload |
| ACW3 | Not built | Its File buttons keep the dialog. Its reader of the public file gives `handoffMaxCharacters` |
| ACW4 | Not built | It makes the public file; AFJ2 adds the one field |
| ACW10 | Not built | `web/public/lib/next-form.js` and `web/public/bundles.page.js` first; AFJ2 changes neither unless its test fails |

#### Privacy

| Where | What it holds | Control |
|---|---|---|
| A saved book's link in the chat | A sealed address that opens the stored version | It ends after 15 minutes, as `open_book_link`'s does today. A chat shared in that time shares the book |
| The card's link for a book of the chat | The whole book, compressed and not encrypted | It is in the chat's own data, where the records already are. The assistant does not get it (`_meta`) |
| The assistant's company | The records that the person gave it, the answers and the card's data | As today for records in a chat |
| diya-gl.co.uk's access log (`DiyaGlSiteStack`, CloudFront to CloudWatch) | `/ltd.html`, the view, the period's last day, the campaign tags, and for a saved book the sealed address | The sealed address is dead after 15 minutes. The book, `bookId` and `box5` are in the fragment, which a browser does not send |
| The same log, on a reload | `?open=<bookId>&view=file-vat&to=` | An id that opens nothing without this browser or the account's sign-in, as for `?open=` today |
| Submit's logs | `/api/v1/book-links/<token>`, as today | The same 15 minutes |
| Submit's storage | Nothing new | No table, no key, no bucket |
| Analytics | Path and campaign tags | `measuredAddress` in `web/spreadsheets.diyaccounting.co.uk/public/lib/analytics.js`, which the DIYA-GL pages load too, drops the rest |
| The next site | The origin only | `strict-origin-when-cross-origin`, as set. A fragment is never in a referrer |
| The `#books=` hand-off | Figures and book, in the browser | As today |
| "Copy the link" on V2 | The whole book, on the person's clipboard | The page says that anyone with the link can read the book |
| The person's browser | The book, under its id | As every book that diya-gl.co.uk opens and keeps today |

The privacy page does not change. "Nothing is saved" stays true for records in a call: Submit works them out in memory and answers.

#### AFJ2's file list

##### The DIYA-GL half (spreadsheets): 6 files and 5 test files. Size: Opus, one batch

| File | Change |
|---|---|
| `public/filing-view.js` | **new**: V2 and its states |
| `public/shell.js` | `parseDeepLinkParams`, `bootFromBookUrl`, `bootFromBookFragment`; `keepArrivedBook` and the four failure panels (**new**); same-tab File |
| `public/submit-handoff.js` | The cap from the public file; the link of "Copy the link" (`bookLinkFragment`) |
| `public/diya-gl.css` | The view at 1280 and 390 |
| `public/ltd.html`, `public/se.html` | The script tag |

| Tier | Test |
|---|---|
| Unit | `web/unit-tests/diya-gl-submit-handoff.test.js`: the cap with and without the file, a book over 32,768 |
| Browser | `web/browser-tests/diya-gl-deep-links.browser.test.js`: `?book=` with an id keeps the book; without one it does not, as today |
| Browser | `web/browser-tests/diya-gl-filing-view.browser.test.js` (**new**): V2 for `ltd` and `se` at 1280 and 390; lines equal the box; no input on the view; saved, attached, sample, reclaim and nil; each failure panel; Copy the link; a reload |
| Browser | `web/browser-tests/diya-gl-two-copies.browser.test.js`: a different copy moves to a new id and stays in the list |
| Browser | `web/browser-tests/diya-gl-embedded.browser.test.js`: the view under `/accounting/` |

The text of the views is English in spreadsheets today; no Welsh file changes there.

##### The Submit half: 15 files and 11 test files. Size: Opus, two batches (the connector and the card; then the form)

| File | Change |
|---|---|
| `mcp/lib/hosted-filing-link.js` | **new**: `prepareVatFilingLink` |
| `mcp/lib/hosted-tools.js` | The hosted handler and description of `prepare_vat_return`; `openBookLink` passes on `etag`; `PROD_HOSTED_INSTRUCTIONS` |
| `mcp/lib/server.js` | `asToolResult` and `_meta` |
| `mcp/lib/vat-review-card.html` | The two buttons, the period in words, the new link at a press, a refused link, the download |
| `mcp/lib/vat-review-card.js` | `redirect_domains` for ChatGPT |
| `app/functions/diyaGl/diyaGlLinkPost.js` | `etag` in the answer |
| `web/public/lib/auth-url-builder.js` | The cap |
| `web/public/lib/vat-fill.js` | The VAT registration number |
| `web/public/hmrc/vat/submitVat.page.js` | One next step on arrival; the bundle before HMRC; the period and number checks before the declaration |
| `web/public/widgets/handoff-arrival.js` | The new lines |
| `web/public/help.html`, `web/public/mcp.html` | The in-app browser, the steps |
| `plugins/diya-submit/skills/file-a-uk-vat-return/SKILL.md`, `plugins/diya-submit-chatgpt/skills/file-a-uk-vat-return/SKILL.md` | The card and the link |
| `i18n/cy.toml` | The Welsh of each new line |

ACW4's public file gets `handoffMaxCharacters`; its name is ACW4's to choose. No stack, table, key, environment variable or privacy text changes.

| Tier | Test |
|---|---|
| Unit | `mcp/test/hosted-filing-link.test.js` (**new**): saved; saved and newer in the account; records in the call; over 100,000; sample. The `#book=` data opens to the same book. The book is in neither `content` nor `structuredContent` |
| Unit | `mcp/test/hosted-tools.test.js`, `mcp/test/prod-tool-answers.test.js`: the answer's shape and words. `mcp/test/handoff-tools.test.js` stays: the stdio link |
| Unit | `mcp/test/vat-review-card.test.js`: the `_meta` link first, the figures link second, a new link after the time, an answer with `isError`, the download |
| Unit | `app/unit-tests/functions/diyaGlBookLink.test.js`: `etag` |
| Unit | `web/unit-tests/books-handoff.test.js`: the cap |
| System | `app/system-tests/mcpHosted.system.test.js`: the tool over HTTP, `_meta` in the result |
| Browser | `web/browser-tests/handoffArrival.browser.test.js`: V3, V5, V7, V9, English and Welsh, 1280 and 390 |
| Browser | `web/browser-tests/submitVatPassCheck.browser.test.js`: the period and number shown before the declaration |
| Browser | `web/browser-tests/bundlesNextForm.browser.test.js`: the boxes are still filled after the purchase |
| Behaviour | `behaviour-tests/mcpPrepareVatReturn.behaviour.test.js`, `test:mcpPrepareVatReturnBehaviour-simulator`: from the tool to the receipt and its book link, signed out and with no bundle at the start |

- The simulator run opens the `#book=` link on the site of `DIYA_GL_BASE_URL`, which `.env.simulator` sets to ci.diya-gl.co.uk, so the DIYA-GL half is on ci first. `DIYA_GL_SUBMIT_TEST_ORIGIN` sends its File button to the local Submit. The page fetches nothing from Submit in this case, so no content policy or origin setting changes.
- The saved book's link is proved on ci with the behaviour test's own user, because the deployed page may fetch only from Submit's ci hosts.
- The first check of the connector batch, on ci in claude.ai and chatgpt.com: ask the assistant what the tool answered. It must not know the `_meta` link.
- After both are on ci: `visual-review` of V2 to V10.

##### Order

1. ACW3, ACW4, ACW10, ACW11 and NMK10, as `WAVE_SET_THISTLE.md` has them.
2. The DIYA-GL half to prod. It changes nothing for anyone until a link with `view=file-vat` exists.
3. Submit. The connector then answers the new links.
4. The operator adds `https://diya-gl.co.uk` and `https://submit.diyaccounting.co.uk` to "Allowed link URIs" of the Claude directory listing, with its next update.
5. AFJ3 and AFJ4 on prod.

#### Not proven here

- Nothing was run in a Claude or ChatGPT app. Four things need one: the kind of browser that each opens, whether each keeps a long fragment, whether claude.ai keeps `_meta` from the model, and whether each app lets the card call a tool.
- ChatGPT's pages name `window.openai.openExternal` and do not name `ui/open-link`, so the card tries the first where it exists.
- `ui/download-file` is in the MCP Apps draft and in Claude's documentation. ChatGPT's pages do not name it, so the card there has no download button.
- The sizes come from example books. A real book with longer descriptions holds fewer lines in 100,000 characters.

## Part B. Connector tools that need no sign-in

### Source (verbatim, the DSC11 row of `NEXT.md`)

> **DSC11. Design: two connector tools that need no sign-in.** A directory visitor has no Submit account, and every tool of the hosted connector needs one. ChatGPT reads a `securitySchemes` entry per tool, where "`noauth`: The tool is callable anonymously", and Claude has the setting "Required when the server asks". Candidates: `company_filing_deadlines` (on prod since DSC6, `mcp/lib/hosted-tools.js`) and a new `mtd_start_date` (from an income figure and a business type, the date MTD for Income Tax applies, from `.claude/skills/tax-sources/sources`; the answer is a date and a link to `mtd-calendar.html`, and it claims no Income Tax filing). The second lets the listings hold "Making Tax Digital for Income Tax", "sole trader" and "landlord" as a date check before prod lists the filing; the sweep of 2026-12-13 finds 0 Claude connectors for each. The design answers: the rate limit and the web ACL rule for anonymous `/mcp` calls, the Companies House key's quota, what is logged and counted in the lake, how an anonymous call leads to a sign-in, and whether a date tool passes OpenAI's rule 1.1 a (function "not natively supported").

The operator's own words are in `../private.diyaccounting.co.uk/strategy/marketing/REPORT_PLUGIN_DISCOVERY_2026-11-26.md` and the 2026-12-13 board session.

### 1. What is there now

| Part | Fact | Where |
| --- | --- | --- |
| Anonymous methods | A POST with no `Authorization` header gets answers to `initialize`, `notifications/initialized`, `ping` and `tools/list`. Every other method gets 401 with `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"`. No session is stored. | `app/functions/mcp/mcpHttp.js` (`ANONYMOUS_METHODS`, `answerAnonymously`, `unauthorized`) |
| Anonymous session | The anonymous path builds a session whose `accessToken()` throws "No token: sign in first". | `mcpHttp.js` (`NO_CREDENTIALS`) |
| `company_filing_deadlines` | Calls `GET /api/v1/public/company-deadlines?number=` through `callSubmitApi`, which always sends `Authorization: Bearer <token>`. It is in the prod tool list. | `mcp/lib/submit-tools.js` (`companyFilingDeadlines`, `callSubmitApi`), `mcp/lib/hosted-tools.js` |
| Public deadlines route | No authorizer. `number` answers one company, `q` up to five matches. A found answer is cached at CloudFront for 600 seconds. Each origin call spends 1 of the public lookup budget. | `app/functions/companies-house/companiesHousePublicDeadlinesGet.js` |
| Companies House key | One key, 600 calls in 5 minutes. All signed-in lookups stop at 450. All public lookups together stop at 100 (deadlines 1 call, register 5). | `app/services/companiesHouseLookupLimit.js` |
| Web ACL, MCP | `McpRateLimitRule`: 2000 per 5 minutes per `Authorization` value. `McpAnonymousRateLimitRule`: 2000 per 5 minutes per address for `/mcp` and `/.well-known/oauth-*` with no `Authorization` header. ci has no web ACL: `createWaf` runs only outside ci (line 351). | `infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java` |
| Web ACL, public lookups | `PublicDeadlinesRateLimitRule`: 60 per 5 minutes per address. `PublicRegisterRateLimitRule`: 10. | `EdgeStack.java` |
| Hosted base URL | The MCP Lambda calls the API through `DIYA_SUBMIT_BASE_URL`, the public site, so through CloudFront and the web ACL. It has no grant on the Companies House key secret or the lookup-limit table. | `infra/main/java/co/uk/diyaccounting/submit/stacks/McpStack.java` |
| Lake | MCP sessions reach the lake from the sessions table stream (`v_mcp_sessions_by_client`). An anonymous request stores no session, so the lake holds no anonymous MCP request. Companies House calls reach the lake as `v_integration_calls` rows with a `source`: `requestSourceOf` answers `submit` for a `/mcp` request, and `callSourceOf` sets the call's source. | `infra/main/resources/analytics/views/`; `app/lib/requestSource.js`, `app/lib/integrationCalls.js` (line 103) |
| MTD facts | The thresholds and dates are tax-source files with gov.uk URLs, retrieval dates and quotes. The calendar has an entry per date. | `.claude/skills/tax-sources/sources/itsa-mtd-*.json`, `itsa-qualifying-income.json`; `web/public/mtd-calendar.html#itsa-mtd-over-50k-2026-04`, `#itsa-mtd-over-30k-2027-04`, `#itsa-mtd-over-20k-2028-04` |

#### A defect this design finds

`PublicDeadlinesRateLimitRule` counts per address. The hosted connector calls the public route from the MCP Lambda's egress address. So every hosted user of `company_filing_deadlines` shares the 60 requests in 5 minutes of a few Lambda addresses. The 61st call in a window, from any user, gets the web ACL's block. Section 3.2 removes this path for both the signed-in and the anonymous call.

### 2. The protocol

#### 2.1 Per-tool security schemes

Every tool descriptor in the hosted `tools/list` gets a `securitySchemes` field, and the same value in `_meta.securitySchemes`. OpenAI's reference names the `_meta` copy a "back-compat mirror for clients that only read `_meta`" (`https://developers.openai.com/apps-sdk/reference`). The auth page shows the field at the top level of the tool (`https://developers.openai.com/apps-sdk/build/auth`).

| Tool | `securitySchemes` |
| --- | --- |
| `company_filing_deadlines`, `mtd_start_date` | `[{"type":"noauth"},{"type":"oauth2","scopes":["openid","email","profile"]}]` |
| Every other tool | `[{"type":"oauth2","scopes":["openid","email","profile"]}]` |

The scopes are the `BEARER_SCOPE` the 401 challenge already names. One list, `ANONYMOUS_TOOL_NAMES` in `mcp/lib/hosted-tools.js`, holds the two names. The schemes, the server gate and the tests read that list.

#### 2.2 The server gate

`mcpHttp.js` accepts `tools/call` with no `Authorization` header only when `params.name` is in `ANONYMOUS_TOOL_NAMES`. Any other tool name gets the 401 challenge of today. The anonymous path stores no session and reads no account. The anonymous session's `accessToken()` keeps throwing, so a mistake in the list fails closed: an account tool on the anonymous path fails before it calls an API.

A signed-in caller calls the two tools as today. The answer is the same with or without a token.

#### 2.3 Claude

Claude's connector setting "Required when the server asks" starts the OAuth flow at the server's first 401. With section 2.2, a Claude user can call the two tools with no sign-in, and Claude asks for sign-in at the first other tool. The handshake already answers `tools/list` with no token, so the directory reads the tool list as now.

### 3. The two tools

#### 3.1 `mtd_start_date`

Input:

| Field | Type | Meaning |
| --- | --- | --- |
| `businessType` | `sole-trader`, `landlord`, `sole-trader-and-landlord`, `partnership`, `limited-company` | How the person earns the income. |
| `qualifyingIncome` | number, pounds | Self-employment and property income before expenses, from the tax return of `taxYear`. |
| `taxYear` | `2024-25`, `2025-26`, `2026-27` | The tax year of that income. |

Rules, each from one tax-source file. "Over" means more than the figure.

| Condition | Answer | Source file, calendar anchor |
| --- | --- | --- |
| `taxYear` 2024-25, income over £50,000 | 6 April 2026 | `itsa-mtd-over-50k`, `#itsa-mtd-over-50k-2026-04` |
| `taxYear` 2025-26, income over £30,000 | 6 April 2027 | `itsa-mtd-over-30k`, `#itsa-mtd-over-30k-2027-04` |
| `taxYear` 2026-27, income over £20,000 | 6 April 2028 | `itsa-mtd-over-20k`, `#itsa-mtd-over-20k-2028-04` |
| `partnership` | HMRC has not set a date | `itsa-mtd-partnerships` |
| `limited-company` | Making Tax Digital for Income Tax is for sole traders and landlords | `itsa-mtd-who-needs-to-use` |
| Income at or under the year's figure | No date from that year's income; the answer names the next year's figure and date | the three threshold files |

The answer holds: the date or the reason there is none; the rule in one sentence; the gov.uk URL and retrieval date of the source; and the calendar link `https://submit.diyaccounting.co.uk/mtd-calendar.html#<anchor>`. It says nothing about filing Income Tax with DIY Accounting Submit. A build generates the rules as a data module from the tax-source files, as `scripts/build-rates-page.mjs` does for the rates page, and a unit test checks that the committed module equals the render. The tool calls no API and spends no Companies House call.

Two facts have no tax-source file yet. The build adds them through the `tax-sources` skill before the tool is listed: that sole-trader and property income are added together for the threshold, and the exemptions and deferrals HMRC lists. Until the second exists, every answer links to HMRC's page on exemptions in place of a statement about them.

#### 3.2 `company_filing_deadlines`

The tool reads the company from Companies House through Submit's lookup, in the MCP Lambda, with no HTTP call to the public route:

1. Move the lookup and the answer mapping out of `companiesHousePublicDeadlinesGet.js` into a service module. The route and the tool both call it.
2. The service charges the public lookup budget as the route does now (`PUBLIC_LOOKUP_CALLS.deadlines`).
3. The MCP Lambda gets read access to the Companies House key secret and the lookup-limit table, as the public route's Lambda has.

This removes the shared-address defect of section 1 for every caller. It loses the CloudFront cache of a found answer for tool calls. The service caches a found answer in the Lambda container for 600 seconds, the route's cache time.

Alternative, not recommended: keep the HTTP call, send no `Authorization` header on the anonymous path, and exclude the MCP Lambda's calls from `PublicDeadlinesRateLimitRule` by a header. A web ACL rule cannot check a signed header, so anyone who copies the header escapes the rule.

### 4. Limits

#### 4.1 Web ACL

An anonymous `tools/call` carries no `Authorization` header, so `McpAnonymousRateLimitRule` counts it: 2000 per 5 minutes per address. Claude and ChatGPT call from their vendors' address blocks, so that count is per vendor block, and it also counts the tool lists and the OAuth facade.

Add `McpAnonymousToolCallRateLimitRule`: 300 per 5 minutes per address, scoped to `/mcp`, no `Authorization` header, and a body that contains `"tools/call"`. CloudFront's web ACL inspects the first 16 KB of a body, and a `tools/call` for these two tools is under 1 KB. 300 in 5 minutes is one call a second per vendor block. The tool list and sign-in keep their 2000.

#### 4.2 The Companies House key

| Budget per 5 minutes | Calls |
| --- | --- |
| The key | 600 |
| All signed-in lookups | 450 |
| All public lookups (the deadlines page, the spreadsheets site's lookup and register, and now anonymous MCP) | 100 |
| Anonymous MCP inside the public 100 (new) | 40 |

Without a sub-budget, a run of anonymous tool calls spends the public 100, and the deadlines page and the spreadsheets site's company lookup answer 429 for the rest of the window. A sub-budget of 40 for anonymous MCP keeps 60 for the pages. Signed-in tool calls charge the signed-in 450, as signed-in lookups do now. Filings keep the 150 the two budgets leave.

When the budget refuses, the tool answers "Companies House lookups are busy. Try again in a few minutes." with no error code a person must read, and the existing `PublicCompaniesHouseBudgetSpent` metric counts it.

### 5. What is logged and counted

| Record | Content | Never |
| --- | --- | --- |
| Log line `MCP anonymous tool call` | tool name, client kind (`client-kind.js` from the `User-Agent`, since an anonymous caller has no session), outcome (`answered`, `refused-budget`, `invalid`, `not-found`), duration | the arguments: the income figure is personal data; a company number is not logged either |
| EMF metric `McpAnonymousToolCall` in `Submit/Business` | dimensions `Tool`, `Client`, `Outcome` | an address or any argument |
| `v_integration_calls` | each Companies House call from an anonymous tool call has `source` `mcp-anonymous` | the address |
| Counter item in the MCP sessions table | key `anon#<UTC day>#<tool>#<client>#<outcome>`, attribute `calls` raised by one with `UpdateItem ADD`, a TTL of 35 days | arguments, an address, a hashed user |
| New lake view `v_mcp_anonymous_tool_calls_daily` | calls per day, tool, client and outcome: the highest `calls` of each counter key in the table's change records | arguments |

The lake receives DynamoDB table changes (`TableChangeDelivery.java`), the CloudFront logs and alarm state changes. It receives no Lambda log and no CloudWatch metric. The sessions table's changes already reach the lake as `dynamo_mcp_sessions`, so a counter item there needs no new table and no new delivery. `v_mcp_sessions_by_client` reads only INSERT records with a `client` of a session item; the counter items carry no `session_hash`, and the build adds `AND session_hash IS NOT NULL` to that view so the counters never count as sessions.

The operator dashboard gets one panel: anonymous tool calls per day by tool, beside the signed-in sessions of `v_mcp_sessions_by_client`. The panel shows the conversion of section 6 as a ratio of new MCP sessions to anonymous calls per client and day. It is a ratio of counts, with no link between a caller and an account, because an anonymous call carries no identity.

### 6. From an anonymous call to a sign-in

1. Each anonymous answer ends with one sentence and one link about what an account adds, in the tool result's text and in `structuredContent.next`:
   - `company_filing_deadlines`: "To prepare and file these accounts from your records, sign in to DIY Accounting Submit." The text names only what prod files.
   - `mtd_start_date`: "See every Making Tax Digital date on the calendar." with the calendar link. It names no Income Tax filing.
2. The first call to any other tool gets the 401 challenge of today. Claude and ChatGPT run the OAuth flow, and the tool runs after sign-in.
3. ChatGPT also reads `_meta["mcp/www_authenticate"]` on a tool error result, by the reference page's summary. That text was not read verbatim, so the build checks the live page before it relies on it. The 401 path works without it.

The server instructions (`hostedInstructions`) say that the two tools need no sign-in and the others do, so the assistant does not ask for sign-in before it needs it.

### 7. OpenAI rule 1.1 a

The rule, from `https://developers.openai.com/apps-sdk/app-submission-guidelines`: "Plugins should serve a clear purpose and reliably do what they promise", with functionality "not natively supported by the products' built-in capabilities" that helps with common user intents.

| Tool | Verdict | Reason |
| --- | --- | --- |
| `company_filing_deadlines` | passes | It reads live Companies House data for one company. ChatGPT does not hold that data. |
| `mtd_start_date` | at risk | ChatGPT can search gov.uk and state the three thresholds. The tool adds a sourced, dated answer for one person's figure and type, with the calendar link, and it answers the partnership and company cases. A reviewer can judge that native. |

Recommendation: list both. If OpenAI's review refuses `mtd_start_date` under 1.1 a, remove it from the ChatGPT listing's tool list and keep it for Claude and the other directories. Anthropic's directory has no published rule of this kind that this plan found.

### 8. Listings

After build and prod:

- `mcp/server.json` and the directory descriptions name the two tools that need no sign-in.
- The listings' text and keywords add "Making Tax Digital for Income Tax", "sole trader" and "landlord" for the date check only. No listing says the connector files Income Tax until prod lists that filing.
- The plugin-positions sweep runs again a week after the listing changes, and its CSV is committed under `../private.diyaccounting.co.uk/strategy/marketing/plugin-positions/`, beside the earlier sweeps.

### 9. Verification

1. A system test sends `tools/call` for each anonymous tool with no `Authorization` header and gets an answer; it sends `tools/call` for `report` with no header and gets 401 with the challenge.
2. A unit test fails when a name in `ANONYMOUS_TOOL_NAMES` is missing from the hosted prod tool list, or when a tool outside the list has `noauth`.
3. A unit test checks each `mtd_start_date` rule against its tax-source file and its calendar anchor, and that the answer text holds no Income Tax filing claim.
4. A unit test spends the anonymous sub-budget and checks that the 41st call is refused while a public page lookup still answers.
5. `./mvnw clean verify` with a CDK test for `McpAnonymousToolCallRateLimitRule`'s scope and limit.
6. On ci: Claude with "Required when the server asks" calls both tools with no sign-in, then asks for sign-in at `report`. The same with ChatGPT's developer mode.
7. A unit test that `company_filing_deadlines` makes no HTTP call to `/api/v1/public/company-deadlines`. ci has no web ACL, so a burst on ci shows nothing; after the prod deploy, 70 `company_filing_deadlines` calls in 5 minutes through the hosted connector all answer (the shared-address defect is gone).
8. The lake view shows the ci calls by tool and client on the next day.

### 10. Decisions (operator, 2026-12-15)

1. "In-process lookup (Recommended)": the service module of section 3.2. The HTTP call with an excluded header is not built.
2. "40 of 100 (Recommended)": anonymous MCP calls may use 40 of the public 100 lookups in a window.
3. "List it everywhere (Recommended)": `mtd_start_date` is listed on ChatGPT too. If OpenAI's review refuses it under rule 1.1 a, AMT7 removes it from the ChatGPT tool list and keeps it for Claude and the other directories.
