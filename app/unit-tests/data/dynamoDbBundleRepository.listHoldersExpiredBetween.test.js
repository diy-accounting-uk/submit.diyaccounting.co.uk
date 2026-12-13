// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/data/dynamoDbBundleRepository.listHoldersExpiredBetween.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockSend = vi.fn();
const mockScanCommand = vi.fn();
const dynamoDbModule = {
  QueryCommand: class QueryCommand {
    constructor(params) {
      this.params = params;
    }
  },
  ScanCommand: class ScanCommand {
    constructor(params) {
      mockScanCommand(params);
      this.params = params;
    }
  },
};
vi.mock("@app/lib/dynamoDbClient.js", () => ({
  getDynamoDbDocClient: vi.fn().mockResolvedValue({
    docClient: { send: (...args) => mockSend(...args) },
    module: dynamoDbModule,
  }),
  executeDynamoDbCommand: (commandBuilder) => mockSend(commandBuilder(dynamoDbModule)),
  getResourceName: (envVarName) => process.env[envVarName] || "",
}));

const { listHoldersExpiredBetween } = await import("@app/data/dynamoDbBundleRepository.js");

const FROM = "2026-12-12T15:00:00.000Z";
const TO = "2026-12-13T17:00:00.000Z";

describe("data/dynamoDbBundleRepository - listHoldersExpiredBetween", () => {
  beforeEach(() => {
    mockSend.mockReset();
    mockScanCommand.mockClear();
    process.env.BUNDLE_DYNAMODB_TABLE_NAME = "test-bundle-table";
  });

  test("queries bundleId-expiry-index for the window and never scans", async () => {
    mockSend.mockResolvedValue({ Items: [] });

    await listHoldersExpiredBetween("resident-pro", FROM, TO);

    expect(mockSend.mock.calls[0][0].params).toMatchObject({
      TableName: "test-bundle-table",
      IndexName: "bundleId-expiry-index",
      KeyConditionExpression: "bundleId = :bundleId AND expiry BETWEEN :from AND :to",
      ExpressionAttributeValues: { ":bundleId": "resident-pro", ":from": FROM, ":to": TO },
    });
    expect(mockScanCommand).not.toHaveBeenCalled();
  });

  test("answers every page's holders and leaves out one expiring exactly at the window's start", async () => {
    mockSend
      .mockResolvedValueOnce({
        Items: [
          { hashedSub: "at-start", bundleId: "resident-pro", expiry: FROM },
          { hashedSub: "holder-a", bundleId: "resident-pro", expiry: "2026-12-13T01:00:00.000Z" },
        ],
        LastEvaluatedKey: { hashedSub: "holder-a" },
      })
      .mockResolvedValueOnce({ Items: [{ hashedSub: "holder-b", bundleId: "resident-pro", expiry: TO }] });

    const holders = await listHoldersExpiredBetween("resident-pro", FROM, TO);

    expect(holders.map((holder) => holder.hashedSub)).toEqual(["holder-a", "holder-b"]);
    expect(mockSend.mock.calls[1][0].params.ExclusiveStartKey).toEqual({ hashedSub: "holder-a" });
  });
});
