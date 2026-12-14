// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import {
  roleHeadroom,
  headroomLines,
  parseArgs,
  readAccount,
  DEFAULT_MINIMUM_FREE,
  ROLES_PER_ACCOUNT_QUOTA_CODE,
} from "../../../scripts/iam-role-headroom.mjs";

const rolesOf = (prefix, count) => Array.from({ length: count }, (_, index) => `${prefix}-role-${index}`);

describe("iam-role-headroom", () => {
  test("counts the roles against the quota and names each standing deployment set, most roles first", () => {
    const roleNames = [
      ...rolesOf("prod-env-x", 102),
      ...rolesOf("prod-edef665-app-x", 320),
      ...rolesOf("prod-00dc0dc-app-x", 318),
      "OrganizationAccountAccessRole",
    ];

    const headroom = roleHeadroom({ roleNames, quota: 2000 });

    expect(headroom).toMatchObject({ roles: 741, quota: 2000, free: 1259, minimumFree: 400, ok: true });
    expect(headroom.sets).toEqual([
      { set: "prod-edef665", roles: 320 },
      { set: "prod-00dc0dc", roles: 318 },
    ]);
  });

  test("is not ok when fewer than the minimum are free, and says so with both numbers and the sets", () => {
    const roleNames = [...rolesOf("prod-env-x", 102), ...rolesOf("prod-aaaaaaa-app-x", 320), ...rolesOf("prod-bbbbbbb-app-x", 320)];

    const headroom = roleHeadroom({ roleNames, quota: 1000 });
    const lines = headroomLines(headroom);

    expect(headroom).toMatchObject({ roles: 742, free: 258, ok: false });
    expect(lines[0]).toBe("IAM roles: 742 of 1000 (RolesPerAccount), 258 free; a deploy needs 400 free");
    expect(lines).toContain("  prod-aaaaaaa: 320 roles");
    expect(lines).toContain("  prod-bbbbbbb: 320 roles");
    expect(lines.at(-1)).toMatch(/^Too few IAM roles free: 258 free, 400 needed/);
  });

  test("exactly the minimum free is enough", () => {
    expect(roleHeadroom({ roleNames: rolesOf("ci-env-x", 600), quota: 1000 }).ok).toBe(true);
    expect(roleHeadroom({ roleNames: rolesOf("ci-env-x", 601), quota: 1000 }).ok).toBe(false);
  });

  test("an account with no deployment set says none", () => {
    const lines = headroomLines(roleHeadroom({ roleNames: rolesOf("ci-env-x", 10), quota: 1000 }));
    expect(lines).toContain("Standing deployment sets: none");
  });

  test("a quota that is not a positive number throws", () => {
    expect(() => roleHeadroom({ roleNames: [], quota: Number.NaN })).toThrow(/quota read as NaN/);
    expect(() => roleHeadroom({ roleNames: [], quota: 0 })).toThrow(/quota read as 0/);
  });

  test("takes --minimum-free and refuses anything else", () => {
    expect(parseArgs([])).toEqual({ minimumFree: DEFAULT_MINIMUM_FREE });
    expect(parseArgs(["--minimum-free", "250"])).toEqual({ minimumFree: 250 });
    expect(() => parseArgs(["--minimum-free", "x"])).toThrow(/whole number/);
    expect(() => parseArgs(["--other"])).toThrow(/Unknown argument/);
  });

  test("reads the role names and the RolesPerAccount quota in us-east-1", () => {
    const calls = [];
    const readJson = (args) => {
      calls.push(args);
      return args[0] === "iam" ? ["a", "b"] : 2000;
    };

    expect(readAccount(readJson)).toEqual({ roleNames: ["a", "b"], quota: 2000 });
    expect(calls[0]).toEqual(["iam", "list-roles", "--query", "Roles[].RoleName"]);
    expect(calls[1]).toEqual([
      "service-quotas",
      "get-service-quota",
      "--service-code",
      "iam",
      "--quota-code",
      ROLES_PER_ACCOUNT_QUOTA_CODE,
      "--region",
      "us-east-1",
      "--query",
      "Quota.Value",
    ]);
  });
});
