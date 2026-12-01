// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbAccountActivityRepository.js

import { createLogger } from "../lib/logger.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";

const logger = createLogger({ source: "app/data/dynamoDbAccountActivityRepository.js" });

/**
 * The sort key of one event: its time first, so a partition query returns the history in time
 * order, then the event id, so two events in the same millisecond keep separate items.
 * @param {string} occurredAt - ISO 8601 time
 * @param {string} eventId
 * @returns {string}
 */
export function buildActivityKey(occurredAt, eventId) {
  return `${occurredAt}#${eventId}`;
}

/**
 * Store one account activity event. A redelivered event writes the same key and replaces the
 * same item.
 * @param {object} item - must carry hashedSub and activityKey
 */
export async function putAccountActivity(item) {
  const tableName = getResourceName("ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME");
  await executeDynamoDbCommand((module) => new module.PutCommand({ TableName: tableName, Item: item }));
  logger.info({ message: "Account activity recorded", event: item.event, kind: item.kind });
}

/**
 * Read one page of a user's activity under one hash, newest first.
 * @param {string} hashedSub
 * @param {{limit: number, before?: string}} page - before: return events with a key below this one
 * @returns {Promise<object[]>}
 */
export async function queryAccountActivity(hashedSub, { limit, before }) {
  const tableName = getResourceName("ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME");
  const response = await executeDynamoDbCommand(
    (module) =>
      new module.QueryCommand({
        TableName: tableName,
        KeyConditionExpression: before ? "hashedSub = :hashedSub AND activityKey < :before" : "hashedSub = :hashedSub",
        ExpressionAttributeValues: { ":hashedSub": hashedSub, ...(before ? { ":before": before } : {}) },
        ScanIndexForward: false,
        Limit: limit,
      }),
  );
  return response.Items ?? [];
}
