// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/erasuresSince.test.js

import { describe, test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { DescribeTableCommand } from "@aws-sdk/client-dynamodb";
import { erasuresAfter, latestErasure, parseArgs, readErasureRecord, recordCoverage } from "../../../scripts/erasures-since.js";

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
    await expect(recordCoverage(newAccount, "prod-env-erasures", RECOVERY_POINT)).rejects.toThrow(
      /was created at 2026-11-20T09:00:00.000Z, after the recovery point.*pass --no-erasure-record/,
    );
    const [command] = newAccount.send.mock.calls[0];
    expect(command).toBeInstanceOf(DescribeTableCommand);
    expect(command.input).toEqual({ TableName: "prod-env-erasures" });

    await expect(recordCoverage(clientCreatedAt(new Date(RECOVERY_POINT)), "prod-env-erasures", RECOVERY_POINT)).resolves.toEqual({
      readRecord: true,
      warning: null,
    });
    await expect(
      recordCoverage(clientCreatedAt(new Date("2026-01-01T00:00:00.000Z")), "prod-env-erasures", RECOVERY_POINT),
    ).resolves.toEqual({ readRecord: true, warning: null });
  });

  test("with --no-erasure-record restores from a record begun after the recovery point, warning who is not erased again and when", async () => {
    const newAccount = { send: vi.fn(async () => ({ Table: { CreationDateTime: new Date("2026-11-20T09:00:00.000Z") } })) };
    const { readRecord, warning } = await recordCoverage(newAccount, "prod-env-erasures", RECOVERY_POINT, { withoutRecord: true });
    expect(readRecord).toBe(true);
    expect(warning).toContain(`anyone erased between ${RECOVERY_POINT} and 2026-11-20T09:00:00.000Z is not erased again`);
  });

  test("with no record at all, refuses unless --no-erasure-record, which warns for the whole time since the recovery point", async () => {
    const missing = {
      send: vi.fn(async () => {
        throw Object.assign(new Error("Requested resource not found"), { name: "ResourceNotFoundException" });
      }),
    };
    await expect(recordCoverage(missing, "prod-env-erasures", RECOVERY_POINT)).rejects.toThrow(/no erasure record.*--no-erasure-record/);
    const now = new Date("2026-12-07T10:00:00.000Z");
    const { readRecord, warning } = await recordCoverage(missing, "prod-env-erasures", RECOVERY_POINT, { withoutRecord: true, now });
    expect(readRecord).toBe(false);
    expect(warning).toContain(`anyone erased between ${RECOVERY_POINT} and 2026-12-07T10:00:00.000Z is not erased again`);

    const throttled = {
      send: vi.fn(async () => {
        throw Object.assign(new Error("slow down"), { name: "ThrottlingException" });
      }),
    };
    await expect(recordCoverage(throttled, "prod-env-erasures", RECOVERY_POINT, { withoutRecord: true })).rejects.toThrow("slow down");
  });

  test("reads the environment's record unless --table names a copy of it", () => {
    expect(parseArgs(["prod", RECOVERY_POINT])).toEqual({
      environmentName: "prod",
      recoveryPoint: RECOVERY_POINT,
      tableName: "prod-env-erasures",
      withoutRecord: false,
    });
    expect(parseArgs(["prod", "--no-erasure-record", RECOVERY_POINT])).toMatchObject({
      environmentName: "prod",
      recoveryPoint: RECOVERY_POINT,
      withoutRecord: true,
    });
    expect(parseArgs(["prod", RECOVERY_POINT, "--table", "prod-env-erasures-dr-1"]).tableName).toBe("prod-env-erasures-dr-1");
    expect(parseArgs(["--table", "copy", "prod", RECOVERY_POINT])).toMatchObject({ environmentName: "prod", tableName: "copy" });
    expect(() => parseArgs(["prod"])).toThrow("Usage");
    expect(() => parseArgs(["prod", RECOVERY_POINT, "--table"])).toThrow("--table takes a table name");
  });

  test("--latest asks for the latest erasure and takes no recovery point", () => {
    expect(parseArgs(["prod", "--latest", "--table", "ci-restore-erasures"])).toEqual({
      environmentName: "prod",
      latest: true,
      tableName: "ci-restore-erasures",
    });
    expect(() => parseArgs(["prod", "--latest", RECOVERY_POINT])).toThrow("Usage");
  });

  test("the latest erasure is the latest time in the record, and null for an empty record", () => {
    const records = [
      { hashedSub: "a", erasedAt: "2026-11-02T00:00:00.000Z" },
      { hashedSub: "b", erasedAt: "2026-11-20T10:00:00.000Z" },
      { hashedSub: "c", erasedAt: "2026-11-05T00:00:00.000Z" },
    ];
    expect(latestErasure(records)).toBe("2026-11-20T10:00:00.000Z");
    expect(latestErasure([])).toBeNull();
  });

  test("each restore script names --no-erasure-record in its usage text and passes it to the erasure read", () => {
    for (const script of [
      "scripts/restore-dynamodb-pitr.sh",
      "scripts/dr-restore-from-backup-account.sh",
      "scripts/aws-accounts/restore-tables-from-backup.sh",
    ]) {
      const source = readFileSync(script, "utf8");
      expect(source, script).toMatch(/echo "Usage: [^\n]*\[--no-erasure-record\]/);
      const reads = source.match(/erasures-since\.js"[^\n]*/g).filter((line) => !line.includes("--table"));
      expect(reads.length, script).toBeGreaterThan(0);
      for (const line of reads) expect(line, script).toMatch(/\$\{?NO_ERASURE_RECORD\}? > /);
    }
  });
});
