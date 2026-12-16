// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// deployWorkflowSelfDestructGuard.test.js -- the deploy.yml guard that refuses a redeploy close to
// its deployment's next self-destruct fire runs only for a run that deploys: a push whose commit
// message holds `skip:` deploys nothing, so the guard has nothing to protect.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { load as loadYaml } from "js-yaml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STEP_NAME = "Refuse the redeploy if this deployment's next self-destruct fire is imminent";

function workflow() {
  return loadYaml(readFileSync(resolve(ROOT, ".github/workflows/deploy.yml"), "utf8"));
}

function jobWithStep() {
  for (const [name, job] of Object.entries(workflow().jobs)) {
    const found = (job.steps || []).find((candidate) => candidate.name === STEP_NAME);
    if (found) return { name, job, step: found };
  }
  return undefined;
}

describe("deploy.yml self-destruct redeploy guard", () => {
  it("sits in the names job, which needs params", () => {
    const { name, job } = jobWithStep();
    expect(name).toBe("names");
    expect(job.needs).toContain("params");
  });

  it("does not run for a run that skips the deploy", () => {
    expect(jobWithStep().step.if).toContain("needs.params.outputs.isSkippingDeploy != 'true'");
  });

  it("still runs for a redeploy of an existing non-prod deployment", () => {
    const condition = jobWithStep().step.if;
    expect(condition).toContain("steps.deployment-config.outputs.environment-name != 'prod'");
    expect(condition).toContain("steps.self-destruct-start.outputs.EXISTING_STACK_FOUND == 'true'");
  });
});
