// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/publishVideos.test.js

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  assetsOfPage,
  awsLiveSite,
  folderLiveSite,
  invalidationPathsOf,
  liveSiteProblems,
  publishVideos,
  readOptions,
  videoListProblems,
  videoSiteFilesOf,
} from "../../../scripts/publish-videos.mjs";
import {
  contentTypeOf,
  isVideoSiteFile,
  VIDEO_LIST_FILE,
  VIDEO_PAGES,
  VIDEO_SITE_PAGES,
} from "../../../scripts/lib/video/videoSiteFiles.mjs";
import { injectRumConfig } from "../../../scripts/lib/liveSite.mjs";
import { renderGoPage } from "../../../scripts/build-go-links.mjs";
import { renderWatchPage } from "../../../scripts/build-watch-links.mjs";
import { AREA_PAGES } from "../../../web/public/widgets/video-pages.js";

let repository;
let webRoot;
let released;
const changed = new Map();

// A copy of the repository's own web root and list, to change without a change to the repository.
beforeAll(() => {
  repository = mkdtempSync(join(tmpdir(), "publish-videos-test-"));
  webRoot = join(repository, "web", "public");
  mkdirSync(join(repository, "videos"));
  cpSync("videos/publish.json", join(repository, "videos", "publish.json"));
  cpSync("web/public", webRoot, { recursive: true, filter: (path) => !/web\/public\/(tests|docs|embed)(\/|$)/.test(path) });
  // The web root as a release leaves it: the commands of the release's own workflow, in their order.
  released = join(repository, "released");
  cpSync(webRoot, released, { recursive: true });
  injectRumConfig(released, folderLiveSite(released).rumConfig());
  const { jobs } = load(readFileSync(".github/workflows/deploy-stacks.yml", "utf8"));
  const commands = Object.values(jobs)
    .flatMap(({ steps }) => steps ?? [])
    .flatMap(({ run }) => run?.match(/^node (scripts\/publish-[\w-]+\.mjs) web\/public(.*)$/m) ?? [])
    .filter((part) => part.startsWith("node "));
  expect(commands.length).toBeGreaterThan(3);
  for (const command of commands) {
    const args = command.replace("web/public", released).replace(/\$\{\{ inputs\.environment-name \}\}/, "prod");
    execFileSync("node", args.split(" ").slice(1));
  }
}, 120_000);

afterEach(() => {
  for (const [file, content] of changed) {
    if (content === null) rmSync(file);
    else writeFileSync(file, content);
  }
  changed.clear();
});

afterAll(() => rmSync(repository, { recursive: true, force: true }));

function keep(path) {
  const file = join(repository, path);
  if (!changed.has(file)) changed.set(file, existsSync(file) ? readFileSync(file) : null);
  return file;
}

function change(path, edit) {
  const file = keep(path);
  writeFileSync(file, edit(existsSync(file) ? readFileSync(file, "utf8") : ""));
}

// A new recording of the first video, with the pages that are built from the list.
async function recordAgain() {
  changeBothLists((json) => json.replace(/"videoId": "[^"]+"/, '"videoId": "abcdefghijk"'));
  const html = await renderWatchPage(JSON.parse(readFileSync(join(webRoot, VIDEO_LIST_FILE), "utf8")));
  change("web/public/watch/index.html", () => html);
}

function changeBothLists(edit) {
  change("videos/publish.json", edit);
  change(`web/public/${VIDEO_LIST_FILE}`, edit);
}

describe("the closed list of files", () => {
  test("holds every videos page of the site", () => {
    expect([...VIDEO_PAGES].sort()).toEqual(readdirSync("web/public").filter((name) => /^videos.*\.html$/.test(name)));
    expect(VIDEO_PAGES).toEqual(expect.arrayContaining(Object.values(AREA_PAGES)));
  });

  test.each(["videos/publish.json", "videos/submit-return/a.webp", "videos/posters/tour.jpg", "watch/index.html", "cy/videos.html"])(
    "takes %s",
    (path) => expect(isVideoSiteFile(path)).toBe(true),
  );

  test.each([
    "index.html",
    "submit.env",
    "submit.js",
    "sitemap.xml",
    "videos.page.js",
    "videos-new.html",
    "videos/page.html",
    "videos/script.js",
    "videos/../index.html",
    "/videos/publish.json",
    "../videos/publish.json",
    "watch/other.html",
  ])("refuses %s", (path) => {
    expect(isVideoSiteFile(path)).toBe(false);
    expect(() => contentTypeOf(path)).toThrow(/not on the list of video files/);
  });

  test("a file under videos/ that the list does not take stops the run", () => {
    change("web/public/videos/notes.txt", () => "x");
    expect(() => videoSiteFilesOf(webRoot)).toThrow(/videos\/notes\.txt is not on the list/);
  });
});

describe("the list of videos", () => {
  test("the repository's own list has no problem", () => {
    expect(videoListProblems(process.cwd())).toEqual([]);
  });

  test("names each published video with no YouTube id, and each frame that is not there", () => {
    changeBothLists((json) => {
      const list = JSON.parse(json);
      list.videos[0].videoId = "";
      delete list.videos[1].walkthrough;
      return JSON.stringify(list);
    });
    const { videos } = JSON.parse(readFileSync(join(repository, "videos", "publish.json"), "utf8"));
    rmSync(keep(`web/public/${videos[2].walkthrough[0].full}`));
    expect(videoListProblems(repository)).toEqual([
      `${videos[0].id} is published and has no YouTube id`,
      `${videos[1].id} is published and has no frames`,
      `${videos[2].id} names ${videos[2].walkthrough[0].full}, which is not in web/public`,
    ]);
  });

  test("a video waiting for its recording needs its poster and no frame", () => {
    const waitingId = "submit-return";
    changeBothLists((json) => {
      const list = JSON.parse(json);
      const video = list.videos.find(({ id }) => id === waitingId);
      video.awaitingRecording = true;
      video.walkthrough = video.walkthrough.map(({ scene, headline, caption }) => ({ scene, headline, caption }));
      return JSON.stringify(list);
    });
    expect(videoListProblems(repository)).toEqual([]);
  });

  test("a copy that was not made again is a problem", () => {
    change("videos/publish.json", (json) => `${json}\n`);
    expect(videoListProblems(repository)).toEqual([expect.stringMatching(/differ: run npm run videos:manifest/)]);
  });
});

describe("what a page needs from the live site", () => {
  test("its scripts, its stylesheets and the modules that they import", () => {
    expect(assetsOfPage("web/public", "watch/index.html")).toEqual(
      expect.arrayContaining(["submit.css", "lib/watch-link.js", "lib/video-short-link.js", "widgets/page-chrome.js"]),
    );
    expect(assetsOfPage("web/public", "videos.html")).toEqual(
      expect.arrayContaining(["submit.css", "submit.js", "videos.page.js", "widgets/video-pages.js"]),
    );
  });

  test.each([
    ["an import in an inline module", '<script type="module">import { a } from "/lib/watch-link.js";</script>', "lib/watch-link.js"],
    ["a dynamic import in an inline script", "<script>import('./lib/watch-link.js')</script>", "lib/watch-link.js"],
    ["a script with single quotes", "<script src='lib/env-loader.js'></script>", "lib/env-loader.js"],
    ["a script with no quotes", "<script src=/lib/env-loader.js></script>", "lib/env-loader.js"],
    ["a picture", '<img alt="" src="images/social/og-pass.png">', "images/social/og-pass.png"],
    ["a picture for a wide screen", '<img srcset="favicon-16.png 1x, favicon-32.png 2x">', "favicon-32.png"],
    ["a picture in a style", "<p style=\"background: url('favicon.svg?v=2')\"></p>", "favicon.svg"],
    ["a picture by the site's own address", '<meta content="https://submit.diyaccounting.co.uk/favicon.svg">', "favicon.svg"],
    ["the styles that a stylesheet imports", '<link rel="stylesheet" href="submit.css">', "css/walkthrough.css"],
    ["a script that a script adds to the page", '<script src="widgets/page-chrome.js"></script>', "lib/toml-parser.js"],
  ])("%s", (name, html, asset) => {
    change("web/public/videos-ch.html", () => html);
    expect(assetsOfPage(webRoot, "videos-ch.html")).toContain(asset);
  });

  test("a frame is not one of them, because the same publish carries it", () => {
    change("web/public/videos-ch.html", () => '<img src="videos/posters/submit-return.jpg">');
    expect(assetsOfPage(webRoot, "videos-ch.html")).toEqual([]);
  });

  test("a script that is not here to compare is a problem", () => {
    change("web/public/videos-ch.html", () => '<script type="module">import "./lib/made-by-a-release.js";</script>');
    expect(liveSiteProblems(webRoot, ["videos-ch.html"], folderLiveSite(webRoot).files())).toEqual([
      "videos-ch.html needs lib/made-by-a-release.js, which is not in web/public",
    ]);
  });

  test("a page or an asset that the live site does not hold as it is here is a problem that names it", () => {
    const live = folderLiveSite(webRoot).files();
    expect(liveSiteProblems(webRoot, ["watch/index.html", "videos/publish.json"], live)).toEqual([]);
    live.delete("lib/video-short-link.js");
    live.delete("watch/index.html");
    live.set("css/header.css", "another");
    expect(liveSiteProblems(webRoot, ["watch/index.html"], live)).toEqual([
      "watch/index.html is new to the live site, whose page router answers it with 404: the next release carries it",
      "css/header.css differs on the live site, and watch/index.html needs it: the next release carries the change",
      "lib/video-short-link.js is not on the live site, and watch/index.html needs it: the next release carries the change",
    ]);
  });
});

test("invalidates the uploaded files alone, the frames of a video as one path, and never the whole site", () => {
  expect(
    invalidationPathsOf(["videos/publish.json", "videos/tour/a.webp", "videos/tour/a-thumb.webp", "videos.html", "watch/index.html"]),
  ).toEqual(["/videos.html", "/videos/publish.json", "/videos/tour/*", "/watch/*"]);
  const every = videoSiteFilesOf("web/public");
  expect(invalidationPathsOf(every)).not.toContain("/*");
});

test("invalidates the folder as one path when the frames of many videos change", () => {
  const framesOf = (count) => Array.from({ length: count }, (_, index) => `videos/video-${index}/a.webp`);
  expect(invalidationPathsOf(framesOf(10))).toHaveLength(10);
  expect(invalidationPathsOf([...framesOf(35), "videos/publish.json", "videos.html", "watch/index.html"])).toEqual([
    "/videos.html",
    "/videos/*",
    "/watch/*",
  ]);
  const wildcards = invalidationPathsOf(videoSiteFilesOf("web/public")).filter((path) => path.endsWith("/*"));
  expect(wildcards.length).toBeLessThanOrEqual(15);
});

describe("a publish", () => {
  let calls;
  let puts;
  let live;
  let served;

  // The AWS CLI over a bucket held in memory.
  function run(command, args) {
    calls.push([command.split("/").pop(), ...args].join(" "));
    const line = args.join(" ");
    if (line.startsWith("ssm get-parameter")) return "prod-abc1234";
    if (line.includes("prod-abc1234-app-EdgeStack") && command === "aws") {
      return JSON.stringify({ Stacks: [{ Outputs: [{ OutputKey: "OriginBucketName", OutputValue: "the-bucket" }] }] });
    }
    if (line.includes("prod-env-ObservabilityStack")) {
      return JSON.stringify({ Stacks: [{ Outputs: [{ OutputKey: "RumAppMonitorId", OutputValue: "rum-1" }] }] });
    }
    if (command.endsWith("lookup-cloudfront-distribution.sh")) return "DIST1";
    if (line.startsWith("s3api list-objects-v2")) return JSON.stringify([...live].map(([key, { etag }]) => [key, `"${etag}"`]));
    if (line.startsWith("s3 cp")) {
      expect(args[3]).toBe("s3://the-bucket/");
      const files = folderLiveSite(args[2]).files().keys();
      for (const file of [...files].sort()) {
        puts.push({ file, options: args.slice(4).join(" ") });
        live.set(file, { body: readFileSync(join(args[2], file), "utf8") });
      }
      return "";
    }
    if (line.startsWith("cloudfront")) return "INV1";
    throw new Error(`Unexpected call: ${command} ${line}`);
  }

  const fetchImpl = async (url) => {
    const path = url.pathname.slice(1);
    return new Response(path === "submit.deployment-name.txt" ? served : live.get(path).body);
  };

  const publish = (options = {}) =>
    publishVideos({
      environmentName: "prod",
      site: awsLiveSite("prod", { run, fetchImpl }),
      repositoryRoot: repository,
      log: () => {},
      ...options,
    });

  const uploads = () => puts.map(({ file }) => file);

  // The live site holds what a publish of the repository as it is leaves behind.
  beforeEach(async () => {
    calls = [];
    puts = [];
    served = "prod-abc1234\n";
    live = new Map(folderLiveSite(webRoot).files());
    live.set("submit.css", folderLiveSite(released).files().get("submit.css"));
    for (const [key, etag] of live) live.set(key, { etag, body: "" });
    live.set(VIDEO_LIST_FILE, { ...live.get(VIDEO_LIST_FILE), body: readFileSync(join(webRoot, VIDEO_LIST_FILE), "utf8") });
  });

  test("uploads the files that differ to the live deployment's bucket, the list last, and invalidates those alone", async () => {
    await recordAgain();
    const { uploaded, paths } = await publish();
    expect(puts.at(-1).options).toContain("--content-type application/json --cache-control max-age=300");
    expect(calls.filter((call) => call.includes("--cache-control"))).toHaveLength(1);
    expect(uploads()).toEqual(expect.arrayContaining(uploaded));
    expect(uploads()).toHaveLength(uploaded.length);
    expect(uploaded).toEqual([...VIDEO_PAGES, VIDEO_LIST_FILE, "watch/index.html"].sort());
    expect(uploads().at(-1)).toBe(VIDEO_LIST_FILE);
    expect(paths).toEqual(uploaded.map((file) => (file === "watch/index.html" ? "/watch/*" : `/${file}`)).sort());
    const invalidation = calls.find((call) => call.startsWith("aws cloudfront create-invalidation"));
    expect(invalidation).toContain(`--distribution-id DIST1 --paths ${paths.join(" ")} --region`);
  }, 60_000);

  test("uploads the frames, then the pages that show them, then the list", async () => {
    const { walkthrough } = JSON.parse(readFileSync(join(webRoot, VIDEO_LIST_FILE), "utf8")).videos.find(
      ({ id }) => id === "submit-return",
    );
    live.delete(walkthrough[0].full);
    live.delete("videos/posters/submit-return.jpg");
    live.set(VIDEO_LIST_FILE, { ...live.get(VIDEO_LIST_FILE), etag: "x" });
    await publish();
    const kinds = uploads().map((file) => (file === VIDEO_LIST_FILE ? "list" : file.endsWith(".html") ? "page" : "frame"));
    expect(kinds).toEqual([...Array(2).fill("frame"), ...Array(VIDEO_PAGES.length).fill("page"), "list"]);
  }, 60_000);

  test("uploads many frames in one command for each type of file", async () => {
    const frames = [...live.keys()].filter((file) => /^videos\/.*\.(webp|jpg)$/.test(file)).slice(0, 400);
    for (const frame of frames) live.delete(frame);
    await publish();
    expect(uploads()).toEqual(expect.arrayContaining(frames));
    for (const { file, options } of puts) expect(options).toContain(`--content-type ${contentTypeOf(file)} `);
    const types = new Set([...frames, "videos.html"].map(contentTypeOf));
    expect(calls.filter((call) => call.startsWith("aws s3 cp"))).toHaveLength(types.size);
  }, 60_000);

  test("uploads the pages as a release renders them", async () => {
    await publish();
    const page = live.get("videos-hmrc-vat.html").body;
    expect(page).toContain('id="submit-return"');
    expect(page).toContain('type="text/markdown"');
    expect(page).not.toMatch(/\$\{RUM_APP_MONITOR_ID\}/i);
  }, 60_000);

  test("touches nothing outside the closed list, and deletes nothing", async () => {
    change("web/public/index.html", (html) => `${html}\n`);
    await publish();
    expect(uploads().filter((file) => !isVideoSiteFile(file))).toEqual([]);
    expect(calls.filter((call) => /\b(rm|delete|sync)\b|delete-object|--delete/.test(call))).toEqual([]);
  }, 60_000);

  test.each([
    ["a frame", "web/public/videos/posters/linked.jpg", () => join(repository, "outside.jpg")],
    ["a folder of frames", "web/public/videos/linked", () => join(repository, "videos")],
    ["a page", "web/public/cy/videos.html", () => join(repository, "outside.jpg")],
  ])(
    "refuses %s that is a symbolic link, and leaves the linked file as it is",
    async (name, path, target) => {
      writeFileSync(join(repository, "outside.jpg"), "${RUM_APP_MONITOR_ID}");
      const link = join(repository, path);
      symlinkSync(target(), link);
      try {
        await expect(publish()).rejects.toThrow(`${path.replace("web/public/", "")} is a symbolic link`);
        expect(uploads()).toEqual([]);
        expect(readFileSync(join(repository, "outside.jpg"), "utf8")).toBe("${RUM_APP_MONITOR_ID}");
      } finally {
        rmSync(link);
      }
    },
    60_000,
  );

  test("a dry run reports the same files and changes nothing", async () => {
    const lines = [];
    const { uploaded } = await publish({ dryRun: true, log: (line) => lines.push(line) });
    expect(uploaded).toEqual([...VIDEO_PAGES].sort());
    expect(lines).toContain("would upload videos.html");
    expect(lines).toContain("would invalidate /videos.html");
    expect(calls.filter((call) => /s3 cp|cloudfront/.test(call))).toEqual([]);
  }, 60_000);

  // Take published videos out of both lists, with the pages that are built from the list.
  async function withdraw(count) {
    changeBothLists((json) => {
      const list = JSON.parse(json);
      const gone = new Set(list.videos.filter((video) => video.publish).slice(0, count));
      return JSON.stringify({ ...list, videos: list.videos.filter((video) => !gone.has(video)) });
    });
    const list = JSON.parse(readFileSync(join(webRoot, VIDEO_LIST_FILE), "utf8"));
    const pages = { watch: await renderWatchPage(list), go: await renderGoPage(list) };
    for (const [kind, html] of Object.entries(pages)) change(`web/public/${kind}/index.html`, () => html);
  }

  test("takes three published videos off the live list", async () => {
    await withdraw(3);
    expect((await publish()).uploaded).toContain(VIDEO_LIST_FILE);
  }, 60_000);

  test("refuses to take more than three off the live list, unless the run allows it", async () => {
    await withdraw(4);
    await expect(publish()).rejects.toThrow(/4 published videos of the live list are not published here: .*--allow-removals/s);
    expect(uploads()).toEqual([]);
    expect((await publish({ allowRemovals: true })).uploaded).toContain(VIDEO_LIST_FILE);
  }, 60_000);

  test("fails when the live list is not the one it uploaded", async () => {
    await recordAgain();
    const site = awsLiveSite("prod", { run, fetchImpl });
    const before = await site.read(VIDEO_LIST_FILE);
    const read = async (path) => (path === VIDEO_LIST_FILE ? before : site.read(path));
    await expect(publish({ site: { ...site, read } })).rejects.toThrow(/not the one that this run uploaded/);
  }, 60_000);

  test.each([
    ["the site serves another deployment", () => (served = "prod-new5678"), /the site serves prod-new5678/],
    [
      "a script that a page needs is not live",
      () => live.delete("widgets/video-pages.js"),
      /widgets\/video-pages\.js is not on the live site/,
    ],
    ["the live script is another", () => live.set("widgets/video-pages.js", { etag: "x" }), /widgets\/video-pages\.js differs on the live/],
    ["the live style is another", () => live.set("submit.css", { etag: "x" }), /submit\.css differs on the live site/],
    ["a page is new to the live site", () => live.delete("watch/index.html"), /watch\/index\.html is new to the live site/],
    [
      "the watch page is not built from the list",
      () => changeBothLists((json) => json.replace(/"videoId": "[^"]+"/, '"videoId": "abcdefghijk"')),
      /watch\/index\.html is not the page that the list gives: run npm run build:watch-links/,
    ],
    [
      "the go page is not built from the list",
      () => change("web/public/go/index.html", (html) => html.replace("utm_source=youtube", "utm_source=other")),
      /go\/index\.html is not the page that the list gives: run npm run build:go-links/,
    ],
    ["the two lists differ", () => change("videos/publish.json", (json) => `${json} `), /differ/],
  ])(
    "uploads nothing when %s",
    async (reason, arrange, message) => {
      arrange();
      await expect(publish()).rejects.toThrow(message);
      await expect(publish()).rejects.toThrow(/Nothing was uploaded/);
      expect(uploads()).toEqual([]);
    },
    60_000,
  );
});

test("a publish straight after a release of the same files has nothing to upload", async () => {
  const site = folderLiveSite(released);
  const { uploaded } = await publishVideos({ environmentName: "prod", site, dryRun: true, repositoryRoot: repository, log: () => {} });
  expect(uploaded).toEqual([]);
}, 60_000);

describe("the command line", () => {
  test("takes an environment and a dry run", () => {
    const options = { environmentName: "ci", dryRun: true, allowRemovals: false, liveFolder: undefined };
    expect(readOptions(["--environment", "ci", "--dry-run"])).toEqual(options);
    expect(readOptions(["--environment", "ci", "--dry-run", "--allow-removals"])).toEqual({ ...options, allowRemovals: true });
  });

  test.each([[[]], [["--environment", "staging"]], [["--environment", "toString"]], [["--environment", "prod", "--live-folder", "x"]]])(
    "refuses %j",
    (argv) => expect(() => readOptions(argv)).toThrow(/--environment must be|dry run only/),
  );
});
