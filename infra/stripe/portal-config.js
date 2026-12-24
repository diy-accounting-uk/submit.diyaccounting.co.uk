#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-60 Configure the Stripe portal for a change of bundle
// - **Use when:** a bundle that includes another gets a new price, or a new bundle includes one that people pay for.
// - **Does:** The portal-config.js script plans by default. With --apply it creates or updates one Stripe portal configuration per mode, which allows a subscription to change to the prices of the bundles that include others, prorated and invoiced at once. It writes the configuration's id to the catalogue's stripePortal table. The account's default configuration is not touched.
// - **Run:** `node infra/stripe/portal-config.js --environment ci --mode test --dry-run`; `node infra/stripe/portal-config.js --environment ci --mode test --apply`; `node infra/stripe/portal-config.js --environment prod --mode live --apply`
// - **Entry:** `infra/stripe/portal-config.js`
// - **Files:** infra/stripe/portal-config.js, infra/stripe/prove-bundle-change.js, web/public/submit.catalogue.toml, app/functions/billing/bundleChange.js, app/unit-tests/scripts/stripePortalConfig.test.js
// - **Keywords:** stripe, customer portal, billing portal configuration, upgrade, change bundle, proration, subscription_update_confirm
// - **Related:** BILL-24, BILL-28, BILL-30
// @end-capability

// infra/stripe/portal-config.js
//
// Stripe refuses a change to a price that the portal session's configuration does not list. The
// prices are the ones the checkout sends: the STRIPE_[TEST_]PRICE_ID_* rows of .env.<environment>.
//
// Options:
//   --environment <ci|prod>   Required. Which AWS account to read the key from, and which env file.
//   --mode <test|live>        Required. Which Stripe account API key to use.
//   --dry-run                 Report only. The default.
//   --apply                   Make the change and write the id to web/public/submit.catalogue.toml.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import Stripe from "stripe";

import { loadCatalogFromRoot, getBundlePrices, isBundleListedInEnvironment } from "../../app/services/productCatalog.js";
import { getSecretValue, loadConfigFromRoot } from "./stripe-sync.js";

const CATALOGUE_PATH = "web/public/submit.catalogue.toml";
const PURPOSE = "bundle-change";

export function parseArgs(argv) {
  const opts = { environment: null, mode: null, apply: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--environment") opts.environment = argv[++i];
    else if (argv[i] === "--mode") opts.mode = argv[++i];
    else if (argv[i] === "--apply") opts.apply = true;
    else if (argv[i] !== "--dry-run") throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (argv.includes("--apply") && argv.includes("--dry-run")) throw new Error("Give --dry-run or --apply, not both");
  if (!["ci", "prod"].includes(opts.environment)) throw new Error("--environment <ci|prod> is required");
  if (!["test", "live"].includes(opts.mode)) throw new Error("--mode <test|live> is required");
  if (opts.environment === "ci" && opts.mode === "live") throw new Error("ci holds no live key");
  return opts;
}

/**
 * The price ids that a subscription may change to: every price of each bundle that includes another. A bundle
 * that the environment does not sell is left out until it has a price.
 * @returns {Array<{bundleId: string, interval: string, envVar: string, priceId: string|undefined}>}
 */
export function changeTargets(catalog, env, mode, environment) {
  return catalog.bundles
    .filter((bundle) => bundle.allocation === "on-subscription" && bundle.includes?.length > 0)
    .flatMap((bundle) => {
      const prices = getBundlePrices(bundle);
      return prices.map(({ interval }) => {
        const parts = [mode === "test" ? "STRIPE_TEST_PRICE_ID" : "STRIPE_PRICE_ID", bundle.id, ...(prices.length > 1 ? [interval] : [])];
        const envVar = parts.join("_").toUpperCase().replace(/-/g, "_");
        return { bundleId: bundle.id, interval, envVar, priceId: env[envVar] || undefined };
      });
    })
    .filter(({ bundleId, priceId }) => {
      const bundle = catalog.bundles.find(({ id }) => id === bundleId);
      return priceId || isBundleListedInEnvironment(bundle, environment);
    });
}

/** The features of the configuration: a prorated change of price, paid at once, and the ways to pay for it. */
export function portalFeatures(products) {
  return {
    customer_update: { enabled: false },
    invoice_history: { enabled: false },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: false },
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price"],
      proration_behavior: "always_invoice",
      products,
    },
  };
}

/** Puts a mode's configuration id in the catalogue's stripePortal table. */
export function withPortalId(catalogueText, mode, id) {
  const lines = catalogueText.split("\n");
  const table = lines.indexOf("[stripePortal]");
  const row = lines.findIndex((line, index) => index > table && line.startsWith(`${mode} = `));
  const nextTable = lines.findIndex((line, index) => index > table && line.startsWith("["));
  if (table < 0 || row < 0 || row > nextTable) throw new Error(`The catalogue has no [stripePortal] row for ${mode}`);
  return lines.with(row, `${mode} = "${id}"`).join("\n");
}

async function readProducts(stripe, targets) {
  const byProduct = new Map();
  for (const { bundleId, interval, envVar, priceId } of targets) {
    if (!priceId) throw new Error(`${envVar} is not set`);
    const price = await stripe.prices.retrieve(priceId);
    if (!price.active) throw new Error(`${envVar} ${priceId} is not active at Stripe`);
    if (price.recurring?.interval !== interval) throw new Error(`${envVar} ${priceId} does not bill each ${interval}`);
    // The webhook reads the bundle from here when the change is made.
    const named = price.metadata?.bundleId;
    if (named !== bundleId) throw new Error(`${envVar} ${priceId} names the bundle "${named}" at Stripe, not "${bundleId}"`);
    console.log(`  ${bundleId} ${interval}: ${priceId}, ${price.unit_amount} ${price.currency}`);
    byProduct.set(price.product, [...(byProduct.get(price.product) ?? []), priceId]);
  }
  return [...byProduct].map(([product, prices]) => ({ product, prices }));
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const root = process.cwd();
  const env = dotenv.parse(fs.readFileSync(path.join(root, `.env.${opts.environment}`)));
  const stripe = new Stripe(await getSecretValue(loadConfigFromRoot().keys[opts.environment][opts.mode]));

  console.log(`Prices that a subscription may change to (${opts.mode}):`);
  const products = await readProducts(stripe, changeTargets(loadCatalogFromRoot(), env, opts.mode, opts.environment));
  let existing;
  for await (const configuration of stripe.billingPortal.configurations.list({ active: true, limit: 100 })) {
    if (configuration.metadata?.purpose === PURPOSE) existing ??= configuration;
  }
  const plan = existing ? `update ${existing.id}` : "create one";
  console.log(`Portal configuration: ${plan}`);
  if (!opts.apply) {
    console.log("Dry run. Run again with --apply to make the change.");
    return;
  }
  const params = { features: portalFeatures(products), metadata: { purpose: PURPOSE } };
  const configuration = existing
    ? await stripe.billingPortal.configurations.update(existing.id, params)
    : await stripe.billingPortal.configurations.create(params);
  const cataloguePath = path.join(root, CATALOGUE_PATH);
  fs.writeFileSync(cataloguePath, withPortalId(fs.readFileSync(cataloguePath, "utf-8"), opts.mode, configuration.id));
  console.log(`Applied: ${configuration.id}, written to ${CATALOGUE_PATH} as stripePortal.${opts.mode}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("portal-config failed:", error.message);
    process.exit(1);
  });
}
