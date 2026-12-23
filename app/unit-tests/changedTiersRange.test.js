// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/changedTiersRange.test.js
// Which changes test.yml's changes job reads: its own step runs here, in a repository with a main and a branch.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { load } from "js-yaml";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const STEP = load(readFileSync(".github/workflows/test.yml", "utf8")).jobs.changes.steps.find((step) => step.id === "check").run;
const FRAME = "web/public/videos/tour/a.webp";

let folder;
let work;
const git = (...args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd: work,
    encoding: "utf8",
  }).trim();

function commit(path) {
  mkdirSync(dirname(join(work, path)), { recursive: true });
  writeFileSync(join(work, path), `${Math.random()}`);
  git("add", path);
  git("commit", "-q", "-m", path);
  return git("rev-parse", "HEAD");
}

function tiers({ branch, before, event = "push" }) {
  const values = {
    "github.event_name": event,
    "github.event.before": before,
    "github.sha": git("rev-parse", "HEAD"),
    "github.event.repository.default_branch": "main",
  };
  const script = STEP.replace(/\$\{\{ ([\w.]+) \}\}/g, (whole, name) => {
    if (!(name in values)) throw new Error(`The step reads ${name}`);
    return values[name];
  });
  const output = join(folder, "output");
  writeFileSync(output, "");
  const env = { ...process.env, BRANCH: branch, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(folder, "summary") };
  execFileSync("bash", ["-e", "-c", script], { cwd: work, env });
  return readFileSync(output, "utf8").trim().split("\n");
}

beforeAll(() => {
  folder = realpathSync(mkdtempSync(join(tmpdir(), "changed-tiers-")));
  work = join(folder, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(folder, "origin.git")]);
  execFileSync("git", ["clone", "-q", join(folder, "origin.git"), work], { stdio: "ignore" });
  for (const file of ["changed-tiers.mjs", "lib/video/videoSiteFiles.mjs"]) cpSync(join("scripts", file), join(work, "scripts", file));
  git("checkout", "-q", "-B", "main");
  commit("README.md");
  git("push", "-q", "origin", "main");
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("a push to a branch", () => {
  test.each([
    ["a frame", FRAME],
    ["Markdown", "NOTES.md"],
  ])("of %s after a push of code runs every tier", (name, path) => {
    git("checkout", "-q", "-B", "feature", "main");
    const before = commit("app/lib/env.js");
    commit(path);
    expect(tiers({ branch: "feature", before })).toEqual(["code=true", "build=true"]);
  });

  test("of frames alone runs the unit tier, also after main has moved on", () => {
    git("checkout", "-q", "-B", "feature", "main");
    const before = commit(FRAME);
    git("checkout", "-q", "main");
    commit("app/lib/other.js");
    git("push", "-q", "origin", "main");
    git("checkout", "-q", "feature");
    commit(FRAME);
    expect(tiers({ branch: "feature", before })).toEqual(["code=true", "build=false"]);
  });
});

test("a push to main reads what that push changed", () => {
  git("checkout", "-q", "main");
  const before = commit("app/lib/env.js");
  commit(FRAME);
  git("push", "-q", "origin", "main");
  expect(tiers({ branch: "main", before })).toEqual(["code=true", "build=false"]);
});

test("a run by hand runs every tier", () => {
  expect(tiers({ branch: "main", before: "", event: "workflow_dispatch" })).toEqual(["code=true", "build=true"]);
});
