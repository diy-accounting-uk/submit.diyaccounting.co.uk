// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/ctPendingReturnMarker.js
// The key of a pending Company Tax Return's marker, and the read of its unsealed part. The poll route imports this module and
// has no access to the key that seals the filer, so nothing here opens or seals a value.

import { executeDynamoDbCommand } from "../lib/dynamoDbClient.js";

export const CT_PENDING_PARTITION = "hmrc-ct-pending";

export function tableName() {
  const name = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
  if (!name) throw new Error("Missing required environment variable COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME");
  return name;
}

export function markerKey(correlationId) {
  return { hashedSub: CT_PENDING_PARTITION, requestId: correlationId };
}

/**
 * The return whose pending request could not be stored when HMRC acknowledged it.
 * @param {string} correlationId
 * @returns {Promise<{requestId: string, acknowledged: object, sentAt: string}|null>}
 */
export async function getUnrecordedCtReturn(correlationId) {
  const response = await executeDynamoDbCommand(
    (module) => new module.GetCommand({ TableName: tableName(), Key: markerKey(correlationId), ConsistentRead: true }),
  );
  return response.Item?.sent ? { ...response.Item.sent, sentAt: response.Item.sentAt } : null;
}
