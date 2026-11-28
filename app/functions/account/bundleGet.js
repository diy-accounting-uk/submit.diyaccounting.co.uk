// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-02 List a user's bundles and token balance
// - **Use when:** a page or check must show a user's allocated and available bundles with remaining tokens.
// - **Does:** The bundleGet.js retrieveUserBundles function returns allocated bundles plus unallocated catalogue bundles. It refreshes any bundle whose token window elapsed. It folds in the operator bundle for listed operator emails and reports capacity.
// - **Run:** `GET /api/v1/bundle`
// - **Entry:** `app/functions/account/bundleGet.js:retrieveUserBundles`; `app/functions/account/bundleGet.js:ingestHandler`
// - **Files:** app/functions/account/bundleGet.js, app/unit-tests/functions/bundleGet.handler.test.js, app/system-tests/bundleCapacity.system.test.js, app/data/dynamoDbCapacityRepository.js
// - **Keywords:** bundle, list bundles, token balance, capacity, burst counter, operator bundle, retrieveUserBundles
// - **Related:** BILL-01, BILL-05
// @end-capability

// app/functions/account/bundleGet.js

import { validateEnv } from "../../lib/env.js";
import { createLogger, context } from "../../lib/logger.js";
import { parseIsoDurationToDate, nowMinute } from "../../lib/dateUtils.js";
import {
  extractRequest,
  http200OkResponse,
  http401UnauthorizedResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { decodeJwtToken } from "../../lib/jwtHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { getUserBundles, getAccountSettings } from "../../data/dynamoDbBundleRepository.js";
import { resolveAccountSettings } from "../../lib/accountSettings.js";
import { isOperatorEmail } from "../../lib/operators.js";
import { v4 as uuidv4 } from "uuid";
import * as asyncApiServices from "../../services/asyncApiServices.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { incrementRateCounter } from "../../data/dynamoDbSecurityStateRepository.js";
import { publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/account/bundleGet.js" });

// Threshold for the bundle-endpoint burst detector (issue #10 acceptance criteria 3 and 6):
// a module constant, not configuration, so the alert's own description can name it exactly.
export const BUNDLE_GET_BURST_PER_MINUTE = 500;

/**
 * Increments the caller's one-minute request counter and, on crossing the threshold, reports
 * one burst event. Never blocks the request: a counter failure is logged and swallowed, and
 * the check is a no-op when the security state table isn't configured (simulator, local dev).
 *
 * @param {string} userId - raw sub; hashed before it reaches DynamoDB or the activity event
 */
async function checkBundleGetBurst(userId) {
  if (!process.env.SECURITY_STATE_DYNAMODB_TABLE_NAME) return;

  try {
    const hashedSub = hashSub(userId);
    const hits = await incrementRateCounter({ identifier: hashedSub, minute: nowMinute() });
    if (hits === BUNDLE_GET_BURST_PER_MINUTE + 1 && resolveActorClass() === "customer") {
      await publishActivityFailureEvent({
        event: "api-burst-detected",
        summary: `Bundle reads: ${hits - 1} in one minute from one consumer`,
        failure: "burst-threshold",
        flow: "operational",
        userSub: userId,
        detail: { endpoint: "GET /api/v1/bundle", threshold: BUNDLE_GET_BURST_PER_MINUTE },
      });
    }
  } catch (error) {
    logger.warn({ message: "Bundle burst counter failed", error: error.message });
  }
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/bundle", ingestHandler);
  app.head("/api/v1/bundle", async (httpRequest, httpResponse) => {
    httpResponse.status(200).send();
  });
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  // Decode JWT token to get user ID
  let decodedToken;
  try {
    decodedToken = decodeJwtToken(event.headers);
  } catch {
    // JWT decoding failed - authentication error
    errorMessages.push("Invalid or missing authentication token");
    return { userId: null };
  }

  const userId = decodedToken.sub;
  const userEmail = decodedToken.email || "";
  return { userId, userEmail };
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  await initializeSalt();
  validateEnv(["BUNDLE_DYNAMODB_TABLE_NAME"]);

  const { request, requestId: extractedRequestId } = extractRequest(event);
  const requestId = extractedRequestId || uuidv4();
  if (!extractedRequestId) {
    context.set("requestId", requestId);
  }
  const errorMessages = [];

  // If HEAD request, return 200 OK immediately after bundle enforcement
  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({
      request,
      headers: { "Content-Type": "application/json" },
      data: {},
    });
  }

  logger.info({ message: "Retrieving user bundles" });

  // Extract and validate parameters
  const { userId, userEmail } = extractAndValidateParameters(event, errorMessages);

  const responseHeaders = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers), "Cache-Control": "no-store" };

  // Authentication errors - extractAndValidateParameters only adds JWT decode errors
  if (errorMessages.length > 0 || !userId) {
    return http401UnauthorizedResponse({
      request,
      headers: { ...responseHeaders },
      message: "Authentication required",
      error: {},
    });
  }

  await checkBundleGetBurst(userId);

  let result;
  // Processing
  try {
    logger.info({ message: "Retrieving bundles for request", requestId });
    result = await retrieveUserBundles(userId, requestId, userEmail);
  } catch (error) {
    if (error instanceof asyncApiServices.RequestFailedError) {
      result = error.data;
    } else {
      logger.error({ message: "Error retrieving bundles", error: error.message, stack: error.stack });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Internal server error",
        error: error.message,
      });
    }
  }

  return asyncApiServices.respond({
    request,
    requestId,
    responseHeaders,
    data: result,
    dataKey: "bundles",
  });
}

// Service adaptor aware of the downstream service but not the consuming Lambda's incoming/outgoing HTTP request/response
// Lazy token refresh for user bundles: a bundle stored with no refresh date gets one, and a
// bundle whose refresh date has passed gets its tokens back. Updates the bundles in place.
async function refreshBundleTokens(userId, userBundles, catalog, isUnlimitedTokenGrant) {
  const now = new Date().toISOString();
  for (const bundle of userBundles) {
    // A bundle stored with a refresh interval and no refresh date gets its next refresh date now,
    // so the reader sees it and the refresh below runs when it comes.
    if (!bundle.tokenResetAt && bundle.tokensGranted !== undefined && !isUnlimitedTokenGrant(bundle.tokensGranted)) {
      const catBundle = (catalog.bundles || []).find((b) => b.id === bundle.bundleId);
      const refreshInterval = bundle.tokenRefreshInterval ?? catBundle?.tokenRefreshInterval;
      if (refreshInterval) {
        const { scheduleTokenReset, BUNDLE_MISSING } = await import("../../data/dynamoDbBundleRepository.js");
        const nextReset = parseIsoDurationToDate(new Date(), refreshInterval).toISOString();
        const scheduled = await scheduleTokenReset(userId, bundle.bundleId, nextReset);
        if (scheduled.reason !== BUNDLE_MISSING) bundle.tokenResetAt = nextReset;
      }
      continue;
    }
    if (
      bundle.tokenResetAt &&
      bundle.tokenResetAt <= now &&
      bundle.tokensGranted !== undefined &&
      !isUnlimitedTokenGrant(bundle.tokensGranted)
    ) {
      const catBundle = (catalog.bundles || []).find((b) => b.id === bundle.bundleId);
      // A bundle granted with a pass's own tokens names its own interval and keeps its tokens.
      const refreshInterval = bundle.tokenRefreshInterval ?? catBundle?.tokenRefreshInterval;
      if (refreshInterval) {
        const { resetTokens, BUNDLE_MISSING } = await import("../../data/dynamoDbBundleRepository.js");
        const nextReset = parseIsoDurationToDate(new Date(), refreshInterval);
        const tokensGranted = bundle.tokenRefreshInterval ? bundle.tokensGranted : (catBundle?.tokensGranted ?? bundle.tokensGranted);
        const reset = await resetTokens(userId, bundle.bundleId, tokensGranted, nextReset.toISOString());
        if (reset.reason === BUNDLE_MISSING) {
          // The item was deleted after it was read: show the bundle as read, and write nothing.
          logger.warn({ message: "Token refresh skipped: bundle item missing", userId, bundleId: bundle.bundleId });
          continue;
        }
        bundle.tokensConsumed = 0;
        bundle.tokensGranted = tokensGranted;
        bundle.tokenResetAt = nextReset.toISOString();
      }
    }
  }
}

export async function retrieveUserBundles(userId, requestId = null, userEmail = "") {
  logger.info({ message: "retrieveUserBundles entry", userId, requestId });
  try {
    const { loadCatalogFromRoot, getCappedBundleIds, isUnlimitedTokenGrant, isLapsedBundle, sumTokensRemaining } =
      await import("../../services/productCatalog.js");

    // Load user bundles from DynamoDB
    const userBundles = await getUserBundles(userId);
    logger.info({ message: "Successfully retrieved bundles from repository", userId, count: userBundles.length });
    const settings = resolveAccountSettings(await getAccountSettings(userId));

    // Load catalogue (synchronous file read)
    let catalog;
    try {
      catalog = loadCatalogFromRoot();
    } catch (error) {
      logger.warn({ message: "Failed to load catalogue, returning user bundles only", error: error.message });
      return { bundles: userBundles, tokensRemaining: 0, settings };
    }

    // Load capacity counters for capped bundles
    const cappedBundleIds = getCappedBundleIds(catalog);
    let counters = {};
    if (cappedBundleIds.length > 0 && process.env.BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME) {
      try {
        const { getCounters } = await import("../../data/dynamoDbCapacityRepository.js");
        counters = await getCounters(cappedBundleIds);
      } catch (error) {
        logger.warn({ message: "Failed to load capacity counters", error: error.message });
      }
    }

    // Build a lookup of capped bundle cap values
    const capValues = {};
    for (const b of catalog.bundles || []) {
      if (Number.isFinite(b.cap)) {
        capValues[b.id] = b.cap;
      }
    }

    function isCapacityAvailable(bundleId) {
      if (!(bundleId in capValues)) return true;
      const counter = counters[bundleId];
      const activeCount = counter ? counter.activeCount || 0 : 0;
      return activeCount < capValues[bundleId];
    }

    await refreshBundleTokens(userId, userBundles, catalog, isUnlimitedTokenGrant);

    // Build the union response: user bundles + unallocated catalogue bundles
    const userBundleIds = new Set(userBundles.map((b) => b.bundleId));
    const result = [];

    // The operator bundle is never stored in DynamoDB (no customer holds it) -- an
    // operator-listed email is granted it here, non-expiring, same as any other bundle.
    if ((await isOperatorEmail(userEmail)) && !userBundleIds.has("operator")) {
      result.push({
        bundleId: "operator",
        allocated: true,
        configDriven: true,
        bundleCapacityAvailable: isCapacityAvailable("operator"),
      });
      userBundleIds.add("operator");
    }

    for (const bundle of userBundles) {
      // A lapsed bundle's tokens can no longer be spent, so it answers none left, as the total does.
      let tokensRemaining;
      if (bundle.tokensGranted !== undefined && !isUnlimitedTokenGrant(bundle.tokensGranted)) {
        tokensRemaining = isLapsedBundle(bundle) ? 0 : Math.max(0, bundle.tokensGranted - (bundle.tokensConsumed || 0));
      }
      result.push({
        ...bundle,
        allocated: true,
        bundleCapacityAvailable: isCapacityAvailable(bundle.bundleId),
        ...(tokensRemaining !== undefined ? { tokensRemaining } : {}),
      });
    }

    for (const catBundle of catalog.bundles || []) {
      if (!userBundleIds.has(catBundle.id)) {
        result.push({
          bundleId: catBundle.id,
          allocated: false,
          bundleCapacityAvailable: isCapacityAvailable(catBundle.id),
        });
      }
    }

    return { bundles: result, tokensRemaining: sumTokensRemaining(userBundles), settings };
  } catch (error) {
    logger.error({ message: "Error retrieving user bundles", error: error.message, userId, requestId });
    throw error;
  }
}
