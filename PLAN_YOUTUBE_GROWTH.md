<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: YouTube growth

## Operator assertions (verbatim)

> Yesterday we had a sale from a visitor coming in via YouTube. What do we know about viewers of the YouTube videos specifically: What they watch? Which ones get referals? How we can ampkify this effect?

> Why only 1-5 and not 1-7 and could these run as a concurrent batch in 1 cloud session into a PR back to main without disrupting fennel?

> for youtube task 6.. claude in chrome. And I think we need a plan doc for these youtube changes before we start it. Also add to that plan and get back to me how we can get more views. How to boost at YouTube? Where else to post and/or boost?

## Status

Opened 2026-12-14. Planning: no task is boarded or started. The tasks start on the operator's word.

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
| YT10 | Phone verification, then a custom thumbnail per video (`thumbnails.set`) | YouTube Studio feature eligibility; `scripts/youtube-upload.js` | operator: the phone verification; machine: the images and the upload |
| YT11 | The matching video embedded on each task page (`confirmation-statement.html`, the accounts pages, `company-filing-deadlines.html`, `mtd-calendar.html`) and on the spreadsheets download pages | `web/public/*.html`, `web/public/widgets/video-walkthrough.js`, the spreadsheets site | machine; visual-review |
| YT12 | The related-video link on each portrait Short, to its long-form video | YouTube Studio, through Claude in Chrome | machine-ask; after YT4 |
| YT13 | New videos: company accounts through software before web filing closes on 1 April 2028, PSC verification with the confirmation statement, the VAT due date | `videos/*.json` | machine; rides YT3 |
| YT14 | Keyword Planner volumes for 30 Companies House and VAT terms, to choose YT8's titles and YT15's custom segment | `infra/google/ads/` (KeywordPlanIdeaService, read-only) | machine |
| YT15 | A paid in-feed Video views test: £105 at most (£5 a day for 21 days, target CPV £0.05), UK, three Companies House videos, keywords and a custom segment from YT14; stop on day 7 when CPV is over £0.10 or no video brings a landing; pass at 30 landings or more and £3.50 or less a landing | the Google Ads UI (the Ads API cannot create Video campaigns) | operator: the spend, the billing and the channel link; the campaign build through Claude in Chrome with a yes for each save; after YT1 |
| YT16 | A weekly sweep that drafts answers to Companies House and VAT questions on UK Business Forums, r/UKBusiness, r/smallbusinessuk and Mumsnet "Going it alone", each with one video link, under each forum's self-promotion rule (extends BA13) | `../private.diyaccounting.co.uk/strategy/marketing/` | machine: the drafts; operator: the posts |
| YT17 | The walkthrough URL added to each directory listing that has a video field | `../private.diyaccounting.co.uk/strategy/marketing/LISTINGS_SITTING.md` | operator, in the forms |
| YT18 | A/B tests of titles and thumbnails on the top three videos (Studio; eligibility not confirmed) | YouTube Studio, through Claude in Chrome | machine-ask; after YT8 and YT10 |

Delivery: YT1, YT2, YT5, YT7's code, YT8, YT9 and YT14 are one cloud worker's batch on a branch from `main` and one pull request, beside fennel (no file in common with fennel's submit wave). YT3, YT4, YT11 and YT13 ride fennel's submit wave (YT11 changes pages fennel's look wave reviews). YT10, YT15 and YT17 wait on the operator. YT6 runs after YT1 and YT2, so the end screens and the pinned comment carry the tagged task links.

## More views

Research 2026-12-14; each fact's source is the URL beside it.

1. **Search first.** YouTube ranks search on relevance (title, tags, description, content), engagement and quality (https://support.google.com/youtube/answer/16090438). The videos are how-to answers, so search-intent titles, chapters and captions (YT8, YT9) come first.
2. **Embed on our own pages.** Plays in our embeds count as views, and a visitor on a task page is already a buyer (YT11). It needs no operator hour.
3. **Real Shorts.** A Short is square or vertical and up to 3 minutes; a 16:9 video is not a Short (https://support.google.com/youtube/answer/15424877). YT4 records portrait and YT12 links each Short to its long video.
4. **Publish before the deadline peaks.** Upload time matters little for evergreen how-to (https://www.searchenginejournal.com/youtube-debunks-24-48-hour-upload-delay-recommendation/560613/). Publish each video 2 to 4 weeks before its deadline: Self Assessment 31 January; confirmation statement 14 days after the review date; accounts 9 months after the year end (31 December for a 31 March year end); VAT 1 month and 7 days after the period end. From 1 April 2028 company accounts go through software only (https://www.gov.uk/government/news/companies-house-to-bring-in-changes-to-accounts-filing-from-april-2028), a new search topic for 2027-28 (YT13).
5. **Paid boost on YouTube.** Studio's Promote targets only place, language, age, gender and interests, with no keywords (https://support.google.com/youtube/answer/12199105). A Google Ads Video views campaign in-feed shows in YouTube search and Watch Next and takes keywords and custom segments of Google searchers (https://support.google.com/google-ads/answer/13982458, https://support.google.com/google-ads/answer/9805516). Demand Gen needs 10 to 20 times the target cost per sale as its budget, too large now. YT15 is the £105 test.
6. **Other places, by expected sales per hour of the operator's effort.** Own pages and emails (YT11); directory listings with a video field (YT17); UK Business Forums, r/UKBusiness, r/smallbusinessuk and Mumsnet, answers only (YT16; https://ukbusinessforums.co.uk/code-of-conduct/); the paid test (YT15); UK sole-trader and limited-company Facebook groups by each admin's rules; the LinkedIn company page (LKD1 covers the group); Quora with disclosure; Microsoft Advertising video after the Google test; TikTok, Reels, Pinterest and X through BA10's vertical cuts only. AccountingWEB Any Answers forbids promotion, so read only. Google Business Profile does not take an online-only business (https://support.google.com/business/answer/13763036).
7. **Income Tax videos wait.** They show the sandbox, so a viewer cannot act on them yet.

## Verification

- YT1: a YouTube arrival in `v_campaign_channels_daily` names its video in `utm_campaign`.
- YT2: the arrivals land on task pages; the landing-to-sign-in rate by video is readable.
- YT7: YouTube Analytics `reports.query` answers traffic sources and end-screen clicks for the channel.
- YT11: the task pages carry their video; the channel's views rise in the 28 days after, read from YouTube Analytics (YT7).
- YT15: the Ads report's CPV, landings by `utm_campaign`, and Resident Ltd subscriptions with `acq_utm_source='youtube'`, against the pass rule in the task.
