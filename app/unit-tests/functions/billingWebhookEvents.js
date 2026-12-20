// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/billingWebhookEvents.js
// The API Gateway event and the Stripe checkout.session.completed payloads that the billing
// webhook tests send.

export function buildWebhookEvent(body, sig = "t=123,v1=abc") {
  return {
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "stripe-signature": sig,
      "content-type": "application/json",
    },
    requestContext: {
      http: { method: "POST", path: "/api/v1/billing/webhook" },
    },
  };
}

export function buildCheckoutSessionPayload(overrides = {}) {
  return {
    id: "evt_test_123",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_abc",
        mode: "subscription",
        subscription: "sub_test_456",
        customer: "cus_test_789",
        client_reference_id: "hashed_sub_value",
        customer_email: "user@example.com",
        metadata: {
          hashedSub: "hashed_sub_value",
          bundleId: "resident-pro",
        },
        ...overrides,
      },
    },
  };
}

export function buildActivityChargeSessionPayload(overrides = {}) {
  return {
    id: "evt_test_activity_charge",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_activity_charge",
        mode: "payment",
        customer: "cus_test_activity",
        customer_email: "user@example.com",
        amount_total: 6135,
        currency: "gbp",
        payment_intent: "pi_test_activity_charge",
        metadata: {
          hashedSub: "hashed_sub_value",
          activityId: "file-confirmation-statement",
          subjectKey: "00000007#2026-01-01",
        },
        ...overrides,
      },
    },
  };
}
