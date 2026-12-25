// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/data/dynamoDbAsyncRequestRepository.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { _setTestSalt, _clearSalt } from "../../services/subHasher.js";

const mockSend = vi.fn();
const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock("@app/lib/logger.js", async (importOriginal) => ({ ...(await importOriginal()), createLogger: () => mockLogger }));

vi.mock("@aws-sdk/lib-dynamodb", () => {
  class PutCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class UpdateCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class GetCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    PutCommand,
    UpdateCommand,
    GetCommand,
  };
});

vi.mock("@aws-sdk/client-dynamodb", () => {
  class DynamoDBClient {
    constructor(_config) {}
  }
  return { DynamoDBClient };
});

describe("dynamoDbAsyncRequestRepository", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME = "test-async-requests";
    // Initialize salt for tests that use hashSub
    _setTestSalt("test-salt-for-unit-tests");
  });

  afterEach(() => {
    process.env = originalEnv;
    _clearSalt();
  });

  test("putAsyncRequest uses UpdateCommand and preserves createdAt via if_not_exists", async () => {
    const { putAsyncRequest } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    const userId = "user-123";
    const requestId = "req-456";
    const status = "processing";
    const data = { foo: "bar" };

    mockSend.mockResolvedValue({});

    await putAsyncRequest(userId, requestId, status, data);

    expect(mockSend).toHaveBeenCalledTimes(1);
    const command = mockSend.mock.calls[0][0];
    const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
    expect(command).toBeInstanceOf(UpdateCommand);

    const input = command.input;
    expect(input.TableName).toBe("test-async-requests");
    expect(input.Key).toEqual({
      hashedSub: expect.any(String),
      requestId: requestId,
    });

    expect(input.UpdateExpression).toContain("SET");
    expect(input.UpdateExpression).toContain("#createdAt = if_not_exists(#createdAt, :createdAt)");
    expect(input.UpdateExpression).toContain("#status = :status");
    expect(input.UpdateExpression).toContain("#updatedAt = :updatedAt");
    expect(input.UpdateExpression).toContain("#data = :data");

    expect(input.ExpressionAttributeNames["#createdAt"]).toBe("createdAt");
    expect(input.ExpressionAttributeNames["#status"]).toBe("status");
    expect(input.ExpressionAttributeValues[":status"]).toBe(status);
    expect(input.ExpressionAttributeValues[":data"]).toEqual(data);
    expect(input.ExpressionAttributeValues[":createdAt"]).toEqual(expect.any(String));
  });

  test("putAsyncRequest removes data attribute when data is null", async () => {
    const { putAsyncRequest } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    const userId = "user-123";
    const requestId = "req-456";
    const status = "pending";
    const data = null;

    mockSend.mockResolvedValue({});

    await putAsyncRequest(userId, requestId, status, data);

    const command = mockSend.mock.calls[0][0];
    const input = command.input;

    expect(input.UpdateExpression).toContain("REMOVE #data");
    expect(input.ExpressionAttributeNames["#data"]).toBe("data");
    expect(input.ExpressionAttributeValues[":data"]).toBeUndefined();
  });

  test("putAsyncRequest logs the item's key as asyncRequestId and leaves requestId to the request context", async () => {
    const { putAsyncRequest } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    mockSend.mockResolvedValue({});

    await putAsyncRequest("user-123", "46DCD4CC7E194088B99857931C185829", "pending", { kind: "company-tax-return" });

    const logged = mockLogger.info.mock.calls.map(([fields]) => fields);
    expect(logged.length).toBeGreaterThan(0);
    for (const fields of logged) {
      expect(fields.asyncRequestId).toBe("46DCD4CC7E194088B99857931C185829");
      expect(fields).not.toHaveProperty("requestId");
    }
  });

  test("putAsyncRequest counts the retention from retention.from when it is given, and from now otherwise", async () => {
    const { putAsyncRequest } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    mockSend.mockResolvedValue({});
    const sentAt = "2026-01-01T00:00:00.000Z";

    await putAsyncRequest("user-123", "req-1", "pending", { a: 1 }, "t", { days: 30, from: sentAt });
    const fromSent = mockSend.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(fromSent[":ttl"]).toBe(Math.floor(Date.parse(sentAt) / 1000) + 30 * 86400);
    expect(fromSent[":ttl_datestamp"]).toBe("2026-01-31T00:00:00.000Z");

    const before = Math.floor(Date.now() / 1000);
    await putAsyncRequest("user-123", "req-1", "completed", { a: 1 }, "t");
    const fromNow = mockSend.mock.calls[1][0].input.ExpressionAttributeValues[":ttl"];
    expect(fromNow).toBeGreaterThanOrEqual(before + 3600);
    expect(fromNow).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 3600);
  });

  test("recordStatusCheck sets data.lastCheckedAt in place on a request that is still pending", async () => {
    const { recordStatusCheck } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    const { hashSub } = await import("../../services/subHasher.js");
    mockSend.mockResolvedValue({});

    await recordStatusCheck("user-123", "00001A", new Date("2026-11-26T09:20:00.000Z"), "test-async-requests");

    const [[command]] = mockSend.mock.calls;
    expect(command.input.Key).toEqual({ hashedSub: hashSub("user-123"), requestId: "00001A" });
    expect(command.input.UpdateExpression).toBe("SET #data.#lastCheckedAt = :checkedAt");
    expect(command.input.ConditionExpression).toBe("#status = :pending");
    expect(command.input.ExpressionAttributeValues).toEqual({ ":checkedAt": "2026-11-26T09:20:00.000Z", ":pending": "pending" });
  });

  test("recordStatusCheck leaves a request that is no longer pending, and throws any other failure", async () => {
    const { recordStatusCheck } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    mockSend.mockRejectedValueOnce(Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" }));
    await expect(recordStatusCheck("user-123", "00001A", new Date(), "test-async-requests")).resolves.toBeUndefined();

    mockSend.mockRejectedValueOnce(Object.assign(new Error("throttled"), { name: "ProvisionedThroughputExceededException" }));
    await expect(recordStatusCheck("user-123", "00001A", new Date(), "test-async-requests")).rejects.toThrow("throttled");
  });

  test("claimRecording turns a pending request to recording, or takes over a stale claim, with one conditional write", async () => {
    const { claimRecording } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    const { hashSub } = await import("../../services/subHasher.js");
    mockSend.mockResolvedValue({});

    await expect(claimRecording("user-123", "CORR1", "test-async-requests", { now: new Date("2026-11-26T10:00:00.000Z") })).resolves.toBe(
      true,
    );

    const command = mockSend.mock.calls.at(-1)[0];
    expect(command.input.Key).toEqual({ hashedSub: hashSub("user-123"), requestId: "CORR1" });
    expect(command.input.ConditionExpression).toBe("#status = :pending OR (#status = :recording AND #recordingSince < :staleBefore)");
    expect(command.input.ExpressionAttributeValues).toMatchObject({
      ":recording": "recording",
      ":pending": "pending",
      ":now": "2026-11-26T10:00:00.000Z",
      ":staleBefore": "2026-11-26T09:40:00.000Z",
    });
  });

  test("claimRecording answers false when another poll holds the claim or the request is settled, and throws any other failure", async () => {
    const { claimRecording } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    mockSend.mockRejectedValueOnce(Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" }));
    await expect(claimRecording("user-123", "CORR1", "test-async-requests")).resolves.toBe(false);

    mockSend.mockRejectedValueOnce(Object.assign(new Error("throttled"), { name: "ProvisionedThroughputExceededException" }));
    await expect(claimRecording("user-123", "CORR1", "test-async-requests")).rejects.toThrow("throttled");
  });

  test("releaseRecording puts a recording request back to pending, and leaves a settled one", async () => {
    const { releaseRecording } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
    mockSend.mockResolvedValueOnce({});
    await releaseRecording("user-123", "CORR1", "test-async-requests");
    const command = mockSend.mock.calls.at(-1)[0];
    expect(command.input.UpdateExpression).toBe("SET #status = :pending REMOVE #recordingSince");
    expect(command.input.ConditionExpression).toBe("#status = :recording");

    mockSend.mockRejectedValueOnce(Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" }));
    await expect(releaseRecording("user-123", "CORR1", "test-async-requests")).resolves.toBeUndefined();
  });

  describe("the lock one filing takes", () => {
    const conditionFailed = () => Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });

    test("names the lock by VAT number and period", async () => {
      const { vatSubmissionLockId } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      expect(vatSubmissionLockId("193054661", "18A2")).toBe("lock#193054661#18A2");
    });

    test("claims with a conditional update that only a missing or expired lock passes", async () => {
      const { claimSubmissionLock, SUBMISSION_LOCK_HOLD_MS } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockResolvedValueOnce({});
      const now = new Date("2026-12-03T17:33:00.000Z");

      await expect(claimSubmissionLock("user-123", "lock#193054661#18A2", "req-1", "test-async-requests", { now })).resolves.toEqual({
        claimed: true,
      });

      const command = mockSend.mock.calls[0][0];
      const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
      expect(command).toBeInstanceOf(UpdateCommand);
      const { input } = command;
      expect(input.TableName).toBe("test-async-requests");
      expect(input.Key).toEqual({ hashedSub: expect.any(String), requestId: "lock#193054661#18A2" });
      expect(input.ExpressionAttributeValues).toMatchObject({
        ":owner": "req-1",
        ":until": new Date(now.getTime() + SUBMISSION_LOCK_HOLD_MS).toISOString(),
        ":now": "2026-12-03T17:33:00.000Z",
      });
      expect(input.ConditionExpression).toBe("attribute_not_exists(#requestId) OR #lockedUntil < :now");
    });

    test("a second claim loses, and answers the request that holds the lock", async () => {
      const { claimSubmissionLock } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockRejectedValueOnce(conditionFailed()).mockResolvedValueOnce({ Item: { ownerRequestId: "req-1" } });

      await expect(claimSubmissionLock("user-123", "lock#193054661#18A2", "req-2", "test-async-requests")).resolves.toEqual({
        claimed: false,
        heldBy: "req-1",
      });
      expect(mockSend.mock.calls[1][0].input).toMatchObject({ Key: { requestId: "lock#193054661#18A2" }, ConsistentRead: true });
    });

    test("any other failure of the claim throws", async () => {
      const { claimSubmissionLock } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockRejectedValueOnce(Object.assign(new Error("throttled"), { name: "ProvisionedThroughputExceededException" }));
      await expect(claimSubmissionLock("user-123", "lock#1#2", "req-1", "test-async-requests")).rejects.toThrow("throttled");
    });

    test("release ends the hold at once, only for the request that holds the lock", async () => {
      const { releaseSubmissionLock } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockResolvedValueOnce({});
      await releaseSubmissionLock("user-123", "lock#193054661#18A2", "req-1", "test-async-requests");
      const { input } = mockSend.mock.calls[0][0];
      expect(input.Key).toEqual({ hashedSub: expect.any(String), requestId: "lock#193054661#18A2" });
      expect(input.UpdateExpression).toBe("SET #lockedUntil = :released, #ttl = :ttl, #ttl_datestamp = :ttlDatestamp");
      expect(input.ConditionExpression).toBe("#ownerRequestId = :owner");
      expect(input.ExpressionAttributeValues).toMatchObject({ ":released": "1970-01-01T00:00:00.000Z", ":owner": "req-1" });
      const secondsToLive = input.ExpressionAttributeValues[":ttl"] - Date.now() / 1000;
      expect(secondsToLive).toBeGreaterThan(3500);
      expect(secondsToLive).toBeLessThanOrEqual(3600);

      mockSend.mockRejectedValueOnce(conditionFailed());
      await expect(releaseSubmissionLock("user-123", "lock#193054661#18A2", "req-1", "test-async-requests")).resolves.toBeUndefined();
    });

    test("a take-over moves the lock to the new request only while the named holder still holds it", async () => {
      const { takeOverSubmissionLock, SUBMISSION_LOCK_HOLD_MS } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      const now = new Date("2026-12-03T17:40:00.000Z");
      mockSend.mockResolvedValueOnce({});

      await expect(
        takeOverSubmissionLock("user-123", "lock#193054661#18A2", "req-1", "req-2", "test-async-requests", { now }),
      ).resolves.toBe(true);
      const { input } = mockSend.mock.calls[0][0];
      expect(input.Key).toEqual({ hashedSub: expect.any(String), requestId: "lock#193054661#18A2" });
      expect(input.ConditionExpression).toBe("#ownerRequestId = :from");
      expect(input.ExpressionAttributeValues).toMatchObject({
        ":owner": "req-2",
        ":from": "req-1",
        ":until": new Date(now.getTime() + SUBMISSION_LOCK_HOLD_MS).toISOString(),
      });

      mockSend.mockRejectedValueOnce(conditionFailed());
      await expect(takeOverSubmissionLock("user-123", "lock#193054661#18A2", "req-1", "req-3", "test-async-requests")).resolves.toBe(false);
    });

    test("names a Company Tax Return's lock by UTR and period, an amendment's apart", async () => {
      const { ctReturnLockId } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      expect(ctReturnLockId({ utr: "8596148860", periodStart: "2025-04-01", periodEnd: "2026-03-31" })).toBe(
        "lock#ct600#8596148860#2025-04-01#2026-03-31",
      );
      expect(ctReturnLockId({ utr: "8596148860", periodStart: "2025-04-01", periodEnd: "2026-03-31", amended: true })).toBe(
        "lock#ct600-amended#8596148860#2025-04-01#2026-03-31",
      );
    });

    test("a hold passes the lock to a new holder until a time, only from the request that holds it", async () => {
      const { holdSubmissionLock } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockResolvedValueOnce({});
      await expect(
        holdSubmissionLock("user-123", "lock#ct600#1#2#3", "req-1", { holder: "CORR1", lockedUntil: "2027-01-01T00:00:00.000Z" }, "t"),
      ).resolves.toBe(true);
      const { input } = mockSend.mock.calls[0][0];
      expect(input.ConditionExpression).toBe("#ownerRequestId = :owner");
      expect(input.ExpressionAttributeValues).toMatchObject({
        ":holder": "CORR1",
        ":until": "2027-01-01T00:00:00.000Z",
        ":owner": "req-1",
      });
      expect(input.UpdateExpression).toContain("#ttl = :ttl");

      mockSend.mockRejectedValueOnce(conditionFailed());
      await expect(
        holdSubmissionLock("user-123", "lock#ct600#1#2#3", "req-9", { holder: "CORR1", lockedUntil: "2027-01-01T00:00:00.000Z" }, "t"),
      ).resolves.toBe(false);
    });

    test("a lock held for good carries no time to live, so DynamoDB never deletes it", async () => {
      const { holdSubmissionLock, LOCK_HELD_FOR_GOOD } = await import("../../../app/data/dynamoDbAsyncRequestRepository.js");
      mockSend.mockResolvedValueOnce({});
      await holdSubmissionLock("user-123", "lock#ct600#1#2#3", "CORR1", { holder: "CORR1", lockedUntil: LOCK_HELD_FOR_GOOD }, "t");
      const { input } = mockSend.mock.calls[0][0];
      expect(input.UpdateExpression).toContain("REMOVE #ttl, #ttl_datestamp");
      expect(input.ExpressionAttributeValues).not.toHaveProperty(":ttl");
    });
  });
});
