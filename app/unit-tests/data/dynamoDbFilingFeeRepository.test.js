// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/data/dynamoDbFilingFeeRepository.test.js

import { describe, test, beforeEach, expect, vi } from "vitest";

const mockSend = vi.fn();
vi.mock("@aws-sdk/lib-dynamodb", () => {
  class Command {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    PutCommand: class extends Command {},
    UpdateCommand: class extends Command {},
    QueryCommand: class extends Command {},
  };
});
vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class {
    constructor() {}
  },
}));

const { addUnseasonedDayTotal, queryUnseasonedDayTotalsSince, putCardIndexEntry, querySubscriptionIdsForCard } =
  await import("@app/data/dynamoDbFilingFeeRepository.js");
const { putActivityChargeIfAbsent, queryChargesCreatedSince } = await import("@app/data/dynamoDbActivityChargeRepository.js");

describe("the filing fees table and the charge window", () => {
  beforeEach(() => {
    process.env.FILING_FEES_DYNAMODB_TABLE_NAME = "test-filing-fees-table";
    process.env.ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME = "test-activity-charges-table";
    mockSend.mockReset().mockResolvedValue({});
  });

  test("a day total is added to atomically under the unseasoned partition", async () => {
    await addUnseasonedDayTotal("2026-06-15", 6135);

    const [[update]] = mockSend.mock.calls;
    expect(update.input).toMatchObject({
      TableName: "test-filing-fees-table",
      Key: { pk: "unseasoned", sk: "2026-06-15" },
      UpdateExpression: "ADD pence :pence",
      ExpressionAttributeValues: { ":pence": 6135 },
    });
  });

  test("the day totals are read by one Query from the window's first day, every page", async () => {
    mockSend
      .mockResolvedValueOnce({
        Items: [{ pk: "unseasoned", sk: "2026-05-20", pence: 6135 }],
        LastEvaluatedKey: { pk: "unseasoned", sk: "2026-05-20" },
      })
      .mockResolvedValueOnce({ Items: [{ pk: "unseasoned", sk: "2026-06-01", pence: 12270 }] });

    expect(await queryUnseasonedDayTotalsSince("2026-05-16")).toEqual([
      { day: "2026-05-20", pence: 6135 },
      { day: "2026-06-01", pence: 12270 },
    ]);
    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      KeyConditionExpression: "pk = :pk AND sk >= :from",
      ExpressionAttributeValues: { ":pk": "unseasoned", ":from": "2026-05-16" },
    });
    expect(mockSend.mock.calls[1][0].input.ExclusiveStartKey).toEqual({ pk: "unseasoned", sk: "2026-05-20" });
  });

  test("the card index holds subscription ids under the card's fingerprint", async () => {
    await putCardIndexEntry("fp_1", "sub_1");
    expect(mockSend.mock.calls[0][0].input.Item).toMatchObject({ pk: "card#fp_1", sk: "sub_1" });

    mockSend.mockResolvedValueOnce({
      Items: [
        { pk: "card#fp_1", sk: "sub_1" },
        { pk: "card#fp_1", sk: "sub_2" },
      ],
    });
    expect(await querySubscriptionIdsForCard("fp_1")).toEqual(["sub_1", "sub_2"]);
  });

  test("a charge is written when absent or when the earlier one is refunded", async () => {
    await putActivityChargeIfAbsent("hashed-1", "charge#file-confirmation-statement#00000007#2026-01-01", { status: "paid" });

    const [[put]] = mockSend.mock.calls;
    expect(put.input.ConditionExpression).toBe("attribute_not_exists(hashedSub) OR #status = :refunded");
    expect(put.input.ExpressionAttributeValues).toEqual({ ":refunded": "refunded" });
  });

  test("the account's charges in a window are read by a Query on its partition, filtered by createdAt", async () => {
    mockSend.mockResolvedValueOnce({ Items: [{ chargeKey: "charge#a", createdAt: "2026-06-01T00:00:00.000Z" }] });

    expect(await queryChargesCreatedSince("hashed-1", "2026-05-16T12:00:00.000Z")).toHaveLength(1);
    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      KeyConditionExpression: "hashedSub = :hashedSub AND begins_with(chargeKey, :prefix)",
      FilterExpression: "createdAt >= :since",
      ExpressionAttributeValues: { ":hashedSub": "hashed-1", ":prefix": "charge#", ":since": "2026-05-16T12:00:00.000Z" },
    });
  });
});
