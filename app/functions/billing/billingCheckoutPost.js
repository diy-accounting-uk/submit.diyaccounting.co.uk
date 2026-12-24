// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-24 Create a Stripe checkout session
// - **Use when:** a caller must pay for a subscription bundle by Stripe Checkout.
// - **Does:** The billingCheckoutPost.js ingestHandler resolves the bundle and interval to a Stripe price id, then creates a Checkout session. The session carries the caller's hashed sub and bundle id as metadata, so billingWebhookPost.js can grant the bundle on payment. billingReturnUrl.js's resolveAllowedReturnTo validates the post-checkout return URL against an allow-list.
// - **Run:** `POST /api/v1/billing/checkout`
// - **Entry:** `app/functions/billing/billingCheckoutPost.js:ingestHandler`; `app/functions/billing/billingReturnUrl.js:resolveAllowedReturnTo`
// - **Files:** app/functions/billing/billingCheckoutPost.js, app/unit-tests/functions/billingCheckoutPost.test.js, app/system-tests/billingCheckout.system.test.js, behaviour-tests/payment.behaviour.test.js, app/lib/stripeClient.js, app/test-support/stripeSimulator.js, app/functions/billing/billingReturnUrl.js
// - **Keywords:** stripe, checkout, billing, subscription payment, price id, return url allow-list
// - **Related:** BILL-25, BILL-26, BILL-28
// @end-capability

// app/functions/billing/billingCheckoutPost.js

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  getHeader,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http409ConflictResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { decodeJwtToken } from "../../lib/jwtHelper.js";
import { isSyntheticTestUserEmail } from "../../lib/syntheticTestUser.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { getStripeClient } from "../../lib/stripeClient.js";
import { checkoutIdempotencyKey } from "../../lib/stripeIdempotency.js";
import { getUserBundles } from "../../data/dynamoDbBundleRepository.js";
import { publishActivityEvent, classifyActor, maskEmail } from "../../lib/activityAlert.js";
import { warmOperators } from "../../lib/operators.js";
import { resolveAllowedReturnTo } from "./billingReturnUrl.js";
import { openBundleChange } from "./bundleChange.js";
import { buildAcquisitionMap, acquisitionToStripeMetadata } from "../../lib/acquisition.js";
import {
  loadCatalogFromRoot,
  getCatalogBundleById,
  isBundleListedInEnvironment,
  getBundlePrices,
  getBundlePriceForInterval,
} from "../../services/productCatalog.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/billing/billingCheckoutPost.js" });

// A checkout request names an interval as "annual" or "monthly"; the catalogue's prices
// use Stripe's own interval names ("year", "month"). Annual is the default billing interval.
const CHECKOUT_INTERVALS = { annual: "year", monthly: "month" };

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/billing/checkout", ingestHandler);
}
/* v8 ignore stop */

/**
 * Resolve the Stripe price ID for a bundle and checkout interval.
 * Env var pattern: STRIPE_[TEST_]PRICE_ID_<BUNDLE> for a bundle with a single price,
 * STRIPE_[TEST_]PRICE_ID_<BUNDLE>_YEAR / _MONTH for a bundle carrying more than one
 * (for example STRIPE_PRICE_ID_RESIDENT_LTD_YEAR).
 */
function resolveStripePriceId(bundle, stripeInterval, isSynthetic) {
  const price = getBundlePriceForInterval(bundle, stripeInterval);
  if (!price) {
    logger.warn({ message: "Bundle has no Stripe price for the requested interval", bundleId: bundle.id, stripeInterval });
    return undefined;
  }
  const bundleSuffix = bundle.id.toUpperCase().replace(/-/g, "_");
  const suffix = getBundlePrices(bundle).length > 1 ? `_${bundleSuffix}_${price.interval.toUpperCase()}` : `_${bundleSuffix}`;
  const prefix = isSynthetic ? "STRIPE_TEST_PRICE_ID" : "STRIPE_PRICE_ID";
  const envVar = `${prefix}${suffix}`;
  const priceId = process.env[envVar];
  if (priceId) return priceId;
  logger.warn({ message: `No ${envVar} configured`, bundleId: bundle.id, stripeInterval: price.interval, isSynthetic });
  return undefined;
}

export async function ingestHandler(event) {
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers) };

  // Decode JWT to get user identity
  let decodedToken;
  try {
    decodedToken = decodeJwtToken(event.headers);
  } catch {
    return http401UnauthorizedResponse({
      request,
      headers: responseHeaders,
      message: "Authentication required",
    });
  }

  const userSub = decodedToken.sub;
  const userEmail = decodedToken.email || "";

  if (!userSub) {
    return http400BadRequestResponse({
      request,
      headers: responseHeaders,
      message: "Missing user identity",
    });
  }

  try {
    await initializeSalt();
    const hashedSub = hashSub(userSub);

    // Determine synthetic mode from server-side facts only: the caller's synthetic bundle or verified test-user email
    const userBundles = await getUserBundles(userSub);
    const hasSyntheticBundle = userBundles.some((b) => b.qualifiers?.synthetic === true);

    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body || {};
    const isSynthetic = hasSyntheticBundle || isSyntheticTestUserEmail(userEmail);
    let syntheticSource = "none";
    if (hasSyntheticBundle) syntheticSource = "bundle-qualifier";
    else if (isSynthetic) syntheticSource = "test-user-email";
    logger.info({ message: "Synthetic mode resolved", isSynthetic, syntheticSource });

    const testClockId = body.testClockId;
    if (testClockId !== undefined) {
      if (!isSynthetic) {
        logger.warn({ message: "Test clock refused for a caller that is not synthetic" });
        return http400BadRequestResponse({
          request,
          headers: responseHeaders,
          message: "test-clock-not-allowed",
          error: { code: "test-clock-not-allowed" },
        });
      }
      if (typeof testClockId !== "string" || !/^clock_[A-Za-z0-9]+$/.test(testClockId)) {
        return http400BadRequestResponse({
          request,
          headers: responseHeaders,
          message: "invalid-test-clock",
          error: { code: "invalid-test-clock" },
        });
      }
    }

    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "https://submit.diyaccounting.co.uk/";
    const bundleId = body.bundleId || "resident-pro";
    const catalog = loadCatalogFromRoot();
    const bundle = getCatalogBundleById(catalog, bundleId);
    if (!bundle || !isBundleListedInEnvironment(bundle, process.env.ENVIRONMENT_NAME)) {
      logger.warn({ message: "Bundle not listed in environment", bundleId, environmentName: process.env.ENVIRONMENT_NAME });
      return http400BadRequestResponse({
        request,
        headers: responseHeaders,
        message: "bundle-not-listed",
        error: { code: "bundle-not-listed" },
      });
    }

    const checkoutInterval = body.interval || "annual";
    const stripeInterval = CHECKOUT_INTERVALS[checkoutInterval];
    if (!stripeInterval) {
      logger.warn({ message: "Unrecognised checkout interval", bundleId, checkoutInterval });
      return http400BadRequestResponse({
        request,
        headers: responseHeaders,
        message: "invalid-interval",
        error: { code: "invalid-interval" },
      });
    }

    const priceId = resolveStripePriceId(bundle, stripeInterval, isSynthetic);
    const returnTo = resolveAllowedReturnTo(body.returnTo);

    if (!priceId) {
      logger.error({ message: "No Stripe price ID configured", bundleId, isSynthetic });
      return http500ServerErrorResponse({
        request,
        headers: responseHeaders,
        message: "Payment configuration error",
      });
    }

    const acquisitionMetadata = acquisitionToStripeMetadata(buildAcquisitionMap(body.acquisition));

    const stripe = await getStripeClient({ test: isSynthetic });
    const returnPage = returnTo || `${baseUrl}bundles.html`;

    const change = await openBundleChange({
      stripe,
      catalog,
      bundleId,
      bundles: userBundles,
      priceId,
      test: isSynthetic,
      successUrl: `${returnPage}?checkout=success`,
      cancelUrl: `${returnPage}?checkout=canceled`,
    });
    if (change?.refusedCode) {
      logger.warn({ message: "Bundle change refused", hashedSub, bundleId, code: change.refusedCode, reason: change.reason });
      return http409ConflictResponse({
        request,
        headers: responseHeaders,
        message: change.refusedCode,
        error: { code: change.refusedCode },
      });
    }
    if (change) {
      logger.info({
        message: "Bundle change opened in place of a checkout",
        hashedSub,
        bundleId,
        alreadyChanged: change.alreadyChanged === true,
      });
      return http200OkResponse({
        request,
        headers: responseHeaders,
        data: { checkoutUrl: change.url ?? `${returnPage}?checkout=success` },
      });
    }

    let customerParams = { customer_email: userEmail };
    if (testClockId) {
      const customer = await stripe.customers.create({ email: userEmail, test_clock: testClockId, metadata: { hashedSub } });
      customerParams = { customer: customer.id };
    }

    logger.info({ message: "Creating checkout session", isSynthetic, bundleId, priceId: priceId.substring(0, 20) + "..." });

    await warmOperators();
    const sessionParams = {
      mode: "subscription",
      ...customerParams,
      client_reference_id: hashedSub,
      // The reader's language, "cy" or "en", so the subscription started email is sent in it.
      metadata: {
        hashedSub,
        bundleId,
        language: getHeader(event.headers || {}, "X-Site-Language") === "cy" ? "cy" : "en",
        ...acquisitionMetadata,
      },
      subscription_data: {
        metadata: { hashedSub, bundleId, actor: classifyActor(userEmail) },
      },
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${returnPage}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnPage}?checkout=canceled`,
    };
    const session = await stripe.checkout.sessions.create(sessionParams, {
      idempotencyKey: checkoutIdempotencyKey({ params: sessionParams }),
    });

    logger.info({ message: "Checkout session created", sessionId: session.id, hashedSub, isSynthetic });

    await publishActivityEvent({
      event: "checkout-session-created",
      site: "submit",
      summary: `Checkout started: ${maskEmail(userEmail)}`,
      actor: classifyActor(userEmail),
      flow: "user-journey",
      userSub,
    });

    return http200OkResponse({
      request,
      headers: responseHeaders,
      data: { checkoutUrl: session.url },
    });
  } catch (error) {
    logger.error({ message: "Failed to create checkout session", error: error.message });
    return http500ServerErrorResponse({
      request,
      headers: responseHeaders,
      message: "Failed to create checkout session",
    });
  }
}
