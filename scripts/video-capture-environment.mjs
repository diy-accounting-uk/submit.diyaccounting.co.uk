#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/video-capture-environment.mjs
//
// Resolves the environment video-capture.yml records a scene script against. A script that lists
// "environments" records only on one of them, and "(auto)" takes the first it lists. A script with
// no list records on ci or prod, and "(auto)" takes prod from main and ci from any other branch.
//
// CLI usage:
//   node scripts/video-capture-environment.mjs --script <id> --requested <(auto)|ci|prod|simulator> --ref <github.ref>
// Prints the environment name. Exits 1 with the reason when the requested environment is not one
// the script lists.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const AUTO = "(auto)";
const UNLISTED_ENVIRONMENTS = ["ci", "prod"];

export function resolveCaptureEnvironment({ requested, environments, ref }) {
  const listed = Array.isArray(environments) && environments.length > 0;
  const allowed = listed ? environments : UNLISTED_ENVIRONMENTS;
  const wanted = requested || AUTO;
  if (wanted === AUTO) {
    if (listed) return environments[0];
    return ref === "refs/heads/main" ? "prod" : "ci";
  }
  if (!allowed.includes(wanted)) {
    throw new Error(`the scene script records on ${allowed.join(" or ")}, not ${wanted}`);
  }
  return wanted;
}

function argValue(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function main(args) {
  const scriptId = argValue(args, "--script");
  const requested = argValue(args, "--requested");
  const ref = argValue(args, "--ref") ?? "";
  if (!scriptId) {
    console.error("--script <id> is required");
    process.exit(2);
  }
  const scene = JSON.parse(fs.readFileSync(path.join("videos", `${scriptId}.json`), "utf8"));
  try {
    process.stdout.write(`${resolveCaptureEnvironment({ requested, environments: scene.environments, ref })}\n`);
  } catch (error) {
    console.error(`videos/${scriptId}.json: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
