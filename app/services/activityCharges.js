// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/activityCharges.js
//
// One payment covers one filing: billingActivityCheckoutPost.js opens a Stripe Checkout Session
// in `payment` mode for an activityId/subjectKey pair; billingWebhookPost.js records the paid
// charge idempotently on checkout.session.completed; the activity's own consuming route marks it
// used so a later attempt at the same filing cannot spend the same payment twice.

import { subHashCandidates } from "./subHasher.js";
import {
  buildChargeKey,
  putActivityChargeIfAbsent,
  getActivityCharge,
  markActivityChargeUsed,
  markActivityChargeRefunded,
  markActivityChargeAccepted,
  markActivityChargeDisputed,
  putAccountHoldIfAbsent,
  deleteAccountHold,
  queryAccountHolds,
} from "../data/dynamoDbActivityChargeRepository.js";
import { getStripeClient } from "../lib/stripeClient.js";
import { createLogger } from "../lib/logger.js";
import { publishActivityEvent } from "../lib/activityAlert.js";

const logger = createLogger({ source: "app/services/activityCharges.js" });

export async function hasPaidCharge(userSub, activityId, subjectKey) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const charge = await getActivityCharge(hashedSub, buildChargeKey(activityId, subjectKey));
    if (charge) return charge.status === "paid";
  }
  return false;
}

/**
 * The user's paid charge for an activity and subject, or null: one not yet used or refunded.
 * @returns {Promise<object|null>} the charge, with its priceKey when the activity's prices carry keys
 */
export async function paidCharge(userSub, activityId, subjectKey) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const charge = await getActivityCharge(hashedSub, buildChargeKey(activityId, subjectKey));
    if (charge) return charge.status === "paid" ? charge : null;
  }
  return null;
}

/**
 * One refund per payment: a second payment for the same subject after a refund gets its own key,
 * and the webhook's refund of a refused payment and a filing path's refund of the same payment
 * share one.
 */
export function refundIdempotencyKey(paymentIntentId) {
  return `refund-${paymentIntentId}`;
}

/**
 * Refund a charge in full through Stripe, in the mode it was paid in, and mark it refunded. A
 * charge already refunded, or one with no payment to refund, is left as it is. Stripe's
 * idempotency key makes a retried refund of the same charge return the first refund.
 * @returns {Promise<{refunded: boolean, refundId?: string, reason?: string}>}
 */
export async function refundCharge(userSub, activityId, subjectKey) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const chargeKey = buildChargeKey(activityId, subjectKey);
    const charge = await getActivityCharge(hashedSub, chargeKey);
    if (!charge) continue;
    if (charge.status === "refunded") return { refunded: false, reason: "already-refunded" };
    // Stripe refuses a refund of a disputed charge; the dispute returns the money instead.
    if (charge.status === "disputed") return { refunded: false, reason: "disputed" };
    if (!charge.stripePaymentIntentId) {
      logger.warn({ message: "Activity charge has no payment to refund", hashedSub, chargeKey });
      return { refunded: false, reason: "no-payment" };
    }
    const stripe = await getStripeClient({ test: charge.stripeLivemode !== true });
    const refund = await stripe.refunds.create(
      { payment_intent: charge.stripePaymentIntentId, metadata: { activityId, subjectKey } },
      { idempotencyKey: refundIdempotencyKey(charge.stripePaymentIntentId) },
    );
    await markActivityChargeRefunded(hashedSub, chargeKey, refund.id);
    logger.info({ message: "Activity charge refunded", hashedSub, chargeKey, refundId: refund.id });
    return { refunded: true, refundId: refund.id };
  }
  return { refunded: false, reason: "no-charge" };
}

// The webhook only ever has the hashed sub from the checkout session's own metadata, never the
// raw Cognito sub — same constraint as putBundleByHashedSub in dynamoDbBundleRepository.js.
export async function recordPaidChargeByHashedSub(hashedSub, activityId, subjectKey, details = {}) {
  return putActivityChargeIfAbsent(hashedSub, buildChargeKey(activityId, subjectKey), {
    activityId,
    subjectKey,
    status: "paid",
    ...details,
  });
}

/**
 * Records a fee payment the webhook refused when it completed: refunded, or disputed when Stripe
 * already shows a dispute, with the refusal's code for the filing page to show.
 * @returns {Promise<boolean>} whether the charge was recorded
 */
export async function recordRefusedChargeByHashedSub(hashedSub, activityId, subjectKey, details) {
  return putActivityChargeIfAbsent(hashedSub, buildChargeKey(activityId, subjectKey), { activityId, subjectKey, ...details });
}

/** The code a refused payment for an activity and subject was recorded with, or null. */
export async function refusedChargeCode(userSub, activityId, subjectKey) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const charge = await getActivityCharge(hashedSub, buildChargeKey(activityId, subjectKey));
    if (charge) return charge.status === "paid" ? null : (charge.refusedCode ?? null);
  }
  return null;
}

/**
 * Refunds a held account's paid fee before its filing is refused, and answers the refusal the
 * filing route sends: the message and the error fields, saying whether the refund went through.
 * @param {string} feeName - how the message names the fee, for example "the fee for the change of name"
 * @returns {Promise<{message: string, error: {code: string, refunded: boolean, refundReason?: string}}>}
 */
export async function refuseHeldAccountFee(userSub, activityId, subjectKey, feeName) {
  const refund = await refundCharge(userSub, activityId, subjectKey);
  const message = refund.refunded
    ? `This account is held, so ${feeName} has been refunded and nothing was sent to Companies House`
    : `This account is held, so nothing was sent to Companies House; ${feeName} was not refunded (${refund.reason})`;
  return {
    message,
    error: { code: "fee-account-held", refunded: refund.refunded, ...(refund.reason ? { refundReason: refund.reason } : {}) },
  };
}

/** Whether the account holds any hold, under any of its current hashes. */
export async function isAccountHeld(userSub) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    if ((await queryAccountHolds(hashedSub)).length > 0) return true;
  }
  return false;
}

export async function markChargeUsed(userSub, activityId, subjectKey) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    if (await markActivityChargeUsed(hashedSub, buildChargeKey(activityId, subjectKey))) return true;
  }
  return false;
}

/**
 * Records Companies House's acceptance of the filing a fee paid for, on the fee's charge: the
 * evidence a disputed fee payment is contested with.
 * @returns {Promise<boolean>} whether the acceptance was recorded now
 */
export async function recordChargeAcceptance(userSub, activityId, subjectKey, { submissionNumber, acceptedAt }) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    if (await markActivityChargeAccepted(hashedSub, buildChargeKey(activityId, subjectKey), { submissionNumber, acceptedAt })) return true;
  }
  return false;
}

/** The account's charge for an activity and subject, by the hashed sub a webhook holds, or null. */
export async function chargeByHashedSub(hashedSub, activityId, subjectKey) {
  return getActivityCharge(hashedSub, buildChargeKey(activityId, subjectKey));
}

/** Moves a paid or used charge to "disputed", so it cannot be spent or refunded. */
export async function markChargeDisputedByHashedSub(hashedSub, activityId, subjectKey, disputeId) {
  return markActivityChargeDisputed(hashedSub, buildChargeKey(activityId, subjectKey), disputeId);
}

/**
 * Holds an account: it can pay no filing fee and start no fee-bearing filing until the hold is
 * cleared. One hold per dispute, early fraud warning or charge (holdId), so a retried webhook
 * delivery keeps the first and publishes account-held once.
 * @param {{hashedSub: string, holdId: string, reason: string, chargeId?: string|null, test?: boolean}} hold
 * @returns {Promise<boolean>} whether the hold was written now
 */
export async function holdAccount({ hashedSub, holdId, reason, chargeId = null, test = false }) {
  const written = await putAccountHoldIfAbsent(hashedSub, holdId, { reason, chargeId, heldAt: new Date().toISOString() });
  if (written) {
    logger.warn({ message: "Account held", hashedSub, holdId, reason });
    await publishActivityEvent({
      event: "account-held",
      site: "submit",
      summary: `Account held: ${reason}`,
      actor: test ? "test-user" : "customer",
      flow: "user-journey",
      detail: { hashedSub, holdId, reason, chargeId },
    });
  }
  return written;
}

/**
 * Clears one hold of an account and publishes account-hold-cleared, only when the hold was there.
 * The actor is the customer's (or the test user's) unless the caller names one, as the operator's
 * lift does.
 * @returns {Promise<boolean>} whether a hold was cleared
 */
export async function clearAccountHold({ hashedSub, holdId, reason, test = false, actor = test ? "test-user" : "customer" }) {
  const cleared = await deleteAccountHold(hashedSub, holdId);
  if (!cleared) {
    logger.info({ message: "No account hold to clear", hashedSub, holdId, reason });
    return false;
  }
  logger.info({ message: "Account hold cleared", hashedSub, holdId, reason });
  await publishActivityEvent({
    event: "account-hold-cleared",
    site: "submit",
    summary: `Account hold cleared: ${reason}`,
    actor,
    flow: "user-journey",
    detail: { hashedSub, holdId, reason },
  });
  return true;
}

/** The account's holds, each with its holdId, reason, chargeId and heldAt. */
export async function readHolds(hashedSub) {
  return queryAccountHolds(hashedSub);
}
