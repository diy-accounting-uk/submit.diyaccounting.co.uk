<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: wave set `quartz`

## Operator assertions (verbatim, 2026-12-21)

> is there a portion of PLAN_GROWTH_YOUTUBE.md that you could get done in about 8 hours? (with /collab-loop )

> No this is seperate. I am asking about units of time for the youtube subset not for you to tangle it in ongoing work.

> build /wave-set YT19, YT20, YT21, YT11, YT4, YT3, YT13 and YT10

> why are these out: YT7 (your re-consent)., YT14 (Ads are off)., - YT24 (a lake read and translations).?

The answers to the set's questions:

> "What's this "now" business. You are making a wave set. You are not starting tasks from this waveset now." (on `videos/short-submit-return.json`, which NMK8 also changes)

> "Both repositories" (YT11's spreadsheets download page is in the set)

> "Keep both, point to new (Recommended)" (the portrait Shorts are new uploads; the 16:9 short videos stay public)

> "Yes, run it and write (Recommended)" (YT7's re-consent)

> "Yes to all of quartz's (Recommended)" (after the deploy, quartz's uploads go public and its syncs apply after each dry run, without a question each time)

> "Leave it out (Recommended)" (YT13's PSC verification video waits until prod lists that filing)

> "ask me questions and give me options for starting quartz"

> "Now; NMK8 records at once" (NMK8 records as soon as its pull request is on prod; its videos do not wait for quartz's caption, ask and end card)

> "Integrator alone (Recommended)" (one integrator worker runs each wave's gate; the gate is not split)

## Status

defined 2026-12-21; approved 2026-12-21 (the operator's start); pushed 2026-12-21: submit `claude/quartz-set` 8b86dc72c (the gated `edcce5b9e` with `main` merged), PR #988; spreadsheets `claude/quartz-set` 3699e1c82, PR #260. Next: the ci proofs of "The push", `/auto-merge`, the prod proofs. On `main` 2026-12-21: PR #988 merged as db7bf8fd2 (`/auto-merge`); ci proofs YT19 and YT11 passed on ci-set2 (private `1bd651a`); the prod deploy of db7bf8fd2 is run 50803070198. `google-apply.yml` on `main` (run 50803069710) reports "No changes": the playlist order is applied by `--sync-channel` after the deploy, so YT21's proof is that sync. Prod proofs passed on prod-db7bf8f (private 0d82f9d): YT19's 68 `/go/<id>` links, YT11's five task pages and the spreadsheets download page, and `video:embed-check` (50 of 50 playable). The six new videos and LOOK3's two were not offered by `video-capture.yml`; PR #989 adds them. Its remaining tasks YT3, YT4, YT10, YT21 and YT24 move to wave set quasar (`WAVE_SET_QUASAR.md`, operator 2026-12-21).

## The goal

All the work that can be done locally or on the cloud workers of `/collab-loop`, then one ci deployment and one prod deployment for each repository, in about 8 hours from the start to the published videos. Quartz gives the YouTube videos a call to action at the moment of the task, an end that leads to the next video, real portrait Shorts, new Companies House and VAT videos, thumbnails and translated titles, and it puts the videos on the task pages and the spreadsheets download page.

## The set

- **submit: 9 tasks of `PLAN_GROWTH_YOUTUBE.md`.** YT19, YT20 (the scene scripts; the watermark stays in Studio), YT21 (the scene scripts and `youtube.toml`; the end screens stay in Studio), YT11 (Submit's pages), YT4, YT3, YT13 (without the PSC verification video), YT10, YT24.
- **spreadsheets: 1 task.** YT11's part: the video on the download page.
- **Beside the set (no pull request):** YT14 done 2026-12-21 (`../private.diyaccounting.co.uk/strategy/marketing/YT14_KEYWORD_VOLUMES_2026-12-21.md`, private eb21c8c): the YT3 and YT13 titles take its volumes. YT7 done 2026-12-21 (PR #982; the baseline is `../private.diyaccounting.co.uk/strategy/marketing/YT7_ANALYTICS_BASELINE_2026-12-21.md`, private 019fbc1). YT14: the read-only Keyword Planner call (`npm run ads:forecast`, `infra/google/ads/ads-forecast.js`) for 30 Companies House and VAT terms, its result in `../private.diyaccounting.co.uk/strategy/marketing/`; it runs first, because its volumes choose the titles of the YT3 and YT13 videos.

Left out of quartz, with the reason:

| Task | Reason |
|---|---|
| YT6, YT12, YT18, YT20's watermark, YT21's end screens | YouTube Studio through Claude in Chrome, in a session the operator starts for it |
| YT8 | no work of its own: each video that quartz records gets its chapters in the publish |
| YT16, YT17 | the operator's posts and forms |
| YT22, YT23 | about 13 Opus scene scripts, a set of their own after quartz, so that they carry YT19 to YT21 |
| YT13's PSC verification video | prod does not list the PSC verification statement filing (operator, 2026-12-21) |

NMK8 (`PLAN_PRODUCT_VAT_NO_MANUAL_KEYING.md`, on `NEXT.md` in flight) is not in quartz. It changes `videos/short-submit-return.json` and the calendar's VAT video links, which quartz also changes: whichever lands second is built on the first.

## Waves

Each wave branch of a repository branches from the gated tip of the wave before it in the same repository; wave 1 branches from `origin/main` when the set starts.

### submit

**W1**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| engage | YT19, YT20, YT21 | Sonnet | `scripts/site-video-capture.js`, `videos/scene-script.schema.json`, the shared caption and end-card steps the scripts include, the `/go/<id>` redirects (a static page per video under `web/public/go/`, or the route the site already uses for short links; the batch reads which first), the first description link in `web/public/videos/publish.json`, the playlist order in `infra/google/gcp/youtube.toml`, `app/unit-tests/video/` |
| embeds | YT11 (Submit's part) | Sonnet | `web/public/widgets/video-walkthrough.js`, `web/public/confirmation-statement.html`, `micro-entity-accounts.html`, `small-company-accounts.html`, `dormant-company-accounts.html`, `company-accounts-by-software-from-april-2028.html`, `company-filing-deadlines.html`, the video row of `scripts/build-mtd-calendar.mjs` and `web/public/mtd-calendar.html`, `i18n/cy.toml` (its own entries) |

YT19's `/go/<id>` target is the task page of each video, with the video's `utm_campaign` (YT1's tag). YT20's ask follows the filed result and lasts 3 to 5 seconds. YT21's end card is 10 to 20 seconds with the slots of a YouTube end screen left clear, and one "Next: <video>" line at the last chapter.

State: gated 39bbbf407 (2026-12-21). Landings yt11 21d50efa6, engage b37435048, yt11-look e529db024, gate fix 39bbbf407 (signed from anvil's 3300edec0, 47519903e, 597468fff, 6a3ab233e). Gate on that tree: anvil's batch-check without docker (npm-test, mcp-test, browser-tests 2010 s, prettier, the eslint gates), helpBehaviour-simulator 2 passed, video and scripts vitest 4520 passed; laptop maven-verify 777 tests and spotless pass. NMK8's eight scene scripts (`assistant-vat-handoff`, `short-submit-return`, `submit-return`, `vat-from-books`, `vat-from-excel-company`, `vat-from-excel-self-employed`, `vat-hmrc-assist`, `view-return`) are left out of engage, and the integrator adds the steps to them after NMK8 is on `main`. ETA on prod: about 2026-12-21 13:00Z.

**W2**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| shorts | YT4 | Sonnet | the five `videos/short-*.json`; the portrait viewport in `scripts/site-video-capture.js` as its own commit (W1's engage owned the file) |
| new-videos | YT3, YT13 | Sonnet | new `videos/*.json`: two confirmation statement variants, accounts against the deadline, dormant accounts, company accounts through software before 1 April 2028, the VAT due date; titles from YT14's volumes |
| thumbs | YT10 | Sonnet | a thumbnail builder under `scripts/`, the images under `web/marketing/images/thumbnails/` (16:9, 1280 by 720, under 2 MB), a thumbnail map in its own file, `thumbnails.set` in `scripts/youtube-upload.js`, its unit tests |

Each new or changed script carries W1's caption, ask and end card. `videos/short-submit-return.json` follows NMK8 when NMK8 is on `main` first.

State: gated b3ac6afc0 (2026-12-21) on `claude/quartz-w02` (from W1's gated 39bbbf407) at b3ac6afc0, signed from anvil's chain to e82e5a15e (tree equal): YT10 a82ddf9b9, YT4 b37e9a574, the Companies House Check again fix 4cb1d8a09, main with NMK8 f2acd73a0 and its engagement steps 67c0ff77f, YT3 and YT13 f8c06a7af, the PSC Check again adf92176e, the waiting note eef4225b7, dusk's review fixes 97219e50d and b3ac6afc0. anvil's gate on e82e5a15e passed (batch-check without Maven and docker, browser tests 2077 s, helpBehaviour, companiesHouse and fileConfirmationStatement simulator suites, the Welsh proof 76 pages, 0 findings); the laptop's maven-verify (778 tests, BUILD SUCCESS) and spotless passed on b3ac6afc0.

**W3**

| Batch | Tasks, in order | Model | Files the batch owns |
|---|---|---|---|
| locale | YT24 | Sonnet | the `localizations` of `web/public/videos/publish.json`, from a lake read of `v_campaign_channels_daily` by CloudFront country (the laptop runs the read; the worker gets the countries) |
| look | the look wave | Sonnet | a trial recording on the simulator lane of one Short (portrait) and one new video (the caption, the ask, the end card); `visual-review` of YT11's pages at 1440, 390 and 320 pixels and of the thumbnails; `ui-ux-pro-max` on the task pages |

State: locale landed (YT24, 18d0a52db on `claude/quartz-w02`); the look wave builds on e82e5a15e: maple `look-recordings` (trial recordings and their visual review), dusk `look-pages` (screenshots, visual-review, ui-ux-pro-max).

### spreadsheets

**W1**

| Batch | Tasks | Model | Files the batch owns |
|---|---|---|---|
| download-video | YT11 (the download page) | Sonnet | `web/spreadsheets.diyaccounting.co.uk/public/download.html` and the product-to-video map beside `SUBMIT_STEPS_BY_PRODUCT`; BMN14 of `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` changes the same page and is not in quartz |

State: landed 2026-12-21 on spreadsheets `claude/quartz-w01` 3699e1c82 (`yt11-download` ffde0c0b0, `yt11-download-look` 3699e1c82; kelp's `npm test` GREEN on each; the look passed at 1440, 390 and 320). The gate is the set PR's CI.

## Gates

- Each submit wave branch: `scripts/batch-check.sh claude/quartz-w<nn>` (the integrator worker runs it without the docker build), `npx vitest run app/unit-tests/video/scriptSchema.test.js`, the browser tests of the pages a batch changes, `npm run build:welsh` and the Welsh proof for new strings. W1: `npm run test:helpBehaviour-simulator` for the embeds. W3: the trial recordings.
- The spreadsheets wave branch: `npm test` through the router, the download page's browser test with axe-core.
- The set branches: the same, once, on `claude/quartz-set` in each repository.

## The push

1. Push both set branches and open one pull request in each repository; they follow nothing in each other. `/watch`.
2. **ci proofs** (run without asking; the set's start approves them): YT19, each `/go/<id>` on the ci host answers a redirect to its task page with the video's `utm_campaign`; YT11, each task page on the ci host shows its video and it plays; YT11 (spreadsheets), the ci download page shows the product's video; YT21, `google-apply.yml` with `apply=false` plans only the playlist order.
3. Merge each through `/auto-merge` with `--merge`.
4. **prod proofs**: the same on prod; `AWS_PROFILE=diya-submit-prod npm run video:embed-check` finds every embedded video playable.

## After the deploy

- Record on `main` with `video-capture.yml` (`environment-name=simulator` for the Companies House videos): the five portrait Shorts and the five new videos.
- `npm run video:walkthrough` for each, `visual-review` on the frames.
- Upload the new videos public, and apply the syncs after their dry runs (operator, 2026-12-21: "Yes to all of quartz's"): the titles, descriptions and chapters, the thumbnails (YT10), the playlist order (YT21), the translated titles (YT24). Record each dry-run diff in `../private.diyaccounting.co.uk/engineering/submit/evidence/quartz/`.
- Point `publish.json`, the site embeds and the playlists at the new Shorts; the 16:9 short videos stay public.
- YT7's baseline: a YouTube Analytics `reports.query` by traffic source for the 28 days before the uploads, then again 28 days after (the plan's Verification).

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. W1 alone (the engagement steps and the embeds) is a useful prefix; W2's recordings then use it in the next set. Each repository falls back on its own.
