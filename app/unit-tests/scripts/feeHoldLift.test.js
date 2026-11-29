// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/feeHoldLift.test.js

import { describe, test, expect, vi } from "vitest";
import { environmentResources, liftHold, parseArgs } from "../../../scripts/fee-hold-lift.mjs";

const HOLDS = [
  { holdId: "dp_1", reason: "dispute", heldAt: "2026-11-01T10:00:00.000Z" },
  { holdId: "issfr_1", reason: "early-fraud-warning", heldAt: "2026-11-02T10:00:00.000Z" },
];

describe("lifting a hold from an account", () => {
  test("reads the environment, the account and the hold from the arguments", () => {
    expect(parseArgs(["--env", "prod", "--hashed-sub", "abc123", "--id", "dp_1"])).toEqual({
      env: "prod",
      hashedSub: "abc123",
      holdId: "dp_1",
    });
    expect(() => parseArgs(["--env", "dev", "--hashed-sub", "abc123", "--id", "dp_1"])).toThrow("--env must be ci or prod");
    expect(() => parseArgs(["--env", "ci", "--id", "dp_1"])).toThrow("--hashed-sub is required");
    expect(() => parseArgs(["--env", "ci", "--hashed-sub", "--id", "dp_1"])).toThrow(/Unexpected argument/);
  });

  test("names the environment's own activity charges table and activity bus", () => {
    expect(environmentResources("ci")).toEqual({
      ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME: "ci-env-activity-charges",
      ACTIVITY_BUS_NAME: "ci-env-activity-bus",
    });
  });

  test("clears the named hold and leaves the account's other holds", async () => {
    const clearAccountHold = vi.fn();

    const lifted = await liftHold({ hashedSub: "abc123", holdId: "issfr_1" }, { readHolds: async () => HOLDS, clearAccountHold });

    expect(lifted.reason).toBe("early-fraud-warning");
    expect(clearAccountHold).toHaveBeenCalledTimes(1);
    expect(clearAccountHold).toHaveBeenCalledWith({
      hashedSub: "abc123",
      holdId: "issfr_1",
      reason: "lifted by the operator (was early-fraud-warning)",
      actor: "operator",
    });
  });

  test("refuses a hold the account does not have, listing the ones it has", async () => {
    const clearAccountHold = vi.fn();

    await expect(liftHold({ hashedSub: "abc123", holdId: "dp_9" }, { readHolds: async () => HOLDS, clearAccountHold })).rejects.toThrow(
      "The account has no hold dp_9. Its holds: dp_1 (dispute), issfr_1 (early-fraud-warning)",
    );
    expect(clearAccountHold).not.toHaveBeenCalled();
  });
});
