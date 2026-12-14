#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

//
// Generate one test pass on an environment and redeem it, through Submit's API, as a test lane's
// durable Cognito user, so that the lane holds the pass's bundle for its run.
//
// Usage: TEST_AUTH_PASSWORD=<password> node scripts/redeem-test-pass.js <environment-name> <test-lane> <pass-type>
// Example: TEST_AUTH_PASSWORD=... node scripts/redeem-test-pass.js prod spreadsheetsBehaviour resident-pro-test-pass
//
// Run it after scripts/ensure-cognito-test-user.js for the same lane and environment: that script
// sets the password and stores the TOTP secret this one signs in with. This script answers the
// MFA challenge with a code of the current TOTP period, then waits for the next period, so that the
// caller's own sign-in after it gets a code that Cognito has not seen.
//
// A test user's bundle has a two-day TTL (bundleRetention), and the purge in
// ensure-cognito-test-user.js removes it, so a lane that needs a bundle redeems a fresh pass on
// each run.
//
// The spreadsheets repository fetches this file, scripts/ensure-cognito-test-user.js and
// app/lib/passphrase.js by raw URL at a pinned commit, into the same relative layout, and runs
// them with only the AWS SDK and otpauth installed. So this file imports nothing else from this
// repository. buildTestPassRecord writes the record that passService.buildPassRecord writes for a
// test pass, and TEST_PASS_TYPES copies the test pass types of submit.passes.toml; the unit test
// fails when either one drifts.
//
// The role that the spreadsheets repository assumes (spreadsheetsBehaviourRole in
// IdentityStack.java) grants dynamodb:PutItem on the passes table for this script. A new AWS call
// here needs the matching grant there.

import { CloudFormationClient, DescribeStacksCommand } from "@aws-sdk/client-cloudformation";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { marshall } from "@aws-sdk/util-dynamodb";
import { fileURLToPath } from "node:url";
import { generatePassphrase } from "../app/lib/passphrase.js";
import { durableTestUserEmail, logInAndAnswerChallenge, totpSecretName } from "./ensure-cognito-test-user.js";

// The pass types of submit.passes.toml that have test = true.
export const TEST_PASS_TYPES = {
  "day-guest-test-pass": { bundleId: "day-guest", validityPeriod: "P1D", maxUses: 1 },
  "resident-pro-test-pass": { bundleId: "resident-pro", validityPeriod: "P1D", maxUses: 1 },
  "resident-tax-agent-test-pass": { bundleId: "resident-tax-agent", validityPeriod: "P1D", maxUses: 1 },
  "resident-vat-test-pass": { bundleId: "resident-vat", validityPeriod: "P1D", maxUses: 1 },
};

const TEST_RECORD_RETENTION_SECONDS = 2 * 86400;

export function passesTableName(environment) {
  return `${environment}-env-passes`;
}

export function apiBaseUrl(environment) {
  const host = environment === "prod" ? "submit.diyaccounting.co.uk" : `${environment}-submit.diyaccounting.co.uk`;
  return `https://${host}/api/v1`;
}

// A validity period of whole days only: every test pass type has one.
function addDays(date, validityPeriod) {
  const match = /^P(\d+)D$/.exec(validityPeriod);
  if (!match) throw new Error(`Unsupported validity period for a test pass: ${validityPeriod}`);
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + Number(match[1]));
  return result;
}

/**
 * The stored record of a test pass, the same as passService.buildPassRecord writes for
 * { passTypeId, bundleId, validityPeriod, maxUses, testPass: true, actor: "test-user", createdBy }.
 */
export function buildTestPassRecord({ passTypeId, createdBy }, now = new Date(), code = generatePassphrase(4)) {
  const passType = TEST_PASS_TYPES[passTypeId];
  if (!passType) throw new Error(`Not a test pass type: ${passTypeId} (one of ${Object.keys(TEST_PASS_TYPES).join(", ")})`);
  const createdAt = now.toISOString();
  const ttl = Math.floor(now.getTime() / 1000) + TEST_RECORD_RETENTION_SECONDS;
  return {
    pk: `pass#${code}`,
    code,
    bundleId: passType.bundleId,
    passTypeId,
    validFrom: createdAt,
    createdAt,
    updatedAt: createdAt,
    useCount: 0,
    ttl,
    ttl_datestamp: new Date(ttl * 1000).toISOString(),
    maxUses: passType.maxUses,
    validUntil: addDays(now, passType.validityPeriod).toISOString(),
    testPass: true,
    createdBy,
    actor: "test-user",
  };
}

export async function putTestPass(dynamoClient, tableName, record) {
  await dynamoClient.send(
    new PutItemCommand({
      TableName: tableName,
      Item: marshall(record),
      ConditionExpression: "attribute_not_exists(pk)",
    }),
  );
}

/**
 * Redeem a pass code as the holder of an ID token. Throws unless Submit answers that it granted
 * the pass's bundle.
 */
export async function redeemPassCode(apiBase, idToken, code, expectedBundleId, fetchImpl = fetch) {
  const response = await fetchImpl(`${apiBase}/pass`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
    body: JSON.stringify({ code }),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`POST ${apiBase}/pass answered ${response.status} with a body that is not JSON: ${text.slice(0, 200)}`);
  }
  if (!response.ok) {
    throw new Error(`POST ${apiBase}/pass answered ${response.status}: ${body.message || ""} ${JSON.stringify(body.error ?? "")}`);
  }
  if (body.redeemed !== true || body.bundleId !== expectedBundleId) {
    throw new Error(`POST ${apiBase}/pass did not grant ${expectedBundleId}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function waitForNextTotpPeriod() {
  const secondsRemaining = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log(`Waiting ${secondsRemaining}s for the next TOTP period...`);
  await new Promise((resolve) => setTimeout(resolve, secondsRemaining * 1000));
}

async function userPoolClientIdOf(environment) {
  const stackName = `${environment}-env-IdentityStack`;
  const response = await new CloudFormationClient({}).send(new DescribeStacksCommand({ StackName: stackName }));
  const clientId = response.Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === "UserPoolClientId")?.OutputValue;
  if (!clientId) throw new Error(`UserPoolClientId output not found in stack ${stackName}`);
  return clientId;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const [environmentName, testLane, passTypeId] = argv;
  const testPassword = env.TEST_AUTH_PASSWORD;
  if (!environmentName || !testLane || !passTypeId || !testPassword) {
    throw new Error("Usage: TEST_AUTH_PASSWORD=<password> node scripts/redeem-test-pass.js <environment-name> <test-lane> <pass-type>");
  }
  const passType = TEST_PASS_TYPES[passTypeId];
  if (!passType) throw new Error(`Not a test pass type: ${passTypeId} (one of ${Object.keys(TEST_PASS_TYPES).join(", ")})`);

  const testEmail = durableTestUserEmail(testLane);
  console.log(`=== Redeeming a ${passTypeId} as ${testEmail} on ${environmentName} ===`);

  const record = buildTestPassRecord({ passTypeId, createdBy: `redeem-test-pass#${testLane}` });
  await putTestPass(new DynamoDBClient({}), passesTableName(environmentName), record);
  console.log(`Generated a ${passTypeId} for ${passType.bundleId}, valid until ${record.validUntil}`);

  const login = await logInAndAnswerChallenge(new CognitoIdentityProviderClient({}), new SecretsManagerClient({}), {
    userPoolClientId: await userPoolClientIdOf(environmentName),
    testEmail,
    testPassword,
    secretName: totpSecretName(environmentName, testLane),
  });
  if (login.needsRecreate || !login.idToken) {
    throw new Error(`Could not sign in as ${testEmail}: run scripts/ensure-cognito-test-user.js ${environmentName} ${testLane} first`);
  }

  const redeemed = await redeemPassCode(apiBaseUrl(environmentName), login.idToken, record.code, passType.bundleId);
  console.log(`Redeemed: ${testEmail} holds ${redeemed.bundleId}, expiry ${redeemed.expiry || "none"}`);

  await waitForNextTotpPeriod();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  });
}
