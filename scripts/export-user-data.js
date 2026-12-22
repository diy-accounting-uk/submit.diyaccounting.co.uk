#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-41 Export a customer's GDPR subject-access data
// - **Use when:** a customer has made a GDPR subject-access request.
// - **Does:** export-user-data.js compiles a customer's personal data into one subject-access package. It reads DynamoDB records, S3 receipts, Athena-queried activity and email records.
// - **Run:** `gh workflow run export-user-data.yml -f email=<email> -f environment-name=<ci|prod> -f confirm=<true|false>`
// - **Entry:** `scripts/export-user-data.js:main`
// - **Files:** .github/workflows/export-user-data.yml, scripts/export-user-data.js
// - **Keywords:** gdpr subject access, export user data, sar, data export, personal data package
// - **Related:** OPS-40, OPS-49
// @end-capability

/**
 * Export all data for a specific user (GDPR Right of Access / Data Portability)
 *
 * Queries the DynamoDB tables in TABLE_SUFFIXES (`<environment-name>-env-<table>`) by hashedSub partition key.
 * The passes table has no hashedSub key: the person's items there are found as an erasure finds them
 * (delete-user-data.js), with no scan. The export leaves out another person's hashed sub or email.
 * Output is in JSON format suitable for providing to the user.
 *
 * Usage:
 *   node scripts/export-user-data.js <environment-name> --user-sub <sub>
 *   node scripts/export-user-data.js <environment-name> --hashed-sub <hash>
 *
 * Options:
 *   --user-sub <sub>       User sub (will be hashed with all salt versions)
 *   --hashed-sub <hash>    Pre-computed hashed sub (skip salt computation)
 *   --dry-run              Count items per table and write no file
 *
 * Environment variables:
 *   AWS_REGION             AWS region (default: eu-west-2)
 *   USER_SUB_HASH_SALT     Override salt registry JSON (local dev); otherwise the salt is
 *                          read from Secrets Manager for <environment-name>
 *   OUTPUT_DIR             Output directory for export file (default: current directory)
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { familyEmailKeys, familyEmailMissing, findLivePasses, lookupRedemptionCodesInLake, ownPassRows } from "./delete-user-data.js";

// Create DynamoDB Document Client
function makeDocClient(region) {
  const client = new DynamoDBClient({ region: region || "eu-west-2" });
  return DynamoDBDocumentClient.from(client);
}

/**
 * Query a DynamoDB table by hashedSub partition key.
 */
async function queryByHashedSub(docClient, tableName, hashedSub) {
  const items = [];
  let lastEvaluatedKey = undefined;

  do {
    const response = await docClient.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "hashedSub = :h",
        ExpressionAttributeValues: { ":h": hashedSub },
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );
    items.push(...(response.Items || []));
    lastEvaluatedKey = response.LastEvaluatedKey;
  } while (lastEvaluatedKey);

  return items;
}

/**
 * Count items for a hashedSub partition key without reading them, via a Select: "COUNT" query.
 */
async function countByHashedSub(docClient, tableName, hashedSub) {
  let count = 0;
  let lastEvaluatedKey = undefined;

  do {
    const response = await docClient.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "hashedSub = :h",
        ExpressionAttributeValues: { ":h": hashedSub },
        Select: "COUNT",
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );
    count += response.Count || 0;
    lastEvaluatedKey = response.LastEvaluatedKey;
  } while (lastEvaluatedKey);

  return count;
}

/**
 * Compute all hashedSub variants for a user sub using multi-version salt.
 */
async function computeAllHashedSubs(userSub) {
  const { initializeSalt, hashSub, hashSubWithVersion, getPreviousVersions } = await import("../app/services/subHasher.js");
  await initializeSalt();

  const hashes = [hashSub(userSub)]; // current version
  for (const version of getPreviousVersions()) {
    hashes.push(hashSubWithVersion(userSub, version));
  }
  return [...new Set(hashes)];
}

// The DynamoDB tables a subject access export reads, by suffix
const TABLE_SUFFIXES = [
  "bundles",
  "receipts",
  "hmrc-api-requests",
  "bundle-post-async-requests",
  "bundle-delete-async-requests",
  "hmrc-vat-return-post-async-requests",
  "hmrc-vat-return-get-async-requests",
  "hmrc-vat-obligation-get-async-requests",
  "activity-charges",
  "practice-clients",
  "due-list",
  "vat-payment-journeys",
  "account-activity",
  "erasures",
];

const HASHED_SUB_ATTRIBUTES = ["issuedBy", "redeemedBy", "passIssuedBy", "hashedSub"];
// The hash of the one email that may redeem a pass, and the version of the secret it was made with.
const RESTRICTED_EMAIL_ATTRIBUTES = ["restrictedToEmailHash", "emailHashSecretVersion"];
const EMAIL_ADDRESS = /[^\s@<>"',;:()]{1,64}@[^\s@<>"',;:()]{1,255}/g;

/**
 * One of the person's passes items without what is another person's: a hashed sub that is not the
 * person's, the email a pass is restricted to, and an email address in a text such as a pass's notes.
 */
export function passItemForExport(item, hashedSubs) {
  const isAnothers = (name, value) =>
    RESTRICTED_EMAIL_ATTRIBUTES.includes(name) || (HASHED_SUB_ATTRIBUTES.includes(name) && !hashedSubs.includes(value));
  return Object.fromEntries(
    Object.entries(item)
      .filter(([name, value]) => !isAnothers(name, value))
      .map(([name, value]) => [name, typeof value === "string" ? value.replace(EMAIL_ADDRESS, "[email address removed]") : value]),
  );
}

/**
 * The person's own items in the passes table: the referral claim, the redemptions, the family marker
 * with its familyemail twin, the passes they issued and the affiliate item.
 */
async function readPasses({ docClient, environmentName, hashedSubs, lookupRedemptionCodes, lookupFamilyEmailKeys }) {
  const rows = await findLivePasses({
    docClient,
    tableName: `${environmentName}-env-passes`,
    environmentName,
    hashedSubs,
    lookupRedemptionCodes,
    lookupFamilyEmailKeys,
  });
  const items = ownPassRows(rows, hashedSubs).map((row) => passItemForExport(row, hashedSubs));
  console.log(`  passes: ${items.length} item(s)`);
  if (familyEmailMissing(items.map((item) => item.pk))) {
    console.log("  passes: the family marker has no familyemail row under an email on the family list");
  }
  return items;
}

/**
 * Export user data from all tables.
 */
export async function exportUserData(
  environmentName,
  hashedSubs,
  {
    docClient = makeDocClient(process.env.AWS_REGION || "eu-west-2"),
    lookupRedemptionCodes = lookupRedemptionCodesInLake,
    lookupFamilyEmailKeys = familyEmailKeys,
  } = {},
) {
  const region = process.env.AWS_REGION || "eu-west-2";

  console.log(`Environment: ${environmentName}`);
  console.log(`Hashed subs: ${hashedSubs.join(", ")}`);
  console.log(`Region: ${region}`);
  console.log("");

  const userData = {
    exportDate: new Date().toISOString(),
    hashedSubs,
    environment: environmentName,
    data: {},
  };

  let totalItems = 0;

  for (const suffix of TABLE_SUFFIXES) {
    const tableName = `${environmentName}-env-${suffix}`;
    let allItems = [];

    for (const hashedSub of hashedSubs) {
      const items = await queryByHashedSub(docClient, tableName, hashedSub);
      allItems.push(...items);
    }

    const camelKey = suffix.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    userData.data[camelKey] = allItems;
    totalItems += allItems.length;
    console.log(`  ${suffix}: ${allItems.length} item(s)`);
  }
  userData.data.passes = await readPasses({ docClient, environmentName, hashedSubs, lookupRedemptionCodes, lookupFamilyEmailKeys });
  totalItems += userData.data.passes.length;

  // Write to file
  const outputDir = process.env.OUTPUT_DIR || ".";
  const outputFile = path.join(outputDir, `user-data-export-${Date.now()}.json`);

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  fs.writeFileSync(outputFile, JSON.stringify(userData, null, 2));
  console.log("");
  console.log(`Export complete: ${outputFile}`);
  console.log(`Total items: ${totalItems}`);

  return outputFile;
}

/**
 * Count a user's data per table without writing a file. Only the passes items are read to be counted.
 */
export async function countUserData(
  environmentName,
  hashedSubs,
  {
    docClient = makeDocClient(process.env.AWS_REGION || "eu-west-2"),
    lookupRedemptionCodes = lookupRedemptionCodesInLake,
    lookupFamilyEmailKeys = familyEmailKeys,
  } = {},
) {
  const region = process.env.AWS_REGION || "eu-west-2";

  console.log(`Environment: ${environmentName}`);
  console.log(`Hashed subs: ${hashedSubs.join(", ")}`);
  console.log(`Region: ${region}`);
  console.log("");

  let totalItems = 0;

  for (const suffix of TABLE_SUFFIXES) {
    const tableName = `${environmentName}-env-${suffix}`;
    let tableCount = 0;

    for (const hashedSub of hashedSubs) {
      tableCount += await countByHashedSub(docClient, tableName, hashedSub);
    }

    totalItems += tableCount;
    console.log(`  ${suffix}: ${tableCount} item(s)`);
  }
  totalItems += (await readPasses({ docClient, environmentName, hashedSubs, lookupRedemptionCodes, lookupFamilyEmailKeys })).length;

  console.log("");
  console.log(`Total items: ${totalItems}`);

  return totalItems;
}

// --- CLI ---

function runCli() {
  const args = process.argv.slice(2);

  function getArg(name) {
    const idx = args.indexOf(name);
    if (idx !== -1 && args[idx + 1]) return args[idx + 1];
    return null;
  }

  const environmentName = args[0];
  const userSub = getArg("--user-sub");
  const hashedSub = getArg("--hashed-sub");
  const dryRun = args.includes("--dry-run");

  if (!environmentName || (!userSub && !hashedSub)) {
    console.error("Usage:");
    console.error("  node scripts/export-user-data.js <environment-name> --user-sub <sub> [--dry-run]");
    console.error("  node scripts/export-user-data.js <environment-name> --hashed-sub <hash> [--dry-run]");
    process.exit(1);
  }

  process.env.ENVIRONMENT_NAME = environmentName;

  (async () => {
    try {
      let hashedSubs;
      if (hashedSub) {
        hashedSubs = [hashedSub];
      } else {
        hashedSubs = await computeAllHashedSubs(userSub);
        console.log(`Computed ${hashedSubs.length} hash variant(s) for user sub`);
      }

      if (dryRun) {
        await countUserData(environmentName, hashedSubs);
        console.log("");
        console.log("Dry run complete (no file written)");
        return;
      }

      const file = await exportUserData(environmentName, hashedSubs);
      console.log("");
      console.log("Export successful");
      console.log(`File: ${file}`);
    } catch (error) {
      console.error(`Export failed: ${error.message}`);
      console.error(error.stack);
      process.exit(1);
    }
  })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
