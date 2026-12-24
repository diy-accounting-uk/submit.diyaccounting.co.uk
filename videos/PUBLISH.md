<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Publishing the demo videos

`videos/publish.json` holds the title, description, tags and caption file for each demo
video, read by `scripts/youtube-upload.js`. Every entry in it is the source of truth for what
is on the channel; the entries with a `videoId` are uploaded and the rest wait for a recording.

`hmrc-authorise` is the canonical HMRC access video. The VAT and Income Tax videos speed
through that step and point to it, and their descriptions carry `{{video:hmrc-authorise}}`,
which the upload and `--sync-metadata` fill with `https://youtu.be/<its videoId>`. A video with
that link uploads after `hmrc-authorise`, and both commands stop with a named error while it has
no `videoId`.

## What the upload and the syncs add to an entry

| Field | What `scripts/youtube-upload.js` does with it |
| --- | --- |
| `description` | Each link to submit.diyaccounting.co.uk, spreadsheets.diyaccounting.co.uk and diya-gl.co.uk gets `utm_source=youtube&utm_medium=video&utm_campaign=<the entry's id>`, in place of any utm parameter it has. The first line, `Do this now: https://submit.diyaccounting.co.uk/go/<id>`, stays as written: `/go/<id>` adds the tag itself. |
| `landingPath` | The first Submit link in the description goes to this page under `web/public`, such as `/confirmation-statement.html`. Without it the link stays as written. |
| `chapters` | `[{ "startSeconds", "label" }]`, written by `node scripts/youtube-chapters.mjs` from the caption file and the scene script's `chapter` labels where the caption file is present. They replace the description's typed chapter lines. |
| `tags` | Sent as the video's tags. An entry without tags keeps the live ones. |
| `localizations` | Optional, `{ "<language>": { "title", "description" } }`, sent as the video's translations; the default language is en-GB. |

`--sync-channel` plans the channel description and the playlists that
`infra/google/gcp/youtube.toml` declares, one per family. Each playlist's `path` lists its
videos' ids in the order a person does the tasks; the sync adds, removes and moves the live items
to match it. The same paths give each recording its "Next:" line and end card
(`scripts/lib/video/paths.js`). Its links carry `utm_campaign=channel`. `--apply` writes them.

## Lesson parts of the course videos

`videos/lessons/parts.json` lists one video for each lesson of the bookkeeping course. It has the
shape of `publish.json`, and its status says unlisted. The site reads `publish.json` alone, so no page,
check, playlist or thumbnail sees a part. Cut the parts from each course recording, then upload them:

```bash
node scripts/video-lesson-parts.mjs target/videos/course-h-618-3583
npm run video:publish -- --list videos/lessons/parts.json --limit 19
```

The folder that the cutter takes has the script's name. `--limit` holds the rest for another day: a
caption upload costs 400 of the day's 10,000 quota units. A run writes each id into `parts.json` and
uploads only what has none. `--public`, `--sync-channel` and `--sync-thumbnails` refuse the list. A
part whose caption upload failed gets it with
`--list videos/lessons/parts.json --caption-only <lesson id>`.

## Steps

1. **Download the recordings** named in `publish.json` (the mp4s live under gitignored
   `target/videos/`, so fetch them again). Per entry, take its `sourceRun` and `sourceArtifact`:
   ```bash
   gh run download <sourceRun> -n <sourceArtifact> -D target/videos/<sourceArtifact>
   ```
2. **Create an OAuth client, once, in the Google Cloud console** (project `diyaccounting-ga4`,
   signed in as the channel owner). Google blocks gcloud's own client from asking for YouTube
   scopes, and a client created through the IAP API is locked to IAP, so this project needs
   its own. The section is **Google Auth Platform** in the left menu:
   - **Overview**: if there is a **Get started** button, App name `DIY Accounting Submit`, your
     support email, Audience **External**, your contact email, agree, **Create**.
   - **Audience**: under **Test users**, **Add users**, your own Google account, **Save**. The
     refresh tokens here have outlived 7 days, which a Testing app's tokens do not, so read the
     publishing status on this page and do not assume it.
   - **Data Access**: **Add or remove scopes**, filter `youtube`, tick `.../auth/youtube.upload`
     and `.../auth/youtube.force-ssl`, **Update**, **Save**.
   - **Clients**: **Create client**, Application type **Desktop app**, Name `youtube-upload`,
     **Create**, then **Download JSON** on the "OAuth client created" dialog (or the download
     arrow on the client's row). Leave the file in Downloads; nothing is copied.
   The full walk-through, with what each screen shows, is `.claude/skills/video-publish/SKILL.md`.
3. **Store the downloaded client, then check the credential works**, without uploading
   anything (the shell expands the glob):
   ```bash
   node scripts/youtube-upload.js --store-client ~/Downloads/client_secret_*.json
   npm run video:publish -- --check
   ```
   `--store-client` writes the client id and secret into AWS Secrets Manager and prints the
   secret name — the downloaded JSON file can then be deleted. `--check` opens a browser once
   for consent (the loopback flow for Desktop clients), stores a refresh token in Secrets
   Manager for later runs, and prints the signed-in channel's title. `x-goog-user-project`
   carries `youtube.googleapis.com` quota to the `diyaccounting-ga4` Google Cloud project on
   every request (override with `GOOGLE_CLOUD_QUOTA_PROJECT` if needed).
4. **Run the upload**:
   ```bash
   npm run video:publish
   ```
   Uploads are unlisted by default. The script writes each returned video id into
   `videos/publish.json`, so a re-run only uploads what's still missing.
5. **Review the unlisted videos**, then re-run with `--public` to publish them:
   ```bash
   npm run video:publish -- --public
   ```
