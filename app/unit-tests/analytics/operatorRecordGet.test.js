// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockEnforceBundles = vi.fn();
vi.mock("@app/services/bundleManagement.js", async () => {
  const actual = await vi.importActual("@app/services/bundleManagement.js");
  return { ...actual, enforceBundles: (...args) => mockEnforceBundles(...args) };
});

vi.mock("@app/services/subHasher.js", async () => {
  const actual = await vi.importActual("@app/services/subHasher.js");
  return { ...actual, initializeSalt: vi.fn().mockResolvedValue(undefined) };
});

const mockSend = vi.fn();
const sentCommands = [];
vi.mock("@aws-sdk/lib-dynamodb", () => {
  const commandClass = (name) =>
    class {
      constructor(input) {
        this.input = input;
        this.name = name;
      }
    };
  return {
    DynamoDBDocumentClient: {
      from: () => ({
        send: (command) => {
          sentCommands.push(command);
          return mockSend(command);
        },
      }),
    },
    GetCommand: commandClass("GetCommand"),
    QueryCommand: commandClass("QueryCommand"),
    ScanCommand: commandClass("ScanCommand"),
    PutCommand: commandClass("PutCommand"),
    UpdateCommand: commandClass("UpdateCommand"),
    DeleteCommand: commandClass("DeleteCommand"),
  };
});
vi.mock("@aws-sdk/client-dynamodb", () => ({ DynamoDBClient: class {} }));

import { ingestHandler, RECORD_FIELDS } from "@app/functions/analytics/operatorRecordGet.js";
import { BundleAuthorizationError, BundleEntitlementError } from "@app/services/bundleManagement.js";
import { buildLambdaEvent } from "@app/test-helpers/eventBuilders.js";

const HASHED_SUB = "3f9a0c1d2e4b5a6978c0d1e2f3a4b5c6d7e8f90123456789abcdef0123456789";
const RECEIPT_ID = "2026-11-28T10:00:00.000Z-123456789012";
const operatorContext = { authorizer: { lambda: { scope: "operator:read", operatorHandle: "antony" } } };
const epochSeconds = (iso) => Math.floor(Date.parse(iso) / 1000);

const STORED_RECEIPT = {
  hashedSub: HASHED_SUB,
  receiptId: RECEIPT_ID,
  actor: "customer",
  saltVersion: "v1",
  createdAt: "2026-11-28T10:00:00.000Z",
  ttl: epochSeconds("2033-11-26T10:00:00.000Z"),
  ttl_datestamp: "2033-11-26",
  clientId: "client-1",
  receipt: { formBundleNumber: "123456789012", vrn: "123456789", processingDate: "2026-11-28T10:00:00.000Z" },
  email: "someone@example.com",
  name: "A Person",
  vrn: "123456789",
};

const STORED_BUNDLE = {
  hashedSub: HASHED_SUB,
  bundleId: "day-guest",
  actor: "customer",
  createdAt: "2026-01-01T09:00:00.000Z",
  expiry: "2026-01-02T09:00:00.000Z",
  ttl: epochSeconds("2026-02-01T09:00:00.000Z"),
  ttl_datestamp: "2026-02-01",
  tokensGranted: 3,
  tokensConsumed: 1,
  email: "someone@example.com",
  stripeCustomerId: "cus_123",
};

function eventFor(queryStringParameters, authorizer = operatorContext) {
  return buildLambdaEvent({ path: "/api/v1/operator/record", queryStringParameters, authorizer });
}

const bodyOf = (response) => JSON.parse(response.body);

describe("operatorRecordGet", () => {
  beforeEach(() => {
    mockEnforceBundles.mockReset();
    mockSend.mockReset();
    sentCommands.length = 0;
    process.env.RECEIPTS_DYNAMODB_TABLE_NAME = "test-env-receipts";
    process.env.BUNDLE_DYNAMODB_TABLE_NAME = "test-env-bundles";
  });

  afterEach(() => {
    delete process.env.RECEIPTS_DYNAMODB_TABLE_NAME;
    delete process.env.BUNDLE_DYNAMODB_TABLE_NAME;
  });

  test("reads one receipt by its full key with a single GetItem and answers only the allowed fields", async () => {
    mockSend.mockResolvedValueOnce({ Item: STORED_RECEIPT });

    const response = await ingestHandler(eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }));

    expect(response.statusCode).toBe(200);
    expect(sentCommands.map((command) => command.name)).toEqual(["GetCommand"]);
    expect(sentCommands[0].input).toEqual({ TableName: "test-env-receipts", Key: { hashedSub: HASHED_SUB, receiptId: RECEIPT_ID } });
    const body = bodyOf(response);
    expect(Object.keys(body.record).sort()).toEqual(
      Object.keys(body.record)
        .filter((field) => RECORD_FIELDS.receipts.includes(field))
        .sort(),
    );
    for (const personal of ["receipt", "email", "name", "vrn", "clientId"]) expect(body.record).not.toHaveProperty(personal);
    expect(JSON.stringify(body)).not.toContain("someone@example.com");
    expect(JSON.stringify(body)).not.toContain("formBundleNumber");
    expect(body.record).toMatchObject({ receiptId: RECEIPT_ID, actor: "customer", createdAt: "2026-11-28T10:00:00.000Z" });
    expect(body.ttl).toEqual({ epochSeconds: STORED_RECEIPT.ttl, date: "2033-11-26T10:00:00.000Z", past: false });
  });

  test("flags a bundle whose ttl has passed and drops its email and Stripe customer", async () => {
    mockSend.mockResolvedValueOnce({ Item: STORED_BUNDLE });

    const response = await ingestHandler(eventFor({ table: "bundles", key: HASHED_SUB, sort: "day-guest" }));

    expect(response.statusCode).toBe(200);
    expect(sentCommands[0].input).toEqual({ TableName: "test-env-bundles", Key: { hashedSub: HASHED_SUB, bundleId: "day-guest" } });
    const body = bodyOf(response);
    expect(body.ttl.past).toBe(true);
    expect(body.ttl.date).toBe("2026-02-01T09:00:00.000Z");
    expect(body.record).toMatchObject({ bundleId: "day-guest", expiry: "2026-01-02T09:00:00.000Z", tokensGranted: 3, tokensConsumed: 1 });
    expect(body.record).not.toHaveProperty("email");
    expect(body.record).not.toHaveProperty("stripeCustomerId");
  });

  test("answers 500 in JSON with a fixed message when the read fails, keeping the AWS error out of the body", async () => {
    mockSend.mockRejectedValueOnce(
      new Error("User: arn:aws:sts::123456789012:assumed-role/x is not authorized to perform: dynamodb:GetItem"),
    );

    const response = await ingestHandler(eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }));

    expect(response.statusCode).toBe(500);
    expect(bodyOf(response)).toEqual({ message: "Internal server error", code: "record-read-failed" });
    expect(response.body).not.toContain("arn:aws");
  });

  test("answers 404 in JSON when no record holds the key", async () => {
    mockSend.mockResolvedValueOnce({});

    const response = await ingestHandler(eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }));

    expect(response.statusCode).toBe(404);
    expect(bodyOf(response)).toMatchObject({ code: "record-not-found" });
  });

  test.each([
    ["a table that is neither receipts nor bundles", { table: "passes", key: HASHED_SUB, sort: "x" }, "unknown-table"],
    ["an inherited property name as the table", { table: "constructor", key: HASHED_SUB, sort: "x" }, "unknown-table"],
    ["no table", { key: HASHED_SUB, sort: RECEIPT_ID }, "unknown-table"],
    ["no key", { table: "receipts", sort: RECEIPT_ID }, "invalid-key"],
    ["a key with a space", { table: "receipts", key: "a b", sort: RECEIPT_ID }, "invalid-key"],
    ["no sort key", { table: "bundles", key: HASHED_SUB }, "invalid-sort"],
  ])("answers 400 in JSON for %s, without reading a table", async (_name, query, code) => {
    const response = await ingestHandler(eventFor(query));

    expect(response.statusCode).toBe(400);
    expect(bodyOf(response).code).toBe(code);
    expect(sentCommands).toHaveLength(0);
  });

  test("never sends a Scan or a Query, whatever the request", async () => {
    mockSend.mockResolvedValue({ Item: STORED_BUNDLE });
    for (const query of [
      { table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID },
      { table: "bundles", key: HASHED_SUB, sort: "day-guest" },
      { table: "receipts", key: HASHED_SUB },
      { table: "all", key: HASHED_SUB, sort: RECEIPT_ID },
    ]) {
      await ingestHandler(eventFor(query));
    }
    expect(sentCommands.map((command) => command.name).filter((name) => name !== "GetCommand")).toEqual([]);
  });

  test("checks the operator bundle of a Cognito caller and answers 403 in JSON without one, reading nothing", async () => {
    mockEnforceBundles.mockRejectedValueOnce(new BundleEntitlementError("no operator bundle", { code: "BUNDLE_FORBIDDEN" }));

    const response = await ingestHandler(
      eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }, { authorizer: { lambda: { sub: "user-sub" } } }),
    );

    expect(mockEnforceBundles).toHaveBeenCalledTimes(1);
    expect(response.statusCode).toBe(403);
    expect(() => bodyOf(response)).not.toThrow();
    expect(sentCommands).toHaveLength(0);
  });

  test("answers 401 in JSON to a signed-out caller", async () => {
    mockEnforceBundles.mockRejectedValueOnce(new BundleAuthorizationError("no token", { code: "UNAUTHORIZED" }));

    const response = await ingestHandler(eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }, {}));

    expect(response.statusCode).toBe(401);
    expect(sentCommands).toHaveLength(0);
  });

  test("lets an operator token read without a bundle check", async () => {
    mockSend.mockResolvedValueOnce({ Item: STORED_RECEIPT });

    const response = await ingestHandler(eventFor({ table: "receipts", key: HASHED_SUB, sort: RECEIPT_ID }));

    expect(response.statusCode).toBe(200);
    expect(mockEnforceBundles).not.toHaveBeenCalled();
  });
});
