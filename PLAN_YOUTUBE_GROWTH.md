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
| YT6 | A pinned comment, end screens and cards on the top videos and the micro-entity video, pointing at the best-converting task page | YouTube Studio, through Claude in Chrome (operator, 2026-12-14) | machine-ask: the operator's browser and sign-in; a yes for each save |
| YT7 | `yt-analytics.readonly` added to the YouTube token, so traffic sources, watch time and card and end-screen clicks are measurable | `OAUTH_SCOPES` in `scripts/youtube-upload.js:86`, then `scripts/google-reconsent.js --token youtube` | code: machine; the consent: the operator; the new token in Secrets Manager: a prod write on the operator's yes; the old token is never revoked |

Delivery: YT1, YT2, YT5 and YT7's code are one cloud worker's batch on a branch from `main` and one pull request, beside fennel (no file in common with fennel's submit wave). YT3 and YT4 ride fennel's submit wave. YT6 runs after YT1 and YT2, so the end screens and the pinned comment carry the tagged task links.

## More views

Pending: the research the operator asked for on 2026-12-14 (how to get more views on YouTube, how to boost there, where else to post or boost). Related: `PLAN_BORROWED_AUDIENCES.md` (LKD1, BA1 to BA10) carries posts on LinkedIn, Hacker News, Reddit, Bluesky and Mastodon.

## Verification

- YT1: a YouTube arrival in `v_campaign_channels_daily` names its video in `utm_campaign`.
- YT2: the arrivals land on task pages; the landing-to-sign-in rate by video is readable.
- YT7: YouTube Analytics `reports.query` answers traffic sources and end-screen clicks for the channel.
