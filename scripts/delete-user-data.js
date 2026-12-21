#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-40 Delete a customer's data for GDPR erasure
// - **Use when:** a customer has exercised their GDPR right to erasure.
// - **Does:** delete-user-data.js deletes a customer's DynamoDB records, OAuth tokens and audit logs, via the DynamoDB API and Secrets Manager. It reads the ids of the customer's subscription rows from the analytics lake, because the subscriptions table has no hashed-sub key. delete-user-data-by-email.yml finds the Cognito user by email with list-users, hashes its sub, exports the data, calls delete-user-data.yml with the hashed sub, then deletes the Cognito user. delete-user-data.yml deletes by hashed sub alone, for an account with no Cognito user. confirm=false runs a dry run. A confirmed erasure writes the hashed sub and its time to the erasure record (`<env>-env-erasures`), which a restore reads to delete the data again (--restored-table).
// - **Run:** `gh workflow run delete-user-data-by-email.yml -f email=<email> -f environment-name=<ci|prod> -f confirm=<true|false>`; `gh workflow run delete-user-data.yml -f hashed-sub=<hash> -f environment-name=<ci|prod> -f confirm=<true|false>`
// - **Entry:** `scripts/delete-user-data.js:main`
// - **Files:** .github/workflows/delete-user-data-by-email.yml, .github/workflows/delete-user-data.yml, scripts/delete-user-data.js, app/unit-tests/scripts/deleteUserData.test.js
// - **Keywords:** gdpr erasure, delete user data, right to be forgotten, hashed sub, cognito list-users, email lookup, dry run
// - **Related:** OPS-41, OPS-49
// @end-capability

/**
 * Delete user data (GDPR Right to Erasure / "Right to be Forgotten")
 *
 * Queries each customer DynamoDB table (`<environment-name>-env-<table>`) by hashedSub partition
 * key (never a scan). HMRC receipts are anonymized (not deleted) for 7-year legal retention.
 * The subscriptions table has no hashedSub key. The ids of the subscription rows come from the
 * analytics lake, and each row is deleted by its key. A restored copy of the subscriptions table
 * is scanned for the rows instead; a table with a live customer table's name is never scanned.
 *
 * Usage:
 *   node scripts/delete-user-data.js <environment-name> --user-sub <sub> [--confirm]
 *   node scripts/delete-user-data.js <environment-name> --hashed-sub <hash> [--confirm]
 *   node scripts/delete-user-data.js <environment-name> --hashed-sub <hash> --restored-table <source>=<target> --confirm
 *
 * A confirmed erasure ends by writing the erasure record (`<environment-name>-env-erasures`): the
 * hashed sub and the time, nothing else, so a restore can delete the person's data again.
 * --restored-table deletes again from one restored table only (target, restored from source)
 * and writes no record; the restore scripts run it for each erasure after their recovery point.
 * A restored table that the run cannot search is named as not searched (notSearched in the JSON).
 *
 * Options:
 *   --user-sub <sub>       User sub (will be hashed with all salt versions)
 *   --test-user-purge      Skip the lake read of subscription ids; for a durable test user
 *   --hashed-sub <hash>    Pre-computed hashed sub (skip salt computation)
 *   --restored-table <source>=<target>
 *                          Delete from the restored table target only, as the erasure covers source
 *   --confirm              Execute deletion (default: dry-run)
 *   --json                 Output structured JSON summary
 *
 * Environment variables:
 *   AWS_REGION               AWS region (default: eu-west-2)
 *   USER_SUB_HASH_SALT       Override salt registry JSON (local dev); otherwise the salt is
 *                            read from Secrets Manager for <environment-name>
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand, DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { pathToFileURL } from "node:url";

const ANONYMIZED_PARTITION = "DELETED";
const RECEIPT_PERSONAL_FIELDS = ["email", "userName", "address"];
const HASHED_SUB_PATTERN = /^[A-Za-z0-9_-]+$/;
const ATHENA_POLL_MS = 2000;
const ATHENA_TIMEOUT_MS = 5 * 60 * 1000;

// Create DynamoDB Document Client
function makeDocClient(region) {
  const client = new DynamoDBClient({ region: region || "eu-west-2" });
  return DynamoDBDocumentClient.from(client);
}

/**
 * Query a DynamoDB table by hashedSub partition key.
 * Returns all items for the given hashedSub.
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
 * Delete items from a DynamoDB table using composite key (hashedSub + sortKey).
 */
async function deleteItems(docClient, tableName, items, sortKeyAttribute) {
  let deleted = 0;
  for (const item of items) {
    await docClient.send(
      new DeleteCommand({
        TableName: tableName,
        Key: {
          hashedSub: item.hashedSub,
          [sortKeyAttribute]: item[sortKeyAttribute],
        },
      }),
    );
    deleted++;
  }
  return deleted;
}

/**
 * Anonymize receipt items. For each receipt, write a copy under the DELETED partition without
 * the personal fields, then delete the original. A failed write stops the delete of that
 * receipt, so a receipt is never lost without its anonymised copy.
 */
export async function anonymizeReceipts(docClient, tableName, items) {
  let anonymized = 0;
  for (const item of items) {
    const copy = { ...item, hashedSub: ANONYMIZED_PARTITION, anonymizedAt: new Date().toISOString() };
    for (const field of RECEIPT_PERSONAL_FIELDS) delete copy[field];

    await docClient.send(new PutCommand({ TableName: tableName, Item: copy }));

    await docClient.send(
      new DeleteCommand({
        TableName: tableName,
        Key: {
          hashedSub: item.hashedSub,
          receiptId: item.receiptId,
        },
      }),
    );

    anonymized++;
  }
  return anonymized;
}

/**
 * Read the subscription ids of the given hashed subs from the analytics lake. The lake keeps the
 * hashed sub of every subscription row, and the table has no index on it.
 */
export async function lookupSubscriptionIdsInLake({ environmentName, hashedSubs }) {
  for (const hashedSub of hashedSubs) {
    if (!HASHED_SUB_PATTERN.test(hashedSub)) throw new Error("A hashed sub has a character that the lake query does not accept");
  }
  const { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand, GetQueryResultsCommand } =
    await import("@aws-sdk/client-athena");
  const athena = new AthenaClient({ region: process.env.AWS_REGION || "eu-west-2" });
  const list = hashedSubs.map((hashedSub) => `'${hashedSub}'`).join(", ");
  const sql = `SELECT subscription_id FROM dynamo_subscriptions WHERE subscription_id IS NOT NULL AND hashed_sub IN (${list})
UNION SELECT subscription_id FROM aliased_dynamo_subscriptions WHERE subscription_id IS NOT NULL AND hashed_sub IN (${list})`;

  const { QueryExecutionId } = await athena.send(
    new StartQueryExecutionCommand({
      QueryString: sql,
      WorkGroup: `${environmentName}-env-analytics`,
      QueryExecutionContext: { Database: `${environmentName}_env_analytics` },
    }),
  );
  const deadline = Date.now() + ATHENA_TIMEOUT_MS;
  for (;;) {
    const { QueryExecution } = await athena.send(new GetQueryExecutionCommand({ QueryExecutionId }));
    const state = QueryExecution?.Status?.State;
    if (state === "SUCCEEDED") break;
    if (state === "FAILED" || state === "CANCELLED") throw new Error(`The lake query ${state}`);
    if (Date.now() > deadline) throw new Error("The lake query timed out");
    await new Promise((resolve) => setTimeout(resolve, ATHENA_POLL_MS));
  }
  const ids = [];
  let token;
  do {
    const page = await athena.send(new GetQueryResultsCommand({ QueryExecutionId, NextToken: token }));
    ids.push(...(page.ResultSet?.Rows ?? []).map((row) => row.Data?.[0]?.VarCharValue));
    token = page.NextToken;
  } while (token);
  return [...new Set(ids.slice(1).filter(Boolean))];
}

/**
 * Whether the environment's analytics lake is in the account the credentials reach. A new
 * account restored from a backup may have no lake yet.
 */
export async function lakeExistsInAccount({ environmentName }) {
  const { AthenaClient, GetWorkGroupCommand } = await import("@aws-sdk/client-athena");
  const athena = new AthenaClient({ region: process.env.AWS_REGION || "eu-west-2" });
  try {
    await athena.send(new GetWorkGroupCommand({ WorkGroup: `${environmentName}-env-analytics` }));
    return true;
  } catch (error) {
    if (error?.name === "InvalidRequestException" || /not found/i.test(String(error?.message))) return false;
    throw error;
  }
}

/**
 * Delete subscription rows by their partition keys.
 */
export async function deleteSubscriptions(docClient, tableName, pks) {
  let deleted = 0;
  for (const pk of pks) {
    await docClient.send(new DeleteCommand({ TableName: tableName, Key: { pk } }));
    deleted++;
  }
  return deleted;
}

/**
 * Whether the name is one that a deployed environment gives a customer table, in any
 * environment. A restore into a new account under the same name counts as live.
 */
export function isLiveCustomerTable(tableName) {
  const suffix = /-env-(.+)$/.exec(tableName)?.[1];
  return ["subscriptions", "passes", ...TABLE_DEFS.map((tableDef) => tableDef.suffix)].includes(suffix);
}

/**
 * The partition keys of the hashed subs' subscription rows in a restored copy, by a filtered scan.
 * Refuses a live customer table.
 */
export async function scanRestoredSubscriptions({ docClient, tableName, hashedSubs }) {
  if (isLiveCustomerTable(tableName)) throw new Error(`${tableName} is a live customer table, which is never scanned`);
  const values = Object.fromEntries(hashedSubs.map((hashedSub, index) => [`:h${index}`, hashedSub]));
  const pks = [];
  let lastEvaluatedKey = undefined;
  do {
    const page = await docClient.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: `hashedSub IN (${Object.keys(values).join(", ")})`,
        ExpressionAttributeValues: values,
        ProjectionExpression: "pk",
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );
    pks.push(...(page.Items || []).map((item) => item.pk));
    lastEvaluatedKey = page.LastEvaluatedKey;
  } while (lastEvaluatedKey);
  return pks;
}

// The AWS SDK app id a test-user purge's salt read carries in its user agent ("app/<id>"). The
// salt-read alarm's metric filter (SecurityDetectionStack.java) leaves out a read that carries it.
export const TEST_USER_PURGE_APP_ID = "submit-test-user-purge";

/**
 * Compute all hashedSub variants for a user sub using multi-version salt. A test-user purge reads
 * the salt with TEST_USER_PURGE_APP_ID in its user agent.
 */
export async function computeAllHashedSubs(userSub, { testUserPurge = false } = {}) {
  const { initializeSalt, hashSub, hashSubWithVersion, getPreviousVersions } = await import("../app/services/subHasher.js");
  if (testUserPurge) process.env.AWS_SDK_UA_APP_ID = TEST_USER_PURGE_APP_ID;
  await initializeSalt();

  const hashes = [hashSub(userSub)]; // current version
  for (const version of getPreviousVersions()) {
    hashes.push(hashSubWithVersion(userSub, version));
  }
  return [...new Set(hashes)]; // deduplicate
}

// DynamoDB tables keyed by hashedSub, with their sort key attributes
export const TABLE_DEFS = [
  { suffix: "bundles", sortKey: "bundleId", action: "delete" },
  { suffix: "receipts", sortKey: "receiptId", action: "anonymize" },
  { suffix: "hmrc-api-requests", sortKey: "id", action: "delete" },
  { suffix: "bundle-post-async-requests", sortKey: "requestId", action: "delete" },
  { suffix: "bundle-delete-async-requests", sortKey: "requestId", action: "delete" },
  { suffix: "hmrc-vat-return-post-async-requests", sortKey: "requestId", action: "delete" },
  { suffix: "hmrc-vat-return-get-async-requests", sortKey: "requestId", action: "delete" },
  { suffix: "hmrc-vat-obligation-get-async-requests", sortKey: "requestId", action: "delete" },
  { suffix: "activity-charges", sortKey: "chargeKey", action: "delete" },
  { suffix: "practice-clients", sortKey: "clientId", action: "delete" },
  { suffix: "due-list", sortKey: "sk", action: "delete" },
  { suffix: "vat-payment-journeys", sortKey: "clientJourneyId", action: "delete" },
  { suffix: "account-activity", sortKey: "activityKey", action: "delete" },
  // Written, not deleted: the record a restore reads to delete the person's data again.
  { suffix: "erasures", sortKey: "erasedAt", action: "record" },
];

// The erasure record outlives the longest backup retention (monthly copies, 2,555 days), after
// which no backup holds the data it names.
export const ERASURE_RECORD_RETENTION_DAYS = 2600;

/**
 * The erasure record's item for one hashed sub: the hashed sub, the time and its expiry, nothing else.
 * @param {string} hashedSub
 * @param {string} erasedAt - ISO time
 * @returns {{hashedSub: string, erasedAt: string, ttl: number}}
 */
export function erasureRecordItem(hashedSub, erasedAt) {
  return { hashedSub, erasedAt, ttl: Math.floor(Date.parse(erasedAt) / 1000) + ERASURE_RECORD_RETENTION_DAYS * 86400 };
}

/**
 * The tables an erasure run works on: every customer table, or with a restored table only the
 * one restored, by the name it was restored under.
 * @param {string} environmentName
 * @param {{source: string, target: string}} [restoredTable]
 * @returns {{tableDef: object, tableName: string}[]}
 */
export function tablesToErase(environmentName, restoredTable) {
  const tables = TABLE_DEFS.filter((tableDef) => tableDef.action !== "record").map((tableDef) => ({
    tableDef,
    tableName: `${environmentName}-env-${tableDef.suffix}`,
  }));
  if (!restoredTable) return tables;
  return tables
    .filter(({ tableName }) => tableName === restoredTable.source)
    .map(({ tableDef }) => ({ tableDef, tableName: restoredTable.target }));
}

/**
 * The calendar feed lookups the account's due list items point to. A lookup sits in its own
 * partition, feed#<token hash>, so a query by hashed sub does not find it; the account's feed
 * pointer holds the token hash.
 * @param {object[]} items - The account's due list items
 * @returns {{hashedSub: string, sk: string}[]}
 */
export function feedLookupsOf(items) {
  return items.filter((item) => item.sk === "feed" && item.tokenHash).map((item) => ({ hashedSub: `feed#${item.tokenHash}`, sk: "feed" }));
}

/**
 * Main deletion function.
 */
export async function deleteUserData({
  environmentName,
  hashedSubs,
  confirm = false,
  jsonOutput = false,
  docClient = makeDocClient(process.env.AWS_REGION || "eu-west-2"),
  lookupSubscriptionIds = lookupSubscriptionIdsInLake,
  lakeExists = lakeExistsInAccount,
  testUserPurge = false,
  restoredTable,
}) {
  const summary = {
    timestamp: new Date().toISOString(),
    environmentName,
    hashedSubs,
    dryRun: !confirm,
    ...(restoredTable ? { restoredTable } : {}),
    tables: {},
    totals: { deleted: 0, anonymized: 0, retained: 0 },
  };

  if (!jsonOutput) {
    console.log(`Environment: ${environmentName}`);
    console.log(`Hashed subs: ${hashedSubs.join(", ")}`);
    console.log(`Mode: ${confirm ? "CONFIRMED - will delete" : "DRY RUN"}`);
    console.log("");
  }

  for (const { tableDef, tableName } of tablesToErase(environmentName, restoredTable)) {
    const allItems = [];

    // Query for all hashedSub variants
    for (const hashedSub of hashedSubs) {
      const items = await queryByHashedSub(docClient, tableName, hashedSub);
      allItems.push(...items);
    }
    if (tableDef.suffix === "due-list") allItems.push(...feedLookupsOf(allItems));

    summary.tables[tableDef.suffix] = { found: allItems.length, action: tableDef.action };

    if (!jsonOutput) {
      const actionLabel = tableDef.action === "anonymize" ? "anonymize" : "delete";
      console.log(`  ${tableDef.suffix}: ${allItems.length} item(s) [${actionLabel}]`);
    }

    if (confirm && allItems.length > 0) {
      if (tableDef.action === "anonymize") {
        const count = await anonymizeReceipts(docClient, tableName, allItems);
        summary.tables[tableDef.suffix].processed = count;
        summary.totals.anonymized += count;
      } else {
        const count = await deleteItems(docClient, tableName, allItems, tableDef.sortKey);
        summary.tables[tableDef.suffix].processed = count;
        summary.totals.deleted += count;
      }
    }
  }

  // A test user's subscription rows expire by their ttl, so a test-user purge needs no lake read.
  const subscriptionsTable = `${environmentName}-env-subscriptions`;
  const subscriptionsTarget = !restoredTable
    ? subscriptionsTable
    : restoredTable.source === subscriptionsTable
      ? restoredTable.target
      : null;
  const scansRestoredCopy = Boolean(subscriptionsTarget && restoredTable && !isLiveCustomerTable(subscriptionsTarget));
  // A restore under the live table's name can run in a new account with no lake yet: the
  // subscriptions lookup is skipped there with a line saying so, and every other table's rows are
  // still deleted.
  const lakeMissing =
    subscriptionsTarget && restoredTable && !scansRestoredCopy && !testUserPurge && !(await lakeExists({ environmentName }));
  if (lakeMissing) {
    summary.tables.subscriptions = { found: 0, action: "delete", skipped: "no lake in this account" };
    const line = `  subscriptions: skipped, no ${environmentName}-env-analytics lake in this account to find the rows by`;
    if (jsonOutput) console.error(line);
    else console.log(line);
  } else if (subscriptionsTarget) {
    let pks = [];
    if (scansRestoredCopy) {
      pks = await scanRestoredSubscriptions({ docClient, tableName: subscriptionsTarget, hashedSubs });
    } else if (!testUserPurge) {
      pks = (await lookupSubscriptionIds({ environmentName, hashedSubs })).map((subscriptionId) => `stripe#${subscriptionId}`);
    }
    summary.tables.subscriptions = { found: pks.length, action: "delete" };
    if (!jsonOutput) {
      console.log(`  subscriptions: ${pks.length} item(s) [delete]`);
    }
    if (confirm && pks.length > 0) {
      const count = await deleteSubscriptions(docClient, subscriptionsTarget, pks);
      summary.tables.subscriptions.processed = count;
      summary.totals.deleted += count;
    }
  }

  if (restoredTable && Object.values(summary.tables).every((table) => table.skipped)) {
    summary.notSearched = summary.tables.subscriptions?.skipped ?? `the erasure does not cover ${restoredTable.source}`;
  }

  // The erasure record, written once the data has gone. A restore's second deletion writes none,
  // and neither does a test-user purge, which clears a durable test user's data between runs.
  // Its time is when the last deletion finished: a recovery point taken while the run was
  // deleting can still hold the person's rows, so the restore must count that erasure as after it.
  if (!restoredTable && !testUserPurge) {
    summary.tables.erasures = { found: 0, action: "record" };
    if (confirm) {
      const erasedAt = new Date().toISOString();
      summary.tables.erasures.erasedAt = erasedAt;
      for (const hashedSub of hashedSubs) {
        await docClient.send(
          new PutCommand({ TableName: `${environmentName}-env-erasures`, Item: erasureRecordItem(hashedSub, erasedAt) }),
        );
      }
      summary.tables.erasures.processed = hashedSubs.length;
    }
    if (!jsonOutput) console.log(`  erasures: ${hashedSubs.length} record(s) [record]`);
  }

  if (!jsonOutput) {
    console.log("");
    if (!confirm) {
      console.log("DRY RUN - no data was modified. Add --confirm to execute.");
    } else if (summary.notSearched) {
      console.log(`${restoredTable.target}: not searched, ${summary.notSearched}. Nothing was deleted.`);
    } else {
      console.log(`Deleted: ${summary.totals.deleted} item(s)`);
      console.log(`Anonymized: ${summary.totals.anonymized} receipt(s)`);
      console.log("Deletion complete.");
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify(summary, null, 2));
  }

  return summary;
}

/**
 * `--restored-table <source>=<target>`: the table restored and the name it was restored under.
 * @param {string} value
 * @returns {{source: string, target: string}}
 */
export function parseRestoredTable(value) {
  const [source, target, ...rest] = String(value).split("=");
  if (!source || !target || rest.length) throw new Error("--restored-table takes <source-table>=<restored-table>");
  return { source, target };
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
  const confirm = args.includes("--confirm");
  const jsonOutput = args.includes("--json");
  const testUserPurge = args.includes("--test-user-purge");
  const restoredTableArg = getArg("--restored-table");
  const restoredTable = restoredTableArg ? parseRestoredTable(restoredTableArg) : undefined;

  if (!environmentName || (!userSub && !hashedSub)) {
    console.error("Usage:");
    console.error("  node scripts/delete-user-data.js <environment-name> --user-sub <sub> [--confirm] [--json]");
    console.error("  node scripts/delete-user-data.js <environment-name> --hashed-sub <hash> [--confirm] [--json]");
    console.error("");
    console.error("WARNING: This is a destructive operation. Run export-user-data.js first as backup!");
    process.exit(1);
  }

  process.env.ENVIRONMENT_NAME = environmentName;

  (async () => {
    try {
      let hashedSubs;
      if (hashedSub) {
        hashedSubs = [hashedSub];
      } else {
        hashedSubs = await computeAllHashedSubs(userSub, { testUserPurge });
        if (!jsonOutput) {
          console.log(`Computed ${hashedSubs.length} hash variant(s) for user sub`);
        }
      }

      await deleteUserData({ environmentName, hashedSubs, confirm, jsonOutput, testUserPurge, restoredTable });
    } catch (error) {
      console.error(`Deletion failed: ${error.message}`);
      if (!jsonOutput) console.error(error.stack);
      process.exit(1);
    }
  })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
