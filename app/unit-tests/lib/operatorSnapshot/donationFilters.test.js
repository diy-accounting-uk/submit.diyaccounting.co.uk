// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";
import TOML from "@iarna/toml";
import { describe, test, expect } from "vitest";
import { STRIPE_DONATION_PRODUCT_FILTER, PAYPAL_DONATION_PRODUCT_FILTER } from "@app/lib/operatorSnapshot/donationFilters.js";

const paymentLinks = TOML.parse(readFileSync("infra/stripe/stripe.toml", "utf8")).payment_link ?? [];

describe("donationFilters", () => {
  test("the Stripe filter names the donation bundle ids, the earlier amounts' and the new ones'", () => {
    for (const id of ["donation-10", "donation-12", "donation-20", "donation-24", "donation-45", "donation-custom"]) {
      expect(STRIPE_DONATION_PRODUCT_FILTER).toContain(`'${id}'`);
    }
  });

  test("each Payment Link in stripe.toml has its own URL and a bundle id, and the filter names each donation link's bundle id", () => {
    expect(paymentLinks.length).toBeGreaterThan(0);
    const bundleIdByUrl = new Map();
    for (const link of paymentLinks) {
      expect(link.url, `${link.bundle_id} has a Payment Link URL`).toMatch(/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/);
      expect(link.bundle_id, `${link.url} names a bundle id`).toMatch(/^[a-z0-9-]+$/);
      expect(bundleIdByUrl.has(link.url), `${link.url} is listed once`).toBe(false);
      bundleIdByUrl.set(link.url, link.bundle_id);
    }
    for (const bundleId of bundleIdByUrl.values()) {
      if (bundleId.startsWith("donation-")) expect(STRIPE_DONATION_PRODUCT_FILTER).toContain(`'${bundleId}'`);
    }
  });

  test("the PayPal filter names the PayPal donation label", () => {
    expect(PAYPAL_DONATION_PRODUCT_FILTER).toBe("product = 'donation-paypal'");
  });
});
