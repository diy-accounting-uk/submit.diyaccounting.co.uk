// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/filingFeeGate.test.js

import { describe, test, beforeEach, expect, vi } from "vitest";

const mockQueryAccountHolds = vi.fn();
const mockQueryChargesCreatedSince = vi.fn();
vi.mock("@app/data/dynamoDbActivityChargeRepository.js", () => ({
  queryAccountHolds: (...args) => mockQueryAccountHolds(...args),
  queryChargesCreatedSince: (...args) => mockQueryChargesCreatedSince(...args),
}));
const mockQueryUnseasonedDayTotalsSince = vi.fn();
vi.mock("@app/data/dynamoDbFilingFeeRepository.js", () => ({
  queryUnseasonedDayTotalsSince: (...args) => mockQueryUnseasonedDayTotalsSince(...args),
}));

const { feeGate, subscriptionStanding, isFeeGatedActivity } = await import("@app/services/filingFeeGate.js");
const { feeGateSettings } = await import("@app/services/filingFeeSettings.js");

const NOW = new Date("2026-06-15T12:00:00.000Z");
const FEE = 6135;

function hoursBefore(hours) {
  return new Date(NOW.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function daysBefore(days) {
  return hoursBefore(days * 24);
}

function paidBundle(overrides = {}) {
  return {
    bundleId: "resident-ltd",
    stripeSubscriptionId: "sub_1",
    subscriptionStatus: "active",
    createdAt: daysBefore(100),
    ...overrides,
  };
}

function gate(input = {}) {
  return feeGate({ hashedSub: "hashed-1", bundles: [paidBundle()], amountPence: FEE, now: NOW, ...input });
}

describe("the filing fee gate", () => {
  beforeEach(() => {
    Object.assign(process.env, {
      FILING_FEE_COOLING_OFF_HOURS: "72",
      FILING_FEE_SEASONED_DAYS: "90",
      FILING_FEE_CAP_PENCE_PER_SUBSCRIBER: "15000",
      FILING_FEE_CAP_PENCE_PER_ENVIRONMENT: "15000",
      FILING_FEE_CAP_WINDOW_DAYS: "30",
    });
    mockQueryAccountHolds.mockReset().mockResolvedValue([]);
    mockQueryChargesCreatedSince.mockReset().mockResolvedValue([]);
    mockQueryUnseasonedDayTotalsSince.mockReset().mockResolvedValue([]);
  });

  test("covers the confirmation statement and the change of company name only", () => {
    expect(isFeeGatedActivity("file-confirmation-statement")).toBe(true);
    expect(isFeeGatedActivity("change-company-name")).toBe(true);
    expect(isFeeGatedActivity("submit-vat")).toBe(false);
  });

  test("a seasoned subscriber under both caps is allowed", async () => {
    expect(await gate()).toEqual({ allowed: true, code: null, until: null, seasoned: true, subscriptionId: "sub_1" });
  });

  test("a held account is refused first, with no until", async () => {
    mockQueryAccountHolds.mockResolvedValue([{ holdId: "dp_1" }]);

    const result = await gate({ bundles: [] });

    expect(result).toMatchObject({ allowed: false, code: "fee-account-held", until: null });
    expect(mockQueryAccountHolds).toHaveBeenCalledWith("hashed-1");
  });

  test.each([
    ["no bundles", []],
    ["a pass bundle", [{ bundleId: "day-guest", createdAt: daysBefore(200) }]],
    ["a subscription bundle without a Stripe subscription", [paidBundle({ stripeSubscriptionId: undefined })]],
    ["a subscription that is past due", [paidBundle({ subscriptionStatus: "past_due" })]],
  ])("%s needs a paid subscription", async (_name, bundles) => {
    expect(await gate({ bundles })).toMatchObject({ allowed: false, code: "fee-needs-paid-subscription", until: null });
  });

  test("an operator with no subscription is exempt and counts as seasoned", async () => {
    const result = await gate({ bundles: [], operator: true });

    expect(result).toMatchObject({ allowed: true, seasoned: true, subscriptionId: null });
    expect(mockQueryUnseasonedDayTotalsSince).not.toHaveBeenCalled();
  });

  test("an unseasoned subscriber inside the cooling-off is refused until it ends", async () => {
    const createdAt = hoursBefore(10);

    const result = await gate({ bundles: [paidBundle({ createdAt })] });

    expect(result).toMatchObject({ allowed: false, code: "fee-cooling-off", seasoned: false, subscriptionId: "sub_1" });
    expect(result.until).toBe(new Date(Date.parse(createdAt) + 72 * 60 * 60 * 1000).toISOString());
  });

  test("an unseasoned subscriber past the cooling-off is allowed, and the environment cap is read", async () => {
    const result = await gate({ bundles: [paidBundle({ createdAt: hoursBefore(73) })] });

    expect(result).toMatchObject({ allowed: true, seasoned: false });
    expect(mockQueryUnseasonedDayTotalsSince).toHaveBeenCalledWith("2026-05-16");
  });

  test("a renewed subscription is seasoned however young", async () => {
    const result = await gate({ bundles: [paidBundle({ createdAt: hoursBefore(2), renewedAt: hoursBefore(1) })] });

    expect(result).toMatchObject({ allowed: true, seasoned: true });
  });

  test("the subscriber cap counts paid, used and disputed charges in the window, and lifts when the oldest leaves it", async () => {
    mockQueryChargesCreatedSince.mockResolvedValue([
      { status: "used", amount: 6135, createdAt: daysBefore(20) },
      { status: "disputed", amount: 6135, createdAt: daysBefore(5) },
      { status: "refunded", amount: 6135, createdAt: daysBefore(3) },
    ]);

    const result = await gate();

    expect(result).toMatchObject({ allowed: false, code: "fee-subscriber-cap", paidPence: 12270, capPence: 15000 });
    expect(result.until).toBe(new Date(Date.parse(daysBefore(20)) + 30 * 24 * 60 * 60 * 1000).toISOString());
    expect(mockQueryChargesCreatedSince).toHaveBeenCalledWith("hashed-1", daysBefore(30));
  });

  test("a refunded charge is not counted against the subscriber cap", async () => {
    mockQueryChargesCreatedSince.mockResolvedValue([
      { status: "refunded", amount: 6135, createdAt: daysBefore(3) },
      { status: "paid", amount: 6135, createdAt: daysBefore(2) },
    ]);

    expect((await gate()).allowed).toBe(true);
  });

  test("a fee larger than the cap is refused with no until", async () => {
    process.env.FILING_FEE_CAP_PENCE_PER_SUBSCRIBER = "6000";

    expect(await gate()).toMatchObject({ allowed: false, code: "fee-subscriber-cap", until: null });
  });

  test("the environment cap refuses an unseasoned payer, and lifts when the oldest day leaves the window", async () => {
    mockQueryUnseasonedDayTotalsSince.mockResolvedValue([
      { day: "2026-05-20", pence: 6135 },
      { day: "2026-06-10", pence: 6135 },
    ]);

    const result = await gate({ bundles: [paidBundle({ createdAt: daysBefore(10) })] });

    expect(result).toMatchObject({ allowed: false, code: "fee-environment-cap", seasoned: false });
    expect(result.until).toBe("2026-06-20T00:00:00.000Z");
  });

  test("the environment cap does not apply to a seasoned payer", async () => {
    mockQueryUnseasonedDayTotalsSince.mockResolvedValue([{ day: "2026-06-10", pence: 15000 }]);

    expect((await gate()).allowed).toBe(true);
    expect(mockQueryUnseasonedDayTotalsSince).not.toHaveBeenCalled();
  });

  test("the subscription standing picks a seasoned bundle when the account has more than one", () => {
    const standing = subscriptionStanding(
      [paidBundle({ bundleId: "resident-vat", stripeSubscriptionId: "sub_new", createdAt: hoursBefore(5) }), paidBundle()],
      { now: NOW },
    );

    expect(standing).toMatchObject({ subscribed: true, seasoned: true, subscriptionId: "sub_1" });
  });

  test("a missing setting is an error, never a default", () => {
    delete process.env.FILING_FEE_CAP_WINDOW_DAYS;

    expect(() => feeGateSettings()).toThrow("FILING_FEE_CAP_WINDOW_DAYS");
  });
});
