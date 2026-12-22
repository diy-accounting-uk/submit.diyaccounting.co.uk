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
 * The passes table has no hashedSub key either. Its redemption rows are found through the lake, the
 * passes the person issued through issuedBy-index, and the rest by key; a restored copy is scanned.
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
 *   --restored-copy-account <account-id>
 *                          With --restored-table, for a copy that carries the live table's name: the
 *                          account that holds it. The subscriptions or passes copy is scanned when the
 *                          credentials reach that account and it has no lake, so nothing is live there.
 *   --confirm              Execute deletion (default: dry-run)
 *   --json                 Output structured JSON summary
 *
 * Environment variables:
 *   AWS_REGION               AWS region (default: eu-west-2)
 *   USER_SUB_HASH_SALT       Override salt registry JSON (local dev); otherwise the salt is
 *                            read from Secrets Manager for <environment-name>
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  DeleteCommand,
  PutCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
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
 * The first column of a lake query's rows, each value once. The query names the hashed subs through
 * the list it is given, which holds no character that could change it.
 */
async function lookupInLake({ environmentName, hashedSubs, sqlFor }) {
  for (const hashedSub of hashedSubs) {
    if (!HASHED_SUB_PATTERN.test(hashedSub)) throw new Error("A hashed sub has a character that the lake query does not accept");
  }
  const { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand, GetQueryResultsCommand } =
    await import("@aws-sdk/client-athena");
  const athena = new AthenaClient({ region: process.env.AWS_REGION || "eu-west-2" });
  const sql = sqlFor(hashedSubs.map((hashedSub) => `'${hashedSub}'`).join(", "));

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
  const values = [];
  let token;
  do {
    const page = await athena.send(new GetQueryResultsCommand({ QueryExecutionId, NextToken: token }));
    values.push(...(page.ResultSet?.Rows ?? []).map((row) => row.Data?.[0]?.VarCharValue));
    token = page.NextToken;
  } while (token);
  return [...new Set(values.slice(1).filter(Boolean))];
}

/**
 * Read the subscription ids of the given hashed subs from the analytics lake. The lake keeps the
 * hashed sub of every subscription row, and the table has no index on it.
 */
export async function lookupSubscriptionIdsInLake({ environmentName, hashedSubs }) {
  return lookupInLake({
    environmentName,
    hashedSubs,
    sqlFor: (list) => `SELECT subscription_id FROM dynamo_subscriptions WHERE subscription_id IS NOT NULL AND hashed_sub IN (${list})
UNION SELECT subscription_id FROM aliased_dynamo_subscriptions WHERE subscription_id IS NOT NULL AND hashed_sub IN (${list})`,
  });
}

/**
 * Read the codes of the passes that the given hashed subs redeemed from the analytics lake. The
 * passes table has no index on the redeemer.
 */
export async function lookupRedemptionCodesInLake({ environmentName, hashedSubs }) {
  return lookupInLake({
    environmentName,
    hashedSubs,
    sqlFor: (list) => `SELECT redemption_code FROM dynamo_passes WHERE redemption_code IS NOT NULL AND redeemed_by IN (${list})
UNION SELECT redemption_code FROM aliased_dynamo_passes WHERE redemption_code IS NOT NULL AND redeemed_by IN (${list})`,
  });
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
 * The AWS account the credentials reach.
 */
export async function callerAccountId() {
  const { STSClient, GetCallerIdentityCommand } = await import("@aws-sdk/client-sts");
  const sts = new STSClient({ region: process.env.AWS_REGION || "eu-west-2" });
  return (await sts.send(new GetCallerIdentityCommand({}))).Account;
}

/**
 * Whether the restored table is a copy that takes no traffic, so that a run may scan it. A name
 * that no deployed environment gives a customer table says so by itself. A copy under a live
 * table's name is one only in the account the caller names, and only while that account has no
 * lake: every deployed environment has one.
 */
export async function isScannableCopy({
  environmentName,
  restoredTable,
  restoredCopyAccount,
  lakeExists = lakeExistsInAccount,
  callerAccount = callerAccountId,
}) {
  if (!isLiveCustomerTable(restoredTable.target)) return true;
  if (!restoredCopyAccount) return false;
  const account = await callerAccount();
  if (account !== restoredCopyAccount) {
    throw new Error(`The credentials reach account ${account}, not ${restoredCopyAccount}, which holds the restored copy`);
  }
  return !(await lakeExists({ environmentName }));
}

/**
 * Delete rows by their partition keys.
 */
export async function deleteByPk(docClient, tableName, pks) {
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
 * Every row of a restored copy that the filter picks. Refuses a table with a live customer table's
 * name unless isScannableCopy answered for it (scannableCopy).
 */
async function scanRestoredCopy({ docClient, tableName, scannableCopy, filter, values, projection }) {
  if (isLiveCustomerTable(tableName) && scannableCopy !== true) {
    throw new Error(`${tableName} is a live customer table, which is never scanned`);
  }
  const rows = [];
  let lastEvaluatedKey = undefined;
  do {
    const page = await docClient.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: filter,
        ExpressionAttributeValues: values,
        ProjectionExpression: projection,
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );
    rows.push(...(page.Items || []));
    lastEvaluatedKey = page.LastEvaluatedKey;
  } while (lastEvaluatedKey);
  return rows;
}

const placeholders = (prefix, values) => Object.fromEntries(values.map((value, index) => [`:${prefix}${index}`, value]));

/**
 * The partition keys of the hashed subs' subscription rows in a restored copy, by a filtered scan.
 * Refuses a live customer table.
 */
export async function scanRestoredSubscriptions({ docClient, tableName, hashedSubs, scannableCopy }) {
  const values = placeholders("h", hashedSubs);
  const rows = await scanRestoredCopy({
    docClient,
    tableName,
    scannableCopy,
    filter: `hashedSub IN (${Object.keys(values).join(", ")})`,
    values,
    projection: "pk",
  });
  return rows.map((row) => row.pk);
}

/**
 * The rows of the passes table that hold one of the hashed subs, by what the erasure does to them.
 * Deleted: the person's referral claim, redemptions, family marker and its familyemail twin.
 * Unlinked: a pass the person issued, which loses issuedBy and keeps its use count. Retained: the
 * affiliate item, because the commission ledger's payment lines name it.
 * @param {object[]} rows - pk, redeemedBy, hashedSub and issuedBy of each row
 * @param {string[]} hashedSubs
 * @returns {{deletePks: string[], issuedPks: string[], retainedPks: string[]}}
 */
export function passRowsToErase(rows, hashedSubs) {
  const holds = (value) => hashedSubs.includes(value);
  const isKeyOf = (kind, pk) => hashedSubs.some((hashedSub) => pk === `${kind}#${hashedSub}`);
  const deleted = ({ pk, redeemedBy, hashedSub }) =>
    isKeyOf("referral", pk) ||
    (pk.startsWith("redemption#") && holds(redeemedBy)) ||
    (pk.startsWith("familyemail#") && holds(hashedSub)) ||
    isKeyOf("family", pk);
  const pksOf = (test) => [...new Set(rows.filter(test).map((row) => row.pk))];
  return {
    // The family marker goes last: a run that stops part-way still finds its twin the next time.
    deletePks: pksOf(deleted).sort((a, b) => Number(isKeyOf("family", a)) - Number(isKeyOf("family", b))),
    issuedPks: pksOf(({ pk, issuedBy }) => pk.startsWith("pass#") && holds(issuedBy)),
    retainedPks: pksOf(({ pk }) => isKeyOf("affiliate", pk)),
  };
}

/**
 * The rows among those found that are the person's own, each once: the ones an erasure deletes,
 * unlinks or retains.
 */
export function ownPassRows(rows, hashedSubs) {
  const { deletePks, issuedPks, retainedPks } = passRowsToErase(rows, hashedSubs);
  const byPk = new Map(rows.map((row) => [row.pk, row]));
  return [...deletePks, ...issuedPks, ...retainedPks].map((pk) => byPk.get(pk));
}

/**
 * Whether a person's rows hold the family marker and not its familyemail twin: the person's email
 * has left the family list, so the twin's key is not known.
 */
export function familyEmailMissing(pks) {
  return pks.some((pk) => pk.startsWith("family#")) && !pks.some((pk) => pk.startsWith("familyemail#"));
}

/**
 * The passes rows that hold one of the hashed subs in a restored copy, by one filtered scan, which
 * needs no index. Refuses a live customer table.
 */
export async function scanRestoredPasses({ docClient, tableName, hashedSubs, scannableCopy }) {
  const subs = placeholders("h", hashedSubs);
  const keys = placeholders(
    "k",
    ["referral", "family", "affiliate"].flatMap((kind) => hashedSubs.map((hashedSub) => `${kind}#${hashedSub}`)),
  );
  const anySub = Object.keys(subs).join(", ");
  return scanRestoredCopy({
    docClient,
    tableName,
    scannableCopy,
    filter: `pk IN (${Object.keys(keys).join(", ")}) OR redeemedBy IN (${anySub}) OR hashedSub IN (${anySub}) OR issuedBy IN (${anySub})`,
    values: { ...subs, ...keys },
    projection: "pk, redeemedBy, hashedSub, issuedBy",
  });
}

/**
 * The hash of every email on the family affiliate list, under every salt version: the keys that
 * familyemail# rows can have.
 */
export async function familyEmailKeys() {
  const { loadFamilyAffiliateEmails } = await import("../app/lib/familyAffiliates.js");
  const { initializeSalt, subHashCandidates } = await import("../app/services/subHasher.js");
  await initializeSalt();
  const emails = await loadFamilyAffiliateEmails();
  return emails.flatMap((email) => subHashCandidates(email).map(({ hashedSub }) => hashedSub));
}

/**
 * The passes rows that hold one of the hashed subs in a live table, with no scan: the redemptions by
 * the codes the lake names, the issued passes by issuedBy-index, the rest by key. A familyemail row
 * is keyed by an email's hash, so it is looked for under each email on the family list, and only
 * for a person who has a family marker.
 */
export async function findLivePasses({ docClient, tableName, environmentName, hashedSubs, lookupRedemptionCodes, lookupFamilyEmailKeys }) {
  const rows = [];
  const read = async (pk) => {
    const { Item } = await docClient.send(new GetCommand({ TableName: tableName, Key: { pk } }));
    if (Item) rows.push(Item);
    return Item;
  };
  const codes = new Set(await lookupRedemptionCodes({ environmentName, hashedSubs }));
  let familyMarked = false;
  for (const hashedSub of hashedSubs) {
    // The claim names the pass it was made with, which the lake may not hold yet.
    const claim = await read(`referral#${hashedSub}`);
    if (claim?.code) codes.add(claim.code);
    if (await read(`family#${hashedSub}`)) familyMarked = true;
    await read(`affiliate#${hashedSub}`);

    let lastEvaluatedKey = undefined;
    do {
      const page = await docClient.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: "issuedBy-index",
          KeyConditionExpression: "issuedBy = :h",
          ExpressionAttributeValues: { ":h": hashedSub },
          ExclusiveStartKey: lastEvaluatedKey,
        }),
      );
      rows.push(...(page.Items || []));
      lastEvaluatedKey = page.LastEvaluatedKey;
    } while (lastEvaluatedKey);
  }
  for (const code of codes) {
    for (const hashedSub of hashedSubs) await read(`redemption#${code}#${hashedSub}`);
  }
  if (familyMarked) {
    for (const emailKey of await lookupFamilyEmailKeys()) await read(`familyemail#${emailKey}`);
  }
  return rows;
}

/**
 * Remove the issuer from passes. The pass itself stays, with its use count, so a used pass stays
 * used. A pass that has gone since it was found is left gone.
 */
export async function unlinkIssuer(docClient, tableName, pks) {
  let unlinked = 0;
  for (const pk of pks) {
    try {
      await docClient.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { pk },
          UpdateExpression: "REMOVE issuedBy",
          ConditionExpression: "attribute_exists(pk)",
        }),
      );
      unlinked++;
    } catch (error) {
      if (error?.name !== "ConditionalCheckFailedException") throw error;
    }
  }
  return unlinked;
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
 * Delete, unlink and count the passes rows found, and write what was done into the run's summary.
 */
async function erasePasses({ docClient, tableName, rows, hashedSubs, confirm, jsonOutput, summary }) {
  const { deletePks, issuedPks, retainedPks } = passRowsToErase(rows, hashedSubs);
  const familyEmailNotFound = familyEmailMissing(deletePks);
  summary.tables.passes = {
    found: deletePks.length + issuedPks.length + retainedPks.length,
    action: "delete",
    toDelete: deletePks.length,
    toUnlink: issuedPks.length,
    retained: retainedPks.length,
    ...(familyEmailNotFound ? { familyEmailNotFound } : {}),
  };
  summary.totals.retained += retainedPks.length;
  if (!jsonOutput) {
    console.log(
      `  passes: ${deletePks.length} item(s) [delete], ${issuedPks.length} issued [remove issuer], ${retainedPks.length} affiliate [retain]`,
    );
    if (familyEmailNotFound) console.log("  passes: the family marker has no familyemail row under an email on the family list");
  }
  if (!confirm) return;
  const deleted = await deleteByPk(docClient, tableName, deletePks);
  const unlinked = await unlinkIssuer(docClient, tableName, issuedPks);
  summary.tables.passes.processed = deleted + unlinked;
  summary.totals.deleted += deleted;
  summary.totals.unlinked += unlinked;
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
  lookupRedemptionCodes = lookupRedemptionCodesInLake,
  lookupFamilyEmailKeys = familyEmailKeys,
  lakeExists = lakeExistsInAccount,
  callerAccount = callerAccountId,
  testUserPurge = false,
  restoredTable,
  restoredCopyAccount,
}) {
  const summary = {
    timestamp: new Date().toISOString(),
    environmentName,
    hashedSubs,
    dryRun: !confirm,
    ...(restoredTable ? { restoredTable } : {}),
    tables: {},
    totals: { deleted: 0, anonymized: 0, unlinked: 0, retained: 0 },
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

  // The two tables with no hashedSub key: on a live table their rows are found through the lake, on
  // a restored copy by a scan.
  for (const suffix of ["subscriptions", "passes"]) {
    const liveName = `${environmentName}-env-${suffix}`;
    if (restoredTable && restoredTable.source !== liveName) continue;
    // A test user's subscription rows and passes expire by their ttl, so a test-user purge needs no
    // lake read and leaves the passes table alone.
    if (suffix === "passes" && testUserPurge) continue;
    const tableName = restoredTable ? restoredTable.target : liveName;
    const scannableCopy = restoredTable
      ? await isScannableCopy({ environmentName, restoredTable, restoredCopyAccount, lakeExists, callerAccount })
      : false;
    // A restore under the live table's name can run in a new account with no lake yet. Unless the
    // caller names that account, the lookup is skipped there with a line saying so.
    if (restoredTable && !scannableCopy && !testUserPurge && !(await lakeExists({ environmentName }))) {
      summary.tables[suffix] = { found: 0, action: "delete", skipped: "no lake in this account" };
      const line = `  ${suffix}: skipped, no ${environmentName}-env-analytics lake in this account to find the rows by`;
      if (jsonOutput) console.error(line);
      else console.log(line);
      continue;
    }

    if (suffix === "subscriptions") {
      let pks = [];
      if (scannableCopy) {
        pks = await scanRestoredSubscriptions({ docClient, tableName, hashedSubs, scannableCopy });
      } else if (!testUserPurge) {
        pks = (await lookupSubscriptionIds({ environmentName, hashedSubs })).map((subscriptionId) => `stripe#${subscriptionId}`);
      }
      summary.tables.subscriptions = { found: pks.length, action: "delete" };
      if (!jsonOutput) {
        console.log(`  subscriptions: ${pks.length} item(s) [delete]`);
      }
      if (confirm && pks.length > 0) {
        const count = await deleteByPk(docClient, tableName, pks);
        summary.tables.subscriptions.processed = count;
        summary.totals.deleted += count;
      }
      continue;
    }

    const rows = scannableCopy
      ? await scanRestoredPasses({ docClient, tableName, hashedSubs, scannableCopy })
      : await findLivePasses({ docClient, tableName, environmentName, hashedSubs, lookupRedemptionCodes, lookupFamilyEmailKeys });
    await erasePasses({ docClient, tableName, rows, hashedSubs, confirm, jsonOutput, summary });
  }

  if (restoredTable && Object.values(summary.tables).every((table) => table.skipped)) {
    summary.notSearched = Object.values(summary.tables)[0]?.skipped ?? `the erasure does not cover ${restoredTable.source}`;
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
      console.log(`Issuer removed: ${summary.totals.unlinked} pass(es)`);
      console.log(`Retained: ${summary.totals.retained} affiliate item(s)`);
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
  const restoredCopyAccount = getArg("--restored-copy-account") ?? undefined;

  if (!environmentName || (!userSub && !hashedSub)) {
    console.error("Usage:");
    console.error("  node scripts/delete-user-data.js <environment-name> --user-sub <sub> [--confirm] [--json]");
    console.error("  node scripts/delete-user-data.js <environment-name> --hashed-sub <hash> [--confirm] [--json]");
    console.error("");
    console.error("WARNING: This is a destructive operation. Run export-user-data.js first as backup!");
    process.exit(1);
  }
  if (restoredCopyAccount && !restoredTable) {
    console.error("--restored-copy-account goes with --restored-table");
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

      await deleteUserData({ environmentName, hashedSubs, confirm, jsonOutput, testUserPurge, restoredTable, restoredCopyAccount });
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
