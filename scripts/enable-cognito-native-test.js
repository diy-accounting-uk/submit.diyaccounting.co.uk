#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

//
// Enable Cognito native auth and refresh the local test user for local behaviour testing
//
// Usage: node scripts/enable-cognito-native-test.js [environment-name]
// Example: node scripts/enable-cognito-native-test.js ci
//
// Prerequisites: AWS SSO profile must be selected first:
//   . ./scripts/aws-use-submit-profile.sh ci (or prod)
//
// This script:
//   1. Takes a hold on native auth and enables COGNITO on the Hosted UI (hold-native-auth.mjs's
//      applyHold, then toggle-cognito-native-auth.js enable), so a workflow's disable leaves it on
//   2. Rotates the local test lane's durable user (ensure-cognito-test-user.js)
//   3. Saves credentials to cognito-native-test-credentials.json
//   4. Prints export commands for running behaviour tests

import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import path from "path";

import { SSMClient } from "@aws-sdk/client-ssm";

import {
  applyHold,
  scriptHolder,
  runToggleScript,
  DEFAULT_STALE_AFTER_HOURS,
} from "../.github/actions/hold-native-auth/hold-native-auth.mjs";
import { resolveGitHubAccess } from "./lib/github-access.js";

const execFileAsync = promisify(execFile);
const environmentName = process.argv[2] || "ci";
const credentialsFile = path.resolve("cognito-native-test-credentials.json");

async function main() {
  // Check AWS credentials
  if (!process.env.AWS_ACCESS_KEY_ID && !process.env.AWS_PROFILE) {
    console.error("ERROR: No AWS credentials found.");
    console.error(`Run: . ./scripts/aws-use-submit-profile.sh ${environmentName}`);
    process.exit(1);
  }

  // Check for existing credentials file
  if (fs.existsSync(credentialsFile)) {
    console.log(`Credentials file already exists: ${credentialsFile}`);
    console.log("Run 'npm run test:disableCognitoNative' first to clean up.");
    process.exit(1);
  }

  // Step 1: Hold and enable native auth
  console.log(`=== Enabling Cognito native auth for ${environmentName} ===`);
  try {
    // The repository and token let the hold see that a run holding native auth has finished.
    const github = resolveGitHubAccess();
    if (github.skipped) console.log(`The check for a finished run's hold was skipped: ${github.skipped}.`);
    await applyHold({
      mode: "enable",
      environmentName,
      holder: scriptHolder(),
      ssmClient: new SSMClient({}),
      staleAfterMs: DEFAULT_STALE_AFTER_HOURS * 60 * 60 * 1000,
      repository: github.repository,
      token: github.token,
      toggle: (action) => runToggleScript(action, environmentName),
    });
  } catch (error) {
    console.error(`Failed to enable native auth: ${error.message}`);
    process.exit(1);
  }

  // Step 2: Refresh the durable test user
  console.log("");
  console.log(`=== Preparing test user for ${environmentName} ===`);
  let username = null;
  let password = null;
  let totpSecret = null;
  try {
    // In GitHub Actions the child writes the credentials to its GITHUB_OUTPUT file, masked in the
    // log, and prints no credential lines; give it a file of its own and read them from there.
    const childOutputPath = process.env.GITHUB_OUTPUT
      ? path.join(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), "cognito-native-")), "output")
      : null;
    const childEnv = childOutputPath ? { ...process.env, GITHUB_OUTPUT: childOutputPath } : process.env;
    const { stdout, stderr } = await execFileAsync("node", ["scripts/ensure-cognito-test-user.js", environmentName, "local"], {
      env: childEnv,
    });
    if (stdout) console.log(stdout.trimEnd());
    if (stderr) console.error(stderr.trimEnd());

    const credentialLines = childOutputPath
      ? fs
          .readFileSync(childOutputPath, "utf-8")
          .replace(/^test-auth-username=/m, "TEST_AUTH_USERNAME=")
          .replace(/^test-auth-password=/m, "TEST_AUTH_PASSWORD=")
          .replace(/^test-auth-totp-secret=/m, "TOTP_SECRET=")
      : stdout;
    if (childOutputPath) fs.rmSync(path.dirname(childOutputPath), { recursive: true, force: true });

    // Parse credentials (format: TEST_AUTH_USERNAME=..., TEST_AUTH_PASSWORD=..., TOTP_SECRET=...)
    for (const line of credentialLines.split("\n")) {
      const usernameMatch = line.match(/^TEST_AUTH_USERNAME=(.+)$/);
      if (usernameMatch) username = usernameMatch[1];
      const passwordMatch = line.match(/^TEST_AUTH_PASSWORD=(.+)$/);
      if (passwordMatch) password = passwordMatch[1];
      const totpMatch = line.match(/^TOTP_SECRET=(.+)$/);
      if (totpMatch) totpSecret = totpMatch[1];
    }
  } catch (error) {
    console.error(`Failed to prepare test user: ${error.message}`);
    if (error.stdout) console.log(error.stdout.trimEnd());
    if (error.stderr) console.error(error.stderr.trimEnd());
    process.exit(1);
  }

  if (!username || !password) {
    console.error("ERROR: Could not parse credentials from ensure-cognito-test-user.js output");
    process.exit(1);
  }

  if (!totpSecret) {
    console.warn("WARNING: No TOTP secret found in output. MFA may not be enabled on the User Pool.");
  }

  // Step 3: Save credentials
  const credentials = {
    environment: environmentName,
    username,
    password,
    totpSecret: totpSecret || undefined,
    issuedAt: new Date().toISOString(),
  };
  fs.writeFileSync(credentialsFile, JSON.stringify(credentials, null, 2) + "\n");
  console.log("");
  console.log(`Credentials saved to: ${credentialsFile}`);

  // Step 4: Print usage instructions
  console.log("");
  console.log("=== Ready for local testing ===");
  console.log("");
  const totpEnv = totpSecret ? ` TEST_AUTH_TOTP_SECRET='${totpSecret}'` : "";
  console.log("Run the auth behaviour test:");
  console.log("");
  console.log(
    `  TEST_AUTH_USERNAME='${username}' TEST_AUTH_PASSWORD='${password}'${totpEnv} npm run test:authBehaviour-${environmentName}`,
  );
  console.log("");
  console.log("Run the submit VAT behaviour test:");
  console.log("");
  console.log(
    `  TEST_AUTH_USERNAME='${username}' TEST_AUTH_PASSWORD='${password}'${totpEnv} npm run test:submitVatBehaviour-${environmentName}`,
  );
  if (totpSecret) {
    console.log("");
    console.log("Generate a TOTP code manually:");
    console.log("");
    console.log(`  oathtool --totp --base32 '${totpSecret}'`);
  }
  console.log("");
  console.log("When done, clean up:");
  console.log("");
  console.log("  npm run test:disableCognitoNative");
  console.log("");
}

main();
