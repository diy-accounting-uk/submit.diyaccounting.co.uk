// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbActivityChargeRepository.js

import { createLogger } from "../lib/logger.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";

const logger = createLogger({ source: "app/data/dynamoDbActivityChargeRepository.js" });

// One item per (user, activity, subject): hashedSub is the partition key, chargeKey the sort
// key, so a user's charges sit under their own hashedSub without sharing a table with bundles
// or subscriptions, which carry a different item shape.
export function buildChargeKey(activityId, subjectKey) {
  return `charge#${activityId}#${subjectKey}`;
}

// Idempotent: Stripe retries a webhook delivery, and a second checkout.session.completed for
// the same activity/subject must not overwrite the first paid charge (or a later "used" one).
// A refunded charge is replaced, so a customer who pays again after a refund has the new
// payment recorded. Returns false, not an error, when a charge that is not refunded is there.
export async function putActivityChargeIfAbsent(hashedSub, chargeKey, charge) {
  return putChargeItem(hashedSub, chargeKey, charge, {
    write: "putActivityChargeIfAbsent",
    what: "Activity charge",
    condition: {
      ConditionExpression: "attribute_not_exists(hashedSub) OR #status = :refunded",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":refunded": "refunded" },
    },
  });
}

// The write's name and what it records go in its log lines, so a hold is never logged as a charge.
async function putChargeItem(hashedSub, chargeKey, charge, { write, what, condition }) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
  logger.info({ message: `${write} [table: ${tableName}]`, hashedSub, chargeKey });

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.PutCommand({
          TableName: tableName,
          Item: {
            ...charge,
            hashedSub,
            chargeKey,
            createdAt: new Date().toISOString(),
          },
          ...condition,
        }),
    );
    logger.info({ message: `${what} recorded`, hashedSub, chargeKey });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      logger.info({ message: `${what} already recorded`, hashedSub, chargeKey });
      return false;
    }
    logger.error({ message: `Error recording ${what.toLowerCase()}`, error: error.message, hashedSub, chargeKey });
    throw error;
  }
}

export async function deleteActivityCharge(hashedSub, chargeKey) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
  logger.info({ message: `deleteActivityCharge [table: ${tableName}]`, hashedSub, chargeKey });

  await executeDynamoDbCommand(
    (module) =>
      new module.DeleteCommand({
        TableName: tableName,
        Key: { hashedSub, chargeKey },
      }),
  );
}

export async function getActivityCharge(hashedSub, chargeKey) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

  const result = await executeDynamoDbCommand(
    (module) =>
      new module.GetCommand({
        TableName: tableName,
        Key: { hashedSub, chargeKey },
      }),
  );

  return result.Item || null;
}

// Conditional: a charge that is paid or used moves to "refunded" once, with Stripe's refund id, so
// a second poll of the same rejection does not record a second refund.
export async function markActivityChargeRefunded(hashedSub, chargeKey, refundId) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub, chargeKey },
          UpdateExpression: "SET #status = :refunded, refundedAt = :refundedAt, stripeRefundId = :refundId",
          ConditionExpression: "#status IN (:paid, :used)",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":refunded": "refunded",
            ":paid": "paid",
            ":used": "used",
            ":refundedAt": new Date().toISOString(),
            ":refundId": refundId,
          },
        }),
    );
    logger.info({ message: "Activity charge marked refunded", hashedSub, chargeKey });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      logger.info({ message: "Activity charge not paid or used, not marked refunded", hashedSub, chargeKey });
      return false;
    }
    logger.error({ message: "Error marking activity charge refunded", error: error.message, hashedSub, chargeKey });
    throw error;
  }
}

// Conditional: only a charge in "paid" state moves to "used", so a second attempt at the same
// filing (or a retry racing the first) cannot spend an already-used charge a second time.
export async function markActivityChargeUsed(hashedSub, chargeKey) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub, chargeKey },
          UpdateExpression: "SET #status = :used, usedAt = :usedAt",
          ConditionExpression: "#status = :paid",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":used": "used",
            ":paid": "paid",
            ":usedAt": new Date().toISOString(),
          },
        }),
    );
    logger.info({ message: "Activity charge marked used", hashedSub, chargeKey });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      logger.info({ message: "Activity charge not in paid state, not marked used", hashedSub, chargeKey });
      return false;
    }
    logger.error({ message: "Error marking activity charge used", error: error.message, hashedSub, chargeKey });
    throw error;
  }
}

// Conditional: Companies House's acceptance is recorded on the fee charge once, so a repeated poll
// of the same accepted filing leaves the first record. The charge must already exist.
export async function markActivityChargeAccepted(hashedSub, chargeKey, { submissionNumber, acceptedAt }) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub, chargeKey },
          UpdateExpression: "SET acceptedAt = :acceptedAt, submissionNumber = :submissionNumber",
          ConditionExpression: "attribute_exists(chargeKey) AND attribute_not_exists(acceptedAt)",
          ExpressionAttributeValues: { ":acceptedAt": acceptedAt, ":submissionNumber": submissionNumber },
        }),
    );
    logger.info({ message: "Activity charge marked accepted", hashedSub, chargeKey });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      logger.info({ message: "Activity charge absent or already accepted, not marked accepted", hashedSub, chargeKey });
      return false;
    }
    logger.error({ message: "Error marking activity charge accepted", error: error.message, hashedSub, chargeKey });
    throw error;
  }
}

// Conditional: a charge that is paid or used moves to "disputed" once, with the dispute's id. A
// disputed charge cannot be spent, and is not refunded, because Stripe refuses a refund of a
// disputed charge.
export async function markActivityChargeDisputed(hashedSub, chargeKey, disputeId) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub, chargeKey },
          UpdateExpression: "SET #status = :disputed, disputedAt = :disputedAt, stripeDisputeId = :disputeId",
          ConditionExpression: "#status IN (:paid, :used)",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":disputed": "disputed",
            ":paid": "paid",
            ":used": "used",
            ":disputedAt": new Date().toISOString(),
            ":disputeId": disputeId,
          },
        }),
    );
    logger.info({ message: "Activity charge marked disputed", hashedSub, chargeKey });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") {
      logger.info({ message: "Activity charge not paid or used, not marked disputed", hashedSub, chargeKey });
      return false;
    }
    logger.error({ message: "Error marking activity charge disputed", error: error.message, hashedSub, chargeKey });
    throw error;
  }
}

// A hold on an account sits in the account's own partition, keyed by the id of what caused it (a
// dispute, an early fraud warning or a charge), so it moves with the account's other charges.
export function buildHoldKey(holdId) {
  return `hold#${holdId}`;
}

// Idempotent: a retried webhook delivery of the same dispute or warning keeps the first hold.
// Returns false, not an error, when the hold already exists.
export async function putAccountHoldIfAbsent(hashedSub, holdId, hold) {
  return putChargeItem(
    hashedSub,
    buildHoldKey(holdId),
    { ...hold, holdId },
    { write: "putAccountHoldIfAbsent", what: "Account hold", condition: { ConditionExpression: "attribute_not_exists(hashedSub)" } },
  );
}

// Returns whether a hold was there to delete, so a clear of a hold never written publishes nothing.
export async function deleteAccountHold(hashedSub, holdId) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
  const result = await executeDynamoDbCommand(
    (module) =>
      new module.DeleteCommand({
        TableName: tableName,
        Key: { hashedSub, chargeKey: buildHoldKey(holdId) },
        ReturnValues: "ALL_OLD",
      }),
  );
  return Boolean(result?.Attributes);
}

// The account's holds, read by a Query on its own partition, never a Scan.
export async function queryAccountHolds(hashedSub) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
  const holds = [];
  let exclusiveStartKey;
  do {
    const result = await executeDynamoDbCommand(
      (module) =>
        new module.QueryCommand({
          TableName: tableName,
          KeyConditionExpression: "hashedSub = :hashedSub AND begins_with(chargeKey, :prefix)",
          ExpressionAttributeValues: { ":hashedSub": hashedSub, ":prefix": "hold#" },
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
    );
    holds.push(...(result.Items ?? []));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return holds;
}

// The account's charges created since a time, read by a Query on its own partition, never a Scan.
export async function queryChargesCreatedSince(hashedSub, sinceIso) {
  const tableName = getResourceName("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
  const charges = [];
  let exclusiveStartKey;
  do {
    const result = await executeDynamoDbCommand(
      (module) =>
        new module.QueryCommand({
          TableName: tableName,
          KeyConditionExpression: "hashedSub = :hashedSub AND begins_with(chargeKey, :prefix)",
          FilterExpression: "createdAt >= :since",
          ExpressionAttributeValues: { ":hashedSub": hashedSub, ":prefix": "charge#", ":since": sinceIso },
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
    );
    charges.push(...(result.Items ?? []));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return charges;
}
