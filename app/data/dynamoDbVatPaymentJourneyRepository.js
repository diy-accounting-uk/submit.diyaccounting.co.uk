// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbVatPaymentJourneyRepository.js
//
// The VAT payment journeys a customer started on HMRC's pages: partition key is the customer's
// hashed sub, sort key is HMRC's clientJourneyId. A journey is read by its key only, so the status
// of a journey answers to the customer who started it and to no one else.

import { getSaltVersion, hashSub, subHashCandidates } from "../services/subHasher.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";
import { calculateTtl, TTL_PRESETS } from "../lib/dateUtils.js";

const TABLE_ENV = "VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME";

/**
 * Store a journey the customer has just started.
 * @param {string} userSub
 * @param {{clientJourneyId: string, vrn: string, amountInPence: number, hmrcAccount: string}} journey
 * @param {Date} [now]
 * @returns {Promise<object>} the stored item
 */
export async function putVatPaymentJourney(userSub, { clientJourneyId, vrn, amountInPence, hmrcAccount }, now = new Date()) {
  const item = {
    hashedSub: hashSub(userSub),
    clientJourneyId,
    vrn,
    amountInPence,
    hmrcAccount,
    saltVersion: getSaltVersion(),
    createdAt: now.toISOString(),
    lastStatus: "InProgress",
    ...calculateTtl(now, TTL_PRESETS.THIRTEEN_MONTHS),
  };
  await executeDynamoDbCommand((module) => new module.PutCommand({ TableName: getResourceName(TABLE_ENV), Item: item }));
  return item;
}

/**
 * The customer's journey with this id, under any salt version of the customer's hash, or null.
 * @param {string} userSub
 * @param {string} clientJourneyId
 * @returns {Promise<object|null>}
 */
export async function getVatPaymentJourney(userSub, clientJourneyId) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const result = await executeDynamoDbCommand(
      (module) => new module.GetCommand({ TableName: getResourceName(TABLE_ENV), Key: { hashedSub, clientJourneyId } }),
    );
    if (result.Item) return result.Item;
  }
  return null;
}

/**
 * Record the last status HMRC gave for a journey the customer holds.
 * @param {{hashedSub: string, clientJourneyId: string}} journey - the stored item, as read
 * @param {string} lastStatus
 * @param {Date} [now]
 */
export async function recordVatPaymentStatus({ hashedSub, clientJourneyId }, lastStatus, now = new Date()) {
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: getResourceName(TABLE_ENV),
        Key: { hashedSub, clientJourneyId },
        UpdateExpression: "SET lastStatus = :lastStatus, lastStatusAt = :lastStatusAt",
        ConditionExpression: "attribute_exists(clientJourneyId)",
        ExpressionAttributeValues: { ":lastStatus": lastStatus, ":lastStatusAt": now.toISOString() },
      }),
  );
}
