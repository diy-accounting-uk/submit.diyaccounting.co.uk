#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * The hashed subs erased after a recovery point, one per line, from the erasure record
 * (`<environment-name>-env-erasures`, written by scripts/delete-user-data.js). The restore
 * scripts (restore-dynamodb-pitr.sh, dr-restore-from-backup-account.sh) run delete-user-data.js
 * --restored-table for each, so a restore does not bring back the data of anyone erased since.
 *
 * Usage:
 *   node scripts/erasures-since.js <environment-name> <recovery-point ISO time> [--table <table-name>] [--no-erasure-record]
 *   node scripts/erasures-since.js <environment-name> --latest [--table <table-name>]
 *
 * --latest prints the time of the record's latest erasure, or nothing when it holds none.
 *
 * --table reads a copy of the record under another name, such as the one the disaster recovery
 * script restores from the backup account's vault.
 *
 * Without --table, the record must have existed at the recovery point: a record created after it
 * (the empty one a new account's stacks make) cannot name the people erased in between, so the
 * script refuses it rather than answer that nobody was erased. --no-erasure-record restores anyway
 * in an emergency: it prints a warning naming who is not erased again and the time range.
 *
 * Environment variables:
 *   AWS_REGION   AWS region (default: eu-west-2)
 *   AWS_PROFILE  the account that holds the erasure record, when it is not the current one
 */

import { DescribeTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { pathToFileURL } from "node:url";

/**
 * The hashed subs whose erasure came after the recovery point, each once. An erasure at or before
 * the recovery point is already in the backup, so it is left out.
 * @param {{hashedSub: string, erasedAt: string}[]} records
 * @param {string} recoveryPoint - ISO time
 * @returns {string[]}
 */
export function erasuresAfter(records, recoveryPoint) {
  const point = Date.parse(recoveryPoint);
  if (Number.isNaN(point)) throw new Error(`The recovery point ${recoveryPoint} is not a time`);
  const hashedSubs = records.filter((record) => Date.parse(record.erasedAt) > point).map((record) => record.hashedSub);
  return [...new Set(hashedSubs)];
}

/**
 * The time of the latest erasure, as the record holds it, or null when the record holds none.
 * @param {{hashedSub: string, erasedAt: string}[]} records
 * @returns {string | null}
 */
export function latestErasure(records) {
  const times = records.map((record) => record.erasedAt).filter((erasedAt) => !Number.isNaN(Date.parse(erasedAt)));
  if (times.length === 0) return null;
  return times.reduce((latest, erasedAt) => (Date.parse(erasedAt) > Date.parse(latest) ? erasedAt : latest));
}

/**
 * Whether the erasure record covers everyone erased since the recovery point. A record created
 * after the recovery point, or none at all, cannot name the people erased in between, so it is
 * refused unless the operator restores without it (--no-erasure-record): then the answer carries a
 * warning naming who is not erased again, and the time range, and a record that exists is still
 * read for the erasures it holds.
 * @param {object} dynamoClient - a DynamoDBClient
 * @param {string} tableName
 * @param {string} recoveryPoint - ISO time
 * @param {{withoutRecord?: boolean, now?: Date}} [options]
 * @returns {Promise<{readRecord: boolean, warning: string | null}>}
 */
export async function recordCoverage(dynamoClient, tableName, recoveryPoint, { withoutRecord = false, now = new Date() } = {}) {
  const point = Date.parse(recoveryPoint);
  if (Number.isNaN(point)) throw new Error(`The recovery point ${recoveryPoint} is not a time`);
  let createdAt;
  try {
    const { Table } = await dynamoClient.send(new DescribeTableCommand({ TableName: tableName }));
    createdAt = new Date(Table.CreationDateTime);
  } catch (error) {
    if (error?.name !== "ResourceNotFoundException") throw error;
    if (!withoutRecord) {
      throw new Error(
        `There is no erasure record ${tableName}, so nobody erased since ${recoveryPoint} can be named; ` +
          "pass --no-erasure-record to restore without it",
      );
    }
    return {
      readRecord: false,
      warning:
        `Restoring without an erasure record (${tableName} does not exist): anyone erased between ${recoveryPoint} ` +
        `and ${now.toISOString()} is not erased again from the restored data`,
    };
  }
  if (createdAt.getTime() <= point) return { readRecord: true, warning: null };
  if (!withoutRecord) {
    throw new Error(
      `The erasure record ${tableName} was created at ${createdAt.toISOString()}, after the recovery point ${recoveryPoint}, ` +
        "so it cannot name everyone erased since; read the record of the account it began in before the recovery point, " +
        "or pass --no-erasure-record to restore without it",
    );
  }
  return {
    readRecord: true,
    warning:
      `Restoring without a full erasure record (${tableName} was created at ${createdAt.toISOString()}): anyone erased between ` +
      `${recoveryPoint} and ${createdAt.toISOString()} is not erased again from the restored data; the record's later erasures are`,
  };
}

/**
 * Every item of the erasure record. The record holds only hashed subs and times, one item per
 * erasure, so it is read whole.
 * @param {object} docClient
 * @param {string} tableName
 * @returns {Promise<{hashedSub: string, erasedAt: string}[]>}
 */
export async function readErasureRecord(docClient, tableName) {
  const records = [];
  let startKey;
  do {
    const page = await docClient.send(
      new ScanCommand({ TableName: tableName, ProjectionExpression: "hashedSub, erasedAt", ExclusiveStartKey: startKey }),
    );
    records.push(...(page.Items ?? []));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return records;
}

/**
 * The command line: the environment, the recovery point, the record's table name and whether the
 * operator restores without a full record.
 * @param {string[]} args
 * @returns {{environmentName: string, recoveryPoint: string, tableName: string, withoutRecord: boolean}}
 */
export function parseArgs(args) {
  const withoutRecord = args.includes("--no-erasure-record");
  const latest = args.includes("--latest");
  const rest = args.filter((arg) => arg !== "--no-erasure-record" && arg !== "--latest");
  const tableAt = rest.indexOf("--table");
  const tableName = tableAt === -1 ? null : rest[tableAt + 1];
  if (tableAt !== -1 && !tableName) throw new Error("--table takes a table name");
  const positional = tableAt === -1 ? rest : rest.filter((unused, index) => index !== tableAt && index !== tableAt + 1);
  const [environmentName, recoveryPoint] = positional;
  if (!environmentName || (!recoveryPoint && !latest) || (recoveryPoint && latest)) {
    throw new Error(
      "Usage: node scripts/erasures-since.js <environment-name> <recovery-point ISO time> [--table <table-name>] [--no-erasure-record]\n" +
        "       node scripts/erasures-since.js <environment-name> --latest [--table <table-name>]",
    );
  }
  if (latest) return { environmentName, latest, tableName: tableName || `${environmentName}-env-erasures` };
  return { environmentName, recoveryPoint, tableName: tableName || `${environmentName}-env-erasures`, withoutRecord };
}

async function main() {
  const args = process.argv.slice(2);
  const { recoveryPoint, tableName, withoutRecord, latest } = parseArgs(args);
  const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || "eu-west-2" });
  if (latest) {
    const time = latestErasure(await readErasureRecord(DynamoDBDocumentClient.from(dynamoClient), tableName));
    if (time) console.log(time);
    return;
  }
  if (!args.includes("--table")) {
    const { readRecord, warning } = await recordCoverage(dynamoClient, tableName, recoveryPoint, { withoutRecord });
    if (warning) console.error(`WARNING: ${warning}`);
    if (!readRecord) return;
  }
  const docClient = DynamoDBDocumentClient.from(dynamoClient);
  const records = await readErasureRecord(docClient, tableName);
  for (const hashedSub of erasuresAfter(records, recoveryPoint)) console.log(hashedSub);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Reading the erasure record failed: ${error.message}`);
    process.exit(1);
  });
}
