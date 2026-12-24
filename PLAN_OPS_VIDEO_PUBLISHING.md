<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_OPS_VIDEO_PUBLISHING

A new recording of a video reaches both sites without a release of either.

Status: approved 2026-12-23. VPB1 to VPB4 are on prod since 2026-12-23 23:21Z (prod-d4b6282). VPB1 and VPB4 are proved there: all 74 published ids answer at `/watch/<id>`, and the list has `max-age=300`. EDG9's ten recordings are live since 2026-12-24 (PR #1003), and their old copies are unlisted. VPB3 is proved on prod: PR #1005 (2026-12-24) changed 600 video files, started `publish-videos.yml` and no release. That run sent the files and failed as it cleared the cache, with too many wildcards for CloudFront. The correction is on `main` (PR #1007, 2026-12-24), and its publish passed (run 51551126164). VPB2's last part, the embed check's rule for an earlier recording, is on `main` (PR #1008), and the publish of PR #1009 (run 51596457392) ran it: 60 videos, 60 playable. Every task of this plan is done. VPB5 is on prod since 2026-12-24 00:17Z (spreadsheets PR #269, 57c9bbe70): a live package of each kind links to `/watch/` and to no YouTube address.

## Operator assertions (verbatim)

> Also regarding the video's, how do we publish new versions? If it requires a release when there is a new video URL, I'd like to replace that with something that doesn't require a release, e.g. video URLs as github environment variables created and published as SSM parameters in the env deployment once, then after a smaller ci job to just updat the SSM parameters with new gh values. (that was my first idea, please investigate best practice). (operator, 2026-12-23)

> And yes do this: "What I recommend:
> 1. Keep the list in git, and add a small job that checks it and uploads only the video files to the live site, in a few minutes.
> 2. Stop video-only changes from starting a full release. The next full release carries the same list, so nothing is undone.
> 3. Give each video a permanent address of ours, such as /watch/submit-return, that opens the current recording. Both sites link to that, so a new recording changes no pages.
> 4. Give the list a short cache time; it has none set now.
>
> I'd build this before the eight re-recordings, so they're the first to use it." (operator, 2026-12-23)

> "3. Move the videos to their own track." (operator, 2026-12-23)

## How a video reaches the sites today

1. `videos/publish.json` holds 74 videos: 1.18 MB of ids, titles, chapters, captions, walkthrough frames and translations. `scripts/copy-videos-manifest.js` copies it to `web/public/videos/publish.json`.
2. YouTube gives each upload a new id. It cannot replace the file behind an id.
3. The video pages, the guide and the "Watch this part" panels read `/videos/publish.json` when they load.
4. A push that changes `web/public/**` starts `deploy.yml`, so a new id costs a full release.
5. Some pages hold an id in their HTML: `mtd-calendar.html` and its Welsh page, seven filing pages, `plugins/diya-submit-chatgpt/plugin.json`, and nine files of the spreadsheets site. `publish-content.mjs` also writes the videos into the built video pages for readers without JavaScript.
6. The served list has no `Cache-Control` header.

## Design

- **The list stays in git.** A browser cannot read SSM, one SSM value holds 8 KB at most, and one GitHub variable holds 48 KB. In git, each change has a review and a history.
- **`/watch/<video id>`**, where the id is the name in `publish.json` (such as `submit-return`), opens the current recording on YouTube. It works as `/go/<id>` does: the edge's page router and the local server answer each `/watch/<id>` with one page, and that page's script sends the reader on. A reader without JavaScript gets the list of links. `?t=<seconds>` goes through to YouTube. An unknown id leads to `videos.html`.
- **The light publish** renders the video files from `main` as `publish-content.mjs` does in a release, and uploads that closed list of files to the bucket of the live deployment. It touches no other file.
- **A release in progress** already carries `main`'s list. The light publish waits for a `deploy.yml` run on `main` to end, then reads which deployment is live.

## Tasks

| Task | Repository | What | After |
|---|---|---|---|
| VPB1 | submit | `/watch/<id>`: the page, its builder, the page router, the local server, tests | |
| VPB2 | submit | The light publish: a script and `publish-videos.yml` | VPB1 |
| VPB3 | submit | A change of video files alone starts no release; its pull request runs only the checks that it can reach | VPB2 |
| VPB4 | submit | Submit's pages and the plugin link to `/watch/<id>`; the list has a cache time of 5 minutes | VPB1 |
| VPB5 | spreadsheets | The spreadsheets pages and diya-gl.co.uk link to `/watch/<id>` | VPB1 on prod |

- [x] **VPB1. A permanent address for each video.** **Paths**: `scripts/build-go-links.mjs` and `web/public/lib/go-link.js` are the pattern; `app/functions/edge/pageRouter.js` (CloudFront limits a function to 10 KB, so read the built size), `PageRouterFunctionCode.java`, `app/bin/server.js`. **Proof**: for each published video the page's link is its `videoId`; a reader with and without JavaScript reaches it; `t` goes through; an unknown id leads to `videos.html`; an id that is not in the list never becomes an address on another site. **Model**: Opus. **Size**: ~10 files.
- [x] **VPB2. The light publish.** `scripts/publish-videos.mjs` takes an environment. It checks that the two copies of the list are equal and that each published video has its id and its frames, renders the pages with `publishContent`, uploads the closed list of files (`videos/**`, `videos.html`, the `videos-*.html` pages and their Welsh pages, `watch/index.html`, `go/index.html`), and invalidates only those paths. It deletes nothing. `publish-videos.yml` runs it on a push to `main` that changes a video file, and by hand with a dry run that prints the list. It uses the role and the environment that the release's own upload uses, and adds no permission that role lacks. After the upload it reads the live list back and compares it. `video-embed-check.js` then runs. **Proof**: unit tests of the file list and the refusals; a dry run against ci; the first real run is EDG9's. **Model**: Opus. **Size**: ~6 files.
- [x] **VPB3. A video change starts no release.** `deploy.yml`'s push filter leaves out the files of VPB2's list. A push that also changes another file still starts one. The nightly run stays. One list serves the filter and the script, or a test compares them. `test.yml` runs the manifest, page and Welsh tests for such a change and skips the Java, browser and simulator tiers. **Proof**: a test of the filter against sample changes. **Model**: Sonnet. **Size**: ~4 files.
- [x] **VPB4. Submit's own links, and the cache time.** `build-mtd-calendar.mjs`, `build-filing-pages.mjs`, `build-marketing-site.mjs` and `plugins/diya-submit-chatgpt/plugin.json` write `/watch/<id>`; the Welsh entries follow. A structured-data block that needs YouTube's own address keeps it, and only on a page that VPB2 publishes. `/videos/publish.json` answers `Cache-Control: max-age=300` from a release and from the light publish. **Proof**: a test finds no YouTube id in a page outside VPB2's list; the header is read on ci. **Model**: Sonnet. **Size**: ~12 files.
- [x] **VPB5. The spreadsheets site's links.** `guides/help-videos.json`, the VAT article, `app/lib/help-page.js`, `app/bin/build-manuals.js`, `app/lib/product-pages.js`, `download-submit-step.js` and diya-gl.co.uk's `index.html` name a video by its id in Submit's list and link to `https://submit.diyaccounting.co.uk/watch/<id>`. A page that plays a video in place (BMN10) reads its YouTube id from the course's own list. **Proof**: a test finds no YouTube id in a link; each address answers on prod. **Model**: Sonnet. **Size**: ~12 files.

## The video track

It runs beside solstice and holds none of its releases.

1. **The course videos (BMN8's recordings).** The ladder workbooks come from the new diya-gl, built from the set's branch. Unit K's journal lesson gains its last step, each script runs once without narration, then `video-capture.yml` records the four on GitHub, then `visual-review`.
2. **VPB1 to VPB4** ride solstice's second Submit pull request when they are ready with it, and otherwise have their own.
3. **EDG9**: the eight videos of the Accounting area and the VAT form, recorded on prod after Submit's first solstice release, and published by VPB2.
4. **BMN9** (`NEXT.md`, after BMN8): 27 uploads. YouTube allows 100 uploads a day. Captions cost 400 of the day's 10,000 units for each video, so the uploads take two days (read 2026-12-23, https://developers.google.com/youtube/v3/determine_quota_cost).
5. **BMN10** (`NEXT.md`, after BMN9): the course pages with their videos.
6. **TD62, item 5**: the two server videos.

## Follow-up

- The served list also carries the translations and the local file paths, which no page reads: about half of its size. The served copy can hold only what a page reads. Take it after VPB4.
- From the review of the light publish (`../private.diyaccounting.co.uk/engineering/submit/evidence/solstice/review-video-publish.md`): a file of another type under `web/public/videos/` waits for the nightly release and turns each light publish red until then (7); a prod release from another branch is not waited for (8); GitHub reads the first 3,000 changed files of a push for a path filter (12).
- From the second part of that review: a second release of one ci set shows the list before its frames for the length of the upload (16); the ChatGPT plugin goes for review only after `/watch/` is on prod, because its demo address answers from then (17).
- From the review of the fixes (`../private.diyaccounting.co.uk/engineering/submit/evidence/solstice/review-video-fixes.md`): a word such as `Node.js` in a title or a caption stops the light publish with a wrong message, so read addresses from attributes, styles and scripts alone; and when only the list changes, compare the scripts that read it. Take the second one before the served list changes its shape.
