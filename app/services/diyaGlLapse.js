// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/diyaGlLapse.js
//
// Moves the DIYA-GL books a subscription kept onto the sandbox tier when the subscription ends,
// however it ends: Stripe's subscription.deleted (billingWebhookPost.js), a bundle removed, its
// status no longer active, or its expiry passed (diyaGlBundleLapse.js). The books stay visible for
// SANDBOX_RETENTION_MS, and the bucket's expire-sandbox rule deletes them 37 days on, unless a
// resubscribe restores them first: a checkout (billingWebhookPost.js), or a bundle that starts
// granting the tier, such as a redeemed pass (diyaGlBundleLapse.js).

import { createLogger } from "../lib/logger.js";
import { setOwnerBooksRetention } from "../data/s3DiyaGlRepository.js";
import { listClientsByHashedSub } from "../data/dynamoDbPracticeClientRepository.js";
import { getBundlesByHashedSub } from "../data/dynamoDbBundleRepository.js";
import {
  SANDBOX_RETENTION_MS,
  grantsResidentTier,
  hasActivePersonalSubscription,
  hasActivePracticeSubscription,
  personalBundleIds,
  practiceBundleIds,
} from "./diyaGlEntitlement.js";

const logger = createLogger({ source: "app/services/diyaGlLapse.js" });

// How many of a practice's clients are retagged at once on a resident-tax-agent lapse or reactivation.
// Bounds the number of concurrent S3 calls a large practice would otherwise issue in one burst,
// without serialising client after client.
export const CLIENT_BOOK_RETENTION_CONCURRENCY = 5;

/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once.
 *
 * @param {Array} items
 * @param {number} limit
 * @param {(item: any) => Promise<void>} fn
 */
export async function mapWithConcurrency(items, limit, fn) {
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const item = items[nextIndex++];
      await fn(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Moves an owner's currently resident books onto the sandbox tier, the grace a lapsed subscriber's
 * books get: visible for 35 days, and the bucket's lifecycle rule expires them 37 days later unless
 * a resubscribe restores them first.
 *
 * @param {string} ownerPrefix - the owner's hashed sub, or a practice client's extended prefix
 */
async function moveBooksToSandboxTier(ownerPrefix) {
  const expiresAt = new Date(Date.now() + SANDBOX_RETENTION_MS).toISOString();
  return setOwnerBooksRetention(ownerPrefix, "sandbox", { expiresAt });
}

/**
 * Moves the owner's own resident books to the sandbox tier.
 *
 * @param {string} hashedSub
 */
async function lapseResidentBooks(hashedSub) {
  const changed = await moveBooksToSandboxTier(hashedSub);
  if (changed.length > 0) {
    logger.info({ message: "Resident books moved to sandbox tier after subscription lapse", hashedSub, bookCount: changed.length });
  }
}

/**
 * Moves every one of a practice's clients' resident books to the sandbox tier. A practice's own
 * books are never resident-tax-agent-scoped (see diyaGlEntitlement.js), so only client book sets
 * are touched.
 *
 * @param {string} hashedSub - the practice's hashed sub
 */
async function lapsePracticeClientBooks(hashedSub) {
  const clients = await listClientsByHashedSub(hashedSub);
  await mapWithConcurrency(clients, CLIENT_BOOK_RETENTION_CONCURRENCY, async (client) => {
    const changed = await moveBooksToSandboxTier(`${hashedSub}/clients/${client.clientId}`);
    if (changed.length > 0) {
      logger.info({
        message: "Practice client's resident books moved to sandbox tier after resident-tax-agent lapse",
        hashedSub,
        clientId: client.clientId,
        bookCount: changed.length,
      });
    }
  });
}

/**
 * Restores the owner's currently visible sandbox books to the resident tier (clearing `expiresAt`):
 * inside the sandbox lifecycle window this reclaims a book a lapse moved there, and a book saved on
 * the sandbox tier before storage needed Resident Pro is reclaimed the same way.
 *
 * @param {string} hashedSub
 */
export async function restoreResidentBooks(hashedSub) {
  const changed = await setOwnerBooksRetention(hashedSub, "resident");
  if (changed.length > 0) {
    logger.info({ message: "Sandbox books restored to resident tier", hashedSub, bookCount: changed.length });
  }
}

/**
 * Restores every one of a practice's clients' currently visible sandbox books to the resident tier.
 *
 * @param {string} hashedSub - the practice's hashed sub
 */
export async function restorePracticeClientBooks(hashedSub) {
  const clients = await listClientsByHashedSub(hashedSub);
  await mapWithConcurrency(clients, CLIENT_BOOK_RETENTION_CONCURRENCY, async (client) => {
    const changed = await setOwnerBooksRetention(`${hashedSub}/clients/${client.clientId}`, "resident");
    if (changed.length > 0) {
      logger.info({
        message: "Practice client's sandbox books restored to resident tier",
        hashedSub,
        clientId: client.clientId,
        bookCount: changed.length,
      });
    }
  });
}

/**
 * After a bundle that grants the resident tier stops granting it, lapses each book set it kept
 * unless the holder still holds another bundle that keeps that set: the holder's own books for a
 * bundle that includes resident-pro (resident-tax-agent among them), and every client's books for
 * resident-tax-agent or a bundle that includes it. Stripe's subscription.deleted and the bundles stream both call this. A set
 * already on the sandbox tier is left as it is, so a repeat changes nothing.
 *
 * @param {string} hashedSub - the holder's hashed sub
 * @param {string} bundleId - the bundle that ended
 * @returns {Promise<"lapsed"|"still-entitled"|"not-a-resident-bundle">} "lapsed" when any set lapsed
 */
export async function lapseBooksUnlessEntitled(hashedSub, bundleId) {
  if (!grantsResidentTier(bundleId)) return "not-a-resident-bundle";
  const bundles = await getBundlesByHashedSub(hashedSub);
  let lapsed = false;
  if (personalBundleIds().includes(bundleId) && !hasActivePersonalSubscription(bundles)) {
    await lapseResidentBooks(hashedSub);
    lapsed = true;
  }
  if (practiceBundleIds().includes(bundleId) && !hasActivePracticeSubscription(bundles)) {
    await lapsePracticeClientBooks(hashedSub);
    lapsed = true;
  }
  return lapsed ? "lapsed" : "still-entitled";
}
