// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbSubscriptionRepository.js

import { createLogger } from "../lib/logger.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";

const logger = createLogger({ source: "app/data/dynamoDbSubscriptionRepository.js" });

export async function putSubscription(subscription) {
  logger.info({ message: `putSubscription [table: ${getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME")}]` });

  const tableName = getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME");

  await executeDynamoDbCommand(
    (module) =>
      new module.PutCommand({
        TableName: tableName,
        Item: {
          ...subscription,
          updatedAt: new Date().toISOString(),
        },
      }),
  );

  logger.info({ message: "Subscription stored", pk: subscription.pk });
}

export async function getSubscription(pk) {
  logger.info({ message: `getSubscription [table: ${getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME")}]`, pk });

  const tableName = getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME");

  const result = await executeDynamoDbCommand(
    (module) =>
      new module.GetCommand({
        TableName: tableName,
        Key: { pk },
      }),
  );

  return result.Item || null;
}

/**
 * Updates fields on a subscription row. A test-mode Stripe event fills the actor of a row written
 * before rows carried one with "test-user", and never changes an actor the row already has; a
 * live-mode event proves no class, so it leaves a missing actor missing.
 *
 * @param {string} pk
 * @param {Record<string, unknown>} updates
 * @param {{test?: boolean, whileBundleId?: string}} [mode] - test is true only when the Stripe event has livemode
 *   false; whileBundleId makes the update only while the row still names that bundle
 * @returns {Promise<{updated: boolean}>} not updated: the row names another bundle than whileBundleId
 */
export async function updateSubscription(pk, updates, { test = false, whileBundleId } = {}) {
  logger.info({ message: `updateSubscription [table: ${getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME")}]`, pk });

  const tableName = getResourceName("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME");

  const expressions = [];
  const values = {};
  const names = {};

  for (const [key, value] of Object.entries(updates)) {
    const attrName = `#${key}`;
    const attrValue = `:${key}`;
    expressions.push(`${attrName} = ${attrValue}`);
    names[attrName] = key;
    values[attrValue] = value;
  }

  expressions.push("#updatedAt = :updatedAt");
  names["#updatedAt"] = "updatedAt";
  values[":updatedAt"] = new Date().toISOString();

  if (test === true) {
    expressions.push("#actor = if_not_exists(#actor, :testActor)");
    names["#actor"] = "actor";
    values[":testActor"] = "test-user";
  }

  if (whileBundleId) {
    names["#bundleId"] = "bundleId";
    values[":whileBundleId"] = whileBundleId;
  }

  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { pk },
          UpdateExpression: "SET " + expressions.join(", "),
          ...(whileBundleId ? { ConditionExpression: "#bundleId = :whileBundleId" } : {}),
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        }),
    );
  } catch (error) {
    if (!whileBundleId || error.name !== "ConditionalCheckFailedException") throw error;
    logger.info({ message: "Subscription not updated: it names another bundle now", pk, whileBundleId });
    return { updated: false };
  }

  logger.info({ message: "Subscription updated", pk });
  return { updated: true };
}
