// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/diyaGl/diyaGlBundleLapse.js
//
// Moves the DIYA-GL books a resident bundle keeps when the bundle starts or ends without a Stripe
// checkout or subscription.deleted. The bundles table's stream answers a bundle that starts
// granting the tier (a redeemed pass, an expiry moved forward), which restores the books to
// resident, and a bundle removed or no longer active, which lapses them. An hourly sweep of the
// bundleId-expiry-index answers a bundle whose expiry has passed. Lapsed books get the same 35 days
// a subscription.deleted gives them (diyaGlLapse.js).

import { unmarshall } from "@aws-sdk/util-dynamodb";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { listHoldersExpiredBetween } from "../../data/dynamoDbBundleRepository.js";
import { grantsResidentTier, isActiveAndUnexpired, personalBundleIds, practiceBundleIds } from "../../services/diyaGlEntitlement.js";
import { lapseBooksUnlessEntitled, restorePracticeClientBooks, restoreResidentBooks } from "../../services/diyaGlLapse.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlBundleLapse.js" });

// The sweep runs hourly and looks back a day, so a missed run or two loses nothing; a holder seen
// again finds its books already on the sandbox tier and nothing changes.
export const SWEEP_LOOKBACK_MS = 26 * 60 * 60 * 1000;

/**
 * Whether a stream record is a resident bundle that granted the tier before the change and does not
 * after it: removed, its status no longer active, or its expiry moved into the past.
 *
 * @param {object} record - a DynamoDB stream record
 * @returns {{hashedSub: string, bundleId: string}|null}
 */
export function endedResidentBundle(record) {
  if (record.eventName !== "MODIFY" && record.eventName !== "REMOVE") return null;
  const oldImage = record.dynamodb?.OldImage ? unmarshall(record.dynamodb.OldImage) : null;
  if (!oldImage || !grantsResidentTier(oldImage.bundleId) || !isActiveAndUnexpired(oldImage)) return null;
  const newImage = record.dynamodb?.NewImage ? unmarshall(record.dynamodb.NewImage) : null;
  if (newImage && isActiveAndUnexpired(newImage)) return null;
  return { hashedSub: oldImage.hashedSub, bundleId: oldImage.bundleId };
}

/**
 * Whether a stream record is a resident bundle that grants the tier after the change and did not
 * before it: inserted, as a redeemed pass is, its status active again, or its expiry moved forward.
 *
 * @param {object} record - a DynamoDB stream record
 * @returns {{hashedSub: string, bundleId: string}|null}
 */
export function startedResidentBundle(record) {
  if (record.eventName !== "INSERT" && record.eventName !== "MODIFY") return null;
  const newImage = record.dynamodb?.NewImage ? unmarshall(record.dynamodb.NewImage) : null;
  if (!newImage || !grantsResidentTier(newImage.bundleId) || !isActiveAndUnexpired(newImage)) return null;
  const oldImage = record.dynamodb?.OldImage ? unmarshall(record.dynamodb.OldImage) : null;
  if (oldImage && isActiveAndUnexpired(oldImage)) return null;
  return { hashedSub: newImage.hashedSub, bundleId: newImage.bundleId };
}

// The same restores a checkout makes (billingWebhookPost.js): the holder's own books for a bundle
// that includes resident-pro, and every client's books for a bundle that includes resident-tax-agent.
async function restoreBooksForBundle(hashedSub, bundleId) {
  if (personalBundleIds().includes(bundleId)) await restoreResidentBooks(hashedSub);
  if (practiceBundleIds().includes(bundleId)) await restorePracticeClientBooks(hashedSub);
}

async function moveBooksForStreamRecord(record) {
  const started = startedResidentBundle(record);
  if (started) {
    await restoreBooksForBundle(started.hashedSub, started.bundleId);
    logger.info({ message: "Resident bundle started", ...started, eventName: record.eventName });
    return;
  }
  const ended = endedResidentBundle(record);
  if (ended) {
    const outcome = await lapseBooksUnlessEntitled(ended.hashedSub, ended.bundleId);
    logger.info({ message: "Resident bundle ended", ...ended, outcome, eventName: record.eventName });
  }
}

async function moveStreamRecordsBooks(records) {
  const batchItemFailures = [];
  for (const record of records) {
    try {
      await moveBooksForStreamRecord(record);
    } catch (error) {
      logger.error({
        message: "Moving a resident bundle's books failed",
        eventName: record.eventName,
        error: error.message,
        stack: error.stack,
      });
      batchItemFailures.push({ itemIdentifier: record.dynamodb?.SequenceNumber });
    }
  }
  return { batchItemFailures };
}

/**
 * Lapses the books of every holder whose resident bundle passed its expiry in the last
 * SWEEP_LOOKBACK_MS, unless the holder still holds a bundle that keeps them.
 *
 * @param {Date} now
 */
export async function sweepExpiredBundles(now) {
  const toIso = now.toISOString();
  const fromIso = new Date(now.getTime() - SWEEP_LOOKBACK_MS).toISOString();
  const outcomes = [];
  for (const bundleId of new Set([...personalBundleIds(), ...practiceBundleIds()])) {
    for (const holder of await listHoldersExpiredBetween(bundleId, fromIso, toIso)) {
      const outcome = await lapseBooksUnlessEntitled(holder.hashedSub, holder.bundleId);
      outcomes.push({ ...holder, outcome });
    }
  }
  logger.info({ message: "Expired resident bundles swept", fromIso, toIso, holders: outcomes.length });
  return outcomes;
}

async function handleInvocation(event) {
  if (Array.isArray(event?.Records)) return moveStreamRecordsBooks(event.Records);
  return { swept: await sweepExpiredBundles(new Date()) };
}

export const ingestHandler = withLambdaRequestId(handleInvocation);
