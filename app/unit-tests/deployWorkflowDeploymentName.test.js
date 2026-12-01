// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// deployWorkflowDeploymentName.test.js -- a dispatch of deploy.yml with a deployment-name outside
// its environment is cancelled, because the activity bus takes events only from roles named
// "{env}-*". The step's own script runs here under bash, with a stub gh on the PATH.

import { describe, it, expect } from "vitest";
import { readFileSync, mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { load as loadYaml } from "js-yaml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STEP_NAME = "Stop a dispatch whose deployment-name is outside its environment";

function step() {
  const workflow = loadYaml(readFileSync(resolve(ROOT, ".github/workflows/deploy.yml"), "utf8"));
  for (const job of Object.values(workflow.jobs)) {
    const found = (job.steps || []).find((candidate) => candidate.name === STEP_NAME);
    if (found) return found;
  }
  return undefined;
}

function run(targetEnvironment, deploymentName) {
  const bin = mkdtempSync(join(tmpdir(), "gh-stub-"));
  writeFileSync(join(bin, "gh"), '#!/bin/sh\necho "gh $*"\n');
  chmodSync(join(bin, "gh"), 0o755);
  const script = step().run.replaceAll("${{ github.run_id }}", "1").replaceAll("${{ github.repository }}", "owner/repo");
  return spawnSync("bash", ["-c", script], {
    env: { PATH: `${bin}:${process.env.PATH}`, TARGET_ENVIRONMENT: targetEnvironment, DEPLOYMENT_NAME: deploymentName },
    encoding: "utf8",
  });
}

describe("deploy.yml deployment-name check", () => {
  it("runs on a dispatch that names a deployment", () => {
    expect(step()).toBeDefined();
    expect(step().if).toContain("inputs.deployment-name != ''");
    expect(step().env.DEPLOYMENT_NAME).toContain("needs.params.outputs.deployment-name");
  });

  it.each([
    ["ci", "ci-set1"],
    ["ci", "ci-leanbuild"],
    ["prod", "prod-1a2b3c4"],
  ])("lets %s take %s", (environment, name) => {
    const result = run(environment, name);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("gh run cancel");
  });

  it.each([
    ["ci", "set1"],
    ["ci", "prod-1a2b3c4"],
    ["prod", "ci-set1"],
    ["ci", "ci-"],
    ["ci", "cileanbuild"],
  ])("cancels %s given %s, and says why", (environment, name) => {
    const result = run(environment, name);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("gh run cancel 1");
    expect(result.stdout).toContain(`must start with '${environment}-'`);
  });
});
