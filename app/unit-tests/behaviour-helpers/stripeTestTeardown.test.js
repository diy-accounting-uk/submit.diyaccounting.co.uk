// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";
import { cancelLaneTestSubscriptions, resolveStripeTestKey } from "../../../behaviour-tests/helpers/stripeTestTeardown.js";

function stubStripe(subscriptions) {
  const cancel = vi.fn(async (id) => ({ id, status: "canceled" }));
  const listSubscriptions = vi.fn(async function* () {
    yield* subscriptions;
  });
  return { stripe: { subscriptions: { list: listSubscriptions, cancel } }, cancel, listSubscriptions };
}

const LANE = "synthetic-local@test.diyaccounting.co.uk";

describe("behaviour-tests/helpers/stripeTestTeardown", () => {
  test("cancels the live subscriptions of the lane user and skips ended ones", async () => {
    const customer = { email: LANE };
    const { stripe, cancel } = stubStripe([
      { id: "sub_active", status: "active", customer },
      { id: "sub_trial", status: "trialing", customer },
      { id: "sub_ended", status: "incomplete_expired", customer },
    ]);
    const cancelled = await cancelLaneTestSubscriptions({ email: LANE, secretKey: "sk_test_x", stripe, log: () => {} });
    expect(cancelled).toEqual(["sub_active", "sub_trial"]);
    expect(cancel.mock.calls.map(([id]) => id)).toEqual(["sub_active", "sub_trial"]);
  });

  test("reads the subscriptions in one list, however many customers the lane has left behind", async () => {
    const { stripe, listSubscriptions } = stubStripe([
      { id: "sub_1", status: "active", customer: { email: LANE } },
      { id: "sub_2", status: "active", customer: { email: LANE } },
    ]);
    await cancelLaneTestSubscriptions({ email: LANE, secretKey: "sk_test_x", stripe, log: () => {} });
    expect(listSubscriptions).toHaveBeenCalledTimes(1);
    expect(listSubscriptions).toHaveBeenCalledWith({ limit: 100, expand: ["data.customer"] });
  });

  test("never lists or cancels for an email that is not a synthetic lane user", async () => {
    const { stripe, cancel, listSubscriptions } = stubStripe([]);
    const cancelled = await cancelLaneTestSubscriptions({
      email: "real.person@example.com",
      secretKey: "sk_test_x",
      stripe,
      log: () => {},
    });
    expect(cancelled).toEqual([]);
    expect(listSubscriptions).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  test("skips a subscription of any other customer", async () => {
    const { stripe, cancel } = stubStripe([
      { id: "sub_real", status: "active", customer: { email: "someone@example.com" } },
      { id: "sub_other_lane", status: "active", customer: { email: "synthetic-other@test.diyaccounting.co.uk" } },
      { id: "sub_deleted_customer", status: "active", customer: { deleted: true } },
    ]);
    await cancelLaneTestSubscriptions({ email: LANE, secretKey: "sk_test_x", stripe, log: () => {} });
    expect(cancel).not.toHaveBeenCalled();
  });

  test("refuses a live key", async () => {
    const { stripe, cancel } = stubStripe([]);
    await expect(cancelLaneTestSubscriptions({ email: LANE, secretKey: "sk_live_x", stripe, log: () => {} })).rejects.toThrow(/live/);
    expect(cancel).not.toHaveBeenCalled();
  });

  test("is a no-op that logs one line without a key", async () => {
    const log = vi.fn();
    const { stripe, cancel } = stubStripe([]);
    const cancelled = await cancelLaneTestSubscriptions({ email: LANE, secretKey: null, stripe, log });
    expect(cancelled).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  test("a Stripe failure rejects", async () => {
    const stripe = {
      subscriptions: {
        list: async function* () {
          throw new Error("stripe down");
        },
      },
    };
    await expect(cancelLaneTestSubscriptions({ email: LANE, secretKey: "sk_test_x", stripe, log: () => {} })).rejects.toThrow(
      "stripe down",
    );
  });

  test("resolves the key from the environment, and null when none is set", async () => {
    expect(await resolveStripeTestKey({ STRIPE_TEST_SECRET_KEY: " sk_test_env " })).toBe("sk_test_env");
    expect(await resolveStripeTestKey({})).toBeNull();
  });
});
