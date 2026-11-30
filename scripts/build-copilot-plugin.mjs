#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Writes target/copilot-plugin/diya-submit-copilot.zip from plugins/diya-submit-copilot/appPackage/,
// the Microsoft 365 app package that Partner Center and the Teams Developer Portal take.
// Usage: DIYA_SUBMIT_OAUTH_REFERENCE_ID=<id> node scripts/build-copilot-plugin.mjs   (npm run build:copilot-plugin)
// The reference id names the OAuth client registration in the Teams Developer Portal; it is not a
// secret, and the package carries no client id or secret.

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildPluginZip } from "./build-chatgpt-plugin.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const APP_PACKAGE_DIR = join(ROOT, "plugins", "diya-submit-copilot", "appPackage");
export const OUT_DIR = join(ROOT, "target", "copilot-plugin");
export const REFERENCE_ID_PLACEHOLDER = "${{DIYA_SUBMIT_OAUTH_REFERENCE_ID}}";
// The Developer Portal's registration ids are letters, digits and a few separators.
const REFERENCE_ID = /^[A-Za-z0-9._=-]{1,256}$/;

/** The package's files, with the OAuth reference id written into the plugin manifest. */
export function appPackageFiles(referenceId, appPackageDir = APP_PACKAGE_DIR) {
  if (typeof referenceId !== "string" || !REFERENCE_ID.test(referenceId)) {
    throw new Error("DIYA_SUBMIT_OAUTH_REFERENCE_ID must be the OAuth client registration id from the Teams Developer Portal");
  }
  return Object.fromEntries(
    readdirSync(appPackageDir)
      .sort()
      .map((name) => {
        const data = readFileSync(join(appPackageDir, name));
        return [name, name.endsWith(".json") ? Buffer.from(data.toString("utf8").replaceAll(REFERENCE_ID_PLACEHOLDER, referenceId)) : data];
      }),
  );
}

/** The ZIP of the package's files at its root, as the Microsoft 365 app package expects. */
export function buildCopilotZip(referenceId, stagingDir = join(OUT_DIR, "appPackage")) {
  rmSync(stagingDir, { recursive: true, force: true });
  mkdirSync(stagingDir, { recursive: true });
  for (const [name, data] of Object.entries(appPackageFiles(referenceId))) writeFileSync(join(stagingDir, name), data);
  return buildPluginZip(stagingDir);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const zip = buildCopilotZip(process.env.DIYA_SUBMIT_OAUTH_REFERENCE_ID);
  const zipPath = join(OUT_DIR, "diya-submit-copilot.zip");
  writeFileSync(zipPath, zip);
  console.log(`${zipPath}\n${Object.keys(appPackageFiles(process.env.DIYA_SUBMIT_OAUTH_REFERENCE_ID)).join("\n")}`);
}
