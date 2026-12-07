// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/verifyAnalyticsPipeline.test.js

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve("scripts/verify-analytics-pipeline.sh");
const ANALYTICS_STACK = resolve("infra/main/java/co/uk/diyaccounting/submit/stacks/AnalyticsStack.java");

let dir;

function printProbe(...args) {
  const result = spawnSync("bash", [SCRIPT, "--print-probe", ...args], {
    env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}`, STUB_DIR: dir },
    encoding: "utf8",
  });
  const awsCalled = existsSync(join(dir, "aws-called"));
  return { ...result, lines: result.stdout.trim().split("\n"), awsCalled };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "verify-analytics-pipeline-"));
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "aws"), '#!/bin/bash\ntouch "$STUB_DIR/aws-called"\nexit 1\n');
  chmodSync(join(dir, "bin", "aws"), 0o755);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the probe the analytics pipeline check follows", () => {
  test("lists the day's dt= partition of the curated activity events", () => {
    const { status, lines, awsCalled } = printProbe("prod", "2026-03-07");
    expect(status).toBe(0);
    expect(lines[0]).toBe("curated/activity-events/dt=2026-03-07/");
    expect(awsCalled).toBe(false);
  });

  test("queries the same day by the dt date column in the environment's database", () => {
    const { lines } = printProbe("ci", "2026-03-07");
    expect(lines[1]).toBe("SELECT event, count(*) AS c FROM ci_env_analytics.activity_events_all WHERE dt = DATE '2026-03-07' GROUP BY 1");
  });

  test("matches the prefix Firehose writes and the date partition the table projects", () => {
    const stack = readFileSync(ANALYTICS_STACK, "utf8");
    expect(stack).toContain('ACTIVITY_EVENTS_CURATED_PREFIX = "curated/activity-events/"');
    expect(stack).toContain('.prefix(ACTIVITY_EVENTS_CURATED_PREFIX + "dt=!{timestamp:yyyy-MM-dd}/")');
    expect(stack).toContain('curatedTableParameters.put("projection.dt.format", "yyyy-MM-dd")');
    expect(stack).toMatch(/\.name\("dt"\)\s*\.type\("date"\)/);
  });

  test("refuses a print request without an environment and a day", () => {
    const { status, stdout } = printProbe("ci");
    expect(status).toBe(1);
    expect(stdout).toContain("Usage:");
  });
});
