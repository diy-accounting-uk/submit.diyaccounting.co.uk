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
 *   node scripts/erasures-since.js <environment-name> <recovery-point ISO time>
 *
 * Environment variables:
 *   AWS_REGION   AWS region (default: eu-west-2)
 *   AWS_PROFILE  the account that holds the erasure record, when it is not the current one
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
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

async function main() {
  const [environmentName, recoveryPoint] = process.argv.slice(2);
  if (!environmentName || !recoveryPoint) {
    console.error("Usage: node scripts/erasures-since.js <environment-name> <recovery-point ISO time>");
    process.exit(1);
  }
  const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "eu-west-2" }));
  const records = await readErasureRecord(docClient, `${environmentName}-env-erasures`);
  for (const hashedSub of erasuresAfter(records, recoveryPoint)) console.log(hashedSub);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Reading the erasure record failed: ${error.message}`);
    process.exit(1);
  });
}
