// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/browserTestShard.test.js
//
// The browser shards of test-unit.yml: scripts/browser-test-shard.mjs gives each file to one shard, by
// the time it took, and the workflow runs what the script prints.

import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { browserTestFiles, shardsByTime, timesFromLogs } from "../../scripts/browser-test-shard.mjs";

const workflow = load(readFileSync(".github/workflows/test-unit.yml", "utf8"));
const shardJob = workflow.jobs["npm-browser-test-shard"];
const shardStep = shardJob.steps.find((step) => step.run?.includes("browser-test-shard.mjs"));
const total = shardJob.strategy.matrix.shard.length;
const times = JSON.parse(readFileSync("scripts/browser-test-times.json", "utf8"));

describe("the browser test shards", () => {
  it("run every browser test file once", () => {
    const files = browserTestFiles();
    expect(files.length).toBeGreaterThan(200);
    expect(shardsByTime(files, times, total).flat().sort()).toEqual(files);
  });

  it("take about the same time", () => {
    const seconds = shardsByTime(Object.keys(times), times, total).map((files) => files.reduce((sum, file) => sum + times[file], 0));
    expect(Math.max(...seconds) - Math.min(...seconds)).toBeLessThan(120);
  });

  it("keep the longest files apart, whatever their names", () => {
    expect(shardsByTime(["a", "b", "c", "d"], { a: 100, b: 90, c: 10, d: 5 }, 2)).toEqual([
      ["a", "d"],
      ["b", "c"],
    ]);
  });

  it("count a file with no time as an average one", () => {
    expect(shardsByTime(["a", "b", "new"], { a: 30, b: 10 }, 2)).toEqual([["a"], ["b", "new"]]);
    expect(shardsByTime(["x", "y"], {}, 2)).toEqual([["x"], ["y"]]);
  });

  it("read the seconds of a file from the logs of its rounds", () => {
    const line = (mark, file, time) =>
      `2026-01-01T00:00:00.0000000Z   \u001b[32m${mark}\u001b[39m  12 [browser-tests] › web/browser-tests/${file}:4:3 › Page › says (a) thing\u001b[2m (${time})\u001b[22m`;
    const first = [line("✓", "a.browser.test.js", "500ms"), line("✘", "a.browser.test.js", "1.5s"), line("✓", "b.browser.test.js", "1.2m")];
    const second = [line("✓", "a.browser.test.js", "4s"), "a line with no result"];
    expect(timesFromLogs([first.join("\n"), second.join("\r\n")])).toEqual({
      "web/browser-tests/a.browser.test.js": 3,
      "web/browser-tests/b.browser.test.js": 72,
    });
  });

  it("run in the workflow with the matrix's own total, and stop when the script fails", () => {
    expect(shardJob.strategy.matrix.shard).toEqual(Array.from({ length: total }, (_, index) => index + 1));
    expect(shardStep.env.SHARD).toBe(`\${{ matrix.shard }}/${total}`);
    expect(shardStep.run).toMatch(/^set -euo pipefail\nFILES=\$\(node scripts\/browser-test-shard\.mjs "\$SHARD"\)\n/);
    const printed = execFileSync("node", ["scripts/browser-test-shard.mjs", `1/${total}`], { encoding: "utf8" });
    expect(printed.trim().split("\n")).toEqual(shardsByTime(browserTestFiles(), times, total)[0]);
  });

  it("run four tests at once, past Playwright's own cap of half the CPUs", () => {
    expect(shardStep.env.PW_BROWSER_WORKERS).toBe("4");
    expect(shardStep.run).toContain('npx playwright test --project=browser-tests --workers="$PW_BROWSER_WORKERS" $FILES');
  });

  it("keep a trace and a screenshot of a failed test, and nothing of a passed one", () => {
    const readBrowserProject = (env) =>
      JSON.parse(
        execFileSync(
          "node",
          [
            "--input-type=module",
            "-e",
            'const { default: config } = await import("./playwright.config.js"); const { workers, use } = config.projects.find(({ name }) => name === "browser-tests"); console.log(JSON.stringify({ workers, video: use.video, trace: use.trace, screenshot: use.screenshot }));',
          ],
          { encoding: "utf8", env: { PATH: process.env.PATH, ...env } },
        ),
      );
    const { SHARD, ...recording } = shardStep.env;
    expect(readBrowserProject(recording)).toEqual({ workers: 4, video: "off", trace: "retain-on-failure", screenshot: "only-on-failure" });
    expect(readBrowserProject({ ...recording, TEST_AUTH_PASSWORD: "x" }).trace).toBeUndefined();
  });
});
