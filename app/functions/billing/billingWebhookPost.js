// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-21 Expire lapsed diya-gl books by S3 lifecycle
// - **Use when:** a subscriber's resident bundle lapses or returns, and their diya-gl books must change retention tier.
// - **Does:** The billingWebhookPost.js handler moves a lapsed owner's resident books to the sandbox tier on customer.subscription.deleted, and every client's books for a practice. diyaGlBundleLapse.js does the same when a resident bundle ends any other way: removed, no longer active, or past its expiry. It calls setOwnerBooksRetention, which retags each book object and rewrites its retention and expiresAt metadata. The retag restarts the clock of the diya-gl bucket's expire-sandbox lifecycle rule, which expires a sandbox book after 37 days. A checkout that activates the bundle again, or a bundle that starts granting the tier such as a redeemed pass, restores the sandbox books to resident. A replayed event changes nothing.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/services/diyaGlLapse.js:lapseBooksUnlessEntitled`; `app/services/diyaGlLapse.js:restoreResidentBooks`; `app/functions/diyaGl/diyaGlBundleLapse.js:ingestHandler`; `app/data/s3DiyaGlRepository.js:setOwnerBooksRetention`
// - **Files:** app/functions/billing/billingWebhookPost.js, app/services/diyaGlLapse.js, app/functions/diyaGl/diyaGlBundleLapse.js, app/unit-tests/functions/diyaGlBundleLapse.test.js, app/data/s3DiyaGlRepository.js, app/unit-tests/functions/billingWebhookPost.test.js, app/unit-tests/data/s3DiyaGlRepository.test.js, behaviour-tests/diyaGlSubscription.behaviour.test.js, behaviour-tests/steps/behaviour-accounting-steps.js
// - **Keywords:** diya-gl, lapse, s3 lifecycle, expire-sandbox, sandbox tier, resident tier, retag, setOwnerBooksRetention, subscription deleted
// - **Related:** BILL-18, BILL-22
// @end-capability

// @capability BILL-28 Process Stripe webhook events
// - **Use when:** Stripe delivers a checkout, invoice, subscription, refund or dispute event to grant, sync or flag a subscription.
// - **Does:** The billingWebhookPost.js ingestHandler verifies the Stripe signature with test and live secrets, then handles checkout, invoice, subscription and dispute events. It grants bundles, resets tokens, syncs status, marks past-due or cancelled, and auto-accepts disputes. Every other event type is logged and ignored.
// - **Run:** `POST /api/v1/billing/webhook`; `STRIPE_SECRET_KEY=sk_... node scripts/stripe-cancel-subscription.js <subscription_id> [options]`; `node scripts/stripe-trigger-lifecycle.sh`
// - **Entry:** `app/functions/billing/billingWebhookPost.js:ingestHandler`
// - **Files:** app/functions/billing/billingWebhookPost.js, app/unit-tests/functions/billingWebhookPost.test.js, app/data/dynamoDbSubscriptionRepository.js, app/system-tests/billingInfrastructure.system.test.js, scripts/stripe-cancel-subscription.js, scripts/stripe-trigger-lifecycle.sh
// - **Keywords:** stripe, webhook, checkout.session.completed, invoice.paid, subscription updated, dispute, refund, cancel subscription
// - **Related:** BILL-01, BILL-24, BILL-30
// @end-capability

// app/functions/billing/billingWebhookPost.js

import { createLogger } from "../../lib/logger.js";
import { extractRequest } from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { getStripeClient } from "../../lib/stripeClient.js";
import { setCallActor } from "../../lib/integrationCalls.js";
import { readSecret, refreshAfterAuthFailure } from "../../lib/cachedSecret.js";
import { subscriptionPeriod, cancelsAtPeriodEnd } from "../../lib/stripeSubscriptionPeriod.js";
import {
  putBundleByHashedSub,
  getBundlesByHashedSub,
  updateBundleSubscriptionFields,
  resetTokensByHashedSub,
  BUNDLE_MISSING,
} from "../../data/dynamoDbBundleRepository.js";
import { initializeSalt } from "../../services/subHasher.js";
import { putSubscription, getSubscription, updateSubscription } from "../../data/dynamoDbSubscriptionRepository.js";
import { loadCatalogFromRoot, isUnlimitedTokenGrant } from "../../services/productCatalog.js";
import { parseIsoDurationToDate } from "../../lib/dateUtils.js";
import {
  recordPaidChargeByHashedSub,
  chargeByHashedSub,
  markChargeDisputedByHashedSub,
  holdAccount,
  clearAccountHold,
  recordRefusedChargeByHashedSub,
  refundIdempotencyKey,
} from "../../services/activityCharges.js";
import { queryChargesCreatedSince } from "../../data/dynamoDbActivityChargeRepository.js";
import { feeGate, subscriptionStanding, isFeeGatedActivity, FEE_REFUSAL_CODES } from "../../services/filingFeeGate.js";
import { feeGateSettings } from "../../services/filingFeeSettings.js";
import {
  addUnseasonedDayTotal,
  putCardIndexEntry,
  querySubscriptionIdsForCard,
  queryUnseasonedDayTotalsSince,
} from "../../data/dynamoDbFilingFeeRepository.js";
import { feeDisputeEvidence } from "../../services/disputeEvidence.js";
import { publishActivityEvent, maskEmail, classifyActor } from "../../lib/activityAlert.js";
import { subscriptionRetention, endedSubscriptionRetention } from "../../lib/recordRetention.js";
import { warmOperators, isOperatorEmail } from "../../lib/operators.js";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { UNRESOLVED_ACCOUNT } from "../../lib/customerEmailTemplates.js";
import { lapseBooksUnlessEntitled, restorePracticeClientBooks, restoreResidentBooks } from "../../services/diyaGlLapse.js";
import { personalBundleIds, practiceBundleIds } from "../../services/diyaGlEntitlement.js";
import { acquisitionFromStripeMetadata } from "../../lib/acquisition.js";
import { bundleIdOfSubscription, cancelReplacedSubscription, includedPaidBundles, isOver, isPaidUp } from "./bundleChange.js";
import { accrueCommission, reverseCommissionForCharge } from "../../services/commissionLedger.js";

const logger = createLogger({ source: "app/functions/billing/billingWebhookPost.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/billing/webhook", ingestHandler);
}
/* v8 ignore stop */

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/**
 * The webhook signing secret for one mode, and the Secrets Manager id it was read from (null when
 * an environment variable supplied it).
 */
async function resolveWebhookSecret({ test = false } = {}) {
  if (test) {
    // Local dev: direct env var
    const testSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET;
    if (testSecret && !testSecret.startsWith("arn:")) {
      return { secret: testSecret, secretId: null };
    }

    // AWS: resolve from Secrets Manager ARN
    const testArn = testSecret || process.env.STRIPE_TEST_WEBHOOK_SECRET_ARN;
    if (testArn && testArn.startsWith("arn:")) {
      return { secret: await readSecret(testArn), secretId: testArn };
    }

    // Fall through to live secret if no test secret configured
    logger.warn({ message: "No test webhook secret configured, falling through to live secret" });
  }

  // Live mode (or fallback from test when no test secret configured)
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (secret && !secret.startsWith("arn:")) {
    return { secret, secretId: null };
  }

  const arn = secret || process.env.STRIPE_WEBHOOK_SECRET_ARN;
  if (arn && arn.startsWith("arn:")) {
    return { secret: await readSecret(arn), secretId: arn };
  }

  throw new Error("No Stripe webhook secret configured");
}

// Since Stripe API version 2025-03-31.basil, invoice objects no longer carry a
// top-level `subscription` field — the id moved to
// invoice.parent.subscription_details.subscription, either as a plain string
// or, when expanded, an object carrying an `id`.
function subscriptionIdFromInvoice(invoice) {
  const subscription = invoice.parent?.subscription_details?.subscription;
  if (subscription && typeof subscription === "object") {
    return subscription.id;
  }
  return subscription || null;
}

// When a bundle's tokens next refresh: its own interval from now, else the end of the billing
// period. A year subscriber's tokens then still refresh monthly.
function nextTokenResetAt(bundleId, currentPeriodEnd) {
  const catalogBundle = loadCatalogFromRoot().bundles.find((b) => b.id === bundleId);
  if (catalogBundle?.tokenRefreshInterval) {
    return parseIsoDurationToDate(new Date(), catalogBundle.tokenRefreshInterval).toISOString();
  }
  return currentPeriodEnd;
}

function getCatalogTokensGranted(bundleId) {
  try {
    const catalog = loadCatalogFromRoot();
    const catalogBundle = (catalog.bundles || []).find((b) => b.id === bundleId);
    return catalogBundle?.tokensGranted ?? 100;
  } catch {
    return 100;
  }
}

// The bundle item that a paid subscription grants: written at checkout, and again by a paid renewal
// that finds the item gone.
function buildSubscriptionBundleRecord({ bundleId, expiry, currentPeriodEnd, test, subscriptionId, customerId, status, actor }) {
  return {
    bundleId,
    expiry,
    qualifiers: { synthetic: test, stripeTestMode: test },
    tokensGranted: getCatalogTokensGranted(bundleId),
    tokensConsumed: 0,
    tokenResetAt: nextTokenResetAt(bundleId, expiry),
    stripeSubscriptionId: subscriptionId || null,
    stripeCustomerId: customerId || null,
    subscriptionStatus: status,
    currentPeriodEnd: currentPeriodEnd || null,
    cancelAtPeriodEnd: false,
    actor,
  };
}

// An update never creates a bundle item, so a handler that finds the item gone says so and leaves
// the repair to the paid renewal.
function warnWhenBundleMissing(result, { hashedSub, bundleId, subscriptionId, handler }) {
  if (result?.reason !== BUNDLE_MISSING) return false;
  logger.warn({ message: `${handler}: no bundle item to update`, hashedSub, bundleId, subscriptionId });
  return true;
}

// A subscriber's lapsed books come back with the bundle that keeps them.
async function restoreBooksFor(hashedSub, bundleId) {
  if (personalBundleIds().includes(bundleId)) await restoreResidentBooks(hashedSub);
  if (practiceBundleIds().includes(bundleId)) await restorePracticeClientBooks(hashedSub);
}

/**
 * Moves a person to the bundle that their subscription's price now sells: grants it, ends the
 * bundles it replaces and cancels any further subscription among them. The event may be old, so the
 * decision is made on the subscription as Stripe holds it now. The subscription record is written
 * last: a delivery that stops part-way is done again, and one that repeats finds nothing to do.
 * @returns {Promise<{subscription: object, subRecord: object}>} as they are after any change
 */
async function followBundleChange({ stripe, subscription, subRecord, test }) {
  const catalog = loadCatalogFromRoot();
  const { hashedSub, bundleId: heldId } = subRecord;
  if ([null, heldId].includes(bundleIdOfSubscription(catalog, subscription))) return { subscription, subRecord };

  const current = await stripe.subscriptions.retrieve(subscription.id);
  const bundleId = bundleIdOfSubscription(catalog, current);
  if (bundleId === null || bundleId === heldId) return { subscription: current, subRecord };
  if (!isPaidUp(current)) {
    logger.warn({ message: "Bundle change not paid, the bundle stays as it was", hashedSub, bundleId: heldId, subscriptionId: current.id });
    return { subscription: current, subRecord, unpaidChange: true };
  }

  const period = subscriptionPeriod(current);
  if (!period.end) throw new Error(`Stripe subscription ${current.id} carries no period end`);
  const currentPeriodEnd = new Date(period.end * 1000).toISOString();
  const bundles = (await getBundlesByHashedSub(hashedSub)) ?? [];
  const previous = bundles.find((b) => b.bundleId === heldId && b.stripeSubscriptionId === current.id);
  const granted = bundles.some((b) => b.bundleId === bundleId && b.stripeSubscriptionId === current.id);
  if (!granted) {
    const customerId = idOf(current.customer);
    // Another delivery of the change can have granted the bundle since it was read, and tokens can be used since.
    const grant = {
      ...buildSubscriptionBundleRecord({
        bundleId,
        expiry: currentPeriodEnd,
        currentPeriodEnd,
        test,
        subscriptionId: current.id,
        customerId,
        status: current.status,
        actor: subRecord.actor,
      }),
      cancelAtPeriodEnd: cancelsAtPeriodEnd(current),
      ...(previous?.renewedAt ? { renewedAt: previous.renewedAt } : {}),
      ...(previous?.acquisition ? { acquisition: previous.acquisition } : {}),
      ...(previous?.disputed ? { disputed: previous.disputed } : {}),
    };
    await putBundleByHashedSub(hashedSub, grant, { unlessGrantedBy: current.id });
  }
  // The filing fee gate counts from the start of the subscription, which is still the same one. A delivery
  // that stopped after the grant left the grant's own time here.
  if (previous?.createdAt) await updateBundleSubscriptionFields(hashedSub, bundleId, { createdAt: previous.createdAt });
  await restoreBooksFor(hashedSub, bundleId);

  const replaced = includedPaidBundles(catalog, bundleId, bundles, { test });
  if (previous && !replaced.includes(previous)) replaced.push(previous);
  for (const bundle of replaced) {
    if (bundle.stripeSubscriptionId !== current.id) {
      await cancelReplacedSubscription({ stripe, subscriptionId: bundle.stripeSubscriptionId, replacement: current });
    }
    await updateBundleSubscriptionFields(hashedSub, bundle.bundleId, {
      expiry: new Date().toISOString(),
      subscriptionStatus: "canceled",
      cancelAtPeriodEnd: false,
      stripeSubscriptionId: null,
      stripeCustomerId: null,
    });
  }

  await stripe.subscriptions.update(current.id, { metadata: { bundleId } });
  const cancelAtPeriodEnd = cancelsAtPeriodEnd(current);
  const changes = {
    bundleId,
    previousBundleId: heldId,
    status: current.status,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    tokensGrantedAt: new Date().toISOString(),
  };
  const moved = { subscription: current, subRecord: { ...subRecord, ...changes } };
  const { updated } = await updateSubscription(`stripe#${current.id}`, changes, { test, whileBundleId: heldId });
  // Another delivery finished the change first, and said so.
  if (!updated) return moved;
  const endedBundleIds = replaced.map((b) => b.bundleId);
  logger.info({ message: "Subscription moved to another bundle", hashedSub, bundleId, endedBundleIds, subscriptionId: current.id });
  await publishActivityEvent({
    event: "subscription-changed",
    site: "submit",
    summary: `Subscription changed: ${heldId} to ${bundleId}`,
    actor: subRecord.actor || (test ? "test-user" : "customer"),
    flow: "user-journey",
    detail: { bundleId, previousBundleId: heldId, endedBundleIds, subscriptionId: current.id, hashedSub },
  });
  return moved;
}

async function handleCheckoutComplete(session, { test = false } = {}) {
  const hashedSub = session.metadata?.hashedSub || session.client_reference_id;
  let bundleId = session.metadata?.bundleId || "resident-pro";
  const subscriptionId = session.subscription;
  const customerId = session.customer;
  const customerEmail = session.customer_email || session.customer_details?.email || "";

  if (!hashedSub) {
    logger.error({ message: "checkout.session.completed missing hashedSub in metadata", sessionId: session.id });
    return;
  }

  // Stripe's own livemode flag mostly tracks synthetic vs real traffic (probe lanes only
  // ever check out with test-mode price ids) but it is not the same signal every other
  // activity event now classifies by, and it says nothing on the subscription or bundle
  // record itself. Derive actor from the customer's email, the same rule as everywhere else,
  // and store it on both records so the later lifecycle events on this subscription (and the
  // DynamoDB stream projection to analytics) can read it back without knowing Stripe mode.
  await warmOperators();
  const actor = classifyActor(customerEmail);
  setCallActor(actor);

  logger.info({ message: "Processing checkout.session.completed", hashedSub, bundleId, subscriptionId });

  // Retrieve subscription details from Stripe for period info, and in live mode the card that pays
  // it, for the filing fee card index.
  let currentPeriodEnd = null;
  let currentPeriodStart = null;
  let subscriptionFingerprint = null;
  let subscription = null;
  const storedRecord = subscriptionId ? await getSubscription(`stripe#${subscriptionId}`) : null;
  if (subscriptionId) {
    try {
      const stripe = await getStripeClient({ test });
      subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["default_payment_method"] });
      const period = subscriptionPeriod(subscription);
      currentPeriodEnd = period.end ? new Date(period.end * 1000).toISOString() : null;
      currentPeriodStart = period.start ? new Date(period.start * 1000).toISOString() : null;
      const method = subscription.default_payment_method;
      subscriptionFingerprint = typeof method === "object" ? (method?.card?.fingerprint ?? null) : null;
      // An event that arrives late or again can name a bundle that the subscription has left.
      bundleId = bundleIdOfSubscription(loadCatalogFromRoot(), subscription) ?? bundleId;
    } catch (error) {
      logger.warn({ message: "Failed to retrieve subscription details", subscriptionId, error: error.message });
      bundleId = storedRecord?.bundleId ?? bundleId;
    }
  }

  // The first checkout's event, repeated once its subscription sells another bundle: the change is what is left to do.
  if (storedRecord && (storedRecord.previousBundleId || storedRecord.bundleId !== bundleId)) {
    logger.info({ message: "Checkout event repeated after a bundle change, no new grant", hashedSub, bundleId, subscriptionId });
    if (subscription) await followBundleChange({ stripe: await getStripeClient({ test }), subscription, subRecord: storedRecord, test });
    return;
  }

  // Grant bundle using hashedSub directly (webhook doesn't know the original user sub)
  const tokensGranted = getCatalogTokensGranted(bundleId);
  const bundleRecord = buildSubscriptionBundleRecord({
    bundleId,
    expiry: currentPeriodEnd || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    currentPeriodEnd,
    test,
    subscriptionId,
    customerId,
    status: "active",
    actor,
  });

  const acquisition = acquisitionFromStripeMetadata(session.metadata);
  if (acquisition) {
    bundleRecord.acquisition = acquisition;
  }

  await putBundleByHashedSub(hashedSub, bundleRecord);
  logger.info({ message: "Bundle granted via webhook", hashedSub, bundleId, tokensGranted });

  // A checkout is how a lapsed subscriber resubscribes (Stripe issues a new subscription id
  // rather than reviving the deleted one), so this is also where a sandboxed book gets restored.
  await restoreBooksFor(hashedSub, bundleId);

  // Store subscription record for audit trail
  if (subscriptionId) {
    const now = new Date();
    const subscriptionRecord = {
      pk: `stripe#${subscriptionId}`,
      hashedSub,
      stripeCustomerId: customerId || null,
      bundleId,
      status: "active",
      currentPeriodStart,
      currentPeriodEnd,
      canceledAt: null,
      createdAt: now.toISOString(),
      actor,
      livemode: test !== true,
    };
    // Only a test-mode event proves a test row; a live-mode row never gets a ttl here.
    const retention = subscriptionRetention({ test }, now);
    if (retention) {
      subscriptionRecord.ttl = retention.ttl;
      subscriptionRecord.ttl_datestamp = retention.ttl_datestamp;
    }
    await putSubscription(subscriptionRecord);
    logger.info({ message: "Subscription record stored", subscriptionId, hashedSub });
    if (!test && subscriptionFingerprint) await putCardIndexEntry(subscriptionFingerprint, subscriptionId);
  }

  await publishActivityEvent({
    event: "subscription-activated",
    site: "submit",
    summary: `Subscription activated: ${bundleId} for ${maskEmail(customerEmail)}`,
    actor,
    flow: "user-journey",
    // Stripe webhooks never see the raw Cognito sub, only the hashedSub set as
    // checkout metadata — pass it straight through in detail rather than via
    // userSub, which would hash it a second time.
    detail: { bundleId, subscriptionId, hashedSub },
  });

  await requestCustomerEmail({
    kind: "subscription-started",
    to: customerEmail,
    hashedSub,
    synthetic: test,
    data: { bundleId, currentPeriodEnd, ...(session.metadata?.language === "cy" ? { language: "cy" } : {}) },
  });
}

// A Checkout Session in `payment` mode is a one-off activity charge (billingActivityCheckoutPost.js),
// not a bundle subscription — handleCheckoutComplete handles `subscription` mode; the ingestHandler
// switch below routes to this instead when session.mode is "payment". A filing fee is checked
// again here, now that Stripe shows the card and the risk score, and refunded when it fails.
async function handleActivityChargeComplete(session, { test = false } = {}) {
  const hashedSub = session.metadata?.hashedSub;
  const activityId = session.metadata?.activityId;
  const subjectKey = session.metadata?.subjectKey;

  if (session.payment_link) {
    logger.info({ message: "Payment Link checkout, no activity charge", sessionId: session.id, paymentLink: session.payment_link });
    return;
  }

  if (!hashedSub || !activityId || !subjectKey) {
    logger.error({ message: "checkout.session.completed (payment mode) missing metadata", sessionId: session.id });
    return;
  }

  logger.info({ message: "Processing activity charge checkout.session.completed", hashedSub, activityId, sessionId: session.id });

  const existing = await chargeByHashedSub(hashedSub, activityId, subjectKey);
  if (existing?.stripeSessionId === session.id) {
    logger.info({
      message: "Activity charge for this session already recorded, redelivery ignored",
      hashedSub,
      activityId,
      sessionId: session.id,
    });
    return;
  }

  const customerEmail = session.customer_email || session.customer_details?.email || "";
  await warmOperators();
  const actor = classifyActor(customerEmail);
  setCallActor(actor);
  const amountPence = session.amount_total ?? null;
  const chargeDetails = {
    stripeSessionId: session.id,
    stripePaymentIntentId: session.payment_intent || null,
    amount: amountPence,
    currency: session.currency ?? null,
    // Which of an activity's keyed prices was paid, and in which Stripe mode: a route checks the
    // price against the service it files, and a refund goes to the same mode's account.
    priceKey: session.metadata?.priceKey ?? null,
    stripeLivemode: session.livemode === true,
  };

  if (!isFeeGatedActivity(activityId)) {
    const recorded = await recordPaidChargeByHashedSub(hashedSub, activityId, subjectKey, chargeDetails);
    await publishChargePaid({ activityId, subjectKey, hashedSub, recorded, customerEmail, actor, detail: {} });
    return;
  }

  const stripe = await getStripeClient({ test });
  const paymentIntent = await stripe.paymentIntents.retrieve(session.payment_intent, { expand: ["latest_charge"] });
  const charge = typeof paymentIntent.latest_charge === "object" ? paymentIntent.latest_charge : null;
  if (charge?.refunded) {
    logger.info({ message: "Fee payment already refunded at Stripe, event ignored", hashedSub, activityId, sessionId: session.id });
    return;
  }

  const fingerprint = charge?.payment_method_details?.card?.fingerprint ?? null;
  const bundles = await getBundlesByHashedSub(hashedSub);
  const operator = await isOperatorEmail(customerEmail);
  const standing = subscriptionStanding(bundles, { operator });
  const refusedCode = await feePaymentRefusal({ stripe, test, hashedSub, charge, fingerprint, standing, bundles, operator, amountPence });

  if (refusedCode) {
    await refuseFeePayment({
      stripe,
      hashedSub,
      activityId,
      subjectKey,
      paymentIntent,
      charge,
      chargeDetails,
      refusedCode,
      actor,
      customerEmail,
    });
    return;
  }

  const recorded = await recordPaidChargeByHashedSub(hashedSub, activityId, subjectKey, chargeDetails);
  if (!recorded) {
    // Another session's charge for this filing is paid, used or disputed: no filing can spend this one.
    await refuseFeePayment({
      stripe,
      hashedSub,
      activityId,
      subjectKey,
      paymentIntent,
      charge,
      chargeDetails,
      refusedCode: FEE_REFUSAL_CODES.alreadyPaid,
      actor,
      customerEmail,
      record: false,
    });
    return;
  }

  const unseasoned = !standing.seasoned;
  if (unseasoned && amountPence) await addUnseasonedDayTotal(new Date().toISOString().slice(0, 10), amountPence);
  if (!test && fingerprint && standing.subscriptionId) await putCardIndexEntry(fingerprint, standing.subscriptionId);
  await publishChargePaid({
    activityId,
    subjectKey,
    hashedSub,
    recorded,
    customerEmail,
    actor,
    detail: { amountPence, unseasoned, paymentIntentId: chargeDetails.stripePaymentIntentId },
  });
  const synthetic = test || isSyntheticActor(actor);
  await requestCustomerEmail({ kind: "filing-fee-paid", hashedSub, synthetic, data: { activityId, amountPence, unseasoned } });
  if (amountPence) {
    try {
      await requestFeeCapNotices({ hashedSub, amountPence, unseasoned, synthetic });
    } catch (error) {
      // The payment is recorded, so a re-delivery would stop before this point: tell the operator
      // the caps went unchecked rather than fail the webhook.
      logger.warn({ message: "Filing fee caps not checked after a recorded payment", hashedSub, activityId, error: error.message });
      await requestCustomerEmail({ kind: "filing-fee-cap", hashedSub, synthetic, data: { cap: "unchecked", amountPence } });
    }
  }
}

// A test or probe account's notices go to the test sink, as its customer emails do.
const SYNTHETIC_ACTORS = new Set(["test-user", "probe"]);

function isSyntheticActor(actor) {
  return SYNTHETIC_ACTORS.has(actor);
}

// The actor class of the account a disputed or warned payment belongs to, or null when unknown.
function disputedPaymentActor(payment) {
  if (payment.kind === "fee") return payment.customerEmail ? classifyActor(payment.customerEmail) : null;
  return payment.record?.actor ?? null;
}

const CAP_COUNTED_STATUSES = new Set(["paid", "used", "disputed"]);
const ENVIRONMENT_CAP_THRESHOLDS = [0.8, 1];
const DAY_MS = 24 * 60 * 60 * 1000;

// Whether a payment took a total from below a threshold of a cap to at or above it.
function crossed(totalPence, amountPence, capPence, threshold) {
  const line = capPence * threshold;
  return totalPence >= line && totalPence - amountPence < line;
}

// After a fee payment: tell the operator when the payer's total reached the subscriber cap, and,
// for an unseasoned payer, when unseasoned subscribers' fees together crossed 80% or reached the
// environment cap, over the cap window.
async function requestFeeCapNotices({ hashedSub, amountPence, unseasoned, synthetic }) {
  const settings = feeGateSettings();
  const windowStart = new Date(Date.now() - settings.windowDays * DAY_MS);
  const notice = (cap, threshold, totalPence, capPence) =>
    requestCustomerEmail({
      kind: "filing-fee-cap",
      hashedSub,
      synthetic,
      data: { cap, threshold, totalPence, capPence, windowDays: settings.windowDays },
    });

  const subscriberTotal = (await queryChargesCreatedSince(hashedSub, windowStart.toISOString()))
    .filter((charge) => CAP_COUNTED_STATUSES.has(charge.status))
    .reduce((sum, charge) => sum + Number(charge.amount ?? 0), 0);
  if (crossed(subscriberTotal, amountPence, settings.subscriberCapPence, 1)) {
    await notice("subscriber", 1, subscriberTotal, settings.subscriberCapPence);
  }

  if (!unseasoned) return;
  const environmentTotal = (await queryUnseasonedDayTotalsSince(windowStart.toISOString().slice(0, 10))).reduce(
    (sum, entry) => sum + entry.pence,
    0,
  );
  for (const threshold of ENVIRONMENT_CAP_THRESHOLDS) {
    if (crossed(environmentTotal, amountPence, settings.environmentCapPence, threshold)) {
      await notice("environment", threshold, environmentTotal, settings.environmentCapPence);
    }
  }
}

async function publishChargePaid({ activityId, subjectKey, hashedSub, recorded, customerEmail, actor, detail }) {
  await publishActivityEvent({
    event: "activity-charge-paid",
    site: "submit",
    summary: `Activity charge paid: ${activityId} for ${maskEmail(customerEmail)}`,
    actor,
    flow: "user-journey",
    detail: { activityId, subjectKey, hashedSub, recorded, ...detail },
  });
}

// A card is another account's when the index holds a subscription whose record names another account.
async function cardBelongsToAnotherAccount(fingerprint, hashedSub) {
  for (const subscriptionId of await querySubscriptionIdsForCard(fingerprint)) {
    const record = await getSubscription(`stripe#${subscriptionId}`);
    if (record?.hashedSub && record.hashedSub !== hashedSub) return true;
  }
  return false;
}

async function subscriptionCardFingerprint(stripe, subscriptionId) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["default_payment_method"] });
  const method = subscription.default_payment_method;
  return typeof method === "object" ? (method?.card?.fingerprint ?? null) : null;
}

// The checks a completed fee payment passes before it is recorded, in order; the first refusal's code, or null.
async function feePaymentRefusal({ stripe, test, hashedSub, charge, fingerprint, standing, bundles, operator, amountPence }) {
  const riskLevel = charge?.outcome?.risk_level;
  if (riskLevel === "elevated" || riskLevel === "highest") {
    await holdAccount({ hashedSub, holdId: charge.id, reason: `fee payment risk level ${riskLevel}`, chargeId: charge.id, test });
    return FEE_REFUSAL_CODES.held;
  }
  if (!standing.seasoned && standing.subscriptionId) {
    const subscriptionFingerprint = await subscriptionCardFingerprint(stripe, standing.subscriptionId);
    if (!subscriptionFingerprint || subscriptionFingerprint !== fingerprint) return FEE_REFUSAL_CODES.cardNotSubscription;
  }
  if (!test && fingerprint && (await cardBelongsToAnotherAccount(fingerprint, hashedSub))) return FEE_REFUSAL_CODES.cardOtherAccount;
  const gate = await feeGate({ hashedSub, bundles, amountPence: amountPence ?? 0, operator });
  return gate.allowed ? null : gate.code;
}

// Refunds a refused fee payment, or records it disputed when Stripe already shows a dispute, and
// publishes fee-refused. record: false refunds a payment whose subject already has a live charge.
async function refuseFeePayment({
  stripe,
  hashedSub,
  activityId,
  subjectKey,
  paymentIntent,
  charge,
  chargeDetails,
  refusedCode,
  actor,
  customerEmail,
  record = true,
}) {
  let refundId = null;
  if (charge?.disputed) {
    if (record)
      await recordRefusedChargeByHashedSub(hashedSub, activityId, subjectKey, { ...chargeDetails, status: "disputed", refusedCode });
  } else {
    const refund = await stripe.refunds.create(
      { payment_intent: paymentIntent.id, metadata: { activityId, subjectKey } },
      { idempotencyKey: refundIdempotencyKey(paymentIntent.id) },
    );
    refundId = refund.id;
    if (record) {
      await recordRefusedChargeByHashedSub(hashedSub, activityId, subjectKey, {
        ...chargeDetails,
        status: "refunded",
        refusedCode,
        stripeRefundId: refund.id,
        refundedAt: new Date().toISOString(),
      });
    }
  }
  logger.warn({ message: "Fee payment refused", hashedSub, activityId, refusedCode, refundId });
  await publishActivityEvent({
    event: "fee-refused",
    site: "submit",
    summary: `Fee payment refused (${refusedCode}): ${activityId} for ${maskEmail(customerEmail)}`,
    actor,
    flow: "user-journey",
    detail: {
      activityId,
      subjectKey,
      hashedSub,
      refusedCode,
      refundId,
      amountPence: chargeDetails.amount,
      disputed: charge?.disputed === true,
    },
  });
}

async function handleInvoicePaid(invoice, { test = false } = {}) {
  const subscriptionId = subscriptionIdFromInvoice(invoice);
  if (!subscriptionId) {
    logger.info({ message: "invoice.paid without subscription, skipping", invoiceId: invoice.id });
    return;
  }

  logger.info({ message: "Processing invoice.paid", subscriptionId, invoiceId: invoice.id });

  const storedRecord = await getSubscription(`stripe#${subscriptionId}`);
  if (!storedRecord) {
    // Stripe sends the first invoice and checkout.session.completed together, so the record may
    // not exist yet. The subscription metadata on the invoice names the account; checkout.session.completed
    // writes the token and bundle fields.
    const metadata = invoice.parent?.subscription_details?.metadata;
    if (!metadata?.hashedSub) {
      logger.warn({ message: "No subscription record found for invoice.paid", subscriptionId });
      return;
    }
    logger.info({
      message: "invoice.paid before the subscription record: accruing from invoice metadata",
      subscriptionId,
      invoiceId: invoice.id,
    });
    const { hashedSub, bundleId, actor } = metadata;
    if (actor) setCallActor(actor);
    try {
      const stripe = await getStripeClient({ test });
      await accrueCommission({ invoice, subscriptionId, subRecord: { hashedSub, bundleId, actor }, stripe });
    } catch (error) {
      logger.error({ message: "Commission accrual failed", invoiceId: invoice.id, error: error.message });
    }
    return;
  }

  if (storedRecord.actor) setCallActor(storedRecord.actor);

  // The new period end comes from Stripe alone. A failed retrieve or a reply without a period end
  // throws so Stripe redelivers the event: writing the record's old period end back would leave
  // the bundle expired after a paid renewal.
  const stripe = await getStripeClient({ test });
  const retrieved = await stripe.subscriptions.retrieve(subscriptionId);
  // The final invoice of a subscription that a change replaced only credits its unused part, and Stripe reports it as paid.
  if (isOver(retrieved) && !invoice.amount_paid) {
    logger.info({ message: "invoice.paid took no payment for an ended subscription, its bundle stays ended", subscriptionId });
    return;
  }
  const { subscription, subRecord, unpaidChange } = await followBundleChange({
    stripe,
    subscription: retrieved,
    subRecord: storedRecord,
    test,
  });
  if (unpaidChange) return;
  const { hashedSub, bundleId } = subRecord;
  const tokensGranted = getCatalogTokensGranted(bundleId);
  const period = subscriptionPeriod(subscription);
  if (!period.end) {
    logger.error({ message: "invoice.paid: Stripe subscription carries no period end", subscriptionId, invoiceId: invoice.id });
    throw new Error(`Stripe subscription ${subscriptionId} carries no period end`);
  }
  const currentPeriodEnd = new Date(period.end * 1000).toISOString();

  const actor = subRecord.actor || (test ? "test-user" : "customer");
  const customerId =
    subRecord.stripeCustomerId || (typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id);

  // The period dates and the subscription link go in one update, which also moves the item's TTL. An
  // item that earlier updates created alone, or that DynamoDB deleted, gets its link back here.
  // A paid renewal seasons the subscriber for filing fees.
  const renewedAt = invoice.billing_reason === "subscription_cycle" ? new Date().toISOString() : null;
  // An invoice made before the present tokens were granted paid for tokens that are gone.
  const invoicedAt = invoice.created ? new Date(invoice.created * 1000).toISOString() : null;
  const isBeforeGrant = Boolean(invoicedAt && subRecord.tokensGrantedAt && invoicedAt <= subRecord.tokensGrantedAt);
  const renewal = await updateBundleSubscriptionFields(hashedSub, bundleId, {
    currentPeriodEnd,
    expiry: currentPeriodEnd,
    actor,
    stripeSubscriptionId: subscriptionId,
    stripeCustomerId: customerId || null,
    subscriptionStatus: subscription.status,
    cancelAtPeriodEnd: cancelsAtPeriodEnd(subscription),
    ...(renewedAt ? { renewedAt } : {}),
  });

  if (renewal.reason === BUNDLE_MISSING) {
    // A paid renewal with no bundle item grants the whole bundle again, with a fresh token count.
    logger.warn({ message: "invoice.paid: bundle item missing, granting the bundle again", hashedSub, bundleId, subscriptionId });
    await putBundleByHashedSub(hashedSub, {
      ...buildSubscriptionBundleRecord({
        bundleId,
        expiry: currentPeriodEnd,
        currentPeriodEnd,
        test,
        subscriptionId,
        customerId,
        status: subscription.status,
        actor,
      }),
      ...(renewedAt ? { renewedAt } : {}),
    });
  } else if (invoice.billing_reason !== "subscription_update" && !isUnlimitedTokenGrant(tokensGranted) && !isBeforeGrant) {
    // Reset tokens for the new billing period - an unlimited grant (the resident-tax-agent practice
    // licence) carries no count, so there is nothing to reset. The grant of a changed bundle set its tokens.
    warnWhenBundleMissing(await resetTokensByHashedSub(hashedSub, bundleId, tokensGranted, nextTokenResetAt(bundleId, currentPeriodEnd)), {
      hashedSub,
      bundleId,
      subscriptionId,
      handler: "invoice.paid token reset",
    });
  }

  // Update subscription record
  await updateSubscription(
    `stripe#${subscriptionId}`,
    {
      currentPeriodEnd,
      status: "active",
      ...(invoicedAt && !isBeforeGrant ? { tokensGrantedAt: invoicedAt } : {}),
    },
    { test },
  );

  logger.info({ message: "Renewal recorded on invoice.paid", hashedSub, bundleId, tokensGranted, isBeforeGrant });

  await publishActivityEvent({
    event: "subscription-renewed",
    site: "submit",
    summary: `Subscription renewed: ${bundleId}`,
    // The record's own actor, set once from the customer's email at checkout, so a probe
    // lane's renewals classify the same way its checkout did. Older records written before
    // that field existed fall back to the Stripe test/live mode flag.
    actor,
    flow: "user-journey",
    detail: { bundleId, subscriptionId, hashedSub },
  });

  try {
    await accrueCommission({ invoice, subscriptionId, subRecord, stripe });
  } catch (error) {
    logger.error({ message: "Commission accrual failed", invoiceId: invoice.id, error: error.message });
  }
}

async function reverseCommission(chargeId, reason) {
  try {
    await reverseCommissionForCharge(chargeId, reason);
  } catch (error) {
    logger.error({ message: "Commission reversal failed", chargeId, reason, error: error.message });
  }
}

async function handleSubscriptionUpdated(eventSubscription, { test = false } = {}) {
  logger.info({
    message: "Processing customer.subscription.updated",
    subscriptionId: eventSubscription.id,
    status: eventSubscription.status,
  });

  const storedRecord = await getSubscription(`stripe#${eventSubscription.id}`);
  if (!storedRecord) {
    logger.warn({ message: "No subscription record found for subscription.updated", subscriptionId: eventSubscription.id });
    return;
  }

  const { subscription, subRecord, unpaidChange } = await followBundleChange({
    stripe: await getStripeClient({ test }),
    subscription: eventSubscription,
    subRecord: storedRecord,
    test,
  });
  if (unpaidChange) return;

  const { hashedSub, bundleId } = subRecord;

  // Update bundle subscription status
  warnWhenBundleMissing(
    await updateBundleSubscriptionFields(hashedSub, bundleId, {
      subscriptionStatus: subscription.status,
      cancelAtPeriodEnd: cancelsAtPeriodEnd(subscription),
    }),
    { hashedSub, bundleId, subscriptionId: subscription.id, handler: "subscription.updated" },
  );

  // Update subscription record
  await updateSubscription(
    `stripe#${subscription.id}`,
    {
      status: subscription.status,
      cancelAtPeriodEnd: cancelsAtPeriodEnd(subscription),
    },
    { test },
  );

  logger.info({ message: "Subscription status updated", hashedSub, bundleId, status: subscription.status });

  // Stripe rolls the period before it finalises and pays the renewal invoice, an hour or more
  // later and longer while a card is retried. An active subscription's new period end extends
  // access now; tokens stay with invoice.paid.
  const period = subscriptionPeriod(subscription);
  if (subscription.status === "active" && period.end) {
    const newPeriodEnd = new Date(period.end * 1000).toISOString();
    if (!subRecord.currentPeriodEnd || new Date(newPeriodEnd) > new Date(subRecord.currentPeriodEnd)) {
      warnWhenBundleMissing(
        await updateBundleSubscriptionFields(hashedSub, bundleId, { currentPeriodEnd: newPeriodEnd, expiry: newPeriodEnd }),
        {
          hashedSub,
          bundleId,
          subscriptionId: subscription.id,
          handler: "subscription.updated expiry",
        },
      );
      await updateSubscription(`stripe#${subscription.id}`, { currentPeriodEnd: newPeriodEnd }, { test });
      logger.info({ message: "Bundle expiry extended on subscription.updated", hashedSub, bundleId, currentPeriodEnd: newPeriodEnd });
    }
  }

  // Notify when user schedules cancellation via Stripe portal
  if (cancelsAtPeriodEnd(subscription)) {
    await publishActivityEvent({
      event: "subscription-cancellation-scheduled",
      site: "submit",
      summary: `Cancellation scheduled: ${bundleId}`,
      actor: subRecord.actor || (test ? "test-user" : "customer"),
      flow: "user-journey",
      detail: { bundleId, subscriptionId: subscription.id, hashedSub },
    });
  }
}

async function handleSubscriptionDeleted(subscription, { test = false } = {}) {
  logger.info({
    message: "Processing customer.subscription.deleted",
    subscriptionId: subscription.id,
  });

  const subRecord = await getSubscription(`stripe#${subscription.id}`);
  if (!subRecord) {
    logger.warn({ message: "No subscription record found for subscription.deleted", subscriptionId: subscription.id });
    return;
  }

  const { hashedSub, bundleId } = subRecord;

  // Mark bundle subscription as canceled
  warnWhenBundleMissing(
    await updateBundleSubscriptionFields(hashedSub, bundleId, {
      subscriptionStatus: "canceled",
      cancelAtPeriodEnd: false,
    }),
    { hashedSub, bundleId, subscriptionId: subscription.id, handler: "subscription.deleted" },
  );

  // Update subscription record
  const endedAt = new Date(subscription.ended_at * 1000);
  const retention = endedSubscriptionRetention({ test }, endedAt, new Date());
  await updateSubscription(
    `stripe#${subscription.id}`,
    {
      status: "canceled",
      canceledAt: endedAt.toISOString(),
      ttl: retention.ttl,
      ttl_datestamp: retention.ttl_datestamp,
    },
    { test },
  );

  const booksOutcome = await lapseBooksUnlessEntitled(hashedSub, bundleId);

  logger.info({ message: "Subscription canceled", hashedSub, bundleId, booksOutcome });

  await publishActivityEvent({
    event: "subscription-canceled",
    site: "submit",
    summary: `Subscription canceled: ${bundleId}`,
    actor: subRecord.actor || (test ? "test-user" : "customer"),
    flow: "user-journey",
    detail: { bundleId, subscriptionId: subscription.id, hashedSub },
  });
}

async function handlePaymentFailed(invoice, { test = false } = {}) {
  const subscriptionId = subscriptionIdFromInvoice(invoice);
  logger.warn({
    message: "Processing invoice.payment_failed",
    subscriptionId,
    invoiceId: invoice.id,
  });

  if (!subscriptionId) return;

  const subRecord = await getSubscription(`stripe#${subscriptionId}`);
  if (!subRecord) {
    logger.warn({ message: "No subscription record found for payment_failed", subscriptionId });
    return;
  }

  const { hashedSub, bundleId } = subRecord;

  // The payment for a change of bundle failed: the period already paid for is not in doubt.
  if (invoice.billing_reason === "subscription_update") {
    logger.info({ message: "Payment for a bundle change failed, the bundle stays as it was", hashedSub, bundleId, subscriptionId });
    await publishActivityEvent({
      event: "payment-failed",
      site: "submit",
      summary: `Payment failed for a change from ${bundleId}`,
      actor: subRecord.actor || (test ? "test-user" : "customer"),
      flow: "user-journey",
      detail: { bundleId, subscriptionId, hashedSub, billingReason: invoice.billing_reason },
    });
    return;
  }

  // Stripe sends an event again for three days, so the payment may have been made since.
  const { status } = await (await getStripeClient({ test })).subscriptions.retrieve(subscriptionId);
  if (isPaidUp({ status }) || isOver({ status })) {
    logger.info({
      message: "invoice.payment_failed is out of date, the bundle stays as it is",
      hashedSub,
      bundleId,
      subscriptionId,
      status,
    });
    return;
  }

  // Mark bundle as past_due so the UI can reflect payment issues
  warnWhenBundleMissing(await updateBundleSubscriptionFields(hashedSub, bundleId, { subscriptionStatus: "past_due" }), {
    hashedSub,
    bundleId,
    subscriptionId,
    handler: "payment_failed",
  });

  // Update subscription record
  await updateSubscription(
    `stripe#${subscriptionId}`,
    {
      status: "past_due",
    },
    { test },
  );

  logger.info({ message: "Subscription marked as past_due after payment failure", hashedSub, bundleId });

  await publishActivityEvent({
    event: "payment-failed",
    site: "submit",
    summary: `Payment failed: ${bundleId}`,
    actor: subRecord.actor || (test ? "test-user" : "customer"),
    flow: "user-journey",
    detail: { bundleId, subscriptionId, hashedSub },
  });
}

const idOf = (value) => (typeof value === "string" ? value : (value?.id ?? null));

/**
 * The account and the kind of the payment a dispute or an early fraud warning names. A filing fee
 * payment is found by the Checkout Session that took it, whose metadata names the account, the
 * activity and the subject. A subscription payment is found through its invoice: the account is the
 * subscription record's, or the invoice's subscription metadata's when the record is not yet written.
 * @returns {Promise<{kind: "fee", hashedSub: string, activityId: string, subjectKey: string, customerEmail: string|null}
 *   | {kind: "subscription", hashedSub: string|null, subscriptionId: string|null, record: object|null}
 *   | {kind: "unknown", hashedSub: null}>}
 */
async function resolveDisputedPayment(stripe, { chargeId, paymentIntentId }) {
  let paymentIntent = paymentIntentId;
  if (!paymentIntent && chargeId) paymentIntent = idOf((await stripe.charges.retrieve(chargeId)).payment_intent);
  if (!paymentIntent) return { kind: "unknown", hashedSub: null };

  const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 1 });
  const session = sessions.data?.[0];
  const { hashedSub, activityId, subjectKey } = session?.metadata ?? {};
  if (session?.mode === "payment" && hashedSub && activityId && subjectKey) {
    return {
      kind: "fee",
      hashedSub,
      activityId,
      subjectKey,
      customerEmail: session.customer_details?.email || session.customer_email || null,
    };
  }

  const payments = await stripe.invoicePayments.list({ payment: { type: "payment_intent", payment_intent: paymentIntent }, limit: 1 });
  const invoiceRef = payments.data?.[0]?.invoice;
  if (!invoiceRef) return { kind: "unknown", hashedSub: null };
  const invoice = typeof invoiceRef === "string" ? await stripe.invoices.retrieve(invoiceRef) : invoiceRef;
  const subscriptionId = subscriptionIdFromInvoice(invoice);
  const record = subscriptionId ? await getSubscription(`stripe#${subscriptionId}`) : null;
  return {
    kind: "subscription",
    hashedSub: record?.hashedSub ?? invoice.parent?.subscription_details?.metadata?.hashedSub ?? null,
    subscriptionId,
    record,
  };
}

// The resolved payment, or an unknown one when Stripe could not be read: the dispute is then
// handled as before, accepted with no account held.
async function resolveOrUnknown(stripe, references) {
  try {
    return await resolveDisputedPayment(stripe, references);
  } catch (error) {
    logger.warn({ message: "Could not resolve the payment a dispute or warning names", ...references, error: error.message });
    return { kind: "unknown", hashedSub: null };
  }
}

async function flagDisputedSubscription(payment, dispute, { test }) {
  const { record, subscriptionId } = payment;
  if (!record) {
    logger.warn({ message: "No subscription record found for dispute flagging", subscriptionId });
    return;
  }
  await updateSubscription(`stripe#${subscriptionId}`, { disputed: true, disputeId: dispute.id }, { test });
  warnWhenBundleMissing(await updateBundleSubscriptionFields(record.hashedSub, record.bundleId, { disputed: true }), {
    hashedSub: record.hashedSub,
    bundleId: record.bundleId,
    subscriptionId,
    handler: "dispute",
  });
  logger.info({ message: "Dispute flagged on subscription and bundle", disputeId: dispute.id, subscriptionId });
}

// Accepts a dispute: a subscription costs less than contesting it, and a fee whose filing was not
// accepted bought nothing to show.
async function acceptDispute(stripe, dispute) {
  try {
    await stripe.disputes.close(dispute.id);
    logger.info({ message: "Dispute accepted", disputeId: dispute.id });
  } catch (closeErr) {
    // Non-fatal: the dispute may already be closed, or in a state that does not allow closing.
    logger.warn({ message: "Failed to accept dispute", disputeId: dispute.id, error: closeErr.message });
  }
}

/**
 * A dispute holds the account it resolves to. A filing fee payment whose filing Companies House
 * accepted is contested with the evidence; any other fee payment is accepted and its charge can no
 * longer be spent; a subscription payment is flagged and accepted.
 */
async function contestFeeDispute({ stripe, dispute, charge, payment, chargeId, test }) {
  const evidence = feeDisputeEvidence({ dispute, charge, customerEmail: payment.customerEmail });
  await stripe.disputes.update(dispute.id, { evidence, submit: true });
  logger.info({ message: "Fee dispute contested with evidence", disputeId: dispute.id, activityId: payment.activityId });
  await publishActivityEvent({
    event: "fee-dispute-contested",
    site: "submit",
    summary: `Fee dispute contested: ${dispute.id} (${payment.activityId})`,
    actor: test ? "test-user" : "customer",
    flow: "user-journey",
    detail: { hashedSub: payment.hashedSub, holdId: dispute.id, disputeId: dispute.id, chargeId, activityId: payment.activityId },
  });
}

async function handleDisputeCreated(dispute, { test }) {
  const chargeId = idOf(dispute.charge);
  logger.warn({ message: "Dispute created (alert)", disputeId: dispute.id, chargeId });
  const stripe = await getStripeClient({ test });
  const payment = await resolveOrUnknown(stripe, { chargeId, paymentIntentId: idOf(dispute.payment_intent) });

  if (payment.hashedSub) {
    await holdAccount({ hashedSub: payment.hashedSub, holdId: dispute.id, reason: "dispute", chargeId, test });
  }

  let outcome = "accepted";
  if (payment.kind === "fee") {
    const charge = await chargeByHashedSub(payment.hashedSub, payment.activityId, payment.subjectKey);
    if (charge?.acceptedAt) {
      outcome = "contested";
      // Stripe refuses a second submission of evidence, so a redelivered event whose dispute already
      // carries the evidence is done: it neither submits again nor publishes the contest again.
      const current = await stripe.disputes.retrieve(dispute.id);
      if ((current?.evidence_details?.submission_count ?? 0) > 0) {
        logger.info({ message: "Fee dispute evidence already submitted, redelivery done", disputeId: dispute.id });
      } else {
        await contestFeeDispute({ stripe, dispute, charge, payment, chargeId, test });
      }
    } else {
      await acceptDispute(stripe, dispute);
      await markChargeDisputedByHashedSub(payment.hashedSub, payment.activityId, payment.subjectKey, dispute.id);
    }
  } else {
    if (payment.kind === "subscription") await flagDisputedSubscription(payment, dispute, { test });
    else logger.warn({ message: "Could not resolve the payment for dispute", disputeId: dispute.id });
    await acceptDispute(stripe, dispute);
  }

  await publishActivityEvent({
    event: "dispute-created",
    site: "submit",
    summary: [
      `Dispute ${outcome}:`,
      dispute.id,
      `(charge: ${chargeId})`,
      payment.kind === "subscription" && payment.subscriptionId ? `sub: ${payment.subscriptionId}` : "",
      payment.kind === "fee" ? `fee: ${payment.activityId}` : "",
    ]
      .filter(Boolean)
      .join(" "),
    actor: test ? "test-user" : "customer",
    flow: "user-journey",
    detail: {
      disputeId: dispute.id,
      chargeId,
      kind: payment.kind,
      outcome,
      subscriptionId: payment.subscriptionId ?? null,
      hashedSub: payment.hashedSub,
    },
  });
  await requestCustomerEmail({
    kind: "fee-dispute",
    hashedSub: payment.hashedSub ?? UNRESOLVED_ACCOUNT,
    synthetic: test || isSyntheticActor(disputedPaymentActor(payment)),
    data: { disputeId: dispute.id, paymentKind: payment.kind, outcome, activityId: payment.activityId, amountPence: dispute.amount },
  });
  await reverseCommission(chargeId, "dispute");
}

// A dispute Submit won, or a warning that closed, clears that dispute's hold. One the customer won
// keeps the hold until the operator lifts it.
const HOLD_CLEARING_STATUSES = ["won", "warning_closed"];

async function handleDisputeClosed(dispute, { test }) {
  logger.info({ message: "Dispute closed", disputeId: dispute.id, status: dispute.status, reason: dispute.reason });
  if (HOLD_CLEARING_STATUSES.includes(dispute.status)) {
    const stripe = await getStripeClient({ test });
    const payment = await resolveOrUnknown(stripe, { chargeId: idOf(dispute.charge), paymentIntentId: idOf(dispute.payment_intent) });
    if (payment.hashedSub) {
      await clearAccountHold({ hashedSub: payment.hashedSub, holdId: dispute.id, reason: `dispute ${dispute.status}`, test });
    }
  }
  await publishActivityEvent({
    event: "dispute-closed",
    site: "submit",
    summary: `Dispute closed (${dispute.status}): ${dispute.id}`,
    actor: test ? "test-user" : "customer",
    flow: "user-journey",
    detail: { disputeId: dispute.id, status: dispute.status, reason: dispute.reason },
  });
}

/** An early fraud warning holds the account it resolves to, and refunds nothing. */
async function handleEarlyFraudWarning(warning, { test }) {
  const chargeId = idOf(warning.charge);
  logger.warn({ message: "Early fraud warning (alert)", warningId: warning.id, chargeId, fraudType: warning.fraud_type });
  const stripe = await getStripeClient({ test });
  const payment = await resolveOrUnknown(stripe, { chargeId, paymentIntentId: idOf(warning.payment_intent) });
  if (payment.hashedSub) {
    await holdAccount({ hashedSub: payment.hashedSub, holdId: warning.id, reason: "early-fraud-warning", chargeId, test });
  }
  await publishActivityEvent({
    event: "early-fraud-warning",
    site: "submit",
    summary: `Early fraud warning: ${warning.id} (charge: ${chargeId}, ${warning.fraud_type ?? "unknown type"})`,
    actor: test ? "test-user" : "customer",
    flow: "user-journey",
    detail: { hashedSub: payment.hashedSub, holdId: warning.id, chargeId, kind: payment.kind, fraudType: warning.fraud_type ?? null },
  });
  await requestCustomerEmail({
    kind: "early-fraud-warning",
    hashedSub: payment.hashedSub ?? UNRESOLVED_ACCOUNT,
    synthetic: test || isSyntheticActor(disputedPaymentActor(payment)),
    data: { chargeId, fraudType: warning.fraud_type ?? null, paymentKind: payment.kind },
  });
}

export async function ingestHandler(event) {
  await initializeSalt();
  extractRequest(event);
  const rawBody = event.body || "";
  const sig = event.headers?.["stripe-signature"] || event.headers?.["Stripe-Signature"] || "";

  if (!sig) {
    logger.warn({ message: "Missing stripe-signature header" });
    return jsonResponse(400, { error: "Missing stripe-signature header" });
  }

  // Peek at raw body to determine test/live mode BEFORE signature verification.
  // This is safe: we don't trust the body until after constructEvent succeeds.
  let isTestMode = false;
  try {
    const parsed = JSON.parse(rawBody);
    isTestMode = parsed.livemode === false;
  } catch {
    // If body isn't valid JSON, Stripe verification will fail anyway
  }

  // Verify webhook signature using the correct secret for test/live mode
  let stripeEvent;
  try {
    const { secret: webhookSecret, secretId: webhookSecretId } = await resolveWebhookSecret({ test: isTestMode });
    const envKey = isTestMode ? "STRIPE_TEST_WEBHOOK_SECRET" : "STRIPE_WEBHOOK_SECRET";
    const secretSource = process.env[envKey] && !process.env[envKey].startsWith("arn:") ? "env" : "secretsmanager";
    logger.info({ message: "Webhook signature verification attempt", isTestMode, secretSource, hasSignature: !!sig });
    const stripe = await getStripeClient();
    try {
      stripeEvent = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
    } catch (signatureError) {
      // A signature failure may mean the webhook secret was rolled. One forced read of the secret,
      // and one more check, only when the secret now holds another value.
      const refreshedSecret = webhookSecretId ? await refreshAfterAuthFailure(webhookSecretId, webhookSecret) : null;
      if (!refreshedSecret) throw signatureError;
      stripeEvent = stripe.webhooks.constructEvent(rawBody, sig, refreshedSecret);
    }
  } catch (error) {
    logger.error({
      message: "Webhook signature verification failed",
      error: error.message,
      isTestMode,
      hasTestSecretArn: !!process.env.STRIPE_TEST_WEBHOOK_SECRET_ARN,
      hasLiveSecretArn: !!process.env.STRIPE_WEBHOOK_SECRET_ARN,
    });
    return jsonResponse(400, { error: "Invalid webhook signature" });
  }

  logger.info({ message: "Webhook event received", type: stripeEvent.type, eventId: stripeEvent.id, isTestMode });

  // Stripe sets livemode=false for test mode events — use this to select the correct API key
  const test = stripeEvent.livemode === false;
  // Stripe calls the webhook with no signed-in user, so its outbound Stripe calls take the class of
  // the event's account: the Stripe mode until a handler reads the account's own class.
  setCallActor(test ? "test-user" : "customer");

  // Route events to handlers
  try {
    switch (stripeEvent.type) {
      case "checkout.session.completed": {
        const session = stripeEvent.data.object;
        if (session.mode === "payment") {
          await handleActivityChargeComplete(session, { test });
        } else {
          await handleCheckoutComplete(session, { test });
        }
        break;
      }
      case "invoice.paid":
        await handleInvoicePaid(stripeEvent.data.object, { test });
        break;
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(stripeEvent.data.object, { test });
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(stripeEvent.data.object, { test });
        break;
      case "invoice.payment_failed":
        await handlePaymentFailed(stripeEvent.data.object, { test });
        break;
      case "charge.refunded":
        logger.info({ message: "Charge refunded (audit log)", chargeId: stripeEvent.data.object.id });
        await publishActivityEvent({
          event: "charge-refunded",
          site: "submit",
          summary: `Charge refunded: ${stripeEvent.data.object.id}`,
          actor: test ? "test-user" : "customer",
          flow: "user-journey",
          detail: {
            chargeId: stripeEvent.data.object.id,
            paymentIntentId: idOf(stripeEvent.data.object.payment_intent),
            fullyRefunded: stripeEvent.data.object.refunded === true,
          },
        });
        await reverseCommission(stripeEvent.data.object.id, "refund");
        break;
      case "charge.dispute.created":
        await handleDisputeCreated(stripeEvent.data.object, { test });
        break;
      case "charge.dispute.closed":
        await handleDisputeClosed(stripeEvent.data.object, { test });
        break;
      case "radar.early_fraud_warning.created":
        await handleEarlyFraudWarning(stripeEvent.data.object, { test });
        break;
      default:
        // Log text here must avoid the log-based-alarm's trigger words (ERROR, Error,
        // Exception, Unhandled, Task timed out, SEVERE, FATAL) — this is an expected,
        // no-op event type, not a failure, and the alarm fires on the raw log line.
        logger.info({ message: "Ignoring webhook event type not handled by this endpoint", type: stripeEvent.type });
    }
  } catch (error) {
    logger.error({ message: "Error processing webhook event", type: stripeEvent.type, error: error.message });
    return jsonResponse(500, { error: "Webhook processing error" });
  }

  return jsonResponse(200, { received: true });
}
