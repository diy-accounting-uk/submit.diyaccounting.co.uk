// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/infra/denyOtherRegionsScp.test.js

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";

const POLICY_PATH = join(process.cwd(), "infra", "organization", "deny-other-regions.json");
const SCP_MAX_CHARACTERS = 5120;

const text = readFileSync(POLICY_PATH, "utf8");
const policy = JSON.parse(text);

describe("infra/organization/deny-other-regions.json", () => {
  const BEDROCK_INFERENCE_ACTIONS = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream", "bedrock:CreateModelInvocationJob"];

  test("is a service control policy of two Deny statements on every resource", () => {
    expect(policy.Version).toBe("2012-10-17");
    expect(policy.Statement.map((statement) => statement.Sid)).toEqual([
      "DenyAllOutsideEuWest2AndUsEast1",
      "DenyBedrockInferenceOutsideEuWest2AndUsEast1",
    ]);
    for (const statement of policy.Statement) {
      expect(statement.Effect).toBe("Deny");
      expect(statement.Resource).toBe("*");
      expect(statement).not.toHaveProperty("Principal");
    }
    expect(policy.Statement[0]).not.toHaveProperty("Action");
  });

  test("denies every request for a Region other than eu-west-2 and us-east-1", () => {
    const [statement] = policy.Statement;
    expect(statement.Condition).toEqual({
      StringNotEquals: { "aws:RequestedRegion": ["eu-west-2", "us-east-1"] },
    });
  });

  test("leaves the global services out of the deny", () => {
    const [statement] = policy.Statement;
    for (const action of ["iam:*", "sts:*", "organizations:*", "cloudfront:*", "route53:*", "support:*"]) {
      expect(statement.NotAction).toContain(action);
    }
    for (const action of ["budgets:*", "ce:*", "health:*", "account:*", "waf:*", "wafv2:*"]) {
      expect(statement.NotAction).toContain(action);
    }
  });

  test("lets a Bedrock call through the global inference profile past the Region deny", () => {
    const [statement] = policy.Statement;
    for (const action of BEDROCK_INFERENCE_ACTIONS) {
      expect(statement.NotAction).toContain(action);
    }
  });

  test("denies Bedrock inference outside the two Regions unless it names a global, eu or us inference profile", () => {
    const [, statement] = policy.Statement;
    expect(statement.Action).toEqual(BEDROCK_INFERENCE_ACTIONS);
    expect(statement.Condition).toEqual({
      StringNotEquals: { "aws:RequestedRegion": ["eu-west-2", "us-east-1"] },
      ArnNotLike: {
        "bedrock:InferenceProfileArn": [
          "arn:aws:bedrock:*:*:inference-profile/global.*",
          "arn:aws:bedrock:*:*:inference-profile/eu.*",
          "arn:aws:bedrock:*:*:inference-profile/us.*",
        ],
      },
    });
  });

  test("lists each excluded action once, each in the service:action form", () => {
    const [statement] = policy.Statement;
    expect(new Set(statement.NotAction).size).toBe(statement.NotAction.length);
    for (const action of statement.NotAction) {
      expect(action).toMatch(/^[a-z0-9-]+:[A-Za-z*]+$/);
    }
  });

  test("is under the 5,120 character limit of a service control policy, as written and minified", () => {
    expect(text.length).toBeLessThan(SCP_MAX_CHARACTERS);
    expect(JSON.stringify(policy).length).toBeLessThan(SCP_MAX_CHARACTERS);
  });
});
