#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-93 Publish demo videos to YouTube
// - **Use when:** a recorded demo video is ready to upload to YouTube, unlisted or public, or its manifest needs syncing.
// - **Does:** youtube-upload.js uploads a local video file to YouTube, unlisted or public. It reads title, description, tags, landing page, chapters, translations and caption file per video from videos/publish.json, documented in videos/PUBLISH.md, and uses selectPendingUploads to skip videos already published. Each description link to our sites carries utm_campaign=<the video's id>. --list takes another manifest, such as the unlisted lesson parts of videos/lessons/parts.json, and --limit bounds one run's uploads. --sync-metadata plans and writes the snippet and translations; --sync-channel plans and writes the channel description and the family playlists of infra/google/gcp/youtube.toml. youtube-chapters.mjs stores each video's chapters from its caption file. copy-videos-manifest.js keeps the video manifest in sync between source and destination directories.
// - **Run:** `npm run video:publish`; `npm run video:publish -- --list videos/lessons/parts.json --limit <n>`; `npm run video:publish -- --public`; `npm run video:publish -- --check`; `node scripts/youtube-upload.js --sync-metadata`; `node scripts/youtube-upload.js --sync-channel`; `node scripts/youtube-chapters.mjs --check`; `npm run videos:manifest`; `npm run video:stale`; `npm run video:stale -- --dispatch`
// - **Entry:** `scripts/youtube-upload.js`; `scripts/youtube-chapters.mjs`; `scripts/copy-videos-manifest.js`; `scripts/video-stale.js`
// - **Files:** scripts/youtube-upload.js, scripts/youtube-chapters.mjs, scripts/lib/video/youtubeMetadata.js, scripts/video-stale.js, scripts/lib/video/pipelineVersion.js, app/unit-tests/video/pipelineVersion.test.js, app/unit-tests/scripts/youtubeUploads.test.js, app/unit-tests/scripts/youtubeLessonParts.test.js, videos/lessons/parts.json, app/unit-tests/scripts/youtubeTokens.test.js, app/unit-tests/scripts/youtubeStatusSync.test.js, app/unit-tests/scripts/youtubeMetadataSync.test.js, app/unit-tests/scripts/youtubeCaptions.test.js, app/unit-tests/scripts/youtubeChannelSync.test.js, app/unit-tests/scripts/youtubeThumbnails.test.js, app/unit-tests/video/youtubeMetadata.test.js, scripts/copy-videos-manifest.js, videos/PUBLISH.md, web/unit-tests/videos-manifest.test.js
// - **Keywords:** youtube upload, publish video, unlisted, public video, publish.json, video manifest, pipelineVersion, stale video, re-record, utm_campaign, youtube chapters, playlists, channel description, localizations
// - **Related:** OPS-88, OPS-94
// @end-capability

//
// Upload the videos drafted in videos/publish.json to https://www.youtube.com/@DIYAccountingSubmit.
//
// Usage: node scripts/youtube-upload.js [--check] [--public] [--client-file <path>] [--list <path>] [--limit <n>]
//        node scripts/youtube-upload.js --store-client <path>
//        node scripts/youtube-upload.js --sync-status [--apply]
//        node scripts/youtube-upload.js --sync-metadata [--apply]
//        node scripts/youtube-upload.js --sync-channel [--apply]
//        node scripts/youtube-upload.js --sync-thumbnails [--apply]
//        node scripts/youtube-upload.js --caption-only <id>[,<id>...]
//        node scripts/youtube-upload.js --help
// USAGE holds these lines; an option not among them stops the run before it reads a credential.
//
// Credentials come from an OAuth client of our own (type Desktop app), created once in the
// Google Cloud console — see videos/PUBLISH.md. Google blocks gcloud's own OAuth client from
// requesting YouTube scopes, and a client created through the IAP API is locked to IAP, so this
// project needs its own.
//
// The client's id and secret (the JSON file the console downloads, shaped
// {"installed": {"client_id", "client_secret", ...}}) come from one of two places:
//   --client-file <path>   reads that JSON file directly
//   (no flag)               reads it from AWS Secrets Manager secret prod/submit/youtube/oauth_client
//                            in the submit-prod account
//
// --store-client <path> reads the downloaded JSON and writes it to that secret (creating it if
// it doesn't exist yet), then exits. That is the only way the client id and secret reach AWS —
// no id is ever typed or copied by hand.
//
// The first run (or any run after the stored refresh token secret is deleted) opens a browser
// for consent via the OAuth loopback flow: a local HTTP server on a free port receives the
// authorization code, exchanges it for tokens with access_type=offline and prompt=consent, and
// stores the refresh token in Secrets Manager secret prod/submit/youtube/refresh_token. Every
// later run reads that secret and never prompts.
//
// The YouTube Data API bills quota to a Google Cloud project with youtube.googleapis.com
// enabled, so every request here carries an x-goog-user-project header naming that project -
// default diyaccounting-ga4, overridable with the GOOGLE_CLOUD_QUOTA_PROJECT env var.
//
// --list names another manifest of the same shape in place of videos/publish.json, such as
// videos/lessons/parts.json. The site reads videos/publish.json alone, so no page, check, playlist or
// thumbnail sees an entry of another list. Its video ids are written back into that file. Such a list
// must declare the privacy status unlisted, and --public, --sync-channel and --sync-thumbnails refuse it.
//
// --limit uploads at most that many waiting entries, so that a day's quota is not passed part-way.
//
// --check obtains a token, looks up the signed-in channel and prints its title, without
// uploading anything. It's the first thing to run after consent, to prove the credential works.
//
// Uploads are unlisted. --public uploads nothing: it switches the videos already uploaded to public,
// whatever entries are still waiting for an upload.
// Re-running is safe: an entry that already carries a videoId is skipped, and so is an entry with no
// sourceRun, whose recording has not been made yet.
//
// --sync-status compares the status videos/publish.json declares (embeddable,
// publicStatsViewable, selfDeclaredMadeForKids, license) against what YouTube actually has
// recorded for every entry with a videoId, and prints the differences. Nothing is written
// until --apply is also given.
//
// --sync-metadata does the same for the title, description, tags, default language and
// translations in videos/publish.json against YouTube's snippet and localizations. A write sends
// them with the live video's own categoryId, because videos.update replaces the whole snippet.
//
// --sync-channel does the same for the channel description and the playlists that
// infra/google/gcp/youtube.toml declares: one playlist per family, its videos in the order of
// its path. Nothing is written until --apply is also given.

//
// --sync-thumbnails lists the custom thumbnail of every entry with a videoId that
// web/marketing/thumbnails.json maps to an image (scripts/build-video-thumbnails.mjs makes them).
// YouTube does not say which image a video carries, so every listed image is sent again with
// thumbnails.set when --apply is also given.
//
// --caption-only uploads the caption file of each named entry to the video id already recorded
// for it, and prints one line per entry. It uploads no video and does not change
// videos/publish.json. An entry without a recorded videoId or without a caption file is refused.

import fs from "fs";
import path from "path";
import http from "node:http";
import net from "node:net";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "url";
import TOML from "@iarna/toml";
import { OAuth2Client } from "google-auth-library";
import { SecretsManagerClient, GetSecretValueCommand, UpdateSecretCommand, CreateSecretCommand } from "@aws-sdk/client-secrets-manager";
import { copyVideosManifest } from "./copy-videos-manifest.js";
import { readPipelineVersion } from "./lib/video/pipelineVersion.js";
import { chapterLinesOf, tagOwnSiteLinks, withLandingPath, withoutChapterLines } from "./lib/video/youtubeMetadata.js";
import { playlistsOf } from "./lib/video/paths.js";

export const PUBLISH_LIST_PATH = path.resolve("videos/publish.json");
export const CONFIG_PATH = "infra/google/gcp/youtube.toml";

export const OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

// The language every title and description is written in; a translation is a localization.
export const DEFAULT_LANGUAGE = "en-GB";
// The campaign tag of the links in the channel description.
export const CHANNEL_CAMPAIGN = "channel";

/**
 * Parse infra/google/gcp/youtube.toml's content.
 *
 * @param {string} tomlString
 * @returns {{channelHandle: string, quotaProject: string, clientSecretName: string, refreshTokenSecretName: string,
 *   channelDescription: string|null, playlists: Array<{key: string, title: string, description: string, path: string[]}>}}
 */
export function parseConfig(tomlString) {
  const parsed = TOML.parse(tomlString);
  const channelHandle = parsed.channel?.handle;
  const quotaProject = parsed.channel?.quota_project;
  const clientSecretName = parsed.secrets?.oauth_client;
  const refreshTokenSecretName = parsed.secrets?.refresh_token;
  if (!channelHandle || !quotaProject || !clientSecretName || !refreshTokenSecretName) {
    throw new Error("youtube.toml is missing [channel].handle, [channel].quota_project, [secrets].oauth_client or [secrets].refresh_token");
  }
  const playlists = playlistsOf(parsed);
  const channelDescription = parsed.channel?.description ?? null;
  return { channelHandle, quotaProject, clientSecretName, refreshTokenSecretName, channelDescription, playlists };
}

export function loadConfigFromRoot() {
  const filePath = path.join(process.cwd(), CONFIG_PATH);
  return parseConfig(fs.readFileSync(filePath, "utf-8"));
}

const config = loadConfigFromRoot();

export const CHANNEL_HANDLE = config.channelHandle;
export const CLIENT_SECRET_NAME = config.clientSecretName;
export const REFRESH_TOKEN_SECRET_NAME = config.refreshTokenSecretName;
export const DEFAULT_QUOTA_PROJECT = config.quotaProject;
export const CHANNEL_DESCRIPTION = config.channelDescription;
export const PLAYLISTS = config.playlists;

const CHANNELS_ENDPOINT = "https://www.googleapis.com/youtube/v3/channels";
const VIDEOS_ENDPOINT = "https://www.googleapis.com/youtube/v3/videos";
const UPLOAD_VIDEOS_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/videos";
const UPLOAD_CAPTIONS_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/captions";
const PLAYLISTS_ENDPOINT = "https://www.googleapis.com/youtube/v3/playlists";
const PLAYLIST_ITEMS_ENDPOINT = "https://www.googleapis.com/youtube/v3/playlistItems";
const UPLOAD_THUMBNAILS_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
export const THUMBNAIL_MAP_PATH = "web/marketing/thumbnails.json";
const THUMBNAIL_CONTENT_TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

export const USAGE = `Usage: node scripts/youtube-upload.js [--check] [--public] [--client-file <path>] [--list <path>] [--limit <n>]
       node scripts/youtube-upload.js --store-client <path>
       node scripts/youtube-upload.js --sync-status [--apply]
       node scripts/youtube-upload.js --sync-metadata [--apply]
       node scripts/youtube-upload.js --sync-channel [--apply]
       node scripts/youtube-upload.js --sync-thumbnails [--apply]
       node scripts/youtube-upload.js --caption-only <id>[,<id>...]
       node scripts/youtube-upload.js --help`;

const SWITCHES = {
  "--public": "publicVideo",
  "--check": "check",
  "--sync-status": "syncStatus",
  "--sync-metadata": "syncMetadata",
  "--sync-channel": "syncChannel",
  "--sync-thumbnails": "syncThumbnails",
  "--apply": "apply",
  "--help": "help",
};

const VALUED_OPTIONS = {
  "--client-file": { key: "clientFile", needs: "a path argument" },
  "--store-client": { key: "storeClient", needs: "a path argument" },
  "--caption-only": { key: "captionOnly", needs: "a list of ids" },
  "--list": { key: "listPath", needs: "a path argument" },
  "--limit": { key: "limit", needs: "a number" },
};

/**
 * The options of a run, read from its arguments without touching a credential or a service.
 * An argument that names no option, or an option without the value it takes, throws with the usage.
 */
export function parseArgs(argv) {
  const options = {
    publicVideo: false,
    check: false,
    syncStatus: false,
    syncMetadata: false,
    syncChannel: false,
    syncThumbnails: false,
    apply: false,
    help: false,
    clientFile: undefined,
    storeClient: undefined,
    captionOnly: undefined,
    listPath: undefined,
    limit: undefined,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (SWITCHES[arg]) {
      options[SWITCHES[arg]] = true;
    } else if (VALUED_OPTIONS[arg]) {
      const { key, needs } = VALUED_OPTIONS[arg];
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${arg} requires ${needs}\n${USAGE}`);
      }
      options[key] = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}\n${USAGE}`);
    }
  }
  options.captionOnly = parseIdList(options.captionOnly);
  options.listPath = options.listPath === undefined ? PUBLISH_LIST_PATH : path.resolve(options.listPath);
  options.limit = parseLimit(options.limit);
  if (options.listPath !== PUBLISH_LIST_PATH && (options.publicVideo || options.syncChannel || options.syncThumbnails)) {
    throw new Error(`--public, --sync-channel and --sync-thumbnails take videos/publish.json alone\n${USAGE}`);
  }
  return options;
}

function parseLimit(value) {
  if (value === undefined) {
    return undefined;
  }
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`--limit requires a whole number above 0\n${USAGE}`);
  }
  return Number(value);
}

// A list other than videos/publish.json holds videos that the site does not show, so the list and
// every entry that declares a status of its own must say unlisted.
export function assertUnlistedList(list, listPath) {
  const loose = list.videos.filter((entry) => resolveDeclaredStatus(list, entry).privacyStatus !== "unlisted");
  if (list.status?.privacyStatus !== "unlisted" || loose.length > 0) {
    throw new Error(`${listPath} must declare "privacyStatus": "unlisted" in its status, and no entry may declare another`);
  }
}

function parseIdList(value) {
  if (value === undefined) {
    return undefined;
  }
  return value
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function loadPublishList(filePath = PUBLISH_LIST_PATH) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Publish list not found: ${filePath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed.videos)) {
    throw new Error(`Publish list at ${filePath} has no "videos" array`);
  }
  return parsed;
}

// Written through Prettier so the file matches the formatting gate in CI; JSON.stringify alone
// expands every short array onto its own lines.
export function savePublishList(list, filePath = PUBLISH_LIST_PATH) {
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2) + "\n");
  execFileSync("npx", ["prettier", "--write", filePath], { stdio: "ignore" });
}

export function selectPendingUploads(list, log = console.log) {
  const pending = list.videos.filter((entry) => entry.publish === true && !entry.videoId);
  for (const entry of pending.filter((candidate) => !candidate.sourceRun)) {
    log(`Skipped ${entry.id}: it has no sourceRun, so there is no recording to upload yet.`);
  }
  return pending.filter((entry) => entry.sourceRun);
}

const PRIVACY_TO_FLIP = ["unlisted", "private"];

export function selectUploadedVideos(list) {
  return list.videos.filter((entry) => entry.publish === true && entry.videoId);
}

export function recordVideoId(list, id, videoId, pipelineVersion) {
  return { ...list, videos: list.videos.map((entry) => (entry.id === id ? { ...entry, videoId, pipelineVersion } : entry)) };
}

// videos/publish.json declares the status every video should carry (embeddable,
// publicStatsViewable, selfDeclaredMadeForKids, license) as a top-level default, overridable
// per entry. Privacy is not part of the declared status: the caller decides it (unlisted at
// upload, public on --public, preserved from live on --sync-status).
export function resolveDeclaredStatus(list, entry) {
  return { ...(list.status ?? {}), ...(entry.status ?? {}) };
}

// An entry can pin its own privacyStatus inside its declared status (e.g. to keep one video
// unlisted on purpose); the caller's own default applies only when the entry declares none.
export function resolvePrivacyStatus(declaredStatus, fallbackPrivacyStatus) {
  return declaredStatus.privacyStatus ?? fallbackPrivacyStatus;
}

// A description can link to another video in the list with {{video:<id>}}. The link is filled
// from that entry's videoId when the description is used, so nothing hardcodes a YouTube id
// that only exists after the upload. A target with no videoId yet throws: the linking video
// must not go out with a dead link.
const VIDEO_LINK_PATTERN = /\{\{video:([a-z0-9-]+)\}\}/g;

export function hasVideoLink(entry) {
  return typeof entry.description === "string" && new RegExp(VIDEO_LINK_PATTERN.source).test(entry.description);
}

// The description as YouTube gets it: links to other videos filled in, the first Submit link sent
// to the entry's landingPath when that is a page of Submit, every link to our sites tagged with
// the entry's id as the campaign, and, when the entry stores chapters, its chapter lines rebuilt
// from them.
export function resolveDescription(entry, list) {
  if (typeof entry.description !== "string") return entry.description;
  const linked = entry.description.replace(VIDEO_LINK_PATTERN, (_match, targetId) => {
    const target = list.videos.find((video) => video.id === targetId);
    if (!target) throw new Error(`${entry.id}: description links to "${targetId}", which is not in videos/publish.json`);
    if (!target.videoId) throw new Error(`${entry.id}: description links to "${targetId}", which has no videoId yet; upload it first`);
    return `https://youtu.be/${target.videoId}`;
  });
  const landed = entry.landingPath?.startsWith("/") ? withLandingPath(linked, entry.landingPath) : linked;
  const tagged = tagOwnSiteLinks(landed, entry.id);
  if (!entry.chapters?.length) return tagged;
  return `${withoutChapterLines(tagged)}\n\n${chapterLinesOf(entry.chapters)}`;
}

// Each translation's description is resolved as the English one is (video links, landingPath,
// campaign tag). Its chapter lines stay as translated, so the stored English chapters are not used.
export function resolveLocalizations(entry, list) {
  if (!entry.localizations) return undefined;
  return Object.fromEntries(
    Object.entries(entry.localizations).map(([language, { title, description }]) => [
      language,
      { title, description: resolveDescription({ ...entry, description, chapters: undefined }, list) },
    ]),
  );
}

export function buildVideoResource(entry, { publicVideo, declaredStatus = {} }) {
  return {
    snippet: {
      title: entry.title,
      description: entry.description,
      tags: entry.tags,
      categoryId: entry.categoryId,
    },
    status: {
      ...declaredStatus,
      privacyStatus: resolvePrivacyStatus(declaredStatus, publicVideo ? "public" : "unlisted"),
    },
  };
}

function requireFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing ${label}: ${filePath}`);
  }
}

export function resolveQuotaProject(env = process.env) {
  return env.GOOGLE_CLOUD_QUOTA_PROJECT || DEFAULT_QUOTA_PROJECT;
}

let cachedSecretsManagerClient = null;

function getSecretsManagerClient() {
  if (!cachedSecretsManagerClient) {
    cachedSecretsManagerClient = new SecretsManagerClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedSecretsManagerClient;
}

async function readSecret({ smClient, secretId }) {
  try {
    const result = await smClient.send(new GetSecretValueCommand({ SecretId: secretId }));
    return result.SecretString;
  } catch (error) {
    if (error.name === "ResourceNotFoundException") {
      return null;
    }
    throw error;
  }
}

async function readSecretRequired({ smClient, secretId, notFoundMessage }) {
  const value = await readSecret({ smClient, secretId });
  if (value === null) {
    throw new Error(notFoundMessage);
  }
  return value;
}

// Secrets Manager has no upsert call: try an update first (the common case, once the secret
// exists) and only create it when that fails because it doesn't exist yet.
async function writeSecret({ smClient, secretId, secretString, description }) {
  try {
    await smClient.send(new UpdateSecretCommand({ SecretId: secretId, SecretString: secretString }));
  } catch (error) {
    if (error.name !== "ResourceNotFoundException") {
      throw error;
    }
    await smClient.send(new CreateSecretCommand({ Name: secretId, SecretString: secretString, Description: description }));
  }
}

export async function storeClientCredentials({ clientFile, smClient = getSecretsManagerClient() }) {
  const raw = fs.readFileSync(clientFile, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed.installed || !parsed.installed.client_id || !parsed.installed.client_secret) {
    throw new Error(
      `${clientFile} does not look like a Desktop OAuth client JSON (expected an "installed" object with client_id and client_secret)`,
    );
  }
  await writeSecret({
    smClient,
    secretId: CLIENT_SECRET_NAME,
    secretString: raw,
    description: "YouTube Data API OAuth Desktop client for the video upload script",
  });
  console.log(`Stored the OAuth client credentials in Secrets Manager secret ${CLIENT_SECRET_NAME}`);
}

export async function resolveClientCredentials({ clientFile, smClient } = {}) {
  const raw = clientFile
    ? fs.readFileSync(clientFile, "utf8")
    : await readSecretRequired({
        smClient,
        secretId: CLIENT_SECRET_NAME,
        notFoundMessage: `No OAuth client credentials found in Secrets Manager secret ${CLIENT_SECRET_NAME}. Download a Desktop OAuth client JSON from the Google Cloud console and run:\n\n  node scripts/youtube-upload.js --store-client <path-to-downloaded-json>`,
      });
  const parsed = JSON.parse(raw);
  const installed = parsed.installed;
  if (!installed || !installed.client_id || !installed.client_secret) {
    throw new Error(
      `OAuth client credentials from ${clientFile || CLIENT_SECRET_NAME} do not have the expected {"installed": {"client_id", "client_secret"}} shape`,
    );
  }
  return { client_id: installed.client_id, client_secret: installed.client_secret };
}

function getFreeTcpPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function waitForAuthorizationCode({ port, redirectUri }) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirectUri);
      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      if (error) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end(`Consent failed: ${error}`);
        server.close();
        reject(new Error(`Google consent failed: ${error}`));
        return;
      }
      if (!code) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("No authorization code in the request");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Signed in. You can close this tab and return to the terminal.");
      server.close();
      resolve(code);
    });
    server.listen(port, "127.0.0.1");
  });
}

function openInBrowser(url) {
  const platform = process.platform;
  const [command, args] =
    platform === "darwin" ? ["open", [url]] : platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  const child = spawn(command, args, { stdio: "ignore", detached: true });
  child.on("error", () => {}); // best effort: the URL above is already printed for opening by hand
  child.unref();
}

// The loopback flow for Desktop OAuth clients: a local HTTP server receives the authorization
// code Google redirects to, so nothing but this machine ever sees it.
export async function runLoopbackConsent({
  clientCredentials,
  scopes = OAUTH_SCOPES,
  OAuth2ClientImpl = OAuth2Client,
  openUrl = openInBrowser,
} = {}) {
  const port = await getFreeTcpPort();
  const redirectUri = `http://127.0.0.1:${port}/`;
  const oAuth2Client = new OAuth2ClientImpl({
    clientId: clientCredentials.client_id,
    clientSecret: clientCredentials.client_secret,
    redirectUri,
  });
  const authUrl = oAuth2Client.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: scopes });

  const codePromise = waitForAuthorizationCode({ port, redirectUri });
  console.log(`Open this URL to sign in as the channel owner:\n\n  ${authUrl}\n`);
  openUrl(authUrl);
  const code = await codePromise;

  const { tokens } = await oAuth2Client.getToken({ code, redirect_uri: redirectUri });
  if (!tokens.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Revoke the app's access at https://myaccount.google.com/permissions and run again so Google issues a fresh one.",
    );
  }
  return tokens.refresh_token;
}

export async function obtainAccessToken({
  clientFile,
  smClient = getSecretsManagerClient(),
  OAuth2ClientImpl = OAuth2Client,
  runConsentFlow = runLoopbackConsent,
} = {}) {
  const clientCredentials = await resolveClientCredentials({ clientFile, smClient });
  const storedRefreshTokenJson = await readSecret({ smClient, secretId: REFRESH_TOKEN_SECRET_NAME });

  let refreshToken;
  if (storedRefreshTokenJson) {
    console.log(`using the stored refresh token from Secrets Manager secret ${REFRESH_TOKEN_SECRET_NAME}`);
    refreshToken = JSON.parse(storedRefreshTokenJson).refresh_token;
  } else {
    console.log("no stored refresh token found; starting the browser consent flow");
    refreshToken = await runConsentFlow({ clientCredentials, OAuth2ClientImpl });
    await writeSecret({
      smClient,
      secretId: REFRESH_TOKEN_SECRET_NAME,
      secretString: JSON.stringify({ refresh_token: refreshToken }),
      description: "YouTube Data API refresh token for the video upload script",
    });
    console.log(`stored the refresh token in Secrets Manager secret ${REFRESH_TOKEN_SECRET_NAME}`);
  }

  const oAuth2Client = new OAuth2ClientImpl({ clientId: clientCredentials.client_id, clientSecret: clientCredentials.client_secret });
  oAuth2Client.setCredentials({ refresh_token: refreshToken });
  const { token } = await oAuth2Client.getAccessToken();
  if (!token) {
    throw new Error(
      `Google did not return an access token for the stored refresh token. Delete Secrets Manager secret ${REFRESH_TOKEN_SECRET_NAME} and run again to re-consent.`,
    );
  }
  return token;
}

/**
 * Look up the signed-in account's own channel: its title and its handle (returned by the API
 * as `customUrl`, e.g. "@DIYAccountingSubmit").
 *
 * @param {{accessToken: string, quotaProject: string, fetchImpl?: typeof fetch}} input
 * @returns {Promise<{title: string, handle: string|null}>}
 */
export async function fetchOwnChannel({ accessToken, quotaProject, fetchImpl = fetch }) {
  const response = await fetchImpl(`${CHANNELS_ENDPOINT}?part=snippet&mine=true`, {
    headers: { "Authorization": `Bearer ${accessToken}`, "x-goog-user-project": quotaProject },
  });
  if (!response.ok) {
    throw new Error(`Failed to look up the signed-in channel: ${response.status} ${await response.text()}`);
  }
  const data = await response.json();
  const channel = data.items && data.items[0];
  if (!channel) {
    throw new Error("The signed-in account has no YouTube channel linked to it.");
  }
  return { title: channel.snippet.title, handle: channel.snippet.customUrl ?? null };
}

/**
 * Normalize a YouTube channel handle for case-insensitive comparison.
 * YouTube handles are case-insensitive, so @DIYAccountingSubmit and @diyaccountingsubmit
 * refer to the same channel. Preserves the leading @ character.
 *
 * @param {string|null} handle
 * @returns {string|null} the handle lowercased, or null if input was null
 */
export function normalizeChannelHandle(handle) {
  if (handle === null) {
    return null;
  }
  return handle.toLowerCase();
}

/**
 * Compare two YouTube channel handles case-insensitively.
 * Both handles are normalized before comparison.
 *
 * @param {string|null} actual
 * @param {string|null} expected
 * @returns {boolean} true if the handles refer to the same channel
 */
export function channelHandlesMatch(actual, expected) {
  return normalizeChannelHandle(actual) === normalizeChannelHandle(expected);
}

/**
 * Compare the signed-in channel's handle against the one declared in infra/google/gcp/youtube.toml.
 * Pure, so it is unit tested; the network call that produces `channel` is not.
 *
 * @param {{handle: string|null}} channel
 * @param {string} expectedHandle
 * @throws {Error} when the stored refresh token resolves to a different channel
 */
export function assertChannelHandleMatches(channel, expectedHandle) {
  if (!channelHandlesMatch(channel.handle, expectedHandle)) {
    throw new Error(
      `The stored refresh token resolves to channel handle "${channel.handle ?? "(none)"}", but infra/google/gcp/youtube.toml declares "${expectedHandle}". ` +
        `Delete Secrets Manager secret ${REFRESH_TOKEN_SECRET_NAME} and run --check again to re-consent as the right account.`,
    );
  }
}

async function initiateResumableUpload({ accessToken, quotaProject, resource, fileSize, mimeType, fetchImpl }) {
  const response = await fetchImpl(`${UPLOAD_VIDEOS_ENDPOINT}?uploadType=resumable&part=snippet,status`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "x-goog-user-project": quotaProject,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(fileSize),
      "X-Upload-Content-Type": mimeType,
    },
    body: JSON.stringify(resource),
  });
  if (!response.ok) {
    throw new Error(`Failed to start resumable upload: ${response.status} ${await response.text()}`);
  }
  const location = response.headers.get("location");
  if (!location) {
    throw new Error("Resumable upload did not return a Location header");
  }
  return location;
}

export async function uploadVideo({
  entry,
  accessToken,
  quotaProject = resolveQuotaProject(),
  publicVideo,
  declaredStatus,
  fetchImpl = fetch,
}) {
  const resource = buildVideoResource(entry, { publicVideo, declaredStatus });
  const fileSize = fs.statSync(entry.videoFile).size;
  const uploadUrl = await initiateResumableUpload({ accessToken, quotaProject, resource, fileSize, mimeType: "video/mp4", fetchImpl });
  const response = await fetchImpl(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(fileSize) },
    body: fs.readFileSync(entry.videoFile),
  });
  if (!response.ok) {
    throw new Error(`Failed to upload video for ${entry.id}: ${response.status} ${await response.text()}`);
  }
  const video = await response.json();
  if (!video.id) {
    throw new Error(`Upload for ${entry.id} did not return a video id`);
  }
  return video.id;
}

function buildMultipartRelated(parts) {
  const boundary = `diyaccounting-${Date.now().toString(16)}`;
  const segments = [];
  for (const part of parts) {
    segments.push(Buffer.from(`--${boundary}\r\nContent-Type: ${part.contentType}\r\n\r\n`));
    segments.push(Buffer.isBuffer(part.body) ? part.body : Buffer.from(part.body));
    segments.push(Buffer.from("\r\n"));
  }
  segments.push(Buffer.from(`--${boundary}--`));
  return { body: Buffer.concat(segments), contentType: `multipart/related; boundary=${boundary}` };
}

// videos.update replaces the whole status part with what's sent, so every call here carries
// every declared field, not just the one that changed, or YouTube resets the rest to defaults.
export async function setVideoStatus({
  videoId,
  privacyStatus,
  declaredStatus = {},
  accessToken,
  quotaProject = resolveQuotaProject(),
  fetchImpl = fetch,
}) {
  const response = await fetchImpl(`${VIDEOS_ENDPOINT}?part=status`, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "x-goog-user-project": quotaProject,
    },
    body: JSON.stringify({ id: videoId, status: { ...declaredStatus, privacyStatus } }),
  });
  if (!response.ok) {
    throw new Error(`Setting ${videoId} to ${privacyStatus} failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()).status;
}

const VIDEO_STATUS_BATCH_SIZE = 50;

function chunkIntoBatches(items, size) {
  const batches = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

/**
 * Look up the live status of every given video id, batched at up to 50 ids per call (the
 * videos.list limit).
 *
 * @returns {Promise<Record<string, object>>} the video's status part, keyed by video id
 */
export async function fetchVideoStatuses({ videoIds, accessToken, quotaProject = resolveQuotaProject(), fetchImpl = fetch }) {
  const statusesById = {};
  for (const batch of chunkIntoBatches(videoIds, VIDEO_STATUS_BATCH_SIZE)) {
    const response = await fetchImpl(`${VIDEOS_ENDPOINT}?part=status&id=${batch.join(",")}`, {
      headers: { "Authorization": `Bearer ${accessToken}`, "x-goog-user-project": quotaProject },
    });
    if (!response.ok) {
      throw new Error(`Failed to look up video status for ${batch.join(",")}: ${response.status} ${await response.text()}`);
    }
    const data = await response.json();
    for (const item of data.items ?? []) {
      statusesById[item.id] = item.status;
    }
  }
  return statusesById;
}

/**
 * Compare each entry's declared status fields against what YouTube actually has recorded.
 * Pure, so it is unit tested; the network call that produces `liveStatusesById` is not.
 *
 * @returns {Array<{id: string, videoId: string, field: string, live: unknown, declared: unknown}>}
 */
export function planStatusSync({ list, liveStatusesById }) {
  const plan = [];
  for (const entry of list.videos.filter((video) => video.videoId)) {
    const declared = resolveDeclaredStatus(list, entry);
    const live = liveStatusesById[entry.videoId] ?? {};
    for (const [field, declaredValue] of Object.entries(declared)) {
      if (live[field] !== declaredValue) {
        plan.push({ id: entry.id, videoId: entry.videoId, field, live: live[field], declared: declaredValue });
      }
    }
  }
  return plan;
}

/**
 * Write the declared status to every video the plan found out of sync, one PUT per video
 * (not per field). Privacy is preserved from the video's live status unless the entry
 * declares its own privacyStatus.
 */
export async function applyStatusSync({
  list,
  liveStatusesById,
  accessToken,
  quotaProject,
  setVideoStatusImpl = setVideoStatus,
  log = console.log,
}) {
  const plan = planStatusSync({ list, liveStatusesById });
  const videoIdsToUpdate = [...new Set(plan.map((change) => change.videoId))];
  for (const videoId of videoIdsToUpdate) {
    const entry = list.videos.find((video) => video.videoId === videoId);
    const declaredStatus = resolveDeclaredStatus(list, entry);
    const live = liveStatusesById[videoId] ?? {};
    const privacyStatus = resolvePrivacyStatus(declaredStatus, live.privacyStatus);
    const status = await setVideoStatusImpl({ videoId, privacyStatus, declaredStatus, accessToken, quotaProject });
    log(`${entry.id} https://youtu.be/${videoId} updated: ${JSON.stringify(status)}`);
  }
  return videoIdsToUpdate;
}

/**
 * The --sync-status mode: fetch live status for every entry with a videoId, plan the
 * differences against videos/publish.json, print the plan, and apply it only when asked.
 */
export async function runStatusSync({
  list,
  accessToken,
  quotaProject,
  apply,
  fetchVideoStatusesImpl = fetchVideoStatuses,
  applyStatusSyncImpl = applyStatusSync,
  log = console.log,
  printPlan = (plan) => console.table(plan.map(({ id, field, live, declared }) => ({ id, field, live, declared }))),
}) {
  const videoIds = list.videos.filter((entry) => entry.videoId).map((entry) => entry.videoId);
  const liveStatusesById = await fetchVideoStatusesImpl({ videoIds, accessToken, quotaProject });
  const plan = planStatusSync({ list, liveStatusesById });
  if (plan.length === 0) {
    log("Every video's status matches videos/publish.json.");
    return plan;
  }
  printPlan(plan);
  if (apply) {
    await applyStatusSyncImpl({ list, liveStatusesById, accessToken, quotaProject });
  } else {
    log("Plan only. Re-run with --apply to write these changes.");
  }
  return plan;
}

// Each video's snippet, with its translations (the localizations part) as snippet.localizations.
export async function fetchVideoSnippets({ videoIds, accessToken, quotaProject = resolveQuotaProject(), fetchImpl = fetch }) {
  const snippetsById = {};
  for (const batch of chunkIntoBatches(videoIds, VIDEO_STATUS_BATCH_SIZE)) {
    const response = await fetchImpl(`${VIDEOS_ENDPOINT}?part=snippet,localizations&id=${batch.join(",")}`, {
      headers: { "Authorization": `Bearer ${accessToken}`, "x-goog-user-project": quotaProject },
    });
    if (!response.ok) {
      throw new Error(`Failed to look up video snippet for ${batch.join(",")}: ${response.status} ${await response.text()}`);
    }
    const data = await response.json();
    for (const item of data.items ?? []) {
      snippetsById[item.id] = item.localizations ? { ...item.snippet, localizations: item.localizations } : item.snippet;
    }
  }
  return snippetsById;
}

const SYNCED_SNIPPET_FIELDS = ["title", "description"];

function trimEnd(value) {
  return typeof value === "string" ? value.trimEnd() : value;
}

// YouTube returns an entry of its own for the default language, orders the languages its own way and
// trims the end of each text. The default language's text is the snippet's, which is compared apart.
function sameTranslations(live, declared) {
  const languagesOf = (localizations) => Object.keys(localizations ?? {}).filter((language) => language !== DEFAULT_LANGUAGE);
  const declaredLanguages = languagesOf(declared);
  if (languagesOf(live).length !== declaredLanguages.length) return false;
  return declaredLanguages.every((language) =>
    SYNCED_SNIPPET_FIELDS.every((field) => trimEnd(live[language]?.[field]) === trimEnd(declared[language][field])),
  );
}

// YouTube returns a video's tags in an order of its own, so tags match when they have the same members.
function sameTagSet(live, declared) {
  if (!Array.isArray(live) || !Array.isArray(declared)) return false;
  const liveSet = new Set(live);
  const declaredSet = new Set(declared);
  return liveSet.size === declaredSet.size && [...declaredSet].every((tag) => liveSet.has(tag));
}

/**
 * Compare each entry's declared title, description, tags, default language and translations
 * against YouTube's snippet. Pure, so it is unit tested; the network call that produces
 * `liveSnippetsById` is not. An entry with no tags or no translations leaves the live ones alone.
 *
 * @returns {Array<{id: string, videoId: string, field: string, live: unknown, declared: unknown}>}
 */
export function planMetadataSync({ list, liveSnippetsById }) {
  const plan = [];
  for (const listed of list.videos.filter((video) => video.videoId)) {
    const entry = { ...listed, description: resolveDescription(listed, list) };
    const live = liveSnippetsById[entry.videoId] ?? {};
    const change = (field, liveValue, declared) => plan.push({ id: entry.id, videoId: entry.videoId, field, live: liveValue, declared });
    for (const field of SYNCED_SNIPPET_FIELDS) {
      // YouTube stores a snippet with its trailing whitespace removed.
      if (live[field] !== trimEnd(entry[field])) change(field, live[field], entry[field]);
    }
    if (entry.tags && !sameTagSet(live.tags, entry.tags)) change("tags", live.tags, entry.tags);
    if (live.defaultLanguage !== DEFAULT_LANGUAGE) change("defaultLanguage", live.defaultLanguage, DEFAULT_LANGUAGE);
    const localizations = resolveLocalizations(entry, list);
    if (localizations && !sameTranslations(live.localizations, localizations)) change("localizations", live.localizations, localizations);
  }
  return plan;
}

/**
 * The videos.update request for one entry. The snippet part is replaced whole, so the live
 * categoryId travels with the declared fields (categoryId and title are required), and the live
 * tags stay when the entry declares none. Translations go in the localizations part, which needs
 * the snippet's defaultLanguage.
 *
 * @returns {{parts: string, resource: object}}
 */
export function buildSnippetUpdate({ entry, liveSnippet, list }) {
  const snippet = {
    title: entry.title,
    description: entry.description,
    categoryId: liveSnippet.categoryId,
    defaultLanguage: DEFAULT_LANGUAGE,
  };
  const tags = entry.tags ?? liveSnippet.tags;
  if (tags) {
    snippet.tags = tags;
  }
  const resource = { id: entry.videoId, snippet };
  const localizations = resolveLocalizations(entry, list);
  if (!localizations) return { parts: "snippet", resource };
  return { parts: "snippet,localizations", resource: { ...resource, localizations } };
}

export async function setVideoSnippet({
  parts = "snippet",
  resource,
  accessToken,
  quotaProject = resolveQuotaProject(),
  fetchImpl = fetch,
}) {
  const response = await fetchImpl(`${VIDEOS_ENDPOINT}?part=${parts}`, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "x-goog-user-project": quotaProject,
    },
    body: JSON.stringify(resource),
  });
  if (!response.ok) {
    throw new Error(`Updating the snippet of ${resource.id} failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()).snippet;
}

/**
 * The --sync-metadata mode: plan title and description differences against YouTube, print
 * them, and write them (one PUT per video) only when asked.
 */
export async function runMetadataSync({
  list,
  accessToken,
  quotaProject,
  apply,
  fetchVideoSnippetsImpl = fetchVideoSnippets,
  setVideoSnippetImpl = setVideoSnippet,
  log = console.log,
  printPlan = (plan) => console.table(plan.map(({ id, field, live, declared }) => ({ id, field, live, declared }))),
}) {
  const videoIds = list.videos.filter((entry) => entry.videoId).map((entry) => entry.videoId);
  const liveSnippetsById = await fetchVideoSnippetsImpl({ videoIds, accessToken, quotaProject });
  const plan = planMetadataSync({ list, liveSnippetsById });
  if (plan.length === 0) {
    log("Every video's title, description, tags, language and translations match videos/publish.json.");
    return plan;
  }
  printPlan(plan);
  if (!apply) {
    log("Plan only. Re-run with --apply to write these changes.");
    return plan;
  }
  for (const videoId of new Set(plan.map((change) => change.videoId))) {
    const listed = list.videos.find((video) => video.videoId === videoId);
    const entry = { ...listed, description: resolveDescription(listed, list) };
    const { parts, resource } = buildSnippetUpdate({ entry, liveSnippet: liveSnippetsById[videoId], list });
    await setVideoSnippetImpl({ parts, resource, accessToken, quotaProject });
    log(`${entry.id} https://youtu.be/${videoId} snippet updated: ${entry.title}`);
  }
  return plan;
}

// YouTube indexes a freshly uploaded video asynchronously: a caption POST a second after the
// upload can answer 404 videoNotFound for a video that exists. Three tries, ~30 s in all.
export const CAPTION_RETRY_DELAYS_MS = [10_000, 20_000];

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function uploadCaption({
  entry,
  videoId,
  accessToken,
  quotaProject = resolveQuotaProject(),
  fetchImpl = fetch,
  sleep = defaultSleep,
  retryDelaysMs = CAPTION_RETRY_DELAYS_MS,
}) {
  const metadata = { snippet: { videoId, language: "en", name: "English", isDraft: false } };
  const { body, contentType } = buildMultipartRelated([
    { contentType: "application/json; charset=UTF-8", body: JSON.stringify(metadata) },
    { contentType: "text/vtt", body: fs.readFileSync(entry.captionFile) },
  ]);
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(`${UPLOAD_CAPTIONS_ENDPOINT}?uploadType=multipart&part=snippet`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "x-goog-user-project": quotaProject,
        "Content-Type": contentType,
        "Content-Length": String(body.length),
      },
      body,
    });
    if (response.ok) {
      return response.json();
    }
    const detail = await response.text();
    if (response.status === 404 && attempt < retryDelaysMs.length) {
      console.log(`  caption for ${entry.id} answered 404 (video not indexed yet); retrying in ${retryDelaysMs[attempt] / 1000}s`);
      await sleep(retryDelaysMs[attempt]);
      continue;
    }
    throw new Error(`Failed to upload caption for ${entry.id}: ${response.status} ${detail}`);
  }
}

/**
 * Upload one entry's video, record its id in the publish list on disk, then upload the caption.
 * The id is saved before the caption step so a caption failure leaves the upload recorded and a
 * re-run skips the entry instead of uploading the video twice. Every save is followed by the copy
 * into web/public/videos/, the manifest videos.html reads, so the site and the source never differ.
 *
 * @returns {Promise<object>} the publish list with the entry's videoId recorded
 */
export async function publishEntry({
  entry,
  list,
  accessToken,
  quotaProject,
  publicVideo,
  pipelineVersion,
  uploadVideoImpl = uploadVideo,
  uploadCaptionImpl = uploadCaption,
  savePublishListImpl = savePublishList,
  copyVideosManifestImpl = copyVideosManifest,
  log = console.log,
}) {
  if (!Number.isInteger(pipelineVersion)) throw new Error(`${entry.id}: publishEntry needs the capture's pipelineVersion`);
  log(`Uploading ${entry.id} (${publicVideo ? "public" : "unlisted"})...`);
  const declaredStatus = resolveDeclaredStatus(list, entry);
  const videoId = await uploadVideoImpl({
    entry: { ...entry, description: resolveDescription(entry, list) },
    accessToken,
    quotaProject,
    publicVideo,
    declaredStatus,
  });
  log(`  video id: ${videoId}`);
  const recorded = recordVideoId(list, entry.id, videoId, pipelineVersion);
  savePublishListImpl(recorded);
  copyVideosManifestImpl();
  await uploadCaptionImpl({ entry, videoId, accessToken, quotaProject });
  log("  caption uploaded");
  log(`  https://youtu.be/${videoId}`);
  return recorded;
}

/**
 * Set every already-uploaded entry to public, unless the entry's own declared status pins a
 * different privacyStatus, in which case that wins. Reads each entry's live status first and
 * updates only the entries that are unlisted or private, because videos.update costs 50 quota
 * units and videos.list costs 1.
 */
export async function flipUploadedVideosPublic({
  list,
  accessToken,
  quotaProject,
  setVideoStatusImpl = setVideoStatus,
  fetchVideoStatusesImpl = fetchVideoStatuses,
  log = console.log,
}) {
  const uploaded = selectUploadedVideos(list);
  const liveStatusesById = await fetchVideoStatusesImpl({
    videoIds: uploaded.map((entry) => entry.videoId),
    accessToken,
    quotaProject,
  });
  let updatedCount = 0;
  for (const entry of uploaded) {
    const live = liveStatusesById[entry.videoId];
    if (!live) throw new Error(`${entry.id}: YouTube returned no status for ${entry.videoId}`);
    const declaredStatus = resolveDeclaredStatus(list, entry);
    const isPinned = declaredStatus.privacyStatus !== undefined;
    if (!isPinned && !PRIVACY_TO_FLIP.includes(live.privacyStatus)) {
      log(`${entry.id} https://youtu.be/${entry.videoId} left alone: already ${live.privacyStatus}`);
      continue;
    }
    const privacyStatus = resolvePrivacyStatus(declaredStatus, "public");
    const status = await setVideoStatusImpl({ videoId: entry.videoId, privacyStatus, declaredStatus, accessToken, quotaProject });
    updatedCount += 1;
    log(`${entry.id} https://youtu.be/${entry.videoId} is now ${status.privacyStatus}`);
  }
  log(`${updatedCount} of ${uploaded.length} uploaded videos updated`);
}

/**
 * Upload the caption of each named entry to its recorded video id. Every entry is checked before
 * the first upload, so a refused entry stops the run with nothing sent.
 *
 * @returns {Promise<Array<{id: string, videoId: string, captionId: string}>>}
 */
export async function runCaptionOnly({ list, ids, accessToken, quotaProject, uploadCaptionImpl = uploadCaption, log = console.log }) {
  const entries = ids.map((id) => {
    const entry = list.videos.find((video) => video.id === id);
    if (!entry) {
      throw new Error(`No entry ${id} in the publish list`);
    }
    if (!entry.videoId) {
      throw new Error(`Entry ${id} has no recorded YouTube video id`);
    }
    if (!entry.captionFile || !fs.existsSync(entry.captionFile)) {
      throw new Error(`Entry ${id} has no caption file at ${entry.captionFile}`);
    }
    return entry;
  });
  const results = [];
  for (const entry of entries) {
    const caption = await uploadCaptionImpl({ entry, videoId: entry.videoId, accessToken, quotaProject });
    log(`${entry.id} https://youtu.be/${entry.videoId} caption ${caption.id}`);
    results.push({ id: entry.id, videoId: entry.videoId, captionId: caption.id });
  }
  return results;
}

/**
 * The YouTube Data API calls the channel sync makes, each on the force-ssl scope. A test hands in a
 * fake with the same methods.
 */
export function youtubeApi({ accessToken, quotaProject = resolveQuotaProject(), fetchImpl = fetch }) {
  const headers = { "Authorization": `Bearer ${accessToken}`, "x-goog-user-project": quotaProject };
  async function call(method, url, body) {
    const response = await fetchImpl(url, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`${method} ${url.split("?")[0]} failed: ${response.status} ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  }
  async function listAll(url) {
    const items = [];
    let pageToken;
    do {
      const data = await call("GET", `${url}&maxResults=50${pageToken ? `&pageToken=${pageToken}` : ""}`);
      items.push(...(data.items ?? []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return items;
  }
  return {
    async fetchChannel() {
      const data = await call("GET", `${CHANNELS_ENDPOINT}?part=brandingSettings&mine=true`);
      const channel = data.items?.[0];
      if (!channel) throw new Error("The signed-in account has no YouTube channel linked to it.");
      return channel;
    },
    updateChannel: (channel) => call("PUT", `${CHANNELS_ENDPOINT}?part=brandingSettings`, channel),
    listPlaylists: () => listAll(`${PLAYLISTS_ENDPOINT}?part=snippet&mine=true`),
    insertPlaylist: (playlist) => call("POST", `${PLAYLISTS_ENDPOINT}?part=snippet,status`, playlist),
    updatePlaylist: (playlist) => call("PUT", `${PLAYLISTS_ENDPOINT}?part=snippet`, playlist),
    listPlaylistItems: (playlistId) => listAll(`${PLAYLIST_ITEMS_ENDPOINT}?part=snippet&playlistId=${playlistId}`),
    insertPlaylistItem: (item) => call("POST", `${PLAYLIST_ITEMS_ENDPOINT}?part=snippet`, item),
    updatePlaylistItem: (item) => call("PUT", `${PLAYLIST_ITEMS_ENDPOINT}?part=snippet`, item),
    deletePlaylistItem: (id) => call("DELETE", `${PLAYLIST_ITEMS_ENDPOINT}?id=${id}`),
  };
}

/**
 * The video ids of each declared playlist, in the order of its path: every entry the path names
 * that is published and has a videoId.
 *
 * @returns {Record<string, string[]>} video ids keyed by playlist key
 */
export function playlistMembers({ list, playlists }) {
  return Object.fromEntries(
    playlists.map((playlist) => [
      playlist.key,
      playlist.path
        .map((id) => list.videos.find((entry) => entry.id === id))
        .filter((entry) => entry && entry.publish === true && entry.videoId)
        .map((entry) => entry.videoId),
    ]),
  );
}

// The moves that put a live playlist's kept items in the order of its members: each member in turn
// is inserted at, or moved to, its own position, so the items before it are already in place.
function orderChanges(playlist, live, members, keptItems) {
  const changes = [];
  const order = keptItems.map((item) => item.snippet.resourceId.videoId);
  members.forEach((videoId, position) => {
    if (order[position] === videoId) return;
    const at = order.indexOf(videoId);
    if (at === -1) {
      changes.push({ kind: "insert-item", key: playlist.key, playlistId: live.id, videoId, position });
    } else {
      const item = keptItems.find((candidate) => candidate.snippet.resourceId.videoId === videoId);
      changes.push({ kind: "position-item", key: playlist.key, playlistId: live.id, playlistItemId: item.id, videoId, position });
      order.splice(at, 1);
    }
    order.splice(position, 0, videoId);
  });
  return changes;
}

/**
 * The changes that bring the channel description and the declared playlists to what
 * youtube.toml and publish.json say. A playlist is matched by its title. Pure, so it is unit
 * tested; the calls that read the live channel are not.
 *
 * @returns {Array<object>} each with a kind: channel-description, insert-playlist, update-playlist,
 *   delete-item, insert-item or position-item
 */
export function planChannelSync({ list, channelDescription, playlists, liveChannel, livePlaylists, liveItemsByPlaylistId }) {
  const plan = [];
  if (channelDescription) {
    const declared = tagOwnSiteLinks(channelDescription, CHANNEL_CAMPAIGN).trimEnd();
    const live = liveChannel.brandingSettings?.channel?.description ?? "";
    if (live !== declared) plan.push({ kind: "channel-description", live, declared });
  }
  const membersByKey = playlistMembers({ list, playlists });
  for (const playlist of playlists) {
    const description = tagOwnSiteLinks(playlist.description, CHANNEL_CAMPAIGN).trimEnd();
    const live = livePlaylists.find((candidate) => candidate.snippet?.title === playlist.title);
    const members = membersByKey[playlist.key];
    if (!live) {
      plan.push({ kind: "insert-playlist", key: playlist.key, title: playlist.title, description });
      for (const videoId of members) plan.push({ kind: "insert-item", key: playlist.key, videoId });
      continue;
    }
    if ((live.snippet.description ?? "") !== description) {
      plan.push({ kind: "update-playlist", key: playlist.key, playlistId: live.id, title: playlist.title, description });
    }
    const liveItems = [...(liveItemsByPlaylistId[live.id] ?? [])].sort((a, b) => (a.snippet?.position ?? 0) - (b.snippet?.position ?? 0));
    for (const item of liveItems.filter((candidate) => !members.includes(candidate.snippet?.resourceId?.videoId))) {
      plan.push({ kind: "delete-item", key: playlist.key, playlistItemId: item.id, videoId: item.snippet?.resourceId?.videoId });
    }
    const keptItems = liveItems.filter((candidate) => members.includes(candidate.snippet?.resourceId?.videoId));
    plan.push(...orderChanges(playlist, live, members, keptItems));
  }
  return plan;
}

/**
 * Write the plan, in order. A new playlist's items go to the id YouTube answers for it. The channel
 * write carries the live brandingSettings with the new description, because channels.update
 * replaces the whole part.
 */
export async function applyChannelSync({ plan, liveChannel, api, log = console.log }) {
  const playlistIdByKey = {};
  for (const change of plan) {
    if (change.kind === "channel-description") {
      const brandingSettings = liveChannel.brandingSettings ?? {};
      await api.updateChannel({
        id: liveChannel.id,
        brandingSettings: { ...brandingSettings, channel: { ...(brandingSettings.channel ?? {}), description: change.declared } },
      });
      log("channel description updated");
    } else if (change.kind === "insert-playlist") {
      const created = await api.insertPlaylist({
        snippet: { title: change.title, description: change.description, defaultLanguage: DEFAULT_LANGUAGE },
        status: { privacyStatus: "public" },
      });
      playlistIdByKey[change.key] = created.id;
      log(`playlist ${change.title} created: ${created.id}`);
    } else if (change.kind === "update-playlist") {
      await api.updatePlaylist({
        id: change.playlistId,
        snippet: { title: change.title, description: change.description, defaultLanguage: DEFAULT_LANGUAGE },
      });
      log(`playlist ${change.title} description updated`);
    } else if (change.kind === "insert-item") {
      const playlistId = change.playlistId ?? playlistIdByKey[change.key];
      const resourceId = { kind: "youtube#video", videoId: change.videoId };
      await api.insertPlaylistItem({
        snippet: { playlistId, resourceId, ...(change.position === undefined ? {} : { position: change.position }) },
      });
      log(`playlist ${change.key}: added https://youtu.be/${change.videoId}`);
    } else if (change.kind === "position-item") {
      await api.updatePlaylistItem({
        id: change.playlistItemId,
        snippet: {
          playlistId: change.playlistId,
          resourceId: { kind: "youtube#video", videoId: change.videoId },
          position: change.position,
        },
      });
      log(`playlist ${change.key}: moved https://youtu.be/${change.videoId} to position ${change.position + 1}`);
    } else if (change.kind === "delete-item") {
      await api.deletePlaylistItem(change.playlistItemId);
      log(`playlist ${change.key}: removed https://youtu.be/${change.videoId}`);
    } else {
      throw new Error(`unknown channel change ${change.kind}`);
    }
  }
}

/**
 * The --sync-channel mode: read the channel and its playlists, plan the differences against
 * youtube.toml and publish.json, print the plan, and write it only when asked.
 */
export async function runChannelSync({
  list,
  channelDescription,
  playlists,
  api,
  apply,
  log = console.log,
  printPlan = (plan) => console.table(plan.map(({ kind, key, videoId, title }) => ({ kind, key, videoId, title }))),
}) {
  const liveChannel = await api.fetchChannel();
  const livePlaylists = await api.listPlaylists();
  const declaredTitles = playlists.map((playlist) => playlist.title);
  const liveItemsByPlaylistId = {};
  for (const live of livePlaylists.filter((candidate) => declaredTitles.includes(candidate.snippet?.title))) {
    liveItemsByPlaylistId[live.id] = await api.listPlaylistItems(live.id);
  }
  const plan = planChannelSync({ list, channelDescription, playlists, liveChannel, livePlaylists, liveItemsByPlaylistId });
  if (plan.length === 0) {
    log("The channel description and every declared playlist match youtube.toml and videos/publish.json.");
    return plan;
  }
  printPlan(plan);
  if (!apply) {
    log("Plan only. Re-run with --apply to write these changes.");
    return plan;
  }
  await applyChannelSync({ plan, liveChannel, api, log });
  return plan;
}

/**
 * The thumbnails.set request for one video: the image's bytes as the whole body.
 * @returns {{url: string, init: {method: string, headers: object, body: Buffer}}}
 */
export function buildThumbnailRequest({ videoId, image, accessToken, quotaProject }) {
  const contentType = THUMBNAIL_CONTENT_TYPES[path.extname(image.path).toLowerCase()];
  if (!contentType) throw new Error(`${image.path} is not a JPG or PNG thumbnail`);
  const query = new URLSearchParams({ videoId, uploadType: "media" });
  return {
    url: `${UPLOAD_THUMBNAILS_ENDPOINT}?${query}`,
    init: {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "x-goog-user-project": quotaProject,
        "Content-Type": contentType,
        "Content-Length": String(image.bytes.length),
      },
      body: image.bytes,
    },
  };
}

/** The thumbnails to send: each entry with a videoId that the map gives an image, in the order of the publish list. */
export function selectThumbnails(list, map) {
  return list.videos
    .filter((entry) => entry.videoId && map.thumbnails?.[entry.id]?.image)
    .map((entry) => ({ id: entry.id, videoId: entry.videoId, imagePath: map.thumbnails[entry.id].image }));
}

export async function runThumbnailSync({
  list,
  map = JSON.parse(fs.readFileSync(THUMBNAIL_MAP_PATH, "utf8")),
  accessToken,
  quotaProject,
  apply,
  fetchImpl = fetch,
  readFile = fs.readFileSync,
  log = console.log,
}) {
  const planned = selectThumbnails(list, map);
  for (const { id, videoId, imagePath } of planned) {
    const bytes = readFile(imagePath);
    if (!apply) {
      log(`${id} (${videoId}): would set ${imagePath} (${Math.round(bytes.length / 1024)} KB)`);
      continue;
    }
    const { url, init } = buildThumbnailRequest({ videoId, image: { path: imagePath, bytes }, accessToken, quotaProject });
    const response = await fetchImpl(url, init);
    if (!response.ok) throw new Error(`Failed to set the thumbnail of ${id}: ${response.status} ${await response.text()}`);
    log(`${id} (${videoId}): set ${imagePath}`);
  }
  if (!apply) log(`${planned.length} thumbnail(s) to set. Run again with --apply to send them.`);
  return planned;
}

export async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { publicVideo, check, syncStatus, syncMetadata, syncChannel, syncThumbnails, apply, help, clientFile, storeClient } = options;
  const { captionOnly, listPath, limit } = options;

  if (help) {
    console.log(USAGE);
    return;
  }

  if (storeClient) {
    await storeClientCredentials({ clientFile: storeClient });
    return;
  }

  const quotaProject = resolveQuotaProject();
  const accessToken = await obtainAccessToken({ clientFile });

  if (check) {
    const channel = await fetchOwnChannel({ accessToken, quotaProject });
    assertChannelHandleMatches(channel, CHANNEL_HANDLE);
    console.log(`Signed in as channel: ${channel.title} (${channel.handle})`);
    return;
  }

  const list = loadPublishList(listPath);
  if (listPath !== PUBLISH_LIST_PATH) assertUnlistedList(list, listPath);

  if (captionOnly) {
    await runCaptionOnly({ list, ids: captionOnly, accessToken, quotaProject });
    return;
  }

  if (syncStatus) {
    await runStatusSync({ list, accessToken, quotaProject, apply });
    return;
  }

  if (syncMetadata) {
    await runMetadataSync({ list, accessToken, quotaProject, apply });
    return;
  }

  if (syncThumbnails) {
    await runThumbnailSync({ list, accessToken, quotaProject, apply });
    return;
  }

  if (syncChannel) {
    const api = youtubeApi({ accessToken, quotaProject });
    await runChannelSync({ list, channelDescription: CHANNEL_DESCRIPTION, playlists: PLAYLISTS, api, apply });
    return;
  }

  await uploadOrMakePublic({ list, listPath, limit, publicVideo, accessToken, quotaProject });
}

// --public switches the uploaded videos to public and reads no waiting entry, so an entry whose files
// are not there yet cannot stop it. Otherwise every waiting entry with a recording is uploaded unlisted.
export async function uploadOrMakePublic({
  list,
  listPath = PUBLISH_LIST_PATH,
  limit,
  publicVideo,
  accessToken,
  quotaProject,
  flipUploadedVideosPublicImpl = flipUploadedVideosPublic,
  publishEntryImpl = publishEntry,
  readPipelineVersionImpl = readPipelineVersion,
  requireFileImpl = requireFile,
  log = console.log,
}) {
  if (publicVideo) {
    await flipUploadedVideosPublicImpl({ list, accessToken, quotaProject, log });
    return list;
  }

  const waiting = selectPendingUploads(list, log);
  const pending = waiting.slice(0, limit);
  if (pending.length === 0) {
    log("Nothing to upload: every publish:true entry with a recording already has a videoId.");
    return list;
  }

  for (const entry of pending) {
    requireFileImpl(entry.videoFile, `video file for ${entry.id}`);
    requireFileImpl(entry.captionFile, `caption file for ${entry.id}`);
    readPipelineVersionImpl(entry.videoFile);
  }

  // A description that links to another video goes out after the video it links to.
  const linkTargetsFirst = [...pending].sort((a, b) => Number(hasVideoLink(a)) - Number(hasVideoLink(b)));
  let current = list;
  // The copy under web/public is of videos/publish.json alone.
  const listWriters =
    listPath === PUBLISH_LIST_PATH
      ? {}
      : { savePublishListImpl: (recorded) => savePublishList(recorded, listPath), copyVideosManifestImpl: () => {} };
  for (const pendingEntry of linkTargetsFirst) {
    const entry = current.videos.find((video) => video.id === pendingEntry.id);
    current = await publishEntryImpl({
      entry,
      list: current,
      accessToken,
      quotaProject,
      publicVideo: false,
      pipelineVersion: readPipelineVersionImpl(entry.videoFile),
      log,
      ...listWriters,
    });
  }
  if (waiting.length > pending.length) {
    log(`${waiting.length - pending.length} entries still wait for upload, held by --limit.`);
  }
  return current;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
