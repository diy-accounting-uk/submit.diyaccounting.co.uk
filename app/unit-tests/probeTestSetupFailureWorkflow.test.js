// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/probeTestSetupFailureWorkflow.test.js
//
// probe-test.yml's behaviour-test job: a suite runs only after its sign-in setup succeeded, and a
// setup failure is the probe's failure. The job's steps are walked here with their own `if:`
// expressions, as the runner decides which of them run.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";

const workflow = load(readFileSync(".github/workflows/probe-test.yml", "utf8"));
const job = workflow.jobs["behaviour-test"];

const ENABLE = "Enable native auth on Cognito Hosted UI";
const ENABLE_CALLER_HELD = "Enable native auth on Cognito Hosted UI (caller holds the disable)";
const DISABLE = "Disable native auth on Cognito Hosted UI";
const ENSURE_USER = "Ensure Cognito test user";
const ENSURE_SECOND_USER = "Ensure the second Cognito test user for the pass redemption suite";
const NOT_RUN = "Report that ${{ matrix.suite }}-${{ needs.names.outputs.environment-name }} did not run";
const SUITE = "Run behaviour test ${{ matrix.suite }}-${{ needs.names.outputs.environment-name }}";
const RETRY = "Retry behaviour test ${{ matrix.suite }}-${{ needs.names.outputs.environment-name }}";
const DEPLOY_WAIT = "Wait for a deploy in progress on main before navigating the apex";
const REPORT_STEPS = ["Export DynamoDB data for test users", "Generate test report JSON files", "List artefacts"];

const SCHEDULED_PROBE = {
  "github.event_name": "schedule",
  "github.workflow": "probe-test",
  "matrix.suite": "submitVatBehaviour",
  "needs.names.outputs.environment-name": "prod",
  "needs.params.outputs.generate-test-reports": "true",
  "needs.params.outputs.skip-cleanup": "false",
  "needs.params.outputs.skip-native-auth-disable": "false",
  "steps.auth-provider.outputs.provider": "cognito-native",
};

function evaluate(expression, values, jobFailed) {
  const source = expression
    .replace(/^\$\{\{|\}\}$/g, "")
    .replace(/\b(?:steps|needs|matrix|github)\.[\w.-]+/g, (path) => JSON.stringify(values[path] ?? ""));
  return Function(
    "cancelled",
    "success",
    "failure",
    "always",
    `return Boolean(${source});`,
  )(
    () => false,
    () => !jobFailed,
    () => jobFailed,
    () => true,
  );
}

// Each step's outcome by name, and the job's result, when the named steps fail if they run.
function runJob({ failing = [], values = {} } = {}) {
  const known = { ...SCHEDULED_PROBE, ...values };
  const outcomes = {};
  let jobFailed = false;
  for (const step of job.steps) {
    const condition = step.if === undefined ? "success()" : String(step.if);
    const callsStatusFunction = /\b(?:cancelled|success|failure|always)\(\)/.test(condition);
    const runs = (callsStatusFunction || !jobFailed) && evaluate(condition, known, jobFailed);
    const outcome = !runs ? "skipped" : failing.includes(step.name) ? "failure" : "success";
    outcomes[step.name] = outcome;
    if (step.id) known[`steps.${step.id}.outcome`] = outcome;
    if (outcome === "failure" && step["continue-on-error"] !== true) jobFailed = true;
  }
  return { outcomes, result: jobFailed ? "failure" : "success" };
}

describe("probe-test.yml behaviour-test job", () => {
  it("runs the suite and its reports, and no setup failure report, when sign-in setup succeeds", () => {
    const { outcomes, result } = runJob();

    expect(outcomes[SUITE]).toBe("success");
    REPORT_STEPS.forEach((name) => expect(outcomes[name], name).toBe("success"));
    expect(outcomes[NOT_RUN]).toBe("skipped");
    expect(result).toBe("success");
  });

  it.each([
    ["this job's own native auth enable fails", ENABLE, {}],
    ["the enable under a caller's hold fails", ENABLE_CALLER_HELD, { "needs.params.outputs.skip-native-auth-disable": "true" }],
    ["the test user is not ready", ENSURE_USER, {}],
    ["the second test user is not ready", ENSURE_SECOND_USER, { "matrix.suite": "passRedemptionBehaviour" }],
  ])("fails without running the suite, its retry or its reports when %s", (_case, failingStep, values) => {
    const { outcomes, result } = runJob({ failing: [failingStep], values });

    expect(outcomes[failingStep]).toBe("failure");
    [SUITE, RETRY, ...REPORT_STEPS].forEach((name) => expect(outcomes[name], name).toBe("skipped"));
    expect(outcomes[NOT_RUN]).toBe("success");
    expect(result).toBe("failure");
  });

  it("does not ask for a deploy in progress after a setup failure, so the failure is never recorded as superseded", () => {
    expect(runJob().outcomes[DEPLOY_WAIT]).toBe("success");
    expect(runJob({ failing: [ENABLE] }).outcomes[DEPLOY_WAIT]).toBe("skipped");
  });

  it("still releases the native auth hold after the enable fails", () => {
    expect(runJob({ failing: [ENABLE] }).outcomes[DISABLE]).toBe("success");
  });

  it("still runs the suite when the environment does not use native auth", () => {
    const { outcomes } = runJob({ values: { "steps.auth-provider.outputs.provider": "mock" } });

    expect(outcomes[ENABLE]).toBe("skipped");
    expect(outcomes[SUITE]).toBe("success");
  });

  it("runs a suite that needs no second user, and the suite that needs one when it is ready", () => {
    const oneUser = runJob().outcomes;
    expect(oneUser[ENSURE_SECOND_USER]).toBe("skipped");
    expect(oneUser[SUITE]).toBe("success");

    const twoUsers = runJob({ values: { "matrix.suite": "passRedemptionBehaviour" } }).outcomes;
    expect(twoUsers[ENSURE_SECOND_USER]).toBe("success");
    expect(twoUsers[SUITE]).toBe("success");
  });

  it("still retries a suite that fails after its setup succeeded", () => {
    const { outcomes, result } = runJob({ failing: [SUITE] });

    expect(outcomes[RETRY]).toBe("success");
    expect(result).toBe("success");
  });

  describe("the setup failure report", () => {
    let dir;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "probe-setup-"));
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it.each([
      ["native auth was not enabled on the Cognito Hosted UI", { NATIVE_AUTH: "failure", TEST_USER: "skipped" }],
      ["native auth was not enabled on the Cognito Hosted UI", { NATIVE_AUTH_CALLER_HELD: "failure", TEST_USER: "skipped" }],
      ["the Cognito test user was not ready", { NATIVE_AUTH: "success", TEST_USER: "failure" }],
      ["the second Cognito test user was not ready", { NATIVE_AUTH: "success", TEST_USER: "success", SECOND_TEST_USER: "failure" }],
      ["a step before the sign-in setup failed", { NATIVE_AUTH: "skipped", TEST_USER: "skipped" }],
    ])("says that %s", (cause, stepOutcomes) => {
      const summary = join(dir, "summary.md");
      const script = job.steps
        .find((step) => step.name === NOT_RUN)
        .run.replaceAll("${{ matrix.suite }}", "submitVatBehaviour")
        .replaceAll("${{ needs.names.outputs.environment-name }}", "prod");
      const run = spawnSync("bash", ["-eo", "pipefail", "-c", script], {
        env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: summary, ...stepOutcomes },
        encoding: "utf8",
      });

      const message = `Probe setup failure: ${cause}, so submitVatBehaviour-prod did not run.`;
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toContain(`::error title=Probe setup failure::${message}`);
      expect(readFileSync(summary, "utf8")).toBe(`${message}\n`);
    });
  });
});
