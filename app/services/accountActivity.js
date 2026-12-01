// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/accountActivity.js
//
// The customer's own history of sign-ins and account actions. Every one of these events is
// published to the activity bus by the code where it starts (signInActivityPublish.js for a
// sign-in, bundlePost.js, hmrcVatReturnPost.js, diyaGlPut.js, hmrcTokenPost.js and their peers
// for the rest), and the bus consumer accountActivityRecord.js hands each one here. This module
// decides which events belong in the history, keeps only the fields a customer reads, and
// stores and reads them by the user's hashed sub: the store holds no email, IP address or
// summary text.

import crypto from "crypto";
import { accountActivityRetention } from "../lib/recordRetention.js";
import { buildActivityKey, putAccountActivity, queryAccountActivity } from "../data/dynamoDbAccountActivityRepository.js";
import { subHashCandidates } from "./subHasher.js";

// The history's kinds and the activity events each one records.
export const ACCOUNT_ACTIVITY_EVENTS = {
  "sign-in": ["login", "site-sign-in"],
  "bundle": ["bundle-granted", "subscription-activated", "pass-redeemed", "activity-charge-paid"],
  "filing": [
    "vat-return-submitted",
    "hmrc-ct-return-submitted",
    "companies-house-accounts-submitted",
    "companies-house-confirmation-statement-submitted",
    "companies-house-filing-submitted",
    "companies-house-registered-email-address-filed",
    "companies-house-registered-office-address-filed",
    "itsa-self-employment-period-created",
    "itsa-self-employment-period-amended",
    "itsa-uk-property-period-created",
    "itsa-uk-property-period-amended",
    "itsa-foreign-property-period-created",
    "itsa-foreign-property-period-amended",
    "itsa-annual-submission-filed",
    "itsa-uk-property-annual-submission-filed",
    "itsa-foreign-property-annual-submission-filed",
    "itsa-losses-and-claims-filed",
    "itsa-tax-liability-adjustments-filed",
    "itsa-final-declaration-submitted",
  ],
  "book": ["book-saved"],
  "hmrc-grant": ["hmrc-token-exchanged", "hmrc-access-removed"],
  "companies-house-grant": ["companies-house-token-exchanged"],
};

const KIND_OF_EVENT = new Map(Object.entries(ACCOUNT_ACTIVITY_EVENTS).flatMap(([kind, events]) => events.map((event) => [event, kind])));

// The detail fields a customer reads in their history; every other detail field stays out.
const KEPT_DETAIL_FIELDS = ["provider", "bundleId", "product", "country"];

export const ACCOUNT_ACTIVITY_PAGE_SIZE = 50;

/**
 * The kind of history entry an activity event makes, or null when the event is not one.
 * @param {string} event
 * @returns {string|null}
 */
export function accountActivityKind(event) {
  return KIND_OF_EVENT.get(event) ?? null;
}

/**
 * The history item for one activity event's detail, or null when the event does not belong in
 * the history or names no user.
 * @param {object} detail - an ActivityEvent detail as publishActivityEvent writes it
 * @param {string} [eventId] - the EventBridge event id, so a redelivery writes the same item
 * @returns {object|null}
 */
export function buildAccountActivityItem(detail, eventId = crypto.randomUUID()) {
  const kind = accountActivityKind(detail?.event);
  if (!kind || !detail.hashedSub) return null;
  // The website's sign-in is recorded from its token call (site-sign-in, with the country); the
  // Pre Token Generation trigger's login for the same sign-in would be a second row.
  if (detail.event === "login" && detail.appClient === "submit") return null;
  const occurredAt = new Date(detail.timestamp || Date.now()).toISOString();
  const { ttl } = accountActivityRetention(detail.actor, new Date(occurredAt));
  const kept = Object.fromEntries(KEPT_DETAIL_FIELDS.filter((field) => detail[field]).map((field) => [field, String(detail[field])]));
  return {
    hashedSub: detail.hashedSub,
    activityKey: buildActivityKey(occurredAt, eventId),
    occurredAt,
    kind,
    event: detail.event,
    ...(detail.appClient ? { appClient: detail.appClient } : {}),
    ...kept,
    ttl,
  };
}

/**
 * Record an activity event in the customer's history when it belongs there.
 * @param {object} detail
 * @param {string} [eventId]
 * @returns {Promise<boolean>} true when an item was written
 */
export async function recordAccountActivity(detail, eventId) {
  const item = buildAccountActivityItem(detail, eventId);
  if (!item) return false;
  await putAccountActivity(item);
  return true;
}

/**
 * One page of a user's history, newest first, read from their own partition under every salt
 * version a rotation may have left them under.
 * @param {string} userSub
 * @param {{before?: string}} [page]
 * @returns {Promise<{activity: object[], next: string|null}>}
 */
export async function listAccountActivity(userSub, { before } = {}) {
  const limit = ACCOUNT_ACTIVITY_PAGE_SIZE;
  const pages = await Promise.all(subHashCandidates(userSub).map(({ hashedSub }) => queryAccountActivity(hashedSub, { limit, before })));
  const merged = pages
    .flat()
    .sort((a, b) => b.activityKey.localeCompare(a.activityKey))
    .slice(0, limit);
  const activity = merged.map(({ occurredAt, kind, event, appClient, provider, bundleId, product, country }) => ({
    occurredAt,
    kind,
    event,
    ...(appClient ? { appClient } : {}),
    ...(provider ? { provider } : {}),
    ...(bundleId ? { bundleId } : {}),
    ...(product ? { product } : {}),
    ...(country ? { country } : {}),
  }));
  const next = merged.length === limit ? merged[merged.length - 1].activityKey : null;
  return { activity, next };
}
