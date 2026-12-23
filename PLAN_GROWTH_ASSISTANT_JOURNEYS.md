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

Held off the board by the operator: AMT1 to AMT7 since 2026-12-15, AFJ1 to AFJ5 since 2026-12-21. Each returns to `NEXT.md` on the operator's word. Part B's design is accepted (operator, 2026-12-15), with the recommended choice in each of its three decisions. Part A has no design yet; AFJ1 writes it. No wave set carries a task of this plan (operator, 2026-12-20: the wave sets lemur, mako, narwhal and olive are dropped).

Made on 2026-12-22 from two plans, which are in `../private.diyaccounting.co.uk/engineering/submit/archive/`: `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md` and `PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md`. The task labels are unchanged. The cited lines were checked against submit `main` on 2026-12-22, after wave set `raven`.

The r/ClaudeAI post (OBA1 in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_GROWTH_BORROWED_AUDIENCES.md`) is dropped until Part A's journey is smooth.

## Tasks

| Task | What | Follows | Model | Size |
|---|---|---|---|---|
| AFJ1 | Design the assistant filing journey | — | Opus | this plan |
| AFJ2 | Build the journey | AFJ1 | Opus | AFJ1 lists the files |
| AFJ3 | A video of the journey in claude.ai | AFJ2 on prod; the operator present | Sonnet | — |
| AFJ4 | A video of the journey in chatgpt.com | AFJ2 on prod; the operator present | Sonnet | — |
| AFJ5 | The user guide steps, with screenshots from the two videos | AFJ3, AFJ4 | Sonnet | — |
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

- [ ] **AFJ1. Design the assistant filing journey.** Answer every point above with the screen, the words and the code path, for VAT and for Income Tax (the hosted connector's ITSA tools decide whether ITSA joins AFJ2 or a later task). Decide the place of the hosted `submit_vat_return` and `submit_itsa_*` tools beside the link. Name the shared changes with NMK10 (held), DGU17, DGU18 and NMK19. Write the design into this plan, with AFJ2's file list. **Owner**: Claude Code. **Model**: Opus. **Size**: this plan. **Repository**: submit, spreadsheets (read).
- [ ] **AFJ2. Build the journey.** The MCP link to diya-gl.co.uk, the filing view and its button, the hand-off with the book, the carry through sign-in, bundle and HMRC grant, and the receipt's book link, as AFJ1 lists. Tests at each tier, and a simulator behaviour test of the whole path. **Blocked on**: AFJ1. **Owner**: Claude Code. **Model**: Opus. **Repository**: submit, spreadsheets.
- [ ] **AFJ3. A video of the journey in claude.ai.** One recording from a Claude chat with the DIY Accounting connector to a filed VAT return and its receipt, on prod's own HMRC test path or a sample the journey allows. It needs the operator's sign-in to claude.ai. Upload it, add it to `mcp.html` and the guide. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ4. A video of the journey in chatgpt.com.** The same journey from a ChatGPT chat with the DIY Accounting app. It needs the operator's sign-in to chatgpt.com. **Blocked on**: AFJ2 on prod. **Owner**: Claude Code with the operator present. **Model**: Sonnet. **Repository**: submit.
- [ ] **AFJ5. The user guide steps, with screenshots from the two videos.** A guide section for each assistant: the numbered steps, each with a frame from AFJ3's or AFJ4's recording (`npm run video:walkthrough`), and the video embedded. **Blocked on**: AFJ3; AFJ4. **Owner**: Claude Code. **Model**: Sonnet. **Repository**: submit.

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

### The journey to build

1. In the chat, the person asks for the VAT return. The assistant shows the nine boxes and one link.
2. The link opens diya-gl.co.uk with the DIYA-GL book open on the quarter (the `?summary=vat&from=&to=` view of NMK3, or a filing view beside it): the nine boxes, read-only, the lines behind them, and one button, "File with DIY Accounting Submit".
3. The button opens Submit with the hand-off of route 2 (figures, book id, product, and the book when it fits under the 32,768-character cap; NMK6).
4. Submit carries the hand-off through sign-in, the bundle (a day pass or a subscription) and HMRC's access grant, and comes back to the VAT form with the boxes filled (DGU18's sign-in carry is the start).
5. The person checks the boxes, ticks the declaration and files. The receipt links the book (NMK16), and diya-gl.co.uk opens the same book by its id from any browser (NMK19).

The no manual keying rule holds at every step: the figures come only from the book; no step offers a box to type; a change is made in the records (in the chat or on diya-gl.co.uk), and the link or the page is made again.

Wave set `raven` (on `main` since 2026-12-22) serves the same DIYA-GL pages under `/accounting/` on Submit for a signed-in person. A link from a chat assistant stays on diya-gl.co.uk until AFJ1 decides its landing, with section E of `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_EMBEDDED_DIYA_GL.md` in view.

### Points of confusion to design out

- **Where the book is.** A book the person saved to the account has an id. A book made from records attached to the chat is not saved. The link must carry that book, or the page must say how to keep it.
- **Two sites.** The person moves from diya-gl.co.uk to Submit. Each page says in one line what happens next and why.
- **The period.** The quarter in the chat may not be an open obligation at HMRC. Submit reads the obligations; a mismatch is shown before the declaration, never after.
- **Lost state.** Sign-in (Cognito), the bundle checkout (Stripe) and HMRC's grant each redirect. The hand-off survives each, and a second tab does not lose it.
- **A wrong figure.** The boxes cannot be typed. The page names where to change it and how to get a new link.
- **Sample books.** A sample DIYA-GL book (`sampleMarked`) never reaches HMRC's live service.
- **The VAT number.** The book's VAT registration number and the number HMRC authorised can differ. Submit says so before filing.
- **The assistant's own browser.** The Claude and ChatGPT apps open links in an in-app browser with no Submit session. The journey works there, or tells the person to open it in their own browser.
- **Two copies of the book.** The browser copy and the account copy can differ (NMK19). The page says which copy it shows.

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
