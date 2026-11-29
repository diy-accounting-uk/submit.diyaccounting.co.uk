// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-33 Enforce and consume activity tokens
// - **Use when:** a token-costed activity must check balance before an HMRC call and charge only on success.
// - **Does:** The tokenEnforcement.js module's hasTokensForActivity checks a qualifying bundle has enough tokens before the HMRC call. A rejected submission never costs a token, because chargeTokenOnSuccess and consumeTokenForActivity decrement the count only once HMRC confirms success. A bundle carrying the unlimited sentinel is exempt from counting.
// - **Run:** `import { hasTokensForActivity, consumeTokenForActivity, chargeTokenOnSuccess } from "app/services/tokenEnforcement.js"`
// - **Entry:** `app/services/tokenEnforcement.js:hasTokensForActivity`; `app/services/tokenEnforcement.js:consumeTokenForActivity`
// - **Files:** app/services/tokenEnforcement.js, app/unit-tests/services/tokenEnforcement.test.js, app/unit-tests/services/tokenEnforcement.consumption.test.js, app/system-tests/tokenConsumption.system.test.js, behaviour-tests/tokenEnforcement.behaviour.test.js, web/public/widgets/submission-cost.js, web/browser-tests/submissionCost.browser.test.js, app/unit-tests/data/dynamoDbBundleRepository.tokenEvent.test.js
// - **Keywords:** token, enforce tokens, consume token, unlimited sentinel, hasTokensForActivity, resident-tax-agent licence
// - **Related:** BILL-04, BILL-06, BILL-37
// @end-capability

// app/services/tokenEnforcement.js

import { createLogger } from "../lib/logger.js";
import { consumeToken, getUserBundles, recordTokenEvent, BUNDLE_MISSING } from "../data/dynamoDbBundleRepository.js";
import { isLapsedBundle, isUnlimitedTokenGrant, loadCatalogFromRoot } from "./productCatalog.js";
import { http403ForbiddenResponse, http500ServerErrorResponse } from "../lib/httpResponseHelper.js";
import { hashSub, isSaltInitialized } from "./subHasher.js";

const logger = createLogger({ source: "app/services/tokenEnforcement.js" });

/**
 * Find a bundle owned by the user that both grants an activity and still has enough
 * tokens remaining to cover its cost. A bundle carrying an unlimited grant (the resident-tax-agent
 * practice licence) always qualifies, regardless of how many tokens it has recorded as consumed.
 *
 * @param {Array<Object>} userBundles - Bundles returned by getUserBundles
 * @param {Object} activity - Activity entry from the catalogue
 * @param {number} tokenCost - Tokens the activity costs
 * @returns {Object|undefined} The qualifying bundle, or undefined if none qualifies
 */
function findQualifyingBundle(userBundles, activity, tokenCost) {
  const activityBundleIds = new Set(activity.bundles || []);
  return userBundles.find((b) => {
    if (!activityBundleIds.has(b.bundleId)) return false;
    if (b.tokensGranted === undefined || isLapsedBundle(b)) return false;
    if (isUnlimitedTokenGrant(b.tokensGranted)) return true;
    const remaining = b.tokensGranted - (b.tokensConsumed || 0);
    return remaining >= tokenCost;
  });
}

/**
 * Check whether a qualifying bundle currently has enough tokens for an activity, without
 * consuming one. Used as a reservation gate: block a caller with no tokens before any HMRC
 * request is made, while the actual charge happens only once HMRC confirms success - a
 * submission HMRC rejects must not cost a token, so nothing is decremented here.
 *
 * @param {string} userId - User sub
 * @param {string} activityId - Activity ID from catalogue (e.g. "submit-vat")
 * @param {Object} catalog - Parsed catalogue
 * @param {Array<string>} [alsoActivityIds] - Further activities the same request will charge; their costs add to the activity's own and the bundle list is the activity's
 * @returns {Promise<Object>} { available: true, cost } or { available: false, reason, tokensRemaining }
 */
export async function hasTokensForActivity(userId, activityId, catalog, alsoActivityIds = []) {
  const activity = catalog?.activities?.find((a) => a.id === activityId);
  if (!activity) {
    return { available: true, cost: 0 };
  }

  const alsoCost = alsoActivityIds.reduce((sum, id) => sum + (catalog.activities.find((a) => a.id === id)?.tokenCost || 0), 0);
  const tokenCost = (activity.tokenCost || 0) + alsoCost;
  if (tokenCost === 0) {
    return { available: true, cost: 0 };
  }

  const userBundles = await getUserBundles(userId);
  const qualifyingBundle = findQualifyingBundle(userBundles, activity, tokenCost);

  if (!qualifyingBundle) {
    logger.info({ message: "No qualifying bundle with tokens remaining", hashedSub: hashedSubForLog(userId), activityId });
    const activityBundleIds = new Set(activity.bundles || []);
    const held = userBundles.find((b) => activityBundleIds.has(b.bundleId) && b.tokensGranted !== undefined);
    const tokensRemaining = held ? Math.max(0, held.tokensGranted - (held.tokensConsumed || 0)) : 0;
    return { available: false, reason: "tokens_exhausted", tokensRemaining, cost: tokenCost };
  }

  return { available: true, cost: tokenCost };
}

/**
 * Consume a token for an activity, if the activity costs tokens.
 *
 * Looks up the activity in the catalogue to determine token cost,
 * finds a qualifying user bundle with remaining tokens, and
 * atomically decrements the token counter. Called only once an HMRC request has
 * succeeded - see hasTokensForActivity for the pre-flight check that runs beforehand.
 *
 * @param {string} userId - User sub
 * @param {string} activityId - Activity ID from catalogue (e.g. "submit-vat")
 * @param {Object} catalog - Parsed catalogue
 * @returns {Promise<Object>} { consumed: true, tokensRemaining, cost } or { consumed: false, reason }
 */
export async function consumeTokenForActivity(userId, activityId, catalog) {
  const activity = catalog?.activities?.find((a) => a.id === activityId);
  if (!activity) {
    logger.info({ message: "Activity not found in catalog, treating as free", activityId });
    return { consumed: true, cost: 0 };
  }

  const tokenCost = activity.tokenCost || 0;
  if (tokenCost === 0) {
    logger.info({ message: "Activity is free (no token cost)", activityId });
    return { consumed: true, cost: 0 };
  }

  // Load user's bundles to find one that qualifies for this activity and has tokens
  const userBundles = await getUserBundles(userId);

  // Find a qualifying bundle: must be in the activity's bundle list and have tokens remaining
  const qualifyingBundle = findQualifyingBundle(userBundles, activity, tokenCost);

  if (!qualifyingBundle) {
    logger.info({ message: "No qualifying bundle with tokens remaining", hashedSub: hashedSubForLog(userId), activityId });
    return { consumed: false, reason: "tokens_exhausted", tokensRemaining: 0 };
  }

  // An unlimited grant (the resident-tax-agent practice licence) is exempt from the token count:
  // no DynamoDB decrement, no consumption event, no possibility of exhaustion.
  if (isUnlimitedTokenGrant(qualifyingBundle.tokensGranted)) {
    logger.info({
      message: "Unlimited grant - no token consumption recorded",
      hashedSub: hashedSubForLog(userId),
      activityId,
      bundleId: qualifyingBundle.bundleId,
    });
    return { consumed: true, cost: tokenCost };
  }

  // Atomically consume a token from the qualifying bundle
  const result = await consumeToken(userId, qualifyingBundle.bundleId, tokenCost);
  logger.info({
    message: "Token consumption result",
    hashedSub: hashedSubForLog(userId),
    activityId,
    bundleId: qualifyingBundle.bundleId,
    consumed: result.consumed,
    tokensRemaining: result.tokensRemaining,
  });

  // The event is written before the charge returns: a Lambda freezes once its handler returns, so a
  // write left running would be lost. A failed write is logged and never fails the charge.
  if (result.consumed) {
    try {
      const recorded = await recordTokenEvent(userId, qualifyingBundle.bundleId, {
        activity: activityId,
        tokensUsed: tokenCost,
      });
      if (recorded?.reason === BUNDLE_MISSING) {
        logger.warn({
          message: "Token event not recorded: bundle item missing",
          hashedSub: hashedSubForLog(userId),
          activityId,
          bundleId: qualifyingBundle.bundleId,
        });
      }
    } catch (err) {
      logger.warn({ message: "Failed to record token event", error: err.message, hashedSub: hashedSubForLog(userId), activityId });
    }
  }

  return { ...result, cost: tokenCost };
}

/**
 * The hashed sub a log line names the account by; null when there is no sub or no salt, so a log
 * line written on a failure path never throws.
 *
 * @param {string} userId - User sub
 * @returns {string|null}
 */
function hashedSubForLog(userId) {
  return userId && isSaltInitialized() ? hashSub(userId) : null;
}

/**
 * Charge the token for an activity once HMRC has confirmed success. Loads the catalogue
 * itself so every calling handler shares one lookup path. Never throws: a write failure
 * here must not turn an HMRC submission that already succeeded into a failed response, so
 * it is logged and swallowed - the customer keeps their receipt, and the shortfall shows up
 * as an under-charged bundle rather than a broken submission.
 *
 * @param {string} userId - User sub
 * @param {string} activityId - Activity ID from catalogue (e.g. "submit-vat")
 * @returns {Promise<Object>} The consumeTokenForActivity result, or { consumed: false, reason: "charge_error" } on failure
 */
export async function chargeTokenOnSuccess(userId, activityId) {
  try {
    const { loadCatalogFromRoot } = await import("./productCatalog.js");
    const catalog = loadCatalogFromRoot();
    const result = await consumeTokenForActivity(userId, activityId, catalog);
    if (!result.consumed) {
      logger.warn({
        message: "Token charge skipped after HMRC success - no qualifying bundle at charge time",
        hashedSub: hashedSubForLog(userId),
        activityId,
        reason: result.reason,
      });
    }
    return result;
  } catch (error) {
    logger.error({
      message: "Token charge failed after HMRC success",
      hashedSub: hashedSubForLog(userId),
      activityId,
      error: error.message,
    });
    return { consumed: false, reason: "charge_error" };
  }
}

/**
 * The pre-flight gate of a filing that costs a token: answer the 403 (or the 500 when the check
 * itself fails) that stops the request before anything is sent, or undefined when the caller may
 * go on. Nothing is decremented here; the charge comes from chargeTokenOnSuccess on acceptance.
 * The status, error reason and message match the VAT submission route.
 *
 * @param {Object} params
 * @param {Object} params.request - The parsed request, for the response
 * @param {Object} params.headers - Response headers
 * @param {string} params.userId - User sub that pays for the filing
 * @param {string} params.activityId - Activity ID from the catalogue
 * @param {Array<string>} [params.alsoActivityIds] - Activities the same filing will charge later; the check needs the sum of all costs
 * @returns {Promise<Object|undefined>} The refusal response, or undefined when the tokens are available
 */
export async function refuseWhenOutOfTokens({ request, headers, userId, activityId, alsoActivityIds = [] }) {
  try {
    const tokenCheck = await hasTokensForActivity(userId, activityId, loadCatalogFromRoot(), alsoActivityIds);
    if (tokenCheck.available) return undefined;
    logger.info({ message: "Token enforcement blocked filing", activityId, reason: tokenCheck.reason });
    return http403ForbiddenResponse({
      request,
      headers,
      message: "Token limit reached",
      error: { reason: "tokens_exhausted", tokensRemaining: tokenCheck.tokensRemaining ?? 0, tokenCost: tokenCheck.cost },
    });
  } catch (error) {
    logger.error({ message: "Token enforcement error", activityId, error: error.message, stack: error.stack });
    return http500ServerErrorResponse({ request, headers: { ...headers }, message: "Token enforcement failed" });
  }
}
