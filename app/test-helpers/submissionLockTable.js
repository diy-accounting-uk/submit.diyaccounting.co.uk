// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-helpers/submissionLockTable.js
// The lock items of an async requests table as DynamoDB keeps them, conditional writes included,
// for a unit test's mocked DynamoDB send: claimSubmissionLock, holdSubmissionLock and
// releaseSubmissionLock behave against it as against the table.

function conditionFailed() {
  return Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });
}

/**
 * @returns {{locks: Map<string, object>, answer: (cmd: object, lib: object) => Promise<object>|undefined}}
 *   answer returns the command's result when it is a lock write or read, and undefined otherwise
 */
export function submissionLockTable() {
  const locks = new Map();
  function answer(cmd, lib) {
    const key = cmd.input?.Key;
    if (!key?.requestId?.startsWith("lock#")) return undefined;
    const id = `${key.hashedSub}|${key.requestId}`;
    const held = locks.get(id);
    const values = cmd.input.ExpressionAttributeValues ?? {};
    if (cmd instanceof lib.GetCommand) return Promise.resolve({ Item: held });
    if (values[":until"] && values[":now"]) {
      if (held && held.lockedUntil >= values[":now"]) return Promise.reject(conditionFailed());
      locks.set(id, { requestId: key.requestId, ownerRequestId: values[":owner"], lockedUntil: values[":until"] });
      return Promise.resolve({});
    }
    if (!held || held.ownerRequestId !== values[":owner"]) return Promise.reject(conditionFailed());
    locks.set(id, {
      ...held,
      ownerRequestId: values[":holder"] ?? held.ownerRequestId,
      lockedUntil: values[":until"] ?? values[":released"],
    });
    return Promise.resolve({});
  }
  return { locks, answer };
}
