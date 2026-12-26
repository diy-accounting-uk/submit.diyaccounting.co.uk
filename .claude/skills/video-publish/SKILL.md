---
name: video-publish
description: "Publish the recorded product videos to the DIY Accounting Submit YouTube channel: fetch the recordings from their video-capture runs, check them, upload them unlisted with the stored credentials, and flip them public; carries the once-per-project console walk-through. Invoke when the operator asks to publish, re-publish or check the videos, or when a new recording needs to reach the channel."
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-41 Publish videos to the YouTube channel
- **Use when:** the operator asks to publish, re-publish or check the videos, or a recording is ready.
- **Does:** video-publish takes recordings from video-capture.yml runs to the DIY Accounting Submit YouTube channel. It checks them, uploads unlisted with the stored credentials, and flips them public, driven by videos/publish.json and scripts/youtube-upload.js.
- **Run:** `/video-publish`; `npm run video:publish`
- **Entry:** `.claude/skills/video-publish/SKILL.md`; `scripts/youtube-upload.js`
- **Files:** .claude/skills/video-publish/SKILL.md
- **Keywords:** video publish, youtube upload, unlisted to public, publish.json, youtube-upload.js, channel
- **Related:** DEV-40
@end-capability -->

# video-publish — from a video-capture run to the YouTube channel

**AWS credentials.** Reach for the next step only when the one before cannot answer: (1) a Submit API
or page with the operator token, (2) a GitHub Actions workflow, (3) the session profile
(`scripts/aws-session.sh`, then `--profile diya-submit-ci-session`), (4) the SSO profiles, last. Before the first AWS call, run `scripts/sso-check.sh`. It checks the
session profile through the CLI and a Node SDK client and prints one line: live or not live. When it
reports not live, run `scripts/aws-session.sh`. When an SSO profile
is needed and its login has expired, run `aws sso login --sso-session diyaccounting` as its own
command, then retry.

Channel: https://www.youtube.com/@DIYAccountingSubmit. Recordings come from
`video-capture.yml` (skill `site-video-capture`); this skill takes them from there to the
channel. The source of truth for what is published is `videos/publish.json`; the script is
`scripts/youtube-upload.js` (`npm run video:publish`).

Everything here runs from this machine or a workflow with no ids copied by hand. The one thing
Google gives no API for is creating an OAuth client, so that is a once-per-project console
pass (Step 2), after which the client and the channel owner's refresh token live in AWS
Secrets Manager and nothing prompts again.

## Step 1 — fetch the recordings

`videos/publish.json` names, per video, the `sourceRun` (a `video-capture.yml` run id), the
artifact name, and the local `videoFile` and `captionFile` paths under `target/videos/`.
Download each artifact to that path:

```bash
gh run download <sourceRun> -n <sourceArtifact> -D target/videos/<sourceArtifact>
```

Artifacts keep for 30 days. If a run has expired, record again with `site-video-capture`
(`gh workflow run video-capture.yml -f script=<id> -f environment-name=prod`) and put the new
run id in `publish.json` and `videos/PUBLISH.md`.

`target/` is wiped by `./mvnw clean`; fetch again if the files are gone.

## Step 1a — check every recording before it goes anywhere

Follow `site-video-capture` Step 4: read the stills (`stills/contact-sheet.png` and each
scene still) for developer chrome, debug panels, cookie banners or a black final frame, and
run `node scripts/check-video-timings.js target/videos/<artifact>/<id>.timeline.json`. A
scene that shows the developer panel means the capture script left developer mode on; fix
the runner, not the video.

The operator has accepted the yellow sandbox banner and HMRC's 2017 sandbox periods in the
VAT videos (2026-09-06). Anything else that looks like a test artefact stops the publish.

## Step 2 — the once-per-project console pass (operator)

Needed only if Secrets Manager has no `prod/submit/youtube/oauth_client`. Check first:

```bash
aws --profile diya-submit-prod secretsmanager describe-secret --secret-id prod/submit/youtube/oauth_client --query Name --output text
```

If it is missing, walk the operator through this, exactly. Google Cloud console,
https://console.cloud.google.com, project `diyaccounting-ga4`, signed in as the Google
account that owns the channel. The section is **Google Auth Platform** in the left menu
(Google moved it there from "APIs & Services, OAuth consent screen").

1. Left menu, **Google Auth Platform**, **Overview**. If there is a **Get started** button:
   App name `DIY Accounting Submit`, User support email: the operator's address, **Next**;
   Audience **External**, **Next**; Contact information: the operator's address, **Next**;
   agree, **Continue**, **Create**.
2. **Audience**: under **Test users**, **Add users**, the operator's own Google account,
   **Save**. The stored refresh tokens have outlived 7 days, which a Testing app's tokens do not,
   so read the publishing status on this page and do not assume it.
3. **Data Access**: **Add or remove scopes**, filter `youtube`, tick
   `.../auth/youtube.upload` and `.../auth/youtube.force-ssl`, **Update**, then **Save**.
4. **Clients**: **Create client**. Application type **Desktop app**, Name `youtube-upload`,
   **Create**.
5. On the **OAuth client created** dialog, **Download JSON**. (Dismissed it? The client is
   listed under OAuth 2.0 Client IDs; the download arrow is at the right of its row.) The file
   is `client_secret_….json` in Downloads. Nothing is copied.

Why not an API: Google blocks its own gcloud client for the YouTube scopes ("This app is
blocked"), and OAuth clients made through the IAP API are locked to IAP.

## Step 3 — store the client (AWS write: show the command, wait for "yes")

```bash
node scripts/youtube-upload.js --store-client ~/Downloads/client_secret_*.json
```

Writes the file to Secrets Manager `prod/submit/youtube/oauth_client` (submit-prod). The
operator can delete the download afterwards.

## Step 4 — first consent, and the check

```bash
npm run video:publish -- --check
```

With no stored refresh token this opens the consent page in the operator's browser (it also
prints the URL); the operator approves as the channel owner. Google can show
an "unverified app" screen for a sensitive scope; the operator continues through it as the
listed test user. The refresh token is stored as
`prod/submit/youtube/refresh_token` (an AWS write the script announces). `--check` then
prints the channel title and uploads nothing. Every later run reads the stored token and
never prompts.

## Step 5 — upload unlisted, review, then public

Store the chapters first, for a new video and for one that is recorded again:

```bash
node scripts/youtube-chapters.mjs
```

It reads the caption file of each entry that has one on this computer, and writes `chapters` into
`videos/publish.json`; the upload puts them in the description. It names each video that it leaves
as it is: one with "fewer than three chapters of ten seconds or more" has none on YouTube.

```bash
AWS_PROFILE=diya-submit-prod npm run video:publish
```

Uploads every entry with `publish: true` and no `videoId`, as **unlisted**, with the `.vtt`
captions attached, and writes each returned `videoId` into `videos/publish.json`, so a re-run
uploads only what is missing. Commit `publish.json` after a successful run (a `claude/*`
branch; it is JSON, not docs).

When the operator asked for the publish (a board row that says publish, or a message), that is
the approval: go straight on to `--public`, delete any video the new one replaces, and give the
public links once. Only when nobody asked for the publish, give the unlisted links once and wait
for the operator to say they watched them. Never repeat that ask in later reports. Then:

```bash
AWS_PROFILE=diya-submit-prod npm run video:publish -- --public
```

flips the uploaded entries to public.

Then build the walkthrough panels for the newly published ids and commit the result:

```bash
npm run video:walkthrough -- --id <video id> [--id <video id> ...]
```

It reads each id's capture artifact (downloading it with `gh run download` when
`target/videos/<sourceArtifact>/` is missing), writes a thumbnail and a full-size WebP per scene
under `web/public/videos/<id>/`, and writes the `walkthrough` array into `videos/publish.json` and
its `web/public/` copy. Commit the images and both manifests on a `claude/*` branch. The twistie
under the video on the site shows nothing until this is done.

Then rebuild the pages that copy a video's id, title, length or image size out of `publish.json`,
and commit them with the manifests. A new `videoId` without this rebuild fails the tests of the watch
page, and `publish-videos.yml` refuses to publish it:

```bash
node scripts/build-mtd-calendar.mjs
node scripts/build-filing-pages.mjs
node scripts/build-static-content.mjs
node scripts/build-marketing-site.mjs
node scripts/build-go-links.mjs
node scripts/build-watch-links.mjs
node scripts/build-welsh-pages.mjs
```

The Welsh build reports a calendar entry as missing and its old one as unused when the English
text names another video. Rename the old `[strings."<id>"]` entry and its `hash` to the new ones the
build prints, change the id inside its `cy` text, and run the build again until it prints
nothing. Gate: `npm run test:web-unit` (after `npm run bundle` in a worktree).

Then check the site embeds every public video:

```bash
AWS_PROFILE=diya-submit-prod npm run video:embed-check
```

The merge of a new `publish.json` to `main` puts the videos on the live site without a release:
`publish-videos.yml` waits for a release in progress to end, uploads the video files that differ and
runs this check on prod. To see what it would upload, run
`gh workflow run publish-videos.yml -f environment-name=prod`, which is a dry run.

Run the check after every publish. It lists
the channel's public uploads, loads `videos.html` and its area pages, and fails when a public
video is embedded nowhere, a manifest group has no area page, or oEmbed does not answer 200. An earlier recording of a
video is a NOTE line until it is unlisted. The check knows one from the git history of
`videos/publish.json`, so it needs a full clone and fails in a shallow one.
It applies the pages' listing rule: a video whose catalogue activity the site's environment does
not list is held back from the pages on purpose, and a public one is printed as a NOTE line, not
a failure. Fix a failure before the run is called done.

## Step 6 — check the declared status is what YouTube actually has

`videos/publish.json` declares the status every video should carry (`embeddable`,
`publicStatsViewable`, `selfDeclaredMadeForKids`, `license`); `videos.update` replaces the
whole status part on any write, so a partial update elsewhere can silently reset one of these
to its default. Check for drift, then fix it:

```bash
node scripts/youtube-upload.js --sync-status
node scripts/youtube-upload.js --sync-status --apply
```

The first command only prints a plan table of what differs, live versus declared; the second
writes the declared status to every video the plan found out of sync. Same credentials as
Step 4; nothing is written without `--apply`.

## Metadata rules

Titles under 70 characters. VAT and Companies House titles open with the question people search ("How to submit a VAT return under MTD | DIY Accounting Submit"); the others put the product name first ("DIY Accounting Submit: view your VAT
obligations"). A description never calls the product "free": it states the price (99p a month for VAT or Companies House) and names the free day pass. Income Tax has no price while `web/public/submit.catalogue.toml` leaves its activities out of prod: the description says that it is in the sandbox and that nothing in the video is a live filing. Descriptions: three to six plain sentences, say it is a real recording, link
https://submit.diyaccounting.co.uk, and say "sandbox" when the recording is one. Captions
and the transcript travel with the mp4 (WCAG SC 1.2.1). Prose follows `plain-prose`.

A recording that must not go up yet (a ci-only activity) stays `publish: false` with the
reason in `publish.json`.

## Re-publishing a changed recording

A new recording of an existing video is a new YouTube video, and the old one stays on the channel as
unlisted. Nothing is deleted.

1. Note the old YouTube id. Set the entry's `videoId` back to `null`, update `sourceRun`, and run Steps 1, 1a and 5.
2. Merge the new `publish.json` to `main`, and wait for the `publish-videos.yml` run that the merge starts.
3. Read its "Publish the videos" step. Go on only when it prints "The live videos/publish.json is the one that this run
   uploaded." Until then the live pages and `/watch/<id>` lead to the old recording.
4. Make the old recording unlisted (50 quota units):

```bash
AWS_PROFILE=diya-submit-prod node --input-type=module -e '
import { readFileSync } from "node:fs";
import { obtainAccessToken, setVideoStatus } from "./scripts/youtube-upload.js";
const { status, videos } = JSON.parse(readFileSync("videos/publish.json", "utf8"));
const videoId = process.argv[1];
if (videos.some((video) => video.videoId === videoId)) throw new Error(`${videoId} is a current recording`);
const declaredStatus = { ...status, privacyStatus: "unlisted" };
console.log(await setVideoStatus({ videoId, declaredStatus, privacyStatus: "unlisted", accessToken: await obtainAccessToken() }));
' -- <old YouTube id>
```

5. Run `AWS_PROFILE=diya-submit-prod npm run video:embed-check`. Between steps 3 and 4 it prints a NOTE for the old
   recording. The NOTE is gone now.
