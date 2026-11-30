// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-support/stripeSimulator.js

import express from "express";

/**
 * Lightweight Express server implementing minimal Stripe API for local testing.
 * Returns realistic Stripe object shapes with metadata passthrough.
 *
 * `state.accounts` maps a Connect account id to fields that replace the default account read;
 * `state.transfers` collects the transfers created, each with the idempotency key it came with.
 * `state.invoices` maps an invoice id to the expanded invoice a retrieve answers with.
 * `state.customers` maps a customer id to `{ balance, transactions }`; balance transactions move the balance
 * (a negative amount is credit) and a repeated idempotency key answers the first transaction.
 * `state.subscriptions` maps a subscription id to fields that replace the default subscription read,
 * such as an expanded `default_payment_method`; a cancel sets its status to canceled.
 * `state.checkoutSessions` collects the checkout sessions created; a list by `payment_intent`, the
 * customer's email, `customer` or `status` reads them, and an expire sets the status expired.
 * `state.paymentIntents` maps a payment intent id to the payment intent a retrieve answers with, its
 * `latest_charge` expanded; `state.charges` maps a charge id to its charge.
 * `state.invoicePayments` collects `{ payment_intent, invoice }` pairs; a list by payment reads them.
 * `state.refunds` collects the refunds created, each with the idempotency key it came with; a repeated
 * key answers the first refund, and a refund marks the payment intent's charge refunded.
 * `state.disputes` maps a dispute id to the dispute; a close sets status lost, an update records the
 * evidence and its submission.
 */
// The stores keyed by an id a request names hold no prototype, so an id such as __proto__ names an
// entry of its own and never Object.prototype. A caller may set or replace a store at any time, so
// each read and write takes it through keyedStore.
function keyedStore(state, name) {
  if (!state[name]) state[name] = Object.create(null);
  else if (Object.getPrototypeOf(state[name]) !== null) Object.setPrototypeOf(state[name], null);
  return state[name];
}

function createStripeSimulator({ state = { accounts: {}, transfers: [] } } = {}) {
  const app = express();
  app.locals.stripeState = state;
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // POST /v1/checkout/sessions
  let sessionCount = 0;
  app.post("/v1/checkout/sessions", (req, res) => {
    // Stripe refuses payment_method_types on a Checkout Session create; allowed_payment_method_types
    // limits the session to the methods it names.
    if (req.body.payment_method_types !== undefined) {
      res.status(400).json({
        error: {
          type: "invalid_request_error",
          param: "payment_method_types",
          message:
            "The `payment_method_types` parameter is no longer supported when creating a Checkout Session. To limit this session to specific payment methods (for example, card only), use `allowed_payment_method_types`.",
        },
      });
      return;
    }
    sessionCount += 1;
    const sessionId = `cs_test_${Date.now()}_${sessionCount}`;
    const session = {
      id: sessionId,
      object: "checkout.session",
      url: "https://checkout.stripe.com/pay/" + sessionId,
      status: "open",
      mode: req.body.mode || "subscription",
      customer_email: req.body.customer_email || null,
      metadata: req.body.metadata || {},
      allowed_payment_method_types: req.body.allowed_payment_method_types ?? null,
      payment_intent: null,
    };
    state.checkoutSessions ??= [];
    state.checkoutSessions.push(session);
    res.json(session);
  });

  // GET /v1/checkout/sessions, by payment_intent, customer_details[email], customer and status
  app.get("/v1/checkout/sessions", (req, res) => {
    const email = req.query["customer_details[email]"];
    const data = (state.checkoutSessions ?? []).filter(
      (session) =>
        (!req.query.payment_intent || session.payment_intent === req.query.payment_intent) &&
        (!email || session.customer_email === email) &&
        (!req.query.customer || session.customer === req.query.customer) &&
        (!req.query.status || session.status === req.query.status),
    );
    res.json({ object: "list", data, has_more: false });
  });

  // POST /v1/checkout/sessions/:id/expire
  app.post("/v1/checkout/sessions/:id/expire", (req, res) => {
    const session = (state.checkoutSessions ?? []).find((entry) => entry.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such checkout session" } });
      return;
    }
    session.status = "expired";
    res.json(session);
  });

  // GET /v1/customers, by email: no customer is listed, since Checkout here makes none
  app.get("/v1/customers", (req, res) => {
    res.json({ object: "list", data: [], has_more: false });
  });

  // GET /v1/payment_intents/:id
  app.get("/v1/payment_intents/:id", (req, res) => {
    const paymentIntent = keyedStore(state, "paymentIntents")[req.params.id];
    if (!paymentIntent) {
      res.status(404).json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such payment_intent" } });
      return;
    }
    res.json({ object: "payment_intent", ...paymentIntent });
  });

  // GET /v1/charges/:id
  app.get("/v1/charges/:id", (req, res) => {
    const charge = keyedStore(state, "charges")[req.params.id];
    if (!charge) {
      res.status(404).json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such charge" } });
      return;
    }
    res.json({ object: "charge", ...charge });
  });

  // GET /v1/invoice_payments
  app.get("/v1/invoice_payments", (req, res) => {
    // Stripe sends payment[payment_intent]; Express's default query parser keeps the bracketed name.
    const paymentIntent = req.query["payment[payment_intent]"] ?? req.query.payment?.payment_intent;
    const data = (state.invoicePayments ?? [])
      .filter((entry) => !paymentIntent || entry.payment_intent === paymentIntent)
      .map((entry) => ({
        object: "invoice_payment",
        invoice: entry.invoice,
        payment: { type: "payment_intent", payment_intent: entry.payment_intent },
      }));
    res.json({ object: "list", data, has_more: false });
  });

  // POST /v1/refunds
  app.post("/v1/refunds", (req, res) => {
    state.refunds ??= [];
    const idempotencyKey = req.get("Idempotency-Key") || null;
    const earlier = idempotencyKey ? state.refunds.find((refund) => refund.idempotencyKey === idempotencyKey) : null;
    if (earlier) {
      res.json(earlier.refund);
      return;
    }
    const refund = {
      id: `re_test_${state.refunds.length + 1}`,
      object: "refund",
      payment_intent: req.body.payment_intent,
      status: "succeeded",
      metadata: req.body.metadata || {},
    };
    state.refunds.push({ idempotencyKey, refund });
    const charge = keyedStore(state, "paymentIntents")[req.body.payment_intent]?.latest_charge;
    if (charge && typeof charge === "object") charge.refunded = true;
    res.json(refund);
  });

  function disputeOf(id) {
    const disputes = keyedStore(state, "disputes");
    disputes[id] ??= { id, object: "dispute", status: "needs_response", evidence_details: { submission_count: 0 } };
    return disputes[id];
  }

  // GET /v1/disputes/:id
  app.get("/v1/disputes/:id", (req, res) => {
    res.json(disputeOf(req.params.id));
  });

  // POST /v1/disputes/:id/close
  app.post("/v1/disputes/:id/close", (req, res) => {
    const dispute = disputeOf(req.params.id);
    dispute.status = "lost";
    res.json(dispute);
  });

  // POST /v1/disputes/:id
  app.post("/v1/disputes/:id", (req, res) => {
    const dispute = disputeOf(req.params.id);
    dispute.evidence = req.body.evidence || {};
    if (String(req.body.submit) === "true") dispute.evidence_details.submission_count += 1;
    res.json(dispute);
  });

  // DELETE /v1/subscriptions/:id
  app.delete("/v1/subscriptions/:id", (req, res) => {
    const subscriptions = keyedStore(state, "subscriptions");
    subscriptions[req.params.id] = { ...(subscriptions[req.params.id] ?? {}), status: "canceled" };
    res.json({ id: req.params.id, object: "subscription", status: "canceled" });
  });

  // GET /v1/subscriptions/:id
  app.get("/v1/subscriptions/:id", (req, res) => {
    res.json({
      id: req.params.id,
      object: "subscription",
      status: "active",
      current_period_start: Math.floor(Date.now() / 1000),
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      items: {
        data: [
          {
            id: "si_test_" + Date.now(),
            price: { id: "price_test_001", unit_amount: 999, currency: "gbp" },
          },
        ],
      },
      metadata: {},
      ...(keyedStore(state, "subscriptions")[req.params.id] ?? {}),
    });
  });

  // GET /v1/subscriptions
  app.get("/v1/subscriptions", (req, res) => {
    res.json({
      object: "list",
      data: [],
      has_more: false,
    });
  });

  // POST /v1/billing_portal/sessions
  app.post("/v1/billing_portal/sessions", (req, res) => {
    const portalId = "bps_test_" + Date.now();
    res.json({
      id: portalId,
      object: "billing_portal.session",
      url: "https://billing.stripe.com/session/" + portalId,
      customer: req.body.customer || "cus_test_000",
    });
  });

  // POST /v1/accounts
  app.post("/v1/accounts", (req, res) => {
    res.json({
      id: "acct_test_" + Date.now(),
      object: "account",
      country: req.body.country || "GB",
      details_submitted: false,
      capabilities: { transfers: "inactive" },
      metadata: req.body.metadata || {},
    });
  });

  // GET /v1/accounts/:id
  app.get("/v1/accounts/:id", (req, res) => {
    res.json({
      id: req.params.id,
      object: "account",
      country: "GB",
      details_submitted: true,
      capabilities: { transfers: "active" },
      metadata: {},
      ...(keyedStore(state, "accounts")[req.params.id] || {}),
    });
  });

  // POST /v1/transfers (a repeated idempotency key answers the first transfer, or 400 when the parameters differ)
  app.post("/v1/transfers", (req, res) => {
    const idempotencyKey = req.get("Idempotency-Key") || null;
    const params = {
      amount: Number(req.body.amount),
      currency: req.body.currency,
      destination: req.body.destination,
      transfer_group: req.body.transfer_group || null,
    };
    const earlier = idempotencyKey ? state.transfers.find((transfer) => transfer.idempotencyKey === idempotencyKey) : null;
    if (earlier) {
      const same = Object.entries(params).every(([name, value]) => earlier.transfer[name] === value);
      if (!same) {
        res.status(400).json({
          error: { type: "idempotency_error", message: "Keys for idempotent requests can only be used with the same parameters" },
        });
        return;
      }
      res.json(earlier.transfer);
      return;
    }
    const transfer = {
      id: `tr_test_${state.transfers.length + 1}`,
      object: "transfer",
      ...params,
      created: Math.floor(Date.now() / 1000),
      metadata: req.body.metadata || {},
    };
    state.transfers.push({ idempotencyKey, transfer });
    res.json(transfer);
  });

  // GET /v1/transfers
  app.get("/v1/transfers", (req, res) => {
    const data = state.transfers
      .map(({ transfer }) => transfer)
      .filter((transfer) => !req.query.destination || transfer.destination === req.query.destination)
      .filter((transfer) => !req.query.transfer_group || transfer.transfer_group === req.query.transfer_group);
    res.json({ object: "list", data, has_more: false });
  });

  // GET /v1/invoices/:id
  app.get("/v1/invoices/:id", (req, res) => {
    const invoice = keyedStore(state, "invoices")[req.params.id];
    if (!invoice) {
      res.status(404).json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such invoice" } });
      return;
    }
    res.json({ object: "invoice", ...invoice });
  });

  function customerOf(id) {
    const customers = keyedStore(state, "customers");
    customers[id] ??= { balance: 0, transactions: [] };
    return customers[id];
  }

  // GET /v1/customers/:id
  app.get("/v1/customers/:id", (req, res) => {
    res.json({ id: req.params.id, object: "customer", balance: customerOf(req.params.id).balance });
  });

  // GET /v1/customers/:id/balance_transactions
  app.get("/v1/customers/:id/balance_transactions", (req, res) => {
    res.json({ object: "list", data: customerOf(req.params.id).transactions.map(({ transaction }) => transaction), has_more: false });
  });

  // POST /v1/customers/:id/balance_transactions
  app.post("/v1/customers/:id/balance_transactions", (req, res) => {
    const customer = customerOf(req.params.id);
    const idempotencyKey = req.get("Idempotency-Key") || null;
    const earlier = idempotencyKey ? customer.transactions.find((entry) => entry.idempotencyKey === idempotencyKey) : null;
    if (earlier) {
      res.json(earlier.transaction);
      return;
    }
    const amount = Number(req.body.amount);
    customer.balance += amount;
    const transaction = {
      id: `cbtxn_test_${customer.transactions.length + 1}`,
      object: "customer_balance_transaction",
      amount,
      currency: req.body.currency,
      customer: req.params.id,
      description: req.body.description || null,
      ending_balance: customer.balance,
      metadata: req.body.metadata || {},
    };
    customer.transactions.push({ idempotencyKey, transaction });
    res.json(transaction);
  });

  // POST /v1/account_links
  app.post("/v1/account_links", (req, res) => {
    res.json({
      object: "account_link",
      url: "https://connect.stripe.com/setup/e/" + (req.body.account || "acct_test_000"),
      created: Math.floor(Date.now() / 1000),
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });
  });

  return app;
}

/**
 * Start the Stripe simulator on the given port.
 * @param {number} port
 * @param {{ state?: { accounts: object, transfers: Array } }} options
 * @returns {Promise<import('http').Server>}
 */
export function startStripeSimulator(port = 12111, options = {}) {
  const app = createStripeSimulator(options);
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Stripe simulator listening on http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}
