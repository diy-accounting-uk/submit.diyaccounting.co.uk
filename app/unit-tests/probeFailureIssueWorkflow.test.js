// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/probeFailureIssueWorkflow.test.js
//
// probe-failure-issue.yml's issue body: a suite that failed and a suite that did not run because
// its setup failed are named apart. The step runs here against a stand-in gh command.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";

const workflowNamed = (name) => load(readFileSync(`.github/workflows/${name}`, "utf8"));
const issueStep = workflowNamed("probe-failure-issue.yml").jobs.report.steps[0];
const suiteStepName = workflowNamed("probe-test.yml").jobs["behaviour-test"].steps.find((step) => step.id === "behaviour-test").name;

// Answers the job list through the caller's own --jq filter, and keeps the arguments of a POST.
const GH_STAND_IN = `#!/bin/bash
if [ "$2" = "--method" ]; then printf '%s\\0' "$@" > "$GH_DIR/post"; exit 0; fi
while [ $# -gt 0 ]; do
  if [ "$1" = "--jq" ]; then exec jq -r "$2" "$GH_DIR/jobs.json"; fi
  shift
done
`;

const step = (name, conclusion) => ({ name, conclusion });

function probeJob(suite, conclusion, suiteStepConclusion, failedSteps) {
  const suiteStep = suiteStepName.replace("${{ matrix.suite }}", suite).replace("${{ needs.names.outputs.environment-name }}", "prod");
  return {
    name: `behaviour test ${suite}-prod`,
    conclusion,
    steps: [step("Checkout", "success"), step(suiteStep, suiteStepConclusion), ...failedSteps.map((name) => step(name, "failure"))],
  };
}

const failedSuite = (suite) => probeJob(suite, "failure", "success", [`Retry behaviour test ${suite}-prod`]);
const failedSetup = (suite, ...steps) => probeJob(suite, "failure", "skipped", steps);
const passedSuite = (suite) => probeJob(suite, "success", "success", []);

describe("probe-failure-issue.yml", () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "probe-issue-"));
    writeFileSync(join(dir, "gh"), GH_STAND_IN);
    chmodSync(join(dir, "gh"), 0o755);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function issueFor(jobs) {
    writeFileSync(join(dir, "jobs.json"), JSON.stringify({ jobs }));
    const run = spawnSync("bash", ["-e", "-c", issueStep.run.replaceAll("${{ github.repository }}", "owner/repo")], {
      env: { PATH: `${dir}:${process.env.PATH}`, GH_DIR: dir, RUN_ID: "1", RUN_URL: "https://example.test/runs/1" },
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
    if (!existsSync(join(dir, "post"))) return undefined;
    const fields = readFileSync(join(dir, "post"), "utf8").split("\0");
    const field = (name) => fields.find((value) => value.startsWith(`${name}=`)).slice(name.length + 1);
    return { title: field("title"), body: field("body") };
  }

  it("names a suite that failed as failed", () => {
    const { title, body } = issueFor([failedSuite("submitVatBehaviour"), passedSuite("bundleBehaviour")]);

    expect(title).toBe("[INCIDENT] scheduled probe failure (prod)");
    expect(body).toBe(
      "## Scheduled probe failure\n\nRun: https://example.test/runs/1\nEnvironment: prod\nFailed suite(s):\nsubmitVatBehaviour-prod",
    );
  });

  it("names a setup failure with the first step that failed, and calls no suite failed", () => {
    const { title, body } = issueFor([
      failedSetup("submitVatBehaviour", "Enable native auth on Cognito Hosted UI", "Disable native auth on Cognito Hosted UI"),
    ]);

    expect(title).toBe("[INCIDENT] scheduled probe failure (prod)");
    expect(body).toContain(
      'Setup failure(s), suite not run:\nsubmitVatBehaviour-prod: step "Enable native auth on Cognito Hosted UI" failed',
    );
    expect(body).not.toContain("Failed suite(s)");
    expect(body).not.toContain("Disable native auth");
  });

  it("names a job that ended before its first step as a setup failure", () => {
    const { body } = issueFor([{ name: "behaviour test submitVatBehaviour-prod", conclusion: "failure", steps: [] }]);

    expect(body).toContain("submitVatBehaviour-prod: no step failed, the job did not start its steps");
    expect(body).not.toContain("Failed suite(s)");
  });

  it("names both kinds apart when one run holds both", () => {
    const { body } = issueFor([failedSetup("submitVatBehaviour", "Ensure Cognito test user"), failedSuite("bundleBehaviour")]);

    expect(body).toContain("Failed suite(s):\nbundleBehaviour-prod\n");
    expect(body).toContain('Setup failure(s), suite not run:\nsubmitVatBehaviour-prod: step "Ensure Cognito test user" failed');
  });

  it("opens no issue when no behaviour test job failed", () => {
    expect(issueFor([passedSuite("submitVatBehaviour"), { name: "names", conclusion: "failure", steps: [] }])).toBeUndefined();
  });
});
