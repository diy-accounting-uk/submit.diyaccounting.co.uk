// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/companiesHouseSubmissionInProgress.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { _setTestSalt, _clearSalt } from "@app/services/subHasher.js";
import { submissionLockTable } from "@app/test-helpers/submissionLockTable.js";

const mockSend = vi.fn();
vi.mock("@aws-sdk/lib-dynamodb", () => {
  class Command {
    constructor(input) {
      this.input = input;
    }
  }
  class GetCommand extends Command {}
  class UpdateCommand extends Command {}
  return { DynamoDBDocumentClient: { from: () => ({ send: mockSend }) }, GetCommand, UpdateCommand };
});
vi.mock("@aws-sdk/client-dynamodb", () => ({ DynamoDBClient: class {} }));

const mockPutPendingFiling = vi.fn();
vi.mock("@app/data/dynamoDbCompaniesHousePendingFilerRepository.js", () => ({
  putPendingFiling: (...args) => mockPutPendingFiling(...args),
}));

import { releaseSubmissionLock } from "@app/data/dynamoDbAsyncRequestRepository.js";
import {
  companiesHouseFilingLockId,
  refuseWhileFilingInProgress,
  releaseFilingLock,
  recordSubmissionInProgress,
  recordOutcomeUnknown,
} from "@app/services/companiesHouseSubmissionInProgress.js";

describe("the lock of one Companies House filing", () => {
  let table;
  let requests;
  const request = { url: "https://submit.diyaccounting.co.uk/api/v1/companies-house/accounts" };
  const responseHeaders = { "Content-Type": "application/json" };

  beforeEach(() => {
    vi.clearAllMocks();
    _setTestSalt("test-salt-for-unit-tests");
    process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME = "test-ch-async";
    table = submissionLockTable();
    requests = new Map();
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      const lockAnswer = table.answer(cmd, lib);
      if (lockAnswer) return lockAnswer;
      if (cmd instanceof lib.GetCommand) return { Item: requests.get(cmd.input.Key.requestId) };
      return {};
    });
  });

  afterEach(() => _clearSalt());

  const pendingWrite = async (submissionNumber) => {
    const lib = await import("@aws-sdk/lib-dynamodb");
    return mockSend.mock.calls
      .map(([cmd]) => cmd)
      .find((cmd) => cmd instanceof lib.UpdateCommand && cmd.input.Key.requestId === submissionNumber).input.ExpressionAttributeValues[
      ":data"
    ];
  };

  test("is named by kind and company, and by period where the kind has one", () => {
    expect(companiesHouseFilingLockId({ kind: "confirmation-statement", companyNumber: "00000004" })).toBe(
      "lock#ch#confirmation-statement#00000004",
    );
    expect(companiesHouseFilingLockId({ kind: "accounts", companyNumber: "00000004", period: "2025-12-31" })).toBe(
      "lock#ch#accounts#00000004#2025-12-31",
    );
  });

  test("a second claim answers 409 with the submission that holds it", async () => {
    const first = { userSub: "user-1", requestId: "req-1", lockId: "lock#ch#accounts#00000004#2025-12-31" };
    expect(await refuseWhileFilingInProgress(first, { request, responseHeaders })).toBeNull();
    await recordSubmissionInProgress({
      userSub: "user-1",
      submissionNumber: "00001A",
      kind: "accounts",
      underOwnPresenter: true,
      lock: first,
    });

    const second = { userSub: "user-1", requestId: "req-2", lockId: first.lockId };
    const refusal = await refuseWhileFilingInProgress(second, { request, responseHeaders });
    expect(refusal.statusCode).toBe(409);
    expect(JSON.parse(refusal.body)).toMatchObject({ code: "COMPANIES_HOUSE_FILING_IN_PROGRESS", submissionNumber: "00001A" });
    expect(second.claimed).toBeUndefined();
  });

  test("a second claim while the holder has no submission yet answers 409 naming no submission", async () => {
    const first = { userSub: "user-1", requestId: "req-1", lockId: "lock#ch#accounts#00000004#2025-12-31" };
    expect(await refuseWhileFilingInProgress(first, { request, responseHeaders })).toBeNull();

    const second = { userSub: "user-1", requestId: "req-2", lockId: first.lockId };
    const body = JSON.parse((await refuseWhileFilingInProgress(second, { request, responseHeaders })).body);
    expect(body.code).toBe("COMPANIES_HOUSE_FILING_IN_PROGRESS");
    expect(body).not.toHaveProperty("submissionNumber");
  });

  test("the in-progress record hands the lock to the submission, held while Companies House can still answer for it, and names it", async () => {
    const lock = { userSub: "user-1", requestId: "req-1", lockId: "lock#ch#accounts#00000004#2025-12-31" };
    await refuseWhileFilingInProgress(lock, { request, responseHeaders });
    const before = Date.now();
    await recordSubmissionInProgress({ userSub: "user-1", submissionNumber: "00001A", kind: "accounts", underOwnPresenter: true, lock });

    const held = [...table.locks.values()][0];
    expect(held.ownerRequestId).toBe("00001A");
    const heldFor = Date.parse(held.lockedUntil) - before;
    expect(heldFor).toBeGreaterThanOrEqual(90 * 24 * 60 * 60 * 1000);
    expect(heldFor).toBeLessThan(91 * 24 * 60 * 60 * 1000);
    expect(lock.owner).toBe("00001A");
    expect(await pendingWrite("00001A")).toMatchObject({ kind: "accounts", filingLockId: lock.lockId });
  });

  test("a filing whose outcome is unknown goes on naming the lock it holds", async () => {
    const lock = { userSub: "user-1", requestId: "req-1", lockId: "lock#ch#accounts#00000004#2025-12-31" };
    await refuseWhileFilingInProgress(lock, { request, responseHeaders });
    await recordSubmissionInProgress({ userSub: "user-1", submissionNumber: "00001A", kind: "accounts", underOwnPresenter: true, lock });
    mockSend.mockClear();
    await recordOutcomeUnknown({ userSub: "user-1", submissionNumber: "00001A", kind: "accounts", lock });
    expect(await pendingWrite("00001A")).toMatchObject({ outcomeUnknown: true, filingLockId: lock.lockId });
  });

  test("a record made with no lock names none", async () => {
    await recordSubmissionInProgress({ userSub: "user-1", submissionNumber: "00002B", kind: "accounts", underOwnPresenter: true });
    expect(await pendingWrite("00002B")).not.toHaveProperty("filingLockId");
  });

  test("release gives back a claimed lock from its present owner, and does nothing for an unclaimed one", async () => {
    const lock = { userSub: "user-1", requestId: "req-1", lockId: "lock#ch#accounts#00000004#2025-12-31" };
    await releaseFilingLock(lock);
    expect(mockSend).not.toHaveBeenCalled();

    await refuseWhileFilingInProgress(lock, { request, responseHeaders });
    await releaseFilingLock(lock);
    expect([...table.locks.values()][0].lockedUntil).toBe("1970-01-01T00:00:00.000Z");
  });
  describe("a lock held by an earlier filing", () => {
    const LOCK_ID = "lock#ch#accounts#00000004#2025-12-31";

    async function heldBySubmission(status) {
      const first = { userSub: "user-1", requestId: "req-1", lockId: LOCK_ID };
      await refuseWhileFilingInProgress(first, { request, responseHeaders });
      await recordSubmissionInProgress({
        userSub: "user-1",
        submissionNumber: "00001A",
        kind: "accounts",
        underOwnPresenter: true,
        lock: first,
      });
      requests.set("00001A", { status, data: { kind: "accounts", filingLockId: LOCK_ID } });
    }

    test.each(["pending", "failed", "completed"])(
      "refuses a holder recorded %s from the lock alone, reading nothing of its request",
      async (status) => {
        await heldBySubmission(status);
        const lib = await import("@aws-sdk/lib-dynamodb");
        mockSend.mockClear();
        const again = { userSub: "user-1", requestId: "req-2", lockId: LOCK_ID };

        const refusal = await refuseWhileFilingInProgress(again, { request, responseHeaders });

        expect(refusal.statusCode).toBe(409);
        expect(JSON.parse(refusal.body).message).toMatch(/Wait for its result, then try again/);
        expect(again.claimed).toBeUndefined();
        const commands = mockSend.mock.calls.map(([cmd]) => cmd);
        expect(commands.filter((cmd) => cmd instanceof lib.UpdateCommand)).toHaveLength(1);
        expect(commands.map((cmd) => cmd.input.Key.requestId)).toEqual(commands.map(() => LOCK_ID));
      },
    );

    test("goes once the holder's recorded decision has given the lock back", async () => {
      await heldBySubmission("failed");
      await releaseSubmissionLock("user-1", LOCK_ID, "00001A", "test-ch-async");
      const again = { userSub: "user-1", requestId: "req-2", lockId: LOCK_ID };

      expect(await refuseWhileFilingInProgress(again, { request, responseHeaders })).toBeNull();
      expect(again.claimed).toBe(true);
    });
  });
});
