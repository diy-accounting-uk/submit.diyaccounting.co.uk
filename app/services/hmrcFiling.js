// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/hmrcFiling.js
// One filing to HMRC from a queue worker, whose message can be delivered more than once. HMRC's
// acceptance is stored before anything else, a later delivery goes on from it and sends nothing, and
// no error after it changes the filing's answer.

import { context, createLogger } from "../lib/logger.js";
import { emitMetric } from "../lib/emfMetrics.js";
import { publishActivityFailureEvent, resolveActorClass } from "../lib/activityAlert.js";
import { getAsyncRequest, putAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";
import { recordFiledReceipt } from "./filedReceipt.js";

const logger = createLogger({ source: "app/services/hmrcFiling.js" });

const FILING_CONTEXT_KEY = "hmrcFiling";

/** An error after HMRC accepted the filing. The queue delivers the message again, to go on from the acceptance. */
export class AcceptedFilingError extends Error {
  constructor(cause) {
    super(`HMRC accepted the filing, and a later step failed: ${cause.message}`, { cause });
    this.name = "AcceptedFilingError";
    this.retryable = true;
  }
}

/**
 * Open the filing that a worker's message is for, with what an earlier delivery stored about it.
 * @param {{userId: string, requestId: string, tableName: string, isRetry: boolean, isLastTry: boolean}} message
 * @returns {Promise<boolean>} false when an earlier delivery finished the filing, so there is nothing to do
 */
export async function openFiling({ userId, requestId, tableName, isRetry, isLastTry }) {
  let stored;
  try {
    stored = await getAsyncRequest(userId, requestId, tableName);
  } catch (error) {
    // Nothing goes to HMRC until this is read, so the message is safe to deliver again.
    throw Object.assign(error, { retryable: true });
  }
  if (stored?.status === "completed") return false;

  const kept = {
    // HMRC's acceptance: {method, url, status, statusText, headers, body, filedByEarlierTry}
    acceptance: stored?.data?.acceptance,
    // What the route made of the acceptance: {result, receipt}
    outcome: stored?.data?.outcome,
    // A try sent the filing and got no answer, so HMRC may have it.
    mayBeWithHmrc: stored?.data?.mayBeWithHmrc,
  };
  const filing = { userId, requestId, tableName, isRetry, isLastTry, kept };
  filing.keep = async (part) => {
    Object.assign(kept, part);
    try {
      await putAsyncRequest(userId, requestId, "processing", { ...kept }, tableName);
    } catch (error) {
      logger.error({ message: "Could not store the progress of a filing", error: error.message, requestId });
    }
  };
  context.set(FILING_CONTEXT_KEY, filing);
  return true;
}

/** Leave the filing, so that the next message in the batch does not read it. */
export function closeFiling() {
  context.set(FILING_CONTEXT_KEY, undefined);
}

const openedFiling = () => context.get(FILING_CONTEXT_KEY);

// HMRC's answers that say it already has what a filing sends. On a retry, the earlier try filed it.
const ALREADY_FILED = [
  { method: "POST", path: /^\/organisations\/vat\/[^/]+\/returns$/, code: "DUPLICATE_SUBMISSION" },
  { method: "POST", path: /\/(final-declaration|confirm-amendment)$/, code: "RULE_FINAL_DECLARATION_RECEIVED" },
  { method: "POST", path: /^\/individuals\//, code: "RULE_DUPLICATE_SUBMISSION" },
  { method: "POST", path: /\/self-assessment\/adjustable-summary\//, code: "RULE_ALREADY_ADJUSTED" },
  { method: "DELETE", path: /^\/individuals\//, code: "MATCHING_RESOURCE_NOT_FOUND" },
];

function saysAlreadyFiled(method, url, body) {
  const path = new URL(url).pathname;
  const codes = [body?.code, ...(Array.isArray(body?.errors) ? body.errors.map((error) => error?.code) : [])];
  return ALREADY_FILED.some((answer) => answer.method === method && answer.path.test(path) && codes.includes(answer.code));
}

function answerOf({ status, statusText, headers, body }) {
  return { hmrcResponse: { ok: true, status, statusText, headers, json: async () => body }, hmrcResponseBody: body };
}

/**
 * HMRC's acceptance of this write from an earlier delivery, or null when it must be sent.
 * @param {string} method
 * @param {string} url
 * @returns {{hmrcResponse: object, hmrcResponseBody: object}|null}
 */
export function keptFilingAnswer(method, url) {
  const acceptance = openedFiling()?.kept.acceptance;
  return acceptance?.method === method && acceptance.url === url ? answerOf(acceptance) : null;
}

/** Remember that a filing was sent and HMRC's answer did not come. */
export async function keepFilingUnanswered() {
  await openedFiling()?.keep({ mayBeWithHmrc: true });
}

/**
 * Take HMRC's answer to a filing's write: an acceptance is stored before the caller goes on, and a retry
 * that HMRC answers with "already filed" is an acceptance that the earlier try did not hear of, with no
 * reference. Any other answer, and any write outside a filing, comes back as it is.
 * @param {{method: string, url: string, headers: object, hmrcResponse: object, hmrcResponseBody: object}} answer - headers as a plain object
 * @returns {Promise<{hmrcResponse: object, hmrcResponseBody: object}>}
 */
export async function settleFilingAnswer({ method, url, headers, hmrcResponse, hmrcResponseBody }) {
  const filing = openedFiling();
  if (!filing) return { hmrcResponse, hmrcResponseBody };
  if (hmrcResponse.ok) {
    const { status, statusText } = hmrcResponse;
    await filing.keep({ acceptance: { method, url, status, statusText, headers, body: hmrcResponseBody } });
    return { hmrcResponse, hmrcResponseBody };
  }
  if (filing.isRetry && saysAlreadyFiled(method, url, hmrcResponseBody)) {
    logger.warn({ message: "HMRC has the filing from an earlier try whose answer was lost", requestId: filing.requestId });
    const acceptance = { method, url, status: 200, statusText: "OK", headers: {}, body: {}, filedByEarlierTry: true };
    await filing.keep({ acceptance });
    return answerOf(acceptance);
  }
  // A gateway's timeout does not say whether HMRC took the filing.
  if (hmrcResponse.status === 504) await filing.keep({ mayBeWithHmrc: true });
  return { hmrcResponse, hmrcResponseBody };
}

/** Whether a try got no answer from HMRC, so that a later refusal for now does not say that HMRC has nothing. */
export function filingMayBeWithHmrc() {
  return Boolean(openedFiling()?.kept.mayBeWithHmrc);
}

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
  const missing = async (reason) => {
    await recordMissingReceipt({ reason, receiptKind, userSub, clientId });
    return { ...result, receiptMissing: true };
  };
  if (!receiptKind) return result;
  if (filing?.kept.acceptance?.filedByEarlierTry) return missing("hmrc-reference-lost");
  if (!receipt) return missing("no-hmrc-reference");
  try {
    await recordFiledReceipt({ ...receipt, receiptKind, userSub, clientId });
    return { ...result, receiptId: receipt.receiptId };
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
  const filing = openedFiling();
  let outcome = filing?.kept.outcome;
  if (!outcome) {
    try {
      outcome = await send();
    } catch (error) {
      if (filing?.kept.acceptance) throw new AcceptedFilingError(error);
      throw error;
    }
    if (!outcome.result.hmrcResponse.ok) return outcome.result;
    await filing?.keep({ outcome });
  }
  return withReceipt(outcome, { filing, isRetryable });
}
