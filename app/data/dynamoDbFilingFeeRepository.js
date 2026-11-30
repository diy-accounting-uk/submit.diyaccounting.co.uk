// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbFilingFeeRepository.js
//
// The filing fees table holds no account hash. Two item shapes share it, keyed pk + sk:
// - the environment's day totals of fees paid by unseasoned subscribers: pk "unseasoned",
//   sk the UTC date (YYYY-MM-DD), pence added atomically;
// - the card index: pk "card#<fingerprint>", sk a Stripe subscription id whose account paid
//   with that card, in live mode only.

import { createLogger } from "../lib/logger.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";

const logger = createLogger({ source: "app/data/dynamoDbFilingFeeRepository.js" });

const UNSEASONED_PK = "unseasoned";

function tableName() {
  return getResourceName("FILING_FEES_DYNAMODB_TABLE_NAME");
}

async function queryAll(input) {
  const items = [];
  let exclusiveStartKey;
  do {
    const result = await executeDynamoDbCommand(
      (module) =>
        new module.QueryCommand({
          TableName: tableName(),
          ...input,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
    );
    items.push(...(result.Items ?? []));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
}

/** Adds a fee paid by an unseasoned subscriber to the environment's total for its UTC day. */
export async function addUnseasonedDayTotal(day, pence) {
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName(),
        Key: { pk: UNSEASONED_PK, sk: day },
        UpdateExpression: "ADD pence :pence",
        ExpressionAttributeValues: { ":pence": pence },
      }),
  );
  logger.info({ message: "Unseasoned filing fee day total added to", day, pence });
}

/** The environment's unseasoned day totals from a UTC day on, each { day, pence }, oldest first. */
export async function queryUnseasonedDayTotalsSince(fromDay) {
  const items = await queryAll({
    KeyConditionExpression: "pk = :pk AND sk >= :from",
    ExpressionAttributeValues: { ":pk": UNSEASONED_PK, ":from": fromDay },
  });
  return items.map((item) => ({ day: item.sk, pence: Number(item.pence ?? 0) }));
}

/** Records that a subscription's account paid with a card. Idempotent: a second put rewrites the same item. */
export async function putCardIndexEntry(fingerprint, subscriptionId) {
  await executeDynamoDbCommand(
    (module) =>
      new module.PutCommand({
        TableName: tableName(),
        Item: { pk: `card#${fingerprint}`, sk: subscriptionId, indexedAt: new Date().toISOString() },
      }),
  );
  logger.info({ message: "Card index entry recorded", subscriptionId });
}

/** The subscription ids whose accounts paid with a card. */
export async function querySubscriptionIdsForCard(fingerprint) {
  const items = await queryAll({
    KeyConditionExpression: "pk = :pk",
    ExpressionAttributeValues: { ":pk": `card#${fingerprint}` },
  });
  return items.map((item) => item.sk);
}
