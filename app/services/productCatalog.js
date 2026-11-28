// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-35 Load and query the product/activity catalogue
// - **Use when:** code needs which bundles an activity requires, which activities a bundle unlocks, or Stripe prices for a bundle.
// - **Does:** The productCatalog.js module parses submit.catalogue.toml and answers which bundles an activity requires and which activities a bundle unlocks. It also reports per-environment listing restrictions, capped bundle ids, and Stripe prices by interval. catalog-service.js is the browser-side equivalent; entitlement-status.js reads both to show whether an activity is unlocked.
// - **Run:** `import { loadCatalogFromRoot, bundlesForActivity, activitiesForBundle } from "app/services/productCatalog.js"`
// - **Entry:** `app/services/productCatalog.js:loadCatalogFromRoot`; `app/services/productCatalog.js:bundlesForActivity`
// - **Files:** app/services/productCatalog.js, app/unit-tests/services/productCatalog.test.js, app/system-tests/productCatalog.system.test.js, web/public/lib/services/catalog-service.js, web/unit-tests/catalog-service.test.js, web/unit-tests/catalog-paths.test.js, web/public/submit.catalogue.toml, web/public/widgets/entitlement-status.js, app/system-tests/helpers/catalogueValues.js
// - **Keywords:** catalogue, product catalogue, activity, bundle mapping, capped bundle, stripe price by interval, entitlement status
// - **Related:** BILL-01, BILL-04, BILL-30, BILL-33
// @end-capability

// app/services/productCatalog.js
import fs from "node:fs";
import path from "node:path";
import TOML from "@iarna/toml";
import { resolveAggregateBundles } from "../../web/public/lib/services/catalogue-aggregates.js";

export function parseCatalog(tomlString) {
  if (typeof tomlString !== "string") throw new TypeError("tomlString must be a string");
  return resolveAggregateBundles(TOML.parse(tomlString));
}

export function loadCatalogFromRoot() {
  const filePath = path.join(process.cwd(), "web/public/submit.catalogue.toml");
  const raw = fs.readFileSync(filePath, "utf-8");
  return parseCatalog(raw);
}

export function bundlesForActivity(catalog, activityId) {
  const activity = catalog?.activities?.find((a) => a.id === activityId);
  return activity?.bundles ?? [];
}

export function activitiesForBundle(catalog, bundleId) {
  if (!catalog?.activities) return [];
  return catalog.activities.filter((a) => Array.isArray(a.bundles) && a.bundles.includes(bundleId)).map((a) => a.id);
}

export function isActivityAvailable(catalog, activityId, bundleId) {
  const bundles = bundlesForActivity(catalog, activityId);
  return bundles.includes(bundleId);
}

// An activity may carry an `environments` array (e.g. ["local", "ci"]) restricting it to
// those named environments. Absent or empty means every environment.
export function isActivityListedInEnvironment(activity, environmentName) {
  const listed = activity?.environments;
  if (!Array.isArray(listed) || listed.length === 0) return true;
  return typeof environmentName === "string" && listed.includes(environmentName);
}

// A bundle may carry a `listedInEnvironments` array (e.g. ["ci", "local"]) restricting it to
// those named environments. Absent or empty means every environment.
export function isBundleListedInEnvironment(bundle, environmentName) {
  const listed = bundle?.listedInEnvironments;
  if (!Array.isArray(listed) || listed.length === 0) return true;
  return typeof environmentName === "string" && listed.includes(environmentName);
}

export function getCappedBundleIds(catalog) {
  if (!catalog?.bundles) return [];
  return catalog.bundles.filter((b) => Number.isFinite(b.cap)).map((b) => b.id);
}

export function getCatalogBundleById(catalog, bundleId) {
  if (!catalog?.bundles) return null;
  return catalog.bundles.find((b) => b.id === bundleId) || null;
}

// A bundle's tokensGranted carries this sentinel instead of a number for an unlimited grant
// (the resident-tax-agent practice licence): exempt from token counting rather than a large numeric
// cap. Token enforcement (app/services/tokenEnforcement.js) and the subscription token refresh
// (app/functions/billing/billingWebhookPost.js) both check this before touching the count.
const UNLIMITED_TOKENS_GRANTED = "unlimited";

export function isUnlimitedTokenGrant(tokensGranted) {
  return tokensGranted === UNLIMITED_TOKENS_GRANTED;
}

/**
 * True when a bundle's expiry has passed. A lapsed bundle stays stored until its retention ends,
 * but its tokens can no longer be spent or counted.
 * @param {{expiry?: string}} bundle
 * @param {number} [now] - epoch milliseconds
 */
export function isLapsedBundle(bundle, now = Date.now()) {
  return Boolean(bundle?.expiry) && Date.parse(bundle.expiry) <= now;
}

// The tokens a customer has left across every bundle that counts them: the sum of granted minus
// consumed for each finite grant that has not lapsed. An unlimited grant adds nothing to the sum.
export function sumTokensRemaining(userBundles) {
  let total = 0;
  for (const bundle of userBundles) {
    if (bundle.tokensGranted !== undefined && !isUnlimitedTokenGrant(bundle.tokensGranted) && !isLapsedBundle(bundle)) {
      total += Math.max(0, bundle.tokensGranted - (bundle.tokensConsumed || 0));
    }
  }
  return total;
}

// Shared validation for a `[[bundles.prices]]` or `[[activities.prices]]` table: one row per
// interval, one row carrying `default = true`. A row missing its amount, currency or interval
// is dropped rather than surfaced as a price with a missing field.
function parsePriceRows(prices) {
  if (!Array.isArray(prices) || prices.length === 0) return [];
  return prices
    .filter((p) => Number.isFinite(p.amount) && typeof p.currency === "string" && typeof p.interval === "string")
    .map((p) => ({
      interval: p.interval,
      amount: p.amount,
      currency: p.currency,
      default: p.default === true,
      ...(typeof p.key === "string" ? { key: p.key } : {}),
    }));
}

// A bundle's Stripe prices from its `[[bundles.prices]]` table.
export function getBundlePrices(bundle) {
  if (!bundle) return [];
  return parsePriceRows(bundle.prices);
}

// An activity's Stripe prices from its `[[activities.prices]]` table, same shape and
// validation as a bundle's. A per-filing activity price carries `interval = "submission"`
// marking a one-off charge rather than a subscription period.
export function getActivityPrices(activity) {
  if (!activity) return [];
  return parsePriceRows(activity.prices);
}

// The one price a checkout for this bundle should use for the given interval ("year" or
// "month"). A bundle with a single price ignores the requested interval, since there is no
// choice to make. A bundle with more than one price returns the exact match, the row
// carrying `default = true` when no interval is given, or null when the requested interval
// does not exist for it — callers must not fall back silently to a different price.
export function getBundlePriceForInterval(bundle, interval) {
  const prices = getBundlePrices(bundle);
  if (prices.length === 0) return null;
  if (prices.length === 1) return prices[0];
  if (!interval) return prices.find((p) => p.default) || prices[0];
  return prices.find((p) => p.interval === interval) || null;
}

// A bundle is Stripe-priced when its prices table carries at least one row (resident-vat,
// resident-ltd, resident-pro and resident-tax-agent: "on-subscription" with two prices, annual
// and monthly - all sell through Stripe Checkout).
export function getStripeSubscriptionBundles(catalog) {
  if (!catalog?.bundles) return [];
  return catalog.bundles.filter((b) => getBundlePrices(b).length > 0);
}

export function loadPassTypesFromRoot() {
  const filePath = path.join(process.cwd(), "submit.passes.toml");
  const raw = fs.readFileSync(filePath, "utf-8");
  return TOML.parse(raw);
}

export function getPassTypeById(passTypesConfig, passTypeId) {
  if (!passTypesConfig?.passTypes) return null;
  return passTypesConfig.passTypes.find((p) => p.id === passTypeId) || null;
}
