// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/videoChangeWorkflows.test.js
// What a push starts when it changes the videos: a release, the light publish, and the test tiers.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { minimatch } from "minimatch";
import { describe, expect, test } from "vitest";
import { VIDEO_SITE_PAGES } from "../../scripts/lib/video/videoSiteFiles.mjs";

const workflow = (name) => load(readFileSync(`.github/workflows/${name}`, "utf8"));
const RELEASE_PATHS = workflow("deploy.yml").on.push.paths;
const PUBLISH_PATHS = workflow("publish-videos.yml").on.push.paths;
const VIDEO_PATHS = ["web/public/videos/**", ...VIDEO_SITE_PAGES.map((page) => `web/public/${page}`)];

// GitHub reads the patterns in order: a match takes the file in, and a later match with ! takes it out again. The run
// starts when one changed file is in at the end.
function startsRun(patterns, changedFiles) {
  return changedFiles.some((file) =>
    patterns.reduce((isIn, pattern) => {
      const isExclusion = pattern.startsWith("!");
      return minimatch(file, isExclusion ? pattern.slice(1) : pattern, { dot: true, nonegate: true }) ? !isExclusion : isIn;
    }, false),
  );
}

function tiersOf(changedFiles) {
  const output = execFileSync("node", ["scripts/changed-tiers.mjs"], { input: changedFiles.join("\n"), encoding: "utf8" });
  return Object.fromEntries(
    output
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
}

describe("the push filters", () => {
  test("a release leaves out the light publish's closed list, and nothing else", () => {
    expect(RELEASE_PATHS.filter((path) => path.startsWith("!")).sort()).toEqual(VIDEO_PATHS.map((path) => `!${path}`).sort());
  });

  test("no later pattern takes a video file back into a release", () => {
    const lastInclusion = RELEASE_PATHS.findLastIndex((path) => !path.startsWith("!"));
    expect(RELEASE_PATHS.findIndex((path) => path.startsWith("!"))).toBeGreaterThan(lastInclusion);
  });

  test("the light publish starts for its closed list and the list's source", () => {
    expect([...PUBLISH_PATHS].sort()).toEqual([...VIDEO_PATHS, "videos/publish.json"].sort());
  });
});

const RECORDING = ["videos/publish.json", "web/public/videos/publish.json", "web/public/watch/index.html"];

describe.each([
  ["a new recording", RECORDING, { release: false, publish: true, code: "true", build: "false" }],
  ["a video's frames", ["web/public/videos/tour/a.webp"], { release: false, publish: true, code: "true", build: "false" }],
  ["a videos page", ["web/public/videos-hmrc-vat.html"], { release: false, publish: true, code: "true", build: "false" }],
  ["a scene script", ["videos/tour.json"], { release: false, publish: false, code: "true", build: "false" }],
  ["a recording with notes", [...RECORDING, "videos/PUBLISH.md"], { release: false, publish: true, code: "true", build: "false" }],
  ["a recording and a page", [...RECORDING, "web/public/about.html"], { release: true, publish: true, code: "true", build: "true" }],
  ["a recording and a Lambda", [...RECORDING, "app/lib/env.js"], { release: true, publish: true, code: "true", build: "true" }],
  ["a new videos page", ["web/public/videos-new.html"], { release: true, publish: false, code: "true", build: "true" }],
  ["the videos page's script", ["web/public/videos.page.js"], { release: true, publish: false, code: "true", build: "true" }],
  ["a page of the site", ["web/public/index.html"], { release: true, publish: false, code: "true", build: "true" }],
  ["Markdown alone", ["README.md"], { release: false, publish: false, code: "false", build: "false" }],
])("a push of %s", (name, changedFiles, expected) => {
  test(`${expected.release ? "starts" : "starts no"} release, ${expected.publish ? "starts" : "starts no"} light publish`, () => {
    expect({ release: startsRun(RELEASE_PATHS, changedFiles), publish: startsRun(PUBLISH_PATHS, changedFiles) }).toEqual({
      release: expected.release,
      publish: expected.publish,
    });
  });

  test("runs the test tiers that it can reach", () => {
    expect(tiersOf(changedFiles)).toEqual({ code: expected.code, build: expected.build });
  });
});

test("a change that is not known runs every tier", () => {
  expect(tiersOf([])).toEqual({ code: "true", build: "true" });
});

describe("the jobs of a push that changes videos alone", () => {
  const jobs = {
    ...workflow("test.yml").jobs,
    ...workflow("test-unit.yml").jobs,
    ...workflow("test-cdk.yml").jobs,
    ...workflow("test-behaviour.yml").jobs,
  };
  const needsBuild = (job) => /(outputs|inputs)\.build == 'true'/.test(jobs[job].if ?? "");

  test.each(["mvn-test", "cdk-synth", "npm-test-cdk-ci", "npm-test-cdk-prod", "npm-browser-test-shard", "simulator-suites"])(
    "%s is skipped",
    (job) => expect(needsBuild(job)).toBe(true),
  );

  test.each(["npm-test", "npm-unit-test", "npm-test-web-unit", "lint-js"])("%s runs", (job) => {
    expect(needsBuild(job)).toBe(false);
    expect(jobs[job].if).toMatch(/\.code == 'true'/);
  });
});

describe("a run of the light publish", () => {
  const publishWorkflow = workflow("publish-videos.yml");

  test("by hand as a dry run waits in a group of its own, so it cancels no publish that waits", () => {
    const { group } = publishWorkflow.concurrency;
    const groupOf = (inputs) =>
      group.replace(/\$\{\{ (.+?) \}\}/g, (whole, expression) =>
        new Function("inputs", `return ${expression.replace(/inputs\.([\w-]+)/g, "inputs['$1']")}`)(inputs),
      );
    expect(groupOf({})).toBe("publish-videos-prod");
    expect(groupOf({ "environment-name": "prod", "dry-run": false })).toBe("publish-videos-prod");
    expect(groupOf({ "environment-name": "prod", "dry-run": true })).toBe("publish-videos-prod-dry-run");
  });

  test("says after a long wait what a release that is still running does not carry", () => {
    const { run } = publishWorkflow.jobs.wait.steps.find((step) => step.name === "Stop when a release is still in progress");
    expect(run).not.toContain("carries main's list");
    expect(run).toMatch(/nothing was published.*started before the change to the videos does not carry it.*[Rr]un this workflow again/);
  });
});

test("the video-publish skill makes an old recording unlisted after the live list is read back, and deletes none", () => {
  const skill = readFileSync(".claude/skills/video-publish/SKILL.md", "utf8");
  const section = skill.slice(skill.indexOf("## Re-publishing a changed recording"));
  expect(section).not.toMatch(/DELETE|delete the old/);
  expect(section.indexOf("The live videos/publish.json is the one")).toBeGreaterThan(-1);
  expect(section.indexOf('privacyStatus: "unlisted"')).toBeGreaterThan(section.indexOf("The live videos/publish.json is the one"));
});
