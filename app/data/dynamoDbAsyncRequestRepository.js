// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-09 Track and poll async API requests
// - **Use when:** an API call takes too long for a single Lambda response and the client must poll for a result.
// - **Does:** dynamoDbAsyncRequestRepository.js stores async request state with a 1-hour TTL. asyncApiServices.js runs the processing and returns a 202 for a caller to poll. api-client.js attaches the Cognito token, retries once after a forced token refresh on a 401, and polls a 202 response with a backing-off delay until it resolves.
// - **Run:** `import { initiateProcessing } from "app/services/asyncApiServices.js"`; `import { executeAsyncRequestPolling } from "web/public/lib/services/api-client.js"`
// - **Entry:** `app/data/dynamoDbAsyncRequestRepository.js:putAsyncRequest`; `app/services/asyncApiServices.js:initiateProcessing`; `web/public/lib/services/api-client.js:executeAsyncRequestPolling`
// - **Files:** app/data/dynamoDbAsyncRequestRepository.js, app/services/asyncApiServices.js, web/public/lib/services/api-client.js, app/unit-tests/data/dynamoDbAsyncRequestRepository.test.js, app/unit-tests/services/asyncApiServices.test.js, app/system-tests/asyncRequestPersistence.system.test.js, web/unit-tests/fetch-polling.test.js
// - **Keywords:** async request, 202 accepted, polling, dynamodb ttl, queue processing, token refresh retry, 403 bundle message
// - **Related:** SITE-06, SITE-07
// @end-capability

// app/data/dynamoDbAsyncRequestRepository.js

import { createLogger } from "../lib/logger.js";
import { hashSub, hashSubWithVersion, getSaltVersion, getPreviousVersions } from "../services/subHasher.js";
import { executeDynamoDbCommand } from "../lib/dynamoDbClient.js";
import { calculateTtl } from "../lib/dateUtils.js";

const logger = createLogger({ source: "app/data/dynamoDbAsyncRequestRepository.js" });

/**
 * Store an async request state in DynamoDB
 * @param {string} userId - The user ID
 * @param {string} requestId - The request ID
 * @param {string} status - Request status: 'pending', 'processing', 'completed', 'failed'
 * @param {object} data - Optional data (result for completed, error for failed)
 * @param {string} tableName - Optional table name (defaults to env var)
 * @param {{days?: number, hours?: number, from?: Date|string}} [retention] - How long the item lives, one hour unless
 *   given, counted from retention.from when it is given and from now otherwise
 * @param {{onlyIfNew?: boolean, onlyIfPending?: boolean}} [options] - onlyIfNew leaves a request that is already stored
 *   as it is; onlyIfPending leaves a request that is no longer pending as it is
 * @returns {Promise<boolean>} false when the stored request stays as it was
 */
export async function putAsyncRequest(
  userId,
  requestId,
  status,
  data = null,
  tableName = null,
  retention = { hours: 1 },
  { onlyIfNew = false, onlyIfPending = false } = {},
) {
  const actualTableName = tableName || process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME;
  if (!actualTableName) {
    logger.warn({ message: "putAsyncRequest called but no table name provided or in env", asyncRequestId: requestId });
    return true;
  }
  logger.info({
    message: `putAsyncRequest [table: ${actualTableName}]`,
    asyncRequestId: requestId,
    status,
  });

  try {
    const hashedSub = hashSub(userId);

    const now = new Date();
    const isoNow = now.toISOString();

    const { ttl, ttl_datestamp: ttlDatestamp } = calculateTtl(retention.from ? new Date(retention.from) : now, retention);

    const expressionAttributeNames = {
      "#status": "status",
      "#updatedAt": "updatedAt",
      "#ttl": "ttl",
      "#ttl_datestamp": "ttl_datestamp",
      "#createdAt": "createdAt",
      "#saltVersion": "saltVersion",
    };

    const expressionAttributeValues = {
      ":status": status,
      ":updatedAt": isoNow,
      ":ttl": ttl,
      ":ttl_datestamp": ttlDatestamp,
      ":createdAt": isoNow,
      ":saltVersion": getSaltVersion(),
    };

    let updateExpression =
      "SET #status = :status, #updatedAt = :updatedAt, #ttl = :ttl, #ttl_datestamp = :ttl_datestamp, #createdAt = if_not_exists(#createdAt, :createdAt), #saltVersion = :saltVersion";

    if (data) {
      updateExpression += ", #data = :data";
      expressionAttributeNames["#data"] = "data";
      expressionAttributeValues[":data"] = data;
    } else {
      updateExpression += " REMOVE #data";
      expressionAttributeNames["#data"] = "data";
    }

    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: actualTableName,
          Key: {
            hashedSub,
            requestId,
          },
          UpdateExpression: updateExpression,
          ...(onlyIfNew ? { ConditionExpression: "attribute_not_exists(requestId)" } : {}),
          ...(onlyIfPending ? { ConditionExpression: "#status = :pending" } : {}),
          ExpressionAttributeNames: expressionAttributeNames,
          ExpressionAttributeValues: { ...expressionAttributeValues, ...(onlyIfPending ? { ":pending": "pending" } : {}) },
        }),
    );

    logger.info({
      message: "AsyncRequest stored in DynamoDB",
      hashedSub,
      asyncRequestId: requestId,
      status,
      tableName: actualTableName,
    });
    return true;
  } catch (error) {
    if ((onlyIfNew || onlyIfPending) && error.name === "ConditionalCheckFailedException") return false;
    logger.error({
      message: "Error storing AsyncRequest in DynamoDB",
      error: error.message,
      asyncRequestId: requestId,
      status,
      tableName: actualTableName,
    });
    throw error;
  }
}

/**
 * Retrieve an async request state from DynamoDB
 * @param {string} userId - The user ID
 * @param {string} requestId - The request ID
 * @param {string} tableName - Optional table name (defaults to env var)
 * @returns {object|null} The request state or null if not found
 */
export async function getAsyncRequest(userId, requestId, tableName = null) {
  const actualTableName = tableName || process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME;
  if (!actualTableName) {
    logger.warn({ message: "getAsyncRequest called but no table name provided or in env", asyncRequestId: requestId });
    return null;
  }
  logger.info({
    message: `getAsyncRequest [table: ${actualTableName}]`,
    asyncRequestId: requestId,
  });

  try {
    const hashedSub = hashSub(userId);

    const result = await executeDynamoDbCommand(
      (module) =>
        new module.GetCommand({
          TableName: actualTableName,
          Key: {
            hashedSub,
            requestId,
          },
          ConsistentRead: true,
        }),
    );

    if (result.Item) {
      logger.info({
        message: "AsyncRequest retrieved from DynamoDB",
        hashedSub,
        asyncRequestId: requestId,
        status: result.Item.status,
        tableName: actualTableName,
      });
      return result.Item;
    }

    // Fall back to previous salt versions during migration window
    for (const version of getPreviousVersions()) {
      const oldHash = hashSubWithVersion(userId, version);
      const fallbackResult = await executeDynamoDbCommand(
        (module) =>
          new module.GetCommand({
            TableName: actualTableName,
            Key: {
              hashedSub: oldHash,
              requestId,
            },
            ConsistentRead: true,
          }),
      );
      if (fallbackResult.Item) {
        logger.warn({
          message: "Found async request at old salt version",
          version,
          hashedSub: oldHash,
          asyncRequestId: requestId,
          tableName: actualTableName,
        });
        return fallbackResult.Item;
      }
    }

    logger.info({
      message: "AsyncRequest not found in DynamoDB",
      hashedSub,
      asyncRequestId: requestId,
      tableName: actualTableName,
    });
    return null;
  } catch (error) {
    logger.error({
      message: "Error retrieving AsyncRequest from DynamoDB",
      error: error.message,
      asyncRequestId: requestId,
      tableName: actualTableName,
    });
    throw error;
  }
}

/**
 * Record when a status poll last asked about a request that is still pending: data.lastCheckedAt,
 * set in place. A request that is no longer pending, or not found, is left as it is.
 * @param {string} userId - The user ID
 * @param {string} requestId - The request ID
 * @param {Date} checkedAt - When the poll asked
 * @param {string} tableName
 */
export async function recordStatusCheck(userId, requestId, checkedAt, tableName) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId },
          UpdateExpression: "SET #data.#lastCheckedAt = :checkedAt",
          ConditionExpression: "#status = :pending",
          ExpressionAttributeNames: { "#data": "data", "#lastCheckedAt": "lastCheckedAt", "#status": "status" },
          ExpressionAttributeValues: { ":checkedAt": checkedAt.toISOString(), ":pending": "pending" },
        }),
    );
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return;
    throw error;
  }
}

// A recording claim older than this belongs to a record that can no longer be running (its release
// failed, or its Lambda was stopped), so the next poll may take it.
export const RECORDING_CLAIM_STALE_MINUTES = 20;

/**
 * Take the one right to record a pending request's final answer: its status goes from "pending" to
 * "recording", or a "recording" claim older than RECORDING_CLAIM_STALE_MINUTES is taken over. Two
 * polls that read the same final answer both ask, and only the first records it.
 * @param {string} userId - The user ID
 * @param {string} requestId - The request ID
 * @param {string} tableName
 * @param {{now?: Date}} [options]
 * @returns {Promise<boolean>} false when the request is not pending or another poll holds the claim
 */
export async function claimRecording(userId, requestId, tableName, { now = new Date() } = {}) {
  const staleBefore = new Date(now.getTime() - RECORDING_CLAIM_STALE_MINUTES * 60 * 1000);
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId },
          UpdateExpression: "SET #status = :recording, #recordingSince = :now",
          ConditionExpression: "#status = :pending OR (#status = :recording AND #recordingSince < :staleBefore)",
          ExpressionAttributeNames: { "#status": "status", "#recordingSince": "recordingSince" },
          ExpressionAttributeValues: {
            ":recording": "recording",
            ":pending": "pending",
            ":now": now.toISOString(),
            ":staleBefore": staleBefore.toISOString(),
          },
        }),
    );
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}

/**
 * Give a recording claim back when the record failed part-way, so the next poll records the answer.
 * @param {string} userId - The user ID
 * @param {string} requestId - The request ID
 * @param {string} tableName
 */
export async function releaseRecording(userId, requestId, tableName) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId },
          UpdateExpression: "SET #status = :pending REMOVE #recordingSince",
          ConditionExpression: "#status = :recording",
          ExpressionAttributeNames: { "#status": "status", "#recordingSince": "recordingSince" },
          ExpressionAttributeValues: { ":recording": "recording", ":pending": "pending" },
        }),
    );
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return;
    throw error;
  }
}

// How long a filing's lock holds when its holder never releases it (a crashed Lambda); a later
// request takes over a lock past this time.
export const SUBMISSION_LOCK_HOLD_MS = 15 * 60 * 1000;

// A released lock holds until this moment, long past, so the next claim takes it.
const RELEASED = "1970-01-01T00:00:00.000Z";

// A lock that holds for good: an accepted filing that no second filing may follow.
export const LOCK_HELD_FOR_GOOD = "9999-12-31T23:59:59.999Z";

/**
 * The request id of the lock one filing for a VAT number and period takes.
 * @param {string} vatNumber
 * @param {string} periodKey
 */
export function vatSubmissionLockId(vatNumber, periodKey) {
  return `lock#${vatNumber}#${periodKey}`;
}

/**
 * The request id of the lock one Company Tax Return for a company (its UTR) and period takes; an
 * amended return takes a lock of its own, so the accepted return it amends does not refuse it.
 * @param {{utr: string, periodStart: string, periodEnd: string, amended?: boolean}} filing
 */
export function ctReturnLockId({ utr, periodStart, periodEnd, amended = false }) {
  return `lock#ct600${amended ? "-amended" : ""}#${utr}#${periodStart}#${periodEnd}`;
}

// The time an item may be deleted: an hour after its lock stops holding, never for a lock held for good.
function ttlFor(lockedUntil) {
  if (lockedUntil === LOCK_HELD_FOR_GOOD) return null;
  return calculateTtl(new Date(lockedUntil), { hours: 1 });
}

/**
 * Take the one right to send a filing: a conditional write of the lock item, which a second request
 * for the same user and lock id loses until the holder releases it or its hold runs out. An
 * UpdateItem, which creates the item when it is missing, so the functions need no more than the
 * GetItem and UpdateItem they hold on the table.
 * @param {string} userId - The user ID
 * @param {string} lockId - e.g. vatSubmissionLockId(vrn, periodKey)
 * @param {string} ownerRequestId - the request that holds the lock
 * @param {string} tableName
 * @param {{now?: Date}} [options]
 * @returns {Promise<{claimed: true}|{claimed: false, heldBy: string|null}>}
 */
export async function claimSubmissionLock(userId, lockId, ownerRequestId, tableName, { now = new Date() } = {}) {
  const hashedSub = hashSub(userId);
  const lockedUntil = new Date(now.getTime() + SUBMISSION_LOCK_HOLD_MS).toISOString();
  const { ttl, ttl_datestamp: ttlDatestamp } = ttlFor(lockedUntil);
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub, requestId: lockId },
          UpdateExpression:
            "SET #status = :locked, #ownerRequestId = :owner, #lockedUntil = :until, #createdAt = :now, #saltVersion = :saltVersion, #ttl = :ttl, #ttl_datestamp = :ttlDatestamp",
          ConditionExpression: "attribute_not_exists(#requestId) OR #lockedUntil < :now",
          ExpressionAttributeNames: {
            "#status": "status",
            "#ownerRequestId": "ownerRequestId",
            "#lockedUntil": "lockedUntil",
            "#createdAt": "createdAt",
            "#saltVersion": "saltVersion",
            "#ttl": "ttl",
            "#ttl_datestamp": "ttl_datestamp",
            "#requestId": "requestId",
          },
          ExpressionAttributeValues: {
            ":locked": "locked",
            ":owner": ownerRequestId,
            ":until": lockedUntil,
            ":now": now.toISOString(),
            ":saltVersion": getSaltVersion(),
            ":ttl": ttl,
            ":ttlDatestamp": ttlDatestamp,
          },
        }),
    );
    return { claimed: true };
  } catch (error) {
    if (error.name !== "ConditionalCheckFailedException") throw error;
    const held = await executeDynamoDbCommand(
      (module) => new module.GetCommand({ TableName: tableName, Key: { hashedSub, requestId: lockId }, ConsistentRead: true }),
    );
    // The lock id is left out: it names the company's UTR or VAT number.
    logger.warn({ message: "Submission lock held by another request", heldBy: held?.Item?.ownerRequestId });
    return { claimed: false, heldBy: held?.Item?.ownerRequestId ?? null };
  }
}

/**
 * Take a filing's lock from a holder that can no longer answer, if that holder still holds it: the
 * new request holds it for a full hold from now.
 * @param {string} userId - The user ID
 * @param {string} lockId
 * @param {string} fromOwnerRequestId - the holder named by the failed claim
 * @param {string} toOwnerRequestId - the request that takes the lock
 * @param {string} tableName
 * @param {{now?: Date}} [options]
 * @returns {Promise<boolean>} whether the lock is now this request's
 */
export async function takeOverSubmissionLock(userId, lockId, fromOwnerRequestId, toOwnerRequestId, tableName, { now = new Date() } = {}) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId: lockId },
          UpdateExpression: "SET #ownerRequestId = :owner, #lockedUntil = :until, #createdAt = :now",
          ConditionExpression: "#ownerRequestId = :from",
          ExpressionAttributeNames: { "#ownerRequestId": "ownerRequestId", "#lockedUntil": "lockedUntil", "#createdAt": "createdAt" },
          ExpressionAttributeValues: {
            ":owner": toOwnerRequestId,
            ":from": fromOwnerRequestId,
            ":until": new Date(now.getTime() + SUBMISSION_LOCK_HOLD_MS).toISOString(),
            ":now": now.toISOString(),
          },
        }),
    );
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}

/**
 * Give a filing's lock back once its answer is final, if this request still holds it: its hold
 * ends at once, so the next claim takes it. The item then goes within the hour, because its key can hold
 * a company's UTR or VAT number; a claim in that time gives it a new time to live.
 * @param {string} userId - The user ID
 * @param {string} lockId
 * @param {string} ownerRequestId
 * @param {string} tableName
 */
export async function releaseSubmissionLock(userId, lockId, ownerRequestId, tableName) {
  const { ttl, ttl_datestamp: ttlDatestamp } = calculateTtl(new Date(), { hours: 1 });
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId: lockId },
          UpdateExpression: "SET #lockedUntil = :released, #ttl = :ttl, #ttl_datestamp = :ttlDatestamp",
          ConditionExpression: "#ownerRequestId = :owner",
          ExpressionAttributeNames: {
            "#lockedUntil": "lockedUntil",
            "#ownerRequestId": "ownerRequestId",
            "#ttl": "ttl",
            "#ttl_datestamp": "ttl_datestamp",
          },
          ExpressionAttributeValues: { ":released": RELEASED, ":owner": ownerRequestId, ":ttl": ttl, ":ttlDatestamp": ttlDatestamp },
        }),
    );
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return;
    throw error;
  }
}

/**
 * Keep a filing's lock past the claim's hold, if this request still holds it: a return HMRC has
 * acknowledged holds it while its answer is pending, under the reference the later checks know,
 * and an accepted return holds it for good.
 * @param {string} userId - The user ID
 * @param {string} lockId
 * @param {string} ownerRequestId - the request that holds the lock now
 * @param {{holder: string, lockedUntil: string}} hold - who holds it from now, and until when (LOCK_HELD_FOR_GOOD for good)
 * @param {string} tableName
 * @returns {Promise<boolean>} false when another request holds the lock, or there is none
 */
export async function holdSubmissionLock(userId, lockId, ownerRequestId, { holder, lockedUntil }, tableName) {
  const ttl = ttlFor(lockedUntil);
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userId), requestId: lockId },
          UpdateExpression: ttl
            ? "SET #ownerRequestId = :holder, #lockedUntil = :until, #ttl = :ttl, #ttl_datestamp = :ttlDatestamp"
            : "SET #ownerRequestId = :holder, #lockedUntil = :until REMOVE #ttl, #ttl_datestamp",
          ConditionExpression: "#ownerRequestId = :owner",
          ExpressionAttributeNames: {
            "#ownerRequestId": "ownerRequestId",
            "#lockedUntil": "lockedUntil",
            "#ttl": "ttl",
            "#ttl_datestamp": "ttl_datestamp",
          },
          ExpressionAttributeValues: {
            ":holder": holder,
            ":until": lockedUntil,
            ":owner": ownerRequestId,
            ...(ttl ? { ":ttl": ttl.ttl, ":ttlDatestamp": ttl.ttl_datestamp } : {}),
          },
        }),
    );
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}
