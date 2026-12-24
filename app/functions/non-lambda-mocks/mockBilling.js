// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/non-lambda-mocks/mockBilling.js
// Mock billing endpoints for simulator environment — fakes Stripe like mock OAuth fakes login.
// When Stripe is not configured (no STRIPE_PRICE_ID_RESIDENT_PRO_YEAR), these endpoints auto-complete checkout
// by granting the bundle and redirecting to the success URL.

import { createLogger } from "../../lib/logger.js";
import { resolveAllowedReturnTo } from "../billing/billingReturnUrl.js";

const logger = createLogger({ source: "app/functions/non-lambda-mocks/mockBilling.js" });

// Mock Stripe checkout session store, keyed by session id, so the GET checkout-session
// endpoint below can serve back the amount/currency/bundle a mock POST created.
const MOCK_AMOUNT_TOTAL = 999;
const MOCK_CURRENCY = "gbp";
const mockCheckoutSessions = new Map();

// Stripe changes an included bundle's subscription in place of a second one, and the webhook ends that bundle.
async function endIncludedBundles(userSub, bundleId) {
  const { getUserBundles, updateBundleSubscriptionFields } = await import("../../data/dynamoDbBundleRepository.js");
  const { hashSub } = await import("../../services/subHasher.js");
  const { loadCatalogFromRoot } = await import("../../services/productCatalog.js");
  const { includedPaidBundles } = await import("../billing/bundleChange.js");
  for (const held of includedPaidBundles(loadCatalogFromRoot(), bundleId, await getUserBundles(userSub), { test: true })) {
    await updateBundleSubscriptionFields(hashSub(userSub), held.bundleId, {
      expiry: new Date().toISOString(),
      subscriptionStatus: "canceled",
      stripeSubscriptionId: null,
      stripeCustomerId: null,
    });
  }
}

export function apiEndpoint(app) {
  // Mock checkout session — returns a local auto-complete URL instead of a Stripe hosted page
  app.post("/api/v1/billing/checkout", async (req, res) => {
    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "http://localhost:3000/";
    const bundleId = req.body?.bundleId || "resident-pro";
    const returnTo = req.body?.returnTo;
    const sessionId = `sim_cs_${Date.now()}`;
    mockCheckoutSessions.set(sessionId, { bundleId, amountTotal: MOCK_AMOUNT_TOTAL, currency: MOCK_CURRENCY });

    // Extract user sub from auth header so the GET /simulator/checkout can grant the bundle
    // (browser navigation to GET doesn't carry the Authorization header)
    let userSub = "";
    try {
      const { decodeJwtToken } = await import("../../lib/jwtHelper.js");
      const decoded = decodeJwtToken(req.headers);
      userSub = decoded.sub || "";
    } catch {
      logger.warn({ message: "Mock checkout session: could not decode JWT, bundle grant may fail" });
    }

    const params = new URLSearchParams({
      session: sessionId,
      bundleId,
      ...(userSub && { sub: userSub }),
      ...(returnTo && { returnTo }),
    });
    const checkoutUrl = `${baseUrl}simulator/checkout?${params}`;
    logger.info({ message: "Mock checkout session created", sessionId, bundleId, checkoutUrl });
    res.json({ checkoutUrl });
  });

  // Mock checkout session retrieval — mirrors billingCheckoutSessionGet.js against the in-memory store
  app.get("/api/v1/billing/checkout/:id", (req, res) => {
    const session = mockCheckoutSessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ message: "Checkout session not found" });
      return;
    }
    res.json({ amountTotal: session.amountTotal, currency: session.currency, bundleId: session.bundleId });
  });

  // Mock checkout completion — grants bundle with subscription fields and redirects to success URL.
  // Matches the shape of bundle records created by billingWebhookPost.js:handleCheckoutComplete()
  // so that "Manage Subscription" buttons render in the simulator.
  app.get("/simulator/checkout", async (req, res) => {
    const { bundleId = "resident-pro", sub: userSub, session: sessionId, returnTo } = req.query;
    logger.info({ message: "Mock checkout auto-completing", bundleId, userSub });

    if (userSub) {
      try {
        const { putBundle } = await import("../../data/dynamoDbBundleRepository.js");
        const { initializeSalt } = await import("../../services/subHasher.js");
        const { loadCatalogFromRoot } = await import("../../services/productCatalog.js");

        await initializeSalt();

        // Look up tokensGranted from the catalog, matching billingWebhookPost.js:getCatalogTokensGranted()
        let tokensGranted = 100;
        try {
          const catalog = loadCatalogFromRoot();
          const catalogBundle = (catalog.bundles || []).find((b) => b.id === bundleId);
          tokensGranted = catalogBundle?.tokensGranted ?? 100;
        } catch {
          // Fall back to 100
        }

        const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const bundleRecord = {
          bundleId,
          expiry: periodEnd,
          qualifiers: { synthetic: true, stripeTestMode: true },
          tokensGranted,
          tokensConsumed: 0,
          tokenResetAt: periodEnd,
          stripeSubscriptionId: `sim_sub_${Date.now()}`,
          stripeCustomerId: `sim_cus_${Date.now()}`,
          subscriptionStatus: "active",
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          // The simulator's own mock checkout, never a real customer.
          actor: "synthetic",
        };

        await putBundle(userSub, bundleRecord);
        await endIncludedBundles(userSub, bundleId);
        logger.info({ message: "Mock checkout granted bundle with subscription fields", bundleId, userId: userSub, tokensGranted });
      } catch (error) {
        logger.warn({ message: "Mock checkout: bundle grant failed", error: error.message });
      }
    } else {
      logger.warn({ message: "Mock checkout: no user sub in query, cannot grant bundle" });
    }

    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "http://localhost:3000/";
    const allowedReturnTo = resolveAllowedReturnTo(returnTo);
    const sessionParam = sessionId ? `&session_id=${encodeURIComponent(sessionId)}` : "";
    const target = allowedReturnTo
      ? `${allowedReturnTo}?checkout=success${sessionParam}`
      : `${baseUrl}bundles.html?checkout=success${sessionParam}`;
    res.redirect(target);
  });

  // Mock activity checkout session — a one-off per-filing charge (not a bundle subscription),
  // e.g. the confirmation statement fee. Returns a local auto-complete URL instead of a Stripe
  // hosted page, same shape as the bundle checkout mock above.
  app.post("/api/v1/billing/activity-checkout", async (req, res) => {
    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "http://localhost:3000/";
    const activityId = req.body?.activityId;
    const subjectKey = req.body?.subjectKey;
    const returnTo = req.body?.returnTo;
    if (!activityId || !subjectKey) {
      res.status(400).json({ message: "Missing activityId or subjectKey" });
      return;
    }
    // The fee gate does not run in the simulator: a check is always allowed.
    if (req.body?.check === true) {
      res.json({ allowed: true });
      return;
    }
    const sessionId = `sim_ac_${Date.now()}`;

    let userSub = "";
    try {
      const { decodeJwtToken } = await import("../../lib/jwtHelper.js");
      const decoded = decodeJwtToken(req.headers);
      userSub = decoded.sub || "";
    } catch {
      logger.warn({ message: "Mock activity checkout session: could not decode JWT, charge grant may fail" });
    }

    const params = new URLSearchParams({
      session: sessionId,
      activityId,
      subjectKey,
      ...(userSub && { sub: userSub }),
      ...(returnTo && { returnTo }),
    });
    const checkoutUrl = `${baseUrl}simulator/activity-checkout?${params}`;
    logger.info({ message: "Mock activity checkout session created", sessionId, activityId, subjectKey, checkoutUrl });
    res.json({ checkoutUrl });
  });

  // Mock activity checkout completion — records the paid charge (activityCharges.js) and
  // redirects to the success URL, mirroring the bundle checkout auto-complete above.
  app.get("/simulator/activity-checkout", async (req, res) => {
    const { activityId, subjectKey, sub: userSub, returnTo } = req.query;
    logger.info({ message: "Mock activity checkout auto-completing", activityId, subjectKey, userSub });

    if (userSub && activityId && subjectKey) {
      try {
        const { hashSub, initializeSalt } = await import("../../services/subHasher.js");
        const { recordPaidChargeByHashedSub } = await import("../../services/activityCharges.js");

        await initializeSalt();
        const hashedSub = hashSub(userSub);
        await recordPaidChargeByHashedSub(hashedSub, activityId, subjectKey, { stripeCheckoutSessionId: `sim_ac_${Date.now()}` });
        logger.info({ message: "Mock activity checkout recorded paid charge", activityId, subjectKey });
      } catch (error) {
        logger.warn({ message: "Mock activity checkout: charge recording failed", error: error.message });
      }
    } else {
      logger.warn({ message: "Mock activity checkout: missing activityId/subjectKey/sub, cannot record charge" });
    }

    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "http://localhost:3000/";
    const allowedReturnTo = resolveAllowedReturnTo(returnTo);
    const sessionParam = "&session_id=sim_ac_complete";
    const target = allowedReturnTo ? `${allowedReturnTo}?checkout=success${sessionParam}` : `${baseUrl}?checkout=success${sessionParam}`;
    res.redirect(target);
  });

  // Mock billing portal — redirects back to bundles page
  app.get("/api/v1/billing/portal", (req, res) => {
    const baseUrl = process.env.DIY_SUBMIT_BASE_URL || "http://localhost:3000/";
    logger.info({ message: "Mock billing portal session created" });
    res.json({ portalUrl: resolveAllowedReturnTo(req.query.returnTo) || `${baseUrl}bundles.html` });
  });

  logger.info({ message: "Mock billing routes registered (Stripe not configured)" });
}
