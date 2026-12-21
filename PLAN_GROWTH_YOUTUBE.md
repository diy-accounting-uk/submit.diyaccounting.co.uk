<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: YouTube growth

## Operator assertions (verbatim)

> Yesterday we had a sale from a visitor coming in via YouTube. What do we know about viewers of the YouTube videos specifically: What they watch? Which ones get referals? How we can ampkify this effect?

> Why only 1-5 and not 1-7 and could these run as a concurrent batch in 1 cloud session into a PR back to main without disrupting fennel?

> for youtube task 6.. claude in chrome. And I think we need a plan doc for these youtube changes before we start it. Also add to that plan and get back to me how we can get more views. How to boost at YouTube? Where else to post and/or boost?

> Not yet " Start flint on the YouTube..". NO " Approve the £105 paid in-feed test" what about an engagement strategy in the videos with things such as (evaluate all): Mid video 'click here to <deep link into the action being shown> now', like share and subscribe upsell, rolling banner mentioning other content, end page with links to other videos on a path we create, presenting the AAT path manuals as a course with a sequence of videos including links to the prod filing versions of that transaction. presenting manuals as 'how to do <general task>' with DIY Accounting but from scratch including adding accounts to ledger and filing so while DIY Submit is needed the entry is immediate in a browser storage ledger and a pass or subscription may be required (but not always) so we legitimately cater to an international market trying to work out how to file taxes in the uk and we provide the answer and the platform.

> Yes - "Should I start items 1 to 6 as the small YouTube PR on flint, and run items 7 to 9 through Claude in Chrome after it merges?. And talk me through these now: YT17, YT10"

> "Apply both (Recommended)" (operator, 2026-12-15, to: apply the metadata sync to 57 videos and the channel sync of the description and 5 playlists).

## Status

Held off the board by the operator (2026-12-15): no task returns to `NEXT.md` until the operator says so, except the tasks of wave set quartz (operator, 2026-12-21). On prod since prod-db7bf8f (PR #988, 2026-12-21). YT11, YT19 and YT20 are done (prod proofs, private 0d82f9d). On `NEXT.md` now: YT3, YT4, YT10, YT13, YT21 and YT24, with the steps after the deploy left.

Wave set quartz (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_QUARTZ.md`, started 2026-12-21) carries YT19, YT20, YT21, YT11, YT4, YT3, YT13, YT10 and YT24, with YT7 and YT14 beside it. YT7 is done (2026-12-21): PR #982 enabled the YouTube Analytics API on `diyaccounting-ga4`, and the first report is the baseline in `../private.diyaccounting.co.uk/strategy/marketing/YT7_ANALYTICS_BASELINE_2026-12-21.md`. YT6, YT12, YT18 and YTQ1's remainder follow the uploads. YT14 is done (2026-12-21): the volumes are in `../private.diyaccounting.co.uk/strategy/marketing/YT14_KEYWORD_VOLUMES_2026-12-21.md`.

Opened 2026-12-14. The quick wins YT1, YT2, YT5, YT8, YT24's mechanism and YT7's code are on prod (submit PR #954) and applied to the channel (2026-12-15). YTQ1's YouTube Studio steps (YT20's watermark, the end screens YT6 and YT21, the pinned comments) and the video polish tasks are in "Video quality" below, off the board (operator, 2026-12-15). YT9's caption tracks are on 56 of the 57 videos already. No paid promotion (operator, 2026-12-14). The other tasks wait on the operator's word.

## What the data says (2026-12-14)

Sources: the YouTube Data API `videos.list` statistics (the stored token has `youtube.upload` and `youtube.force-ssl` only; YouTube Analytics answers 403), the Athena lake (`cloudfront_requests`, `v_campaign_channels_daily`, `ga4_sources`, `aliased_dynamo_bundles`, `stripe_charges`), `videos/publish.json`.

- The channel: 269 views, 1 subscriber, 55 public videos, 0 comments. The counts include plays of the embeds on Submit's own pages.
- Views by family: Companies House 114, VAT 93, spreadsheets and DIYA-GL 36, account and passes 12, Income Tax 11 (17 videos, 7 at 0), MCP and ChatGPT 10. The top three are `file-confirmation-statement` 34, `vat-hmrc-assist` 33, `change-registered-office` 23.
- Site arrivals from YouTube: about 5 on Submit and 3 on the spreadsheets sites, ever.
- One sale: on 2026-12-13 a visitor came from a YouTube description link to `/`, signed in, took Resident Ltd (£9.99) 9 minutes later and filed micro-entity accounts that Companies House accepted. It is the only account with `acq_utm_source='youtube'`.
- 56 of 57 descriptions link with `utm_source=youtube&utm_medium=video` and no `utm_campaign`, and 51 link to `/`. YouTube sends the origin only as the referer, so no arrival names its video.
- The channel description is empty and the API lists no playlists.

## Tasks

| # | Task | Files or place | Needs |
|---|---|---|---|
| YT3 | New Companies House videos: confirmation statement variants, accounts against the deadline, dormant accounts | new `videos/*.json`, the video registry entries | machine |
| YT4 | The shorts recorded portrait so YouTube shows them as Shorts | `videos/short-*.json`, `scripts/site-video-capture.js`, `videos/scene-script.schema.json` | machine |
| YT6 | A pinned comment with the tagged task link, and end screens and cards to the next video, the family playlist and Subscribe, on the top videos and the micro-entity video. An end-screen or card link to a website needs the YouTube Partner Programme (500 subscribers, 3,000 watch hours; https://support.google.com/youtube/answer/6388789), so website links stay in the description and the pinned comment | YouTube Studio, through Claude in Chrome (operator, 2026-12-14) | machine-ask: the operator's browser and sign-in; a yes for each save |
| YT7 | `yt-analytics.readonly` on the YouTube token, so traffic sources, watch time and card and end-screen clicks are measurable. The scope is in the code on prod (PR #954); left: the operator's re-consent and the token write to prod. | `OAUTH_SCOPES` in `scripts/youtube-upload.js:94` (it already holds `yt-analytics.readonly`), then `scripts/google-reconsent.js --token youtube` | code: machine; the consent: the operator; the new token in Secrets Manager: a prod write on the operator's yes; the old token is never revoked |
| YT8 | Chapters on the 16 videos whose capture artifacts expired, when each is recorded again (the titles, descriptions, tags and the other chapters are applied, PR #954 and #958) | `videos/publish.json`, `scripts/youtube-upload.js` | machine; the sync on the operator's yes |
| YT10 | A custom thumbnail per video (`thumbnails.set`; 16:9 JPG or PNG, at least 640 pixels wide, under 50 MB) | `scripts/youtube-upload.js`, the images | machine; intermediate and advanced features are Enabled in YouTube Studio's Feature eligibility (operator's screenshot, 2026-12-14) |
| YT11 | The matching video embedded on each task page (`confirmation-statement.html`, the accounts pages, `company-filing-deadlines.html`, `mtd-calendar.html`) and on the spreadsheets download pages (BMN14 of `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` changes the download page: one agent, or land one on the other) | `web/public/*.html`, `web/public/widgets/video-walkthrough.js`, the spreadsheets site | machine; visual-review |
| YT12 | The related-video link on each portrait Short, to its long-form video | YouTube Studio, through Claude in Chrome | machine-ask; after YT4 |
| YT13 | New videos: company accounts through software before web filing closes on 1 April 2028, PSC verification with the confirmation statement, the VAT due date | `videos/*.json` | machine; rides YT3 |
| YT14 | Keyword Planner volumes for 30 Companies House and VAT terms, to choose YT8's titles | `infra/google/ads/` (KeywordPlanIdeaService, read-only) | machine |
| YT16 | A weekly sweep that drafts answers to Companies House and VAT questions on UK Business Forums, r/UKBusiness, r/smallbusinessuk and Mumsnet "Going it alone", each with one video link, under each forum's self-promotion rule (extends BA13) | `../private.diyaccounting.co.uk/strategy/marketing/` | machine: the drafts; operator: the posts |
| YT17 | The walkthrough URL on each directory listing whose free profile takes a video. Done on Capterra (submit a VAT return, KV7VBPcqkMo) and GetApp (KV7VBPcqkMo, OExNkU6FYOE, QcUw4ohqQ_I), saved in my.G2 2026-12-16; each needs at least one video to stay published. G2's free profile takes none ("Add Videos" is under "UNLOCK WITH STARTER"); Software Advice has no Videos tab. Remaining: TrustRadius, after its profile exists (it needs the LinkedIn company page) | `../private.diyaccounting.co.uk/strategy/marketing/LISTINGS_SITTING.md`; `web/marketing/marketing.toml` (G2 live at https://www.g2.com/products/diy-accounting-submit/reviews, in YTQ1's pull request) | operator, in the forms |
| YT18 | A/B tests of titles and thumbnails on the top three videos (Studio; "A/B Testing of titles and thumbnails" is listed under the channel's Enabled advanced features, operator's screenshot 2026-12-14) | YouTube Studio, through Claude in Chrome | machine-ask; after YT10 |
| YT19 | A call to action at the moment the action starts: an on-screen caption "Do this now: submit.diyaccounting.co.uk/go/<video id>", the same link first in the description, and a narrated "the link is below"; `/go/<id>` redirects to the task page with the video's `utm_campaign` | the scene scripts' step `caption`, `videos/publish.json`, a redirect per video on Submit's site | machine |
| YT20 | One ask at the end, after the task is done: "If this helped, subscribe for the next filing", 3 to 5 seconds; the channel's subscribe watermark on every video | the scene scripts; YouTube Studio branding, through Claude in Chrome | machine; machine-ask for the watermark |
| YT21 | An end card of 10 to 20 seconds laid out for the end-screen slots (the next video on the path, the path's playlist, Subscribe), and one lower-third "Next: <video>" at the last chapter; playlists ordered as paths | the scene scripts, `infra/google/gcp/youtube.toml` (playlists); end screens in YouTube Studio, through Claude in Chrome | machine; machine-ask for the end screens |
| YT22 | The bookkeeping course as a video series: one video per lesson of MAN22 on the cheese shop ladder (L1 to L8), each ending on the live filing of that transaction in Submit (the VAT return on L3 and L6, the accounts and the Company Tax Return on L5 to L7); the series is "mapped to AAT learning outcomes", with no AAT logo and no claim of AAT's approval | new `videos/*.json`, a playlist per level | machine |
| YT23 | "How to <task> in the UK, from scratch, with DIY Accounting": the records typed into a DIYA-GL book in the browser (no account), then the filing in Submit with the pass or bundle it needs; one video per task (a VAT return, a confirmation statement, micro-entity accounts, a Company Tax Return, a Self Assessment), each chaptered and cut into Shorts | new `videos/*.json`, `videos/publish.json` | machine; the filing steps on the simulator, the live filing only as the operator's own |
| YT24 | Titles and descriptions in the languages of the site's non-UK visitors, through the Data API's `localizations`. The mechanism is on prod (PR #954); left: the lake read (`v_campaign_channels_daily`, CloudFront country) and the translated text. | `videos/publish.json`, `scripts/youtube-upload.js` | machine; the sync on the operator's yes |

### Refinement (2026-12-19, submit `3b8eafaefc`)

Model and size for each task, the human step split out, and the order. Facts the tasks share: the scene scripts are `videos/*.json` against `videos/scene-script.schema.json` (`npx vitest run app/unit-tests/video/scriptSchema.test.js`); there are 5 `videos/short-*.json`; recordings run on the simulator lane (`environment-name=simulator`) by `video-capture.yml`; `web/public/videos/publish.json` holds each video's id, chapters and activity; `node scripts/youtube-upload.js --sync-metadata` applies titles, tags and chapters as a dry run first, and the apply is the operator's yes. Only `web/public/mtd-calendar.html` of YT11's task pages embeds a video today. A Studio step through Claude in Chrome runs only in a session the operator starts for it, with a yes for each save.

| Task | Model | Size | Human step | Order |
|---|---|---|---|---|
| YT3 | Sonnet | ~3 scene scripts and their recordings | — | first; YT13 rides it |
| YT4 | Sonnet | ~8 files (the 5 short scripts, the capture script, the schema) | — | before YT12 |
| YT6 | Opus (drives Studio) | Studio only | the operator's sign-in and a yes per save | after YT21's end cards; website links only in the description and the pinned comment until 500 subscribers |
| YT7 | — | 0 files (the code is on prod) | **OYT7**: the operator runs `node scripts/google-reconsent.js --token youtube` and says yes to the token's write to prod | any time |
| YT8 | Haiku | `videos/publish.json` | the sync's yes | as each video is recorded again |
| YT10 | Sonnet | ~2 files and the images | the sync's yes | before YT18 |
| YT11 | Sonnet | ~6 pages and the widget | — | with BMN14 (one agent, or the second lands on the first) |
| YT12 | Opus (drives Studio) | Studio only | a yes per save | after YT4 |
| YT13 | Sonnet | ~3 scene scripts | — | with YT3 |
| YT14 | Haiku | 0 committed files (a read-only Keyword Planner call, the result in private) | — | before YT8's next titles |
| YT16 | Sonnet | private drafts | **OYT16**: the operator posts each answer | weekly |
| YT17 | — | 0 files | **OYT17**: the operator adds the walkthrough to TrustRadius after its profile exists | after the LinkedIn company page |
| YT18 | Opus (drives Studio) | Studio only | a yes per save | after YT10 |
| YT19 | Sonnet | ~5 files (the caption step, `publish.json`, the `/go/<id>` redirects) | — | before the next recordings, so they carry it |
| YT20 | Sonnet | the scene scripts | the watermark in Studio, a yes | with YT19 |
| YT21 | Sonnet | the scene scripts, `infra/google/gcp/youtube.toml` | end screens in Studio, a yes per save | with YT19 |
| YT22 | Opus | ~8 scene scripts and a playlist | — | after YT19 to YT21, so the series carries them |
| YT23 | Opus | ~5 scene scripts | the live filing, only as the operator's own | after YT19 to YT21 |
| YT24 | Sonnet | `videos/publish.json` | the sync's yes | after a lake read of `v_campaign_channels_daily` by CloudFront country |

Delivery: YT22 uses the course pages and the ladder workbooks, which are live. YT17's remainder is in the listings sitting (`LISTINGS_SITTING.md` names each video field). YT1 and YT2 are applied, so YT6's end screens and pinned comment can carry the tagged task links.

## Engagement in the videos

The operator's six ideas (2026-12-14), each evaluated:

1. **"Click here to <the action> now", mid-video: yes, as an on-screen caption and a description link (YT19).** A card or end-screen link to a website needs the YouTube Partner Programme (https://support.google.com/youtube/answer/6140493), so the link is shown as text at the moment the action starts and sits first in the description. A short `/go/<video id>` path is readable on screen and carries the video's tag.
2. **Like, share and subscribe: yes, once, at the end (YT20).** A how-to viewer leaves when the task is done, so the ask follows the answer and lasts seconds. Subscribers count toward the 500 that unlock website links in cards and end screens.
3. **A rolling banner: no, as a continuous ticker; yes, as one "Next" line (YT21).** A moving banner covers the form the viewer copies from and competes with the step captions. One lower-third at the last chapter names the next video.
4. **An end page with a path: yes (YT21).** End screens link to videos, playlists and Subscribe without the Partner Programme. The end card leaves space for those slots, and each path is a playlist in order.
5. **The AAT path as a course: yes (YT22).** MAN22 already writes 23 lessons, one per AAT learning outcome, on the cheese shop ladder; each video ends on the live filing of its transaction in Submit. The series says "mapped to AAT learning outcomes" and uses no AAT logo or claim of approval, because AAT's name and marks are AAT's.
6. **"How to <task> in the UK, from scratch": yes (YT23, YT24).** The viewer types the records into a DIYA-GL book in the browser with no account, so the first result is immediate; the pass or bundle is asked for only at the filing. People outside the UK who run a UK company or have UK income search for the task, not for a product; the video gives the answer and the platform in one. YT24 translates the titles and descriptions for the countries the site's visitors come from.

## More views

Research 2026-12-14; each fact's source is the URL beside it.

1. **Search first.** YouTube ranks search on relevance (title, tags, description, content), engagement and quality (https://support.google.com/youtube/answer/16090438). The videos are how-to answers, so search-intent titles, chapters and captions (YT8, YT9) come first.
2. **Embed on our own pages.** Plays in our embeds count as views, and a visitor on a task page is already a buyer (YT11). It needs no operator hour.
3. **Real Shorts.** A Short is square or vertical and up to 3 minutes; a 16:9 video is not a Short (https://support.google.com/youtube/answer/15424877). YT4 records portrait and YT12 links each Short to its long video.
4. **Publish before the deadline peaks.** Upload time matters little for evergreen how-to (https://www.searchenginejournal.com/youtube-debunks-24-48-hour-upload-delay-recommendation/560613/). Publish each video 2 to 4 weeks before its deadline: Self Assessment 31 January; confirmation statement 14 days after the review date; accounts 9 months after the year end (31 December for a 31 March year end); VAT 1 month and 7 days after the period end. From 1 April 2028 company accounts go through software only (https://www.gov.uk/government/news/companies-house-to-bring-in-changes-to-accounts-filing-from-april-2028), a new search topic for 2027-28 (YT13).
5. **No paid boost** (operator, 2026-12-14). Growth comes from search, our own pages, the engagement below and the forums.
6. **Other places, by expected sales per hour of the operator's effort.** Own pages and emails (YT11); directory listings with a video field (YT17); UK Business Forums, r/UKBusiness, r/smallbusinessuk and Mumsnet, answers only (YT16; https://ukbusinessforums.co.uk/code-of-conduct/) UK sole-trader and limited-company Facebook groups by each admin's rules; the LinkedIn company page (LKD1 covers the group); Quora with disclosure; Microsoft Advertising video after the Google test; TikTok, Reels, Pinterest and X through BA10's vertical cuts only. AccountingWEB Any Answers forbids promotion, so read only. Google Business Profile does not take an online-only business (https://support.google.com/business/answer/13763036).
7. **Income Tax videos wait.** They show the sandbox, so a viewer cannot act on them yet.

## Verification

- YT1: a YouTube arrival in `v_campaign_channels_daily` names its video in `utm_campaign`.
- YT2: the arrivals land on task pages; the landing-to-sign-in rate by video is readable.
- YT7: YouTube Analytics `reports.query` answers traffic sources and end-screen clicks for the channel.
- YT11: the task pages carry their video; the channel's views rise in the 28 days after, read from YouTube Analytics (YT7).

## Video quality (moved from the board, 2026-12-15)

The operator, 2026-12-15: "move 2 and 3 into their plans" (group 2: the video frames and polish tasks). These tasks live here, off `NEXT.md`, until the operator pulls them back. Each keeps its board text.

- [x] **AA17. The amend-company-accounts video's walkthrough frames, then its public flip.** Recorded on crystal W1 (3c844ba8e) and public since 2026-12-15 (the --public step of a later publish set it): https://youtu.be/gCmj9WnSNIY, its id and chapters in `web/public/videos/publish.json`; you said go on 2026-12-09 (OAA3). Left: `npm run video:walkthrough -- --id amend-company-accounts`, the `visual-review` skill on its frames, `AWS_PROFILE=diya-submit-prod npm run video:embed-check`. LOOK2 rebuilds every video's frames with the same builder: run them in one session. Tests: `npx vitest run app/unit-tests/video/scriptSchema.test.js`; `npm run video:embed-check`. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_AMENDED_ACCOUNTS.md` AA17 (section 5.2 brief, section 5.3 state); boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt frames and `publish.json`. **Repository**: submit. **Wave set**: kestrel W2 look. Done 2026-12-19: on main by PR #973 (LOOK2 frames); `video:embed-check` on prod finds gCmj9WnSNIY embedded and playable (50 of 50, 0 problems).
- [x] **AA33. The start-company-books video's walkthrough frames, then its public flip.** Recorded on crystal W1 (3c844ba8e) and public since 2026-12-15 (the --public step of a later publish set it): https://youtu.be/BcZKlbAD-tI; you said go on 2026-12-09 (OAA5). The FAQ entry `start-company-books`, the scene script `videos/start-company-books.json` and the guide entry are in the brief. Left: check those three are on `main` (add any that is not), `npm run video:walkthrough -- --id start-company-books`, the `visual-review` skill on its frames and the `ui-ux-pro-max` skill on the guide screenshots of the journey, `npm run build:static-content`, `AWS_PROFILE=diya-submit-prod npm run video:embed-check`. Same session as AA17 and LOOK2. Tests: `npx vitest run app/unit-tests/video/scriptSchema.test.js web/unit-tests`; `npm run video:embed-check`. **Source**: `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_AMENDED_ACCOUNTS.md` AA33 (section 5.2 brief, section 5.3 state); boarded by the operator, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt frames and `publish.json`, ~6 files at most. **Repository**: submit. **Wave set**: kestrel W2 look. Done 2026-12-19: on main by PR #973 (LOOK2 frames); `video:embed-check` on prod finds BcZKlbAD-tI embedded and playable (50 of 50, 0 problems).
- [x] **LOOK2. Build the walkthrough frames again with the corrected builder, and review them.** The builder fix is on prod (3367b32dc and its review fixes, prod-42ca648). Left: `npm run video:walkthrough` for every published video, then the `visual-review` skill on the frames LOOK2 found wrong (`view-liabilities/liabilities-form-1.webp`, `file-micro-entity-accounts/company-lookup-3.webp`, `submit-return/submit-form-0.webp` to `-8`, `record-8.webp`, `authorise-submit.webp`, the short accounts frames) and on the VAT return record that LOOK1 changed (`submit-return/record-12.webp`). All paths are under `web/public/videos/`. RCF1 built the `submit-return/` frames again from a new prod recording on 2026-12-16 (d7736543a8): judge those as they are now. **Source**: `visual-review` of the re-published walkthroughs, 2026-12-08. **Owner**: Claude Code. **Model**: Sonnet. **Size**: the rebuilt images. **Repository**: submit. **Wave set**: kestrel W2 look. Done 2026-12-19: on main by PR #973 (53288ddab0); the look review's fails are LOOK3 and MKT3 on `NEXT.md`.
- [ ] **VMF1. Minor faults the fennel video reviews found.** None blocks a filing or hides data. (1) The taxi quarterly form shows the tax year unset ("Choose the tax year") until the period is picked (`web/public/hmrc/itsa/selfEmploymentPeriod.html`); box 16 shows 0 from a `value="0"` in the HTML while the other empty boxes are blank. (2) The simulator's final declaration shows "Claimed: carry forward" and "A tax liability adjustment is recorded" for a profit year (`app/http-simulator/scenarios`). (3) The UK property period fill message gives the period end as an ISO date (`web/public/hmrc/itsa/ukPropertyPeriod.html`; the self-employment page says "5 July 2026"). (4) Taxi video (`videos/itsa-quarterly-from-excel-taxi.json`): the "Sign in to HMRC" caption and the "Grant HMRC access" headline stay on screen over the filed result from 3:16 to 3:21; a headline covers the simulator note on the grant page; the grant page shows the raw scope string; the "Mock OAuth2 Login" page with a synthetic-user email shows for about 0.75 s; the Save badge covers a costs-sheet total for a moment. (5) Basic sole trader manual video: the caption says "name and address" where the sheet takes only the name, and box 6's date. RCF1 changed the Income Tax period pages and the taxi video after the review (9c8c099998, 2c73a8d73a): check each fault on `main` before the fix; box 16's `value="0"` is still in `selfEmploymentPeriod.html`. Re-record and republish the changed videos under the standing yes. **Source**: the fennel video reviews, 2026-12-15; the operator, 2026-12-15: board minor issues and do not start them in fennel. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: submit.
- [ ] **VMF2. The dormant accounts video shows the micro-entity form's heading.** Found by quartz's look wave (maple, `look-recordings`, 2026-12-21): `videos/file-dormant-accounts.json` records "File micro-entity accounts" as the page heading and "Filed: Micro-entity accounts" on the receipt, because a dormant company files through the micro-entity form. The title and captions say dormant. Either the form names the dormant case when the accounts are dormant (`web/public/companies-house/fileMicroEntityAccounts.html` and its receipt), or the video says why the heading reads micro-entity. Minor; it held no quartz step.
- [ ] **YTQ1. The YouTube quick wins: a tag per video, task-page links, search titles and chapters, the channel page and playlists.** PR #954 merged and on prod (prod-8f69eed, 2026-12-14; built by flint): YT1, YT2, YT8, YT5, YT24's mechanism and YT7's code of `PLAN_GROWTH_YOUTUBE.md`, one pull request beside fennel. After the merge: run `node scripts/youtube-upload.js --sync-metadata` and the channel sync as dry runs, applied on the operator's yes on 2026-12-15 (57 videos' snippets, the channel description, 5 playlists with 50 videos). The sync compares tags as sets since PR #956 (31bc250ca3), and a re-plan finds no change. Chapters: every published video whose capture run's caption file GitHub still keeps has them on YouTube (PR #958, 1320686ae5, applied 2026-12-15); the 16 whose capture artifacts expired get chapters when they are recorded again. Left: the subscribe watermark, the end screens and the pinned comments in YouTube Studio through Claude in Chrome, a yes for each save. **Source**: operator, 2026-12-14. **Owner**: Claude Code. **Model**: Opus. **Size**: ~6 files. **Repository**: submit.

### AA17 and AA33: briefs carried from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_AMENDED_ACCOUNTS.md` (2026-12-15)

The briefs below are copied as they stood in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_AMENDED_ACCOUNTS.md` section 5.2. The scene scripts, the guide entries, the FAQ entry and the uploads are done; what is open is the two rows above (the walkthrough frames, their reviews and the embed check).

#### AA17. Guide, screenshots and video

- **Scene script.** Create `videos/amend-company-accounts.json` on the pattern of `videos/file-company-tax-return-with-accounts.json`: `environments` is `["simulator"]`; `pages` lists the micro-entity form and `web/public/companies-house/filings.html`. The scenes: the receipt, Amend, the corrected figure, the two texts, the preview with the revision page, the accepted result, the receipts list. It records on the simulator and never on prod. The scripts for original accounts list `["ci"]`; this journey needs an accepted receipt, which only the simulator gives without a person. When AA28 is on `main` before the recording, one scene shows the download actions and the corrected book on the books card.
- **Guide.** In `web/public/guide.page.js`, add `{ video: "amend-company-accounts" }` after `{ video: "file-small-company-accounts" }`. The guide shows a journey only where its activity is listed. Give the video the activity `file-revised-accounts` in `web/public/videos/publish.json`.
- **Screenshots.** Run `npm run video:walkthrough` for the guide screenshots. Run the `visual-review` skill on them, and the `ui-ux-pro-max` skill on the guide screenshots of the amend journey.
- **Static guide.** `web/public/guide.html` is generated by `npm run build:static-content` and holds only the journeys prod lists. Run the command after the frames.
- **Tests.** `npx vitest run app/unit-tests/video/scriptSchema.test.js`; `npm run video:embed-check`.
- **Class**: machine-only. **Repository**: submit. **Model**: Sonnet. **Size**: ~5 files.

#### AA33. Copy, guide and video for the new books

- **FAQ.** Add one entry to `web/public/faqs.toml`: id `start-company-books`, `activity = "start-company-books"`, question "Can I start my company's books from what Companies House holds?". The answer says what the book takes from the register and what the customer adds. It says that nothing is filed, nothing is stored, and the authentication code is used once.
- **Scene script.** Create `videos/start-company-books.json` on the pattern of `videos/company-lookup.json`, with `environments` `["simulator"]` and the new page in `pages`. The scenes follow the six steps of AA31 and end in the DIYA-GL app with the package download.
- **Guide.** In `web/public/guide.page.js`, add `{ video: "start-company-books" }` to the Companies House journeys, after `{ video: "company-lookup" }`. Give the video the activity `start-company-books` in `web/public/videos/publish.json`.
- **Screenshots.** `npm run video:walkthrough`; then the `visual-review` skill, and the `ui-ux-pro-max` skill on the guide screenshots of this journey.
- **Static pages.** Run `npm run build:static-content`.
- **Tests.** `npx vitest run app/unit-tests/video/scriptSchema.test.js web/unit-tests`; `npm run video:embed-check`.
- **Class**: machine-only. **Repository**: submit. **Model**: Sonnet. **Size**: ~6 files.
