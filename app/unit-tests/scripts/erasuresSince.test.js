// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/erasuresSince.test.js

import { describe, test, expect, vi } from "vitest";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { DescribeTableCommand } from "@aws-sdk/client-dynamodb";
import { erasuresAfter, parseArgs, readErasureRecord, refuseRecordBegunAfter } from "../../../scripts/erasures-since.js";

const RECOVERY_POINT = "2026-11-01T03:00:00.000Z";

describe("the erasures after a recovery point", () => {
  test("takes every erasure after the recovery point and none at or before it", () => {
    const records = [
      { hashedSub: "erased-before", erasedAt: "2026-10-31T23:59:59.000Z" },
      { hashedSub: "erased-at-the-point", erasedAt: RECOVERY_POINT },
      { hashedSub: "erased-after", erasedAt: "2026-11-01T03:00:00.001Z" },
      { hashedSub: "erased-later", erasedAt: "2026-11-20T10:00:00.000Z" },
    ];

    expect(erasuresAfter(records, RECOVERY_POINT)).toEqual(["erased-after", "erased-later"]);
  });

  test("names a person erased twice after the recovery point once, and is empty when nobody was erased since", () => {
    const twice = [
      { hashedSub: "twice", erasedAt: "2026-11-02T00:00:00.000Z" },
      { hashedSub: "twice", erasedAt: "2026-11-03T00:00:00.000Z" },
    ];
    expect(erasuresAfter(twice, RECOVERY_POINT)).toEqual(["twice"]);
    expect(erasuresAfter([{ hashedSub: "old", erasedAt: "2026-01-01T00:00:00.000Z" }], RECOVERY_POINT)).toEqual([]);
    expect(erasuresAfter([], RECOVERY_POINT)).toEqual([]);
  });

  test("refuses a recovery point that is not a time", () => {
    expect(() => erasuresAfter([], "latest")).toThrow("not a time");
  });

  test("reads every page of the record, the hashed sub and time only", async () => {
    const pages = [
      { Items: [{ hashedSub: "a", erasedAt: "2026-11-02T00:00:00.000Z" }], LastEvaluatedKey: { hashedSub: "a" } },
      { Items: [{ hashedSub: "b", erasedAt: "2026-11-03T00:00:00.000Z" }] },
    ];
    const docClient = { send: vi.fn(async () => pages.shift()) };

    const records = await readErasureRecord(docClient, "ci-env-erasures");

    expect(records.map((record) => record.hashedSub)).toEqual(["a", "b"]);
    const [first, second] = docClient.send.mock.calls.map(([command]) => command);
    expect(first).toBeInstanceOf(ScanCommand);
    expect(first.input).toMatchObject({ TableName: "ci-env-erasures", ProjectionExpression: "hashedSub, erasedAt" });
    expect(second.input.ExclusiveStartKey).toEqual({ hashedSub: "a" });
  });

  test("refuses a record created after the recovery point, and takes one created at or before it", async () => {
    const clientCreatedAt = (CreationDateTime) => ({ send: vi.fn(async () => ({ Table: { CreationDateTime } })) });

    const newAccount = clientCreatedAt(new Date("2026-11-20T09:00:00.000Z"));
    await expect(refuseRecordBegunAfter(newAccount, "prod-env-erasures", RECOVERY_POINT)).rejects.toThrow(
      "was created at 2026-11-20T09:00:00.000Z, after the recovery point",
    );
    const [command] = newAccount.send.mock.calls[0];
    expect(command).toBeInstanceOf(DescribeTableCommand);
    expect(command.input).toEqual({ TableName: "prod-env-erasures" });

    await expect(
      refuseRecordBegunAfter(clientCreatedAt(new Date(RECOVERY_POINT)), "prod-env-erasures", RECOVERY_POINT),
    ).resolves.toBeUndefined();
    await expect(
      refuseRecordBegunAfter(clientCreatedAt(new Date("2026-01-01T00:00:00.000Z")), "prod-env-erasures", RECOVERY_POINT),
    ).resolves.toBeUndefined();
  });

  test("reads the environment's record unless --table names a copy of it", () => {
    expect(parseArgs(["prod", RECOVERY_POINT])).toEqual({
      environmentName: "prod",
      recoveryPoint: RECOVERY_POINT,
      tableName: "prod-env-erasures",
    });
    expect(parseArgs(["prod", RECOVERY_POINT, "--table", "prod-env-erasures-dr-1"]).tableName).toBe("prod-env-erasures-dr-1");
    expect(parseArgs(["--table", "copy", "prod", RECOVERY_POINT])).toMatchObject({ environmentName: "prod", tableName: "copy" });
    expect(() => parseArgs(["prod"])).toThrow("Usage");
    expect(() => parseArgs(["prod", RECOVERY_POINT, "--table"])).toThrow("--table takes a table name");
  });
});
