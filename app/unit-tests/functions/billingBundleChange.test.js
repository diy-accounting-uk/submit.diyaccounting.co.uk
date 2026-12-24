// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/billingBundleChange.test.js
// A change to a bundle that includes one the person pays for, from the checkout request to the
// webhook events that follow it, over bundle and subscription records kept in memory.

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildEventWithToken, makeIdToken } from "@app/test-helpers/eventBuilders.js";
import { buildCheckoutSessionPayload, buildWebhookEvent } from "./billingWebhookEvents.js";

let bundles;
let records;
let subscriptions;
let invoices;
let balanceTransactions;
// The paid invoices of a subscription, newest first, the charge of each payment and the disputes of each charge.
let payments;
let charges;
let disputes;
// A test that stops the function once, before the bundle update that this matches.
let stopBefore;
// Work that another delivery does just before this one writes the grant.
let beforeGrant;
const stripe = {
  webhooks: { constructEvent: (body) => JSON.parse(body) },
  invoices: {
    retrieve: vi.fn(async (id) => invoices[id]),
    list: vi.fn(async ({ subscription }) => ({ data: payments[subscription] ?? [] })),
  },
  invoicePayments: {
    list: vi.fn(async ({ invoice }) => ({ data: [{ payment: { type: "payment_intent", payment_intent: `pi_${invoice}` } }] })),
  },
  paymentIntents: { retrieve: vi.fn(async (id) => ({ id, latest_charge: charges[id] ?? null })) },
  disputes: { list: vi.fn(async ({ charge }) => ({ data: disputes[charge] ?? [] })) },
  checkout: { sessions: { create: vi.fn() } },
  billingPortal: { sessions: { create: vi.fn() } },
  customers: { createBalanceTransaction: vi.fn(), listBalanceTransactions: vi.fn() },
  subscriptions: { retrieve: vi.fn(), update: vi.fn(), cancel: vi.fn() },
};
vi.mock("@app/lib/stripeClient.js", () => ({ getStripeClient: async () => stripe }));

const stored = (bundleId) => bundles.find((b) => b.bundleId === bundleId);
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  BUNDLE_MISSING: "bundle-missing",
  getUserBundles: async () => bundles,
  getBundlesByHashedSub: async () => bundles.map((b) => ({ ...b })),
  putBundleByHashedSub: async (hashedSub, bundle, { unlessGrantedBy } = {}) => {
    const other = beforeGrant;
    beforeGrant = null;
    await other?.();
    if (unlessGrantedBy && stored(bundle.bundleId)?.stripeSubscriptionId === unlessGrantedBy) return { stored: false };
    bundles = [...bundles.filter((b) => b.bundleId !== bundle.bundleId), { createdAt: new Date().toISOString(), ...bundle }];
  },
  updateBundleSubscriptionFields: async (hashedSub, bundleId, fields) => {
    if (stopBefore?.(bundleId, fields)) {
      stopBefore = null;
      throw new Error("the function stopped");
    }
    if (!stored(bundleId)) return { updated: false, reason: "bundle-missing" };
    Object.assign(stored(bundleId), fields);
    return { updated: true };
  },
  resetTokensByHashedSub: async (hashedSub, bundleId, tokensGranted) => {
    Object.assign(stored(bundleId), { tokensGranted, tokensConsumed: 0 });
    return { updated: true };
  },
}));
vi.mock("@app/data/dynamoDbSubscriptionRepository.js", () => ({
  getSubscription: async (pk) => (records[pk] ? { ...records[pk] } : null),
  putSubscription: async (record) => {
    records[record.pk] = record;
  },
  updateSubscription: async (pk, fields, { whileBundleId } = {}) => {
    if (whileBundleId && records[pk]?.bundleId !== whileBundleId) return { updated: false };
    records[pk] = { ...records[pk], ...fields };
    return { updated: true };
  },
}));
vi.mock("@app/services/diyaGlLapse.js", () => ({
  lapseBooksUnlessEntitled: vi.fn(),
  restorePracticeClientBooks: vi.fn(),
  restoreResidentBooks: vi.fn(),
}));
vi.mock("@app/services/commissionLedger.js", () => ({ accrueCommission: vi.fn(), reverseCommissionForCharge: vi.fn() }));
vi.mock("@app/lib/customerEmailRequest.js", () => ({ requestCustomerEmail: vi.fn() }));
const mockPublish = vi.fn();
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({
  ...(await importOriginal()),
  publishActivityEvent: (...args) => mockPublish(...args),
}));
let portal;
vi.mock("@app/services/productCatalog.js", async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, loadCatalogFromRoot: () => ({ ...original.loadCatalogFromRoot(), stripePortal: portal }) };
});

import { ingestHandler as checkout } from "@app/functions/billing/billingCheckoutPost.js";
import { requestCustomerEmail } from "@app/lib/customerEmailRequest.js";
import { subscriptionStanding } from "@app/services/filingFeeGate.js";
import { feeGateSettings } from "@app/services/filingFeeSettings.js";
import { ingestHandler as webhook } from "@app/functions/billing/billingWebhookPost.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PERIOD_END = 1830000000;
const seconds = (iso) => Date.parse(iso) / 1000;

function subscriptionOf(id, bundleId, { status = "active", customer = `cus_${id}`, end = PERIOD_END, ...rest } = {}) {
  return {
    id,
    status,
    customer,
    cancel_at_period_end: false,
    items: {
      data: [
        { id: `si_${id}`, current_period_start: 1800000000, current_period_end: end, price: { metadata: { bundleId }, product: "prod_1" } },
      ],
    },
    ...rest,
  };
}

function holds(bundleId, id, bundleFields = {}, subscriptionFields = {}) {
  bundles.push({
    bundleId,
    allocated: true,
    stripeSubscriptionId: id,
    stripeCustomerId: `cus_${id}`,
    subscriptionStatus: "active",
    expiry: new Date(PERIOD_END * 1000).toISOString(),
    tokensGranted: 100,
    tokensConsumed: 40,
    createdAt: "2026-01-05T00:00:00.000Z",
    ...bundleFields,
  });
  records[`stripe#${id}`] = { pk: `stripe#${id}`, hashedSub: "person", bundleId, actor: "customer", status: "active" };
  subscriptions[id] = subscriptionOf(id, bundleId, subscriptionFields);
}

const move = async (customer, transaction) => {
  balanceTransactions.unshift({ customer, ...transaction });
};
const send = (type, object) => webhook(buildWebhookEvent({ id: "evt_1", type, livemode: true, data: { object } }));
const invoiceFor = (id, reason) => ({ id: "in_change", billing_reason: reason, parent: { subscription_details: { subscription: id } } });
const buy = (body) =>
  checkout({ ...buildEventWithToken(makeIdToken("person-sub", { email: "user@example.com" })), body: JSON.stringify(body) });

const hasAccess = (bundleId) => Boolean(stored(bundleId)) && seconds(stored(bundleId).expiry) * 1000 > Date.now();
const changesPublished = () => mockPublish.mock.calls.filter(([event]) => event.event === "subscription-changed");

beforeEach(() => {
  vi.clearAllMocks();
  bundles = [];
  records = {};
  subscriptions = {};
  invoices = {};
  beforeGrant = null;
  balanceTransactions = [];
  payments = {};
  charges = {};
  disputes = {};
  stripe.customers.createBalanceTransaction.mockReset().mockImplementation(move);
  stripe.customers.listBalanceTransactions.mockImplementation(async (customer) => ({
    data: balanceTransactions.filter((transaction) => transaction.customer === customer),
  }));
  stopBefore = null;
  portal = { test: "bpc_test", live: "bpc_live" };
  stripe.subscriptions.retrieve.mockImplementation(async (id) => structuredClone(subscriptions[id]));
  stripe.subscriptions.cancel.mockImplementation(async (id) => {
    subscriptions[id] = { ...subscriptions[id], status: "canceled", latest_invoice: `in_final_${id}` };
    return structuredClone(subscriptions[id]);
  });
  stripe.checkout.sessions.create.mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/new" });
  stripe.billingPortal.sessions.create.mockResolvedValue({ url: "https://billing.stripe.com/change" });
  vi.stubEnv("ENVIRONMENT_NAME", "test");
  vi.stubEnv("STRIPE_PRICE_ID_RESIDENT_PRO_YEAR", "price_pro_year");
  vi.stubEnv("STRIPE_PRICE_ID_RESIDENT_PRO_MONTH", "price_pro_month");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
  vi.stubEnv("DIY_SUBMIT_BASE_URL", "https://site.example/");
  vi.stubEnv("USER_SUB_HASH_SALT", '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}');
});

afterEach(() => vi.unstubAllEnvs());

describe("the purchase of a bundle that includes one the person pays for", () => {
  test.each([
    ["annual", "price_pro_year"],
    ["monthly", "price_pro_month"],
  ])("opens the change of that subscription at Stripe, and no second subscription (%s)", async (interval, price) => {
    holds("resident-vat", "sub_vat");

    const result = await buy({ bundleId: "resident-pro", interval });

    expect(JSON.parse(result.body).checkoutUrl).toBe("https://billing.stripe.com/change");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: "cus_sub_vat",
      configuration: "bpc_live",
      return_url: "https://site.example/bundles.html?checkout=canceled",
      flow_data: {
        type: "subscription_update_confirm",
        subscription_update_confirm: { subscription: "sub_vat", items: [{ id: "si_sub_vat", price, quantity: 1 }] },
        after_completion: { type: "redirect", redirect: { return_url: "https://site.example/bundles.html?checkout=success" } },
      },
    });
  });

  test("is an ordinary checkout for a person whose included subscription is over", async () => {
    holds("resident-vat", "sub_vat", {}, { status: "canceled" });
    const result = await buy({ bundleId: "resident-pro" });
    expect(JSON.parse(result.body).checkoutUrl).toBe("https://checkout.stripe.com/new");
  });

  test("is an ordinary checkout for a person whose included bundle came from a pass", async () => {
    bundles.push({ bundleId: "resident-vat", allocated: true });
    const result = await buy({ bundleId: "resident-pro" });
    expect(JSON.parse(result.body).checkoutUrl).toBe("https://checkout.stripe.com/new");
  });

  test("is an ordinary checkout for a bundle that includes nothing the person has", async () => {
    vi.stubEnv("STRIPE_PRICE_ID_RESIDENT_LTD_YEAR", "price_ltd_year");
    holds("resident-vat", "sub_vat");
    await buy({ bundleId: "resident-ltd" });
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  test("is refused while a payment for the included bundle is due", async () => {
    holds("resident-vat", "sub_vat", {}, { status: "past_due" });
    const result = await buy({ bundleId: "resident-pro" });
    expect(result.statusCode).toBe(409);
    expect(JSON.parse(result.body).code).toBe("included-subscription-unpaid");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });

  describe("whose payment for the included bundle", () => {
    const PERIOD_START = 1800000000;
    const YEAR = 365 * 24 * 60 * 60;
    const paid = (invoiceId, created, charge) => {
      (payments.sub_vat ??= []).push({ id: invoiceId, created, amount_paid: 999 });
      charges[`pi_${invoiceId}`] = { id: `ch_${invoiceId}`, amount_refunded: 0, disputed: false, ...charge };
    };
    beforeEach(() => holds("resident-vat", "sub_vat"));

    test.each([
      ["was refunded", { refunded: true, amount_refunded: 999 }, []],
      ["was refunded in part", { amount_refunded: 200 }, []],
      ["is disputed", { disputed: true }, [{ status: "needs_response" }]],
      ["was lost to a dispute", { disputed: true }, [{ status: "lost" }]],
    ])("%s is refused, so that Stripe does not credit it as well", async (name, charge, itsDisputes) => {
      paid("in_1", PERIOD_START, charge);
      disputes.ch_in_1 = itsDisputes;
      const result = await buy({ bundleId: "resident-pro" });
      expect(result.statusCode).toBe(409);
      expect(JSON.parse(result.body).code).toBe("included-payment-returned");
      expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    test.each([
      ["was disputed and Submit kept it", () => paid("in_1", PERIOD_START, { disputed: true }), [{ status: "won" }]],
      [
        "was refunded in an earlier period, and a new one is paid",
        () => {
          paid("in_2", PERIOD_START, {});
          paid("in_1", PERIOD_START - YEAR, { refunded: true, amount_refunded: 999 });
        },
        [],
      ],
    ])("%s opens the change", async (name, pay, itsDisputes) => {
      pay();
      disputes.ch_in_1 = itsDisputes;
      expect(JSON.parse((await buy({ bundleId: "resident-pro" })).body).checkoutUrl).toBe("https://billing.stripe.com/change");
    });

    test("was refunded, and whose period began with a change that charged nothing, is refused", async () => {
      paid("in_1", PERIOD_START - YEAR / 2, { refunded: true, amount_refunded: 999 });
      payments.sub_vat.unshift({ id: "in_2", created: PERIOD_START, amount_paid: 0 });
      expect(JSON.parse((await buy({ bundleId: "resident-pro" })).body).code).toBe("included-payment-returned");
    });

    test("is refunded while Stripe's page is open still moves the person, and no second subscription is credited", async () => {
      holds("resident-ltd", "sub_ltd");
      payments.sub_ltd = [{ id: "in_ltd", created: PERIOD_START, amount_paid: 999 }];
      charges.pi_in_ltd = { id: "ch_in_ltd", refunded: true, amount_refunded: 999 };
      invoices.in_final_sub_ltd = { total: 999, currency: "gbp" };
      subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
      expect((await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat))).statusCode).toBe(200);
      expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_ltd", {}, { idempotencyKey: "bundle-change-cancel:sub_ltd" });
      expect(balanceTransactions).toEqual([]);
      expect(hasAccess("resident-ltd")).toBe(false);
    });
  });

  test("opens the change of a subscription that is set to end, and treats an error from Stripe as any other", async () => {
    holds("resident-vat", "sub_vat", {}, { cancel_at_period_end: true });
    expect(JSON.parse((await buy({ bundleId: "resident-pro" })).body).checkoutUrl).toBe("https://billing.stripe.com/change");
    stripe.billingPortal.sessions.create.mockRejectedValue(Object.assign(new Error("no"), { type: "StripeInvalidRequestError" }));
    expect((await buy({ bundleId: "resident-pro" })).statusCode).toBe(500);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  test("never falls back to a second subscription when the portal has no configuration", async () => {
    portal = { test: "", live: "" };
    holds("resident-vat", "sub_vat");
    const result = await buy({ bundleId: "resident-pro" });
    expect(result.statusCode).toBe(500);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  test("asks for no second payment when Stripe has made the change and the bundle has not moved yet", async () => {
    holds("resident-vat", "sub_vat");
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
    const result = await buy({ bundleId: "resident-pro" });
    expect(JSON.parse(result.body).checkoutUrl).toBe("https://site.example/bundles.html?checkout=success");
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
});

describe("the purchase of a bundle that the person already pays for", () => {
  test.each(["annual", "monthly"])("is refused, so that no second subscription bills for it (%s)", async (interval) => {
    holds("resident-pro", "sub_pro");
    const result = await buy({ bundleId: "resident-pro", interval });
    expect(result.statusCode).toBe(409);
    expect(JSON.parse(result.body).code).toBe("already-subscribed");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });

  test.each([
    ["is over", {}, { status: "canceled" }],
    ["is of Stripe's other mode", { qualifiers: { stripeTestMode: true } }, {}],
  ])("is an ordinary checkout when the subscription %s", async (name, bundleFields, subscriptionFields) => {
    holds("resident-pro", "sub_pro", bundleFields, subscriptionFields);
    expect(JSON.parse((await buy({ bundleId: "resident-pro" })).body).checkoutUrl).toBe("https://checkout.stripe.com/new");
  });
});

describe("the events after a change that is paid", () => {
  const changed = (fields) => {
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro", fields);
    return structuredClone(subscriptions.sub_vat);
  };

  test("grant the new bundle with its tokens and end the old one", async () => {
    holds("resident-vat", "sub_vat", { renewedAt: "2026-02-05T00:00:00.000Z" });

    const result = await send("customer.subscription.updated", changed());

    expect(result.statusCode).toBe(200);
    expect(stored("resident-pro")).toMatchObject({
      stripeSubscriptionId: "sub_vat",
      stripeCustomerId: "cus_sub_vat",
      subscriptionStatus: "active",
      tokensGranted: 100,
      tokensConsumed: 0,
      expiry: new Date(PERIOD_END * 1000).toISOString(),
      createdAt: "2026-01-05T00:00:00.000Z",
      renewedAt: "2026-02-05T00:00:00.000Z",
    });
    expect(hasAccess("resident-vat")).toBe(false);
    expect(stored("resident-vat")).toMatchObject({ subscriptionStatus: "canceled", stripeSubscriptionId: null });
    expect(records["stripe#sub_vat"]).toMatchObject({ bundleId: "resident-pro", previousBundleId: "resident-vat" });
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_vat", { metadata: { bundleId: "resident-pro" } });
  });

  describe("of a subscription that was set to end, which the change renews", () => {
    const setToEnd = () => {
      holds("resident-vat", "sub_vat", { cancelAtPeriodEnd: true }, { cancel_at_period_end: true });
      records["stripe#sub_vat"].cancelAtPeriodEnd = true;
      return structuredClone(subscriptions.sub_vat);
    };
    const expectNoEnd = () => {
      expect(stored("resident-pro")).toMatchObject({ cancelAtPeriodEnd: false, subscriptionStatus: "active" });
      expect(records["stripe#sub_vat"]).toMatchObject({ bundleId: "resident-pro", cancelAtPeriodEnd: false });
      expect(stored("resident-vat").cancelAtPeriodEnd).toBe(false);
      expect(hasAccess("resident-vat")).toBe(false);
    };

    test.each(["customer.subscription.updated", "invoice.paid"])("store the new bundle with no end set, on %s alone", async (type) => {
      setToEnd();
      const subscription = changed();
      await send(type, type === "invoice.paid" ? invoiceFor("sub_vat", "subscription_update") : subscription);
      expectNoEnd();
    });

    test("send no email and no notice of an ending, an older event that still says it ends included", async () => {
      const older = setToEnd();
      await send("customer.subscription.updated", changed());
      await send("invoice.paid", invoiceFor("sub_vat", "subscription_update"));
      await send("customer.subscription.updated", older);
      expectNoEnd();
      expect(requestCustomerEmail).not.toHaveBeenCalled();
      const events = mockPublish.mock.calls.map(([event]) => event.event);
      expect(events).toContain("subscription-changed");
      expect(events).not.toContain("subscription-cancellation-scheduled");
      expect(events).not.toContain("subscription-canceled");
    });
  });

  test("move the end of the period back as well as forward, for a change from a year to a month", async () => {
    holds("resident-vat", "sub_vat");
    records["stripe#sub_vat"].currentPeriodEnd = new Date(PERIOD_END * 1000).toISOString();
    await send("customer.subscription.updated", changed({ end: 1810000000 }));
    const end = new Date(1810000000 * 1000).toISOString();
    expect(stored("resident-pro").expiry).toBe(end);
    expect(records["stripe#sub_vat"].currentPeriodEnd).toBe(end);
  });

  test("do it once when the event is repeated: tokens that are used stay used", async () => {
    holds("resident-vat", "sub_vat");
    const event = changed();
    await send("customer.subscription.updated", event);
    stored("resident-pro").tokensConsumed = 7;

    await send("customer.subscription.updated", event);

    expect(stored("resident-pro").tokensConsumed).toBe(7);
    expect(changesPublished()).toHaveLength(1);
    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["the invoice before the subscription", ["invoice", "updated"]],
    ["the subscription before the invoice", ["updated", "invoice"]],
  ])("do it once in either order: %s", async (name, order) => {
    holds("resident-vat", "sub_vat");
    const event = changed();
    for (const kind of order) {
      const result = await (kind === "invoice"
        ? send("invoice.paid", invoiceFor("sub_vat", "subscription_update"))
        : send("customer.subscription.updated", event));
      expect(result.statusCode).toBe(200);
      stored("resident-pro").tokensConsumed += 3;
    }
    expect(stored("resident-pro").tokensConsumed).toBe(6);
    expect(hasAccess("resident-vat")).toBe(false);
    expect(changesPublished()).toHaveLength(1);
  });

  describe("a paid renewal", () => {
    const now = () => Math.floor(Date.now() / 1000);
    const renewal = (created) => ({ ...invoiceFor("sub_vat", "subscription_cycle"), id: `in_${created}`, created, amount_paid: 999 });
    beforeEach(async () => {
      holds("resident-vat", "sub_vat");
      await send("customer.subscription.updated", changed());
      stored("resident-pro").tokensConsumed = 30;
    });

    test("from before the change leaves the used tokens used", async () => {
      expect((await send("invoice.paid", renewal(now() - 86400))).statusCode).toBe(200);
      expect(stored("resident-pro").tokensConsumed).toBe(30);
      expect(stored("resident-pro").renewedAt).toBeTruthy();
    });

    test("after the change gives new tokens, and once when it is repeated", async () => {
      const next = renewal(now() + 86400);
      await send("invoice.paid", next);
      expect(stored("resident-pro").tokensConsumed).toBe(0);
      stored("resident-pro").tokensConsumed = 12;
      await send("invoice.paid", next);
      expect(stored("resident-pro").tokensConsumed).toBe(12);
    });
  });

  test("an older event that still names the old price does not bring the old bundle back", async () => {
    holds("resident-vat", "sub_vat");
    const older = structuredClone(subscriptions.sub_vat);
    await send("customer.subscription.updated", changed());

    await send("customer.subscription.updated", older);

    expect(records["stripe#sub_vat"].bundleId).toBe("resident-pro");
    expect(hasAccess("resident-pro")).toBe(true);
    expect(hasAccess("resident-vat")).toBe(false);
  });

  test("the first checkout's event, delivered again, does not bring the old bundle back", async () => {
    holds("resident-vat", "sub_vat");
    await send("customer.subscription.updated", changed());
    const { data } = buildCheckoutSessionPayload({
      subscription: "sub_vat",
      metadata: { hashedSub: "person", bundleId: "resident-vat" },
    });

    await send("checkout.session.completed", data.object);

    expect(records["stripe#sub_vat"].bundleId).toBe("resident-pro");
    expect(hasAccess("resident-vat")).toBe(false);
  });

  test("two events at once grant once and are announced once: a token used between the two stays used", async () => {
    holds("resident-vat", "sub_vat");
    const event = changed();
    beforeGrant = async () => {
      expect((await send("invoice.paid", invoiceFor("sub_vat", "subscription_update"))).statusCode).toBe(200);
      stored("resident-pro").tokensConsumed = 4;
    };

    expect((await send("customer.subscription.updated", event)).statusCode).toBe(200);

    expect(stored("resident-pro").tokensConsumed).toBe(4);
    expect(changesPublished()).toHaveLength(1);
    expect(hasAccess("resident-vat")).toBe(false);
  });

  describe("the first checkout's event, repeated", () => {
    const repeatCheckout = () => {
      const metadata = { hashedSub: "person", bundleId: "resident-vat" };
      return send("checkout.session.completed", buildCheckoutSessionPayload({ subscription: "sub_vat", metadata }).data.object);
    };

    test("between the change and its event ends the old bundle, and the change's event finds nothing to do", async () => {
      holds("resident-vat", "sub_vat", { createdAt: "2026-01-05T00:00:00.000Z" });
      const event = changed();

      expect((await repeatCheckout()).statusCode).toBe(200);
      await send("customer.subscription.updated", event);

      expect(hasAccess("resident-pro")).toBe(true);
      expect(hasAccess("resident-vat")).toBe(false);
      expect(stored("resident-pro").createdAt).toBe("2026-01-05T00:00:00.000Z");
      expect(changesPublished()).toHaveLength(1);
      expect(requestCustomerEmail).not.toHaveBeenCalled();
    });

    test("while the payment for the change is due grants nothing", async () => {
      holds("resident-vat", "sub_vat");
      changed({ status: "past_due" });
      await repeatCheckout();
      expect(stored("resident-pro")).toBeUndefined();
      expect(hasAccess("resident-vat")).toBe(true);
    });

    test("after the change leaves the used tokens used", async () => {
      holds("resident-vat", "sub_vat");
      await send("customer.subscription.updated", changed());
      stored("resident-pro").tokensConsumed = 9;
      await repeatCheckout();
      expect(stored("resident-pro").tokensConsumed).toBe(9);
      expect(records["stripe#sub_vat"].previousBundleId).toBe("resident-vat");
    });
  });

  test("a delivery that stopped part-way is finished by the next one", async () => {
    holds("resident-vat", "sub_vat");
    const event = changed();
    stripe.subscriptions.update.mockRejectedValueOnce(new Error("Stripe is away"));
    expect((await send("customer.subscription.updated", event)).statusCode).toBe(500);
    expect(hasAccess("resident-pro")).toBe(true);
    stored("resident-pro").tokensConsumed = 5;

    expect((await send("customer.subscription.updated", event)).statusCode).toBe(200);

    expect(records["stripe#sub_vat"].bundleId).toBe("resident-pro");
    expect(stored("resident-pro").tokensConsumed).toBe(5);
  });
});

describe("a changed bundle in the filing fee gate", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const daysAgo = (days) => new Date(Date.now() - days * DAY_MS).toISOString();
  const { seasonedDays } = feeGateSettings();

  test.each([
    ["seasoned by its age", { createdAt: daysAgo(seasonedDays + 1) }, true],
    ["seasoned by a renewal", { createdAt: daysAgo(1), renewedAt: daysAgo(0) }, true],
    ["still in its first days", { createdAt: daysAgo(seasonedDays - 1) }, false],
  ])("keeps the place of the old one: %s", async (name, dates, seasoned) => {
    holds("resident-vat", "sub_vat", dates);
    expect(subscriptionStanding(bundles)).toMatchObject({ subscribed: true, seasoned });
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");

    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));

    const standing = subscriptionStanding(bundles);
    expect(standing).toMatchObject({ subscribed: true, seasoned, subscriptionId: "sub_vat" });
    // The cooling-off runs from the bundle's own start, so a change neither ends it nor starts it again.
    expect(standing.bundle).toMatchObject({ bundleId: "resident-pro", createdAt: dates.createdAt });
  });
});

test("a change that stopped after the grant keeps the start of the subscription for the filing fee gate", async () => {
  const createdAt = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString();
  holds("resident-vat", "sub_vat", { createdAt });
  subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
  const event = structuredClone(subscriptions.sub_vat);
  stopBefore = (bundleId, fields) => bundleId === "resident-pro" && "createdAt" in fields;
  expect((await send("customer.subscription.updated", event)).statusCode).toBe(500);

  expect((await send("customer.subscription.updated", event)).statusCode).toBe(200);

  expect(stored("resident-pro").createdAt).toBe(createdAt);
  expect(subscriptionStanding(bundles)).toMatchObject({ seasoned: true });
});

describe("a person with two included subscriptions", () => {
  test("pays for neither after the change, and the other's unused part goes to the changed one's customer", async () => {
    holds("resident-vat", "sub_vat");
    holds("resident-ltd", "sub_ltd");
    invoices.in_final_sub_ltd = { total: -640, currency: "gbp" };
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
    const event = structuredClone(subscriptions.sub_vat);

    await send("customer.subscription.updated", event);
    await send("customer.subscription.updated", event);

    expect(stripe.subscriptions.cancel).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith(
      "sub_ltd",
      { prorate: true, invoice_now: true },
      { idempotencyKey: "bundle-change-cancel:sub_ltd" },
    );
    const moves = stripe.customers.createBalanceTransaction.mock.calls.map(([customer, { amount }]) => [customer, amount]);
    expect(moves).toEqual([
      ["cus_sub_vat", -640],
      ["cus_sub_ltd", 640],
    ]);
    expect(hasAccess("resident-ltd")).toBe(false);
    expect(hasAccess("resident-vat")).toBe(false);
    expect(hasAccess("resident-pro")).toBe(true);
  });

  test("the final invoice of the cancelled one, which only credits, does not bring its bundle back", async () => {
    holds("resident-vat", "sub_vat");
    holds("resident-ltd", "sub_ltd");
    invoices.in_final_sub_ltd = { total: -640, currency: "gbp" };
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));

    await send("invoice.paid", { ...invoiceFor("sub_ltd", "subscription_update"), total: -640, amount_paid: 0 });
    await send("customer.subscription.deleted", { ...subscriptions.sub_ltd, ended_at: 1800000000 });

    expect(hasAccess("resident-ltd")).toBe(false);
    expect(stored("resident-ltd")).toMatchObject({ stripeSubscriptionId: null, subscriptionStatus: "canceled" });
    expect(records["stripe#sub_ltd"].status).toBe("canceled");
    expect(mockPublish.mock.calls.map(([event]) => event.event)).not.toContain("subscription-renewed");
  });

  test.each([
    ["after both sides of the credit moved", () => {}],
    [
      "between the two sides",
      () => stripe.customers.createBalanceTransaction.mockImplementationOnce(move).mockRejectedValueOnce(new Error("stopped")),
    ],
  ])("the credit moves once when the function stops %s and the event comes again after Stripe forgets its keys", async (name, stop) => {
    holds("resident-vat", "sub_vat");
    holds("resident-ltd", "sub_ltd");
    invoices.in_final_sub_ltd = { total: -640, currency: "gbp" };
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
    const event = structuredClone(subscriptions.sub_vat);
    stop();
    stopBefore = (bundleId) => bundleId === "resident-ltd";
    expect((await send("customer.subscription.updated", event)).statusCode).toBe(500);
    stopBefore = null;

    expect((await send("customer.subscription.updated", event)).statusCode).toBe(200);

    expect(balanceTransactions.map(({ customer, amount }) => [customer, amount])).toEqual([
      ["cus_sub_ltd", 640],
      ["cus_sub_vat", -640],
    ]);
    expect(hasAccess("resident-ltd")).toBe(false);
  });

  describe("one of which Stripe cannot give", () => {
    const failing = (error) => {
      holds("resident-vat", "sub_vat");
      holds("resident-ltd", "sub_ltd");
      subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
      stripe.subscriptions.retrieve.mockImplementation(async (id) => {
        if (id === "sub_ltd") throw error;
        return structuredClone(subscriptions[id]);
      });
      return structuredClone(subscriptions.sub_vat);
    };

    test("moves the person all the same when Stripe has no such subscription, and later renewals work", async () => {
      const event = failing(Object.assign(new Error("No such subscription"), { code: "resource_missing" }));
      expect((await send("customer.subscription.updated", event)).statusCode).toBe(200);
      expect(records["stripe#sub_vat"].bundleId).toBe("resident-pro");
      expect(hasAccess("resident-ltd")).toBe(false);
      expect((await send("invoice.paid", invoiceFor("sub_vat", "subscription_cycle"))).statusCode).toBe(200);
    });

    test("waits for the next delivery when Stripe is away, so that no subscription goes on unseen", async () => {
      const event = failing(new Error("Stripe is away"));
      expect((await send("customer.subscription.updated", event)).statusCode).toBe(500);
      expect(stored("resident-ltd").stripeSubscriptionId).toBe("sub_ltd");
    });
  });

  test("a payment for an ended subscription still gives the period that it paid for", async () => {
    holds("resident-ltd", "sub_ltd", { expiry: "2026-01-01T00:00:00.000Z" }, { status: "canceled" });
    await send("invoice.paid", { ...invoiceFor("sub_ltd", "subscription_cycle"), total: 999, amount_paid: 999 });
    expect(hasAccess("resident-ltd")).toBe(true);
  });

  test("keeps the credit where it is when both subscriptions have one customer", async () => {
    holds("resident-vat", "sub_vat", {}, { customer: "cus_one" });
    holds("resident-ltd", "sub_ltd", {}, { customer: "cus_one" });
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro", { customer: "cus_one" });
    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));
    expect(stripe.subscriptions.cancel).toHaveBeenCalledTimes(1);
    expect(stripe.customers.createBalanceTransaction).not.toHaveBeenCalled();
  });
});

describe("a payment for the change that fails", () => {
  const expectOldBundleKept = () => {
    expect(hasAccess("resident-vat")).toBe(true);
    expect(stored("resident-vat")).toMatchObject({ subscriptionStatus: "active", tokensConsumed: 40, stripeSubscriptionId: "sub_vat" });
    expect(stored("resident-pro")).toBeUndefined();
    expect(records["stripe#sub_vat"].bundleId).toBe("resident-vat");
  };

  test("leaves the old bundle as it was when Stripe holds the change back", async () => {
    holds("resident-vat", "sub_vat");
    subscriptions.sub_vat.pending_update = { expires_at: 1800003600 };
    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));
    await send("invoice.payment_failed", invoiceFor("sub_vat", "subscription_update"));
    expectOldBundleKept();
  });

  test("leaves the old bundle as it was when Stripe makes the change with the payment still due", async () => {
    holds("resident-vat", "sub_vat");
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro", { status: "past_due" });
    await send("invoice.payment_failed", invoiceFor("sub_vat", "subscription_update"));
    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));
    expectOldBundleKept();
  });

  describe("in the hours after the card is declined, while Stripe holds the change", () => {
    const declined = async () => {
      holds("resident-vat", "sub_vat");
      const items = [{ id: "si_sub_vat", price: "price_pro_year" }];
      subscriptions.sub_vat.pending_update = { expires_at: 1800082800, subscription_items: items };
      await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));
      await send("invoice.payment_failed", invoiceFor("sub_vat", "subscription_update"));
    };

    test("a second press of the button opens the change of the same subscription again", async () => {
      await declined();
      const result = await buy({ bundleId: "resident-pro" });
      expect(JSON.parse(result.body).checkoutUrl).toBe("https://billing.stripe.com/change");
      const [{ flow_data: flow }] = stripe.billingPortal.sessions.create.mock.calls[0];
      expect(flow.subscription_update_confirm).toEqual({
        subscription: "sub_vat",
        items: [{ id: "si_sub_vat", price: "price_pro_year", quantity: 1 }],
      });
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
      expectOldBundleKept();
    });

    test("the end of the held change leaves the old bundle as it was", async () => {
      await declined();
      subscriptions.sub_vat.pending_update = null;
      for (const type of ["customer.subscription.pending_update_expired", "customer.subscription.updated"]) {
        expect((await send(type, structuredClone(subscriptions.sub_vat))).statusCode).toBe(200);
      }
      expectOldBundleKept();
      expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
      expect(changesPublished()).toHaveLength(0);
    });

    test("a payment made before the change ends moves the person to the new bundle", async () => {
      await declined();
      subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
      await send("invoice.paid", invoiceFor("sub_vat", "subscription_update"));
      expect(hasAccess("resident-pro")).toBe(true);
      expect(hasAccess("resident-vat")).toBe(false);
    });
  });

  test("a failed renewal that was paid before the change does not mark the new bundle past due", async () => {
    holds("resident-vat", "sub_vat");
    subscriptions.sub_vat = subscriptionOf("sub_vat", "resident-pro");
    await send("customer.subscription.updated", structuredClone(subscriptions.sub_vat));

    expect((await send("invoice.payment_failed", invoiceFor("sub_vat", "subscription_cycle"))).statusCode).toBe(200);

    expect(stored("resident-pro").subscriptionStatus).toBe("active");
    expect(records["stripe#sub_vat"].status).toBe("active");
    expect(mockPublish.mock.calls.map(([event]) => event.event)).not.toContain("payment-failed");
  });

  test("still marks a failed renewal as past due", async () => {
    holds("resident-vat", "sub_vat", {}, { status: "past_due" });
    await send("invoice.payment_failed", invoiceFor("sub_vat", "subscription_cycle"));
    expect(stored("resident-vat").subscriptionStatus).toBe("past_due");
  });
});
