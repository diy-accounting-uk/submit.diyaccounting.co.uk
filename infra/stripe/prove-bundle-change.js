#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// infra/stripe/prove-bundle-change.js
//
// Proves in Stripe's test mode what the portal does with a change from Resident VAT to Resident
// Pro: a yearly one, a monthly one, one whose payment fails, and two of a subscription that is set to end. The portal's confirm button is
// pressed by a person, so the proof has three steps, with its state in target/.
//
//   node infra/stripe/prove-bundle-change.js prepare   makes the customers and prints the pages to confirm
//   node infra/stripe/prove-bundle-change.js check     reads the subscriptions and prints PASS, FAIL or NOT TRIED for each
//   node infra/stripe/prove-bundle-change.js cleanup   deletes the test customers, which cancels their subscriptions
//
// It reads ci's test key only, and refuses a key that is not a test key.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import Stripe from "stripe";

import { loadCatalogFromRoot } from "../../app/services/productCatalog.js";
import { openBundleChange } from "../../app/functions/billing/bundleChange.js";
import { cancelsAtPeriodEnd, subscriptionPeriod } from "../../app/lib/stripeSubscriptionPeriod.js";
import { getSecretValue, loadConfigFromRoot } from "./stripe-sync.js";

const STATE_PATH = "target/bundle-change-proof.json";
const RETURN_PAGE = "https://ci-submit.diyaccounting.co.uk/bundles.html";
const CASES = [
  { name: "yearly", interval: "YEAR", fails: false },
  { name: "monthly", interval: "MONTH", fails: false },
  { name: "failed payment", interval: "YEAR", fails: true },
  { name: "set to end", interval: "YEAR", fails: false, ending: true },
  { name: "set to end, monthly to yearly", interval: "MONTH", toInterval: "YEAR", fails: false, ending: true },
];

// Stripe holds the end as a flag on the period or as a date of its own, which a longer period does not move.
const endOf = (subscription) => subscription.cancel_at ?? subscriptionPeriod(subscription).end;

const dayOf = (seconds) => new Date(seconds * 1000).toISOString();

/**
 * Compares a subscription after its change was confirmed with what the case expects.
 * @returns {string[]} what is wrong; empty when the case passes
 */
export function faultsOf(
  { fails, refused = false, endsAt = null, changesInterval = false, fromPrice, toPrice },
  subscription,
  updateInvoice,
) {
  const faults = [];
  const price = subscription.items.data[0].price.id;
  const expected = fails || refused ? fromPrice : toPrice;
  if (price !== expected) faults.push(`the price is ${price}, not ${expected}`);
  if (subscription.items.data.length !== 1) faults.push(`the subscription has ${subscription.items.data.length} items`);
  if (subscription.status !== "active") faults.push(`the status is ${subscription.status}, not active`);
  if (endsAt && !cancelsAtPeriodEnd(subscription)) faults.push("the subscription is no longer set to end");
  const { end } = subscriptionPeriod(subscription);
  const ends = endOf(subscription);
  if (endsAt && ends !== end) faults.push(`the subscription ends at ${dayOf(ends)}, and the period paid for at ${dayOf(end)}`);
  if (endsAt && (refused || !changesInterval) && ends !== endsAt) {
    faults.push(`the subscription now ends at ${dayOf(ends)}, not ${dayOf(endsAt)}`);
  }
  if (endsAt && changesInterval && !refused && ends <= endsAt) faults.push("the longer period did not move the end");
  if (refused) return faults;
  if (!updateInvoice) return [...faults, "there is no invoice for the change"];
  if (!fails && updateInvoice.status !== "paid") faults.push(`the invoice for the change is ${updateInvoice.status}, not paid`);
  if (fails && updateInvoice.status === "paid") faults.push("the invoice for the change is paid");
  if (!fails && !updateInvoice.lines.data.some((line) => line.amount < 0)) faults.push("the invoice credits no unused part");
  return faults;
}

/**
 * The verdict on a case. Pressing the confirm button always makes an invoice, paid or not, so a
 * subscription on its old price with no such invoice proves nothing.
 * @returns {{verdict: "PASS"|"FAIL"|"NOT TRIED", faults: string[]}}
 */
export function verdictOf(proof, subscription, updateInvoice) {
  const unchanged = subscription.items.data[0].price.id === proof.fromPrice;
  if (!proof.refused && !updateInvoice && unchanged)
    return { verdict: "NOT TRIED", faults: ["nobody confirmed the change on Stripe's page"] };
  const faults = faultsOf(proof, subscription, updateInvoice);
  return { verdict: faults.length === 0 ? "PASS" : "FAIL", faults };
}

async function prepare(stripe, env, catalog) {
  const state = [];
  for (const { name, interval, toInterval = interval, fails, ending = false } of CASES) {
    const fromPrice = env[`STRIPE_TEST_PRICE_ID_RESIDENT_VAT_${interval}`];
    const toPrice = env[`STRIPE_TEST_PRICE_ID_RESIDENT_PRO_${toInterval}`];
    const customer = await stripe.customers.create({
      description: `Bundle change proof: ${name}`,
      payment_method: "pm_card_visa",
      invoice_settings: { default_payment_method: "pm_card_visa" },
    });
    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: fromPrice }],
      cancel_at_period_end: ending,
    });
    if (fails) {
      const card = await stripe.paymentMethods.attach("pm_card_chargeCustomerFail", { customer: customer.id });
      await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
    }
    const { url, refusedCode, reason } = await openBundleChange({
      stripe,
      catalog,
      bundleId: "resident-pro",
      bundles: [{ bundleId: "resident-vat", stripeSubscriptionId: subscription.id, qualifiers: { stripeTestMode: true } }],
      priceId: toPrice,
      test: true,
      successUrl: `${RETURN_PAGE}?checkout=success`,
      cancelUrl: `${RETURN_PAGE}?checkout=canceled`,
    });
    const endsAt = ending ? endOf(subscription) : null;
    const changesInterval = toInterval !== interval;
    const refused = Boolean(refusedCode);
    state.push({
      name,
      fails,
      refused,
      endsAt,
      changesInterval,
      fromPrice,
      toPrice,
      customerId: customer.id,
      subscriptionId: subscription.id,
    });
    if (refused)
      console.log(`\n${name}: Stripe opens no page (${reason}). The Bundles page asks the person to renew first (${refusedCode}).`);
    else console.log(`\n${name}: open this page, read the credit and the charge, and confirm the change\n${url}`);
  }
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  console.log("\nThen run: node infra/stripe/prove-bundle-change.js check");
}

export async function check(stripe, state) {
  let unproved = 0;
  for (const proof of state) {
    const subscription = await stripe.subscriptions.retrieve(proof.subscriptionId);
    const invoices = await stripe.invoices.list({ subscription: proof.subscriptionId, limit: 10 });
    const updateInvoice = invoices.data.find((invoice) => invoice.billing_reason === "subscription_update");
    const { verdict, faults } = verdictOf(proof, subscription, updateInvoice);
    if (verdict !== "PASS") unproved += 1;
    console.log([`${verdict} ${proof.name}`, ...faults].join("\n  "));
    console.log(`  status ${subscription.status}, pending update ${subscription.pending_update ? "yes" : "no"}`);
    if (proof.endsAt) {
      console.log(`  Stripe ${proof.refused ? "refused the change" : "opened the change"}`);
      console.log(`  end date before ${dayOf(proof.endsAt)}, after ${dayOf(endOf(subscription))}`);
      console.log(`  end of the period paid for ${dayOf(subscriptionPeriod(subscription).end)}`);
    }
    console.log("  invoice for the change:", updateInvoice?.status ?? "none", "total", updateInvoice?.total ?? "none");
  }
  if (unproved > 0) throw new Error(`${unproved} of ${state.length} cases did not pass`);
}

export async function main([step] = process.argv.slice(2)) {
  if (!["prepare", "check", "cleanup"].includes(step)) throw new Error("Give one step: prepare, check or cleanup");
  const key = await getSecretValue(loadConfigFromRoot().keys.ci.test);
  if (!/^(sk|rk)_test_/.test(key)) throw new Error("The key is not a test key");
  const stripe = new Stripe(key);
  if (step === "prepare") {
    await prepare(stripe, dotenv.parse(fs.readFileSync(".env.ci")), loadCatalogFromRoot());
    return;
  }
  const state = JSON.parse(fs.readFileSync(STATE_PATH, "utf-8"));
  if (step === "check") {
    await check(stripe, state);
    return;
  }
  for (const { customerId } of state) await stripe.customers.del(customerId);
  console.log(`Deleted ${state.length} test customers`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("prove-bundle-change failed:", error.message);
    process.exit(1);
  });
}
