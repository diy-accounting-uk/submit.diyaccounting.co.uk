// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbFilingEmailRepository.js
// The marks on a filing's async request that say which emails about it were asked for. Each mark is
// taken by a conditional update, so of two runs that find the same state only one asks for the email.
// The marks are attributes of the item itself, beside its data, so a write of the request keeps them.

import { executeDynamoDbCommand } from "../lib/dynamoDbClient.js";
import { hashSub } from "../services/subHasher.js";

export const FILING_EMAIL_MARKS = {
  "filing-waiting": "waitingEmailAt",
  "filing-refused": "refusedEmailAt",
  "filing-no-answer": "noAnswerEmailAt",
};

/**
 * Take the one right to ask for an email about a filing.
 * @param {string} userSub
 * @param {string} requestId - the filing's async request
 * @param {string} kind - a key of FILING_EMAIL_MARKS
 * @param {string} tableName
 * @param {{now?: Date, whilePending?: boolean}} [options] - whilePending takes the mark only from a filing that still
 *   waits, checked in the same write, so a filing that settled after it was read gets no email that says it waits
 * @returns {Promise<boolean>} false when the mark is taken, the request is gone, or it no longer waits
 */
export async function claimFilingEmail(userSub, requestId, kind, tableName, { now = new Date(), whilePending = false } = {}) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: { hashedSub: hashSub(userSub), requestId },
          UpdateExpression: "SET #mark = :now",
          ConditionExpression: `attribute_exists(requestId) AND attribute_not_exists(#mark)${whilePending ? " AND #status = :pending" : ""}`,
          ExpressionAttributeNames: { "#mark": FILING_EMAIL_MARKS[kind], ...(whilePending ? { "#status": "status" } : {}) },
          ExpressionAttributeValues: { ":now": now.toISOString(), ...(whilePending ? { ":pending": "pending" } : {}) },
        }),
    );
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}

/**
 * Give a mark back when the email could not be asked for, so the next run asks for it.
 * @param {string} userSub
 * @param {string} requestId
 * @param {string} kind - a key of FILING_EMAIL_MARKS
 * @param {string} tableName
 */
export async function releaseFilingEmail(userSub, requestId, kind, tableName) {
  await executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName,
        Key: { hashedSub: hashSub(userSub), requestId },
        UpdateExpression: "REMOVE #mark",
        ConditionExpression: "attribute_exists(requestId)",
        ExpressionAttributeNames: { "#mark": FILING_EMAIL_MARKS[kind] },
      }),
  );
}
