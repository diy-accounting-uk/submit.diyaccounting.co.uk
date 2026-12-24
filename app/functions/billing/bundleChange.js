// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/billing/bundleChange.js
// A purchase of a bundle that includes one the person already pays for is a change of that
// subscription's price, never a second subscription. Stripe's portal shows the change, takes the
// payment and applies it; the webhook then moves the bundle records.

import { createLogger } from "../../lib/logger.js";
import { subscriptionPeriod } from "../../lib/stripeSubscriptionPeriod.js";
import { includedBundleIds } from "../../../web/public/lib/services/catalogue-aggregates.js";

const logger = createLogger({ source: "app/functions/billing/bundleChange.js" });

const PAID_UP = new Set(["active", "trialing"]);
const OVER = new Set(["canceled", "incomplete_expired"]);

export const INCLUDED_SUBSCRIPTION_UNPAID = "included-subscription-unpaid";
export const INCLUDED_PAYMENT_RETURNED = "included-payment-returned";
export const ALREADY_SUBSCRIBED = "already-subscribed";

export const isPaidUp = (subscription) => PAID_UP.has(subscription.status);
export const isOver = (subscription) => OVER.has(subscription.status);

const DAY_SECONDS = 24 * 60 * 60;
// A dispute that ended for Submit: the money stayed.
const DISPUTE_CLEARED = new Set(["won", "warning_closed"]);

const idOf = (value) => (typeof value === "string" ? value : (value?.id ?? null));

const isPaidInMode = (bundle, test) => Boolean(bundle.stripeSubscriptionId) && (bundle.qualifiers?.stripeTestMode === true) === test;

/**
 * The bundles that a person pays for by subscription and that a bundle includes, in the catalogue's order.
 * @param {object} catalog
 * @param {string} bundleId - the bundle that includes them
 * @param {object[]} bundles - the person's bundle items
 * @param {{test: boolean}} mode - only subscriptions of this Stripe mode
 */
export function includedPaidBundles(catalog, bundleId, bundles, { test }) {
  return includedBundleIds(catalog, bundleId)
    .map((id) => (bundles ?? []).find((bundle) => bundle.bundleId === id && bundle.stripeSubscriptionId))
    .filter((bundle) => bundle && isPaidInMode(bundle, test));
}

/**
 * The subscription bundle that a Stripe subscription's price sells, or null when its price names
 * none of the catalogue's. infra/stripe/portal-config.js lets a change reach only a price that names one.
 */
export function bundleIdOfSubscription(catalog, subscription) {
  const named = subscription?.items?.data?.[0]?.price?.metadata?.bundleId;
  return (catalog.bundles ?? []).some((bundle) => bundle.id === named && bundle.allocation === "on-subscription") ? named : null;
}

async function isReturned(stripe, charge) {
  if (charge.refunded || charge.amount_refunded > 0) return true;
  if (!charge.disputed) return false;
  const { data } = await stripe.disputes.list({ charge: charge.id });
  return data.some(({ status }) => !DISPUTE_CLEARED.has(status));
}

/**
 * Whether a payment for the subscription's present period was refunded or is disputed. Stripe credits the unused part
 * of a period all the same, so the person would have that money twice. The next payment starts a period without it.
 */
async function hasReturnedPayment(stripe, subscription) {
  const { data } = await stripe.invoices.list({ subscription: subscription.id, status: "paid", limit: 20 });
  const paid = data.filter((invoice) => invoice.amount_paid > 0);
  const { start } = subscriptionPeriod(subscription);
  const ofPeriod = paid.filter((invoice) => invoice.created >= start - DAY_SECONDS);
  // A change to a shorter interval starts a period that an older payment's credit pays for.
  for (const invoice of ofPeriod.length > 0 ? ofPeriod : paid.slice(0, 1)) {
    const payments = await stripe.invoicePayments.list({ invoice: invoice.id, limit: 10 });
    for (const paymentIntentId of payments.data.map(({ payment }) => idOf(payment?.payment_intent)).filter(Boolean)) {
      const { latest_charge: charge } = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
      if (charge && (await isReturned(stripe, charge))) return true;
    }
  }
  return false;
}

/**
 * Whether a person already pays for this very bundle. A page that was open before the purchase still offers it, and a
 * second subscription would take the bundle's one place while the first goes on charging.
 */
async function isSubscribedTo({ stripe, bundleId, bundles, test }) {
  const held = (bundles ?? []).find((bundle) => bundle.bundleId === bundleId && isPaidInMode(bundle, test));
  return Boolean(held) && isPaidUp(await stripe.subscriptions.retrieve(held.stripeSubscriptionId));
}

/**
 * Opens Stripe's page for the change of the first included subscription to the new price.
 * @returns {Promise<null | {url: string} | {alreadyChanged: true} | {refusedCode: string}>} null when the person pays for no included bundle
 */
export async function openBundleChange({ stripe, catalog, bundleId, bundles, priceId, test, successUrl, cancelUrl }) {
  if (await isSubscribedTo({ stripe, bundleId, bundles, test })) return { refusedCode: ALREADY_SUBSCRIBED };
  const subscriptions = [];
  for (const held of includedPaidBundles(catalog, bundleId, bundles, { test })) {
    const subscription = await stripe.subscriptions.retrieve(held.stripeSubscriptionId);
    if (!isOver(subscription)) subscriptions.push(subscription);
  }
  if (subscriptions.length === 0) return null;
  // Stripe credits the unused part of a period whether or not it was paid for.
  if (!subscriptions.every(isPaidUp)) return { refusedCode: INCLUDED_SUBSCRIPTION_UNPAID };

  const [subscription] = subscriptions;
  const [item] = subscription.items.data;
  // Stripe has made the change and the webhook has not moved the bundle yet.
  if (bundleIdOfSubscription(catalog, subscription) === bundleId) return { alreadyChanged: true };

  const configuration = catalog.stripePortal?.[test ? "test" : "live"];
  for (const included of subscriptions) {
    if (await hasReturnedPayment(stripe, included)) return { refusedCode: INCLUDED_PAYMENT_RETURNED };
  }
  if (!configuration) throw new Error(`No Stripe portal configuration for ${test ? "test" : "live"} mode in the catalogue`);
  const session = await stripe.billingPortal.sessions.create({
    customer: idOf(subscription.customer),
    configuration,
    return_url: cancelUrl,
    flow_data: {
      type: "subscription_update_confirm",
      subscription_update_confirm: { subscription: subscription.id, items: [{ id: item.id, price: priceId, quantity: 1 }] },
      after_completion: { type: "redirect", redirect: { return_url: successUrl } },
    },
  });
  return { url: session.url };
}

// The subscription, or null when Stripe answers that there is none with this id. Any other failure throws.
async function retrieveKnown(stripe, subscriptionId) {
  try {
    return await stripe.subscriptions.retrieve(subscriptionId);
  } catch (error) {
    if (error.code !== "resource_missing") throw error;
    return null;
  }
}

/**
 * Cancels a further subscription that the changed one replaces and gives its unused part to the
 * customer of the changed one, whose next invoice Stripe takes it from. Each checkout makes its own
 * Stripe customer, and Stripe leaves the credit with the customer of the cancelled subscription.
 * The idempotency keys make two deliveries at once repeat nothing. Stripe forgets a key after a day and
 * sends an event for three, so a later delivery finds the move among the customer's transactions.
 */
export async function cancelReplacedSubscription({ stripe, subscriptionId, replacement }) {
  let subscription = await retrieveKnown(stripe, subscriptionId);
  if (!subscription) {
    logger.warn({ message: "Stripe does not know a replaced subscription, nothing to cancel", subscriptionId, replacedBy: replacement.id });
    return;
  }
  if (!isOver(subscription)) {
    const isCredited = isPaidUp(subscription) && !(await hasReturnedPayment(stripe, subscription));
    subscription = await stripe.subscriptions.cancel(subscriptionId, isCredited ? { prorate: true, invoice_now: true } : {}, {
      idempotencyKey: `bundle-change-cancel:${subscriptionId}`,
    });
  }
  const invoiceId = idOf(subscription.latest_invoice);
  const from = idOf(subscription.customer);
  const to = idOf(replacement.customer);
  if (!invoiceId || from === to) return;
  const { total, currency } = await stripe.invoices.retrieve(invoiceId);
  if (total >= 0) return;
  const move = async (customer, amount, side) => {
    const { data } = await stripe.customers.listBalanceTransactions(customer, { limit: 100 });
    if (data.some(({ metadata }) => metadata?.subscriptionId === subscriptionId && metadata.replacedBy === replacement.id)) return;
    await stripe.customers.createBalanceTransaction(
      customer,
      { amount, currency, description: "Unused part of a replaced subscription", metadata: { subscriptionId, replacedBy: replacement.id } },
      { idempotencyKey: `bundle-change-credit:${subscriptionId}:${side}` },
    );
  };
  await move(to, total, "to");
  await move(from, -total, "from");
}
