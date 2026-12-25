#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-225 Publish the videos to the live site without a release
// - **Use when:** `videos/publish.json` names a new recording, or a video's frames or a videos page changed, and the live site must show it without a release.
// - **Does:** publish-videos.mjs renders the pages of the web root as a release does, and uploads the files that a change of videos reaches (the closed list in videoSiteFiles.mjs) to the bucket of the live deployment. It uploads a file only when the live copy differs, invalidates only what it uploaded, deletes nothing, and reads the live list back. It refuses when the two copies of the list differ, when a published video has no id, or no frames while none is awaited, when the go or the watch page is not built from the list, when the list loses more than three published videos (`--allow-removals` lets it), when a page is new to the live site, or when a page that it uploads needs a script, a stylesheet or a picture that differs on the live site. publish-videos.yml runs it on a push to `main` that changes a video file, after a release in progress has ended.
// - **Run:** `node scripts/publish-videos.mjs --environment <ci|prod> [--dry-run]`; `node scripts/publish-videos.mjs --environment prod --dry-run --live-folder <folder>`; `gh workflow run publish-videos.yml`
// - **Entry:** `scripts/publish-videos.mjs:publishVideos`; `.github/workflows/publish-videos.yml`
// - **Files:** scripts/publish-videos.mjs, scripts/lib/video/videoSiteFiles.mjs, scripts/lib/liveSite.mjs, .github/workflows/publish-videos.yml, app/unit-tests/scripts/publishVideos.test.js
// - **Keywords:** publish videos, light publish, new recording, publish.json, no release, watch page, closed list, invalidate, dry run
// - **Related:** OPS-07, OPS-138, OPS-213
// @end-capability

// Usage: node scripts/publish-videos.mjs --environment <ci|prod> [--dry-run] [--live-folder <folder>] [--allow-removals]
// --dry-run prints what the run would upload and invalidate, and changes nothing.
// --allow-removals lets the list lose more than three published videos of the live list.
// --live-folder reads a folder in place of the live site, needs no AWS access, and is for a dry run only.

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  capture,
  distributionIdOf,
  injectRumConfig,
  invalidatePaths,
  lastKnownGoodDeployment,
  originBucketOf,
  rumConfigOf,
} from "./lib/liveSite.mjs";
import {
  contentTypeOf,
  isVideoSiteFile,
  SHORT_LINK_PAGES,
  VIDEO_LIST_CACHE_CONTROL,
  VIDEO_LIST_FILE,
  VIDEO_SITE_PAGES,
} from "./lib/video/videoSiteFiles.mjs";
import { loadPublishList } from "./lib/video/shortLinkPage.mjs";
import { renderGoPage } from "./build-go-links.mjs";
import { renderWatchPage } from "./build-watch-links.mjs";
import { publishContent } from "./publish-content.mjs";
import { publishCssBundle } from "./publish-css-bundle.mjs";
import { publishLlms } from "./publish-llms.mjs";
import { publishSitemap } from "./publish-sitemap.mjs";
import { videoPosterSrc } from "../web/public/widgets/video-walkthrough.js";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUCKET_REGION = "us-east-1";
const BASE_URLS = { ci: "https://ci-submit.diyaccounting.co.uk/", prod: "https://submit.diyaccounting.co.uk/" };
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
// A release gives each file the same life in a browser and in CloudFront.
const RELEASE_LIFE_MS = 5 * 60 * 1000;
const MOST_REMOVALS = 3;
// CloudFront runs 15 wildcards at a time for a distribution. This leaves room for the short links and another run.
const MOST_VIDEO_WILDCARDS = 10;
// A recording of test cases for a plugin's reviewer, with no steps to show as frames.
const VIDEOS_WITHOUT_FRAMES = new Set(["chatgpt-plugin-review-test-cases"]);

const md5 = (body) => createHash("md5").update(body).digest("hex");

const posterFileOf = (videoId) => videoPosterSrc(videoId).replace(/^\//, "");

/** What is wrong with the list of videos and its frames, one line for each problem. */
export function videoListProblems(repositoryRoot) {
  const webRoot = join(repositoryRoot, "web", "public");
  const source = readFileSync(join(repositoryRoot, "videos", "publish.json"), "utf8");
  if (source !== readFileSync(join(webRoot, VIDEO_LIST_FILE), "utf8")) {
    return [`videos/publish.json and web/public/${VIDEO_LIST_FILE} differ: run npm run videos:manifest`];
  }
  return JSON.parse(source)
    .videos.filter((video) => video.publish)
    .flatMap((video) => {
      const problems = [];
      if (!YOUTUBE_ID.test(video.videoId ?? "")) problems.push(`${video.id} is published and has no YouTube id`);
      // A step whose picture is the same as the step before holds no thumbnail of its own.
      // An entry waiting for its recording holds its steps as text, with no frame to look for.
      const steps = video.awaitingRecording ? [] : (video.walkthrough ?? []);
      const frames = steps.flatMap(({ thumb, full }) => (thumb ? [thumb, full] : [full]));
      if (frames.length === 0 && !video.awaitingRecording && !VIDEOS_WITHOUT_FRAMES.has(video.id))
        problems.push(`${video.id} is published and has no frames`);
      const missing = [posterFileOf(video.id), ...frames].filter((frame) => !frame || !existsSync(join(webRoot, frame)));
      return [...problems, ...missing.map((frame) => `${video.id} names ${frame}, which is not in web/public`)];
    });
}

/** A list that loses more than a few of the live list's published videos, which is a mistake more often than a wish. */
export function removalProblems(liveList, list) {
  const publishedIds = ({ videos }) => videos.filter((video) => video.publish && video.videoId).map(({ id }) => id);
  const kept = new Set(publishedIds(list));
  const lost = publishedIds(liveList).filter((id) => !kept.has(id));
  if (lost.length <= MOST_REMOVALS) return [];
  return [
    `${lost.length} published videos of the live list are not published here: ${lost.join(", ")}. To take them off the site, run it by hand with --allow-removals`,
  ];
}

/** The symbolic links under a web root. A render would write through one, and an upload would send the file that it leads to. */
export function linkProblems(webRoot) {
  return readdirSync(webRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isSymbolicLink())
    .map((entry) => `${relative(webRoot, join(entry.parentPath, entry.name))} is a symbolic link`);
}

/** The pages of the short links that are not the ones that the list gives. */
export async function shortLinkPageProblems(repositoryRoot) {
  const webRoot = join(repositoryRoot, "web", "public");
  const list = loadPublishList(join(webRoot, VIDEO_LIST_FILE));
  const rendered = { "go/index.html": await renderGoPage(list), "watch/index.html": await renderWatchPage(list) };
  return SHORT_LINK_PAGES.filter((page) => readFileSync(join(webRoot, page), "utf8") !== rendered[page]).map(
    (page) => `${page} is not the page that the list gives: run npm run build:${posix.dirname(page)}-links`,
  );
}

/** The files of the closed list that a web root holds, sorted. A file under videos/ that the list does not take is refused. */
export function videoSiteFilesOf(webRoot) {
  const frames = readdirSync(join(webRoot, "videos"), { recursive: true })
    .map((path) => posix.join("videos", path.replaceAll("\\", "/")))
    .filter((path) => statSync(join(webRoot, path)).isFile());
  const files = [...frames, ...VIDEO_SITE_PAGES.filter((page) => existsSync(join(webRoot, page)))].sort();
  files.forEach(contentTypeOf);
  return files;
}

const SITE_ADDRESS = /^https:\/\/submit\.diyaccounting\.co\.uk(?=\/)/;
const ASSET_NAME = String.raw`[^\s"'\`()<>,=]+\.(?:m?js|css|png|jpe?g|webp|gif|svg|ico|woff2?)`;
const REFERENCE_END = String.raw`(?=["'\`)\s,>?#]|$)`;
const REFERENCES = {
  ".html": new RegExp(`${ASSET_NAME}${REFERENCE_END}`, "g"),
  ".css": new RegExp(`${ASSET_NAME}${REFERENCE_END}`, "g"),
  // A script names a file in a string; its comments name many that it does not load.
  ".js": new RegExp(String.raw`(?<=["'\`])${ASSET_NAME}(?=["'\`?#])`, "g"),
};

const COMMENTS = { ".html": /<!--[\s\S]*?-->/g, ".css": /\/\*[\s\S]*?\*\//g };

/** The files of the web root that a page, a stylesheet or a script names. A script's address can start at its page. */
function filesNamedIn(webRoot, file) {
  const pattern = REFERENCES[posix.extname(file)];
  if (!pattern) return [];
  const text = readFileSync(join(webRoot, file), "utf8").replace(COMMENTS[posix.extname(file)] ?? /$^/, "");
  return [...text.matchAll(pattern)].flatMap(([address]) => {
    const reference = address.replace(SITE_ADDRESS, "");
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) return [];
    const beside = posix.join("/", posix.dirname(file), reference);
    const candidates = (reference.startsWith("/") ? [reference] : [beside, posix.join("/", reference)]).map((path) => path.slice(1));
    const held = candidates.filter((path) => existsSync(join(webRoot, path)));
    // An import and a tag's address say which file they need, so one that is not here cannot be compared and counts too.
    const isCertain = /^\.{0,2}\//.test(reference) || (file.endsWith(".html") && /\.(css|js)$/.test(reference));
    return held.length === 0 && isCertain ? [candidates[0]] : held;
  });
}

/** The scripts, stylesheets, pictures and fonts of this site that a page needs, and those that they need in turn. */
export function assetsOfPage(webRoot, page) {
  const needed = new Set();
  const waiting = [page];
  while (waiting.length > 0) {
    for (const asset of filesNamedIn(webRoot, waiting.pop())) {
      if (needed.has(asset) || isVideoSiteFile(asset)) continue;
      needed.add(asset);
      if (existsSync(join(webRoot, asset))) waiting.push(asset);
    }
  }
  return [...needed].sort();
}

/** Why the live site cannot take the pages: a page, or an asset that one of them needs, that a release has yet to carry. */
export function liveSiteProblems(webRoot, files, liveFiles) {
  const pages = files.filter((file) => file.endsWith(".html"));
  const needing = new Map();
  for (const page of pages) {
    for (const asset of assetsOfPage(webRoot, page)) needing.set(asset, [...(needing.get(asset) ?? []), page]);
  }
  const isHere = (asset) => existsSync(join(webRoot, asset));
  const assets = [...needing.keys()].sort();
  const behind = assets.filter((asset) => isHere(asset) && liveFiles.get(asset) !== md5(readFileSync(join(webRoot, asset))));
  return [
    ...pages
      .filter((page) => !liveFiles.has(page))
      .map((page) => `${page} is new to the live site, whose page router answers it with 404: the next release carries it`),
    ...assets
      .filter((asset) => !isHere(asset))
      .map((asset) => `${needing.get(asset).join(", ")} needs ${asset}, which is not in web/public`),
    ...behind.map((asset) => {
      const state = liveFiles.has(asset) ? "differs on the live site" : "is not on the live site";
      return `${asset} ${state}, and ${needing.get(asset).join(", ")} needs it: the next release carries the change`;
    }),
  ];
}

/**
 * The paths to invalidate for the uploaded files. A video's frames go as one wildcard, because CloudFront bills each
 * path. The page router serves one page for every address of a short link, so those addresses go with it. The frames of
 * many videos go as the whole folder.
 */
export function invalidationPathsOf(files) {
  const paths = files.map((file) => {
    if (SHORT_LINK_PAGES.includes(file)) return `/${posix.dirname(file)}/*`;
    const [directory, video, frame] = file.split("/");
    return directory === "videos" && frame ? `/videos/${video}/*` : `/${file}`;
  });
  const distinct = [...new Set(paths)].sort();
  const isInFolder = (path) => path.startsWith("/videos/");
  if (distinct.filter((path) => isInFolder(path) && path.endsWith("/*")).length <= MOST_VIDEO_WILDCARDS) return distinct;
  return ["/videos/*", ...distinct.filter((path) => !isInFolder(path))].sort();
}

/** The live site of an environment, through the AWS CLI and the site's public address. */
export function awsLiveSite(environmentName, { run = capture, fetchImpl = fetch } = {}) {
  const baseUrl = BASE_URLS[environmentName];
  const deploymentName = lastKnownGoodDeployment(environmentName, run);
  const bucket = originBucketOf(deploymentName, run);
  const read = async (path) => {
    const response = await fetchImpl(new URL(path, baseUrl), { cache: "no-store" });
    if (!response.ok) throw new Error(`${baseUrl}${path} answered ${response.status}`);
    return response.text();
  };
  return {
    name: `${deploymentName} at ${baseUrl}, s3://${bucket}`,
    deploymentName,
    read,
    rumConfig: () => rumConfigOf(environmentName, run),
    files() {
      const args = ["s3api", "list-objects-v2", "--bucket", bucket, "--region", BUCKET_REGION];
      const listed = JSON.parse(run("aws", [...args, "--query", "Contents[].[Key,ETag]", "--output", "json"]));
      return new Map((listed ?? []).map(([key, etag]) => [key, etag.replaceAll('"', "")]));
    },
    /** Upload the files of a web root, with one command for each content type and life: the CLI uploads several at once. */
    upload(files, webRoot) {
      const expiry = new Date(Date.now() + RELEASE_LIFE_MS).toISOString();
      const groups = Map.groupBy(files, (file) => {
        const life = file === VIDEO_LIST_FILE ? `--cache-control ${VIDEO_LIST_CACHE_CONTROL}` : `--expires ${expiry}`;
        return `--content-type ${contentTypeOf(file)} ${life}`;
      });
      for (const [headers, group] of groups) {
        const folder = mkdtempSync(join(tmpdir(), "publish-videos-upload-"));
        try {
          for (const file of group) cpSync(join(webRoot, file), join(folder, file));
          const options = [...headers.split(" "), "--region", BUCKET_REGION, "--only-show-errors"];
          run("aws", ["s3", "cp", folder, `s3://${bucket}/`, "--recursive", ...options]);
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }
    },
    invalidate: (paths) => invalidatePaths(distributionIdOf(deploymentName, run), paths, run),
  };
}

/** A folder in the place of the live site, for a dry run with no AWS access. */
export function folderLiveSite(folder) {
  const files = readdirSync(folder, { recursive: true })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => statSync(join(folder, path)).isFile());
  return {
    name: folder,
    deploymentName: folder,
    read: async (path) => (path === "submit.deployment-name.txt" ? folder : readFileSync(join(folder, path), "utf8")),
    rumConfig: () => ({ appMonitorId: "dry-run", region: "eu-west-2" }),
    files: () => new Map(files.map((path) => [path, md5(readFileSync(join(folder, path)))])),
    upload: () => {
      throw new Error("A folder is for a dry run only");
    },
    invalidate: () => {
      throw new Error("A folder is for a dry run only");
    },
  };
}

function refuse(problems) {
  if (problems.length > 0) throw new Error(`Nothing was uploaded.\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
}

/** The files in three steps: the frames, the pages that show them, and the list that names them. */
function inUploadOrder(files) {
  const isPage = (file) => file.endsWith(".html");
  return [
    files.filter((file) => !isPage(file) && file !== VIDEO_LIST_FILE),
    files.filter(isPage),
    files.filter((file) => file === VIDEO_LIST_FILE),
  ];
}

/** Render the web root's pages as a release does, in a folder of their own. */
function renderSite(repositoryRoot, renderedRoot, environmentName, rumConfig) {
  cpSync(join(repositoryRoot, "web", "public"), renderedRoot, { recursive: true });
  injectRumConfig(renderedRoot, rumConfig);
  publishSitemap(renderedRoot, environmentName);
  publishContent(renderedRoot, environmentName);
  publishLlms(renderedRoot, environmentName);
  publishCssBundle(renderedRoot);
}

/**
 * @param {object} input
 * @param {"ci"|"prod"} input.environmentName
 * @param {ReturnType<typeof awsLiveSite>} input.site
 * @param {boolean} [input.dryRun]
 * @param {boolean} [input.allowRemovals] - take any number of videos off the live list
 * @param {string} [input.repositoryRoot]
 * @param {(line: string) => void} [input.log]
 * @returns {Promise<{uploaded: string[], paths: string[]}>} what the run uploaded and invalidated, or would have
 */
export async function publishVideos({
  environmentName,
  site,
  dryRun = false,
  allowRemovals = false,
  repositoryRoot = REPOSITORY_ROOT,
  log = console.log,
}) {
  refuse(linkProblems(join(repositoryRoot, "web", "public")));
  refuse(videoListProblems(repositoryRoot));
  refuse(await shortLinkPageProblems(repositoryRoot));
  const served = (await site.read("submit.deployment-name.txt")).trim();
  if (served !== site.deploymentName) {
    refuse([`the site serves ${served}, and the last good release is ${site.deploymentName}: a release or a rollback is in progress`]);
  }
  if (!allowRemovals) {
    const list = loadPublishList(join(repositoryRoot, "videos", "publish.json"));
    refuse(removalProblems(JSON.parse(await site.read(VIDEO_LIST_FILE)), list));
  }
  const rumConfig = site.rumConfig();
  if (!rumConfig.appMonitorId) refuse([`${environmentName} has no RUM app monitor id, which the pages of a release hold`]);

  const workFolder = mkdtempSync(join(tmpdir(), "publish-videos-"));
  try {
    const renderedRoot = join(workFolder, "web");
    renderSite(repositoryRoot, renderedRoot, environmentName, rumConfig);
    const files = videoSiteFilesOf(renderedRoot);
    const liveFiles = site.files();
    const changed = files.filter((file) => liveFiles.get(file) !== md5(readFileSync(join(renderedRoot, file))));
    refuse(liveSiteProblems(renderedRoot, changed, liveFiles));

    const paths = invalidationPathsOf(changed);
    log(`Live site: ${site.name}`);
    log(`${files.length} files on the list, ${changed.length} differ from the live site.`);
    for (const file of changed) log(`${dryRun ? "would upload" : "upload"} ${file}`);
    for (const path of paths) log(`${dryRun ? "would invalidate" : "invalidate"} ${path}`);
    if (dryRun || changed.length === 0) return { uploaded: changed, paths };

    for (const step of inUploadOrder(changed)) site.upload(step, renderedRoot);
    await site.invalidate(paths);
    if ((await site.read(VIDEO_LIST_FILE)) !== readFileSync(join(renderedRoot, VIDEO_LIST_FILE), "utf8")) {
      throw new Error(`The live ${VIDEO_LIST_FILE} is not the one that this run uploaded`);
    }
    log(`The live ${VIDEO_LIST_FILE} is the one that this run uploaded.`);
    return { uploaded: changed, paths };
  } finally {
    rmSync(workFolder, { recursive: true, force: true });
  }
}

export function readOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "environment": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "allow-removals": { type: "boolean", default: false },
      "live-folder": { type: "string" },
    },
  });
  const { environment, "dry-run": dryRun, "allow-removals": allowRemovals, "live-folder": liveFolder } = values;
  if (!Object.hasOwn(BASE_URLS, environment ?? "")) throw new Error("--environment must be ci or prod");
  if (liveFolder && !dryRun) throw new Error("--live-folder is for a dry run only: add --dry-run");
  return { environmentName: environment, dryRun, allowRemovals, liveFolder };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { liveFolder, ...options } = readOptions(process.argv.slice(2));
    const site = liveFolder ? folderLiveSite(resolve(liveFolder)) : awsLiveSite(options.environmentName);
    await publishVideos({ ...options, site });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
