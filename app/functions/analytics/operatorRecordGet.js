// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-78 Read one receipt or bundle record by key for the operator
// - **Use when:** a session or a skill needs one receipt's or one bundle's retention date and status by its key, without AWS credentials for DynamoDB.
// - **Does:** operatorRecordGet.js is the GET /api/v1/operator/record Lambda. Its ingestHandler takes the operator token or the operator bundle, does one GetItem on the receipts or the bundles table by hashed sub and sort key, and returns the record's ttl as a date, whether it is past, and the non-personal fields on an allow-list. It never scans or queries a table.
// - **Run:** `GET /api/v1/operator/record?table=receipts&hashedSub=<hashedSub>&sort=<receiptId>`
// - **Entry:** `app/functions/analytics/operatorRecordGet.js:ingestHandler`
// - **Files:** app/functions/analytics/operatorRecordGet.js, app/unit-tests/analytics/operatorRecordGet.test.js
// - **Keywords:** operator record, receipt ttl, bundle expiry, get item, operator token, record by key
// - **Related:** DATA-19
// @end-capability

// app/functions/analytics/operatorRecordGet.js
//
// The fields a record answers with are an allow-list: anything not named here is dropped, so a
// field added to a table later stays out of the answer until someone names it.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  http400BadRequestResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { isOperatorReadCaller } from "../../lib/operatorScope.js";
import { executeDynamoDbCommand, getResourceName } from "../../lib/dynamoDbClient.js";
import { http403ForbiddenFromBundleEnforcement } from "./operatorSnapshotGet.js";

const logger = createLogger({ source: "app/functions/analytics/operatorRecordGet.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/operator/record", ingestHandler);
}
/* v8 ignore stop */

const RECORD_TABLES = {
  receipts: {
    tableNameVariable: "RECEIPTS_DYNAMODB_TABLE_NAME",
    sortKey: "receiptId",
    fields: ["hashedSub", "receiptId", "actor", "saltVersion", "createdAt", "emailRequestedAt", "tokenChargedAt", "ttl_datestamp"],
  },
  bundles: {
    tableNameVariable: "BUNDLE_DYNAMODB_TABLE_NAME",
    sortKey: "bundleId",
    fields: [
      "hashedSub",
      "bundleId",
      "actor",
      "saltVersion",
      "createdAt",
      "updatedAt",
      "expiry",
      "status",
      "subscriptionStatus",
      "tokensGranted",
      "tokensConsumed",
      "tokenResetAt",
      "ttl_datestamp",
    ],
  },
};

export const RECORD_FIELDS = Object.fromEntries(Object.entries(RECORD_TABLES).map(([table, { fields }]) => [table, fields]));

const HASHED_SUB_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const SORT_KEY_PATTERN = /^[A-Za-z0-9._:#+-]{1,200}$/;

function badRequest(request, headers, code, message) {
  return http400BadRequestResponse({ request, headers, message, error: { code } });
}

/**
 * The record's ttl (epoch seconds) as a date and whether it is past.
 * @param {unknown} ttl
 * @param {Date} now
 * @returns {{epochSeconds: number, date: string, past: boolean}|null}
 */
export function ttlOf(ttl, now = new Date()) {
  const epochSeconds = Number(ttl);
  if (ttl === undefined || ttl === null || !Number.isFinite(epochSeconds)) return null;
  return { epochSeconds, date: new Date(epochSeconds * 1000).toISOString(), past: epochSeconds * 1000 <= now.getTime() };
}

/**
 * The allow-listed fields of a record; every other field is dropped.
 * @param {"receipts"|"bundles"} table
 * @param {Record<string, unknown>} item
 */
export function allowedFieldsOf(table, item) {
  return Object.fromEntries(RECORD_TABLES[table].fields.filter((field) => item[field] !== undefined).map((field) => [field, item[field]]));
}

export async function ingestHandler(event) {
  await initializeSalt();
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json" };

  let caller;
  if (isOperatorReadCaller(event)) {
    caller = `operator:${event.requestContext.authorizer.lambda.operatorHandle}`;
  } else {
    try {
      const { userSub } = await enforceBundles(event);
      caller = hashSub(userSub);
    } catch (error) {
      return http403ForbiddenFromBundleEnforcement(error, request);
    }
  }

  const query = event.queryStringParameters || {};
  const definition = Object.hasOwn(RECORD_TABLES, query.table) ? RECORD_TABLES[query.table] : null;
  if (!definition) return badRequest(request, responseHeaders, "unknown-table", "table must be receipts or bundles");
  if (!HASHED_SUB_PATTERN.test(query.hashedSub || "")) {
    return badRequest(request, responseHeaders, "invalid-hashed-sub", "hashedSub must be the record's hashed sub");
  }
  if (!SORT_KEY_PATTERN.test(query.sort || "")) {
    return badRequest(request, responseHeaders, "invalid-sort", `sort must be the record's ${definition.sortKey}`);
  }

  let item;
  try {
    const tableName = getResourceName(definition.tableNameVariable, true);
    ({ Item: item } = await executeDynamoDbCommand(
      (module) => new module.GetCommand({ TableName: tableName, Key: { hashedSub: query.hashedSub, [definition.sortKey]: query.sort } }),
    ));
  } catch (error) {
    logger.error({ message: "Failed to read the operator record", table: query.table, error: error.message });
    return http500ServerErrorResponse({
      request,
      headers: responseHeaders,
      message: "Internal server error",
      error: { code: "record-read-failed" },
    });
  }

  logger.info({
    message: "Operator record read",
    caller,
    table: query.table,
    hashedSub: query.hashedSub,
    sort: query.sort,
    found: Boolean(item),
  });

  if (!item) {
    return http404NotFoundResponse({ request, headers: responseHeaders, message: "record-not-found", error: { code: "record-not-found" } });
  }

  return http200OkResponse({
    request,
    headers: responseHeaders,
    data: { table: query.table, record: allowedFieldsOf(query.table, item), ttl: ttlOf(item.ttl) },
  });
}
