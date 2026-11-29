// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/filingFeeGate.js
//
// May this account pay this filing fee now? Asked when a fee checkout opens and again when the
// payment completes. The checks, in order: a hold on the account; a live paid subscription
// (operators are exempt); the cooling-off after an unseasoned subscriber's first payment; the
// subscriber's own cap over the rolling window; and, for an unseasoned payer, the environment's
// cap on fees paid by unseasoned subscribers together. A refusal names its code and, where the
// refusal lifts at a known time, until when.

import { loadCatalogFromRoot } from "./productCatalog.js";
import { queryAccountHolds, queryChargesCreatedSince } from "../data/dynamoDbActivityChargeRepository.js";
import { queryUnseasonedDayTotalsSince } from "../data/dynamoDbFilingFeeRepository.js";

export const FEE_GATED_ACTIVITY_IDS = ["file-confirmation-statement", "change-company-name"];

export const FEE_REFUSAL_CODES = {
  held: "fee-account-held",
  needsPaidSubscription: "fee-needs-paid-subscription",
  coolingOff: "fee-cooling-off",
  subscriberCap: "fee-subscriber-cap",
  environmentCap: "fee-environment-cap",
  cardNotSubscription: "fee-card-not-subscription",
  cardOtherAccount: "fee-card-other-account",
  alreadyPaid: "fee-already-paid",
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const COUNTED_STATUSES = new Set(["paid", "used", "disputed"]);

export function isFeeGatedActivity(activityId) {
  return FEE_GATED_ACTIVITY_IDS.includes(activityId);
}

function numberSetting(name) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || process.env[name] === undefined || process.env[name] === "") {
    throw new Error(`${name} is not set to a number`);
  }
  return value;
}

/** The environment's fee settings, read when the gate runs. */
export function feeGateSettings() {
  return {
    coolingOffHours: numberSetting("FILING_FEE_COOLING_OFF_HOURS"),
    seasonedDays: numberSetting("FILING_FEE_SEASONED_DAYS"),
    subscriberCapPence: numberSetting("FILING_FEE_CAP_PENCE_PER_SUBSCRIBER"),
    environmentCapPence: numberSetting("FILING_FEE_CAP_PENCE_PER_ENVIRONMENT"),
    windowDays: numberSetting("FILING_FEE_CAP_WINDOW_DAYS"),
  };
}

function onSubscriptionBundleIds() {
  return new Set((loadCatalogFromRoot()?.bundles ?? []).filter((b) => b.allocation === "on-subscription").map((b) => b.id));
}

function isSeasonedBundle(bundle, settings, now) {
  if (bundle.renewedAt) return true;
  const createdAt = Date.parse(bundle.createdAt);
  return Number.isFinite(createdAt) && now.getTime() - createdAt >= settings.seasonedDays * DAY_MS;
}

/**
 * The account's paid subscription and whether it is seasoned. An operator with no paid
 * subscription counts as seasoned.
 * @returns {{subscribed: boolean, seasoned: boolean, bundle: object|null, subscriptionId: string|null}}
 */
export function subscriptionStanding(bundles, { operator = false, now = new Date(), settings = feeGateSettings() } = {}) {
  const subscriptionBundleIds = onSubscriptionBundleIds();
  const paid = (bundles ?? []).filter(
    (b) => subscriptionBundleIds.has(b.bundleId) && b.stripeSubscriptionId && b.subscriptionStatus === "active",
  );
  if (paid.length === 0) return { subscribed: false, seasoned: operator, bundle: null, subscriptionId: null };
  const bundle = paid.find((b) => isSeasonedBundle(b, settings, now)) ?? paid[0];
  return { subscribed: true, seasoned: isSeasonedBundle(bundle, settings, now), bundle, subscriptionId: bundle.stripeSubscriptionId };
}

// When a capped sum falls far enough for this fee: the oldest amounts leave the window first.
function capLiftsAt(entries, feePence, capPence, windowMs) {
  if (feePence > capPence) return null;
  let total = entries.reduce((sum, entry) => sum + entry.pence, 0);
  for (const entry of entries) {
    total -= entry.pence;
    if (total + feePence <= capPence) return new Date(entry.at + windowMs).toISOString();
  }
  return null;
}

function utcDay(date) {
  return date.toISOString().slice(0, 10);
}

function refused(code, until = null, standing = {}) {
  return { allowed: false, code, until, seasoned: standing.seasoned ?? null, subscriptionId: standing.subscriptionId ?? null };
}

/**
 * @param {{hashedSub: string, bundles: object[], amountPence: number, operator?: boolean, now?: Date}} input
 * @returns {Promise<{allowed: boolean, code: string|null, until: string|null, seasoned: boolean|null, subscriptionId: string|null}>}
 */
export async function feeGate({ hashedSub, bundles, amountPence, operator = false, now = new Date() }) {
  const settings = feeGateSettings();

  if ((await queryAccountHolds(hashedSub)).length > 0) return refused(FEE_REFUSAL_CODES.held);

  const standing = subscriptionStanding(bundles, { operator, now, settings });
  if (!standing.subscribed && !operator) return refused(FEE_REFUSAL_CODES.needsPaidSubscription, null, standing);

  if (!standing.seasoned && standing.bundle) {
    const coolingOffEnds = Date.parse(standing.bundle.createdAt) + settings.coolingOffHours * HOUR_MS;
    if (Number.isFinite(coolingOffEnds) && now.getTime() < coolingOffEnds) {
      return refused(FEE_REFUSAL_CODES.coolingOff, new Date(coolingOffEnds).toISOString(), standing);
    }
  }

  const windowMs = settings.windowDays * DAY_MS;
  const windowStart = new Date(now.getTime() - windowMs);
  const charges = (await queryChargesCreatedSince(hashedSub, windowStart.toISOString()))
    .filter((charge) => COUNTED_STATUSES.has(charge.status))
    .map((charge) => ({ at: Date.parse(charge.createdAt), pence: Number(charge.amount ?? 0) }))
    .sort((a, b) => a.at - b.at);
  const subscriberTotal = charges.reduce((sum, charge) => sum + charge.pence, 0);
  if (subscriberTotal + amountPence > settings.subscriberCapPence) {
    return refused(FEE_REFUSAL_CODES.subscriberCap, capLiftsAt(charges, amountPence, settings.subscriberCapPence, windowMs), standing);
  }

  if (!standing.seasoned) {
    // A day's total leaves the window once the window starts after that day ends.
    const days = (await queryUnseasonedDayTotalsSince(utcDay(windowStart))).map((entry) => ({
      at: Date.parse(`${entry.day}T00:00:00Z`) + DAY_MS,
      pence: entry.pence,
    }));
    const environmentTotal = days.reduce((sum, entry) => sum + entry.pence, 0);
    if (environmentTotal + amountPence > settings.environmentCapPence) {
      return refused(FEE_REFUSAL_CODES.environmentCap, capLiftsAt(days, amountPence, settings.environmentCapPence, windowMs), standing);
    }
  }

  return { allowed: true, code: null, until: null, seasoned: standing.seasoned, subscriptionId: standing.subscriptionId };
}
