// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/testShardWeightsWorkflow.test.js
//
// test-unit.yml's browser shards: PWTEST_SHARD_WEIGHTS must hold one weight per shard in the matrix,
// because Playwright refuses a run whose weight count differs from the shard total.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";

const workflow = load(readFileSync(".github/workflows/test-unit.yml", "utf8"));
const shardJob = workflow.jobs["npm-browser-test-shard"];
const shardStep = shardJob.steps.find((step) => step.run?.startsWith("npm run test:browser"));

describe("test-unit.yml browser shards", () => {
  it("gives PWTEST_SHARD_WEIGHTS one whole-number weight per shard in the matrix", () => {
    const weights = shardStep.env.PWTEST_SHARD_WEIGHTS.split(":");

    expect(weights).toHaveLength(shardJob.strategy.matrix.shard.length);
    expect(weights.every((weight) => /^\d+$/.test(weight))).toBe(true);
  });
});
