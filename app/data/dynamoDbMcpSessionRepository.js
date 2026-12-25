// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbMcpSessionRepository.js
//
// Repository for the {env}-env-mcp-sessions table: one item per Mcp-Session-Id, keyed by
// sessionId, holding the owner's hashedSub, the pointer to the cloud book the session has open and
// the id of the session's HMRC grant (the grant itself is its own item; see
// dynamoDbHmrcGrantRepository.js). Every write refreshes a 24-hour ttl.
//
// The table also holds one open-book item per user, keyed "book:<hashedSub>", with the pointer to
// the cloud book that user opened or saved last in any session. A client that does not send back
// the Mcp-Session-Id starts a new session on each call, and finds its book through this item.
//
// The table also holds a counter for each UTC day, tool, client kind and outcome of the tool calls
// that carry no sign-in, keyed "anon#<day>#<tool>#<client>#<outcome>". It names no caller.

import { randomUUID } from "node:crypto";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";
import { calculateTtl } from "../lib/dateUtils.js";

const SESSION_LIFETIME = { hours: 24 };
const ANONYMOUS_COUNTER_LIFETIME = { days: 35 };

function tableName() {
  return getResourceName("MCP_SESSIONS_DYNAMODB_TABLE_NAME", true);
}

function newTtl() {
  return calculateTtl(new Date(), SESSION_LIFETIME).ttl;
}

function userBookKey(hashedSub) {
  return `book:${hashedSub}`;
}

function expired(item) {
  return item.ttl <= Math.floor(Date.now() / 1000);
}

/**
 * Creates a session for a user with no cloud book open.
 *
 * @param {string} hashedSub - the owner's hashed sub
 * @param {string} client - the assistant's kind, from mcp/lib/client-kind.js
 * @returns {Promise<{sessionId: string, hashedSub: string, client: string, cloud: null, ttl: number}>}
 */
export async function createMcpSession(hashedSub, client) {
  const item = { sessionId: randomUUID(), hashedSub, client, cloud: null, ttl: newTtl() };
  await executeDynamoDbCommand((module) => new module.PutCommand({ TableName: tableName(), Item: item }));
  return item;
}

/**
 * Reads a session. An item whose ttl has passed answers null even if DynamoDB has not yet
 * removed it. A session id is a UUID; every other item in the table has a "<kind>:" or "<kind>#" key,
 * so an id with either answers null and a caller cannot use another kind of item as its session.
 *
 * @param {string} sessionId
 * @returns {Promise<{sessionId: string, hashedSub: string, cloud: Object|null, ttl: number}|null>}
 */
export async function getMcpSession(sessionId) {
  if (/[:#]/.test(sessionId)) return null;
  const result = await executeDynamoDbCommand(
    (module) => new module.GetCommand({ TableName: tableName(), Key: { sessionId }, ConsistentRead: true }),
  );
  const item = result?.Item;
  if (!item) return null;
  if (expired(item)) return null;
  return item;
}

/**
 * Reads the pointer to the cloud book a user opened or saved last, in any session.
 *
 * @param {string} hashedSub - the user's hashed sub
 * @returns {Promise<{bookId: string, clientId: string|null, etag: string, newerVersionRead?: boolean}|null>}
 */
export async function getMcpUserBook(hashedSub) {
  const result = await executeDynamoDbCommand(
    (module) => new module.GetCommand({ TableName: tableName(), Key: { sessionId: userBookKey(hashedSub) }, ConsistentRead: true }),
  );
  const item = result?.Item;
  if (!item || item.hashedSub !== hashedSub || expired(item)) return null;
  return item.cloud ?? null;
}

/**
 * Stores the pointer to the cloud book a user opened or saved last and refreshes the ttl.
 *
 * @param {string} hashedSub - the user's hashed sub
 * @param {{bookId: string, clientId: string|null, etag: string, newerVersionRead?: boolean}} cloud
 * @returns {Promise<void>}
 */
export async function putMcpUserBook(hashedSub, cloud) {
  const item = { sessionId: userBookKey(hashedSub), hashedSub, cloud, ttl: newTtl() };
  await executeDynamoDbCommand((module) => new module.PutCommand({ TableName: tableName(), Item: item }));
}

/**
 * Stores the cloud book pointer the session has open and refreshes the ttl.
 *
 * @param {string} sessionId
 * @param {{bookId: string, clientId: string|null, etag: string, newerVersionRead?: boolean}|null} cloud
 * @returns {Promise<void>}
 */
export async function updateMcpSessionCloud(sessionId, cloud) {
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName(),
        Key: { sessionId },
        UpdateExpression: "SET cloud = :cloud, #ttl = :ttl",
        ConditionExpression: "attribute_exists(sessionId)",
        ExpressionAttributeNames: { "#ttl": "ttl" },
        ExpressionAttributeValues: { ":cloud": cloud, ":ttl": newTtl() },
      }),
  );
}

/**
 * Stores the id and account of the session's HMRC grant and refreshes the ttl.
 *
 * @param {string} sessionId
 * @param {{grantId: string, hmrcAccount: string}|null} hmrcGrant
 * @returns {Promise<void>}
 */
export async function updateMcpSessionHmrcGrant(sessionId, hmrcGrant) {
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName(),
        Key: { sessionId },
        UpdateExpression: "SET hmrcGrant = :hmrcGrant, #ttl = :ttl",
        ConditionExpression: "attribute_exists(sessionId)",
        ExpressionAttributeNames: { "#ttl": "ttl" },
        ExpressionAttributeValues: { ":hmrcGrant": hmrcGrant, ":ttl": newTtl() },
      }),
  );
}

/**
 * Adds one to the counter of the tool calls that carry no sign-in, for this UTC day.
 *
 * @param {{tool: string, client: string, outcome: string}} call - the tool's name, the assistant's kind
 *   from mcp/lib/client-kind.js and how the call ended
 * @returns {Promise<void>}
 */
export async function countAnonymousMcpCall({ tool, client, outcome }) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName(),
        Key: { sessionId: `anon#${day}#${tool}#${client}#${outcome}` },
        UpdateExpression: "SET anonymousDay = :day, tool = :tool, client = :client, outcome = :outcome, #ttl = :ttl ADD calls :one",
        ExpressionAttributeNames: { "#ttl": "ttl" },
        ExpressionAttributeValues: {
          ":day": day,
          ":tool": tool,
          ":client": client,
          ":outcome": outcome,
          ":ttl": calculateTtl(now, ANONYMOUS_COUNTER_LIFETIME).ttl,
          ":one": 1,
        },
      }),
  );
}

/**
 * Deletes a session.
 *
 * @param {string} sessionId
 * @returns {Promise<void>}
 */
export async function deleteMcpSession(sessionId) {
  await executeDynamoDbCommand((module) => new module.DeleteCommand({ TableName: tableName(), Key: { sessionId } }));
}
