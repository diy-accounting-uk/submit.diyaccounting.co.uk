// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/hmrcFilingSend.js
// The send of one filing to HMRC, and the receipt that it keeps. Only the handlers that file import it: it stores
// receipts, so their Lambdas have the receipts table. hmrcFiling.js holds the filing's state.

import { createLogger } from "../lib/logger.js";
import { emitMetric } from "../lib/emfMetrics.js";
import { publishActivityFailureEvent, resolveActorClass } from "../lib/activityAlert.js";
import { isRetryableError } from "../lib/sqsWorkerHelper.js";
import { recordFiledReceipt } from "./filedReceipt.js";
import { AcceptedFilingError, oncePerFiling, openedFiling } from "./hmrcFiling.js";
import { filingOutcome, storeFilingResult } from "./hmrcFilingOutcome.js";

const logger = createLogger({ source: "app/services/hmrcFilingSend.js" });

async function recordMissingReceipt({ reason, receiptKind, userSub, clientId }) {
  const actor = resolveActorClass();
  emitMetric({ namespace: "Submit/Business", metricName: "FilingReceiptMissing", dimensions: { Actor: actor } });
  await publishActivityFailureEvent({
    event: "filing-receipt-missing",
    summary: "HMRC accepted a filing whose receipt is not stored",
    failure: reason,
    userSub,
    actor,
    clientId,
    detail: { receiptKind },
  });
}

// Stores the receipt of an accepted filing and names it in the result. A receipt that cannot be stored
// is said in the result and recorded as a failure of its own: the filing stays accepted.
async function withReceipt({ result, receipt, receiptKind, userSub, clientId }, { filing, isRetryable }) {
  if (filing?.kept.settled) return { ...result, ...filing.kept.settled };
  const settle = async (settled) => {
    await filing?.keep({ settled });
    return { ...result, ...settled };
  };
  const missing = async (reason) => {
    await recordMissingReceipt({ reason, receiptKind, userSub, clientId });
    return settle({ receiptMissing: true });
  };
  if (!receiptKind) return result;
  if (filing?.kept.acceptance?.filedByEarlierTry) return missing("hmrc-reference-lost");
  if (!receipt) return missing("no-hmrc-reference");
  try {
    const askForEmailOnce = (ask) => oncePerFiling("receipt-email", ask);
    await recordFiledReceipt({ ...receipt, receiptKind, userSub, clientId, askForEmail: askForEmailOnce });
    return settle({ receiptId: receipt.receiptId });
  } catch (error) {
    logger.error({ message: "The receipt of an accepted filing could not be stored", error: error.message, errorName: error.name });
    if (filing && !filing.isLastTry && isRetryable(error)) throw new AcceptedFilingError(error);
    return missing("receipt-not-stored");
  }
}

/**
 * Send one filing and keep its receipt.
 *
 * @param {Object} params
 * @param {() => Promise<{result: {hmrcResponse: {ok: boolean, status: number}}, receipt?: object|null, receiptKind?: string, userSub: string, clientId?: string}>} params.send -
 *   sends the filing. result is what a poll reads; receipt holds the arguments of recordFiledReceipt, and
 *   receiptKind is absent for a write that keeps no receipt
 * @param {(error: Error) => boolean} [params.isRetryable] - whether the queue may try the receipt again
 * @returns {Promise<{hmrcResponse: {ok: boolean, status: number}, receiptId?: string, receiptMissing?: boolean}>} the result, refused or accepted
 */
export async function sendFiling({ send, isRetryable = () => false }) {
  const outcome = await filingOutcome(send);
  if (!outcome.result.hmrcResponse.ok) return outcome.result;
  return withReceipt(outcome, { filing: openedFiling(), isRetryable });
}

/**
 * One filing's message in a worker: send it (or go on from an earlier delivery's acceptance), keep the
 * receipt and store the result that a poll reads. For a worker with options.filingTableName.
 *
 * @param {Object} params
 * @param {string} params.asyncRequestsTableName
 * @param {string} params.requestId
 * @param {string} params.userSub
 * @param {Function} params.send - as sendFiling takes it
 * @returns {Promise<object>} the stored result: HMRC's refusal, or its acceptance
 */
export async function processFiling({ asyncRequestsTableName, requestId, userSub, send }) {
  const result = await sendFiling({ send, isRetryable: isRetryableError });
  return storeFilingResult({ asyncRequestsTableName, requestId, userSub, result });
}
