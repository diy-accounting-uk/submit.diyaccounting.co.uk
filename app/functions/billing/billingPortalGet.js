// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-26 Open the Stripe customer billing portal
// - **Use when:** a subscriber must manage or cancel their subscription in the Stripe-hosted portal.
// - **Does:** The billingPortalGet.js ingestHandler creates a Stripe billing-portal session for the caller's Stripe customer id, read from the stored bundle that the bundleId parameter names. A call that names none works only for a caller with one customer id. It redirects to it, using the same allow-listed return URL as checkout.
// - **Run:** `GET /api/v1/billing/portal?bundleId=resident-vat`
// - **Entry:** `app/functions/billing/billingPortalGet.js:ingestHandler`
// - **Files:** app/functions/billing/billingPortalGet.js, app/unit-tests/functions/billingPortalGet.test.js
// - **Keywords:** stripe, billing portal, manage subscription, customer portal, cancel subscription
// - **Related:** BILL-24, BILL-28
// @end-capability

// app/functions/billing/billingPortalGet.js

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { decodeJwtToken } from "../../lib/jwtHelper.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { getStripeClient } from "../../lib/stripeClient.js";
import { getUserBundles } from "../../data/dynamoDbBundleRepository.js";
import { resolveAllowedReturnTo } from "./billingReturnUrl.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/billing/billingPortalGet.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/billing/portal", ingestHandler);
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers) };
  const bundleId = request.searchParams.get("bundleId");
  const returnTo = resolveAllowedReturnTo(request.searchParams.get("returnTo"));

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
  if (!userSub) {
    return http401UnauthorizedResponse({
      request,
      headers: responseHeaders,
      message: "Missing user identity",
    });
  }

  try {
    await initializeSalt();
    const bundles = await getUserBundles(userSub);

    // Each checkout makes its own Stripe customer, so a person with two subscriptions can have two.
    const paidBundles = bundles.filter((b) => b.stripeCustomerId && (!bundleId || b.bundleId === bundleId));
    if (new Set(paidBundles.map((b) => b.stripeCustomerId)).size > 1) {
      return http400BadRequestResponse({
        request,
        headers: responseHeaders,
        message: "Name the bundle: bundleId is required for a caller with more than one subscription",
        error: { code: "bundle-not-named" },
      });
    }
    const [subscriptionBundle] = paidBundles;
    if (!subscriptionBundle) {
      return http404NotFoundResponse({
        request,
        headers: responseHeaders,
        message: "No active subscription found",
      });
    }

    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "https://submit.diyaccounting.co.uk/";
    const isStripeTestMode = subscriptionBundle.qualifiers?.stripeTestMode === true;
    const stripe = await getStripeClient({ test: isStripeTestMode });

    const session = await stripe.billingPortal.sessions.create({
      customer: subscriptionBundle.stripeCustomerId,
      return_url: returnTo || `${baseUrl}bundles.html`,
    });

    logger.info({ message: "Billing portal session created", hashedSub: hashSub(userSub) });

    return http200OkResponse({
      request,
      headers: responseHeaders,
      data: { portalUrl: session.url },
    });
  } catch (error) {
    logger.error({ message: "Failed to create billing portal session", error: error.message });
    return http500ServerErrorResponse({
      request,
      headers: responseHeaders,
      message: "Failed to create billing portal session",
    });
  }
}
