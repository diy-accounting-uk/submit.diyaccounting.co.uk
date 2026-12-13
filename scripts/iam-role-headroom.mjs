#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-221 Check the account's IAM role headroom before a deploy
// - **Use when:** a deploy is about to create stacks and the account may be near its IAM role quota, or to see how many roles each standing deployment holds.
// - **Does:** iam-role-headroom.mjs counts the account's IAM roles (aws iam list-roles, every page) and reads the RolesPerAccount quota (Service Quotas, iam L-FE177D64, us-east-1). It prints the count, the quota, the free roles and the roles of each standing deployment set, and exits 1 when fewer than the minimum (400 by default) are free. deploy.yml runs it before the stacks of a prod deploy.
// - **Run:** `node scripts/iam-role-headroom.mjs [--minimum-free 400]`
// - **Entry:** `scripts/iam-role-headroom.mjs:roleHeadroom`
// - **Files:** scripts/iam-role-headroom.mjs, app/unit-tests/scripts/iamRoleHeadroom.test.js, .github/workflows/deploy.yml
// - **Keywords:** iam role quota, RolesPerAccount, role headroom, service quotas, deploy preflight, standing sets
// - **Related:** OPS-145
// @end-capability

// scripts/iam-role-headroom.mjs
//
// A deployment creates about 320 IAM roles, so an account holding several deployment sets beside
// its environment's own roles can run out of RolesPerAccount part way through a deploy, and the
// stacks roll back one by one. This check runs first: it counts the roles, reads the quota, and
// fails with both numbers and the sets standing when too few roles are free for another set.
//
// Reads AWS credentials from whatever the caller configured, as every script here does.

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const DEFAULT_MINIMUM_FREE = 400;
export const ROLES_PER_ACCOUNT_QUOTA_CODE = "L-FE177D64";

// A role of a deployment set starts with its deployment name: <env>-<7 hex>-app-...
const DEPLOYMENT_SET_PATTERN = /^([a-z]+-[0-9a-f]{7})-app-/;

/**
 * The role headroom: the roles counted, the quota, the free roles, the roles of each deployment set
 * standing (most first), and whether at least minimumFree are free.
 * @param {{roleNames: string[], quota: number, minimumFree?: number}} params
 * @returns {{roles: number, quota: number, free: number, minimumFree: number, ok: boolean, sets: Array<{set: string, roles: number}>}}
 */
export function roleHeadroom({ roleNames, quota, minimumFree = DEFAULT_MINIMUM_FREE }) {
  if (!Number.isFinite(quota) || quota <= 0) throw new Error(`The RolesPerAccount quota read as ${quota}`);
  const bySet = new Map();
  for (const name of roleNames) {
    const set = name.match(DEPLOYMENT_SET_PATTERN)?.[1];
    if (set) bySet.set(set, (bySet.get(set) ?? 0) + 1);
  }
  const sets = [...bySet.entries()].map(([set, roles]) => ({ set, roles })).sort((a, b) => b.roles - a.roles || a.set.localeCompare(b.set));
  const free = quota - roleNames.length;
  return { roles: roleNames.length, quota, free, minimumFree, ok: free >= minimumFree, sets };
}

/**
 * The lines the check prints.
 * @param {ReturnType<typeof roleHeadroom>} headroom
 * @returns {string[]}
 */
export function headroomLines(headroom) {
  const lines = [
    `IAM roles: ${headroom.roles} of ${headroom.quota} (RolesPerAccount), ${headroom.free} free; a deploy needs ${headroom.minimumFree} free`,
    headroom.sets.length === 0 ? "Standing deployment sets: none" : "Standing deployment sets:",
    ...headroom.sets.map(({ set, roles }) => `  ${set}: ${roles} roles`),
  ];
  if (!headroom.ok) {
    lines.push(
      `Too few IAM roles free: ${headroom.free} free, ${headroom.minimumFree} needed. Destroy a standing set or raise the quota before deploying.`,
    );
  }
  return lines;
}

/**
 * Parse the command line: --minimum-free <n>.
 * @param {string[]} argv
 * @returns {{minimumFree: number}}
 */
export function parseArgs(argv) {
  let minimumFree = DEFAULT_MINIMUM_FREE;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--minimum-free") {
      minimumFree = Number(argv[index + 1]);
      index += 1;
      if (!Number.isInteger(minimumFree) || minimumFree < 0) throw new Error("--minimum-free takes a whole number");
    } else {
      throw new Error(`Unknown argument ${argv[index]}`);
    }
  }
  return { minimumFree };
}

function awsJson(args) {
  return JSON.parse(execFileSync("aws", [...args, "--output", "json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
}

/**
 * Read the account's role names (the CLI follows every page) and the RolesPerAccount quota.
 * @param {(args: string[]) => any} [readJson]
 * @returns {{roleNames: string[], quota: number}}
 */
export function readAccount(readJson = awsJson) {
  const roleNames = readJson(["iam", "list-roles", "--query", "Roles[].RoleName"]) ?? [];
  const quota = Number(
    readJson([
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
    ]),
  );
  return { roleNames, quota };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { minimumFree } = parseArgs(process.argv.slice(2));
    const headroom = roleHeadroom({ ...readAccount(), minimumFree });
    for (const line of headroomLines(headroom)) console.log(line);
    process.exitCode = headroom.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
