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

Opened 2026-12-14. The quick wins YT1, YT2, YT5, YT8, YT24's mechanism and YT7's code build on flint as one pull request from `main` (YTQ1 on `NEXT.md`); after it merges, YT20's watermark, the end screens (YT6, YT21) and the pinned comments run through Claude in Chrome (operator, 2026-12-14). YT9's caption tracks are on 56 of the 57 videos already. No paid promotion (operator, 2026-12-14). The other tasks wait on the operator's word.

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
| YT1 | Each description link carries `utm_campaign=<publish.json id>`; push with the metadata sync | `scripts/youtube-upload.js` (`resolveDescription`), `videos/publish.json` | machine; the sync to the live channel on the operator's yes |
| YT2 | Each Companies House and VAT video links to its task page, not `/` | `videos/publish.json` | machine; the sync as YT1 |
| YT3 | New Companies House videos: confirmation statement variants, accounts against the deadline, dormant accounts | new `videos/*.json`, the video registry entries | machine; rides fennel's submit wave (shares the registry files with the VXL tasks) |
| YT4 | The shorts recorded portrait so YouTube shows them as Shorts | `videos/short-*.json`, `scripts/site-video-capture.js`, `videos/scene-script.schema.json` | machine; rides fennel's submit wave (fennel changes the capture script and the schema) |
| YT5 | The channel description with tagged links, and one playlist per family (Companies House, VAT, spreadsheets) | `infra/google/gcp/youtube.toml`, a script on the `force-ssl` scope | machine; the write to the channel on the operator's yes |
| YT6 | A pinned comment with the tagged task link, and end screens and cards to the next video, the family playlist and Subscribe, on the top videos and the micro-entity video. An end-screen or card link to a website needs the YouTube Partner Programme (500 subscribers, 3,000 watch hours; https://support.google.com/youtube/answer/6388789), so website links stay in the description and the pinned comment | YouTube Studio, through Claude in Chrome (operator, 2026-12-14) | machine-ask: the operator's browser and sign-in; a yes for each save |
| YT7 | `yt-analytics.readonly` added to the YouTube token, so traffic sources, watch time and card and end-screen clicks are measurable | `OAUTH_SCOPES` in `scripts/youtube-upload.js:86`, then `scripts/google-reconsent.js --token youtube` | code: machine; the consent: the operator; the new token in Secrets Manager: a prod write on the operator's yes; the old token is never revoked |
| YT8 | Titles that start with the task as people search it, then the body and the year; descriptions with chapters from the scene times; tags; on all 55 videos | `videos/publish.json`, `scripts/youtube-upload.js` | machine; the sync on the operator's yes |
| YT9 | A caption track from each scene script's narration (`captions.insert`, 400 quota units each, so 55 videos over 3 days) | `scripts/youtube-upload.js`, `videos/*.json` | machine; the sync on the operator's yes |
| YT10 | A custom thumbnail per video (`thumbnails.set`; 16:9 JPG or PNG, at least 640 pixels wide, under 50 MB) | `scripts/youtube-upload.js`, the images | machine; intermediate and advanced features are Enabled in YouTube Studio's Feature eligibility (operator's screenshot, 2026-12-14) |
| YT11 | The matching video embedded on each task page (`confirmation-statement.html`, the accounts pages, `company-filing-deadlines.html`, `mtd-calendar.html`) and on the spreadsheets download pages | `web/public/*.html`, `web/public/widgets/video-walkthrough.js`, the spreadsheets site | machine; visual-review |
| YT12 | The related-video link on each portrait Short, to its long-form video | YouTube Studio, through Claude in Chrome | machine-ask; after YT4 |
| YT13 | New videos: company accounts through software before web filing closes on 1 April 2028, PSC verification with the confirmation statement, the VAT due date | `videos/*.json` | machine; rides YT3 |
| YT14 | Keyword Planner volumes for 30 Companies House and VAT terms, to choose YT8's titles | `infra/google/ads/` (KeywordPlanIdeaService, read-only) | machine |
| YT16 | A weekly sweep that drafts answers to Companies House and VAT questions on UK Business Forums, r/UKBusiness, r/smallbusinessuk and Mumsnet "Going it alone", each with one video link, under each forum's self-promotion rule (extends BA13) | `../private.diyaccounting.co.uk/strategy/marketing/` | machine: the drafts; operator: the posts |
| YT17 | The walkthrough URL on each directory listing whose free profile takes a video. Done on Capterra (submit a VAT return, MR6N_sTIQHA) and GetApp (MR6N_sTIQHA, OExNkU6FYOE, QcUw4ohqQ_I), saved in my.G2 2026-12-14; each needs at least one video to stay published. G2's free profile takes none ("Add Videos" is under "UNLOCK WITH STARTER"); Software Advice has no Videos tab. Remaining: TrustRadius, after its profile exists (it needs the LinkedIn company page) | `../private.diyaccounting.co.uk/strategy/marketing/LISTINGS_SITTING.md`; `web/marketing/marketing.toml` (G2 live at https://www.g2.com/products/diy-accounting-submit/reviews, in YTQ1's pull request) | operator, in the forms |
| YT18 | A/B tests of titles and thumbnails on the top three videos (Studio; "A/B Testing of titles and thumbnails" is listed under the channel's Enabled advanced features, operator's screenshot 2026-12-14) | YouTube Studio, through Claude in Chrome | machine-ask; after YT8 and YT10 |
| YT19 | A call to action at the moment the action starts: an on-screen caption "Do this now: submit.diyaccounting.co.uk/go/<video id>", the same link first in the description, and a narrated "the link is below"; `/go/<id>` redirects to the task page with the video's `utm_campaign` | the scene scripts' step `caption`, `videos/publish.json`, a redirect per video on Submit's site | machine |
| YT20 | One ask at the end, after the task is done: "If this helped, subscribe for the next filing", 3 to 5 seconds; the channel's subscribe watermark on every video | the scene scripts; YouTube Studio branding, through Claude in Chrome | machine; machine-ask for the watermark |
| YT21 | An end card of 10 to 20 seconds laid out for the end-screen slots (the next video on the path, the path's playlist, Subscribe), and one lower-third "Next: <video>" at the last chapter; playlists ordered as paths | the scene scripts, `infra/google/gcp/youtube.toml` (playlists); end screens in YouTube Studio, through Claude in Chrome | machine; machine-ask for the end screens |
| YT22 | The bookkeeping course as a video series: one video per lesson of MAN22 on the cheese shop ladder (L1 to L8), each ending on the live filing of that transaction in Submit (the VAT return on L3 and L6, the accounts and the Company Tax Return on L5 to L7); the series is "mapped to AAT learning outcomes", with no AAT logo and no claim of AAT's approval | new `videos/*.json`, a playlist per level | machine; after MAN22 and MAN21 |
| YT23 | "How to <task> in the UK, from scratch, with DIY Accounting": the records typed into a DIYA-GL book in the browser (no account), then the filing in Submit with the pass or bundle it needs; one video per task (a VAT return, a confirmation statement, micro-entity accounts, a Company Tax Return, a Self Assessment), each chaptered and cut into Shorts | new `videos/*.json`, `videos/publish.json` | machine; the filing steps on the simulator, the live filing only as the operator's own |
| YT24 | Titles and descriptions in the languages of the site's non-UK visitors, read from the lake first (`v_campaign_channels_daily`, CloudFront country), through the Data API's `localizations` | `videos/publish.json`, `scripts/youtube-upload.js` | machine; the sync on the operator's yes |

Delivery: YT1, YT2, YT5, YT7's code, YT8, YT9, YT14 and YT24 are one cloud worker's batch on a branch from `main` and one pull request, beside fennel (no file in common with fennel's submit wave). YT3, YT4, YT11, YT13, YT19, YT20 and YT21's scene-script parts ride fennel's submit wave; YT22 follows MAN22 and MAN21 in submit 2; YT23 is the next set's (YT11 changes pages fennel's look wave reviews). YT17 is done in the listings sitting (`LISTINGS_SITTING.md` names each video field). YT6 runs after YT1 and YT2, so the end screens and the pinned comment carry the tagged task links.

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
