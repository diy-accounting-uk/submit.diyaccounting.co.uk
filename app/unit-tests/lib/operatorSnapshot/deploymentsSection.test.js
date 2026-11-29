// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import {
  appStackParts,
  buildDeploymentsSection,
  claimOf,
  firstFailedEvent,
  nextSelfDestructAt,
} from "@app/lib/operatorSnapshot/deploymentsSection.js";

const NOW = new Date("2026-11-29T12:00:00Z");

const stack = (name, status, createdAt) => ({ name, status, createdAt });

describe("deploymentsSection", () => {
  test("groups the app stacks by deployment and leaves out the environment stacks", () => {
    const section = buildDeploymentsSection({
      envName: "ci",
      stacks: [
        stack("ci-set1-app-AuthStack", "CREATE_COMPLETE", "2026-11-29T08:00:00Z"),
        stack("ci-set1-app-HmrcStack", "UPDATE_COMPLETE", "2026-11-29T07:00:00Z"),
        stack("ci-set2-app-AuthStack", "CREATE_COMPLETE", "2026-11-29T10:30:00Z"),
        stack("ci-env-IdentityStack", "UPDATE_COMPLETE", "2026-01-01T00:00:00Z"),
      ],
      lastKnownGood: null,
      claims: [],
      now: NOW,
    });

    expect(section.envName).toBe("ci");
    expect(section.readAt).toBe("2026-11-29T12:00:00.000Z");
    expect(section.deployments.map(({ name, stackCount, createdAt, ageHours }) => ({ name, stackCount, createdAt, ageHours }))).toEqual([
      { name: "ci-set2", stackCount: 1, createdAt: "2026-11-29T10:30:00Z", ageHours: 1 },
      { name: "ci-set1", stackCount: 2, createdAt: "2026-11-29T07:00:00Z", ageHours: 5 },
    ]);
  });

  test("gives a deployment its worst stack status: failed before changing before settled", () => {
    const section = buildDeploymentsSection({
      envName: "ci",
      stacks: [
        stack("ci-set1-app-AuthStack", "CREATE_COMPLETE", "2026-11-29T08:00:00Z"),
        stack("ci-set1-app-ApiStack", "UPDATE_IN_PROGRESS", "2026-11-29T08:00:00Z"),
        stack("ci-set2-app-AuthStack", "UPDATE_IN_PROGRESS", "2026-11-29T08:00:00Z"),
        stack("ci-set2-app-ApiStack", "UPDATE_ROLLBACK_COMPLETE", "2026-11-29T08:00:00Z"),
      ],
      lastKnownGood: null,
      claims: [],
      now: NOW,
    });

    const byName = Object.fromEntries(section.deployments.map((deployment) => [deployment.name, deployment]));
    expect(byName["ci-set1"]).toMatchObject({ status: "UPDATE_IN_PROGRESS", failed: false });
    expect(byName["ci-set2"]).toMatchObject({ status: "UPDATE_ROLLBACK_COMPLETE", failed: true });
  });

  test("names a failed deployment's first failed resource with CloudFormation's reason", () => {
    const section = buildDeploymentsSection({
      envName: "ci",
      stacks: [
        stack("ci-set1-app-ApiStack", "UPDATE_ROLLBACK_COMPLETE", "2026-11-29T08:00:00Z"),
        stack("ci-set1-app-EdgeStack", "CREATE_FAILED", "2026-11-29T08:00:00Z"),
      ],
      lastKnownGood: null,
      claims: [],
      stackEvents: {
        "ci-set1-app-ApiStack": [
          { logicalResourceId: "ci-set1-app-ApiStack", status: "UPDATE_ROLLBACK_COMPLETE", time: "2026-11-29T09:10:00Z" },
          {
            logicalResourceId: "Route",
            resourceType: "AWS::ApiGatewayV2::Route",
            status: "UPDATE_FAILED",
            reason: "Resource handler returned message: conflict",
            time: "2026-11-29T09:02:00Z",
          },
          {
            logicalResourceId: "Integration",
            resourceType: "AWS::ApiGatewayV2::Integration",
            status: "UPDATE_FAILED",
            reason: "Invalid Lambda ARN",
            time: "2026-11-29T09:01:00Z",
          },
        ],
        "ci-set1-app-EdgeStack": [
          {
            logicalResourceId: "Distribution",
            resourceType: "AWS::CloudFront::Distribution",
            status: "CREATE_FAILED",
            reason: "Later failure",
            time: "2026-11-29T09:05:00Z",
          },
        ],
      },
      now: NOW,
    });

    expect(section.deployments[0].firstFailure).toEqual({
      stack: "ci-set1-app-ApiStack",
      resource: "Integration",
      resourceType: "AWS::ApiGatewayV2::Integration",
      status: "UPDATE_FAILED",
      reason: "Invalid Lambda ARN",
      time: "2026-11-29T09:01:00Z",
    });
  });

  test("marks the last-known-good deployment and joins each slot's claim to its deployment", () => {
    const section = buildDeploymentsSection({
      envName: "ci",
      stacks: [
        stack("ci-set1-app-AuthStack", "CREATE_COMPLETE", "2026-11-29T08:00:00Z"),
        stack("ci-set2-app-AuthStack", "CREATE_COMPLETE", "2026-11-29T09:00:00Z"),
      ],
      lastKnownGood: "ci-set1",
      claims: [claimOf("ci-set2", JSON.stringify({ ref: "refs/heads/claude/x", runId: 4421, claimedAt: "2026-11-29T08:55:00Z" }))],
      now: NOW,
    });

    const byName = Object.fromEntries(section.deployments.map((deployment) => [deployment.name, deployment]));
    expect(section.lastKnownGood).toBe("ci-set1");
    expect(byName["ci-set1"]).toMatchObject({ lastKnownGood: true, claim: null });
    expect(byName["ci-set2"]).toMatchObject({
      lastKnownGood: false,
      claim: { ref: "refs/heads/claude/x", runId: "4421", claimedAt: "2026-11-29T08:55:00Z" },
    });
    expect(section.claims).toEqual([{ slot: "ci-set2", ref: "refs/heads/claude/x", runId: "4421", claimedAt: "2026-11-29T08:55:00Z" }]);
  });

  test("gives each deployment the next firing of its self-destruct schedule", () => {
    const section = buildDeploymentsSection({
      envName: "ci",
      stacks: [stack("ci-set1-app-SelfDestructStack", "CREATE_COMPLETE", "2026-11-29T08:00:00Z")],
      lastKnownGood: null,
      claims: [],
      selfDestruct: { "ci-set1": { startAt: "2026-11-29T10:00Z", delayHours: 3 } },
      now: NOW,
    });

    expect(section.deployments[0].selfDestructAt).toBe("2026-11-29T13:00:00.000Z");
  });

  test("an account with no app stack has no deployments", () => {
    const section = buildDeploymentsSection({ envName: "prod", stacks: [], lastKnownGood: null, claims: [], now: NOW });

    expect(section).toEqual({ envName: "prod", readAt: "2026-11-29T12:00:00.000Z", lastKnownGood: null, deployments: [], claims: [] });
  });

  describe("nextSelfDestructAt", () => {
    test("is the start while the start is ahead", () => {
      expect(nextSelfDestructAt({ startAt: "2026-11-29T14:30:00Z", delayHours: 6 }, NOW)).toBe("2026-11-29T14:30:00.000Z");
    });

    test("is the first firing at or after now once the start has passed", () => {
      expect(nextSelfDestructAt({ startAt: "2026-11-28T12:00:00Z", delayHours: 6 }, NOW)).toBe("2026-11-29T12:00:00.000Z");
      expect(nextSelfDestructAt({ startAt: "2026-11-28T12:01:00Z", delayHours: 6 }, NOW)).toBe("2026-11-29T12:01:00.000Z");
    });

    test("is null without a readable start or a positive delay", () => {
      expect(nextSelfDestructAt({ startAt: "soon", delayHours: 6 }, NOW)).toBeNull();
      expect(nextSelfDestructAt({ startAt: "2026-11-28T12:00:00Z", delayHours: 0 }, NOW)).toBeNull();
    });
  });

  test("an app stack name splits into its deployment and stack, and any other name does not", () => {
    expect(appStackParts("prod-f1db611-app-ApiStack")).toEqual({ deployment: "prod-f1db611", stack: "ApiStack" });
    expect(appStackParts("prod-env-DataStack")).toBeNull();
  });

  test("a stack with no failed event has no first failure", () => {
    expect(firstFailedEvent([{ logicalResourceId: "x", status: "UPDATE_COMPLETE", time: "2026-11-29T09:00:00Z" }])).toBeNull();
  });

  test("a claim value that is not the deploy's record keeps the slot with nothing known", () => {
    expect(claimOf("ci-set1", "not json")).toEqual({ slot: "ci-set1", ref: null, runId: null, claimedAt: null });
  });
});
