// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/accountHolds.test.js

import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

const mockSend = vi.fn();
vi.mock("@aws-sdk/lib-dynamodb", () => {
  class Command {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    GetCommand: class extends Command {},
    PutCommand: class extends Command {},
    UpdateCommand: class extends Command {},
    QueryCommand: class extends Command {},
    DeleteCommand: class extends Command {},
  };
});
vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class {
    constructor() {}
  },
}));

const mockLoggedInfo = vi.fn();
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createLogger: (bindings) => {
      const child = actual.createLogger(bindings);
      return { info: (entry) => mockLoggedInfo(entry), warn: () => {}, error: () => {}, debug: (...args) => child.debug(...args) };
    },
  };
});

const mockRefundsCreate = vi.fn(async () => ({ id: "re_held_1" }));
vi.mock("@app/lib/stripeClient.js", () => ({
  getStripeClient: async () => ({ refunds: { create: (...args) => mockRefundsCreate(...args) } }),
}));

const mockPublishActivityEvent = vi.fn().mockResolvedValue({ published: true });
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({
  ...(await importOriginal()),
  publishActivityEvent: (...args) => mockPublishActivityEvent(...args),
}));

const { holdAccount, clearAccountHold, readHolds, markChargeDisputedByHashedSub, refuseHeldAccountFee } =
  await import("@app/services/activityCharges.js");

const { initializeSalt } = await import("@app/services/subHasher.js");

dotenvConfigIfNotBlank({ path: ".env.test" });

function conditionFails() {
  const error = new Error("The conditional request failed");
  error.name = "ConditionalCheckFailedException";
  return error;
}

async function sent(kind) {
  const lib = await import("@aws-sdk/lib-dynamodb");
  return mockSend.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd instanceof lib[kind]);
}

describe("an account's holds", () => {
  beforeEach(() => {
    process.env.ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME = "test-activity-charges-table";
    mockSend.mockReset().mockResolvedValue({});
    mockPublishActivityEvent.mockClear();
  });

  test("a hold is written once in the account's own partition and publishes account-held", async () => {
    const written = await holdAccount({ hashedSub: "hashed-1", holdId: "dp_1", reason: "dispute", chargeId: "ch_1", test: true });

    expect(written).toBe(true);
    const [put] = await sent("PutCommand");
    expect(put.input.Item).toMatchObject({
      hashedSub: "hashed-1",
      chargeKey: "hold#dp_1",
      holdId: "dp_1",
      reason: "dispute",
      chargeId: "ch_1",
    });
    expect(put.input.ConditionExpression).toBe("attribute_not_exists(hashedSub)");
    expect(mockPublishActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "account-held",
        actor: "test-user",
        detail: expect.objectContaining({ hashedSub: "hashed-1", holdId: "dp_1" }),
      }),
    );
  });

  test("a hold write is logged as the hold write it is, never as a charge", async () => {
    mockLoggedInfo.mockClear();

    await holdAccount({ hashedSub: "hashed-1", holdId: "dp_1", reason: "dispute" });

    const messages = mockLoggedInfo.mock.calls.map(([entry]) => entry.message);
    expect(messages).toContain("putAccountHoldIfAbsent [table: test-activity-charges-table]");
    expect(messages).toContain("Account hold recorded");
    expect(messages.some((message) => message.includes("putActivityChargeIfAbsent") || message.includes("Activity charge"))).toBe(false);
  });

  test("a hold already written is kept, and publishes nothing again", async () => {
    mockSend.mockRejectedValueOnce(conditionFails());

    expect(await holdAccount({ hashedSub: "hashed-1", holdId: "dp_1", reason: "dispute" })).toBe(false);
    expect(mockPublishActivityEvent).not.toHaveBeenCalled();
  });

  test("the holds are read by a Query on the account's partition, every page of it, never a Scan", async () => {
    mockSend
      .mockResolvedValueOnce({ Items: [{ chargeKey: "hold#dp_1" }], LastEvaluatedKey: { hashedSub: "hashed-1", chargeKey: "hold#dp_1" } })
      .mockResolvedValueOnce({ Items: [{ chargeKey: "hold#issfr_1" }] });

    const holds = await readHolds("hashed-1");

    expect(holds.map(({ chargeKey }) => chargeKey)).toEqual(["hold#dp_1", "hold#issfr_1"]);
    const queries = await sent("QueryCommand");
    expect(queries).toHaveLength(2);
    expect(queries[0].input).toMatchObject({
      KeyConditionExpression: "hashedSub = :hashedSub AND begins_with(chargeKey, :prefix)",
      ExpressionAttributeValues: { ":hashedSub": "hashed-1", ":prefix": "hold#" },
    });
    expect(queries[1].input.ExclusiveStartKey).toEqual({ hashedSub: "hashed-1", chargeKey: "hold#dp_1" });
  });

  test("clearing a hold deletes that one item and publishes account-hold-cleared", async () => {
    mockSend.mockResolvedValueOnce({ Attributes: { chargeKey: "hold#dp_1" } });

    expect(await clearAccountHold({ hashedSub: "hashed-1", holdId: "dp_1", reason: "dispute won" })).toBe(true);

    const [deleted] = await sent("DeleteCommand");
    expect(deleted.input.Key).toEqual({ hashedSub: "hashed-1", chargeKey: "hold#dp_1" });
    expect(deleted.input.ReturnValues).toBe("ALL_OLD");
    expect(mockPublishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "account-hold-cleared", actor: "customer" }));
  });

  test("clearing a hold that was never written publishes nothing", async () => {
    mockSend.mockResolvedValueOnce({});

    expect(await clearAccountHold({ hashedSub: "hashed-1", holdId: "dp_never", reason: "dispute won" })).toBe(false);
    expect(mockPublishActivityEvent).not.toHaveBeenCalled();
  });

  test("the operator's clear is published with the operator as its actor", async () => {
    mockSend.mockResolvedValueOnce({ Attributes: { chargeKey: "hold#dp_1" } });

    await clearAccountHold({ hashedSub: "hashed-1", holdId: "dp_1", reason: "lifted by the operator", actor: "operator" });

    expect(mockPublishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "account-hold-cleared", actor: "operator" }));
  });

  test("a disputed charge moves from paid or used only, with the dispute's id", async () => {
    expect(await markChargeDisputedByHashedSub("hashed-1", "file-confirmation-statement", "00000007#2026-01-01", "dp_1")).toBe(true);
    const [update] = await sent("UpdateCommand");
    expect(update.input.Key).toEqual({ hashedSub: "hashed-1", chargeKey: "charge#file-confirmation-statement#00000007#2026-01-01" });
    expect(update.input.ConditionExpression).toBe("#status IN (:paid, :used)");
    expect(update.input.ExpressionAttributeValues).toMatchObject({ ":disputed": "disputed", ":disputeId": "dp_1" });

    mockSend.mockRejectedValueOnce(conditionFails());
    expect(await markChargeDisputedByHashedSub("hashed-1", "file-confirmation-statement", "00000007#2026-01-01", "dp_1")).toBe(false);
  });

  test("a held account's paid fee is refunded, and the refusal says so", async () => {
    await initializeSalt();
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      return cmd instanceof lib.GetCommand ? { Item: { status: "paid", stripePaymentIntentId: "pi_held" } } : {};
    });

    const refusal = await refuseHeldAccountFee("user-1", "file-confirmation-statement", "00000007#2026-01-01", "the fee");

    expect(mockRefundsCreate).toHaveBeenCalledWith(expect.objectContaining({ payment_intent: "pi_held" }), {
      idempotencyKey: "refund-pi_held",
    });
    expect(refusal).toEqual({
      message: "This account is held, so the fee has been refunded and nothing was sent to Companies House",
      error: { code: "fee-account-held", refunded: true },
    });
  });

  test("a held account's paid fee with no payment to refund is refused with refunded false and the reason", async () => {
    await initializeSalt();
    mockRefundsCreate.mockClear();
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      return cmd instanceof lib.GetCommand ? { Item: { status: "paid" } } : {};
    });

    const refusal = await refuseHeldAccountFee("user-1", "file-confirmation-statement", "00000007#2026-01-01", "the fee");

    expect(mockRefundsCreate).not.toHaveBeenCalled();
    expect(refusal.error).toEqual({ code: "fee-account-held", refunded: false, refundReason: "no-payment" });
    expect(refusal.message).toBe("This account is held, so nothing was sent to Companies House; the fee was not refunded (no-payment)");
  });
});
