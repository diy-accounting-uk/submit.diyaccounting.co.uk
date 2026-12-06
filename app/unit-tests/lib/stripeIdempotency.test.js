// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/stripeIdempotency.test.js

import { describe, test, expect } from "vitest";
import { checkoutIdempotencyKey } from "@app/lib/stripeIdempotency.js";

describe("checkoutIdempotencyKey", () => {
  const at = (iso) => new Date(iso);
  const params = {
    mode: "subscription",
    client_reference_id: "abc",
    line_items: [{ price: "price_1", quantity: 1 }],
    success_url: "https://submit.example/bundles.html?checkout=success",
  };

  test("is the same for the same session parameters within a minute", () => {
    const first = checkoutIdempotencyKey({ params, now: at("2026-12-06T10:15:02.000Z") });
    const second = checkoutIdempotencyKey({ params: { ...params }, now: at("2026-12-06T10:15:59.999Z") });
    expect(first).toMatch(/^checkout:[0-9a-f]{40}:2026-12-06T10:15$/);
    expect(second).toBe(first);
  });

  test("differs for the next minute, and for any parameter Stripe would refuse to see under the same key", () => {
    const now = at("2026-12-06T10:15:30.000Z");
    const key = checkoutIdempotencyKey({ params, now });
    expect(checkoutIdempotencyKey({ params, now: at("2026-12-06T10:16:00.000Z") })).not.toBe(key);
    expect(checkoutIdempotencyKey({ params: { ...params, client_reference_id: "def" }, now })).not.toBe(key);
    expect(checkoutIdempotencyKey({ params: { ...params, line_items: [{ price: "price_2", quantity: 1 }] }, now })).not.toBe(key);
    expect(
      checkoutIdempotencyKey({ params: { ...params, success_url: "https://submit.example/cy/bundles.html?checkout=success" }, now }),
    ).not.toBe(key);
  });

  test("stays within the 255 characters Stripe allows", () => {
    const longParams = { ...params, metadata: { note: "x".repeat(5000) } };
    expect(checkoutIdempotencyKey({ params: longParams }).length).toBeLessThanOrEqual(255);
  });
});
