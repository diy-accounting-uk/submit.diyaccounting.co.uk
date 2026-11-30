// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeAll, afterAll } from "vitest";
import { startStripeSimulator } from "@app/test-support/stripeSimulator.js";

const PROTO = "__proto__";

describe("test-support/stripeSimulator", () => {
  let server;
  let base;
  const state = { accounts: {}, transfers: [] };

  beforeAll(async () => {
    server = await startStripeSimulator(0, { state });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const call = (method, path, form) =>
    fetch(`${base}${path}`, {
      method,
      headers: form ? { "Content-Type": "application/x-www-form-urlencoded" } : {},
      body: form ? new URLSearchParams(form).toString() : undefined,
    }).then(async (response) => ({ status: response.status, body: await response.json() }));

  test("a request that names the id __proto__ leaves Object.prototype unchanged and answers as for any id", async () => {
    const prototypeKeys = Object.getOwnPropertyNames(Object.prototype).sort();

    const closed = await call("POST", `/v1/disputes/${PROTO}/close`);
    const updated = await call("POST", `/v1/disputes/${PROTO}`, { submit: "true" });
    const cancelled = await call("DELETE", `/v1/subscriptions/${PROTO}`);
    const subscription = await call("GET", `/v1/subscriptions/${PROTO}`);
    const transaction = await call("POST", `/v1/customers/${PROTO}/balance_transactions`, { amount: "-500", currency: "gbp" });
    const customer = await call("GET", `/v1/customers/${PROTO}`);
    const account = await call("GET", `/v1/accounts/${PROTO}`);
    const paymentIntent = await call("GET", `/v1/payment_intents/${PROTO}`);
    const charge = await call("GET", `/v1/charges/${PROTO}`);
    const invoice = await call("GET", `/v1/invoices/${PROTO}`);

    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(prototypeKeys);
    expect({}.status).toBeUndefined();
    expect({}.balance).toBeUndefined();
    expect(closed.body).toMatchObject({ id: PROTO, object: "dispute", status: "lost" });
    expect(updated.body.evidence_details.submission_count).toBe(1);
    expect(cancelled.body).toEqual({ id: PROTO, object: "subscription", status: "canceled" });
    expect(subscription.body).toMatchObject({ id: PROTO, status: "canceled" });
    expect(transaction.body).toMatchObject({ amount: -500, ending_balance: -500, customer: PROTO });
    expect(customer.body).toEqual({ id: PROTO, object: "customer", balance: -500 });
    expect(account.body).toMatchObject({ id: PROTO, object: "account", country: "GB" });
    expect([paymentIntent.status, charge.status, invoice.status]).toEqual([404, 404, 404]);
  });

  test("a Checkout Session create refuses payment_method_types and keeps allowed_payment_method_types", async () => {
    const refused = await call("POST", "/v1/checkout/sessions", { "mode": "payment", "payment_method_types[0]": "card" });
    const created = await call("POST", "/v1/checkout/sessions", { "mode": "payment", "allowed_payment_method_types[0]": "card" });

    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatchObject({ type: "invalid_request_error", param: "payment_method_types" });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({ object: "checkout.session", mode: "payment", allowed_payment_method_types: ["card"] });
  });

  test("a store a caller replaces after the start is kept without a prototype too", async () => {
    state.subscriptions = {};

    await call("DELETE", `/v1/subscriptions/${PROTO}`);

    expect(Object.getPrototypeOf(state.subscriptions)).toBeNull();
    expect({}.status).toBeUndefined();
  });
});
